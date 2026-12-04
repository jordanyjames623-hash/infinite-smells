'use server'

import { getAdminClient } from '@/lib/supabase/admin'
import { createSupabaseServer } from '@/lib/supabase/server'
import { requireTenantRole } from '@/lib/serverAuth'
import { registrarAuditoria } from '@/actions/audit'

export interface OpenShiftInput {
  companyId?: string | null
  storeId: string
  initialCash: number
  userId?: string | null
  cashierName?: string | null
  notes?: string | null
  denominations?: {
    b2000?: number
    b1000?: number
    b500?: number
    b200?: number
    b100?: number
    b50?: number
    coins?: number
  } | null
}

export async function openCashShiftAction(params: OpenShiftInput) {
  try {
    // C-05/C-06: solo personal del tenant; la empresa la resuelve la sesión
    const auth = await requireTenantRole(['admin', 'manager', 'employee'], params.companyId)
    const effectiveCompanyId = auth.companyId
    const profile = auth.profile

    const userClient = createSupabaseServer()
    const admin = getAdminClient()

    if (!params.storeId) {
      return { success: false, error: 'Selecciona una sucursal para abrir turno' }
    }

    // C-06: la sucursal debe pertenecer a la empresa del auth
    const { data: storeRow } = await admin
      .from('stores')
      .select('company_id')
      .eq('id', params.storeId)
      .maybeSingle()
    if (!storeRow || (!auth.isSuperAdmin && storeRow.company_id !== effectiveCompanyId)) {
      return { success: false, error: 'Sucursal no encontrada en tu empresa' }
    }

    const init = Number(params.initialCash) || 0

    // Formatear notas con desglose de billetes y cajero
    const denom = params.denominations
    const denomStr = denom
      ? `[DESGLOSE:2000x${denom.b2000 || 0}:1000x${denom.b1000 || 0}:500x${denom.b500 || 0}:200x${denom.b200 || 0}:100x${denom.b100 || 0}:50x${denom.b50 || 0}:menudos=${denom.coins || 0}]`
      : ''
    const cashierName = params.cashierName || profile.full_name || 'Cajero'
    const cashierTag = `Cajero: ${cashierName}`
    const userNotes = params.notes?.trim() || ''
    const fullNotes = [denomStr, cashierTag, userNotes].filter(Boolean).join(' · ')

    // Verificar si ya existe un turno abierto en esta sucursal
    const { data: existing } = await admin
      .from('cash_shifts')
      .select('*')
      .eq('store_id', params.storeId)
      .eq('status', 'open')
      .order('opened_at', { ascending: false })
      .limit(1)

    if (existing && existing.length > 0) {
      // Actualizar con notas de apertura y cajero si no estaban
      await admin
        .from('cash_shifts')
        .update({
          notes: fullNotes || existing[0].notes,
          user_id: params.userId || existing[0].user_id,
        })
        .eq('id', existing[0].id)

      return { success: true, shift: existing[0], message: 'El turno ya se encontraba abierto en esta sucursal' }
    }

    const targetUserId = params.userId || auth.user.id

    const shiftPayload = {
      company_id: effectiveCompanyId,
      store_id: params.storeId,
      user_id: targetUserId,
      initial_cash: init,
      expected_cash: init,
      status: 'open',
      notes: fullNotes || null,
    }

    let { data: shift, error } = await admin
      .from('cash_shifts')
      .insert(shiftPayload)
      .select()
      .single()

    if (error) {
      // Fallback a userClient si admin tiene conflicto de RLS
      const userRes = await userClient
        .from('cash_shifts')
        .insert(shiftPayload)
        .select()
        .single()
      if (!userRes.error) {
        shift = userRes.data
        error = null
      } else {
        error = userRes.error
      }
    }

    if (error) {
      console.error('Error abriendo turno de caja:', error)
      return { success: false, error: error.message }
    }

    try {
      await registrarAuditoria({
        companyId: effectiveCompanyId,
        modulo: 'caja',
        accion: 'apertura de caja',
        registro_id: shift?.id || null,
        detalle: { store_id: params.storeId, initial_cash: init, cashier: cashierName },
      })
    } catch {}

    return { success: true, shift }
  } catch (err: any) {
    console.error('Excepción en openCashShiftAction:', err)
    return { success: false, error: err?.message || 'Error inesperado al abrir turno' }
  }
}

