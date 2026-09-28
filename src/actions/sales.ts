'use server'

import { getAdminClient } from '@/lib/supabase/admin'
import { createSupabaseServer } from '@/lib/supabase/server'

export interface FlashSaleInput {
  storeId: string
  companyId?: string | null
  productId?: string | null
  productName: string
  sku?: string | null
  quantity?: number
  investmentAmount: number
  saleAmount: number
  customerId?: string | null
  customerName?: string | null
  customerPhone?: string | null
  paymentMethod: string
  notes?: string | null
}

export async function createFlashSaleOrder(params: FlashSaleInput) {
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
      .select('id, role, active, default_company_id')
      .eq('id', user.id)
      .maybeSingle()

    if (!profile || !profile.active) {
      return { success: false, error: 'Acceso denegado: Tu cuenta no tiene permisos para crear ventas' }
    }

    const isStaff = ['admin', 'manager', 'employee'].includes(profile.role)
    if (!isStaff) {
      return { success: false, error: 'Rol no autorizado para generar ventas' }
    }

    if (!params.storeId) {
      return { success: false, error: 'Selecciona un punto de venta válido' }
    }

    if (profile.role === 'employee') {
      const { data: link } = await admin
        .from('store_users')
        .select('store_id')
        .eq('user_id', user.id)
        .eq('store_id', params.storeId)
        .maybeSingle()

      if (!link) {
        return { success: false, error: 'No tienes asignado este punto de venta' }
      }
    }

    const qty = Math.max(1, Number(params.quantity) || 1)
    const total = Number(params.saleAmount)
    const investment = Number(params.investmentAmount) || 0
    const profit = total - investment

    if (total <= 0) {
      return { success: false, error: 'El monto de venta debe ser mayor a 0' }
    }

    let companyId = params.companyId
    if (!companyId && params.storeId) {
      const { data: st } = await admin.from('stores').select('company_id').eq('id', params.storeId).maybeSingle()
      companyId = st?.company_id
    }
    if (!companyId) companyId = profile.default_company_id || 'c0000000-0000-0000-0000-000000000001'

    const machineTag = `[VENTA_FLASH:inv=${investment}:sale=${total}:profit=${profit}]`
    const humanTag = `[VENTA_FLASH] Inversión: RD$${investment.toLocaleString('es-DO')} | Venta: RD$${total.toLocaleString('es-DO')} | Ganancia: RD$${profit.toLocaleString('es-DO')}`
    const fullNotes = [params.notes?.trim(), machineTag, humanTag].filter(Boolean).join(' · ')

    // Insertar orden formal sin alterar inventario (stock_committed: false)
    const { data: order, error: orderErr } = await admin
      .from('orders')
      .insert({
        company_id: companyId,
        source: 'pos',
        store_id: params.storeId,
        customer_id: params.customerId || null,
        customer_name: params.customerName?.trim() || 'Cliente Venta Rápida',
        customer_phone: params.customerPhone?.trim() || null,
        delivery_method: 'pickup',
        status: 'delivered',
        stock_committed: false,
        payment_method: params.paymentMethod || 'efectivo',
        subtotal: total,
        discount_percent: 0,
        discount_fixed: 0,
        discount_amount: 0,
        shipping: 0,
        total: total,
        notes: fullNotes,
        created_by: user.id,
      })
      .select('id, order_number, total, customer_name, customer_phone')
      .single()

    if (orderErr || !order) {
      console.error('Error insertando orden flash en Supabase:', orderErr)
      return { success: false, error: orderErr?.message || 'Error al guardar la venta flash' }
    }

    const unitPrice = total / qty
    const { error: itemErr } = await admin.from('order_items').insert({
      order_id: order.id,
      product_id: params.productId || null,
      product_name: params.productName,
      sku: params.sku || null,
      quantity: qty,
      unit_price: unitPrice,
    })

    if (itemErr) {
      console.warn('Aviso: no se pudo insertar order_item flash:', itemErr.message)
    }

    try {
      await admin.from('order_status_history').insert({
        order_id: order.id,
        status: 'delivered',
      })
    } catch {
      // Ignorar si la tabla no está disponible
    }

    return {
      success: true,
      order: {
        id: order.id,
        order_number: order.order_number,
        total: order.total,
        customer_name: order.customer_name,
        customer_phone: order.customer_phone,
      },
    }
  } catch (err: any) {
    console.error('Excepción en createFlashSaleOrder:', err)
    return { success: false, error: err?.message || 'Error inesperado' }
  }
}

