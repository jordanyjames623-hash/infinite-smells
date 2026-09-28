'use server'

import { getAdminClient } from '@/lib/supabase/admin'
import { createSupabaseServer } from '@/lib/supabase/server'

export interface OpenShiftInput {
  companyId?: string | null
  storeId: string
  initialCash: number
}

export async function openCashShiftAction(params: OpenShiftInput) {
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
      .select('id, role, default_company_id, active')
      .eq('id', user.id)
      .maybeSingle()

    if (!profile || !profile.active) {
      return { success: false, error: 'Acceso denegado: Tu cuenta no tiene permisos activos' }
    }

    let effectiveCompanyId =
      params.companyId ||
      profile.default_company_id ||
      'c0000000-0000-0000-0000-000000000001'

    // Verificar si la empresa existe en DB
    const { data: compExists } = await admin.from('companies').select('id').eq('id', effectiveCompanyId).maybeSingle()
    if (!compExists) {
      const { data: firstComp } = await admin.from('companies').select('id').limit(1).maybeSingle()
      if (firstComp?.id) effectiveCompanyId = firstComp.id
    }

    if (!params.storeId) {
      return { success: false, error: 'Selecciona una sucursal para abrir turno' }
    }

    const init = Number(params.initialCash) || 0

    // Verificar si ya existe un turno abierto en esta sucursal
    const { data: existing } = await admin
      .from('cash_shifts')
      .select('id')
      .eq('store_id', params.storeId)
      .eq('status', 'open')
      .limit(1)

    if (existing && existing.length > 0) {
      return { success: false, error: 'Ya existe un turno de caja abierto en esta sucursal' }
    }

    const shiftPayload = {
      company_id: effectiveCompanyId,
      store_id: params.storeId,
      user_id: user.id,
      initial_cash: init,
      expected_cash: init,
      status: 'open',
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

    return { success: true, shift }
  } catch (err: any) {
    console.error('Excepción en openCashShiftAction:', err)
    return { success: false, error: err?.message || 'Error inesperado al abrir turno' }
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
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) {
      return { success: false, error: 'No autorizado' }
    }

    const admin = getAdminClient()

    const amt = Number(params.amount) || 0
    if (amt <= 0) {
      return { success: false, error: 'El monto debe ser mayor a 0' }
    }

    const cleanReason = params.reason.trim()
    if (!cleanReason) {
      return { success: false, error: 'Debes especificar el motivo del movimiento' }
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
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) {
      return { success: false, error: 'No autorizado' }
    }

    const admin = getAdminClient()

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
    const amt = Number(params.amount) || 0
    if (!params.storeId || amt <= 0) return { success: true }

    const admin = getAdminClient()
    const userClient = createSupabaseServer()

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