export interface FetchCashShiftParams {
  storeId: string
  companyId?: string | null
}

/**
 * Consulta de turno activo, movimientos e historial de arqueos con bypass seguro de RLS en servidor.
 */
export async function fetchCashShiftDataAction(params: FetchCashShiftParams) {
  try {
    // C-05: solo personal del tenant; la empresa la resuelve la sesión
    const auth = await requireTenantRole(['admin', 'manager', 'employee'], params?.companyId)

    if (!params.storeId) {
      return { success: true, activeShift: null, movements: [], history: [], profiles: [] }
    }

    const admin = getAdminClient()

    // C-06: la sucursal debe pertenecer a la empresa del auth
    const { data: storeRow } = await admin
      .from('stores')
      .select('company_id')
      .eq('id', params.storeId)
      .maybeSingle()
    if (!storeRow || (!auth.isSuperAdmin && storeRow.company_id !== auth.companyId)) {
      return { success: false, error: 'Sucursal no encontrada en tu empresa', activeShift: null, movements: [], history: [], profiles: [] }
    }

    // 1. Turno abierto en la sucursal
    let { data: shiftRows } = await admin
      .from('cash_shifts')
      .select('*, cashier:profiles!user_id(id, full_name, email, role)')
      .eq('store_id', params.storeId)
      .eq('status', 'open')
      .order('opened_at', { ascending: false })
      .limit(1)

    if (!shiftRows || shiftRows.length === 0) {
      const fallback = await admin
        .from('cash_shifts')
        .select('*')
        .eq('store_id', params.storeId)
        .eq('status', 'open')
        .order('opened_at', { ascending: false })
        .limit(1)
      shiftRows = fallback.data
    }

    const activeShift = shiftRows && shiftRows.length > 0 ? shiftRows[0] : null

    // 2. Movimientos del turno abierto
    let movements: any[] = []
    if (activeShift) {
      const { data: movRows } = await admin
        .from('cash_movements')
        .select('*')
        .eq('shift_id', activeShift.id)
        .order('created_at', { ascending: false })
      movements = movRows || []
    }

    // 3. Historial de turnos cerrados
    let { data: histRows } = await admin
      .from('cash_shifts')
      .select('*, cashier:profiles!user_id(id, full_name, email, role)')
      .eq('store_id', params.storeId)
      .eq('status', 'closed')
      .order('closed_at', { ascending: false })
      .limit(15)

    if (!histRows) {
      const fallbackHist = await admin
        .from('cash_shifts')
        .select('*')
        .eq('store_id', params.storeId)
        .eq('status', 'closed')
        .order('closed_at', { ascending: false })
        .limit(15)
      histRows = fallbackHist.data
    }

    // 4. Perfiles activos de la empresa para selección de cajero
    // C-05: solo usuarios con acceso activo a esta empresa (nunca profiles globales)
    const { data: accessRows } = await admin
      .from('user_company_access')
      .select('user_id')
      .eq('company_id', auth.companyId)
      .eq('active', true)
    const companyUserIds = (accessRows || []).map((a: any) => a.user_id).filter(Boolean)
    const { data: profRows } =
      companyUserIds.length > 0
        ? await admin
            .from('profiles')
            .select('id, full_name, email, role')
            .eq('active', true)
            .in('id', companyUserIds)
            .order('full_name')
        : { data: [] as any[] }

    return {
      success: true,
      activeShift,
      movements,
      history: histRows || [],
      profiles: profRows || [],
    }
  } catch (err: any) {
    console.error('Error en fetchCashShiftDataAction:', err)
    return {
      success: false,
      error: err?.message,
      activeShift: null,
      movements: [],
      history: [],
      profiles: [],
    }
  }
}

export interface AddMovementInput {
  shiftId: string
  type: 'in' | 'out'
  amount: number
  reason: string
}