export interface ExpenseInput {
  storeId: string
  companyId?: string | null
  concept: string
  category: string
  amount: number
  paymentMethod: string
  beneficiary?: string | null
  reference?: string | null
  notes?: string | null
}

export async function createExpenseRecord(params: ExpenseInput) {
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
      .select('id, role, active, default_company_id')
      .eq('id', user.id)
      .maybeSingle()

    if (!profile || !profile.active) {
      return { success: false, error: 'Acceso denegado: Tu cuenta no tiene permisos para registrar gastos' }
    }

    const isStaff = ['admin', 'manager', 'employee'].includes(profile.role)
    if (!isStaff) {
      return { success: false, error: 'Rol no autorizado para registrar gastos' }
    }

    if (!params.storeId) {
      return { success: false, error: 'Selecciona un punto de venta válido' }
    }

    if (profile.role === 'employee') {
      const { data: link } = await admin
        .from('store_users')
        .select('store_id')
        .eq('user_id', user.id)
        .eq('store_id', params.storeId)
        .maybeSingle()

      if (!link) {
        return { success: false, error: 'No tienes asignado este punto de venta' }
      }
    }

    const amount = Number(params.amount) || 0
    if (amount <= 0) {
      return { success: false, error: 'El monto del gasto debe ser mayor a 0' }
    }

    const cleanConcept = (params.concept || '').trim()
    if (!cleanConcept) {
      return { success: false, error: 'El concepto o descripción del gasto es obligatorio' }
    }

    const category = (params.category || 'General').trim()
    const beneficiary = (params.beneficiary || '').trim()
    const reference = (params.reference || '').trim()
    const extraNotes = (params.notes || '').trim()

    let companyId = params.companyId
    if (!companyId && params.storeId) {
      const { data: st } = await admin.from('stores').select('company_id').eq('id', params.storeId).maybeSingle()
      companyId = st?.company_id
    }
    if (!companyId) companyId = profile.default_company_id || 'c0000000-0000-0000-0000-000000000001'

    // 1. Inserción formal en tabla expenses
    const { data: expRow, error: expErr } = await admin
      .from('expenses')
      .insert({
        company_id: companyId,
        store_id: params.storeId,
        concept: cleanConcept,
        category,
        amount,
        payment_method: params.paymentMethod || 'efectivo',
        beneficiary: beneficiary || null,
        reference: reference || null,
        notes: extraNotes || null,
        created_by: user.id,
      })
      .select()
      .single()

    if (expErr || !expRow) {
      console.error('Error insertando en tabla expenses:', expErr)
      return { success: false, error: expErr?.message || 'Error al guardar el gasto en el sistema' }
    }

    // 2. Si el pago fue en efectivo, asentar egreso en arqueo de caja abierto (si existe turno)
    try {
      if ((params.paymentMethod || 'efectivo') === 'efectivo') {
        const { data: shift } = await admin
          .from('cash_shifts')
          .select('id')
          .eq('store_id', params.storeId)
          .eq('status', 'open')
          .maybeSingle()

        if (shift) {
          await admin.from('cash_movements').insert({
            shift_id: shift.id,
            type: 'out',
            amount: amount,
            reason: `Gasto: [${category}] ${cleanConcept}`,
          })
        }
      }
    } catch {
      // Ignorar si caja no está activa
    }

    return {
      success: true,
      expense: {
        id: expRow.id,
        concept: expRow.concept,
        category: expRow.category,
        amount: Number(expRow.amount),
        beneficiary: expRow.beneficiary,
      },
    }
  } catch (err: any) {
    console.error('Excepción en createExpenseRecord:', err)
    return { success: false, error: err?.message || 'Error inesperado al registrar el gasto' }
  }
}

/**
 * Migra de forma no destructiva cualquier orden antigua de tipo GASTO
 * hacia la tabla formal expenses, y limpia el pedido simulado de orders.
 */
export async function syncLegacyGastoOrders() {
  try {
    const admin = getAdminClient()
    const { data: legacyOrders } = await admin
      .from('orders')
      .select('id, store_id, company_id, customer_name, notes, created_at, created_by, payment_method')
      .ilike('notes', '%[GASTO:%')

    if (!legacyOrders || legacyOrders.length === 0) return { count: 0 }

    let migrated = 0
    for (const o of legacyOrders) {
      const match = o.notes?.match(/\[GASTO:amount=([\d.]+):category=([^\]]+)\]/)
      if (!match) continue
      const amount = Number(match[1]) || 0
      const category = match[2] || 'General'

      const conceptMatch = o.notes?.match(/Concepto:\s*([^|]+)/i)
      const concept = conceptMatch ? conceptMatch[1].trim() : o.customer_name || 'Gasto General'

      const provMatch = o.notes?.match(/Proveedor:\s*([^|]+)/i)
      const beneficiary = provMatch ? provMatch[1].trim() : null

      const refMatch = o.notes?.match(/Ref:\s*([^|·]+)/i)
      const reference = refMatch ? refMatch[1].trim() : null

      const companyId = o.company_id || 'c0000000-0000-0000-0000-000000000001'

      // Asentar en expenses con la fecha original del gasto
      await admin.from('expenses').insert({
        company_id: companyId,
        store_id: o.store_id,
        concept,
        category,
        amount,
        payment_method: o.payment_method || 'efectivo',
        beneficiary,
        reference,
        notes: o.notes,
        created_by: o.created_by,
        created_at: o.created_at,
      })

      // Limpiar el registro simulado de la tabla de órdenes de catálogo/POS
      await admin.from('order_items').delete().eq('order_id', o.id)
      await admin.from('order_status_history').delete().eq('order_id', o.id)
      await admin.from('orders').delete().eq('id', o.id)

      migrated++
    }
    return { count: migrated }
  } catch (err) {
    console.error('Error migrando órdenes de gasto legadas:', err)
    return { count: 0 }
  }
}

export interface UpdateExpenseInput {
  id: string
  concept: string
  category: string
  amount: number
  paymentMethod: string
  beneficiary?: string | null
  reference?: string | null
  notes?: string | null
}

export async function updateExpenseRecord(params: UpdateExpenseInput) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) return { success: false, error: 'No autorizado: Inicia sesión' }

    const admin = getAdminClient()
    const { data: profile } = await admin.from('profiles').select('role, active').eq('id', user.id).maybeSingle()
    if (!profile || !profile.active) return { success: false, error: 'Acceso denegado' }

    const amount = Number(params.amount) || 0
    if (amount <= 0) return { success: false, error: 'El monto debe ser mayor a 0' }
    if (!params.concept.trim()) return { success: false, error: 'El concepto o motivo es obligatorio' }

    const { error } = await admin
      .from('expenses')
      .update({
        concept: params.concept.trim(),
        category: params.category.trim(),
        amount,
        payment_method: params.paymentMethod,
        beneficiary: params.beneficiary?.trim() || null,
        reference: params.reference?.trim() || null,
        notes: params.notes?.trim() || null,
      })
      .eq('id', params.id)

    if (error) return { success: false, error: error.message }
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al actualizar el gasto' }
  }
}

export async function deleteExpenseRecord(id: string) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) return { success: false, error: 'No autorizado: Inicia sesión' }

    const admin = getAdminClient()
    const { data: profile } = await admin.from('profiles').select('role, active').eq('id', user.id).maybeSingle()
    if (!profile || !profile.active) return { success: false, error: 'Acceso denegado' }

    const { error } = await admin.from('expenses').delete().eq('id', id)
    if (error) return { success: false, error: error.message }
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al eliminar el gasto' }
  }
}

export interface UpdateSaleInput {
  id: string
  customerName?: string
  customerPhone?: string | null
  paymentMethod?: string
  notes?: string | null
  status?: string
  flashSaleAmount?: number
  flashInvestmentAmount?: number
}