export async function addCashMovementAction(params: AddMovementInput) {
  try {
    const userClient = createSupabaseServer()
    const admin = getAdminClient()

    const amt = Number(params.amount) || 0
    if (amt <= 0) {
      return { success: false, error: 'El monto debe ser mayor a 0' }
    }

    const cleanReason = params.reason.trim()
    if (!cleanReason) {
      return { success: false, error: 'Debes especificar el motivo del movimiento' }
    }

    // C-06: la empresa del turno manda
    const { data: shiftRow, error: shiftErr } = await admin
      .from('cash_shifts')
      .select('company_id')
      .eq('id', params.shiftId)
      .maybeSingle()
    if (shiftErr || !shiftRow) {
      return { success: false, error: 'Turno no encontrado' }
    }
    const auth = await requireTenantRole(['admin', 'manager', 'employee'], shiftRow.company_id)
    if (!shiftRow.company_id && !auth.isSuperAdmin) {
      return { success: false, error: 'No autorizado: turno sin empresa asignada' }
    }

    const movementPayload = {
      shift_id: params.shiftId,
      type: params.type,
      amount: amt,
      reason: cleanReason,
    }

    let { data: movement, error } = await admin
      .from('cash_movements')
      .insert(movementPayload)
      .select()
      .single()

    if (error) {
      const userRes = await userClient
        .from('cash_movements')
        .insert(movementPayload)
        .select()
        .single()
      if (!userRes.error) {
        movement = userRes.data
        error = null
      } else {
        error = userRes.error
      }
    }

    if (error) {
      return { success: false, error: error.message }
    }

    // Actualizar expected_cash en el turno
    const { data: shift } = await admin
      .from('cash_shifts')
      .select('expected_cash')
      .eq('id', params.shiftId)
      .single()

    if (shift) {
      const currentExpected = Number(shift.expected_cash || 0)
      const newExpected = currentExpected + (params.type === 'in' ? amt : -amt)
      await admin.from('cash_shifts').update({ expected_cash: newExpected }).eq('id', params.shiftId)
    }

    return { success: true, movement }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error inesperado al registrar movimiento' }
  }
}

export interface CloseShiftInput {
  shiftId: string
  actualCash: number
  calculatedExpected: number
  notes?: string | null
}

export async function closeCashShiftAction(params: CloseShiftInput) {
  try {
    const userClient = createSupabaseServer()
    const admin = getAdminClient()

    // C-06: la empresa del turno manda
    const { data: shiftRow, error: shiftErr } = await admin
      .from('cash_shifts')
      .select('company_id')
      .eq('id', params.shiftId)
      .maybeSingle()
    if (shiftErr || !shiftRow) {
      return { success: false, error: 'Turno no encontrado' }
    }
    const auth = await requireTenantRole(['admin', 'manager', 'employee'], shiftRow.company_id)
    if (!shiftRow.company_id && !auth.isSuperAdmin) {
      return { success: false, error: 'No autorizado: turno sin empresa asignada' }
    }

    const actual = Number(params.actualCash) || 0
    const diff = actual - params.calculatedExpected

    const updatePayload = {
      actual_cash: actual,
      expected_cash: params.calculatedExpected,
      difference: diff,
      status: 'closed',
      closed_at: new Date().toISOString(),
      notes: params.notes?.trim() || null,
    }

    let { data: shift, error } = await admin
      .from('cash_shifts')
      .update(updatePayload)
      .eq('id', params.shiftId)
      .select()
      .single()

    if (error) {
      const userRes = await userClient
        .from('cash_shifts')
        .update(updatePayload)
        .eq('id', params.shiftId)
        .select()
        .single()
      if (!userRes.error) {
        shift = userRes.data
        error = null
      } else {
        error = userRes.error
      }
    }

    if (error) {
      return { success: false, error: error.message }
    }

    try {
      await registrarAuditoria({
        companyId: shift?.company_id,
        modulo: 'caja',
        accion: 'cierre de caja',
        registro_id: shift?.id || null,
        detalle: { actual_cash: actual, expected_cash: params.calculatedExpected, difference: diff },
      })
    } catch {}

    return { success: true, shift, difference: diff }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error inesperado al cerrar caja' }
  }
}

export interface ExecuteDailyClosingInput {
  companyId?: string | null
  storeId: string
  date: string
  initialFund: number
  countedCash: number
  countedCards: number
  expectedCash: number
  cashDiff: number
  cardSales: number
  cardDiff: number
  cashSales: number
  transferSales: number
  totalExpenses: number
  notes?: string | null
}

/**
 * Realiza y guarda el Cierre Z del Día de forma formal en Supabase.
 * Actualiza el turno activo si existe o asienta el arqueo Z del día en cash_shifts.
 */