export async function updateSaleRecord(params: UpdateSaleInput) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) return { success: false, error: 'No autorizado: Inicia sesión' }

    const admin = getAdminClient()
    const { data: profile } = await admin.from('profiles').select('role, active').eq('id', user.id).maybeSingle()
    if (!profile || !profile.active) return { success: false, error: 'Acceso denegado' }

    const { data: order, error: fetchErr } = await admin
      .from('orders')
      .select('id, notes, total, subtotal, order_number')
      .eq('id', params.id)
      .maybeSingle()

    if (fetchErr || !order) return { success: false, error: 'Venta / Orden no encontrada' }

    const updatePayload: Record<string, any> = {}
    if (params.customerName !== undefined) updatePayload.customer_name = params.customerName.trim()
    if (params.customerPhone !== undefined) updatePayload.customer_phone = params.customerPhone?.trim() || null
    if (params.paymentMethod !== undefined) updatePayload.payment_method = params.paymentMethod
    if (params.status !== undefined) updatePayload.status = params.status

    if (order.notes?.includes('[VENTA_FLASH:') && params.flashSaleAmount !== undefined) {
      const sale = Number(params.flashSaleAmount) || 0
      const inv = Number(params.flashInvestmentAmount) || 0
      const profit = sale - inv

      const machineTag = `[VENTA_FLASH:inv=${inv}:sale=${sale}:profit=${profit}]`
      const humanTag = `[VENTA_FLASH] Inversión: RD$${inv.toLocaleString('es-DO')} | Venta: RD$${sale.toLocaleString('es-DO')} | Ganancia: RD$${profit.toLocaleString('es-DO')}`

      const cleanNotes = (params.notes ?? order.notes ?? '')
        .replace(/\[VENTA_FLASH:[^\]]+\]/g, '')
        .replace(/\[VENTA_FLASH\][^\n·]+/g, '')
        .trim()

      updatePayload.notes = [cleanNotes, machineTag, humanTag].filter(Boolean).join(' · ')
      updatePayload.total = sale
      updatePayload.subtotal = sale

      await admin.from('order_items').update({ unit_price: sale }).eq('order_id', order.id)
    } else if (params.notes !== undefined) {
      updatePayload.notes = params.notes?.trim() || null
    }

    const { error: updErr } = await admin.from('orders').update(updatePayload).eq('id', params.id)
    if (updErr) return { success: false, error: updErr.message }

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al actualizar la venta' }
  }
}

export async function deleteSaleRecord(id: string) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) return { success: false, error: 'No autorizado: Inicia sesión' }

    const admin = getAdminClient()
    const { data: profile } = await admin.from('profiles').select('role, active').eq('id', user.id).maybeSingle()
    if (!profile || !profile.active) return { success: false, error: 'Acceso denegado' }

    const { error } = await admin.from('orders').update({ status: 'cancelled' }).eq('id', id)
    if (error) return { success: false, error: error.message }
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al anular la venta' }
  }
}

export interface HistoryRecord {
  id: string
  kind: 'sale' | 'flash' | 'expense'
  date: string
  orderNumber?: number
  conceptOrClient: string
  detail: string
  paymentMethod: string
  amount: number
  costOrInvestment?: number
  profit?: number
  category?: string
  status?: string
  notes?: string | null
  beneficiary?: string | null
  reference?: string | null
  customerPhone?: string | null
}

export async function fetchVentaModuleHistory(storeId?: string, companyId?: string) {
  try {
    // Sincronizar automáticamente cualquier orden de gasto previa
    await syncLegacyGastoOrders()

    const admin = getAdminClient()

    // 1. Cargar órdenes de venta de la tienda
    let qOrders = admin
      .from('orders')
      .select('id, order_number, customer_name, customer_phone, total, subtotal, status, payment_method, notes, created_at, source, store_id, order_items(id, product_name, quantity, unit_price)')
      .order('created_at', { ascending: false })
      .limit(100)

    if (storeId) qOrders = qOrders.eq('store_id', storeId)
    if (companyId) qOrders = qOrders.eq('company_id', companyId)

    // 2. Cargar gastos asentados
    let qExpenses = admin
      .from('expenses')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100)

    if (storeId) qExpenses = qExpenses.eq('store_id', storeId)
    if (companyId) qExpenses = qExpenses.eq('company_id', companyId)

    const [ordersRes, expensesRes] = await Promise.all([qOrders, qExpenses])

    const orders = (ordersRes.data || []) as any[]
    const expenses = (expensesRes.data || []) as any[]

    const list: HistoryRecord[] = []

    for (const o of orders) {
      if (o.notes?.includes('[COTIZACION:')) continue

      const isFlash = o.notes?.includes('[VENTA_FLASH:')
      const flashMatch = o.notes?.match(/\[VENTA_FLASH:inv=([\d.]+):sale=([\d.]+):profit=([\d.]+)\]/)
      const investment = flashMatch ? Number(flashMatch[1]) : 0
      const profit = flashMatch ? Number(flashMatch[3]) : 0

      const itemsStr = (o.order_items || []).map((i: any) => `${i.quantity}x ${i.product_name}`).join(', ')

      list.push({
        id: o.id,
        kind: isFlash ? 'flash' : 'sale',
        date: o.created_at,
        orderNumber: o.order_number,
        conceptOrClient: o.customer_name || 'Cliente Mostrador',
        detail: itemsStr || (isFlash ? 'Venta Flash sin inventario' : 'Venta POS Mostrador'),
        paymentMethod: o.payment_method || 'efectivo',
        amount: Number(o.total || 0),
        costOrInvestment: investment,
        profit: profit,
        status: o.status,
        notes: o.notes,
        customerPhone: o.customer_phone,
      })
    }

    for (const e of expenses) {
      list.push({
        id: e.id,
        kind: 'expense',
        date: e.created_at,
        conceptOrClient: e.concept,
        detail: `Cat: ${e.category}${e.beneficiary ? ` · Proveedor: ${e.beneficiary}` : ''}${e.reference ? ` · Ref: ${e.reference}` : ''}`,
        paymentMethod: e.payment_method || 'efectivo',
        amount: Number(e.amount || 0),
        category: e.category,
        notes: e.notes,
        beneficiary: e.beneficiary,
        reference: e.reference,
      })
    }

    list.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())

    return { success: true, history: list }
  } catch (err: any) {
    console.error('Error fetching venta module history:', err)
    return { success: false, error: err?.message || 'Error al cargar historial' }
  }
}