export async function executeDailyClosingAction(params: ExecuteDailyClosingInput) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) {
      return { success: false, error: 'No autorizado: Debes iniciar sesión como personal' }
    }

    const admin = getAdminClient()

    const { data: profile } = await admin
      .from('profiles')
      .select('id, full_name, role, default_company_id, active')
      .eq('id', user.id)
      .maybeSingle()

    if (!profile || !profile.active) {
      return { success: false, error: 'Acceso denegado: Tu cuenta no tiene permisos activos' }
    }

    if (!params.storeId) {
      return { success: false, error: 'Debes seleccionar una sucursal para asentar el cierre de caja' }
    }

    let effectiveCompanyId =
      params.companyId ||
      profile.default_company_id ||
      'c0000000-0000-0000-0000-000000000001'

    const { data: compExists } = await admin.from('companies').select('id').eq('id', effectiveCompanyId).maybeSingle()
    if (!compExists) {
      const { data: firstComp } = await admin.from('companies').select('id').limit(1).maybeSingle()
      if (firstComp?.id) effectiveCompanyId = firstComp.id
    }

    const cashierName = profile.full_name || 'Cajero en Turno'
    const nowIso = new Date().toISOString()
    const targetDate = params.date || nowIso.slice(0, 10)

    const metaTag = `[CIERRE_Z:date=${targetDate}:cajero=${cashierName}:fondo=${params.initialFund}:esperado=${params.expectedCash}:contado=${params.countedCash}:dif=${params.cashDiff}:tarjetasContadas=${params.countedCards}:tarjetasPOS=${params.cardSales}:efectivoVentas=${params.cashSales}:transferencias=${params.transferSales}:gastos=${params.totalExpenses}]`
    const userNotes = params.notes?.trim() ? `Observaciones: ${params.notes.trim()}` : ''
    const fullNotes = [metaTag, userNotes].filter(Boolean).join('\n')

    // 1. Buscar turno abierto en la sucursal
    const { data: openShift } = await admin
      .from('cash_shifts')
      .select('id, initial_cash')
      .eq('store_id', params.storeId)
      .eq('status', 'open')
      .order('opened_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    let closingShift: any = null

    if (openShift) {
      // Actualizar y cerrar el turno abierto
      const updateData = {
        initial_cash: params.initialFund ?? Number(openShift.initial_cash || 0),
        expected_cash: params.expectedCash,
        actual_cash: params.countedCash,
        difference: params.cashDiff,
        status: 'closed',
        closed_at: nowIso,
        notes: fullNotes,
      }

      let { data, error } = await admin
        .from('cash_shifts')
        .update(updateData)
        .eq('id', openShift.id)
        .select()
        .single()

      if (error) {
        const userRes = await userClient
          .from('cash_shifts')
          .update(updateData)
          .eq('id', openShift.id)
          .select()
          .single()
        if (!userRes.error) {
          data = userRes.data
          error = null
        } else {
          error = userRes.error
        }
      }

      if (error) {
        console.error('Error cerrando turno abierto en Supabase:', error)
        return { success: false, error: error.message }
      }
      closingShift = data
    } else {
      // Crear directamente el registro de cierre Z consolidado del día
      const insertData = {
        company_id: effectiveCompanyId,
        store_id: params.storeId,
        user_id: user.id,
        initial_cash: params.initialFund,
        expected_cash: params.expectedCash,
        actual_cash: params.countedCash,
        difference: params.cashDiff,
        status: 'closed',
        opened_at: new Date(`${targetDate}T08:00:00`).toISOString(),
        closed_at: nowIso,
        notes: fullNotes,
      }

      let { data, error } = await admin
        .from('cash_shifts')
        .insert(insertData)
        .select()
        .single()

      if (error) {
        const userRes = await userClient
          .from('cash_shifts')
          .insert(insertData)
          .select()
          .single()
        if (!userRes.error) {
          data = userRes.data
          error = null
        } else {
          error = userRes.error
        }
      }

      if (error) {
        console.error('Error asentando Cierre Z en Supabase:', error)
        return { success: false, error: error.message }
      }
      closingShift = data
    }

    // Registrar en auditoría si es posible
    try {
      await admin.from('audit_logs').insert({
        company_id: effectiveCompanyId,
        user_id: user.id,
        store_id: params.storeId,
        action: 'CIERRE_Z_EJECUTADO',
        module: 'caja',
        entity_id: closingShift?.id || null,
        new_values: {
          date: targetDate,
          expected_cash: params.expectedCash,
          actual_cash: params.countedCash,
          difference: params.cashDiff,
          cashier: cashierName,
        },
      })
    } catch {
      // Ignorar si audit_logs no está disponible
    }

    return {
      success: true,
      shift: closingShift,
      difference: params.cashDiff,
      closedAt: nowIso,
    }
  } catch (err: any) {
    console.error('Excepción en executeDailyClosingAction:', err)
    return { success: false, error: err?.message || 'Error inesperado al ejecutar el cierre Z' }
  }
}