export interface QuotationItemInput {
  productId?: string | null
  name: string
  sku?: string | null
  price: number
  quantity: number
}

export interface QuotationInput {
  storeId: string
  customerId?: string | null
  customerName?: string | null
  customerPhone?: string | null
  items: QuotationItemInput[]
  discountAmount?: number
  notes?: string | null
}

export async function createQuotationOrder(params: QuotationInput) {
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
      .select('id, role, active')
      .eq('id', user.id)
      .maybeSingle()

    if (!profile || !profile.active) {
      return { success: false, error: 'Acceso denegado: Tu cuenta no tiene permisos para crear cotizaciones' }
    }

    if (!params.storeId) {
      return { success: false, error: 'Selecciona un punto de venta válido' }
    }

    if (!params.items || params.items.length === 0) {
      return { success: false, error: 'Agrega al menos un producto a la cotización' }
    }

    const subtotal = params.items.reduce((acc, it) => acc + (Number(it.price) || 0) * (Number(it.quantity) || 1), 0)
    const discount = Math.max(0, Number(params.discountAmount) || 0)
    const total = Math.max(0, subtotal - discount)

    if (total <= 0) {
      return { success: false, error: 'El monto total de la cotización debe ser mayor a 0' }
    }

    const machineTag = `[COTIZACION:valid_days=7:total=${total}:subtotal=${subtotal}:discount=${discount}]`
    const humanTag = `[COTIZACIÓN] Válido por 7 días · Los precios pueden variar · No reserva inventario`
    const fullNotes = [params.notes?.trim(), machineTag, humanTag].filter(Boolean).join(' · ')

    // Insertar orden como cotización (stock_committed: false para NO descontar ni reservar stock)
    const { data: order, error: orderErr } = await admin
      .from('orders')
      .insert({
        source: 'pos',
        store_id: params.storeId,
        customer_id: params.customerId || null,
        customer_name: params.customerName?.trim() || 'Cliente Cotización',
        customer_phone: params.customerPhone?.trim() || null,
        delivery_method: 'pickup',
        status: 'pending',
        stock_committed: false, // NO RESERVA NI AFECTA INVENTARIO
        payment_method: 'cotizacion',
        subtotal: subtotal,
        discount_percent: 0,
        discount_fixed: discount,
        discount_amount: discount,
        shipping: 0,
        total: total,
        notes: fullNotes,
        created_by: user.id,
      })
      .select('id, order_number, total, subtotal, discount_amount, customer_name, customer_phone, created_at, notes')
      .single()

    if (orderErr || !order) {
      console.error('Error insertando cotización en Supabase:', orderErr)
      return { success: false, error: orderErr?.message || 'Error al guardar la cotización' }
    }

    const itemsPayload = params.items.map((it) => ({
      order_id: order.id,
      product_id: it.productId || null,
      product_name: it.name,
      sku: it.sku || null,
      quantity: Math.max(1, Number(it.quantity) || 1),
      unit_price: Number(it.price) || 0,
    }))

    const { error: itemsErr } = await admin.from('order_items').insert(itemsPayload)
    if (itemsErr) {
      console.warn('Aviso: error insertando items de cotización:', itemsErr.message)
    }

    return {
      success: true,
      quotation: {
        id: order.id,
        order_number: order.order_number,
        total: order.total,
        subtotal: order.subtotal,
        discount_amount: order.discount_amount,
        customer_name: order.customer_name,
        customer_phone: order.customer_phone,
        created_at: order.created_at,
        notes: order.notes,
        items: params.items,
      },
    }
  } catch (err: any) {
    console.error('Excepción en createQuotationOrder:', err)
    return { success: false, error: err?.message || 'Error inesperado al crear cotización' }
  }
}