/**
 * Consulta si ya se ejecutó un cierre Z para la fecha y sucursal indicadas.
 */
export async function fetchDailyClosingStatusAction(storeId: string, date: string) {
  try {
    if (!storeId || !date) return { success: true, closing: null }

    const admin = getAdminClient()

    // C-05/C-06: la firma no trae companyId; la empresa se deriva de la sucursal
    const { data: storeRow } = await admin
      .from('stores')
      .select('company_id')
      .eq('id', storeId)
      .maybeSingle()
    if (!storeRow) return { success: true, closing: null }
    const auth = await requireTenantRole(['admin', 'manager', 'employee'], storeRow.company_id)
    if (!storeRow.company_id && !auth.isSuperAdmin) {
      return { success: false, error: 'No autorizado: sucursal sin empresa asignada', closing: null }
    }
    const start = new Date(`${date}T00:00:00`).toISOString()
    const end = new Date(new Date(`${date}T00:00:00`).getTime() + 86400000).toISOString()

    const { data, error } = await admin
      .from('cash_shifts')
      .select('*')
      .eq('store_id', storeId)
      .eq('status', 'closed')
      .gte('closed_at', start)
      .lt('closed_at', end)
      .order('closed_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (error) {
      console.warn('Aviso consultando estado de cierre:', error.message)
      return { success: true, closing: null }
    }

    return { success: true, closing: data }
  } catch (err: any) {
    return { success: false, error: err?.message, closing: null }
  }
}

export interface RecordCashSaleInput {
  storeId: string
  companyId?: string | null
  amount: number
  orderNumber?: number | string
  customerName?: string | null
  notes?: string | null
}

/**
 * Asienta automáticamente el ingreso de dinero en efectivo en el turno de caja abierto.
 * Enlaza las ventas POS en mostrador con el módulo de Caja y el Arqueo Z de fin de día.
 */
export async function recordCashSaleMovementAction(params: RecordCashSaleInput) {
  try {
    // C-05: solo personal del tenant; la empresa la resuelve la sesión
    const auth = await requireTenantRole(['admin', 'manager', 'employee'], params.companyId)

    const amt = Number(params.amount) || 0
    if (!params.storeId || amt <= 0) return { success: true }

    const admin = getAdminClient()
    const userClient = createSupabaseServer()

    // C-06: la sucursal debe pertenecer a la empresa del auth
    const { data: storeRow } = await admin
      .from('stores')
      .select('company_id')
      .eq('id', params.storeId)
      .maybeSingle()
    if (!storeRow || (!auth.isSuperAdmin && storeRow.company_id !== auth.companyId)) {
      return { success: false, error: 'Sucursal no encontrada en tu empresa' }
    }

    // Buscar turno abierto en la sucursal
    const { data: shift } = await admin
      .from('cash_shifts')
      .select('id, expected_cash')
      .eq('store_id', params.storeId)
      .eq('status', 'open')
      .order('opened_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (!shift) {
      // Si no hay turno abierto, no bloquear la venta, continuar con éxito
      return { success: true, message: 'Venta registrada sin turno abierto de caja' }
    }

    const orderRef = params.orderNumber ? `#${params.orderNumber}` : 'mostrador'
    const cust = params.customerName ? ` · Cliente: ${params.customerName}` : ''
    const reason = `Venta POS ${orderRef}${cust}`

    const movementPayload = {
      shift_id: shift.id,
      type: 'in',
      amount: amt,
      reason,
    }

    let { error } = await admin.from('cash_movements').insert(movementPayload)
    if (error) {
      const userRes = await userClient.from('cash_movements').insert(movementPayload)
      if (userRes.error) {
        console.warn('Aviso insertando movimiento en caja:', userRes.error.message)
      }
    }

    const newExpected = Number(shift.expected_cash || 0) + amt
    await admin.from('cash_shifts').update({ expected_cash: newExpected }).eq('id', shift.id)

    return { success: true }
  } catch (err: any) {
    console.warn('Excepción en recordCashSaleMovementAction:', err?.message)
    return { success: false, error: err?.message }
  }
}

/**
 * Elimina un movimiento individual de caja y reajusta automáticamente el efectivo esperado en el turno.
 */
export async function deleteCashMovementAction(movementId: string) {
  try {
    const userClient = createSupabaseServer()
    const admin = getAdminClient()

    // 1. Obtener datos del movimiento
    const { data: movement, error: fetchErr } = await admin
      .from('cash_movements')
      .select('*')
      .eq('id', movementId)
      .maybeSingle()

    if (fetchErr || !movement) {
      return { success: false, error: 'Movimiento no encontrado' }
    }

    // C-06: la empresa del turno manda
    const { data: shiftRow } = await admin
      .from('cash_shifts')
      .select('company_id')
      .eq('id', movement.shift_id)
      .maybeSingle()
    const recordCompanyId = shiftRow?.company_id ?? null
    const auth = await requireTenantRole(['admin', 'manager', 'employee'], recordCompanyId)
    if (!recordCompanyId && !auth.isSuperAdmin) {
      return { success: false, error: 'No autorizado: turno sin empresa asignada' }
    }

    // 2. Eliminar el movimiento
    let { error: delErr } = await admin.from('cash_movements').delete().eq('id', movementId)
    if (delErr) {
      const userRes = await userClient.from('cash_movements').delete().eq('id', movementId)
      delErr = userRes.error
    }

    if (delErr) {
      return { success: false, error: delErr.message }
    }

    // 3. Reajustar expected_cash en el turno si el turno sigue abierto
    if (movement.shift_id) {
      const { data: shift } = await admin
        .from('cash_shifts')
        .select('expected_cash, initial_cash')
        .eq('id', movement.shift_id)
        .maybeSingle()

      if (shift) {
        const amt = Number(movement.amount || 0)
        const currentExpected = Number(shift.expected_cash || 0)
        const adjustment = movement.type === 'in' ? -amt : amt
        const newExpected = Math.max(0, currentExpected + adjustment)

        await admin.from('cash_shifts').update({ expected_cash: newExpected }).eq('id', movement.shift_id)
        await userClient.from('cash_shifts').update({ expected_cash: newExpected }).eq('id', movement.shift_id)
      }
    }

    return { success: true }
  } catch (err: any) {
    console.error('Error al eliminar movimiento de caja:', err)
    return { success: false, error: err?.message || 'Error al eliminar movimiento' }
  }
}

/**
 * Elimina todos los movimientos de un turno específico y resetea su efectivo esperado al fondo inicial.
 */
export async function clearShiftMovementsAction(shiftId: string) {
  try {
    const userClient = createSupabaseServer()
    const admin = getAdminClient()

    const { data: shift, error: fetchErr } = await admin
      .from('cash_shifts')
      .select('initial_cash, company_id')
      .eq('id', shiftId)
      .maybeSingle()

    if (fetchErr || !shift) {
      return { success: false, error: 'Turno no encontrado' }
    }

    // C-06: la empresa del turno manda
    const auth = await requireTenantRole(['admin', 'manager', 'employee'], shift.company_id)
    if (!shift.company_id && !auth.isSuperAdmin) {
      return { success: false, error: 'No autorizado: turno sin empresa asignada' }
    }

    // Borrar movimientos asociados a este turno
    await admin.from('cash_movements').delete().eq('shift_id', shiftId)
    await userClient.from('cash_movements').delete().eq('shift_id', shiftId)

    // Resetear expected_cash al fondo inicial
    const initCash = Number(shift.initial_cash || 0)
    await admin.from('cash_shifts').update({ expected_cash: initCash }).eq('id', shiftId)
    await userClient.from('cash_shifts').update({ expected_cash: initCash }).eq('id', shiftId)

    return { success: true }
  } catch (err: any) {
    console.error('Error al vaciar movimientos del turno:', err)
    return { success: false, error: err?.message || 'Error al vaciar movimientos del turno' }
  }
}