export interface FinancialOverviewParams {
  companyId?: string | null
  storeId?: string | null
  startDate?: string | null
  endDate?: string | null
}

/**
 * Consulta de datos financieros en el servidor con cliente administrativo.
 * Se salta el RLS de Supabase garantizando que los gastos y órdenes siempre se muestren.
 */
export async function fetchFinancialOverviewAction(params?: FinancialOverviewParams) {
  try {
    const admin = getAdminClient()

    // 1. Órdenes
    let qOrders = admin
      .from('orders')
      .select('id, order_number, total, subtotal, created_at, source, status, notes, payment_method, customer_name, store_id, company_id')
      .neq('status', 'cancelled')
      .order('created_at', { ascending: false })

    if (params?.startDate) qOrders = qOrders.gte('created_at', params.startDate)
    if (params?.endDate) qOrders = qOrders.lte('created_at', params.endDate)
    if (params?.storeId) qOrders = qOrders.eq('store_id', params.storeId)
    if (params?.companyId) qOrders = qOrders.or(`company_id.eq.${params.companyId},company_id.is.null`)

    // 2. Gastos
    let qExpenses = admin
      .from('expenses')
      .select('*')
      .order('created_at', { ascending: false })

    if (params?.startDate) qExpenses = qExpenses.gte('created_at', params.startDate)
    if (params?.endDate) qExpenses = qExpenses.lte('created_at', params.endDate)
    if (params?.storeId) qExpenses = qExpenses.eq('store_id', params.storeId)
    if (params?.companyId) qExpenses = qExpenses.or(`company_id.eq.${params.companyId},company_id.is.null`)

    // 3. Colaboradores
    let qCollabs = admin.from('collaborator_sales').select('id, total_amount, total_commission, created_at')
    if (params?.startDate) qCollabs = qCollabs.gte('created_at', params.startDate)
    if (params?.endDate) qCollabs = qCollabs.lte('created_at', params.endDate)

    const [ordersRes, expensesRes, collabsRes] = await Promise.all([qOrders, qExpenses, qCollabs])

    const rawOrders = (ordersRes.data || []) as any[]
    const expensesDb = (expensesRes.data || []) as any[]
    const collabSales = (collabsRes.data || []) as any[]

    // Extraer gastos legados si quedaron en notes de órdenes previas
    const legacyExpenses: typeof expensesDb = []
    rawOrders.forEach((o) => {
      const match = o.notes?.match(/\[GASTO:amount=([\d.]+):category=([^\]]+)\]/)
      if (match) {
        legacyExpenses.push({
          id: o.id,
          amount: Number(match[1]) || 0,
          category: match[2] || 'General',
          concept: o.customer_name || 'Gasto General',
          created_at: o.created_at,
          payment_method: o.payment_method,
          beneficiary: null,
          reference: null,
          notes: o.notes,
          store_id: o.store_id,
        })
      }
    })

    const allOrders = rawOrders.filter((o) => !o.notes?.includes('[GASTO:') && !o.notes?.includes('[COTIZACION:'))
    const allExpenses = [...expensesDb, ...legacyExpenses]

    return {
      success: true,
      orders: allOrders,
      expenses: allExpenses,
      collabSales: collabSales,
    }
  } catch (err: any) {
    console.error('Error en fetchFinancialOverviewAction:', err)
    return {
      success: false,
      error: err?.message || 'Error al obtener datos financieros',
      orders: [],
      expenses: [],
      collabSales: [],
    }
  }
}

