'use server'

import { getAdminClient } from '@/lib/supabase/admin'
import { createSupabaseServer } from '@/lib/supabase/server'

export interface ApplyAbonoInput {
  orderId: string
  amount: number
  notes?: string | null
  paymentMethod?: string | null
  storeId?: string | null
  companyId?: string | null
}

export async function applyAbonoAction(params: ApplyAbonoInput) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) {
      return { success: false, error: 'No autorizado: Debes iniciar sesión como personal' }
    }

    const admin = getAdminClient()

    // 1. Obtener la orden actual
    const { data: order, error: orderErr } = await admin
      .from('orders')
      .select('id, total, pending_amount, order_number, customer_name, store_id, company_id')
      .eq('id', params.orderId)
      .single()

    if (orderErr || !order) {
      return { success: false, error: 'Factura/Orden no encontrada' }
    }

    const monto = Number(params.amount)
    if (monto <= 0) {
      return { success: false, error: 'El monto del abono debe ser mayor a 0' }
    }

    const saldoActual =
      order.pending_amount !== null && order.pending_amount !== undefined
        ? Number(order.pending_amount)
        : Number(order.total)

    const nuevoPendiente = Math.max(0, saldoActual - monto)

    // 2. Registrar el pago en order_payments si existe la tabla
    try {
      await admin.from('order_payments').insert({
        order_id: order.id,
        amount: monto,
        payment_method: params.paymentMethod || 'efectivo',
        notes: params.notes || 'Abono a crédito',
      })
    } catch {
      // Ignorar si no existe la tabla order_payments
    }

    // 3. Actualizar la orden con el nuevo saldo pendiente y estado
    const { error: updateErr } = await admin
      .from('orders')
      .update({
        pending_amount: nuevoPendiente,
        credit_status: nuevoPendiente === 0 ? 'paid' : 'pending',
      })
      .eq('id', order.id)

    if (updateErr) {
      return { success: false, error: updateErr.message }
    }

    // 4. Si el abono se cobró en efectivo, ingresar el dinero al turno de caja abierto de la sucursal
    try {
      const pm = (params.paymentMethod || 'efectivo').toLowerCase()
      const targetStore = params.storeId || order.store_id

      if ((pm === 'efectivo' || pm.includes('efectivo')) && targetStore) {
        const { data: shift } = await admin
          .from('cash_shifts')
          .select('id, expected_cash')
          .eq('store_id', targetStore)
          .eq('status', 'open')
          .order('opened_at', { ascending: false })
          .limit(1)
          .maybeSingle()

        if (shift) {
          const reason = `Abono a crédito factura #${order.order_number || order.id.slice(0, 6)} (${order.customer_name || 'Cliente'})`
          await admin.from('cash_movements').insert({
            shift_id: shift.id,
            type: 'in',
            amount: monto,
            reason,
          })

          const newExpected = Number(shift.expected_cash || 0) + monto
          await admin.from('cash_shifts').update({ expected_cash: newExpected }).eq('id', shift.id)
        }
      }
    } catch (cashErr) {
      console.warn('Aviso registrando abono en turno de caja:', cashErr)
    }

    return {
      success: true,
      orderNumber: order.order_number,
      nuevoPendiente,
    }
  } catch (err: any) {
    console.error('Excepción en applyAbonoAction:', err)
    return { success: false, error: err?.message || 'Error inesperado al aplicar abono' }
  }
}

export async function updateDueDateAction(orderId: string, dueDate: string) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) {
      return { success: false, error: 'No autorizado' }
    }

    const admin = getAdminClient()

    const { error } = await admin
      .from('orders')
      .update({
        due_date: new Date(dueDate).toISOString(),
      })
      .eq('id', orderId)

    if (error) {
      return { success: false, error: error.message }
    }

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al actualizar fecha de vencimiento' }
  }
}

export interface RegisterCreditSaleInput {
  orderNumber?: number
  orderId?: string
  total: number
  storeId?: string | null
  companyId?: string | null
}

/**
 * Registra o asegura una venta a crédito inicializando saldo pendiente y estado.
 */
export async function registerCreditSaleOrderAction(params: RegisterCreditSaleInput) {
  try {
    const admin = getAdminClient()
    const defaultDue = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
    const tot = Number(params.total) || 0

    let query = admin.from('orders').update({
      pending_amount: tot,
      credit_status: 'pending',
      due_date: defaultDue,
      payment_method: 'credito',
    })

    if (params.orderId) {
      query = query.eq('id', params.orderId)
    } else if (params.orderNumber) {
      query = query.eq('order_number', params.orderNumber)
    } else {
      return { success: false, error: 'Identificador de orden no provisto' }
    }

    const { error } = await query
    if (error) {
      console.error('Error registrando venta a crédito:', error)
      return { success: false, error: error.message }
    }

    return { success: true }
  } catch (err: any) {
    console.error('Excepción en registerCreditSaleOrderAction:', err)
    return { success: false, error: err?.message || 'Error registrando crédito' }
  }
}

/**
 * Carga todos los créditos por cobrar de forma robusta con cliente administrativo.
 * Incluye auto-reconciliación para asegurar que cualquier orden a crédito sin saldo pendiente
 * inicializado se repare y muestre de inmediato en Cuentas por Cobrar.
 */
export async function fetchCreditsAction(companyId?: string | null) {
  try {
    const admin = getAdminClient()

    // Buscar cualquier orden con método de pago crédito (tolerante a mayúsculas, acentos o variaciones)
    let query = admin
      .from('orders')
      .select('id, order_number, created_at, customer_name, customer_phone, total, pending_amount, due_date, payment_method, credit_status, status, company_id, store_id')
      .or('payment_method.ilike.%credit%,credit_status.eq.pending,credit_status.eq.partial')
      .neq('status', 'cancelled')
      .order('created_at', { ascending: false })

    if (companyId) {
      query = query.or(`company_id.eq.${companyId},company_id.is.null`)
    }

    const { data: rows, error } = await query

    if (error) {
      console.error('Error consultando créditos en Supabase:', error)
      return { success: false, error: error.message, credits: [] }
    }

    const cleaned: any[] = []

    for (const o of (rows || [])) {
      if (o.status === 'cancelled') continue
      if (o.credit_status === 'paid') continue

      let pending =
        o.pending_amount !== null && o.pending_amount !== undefined
          ? Number(o.pending_amount)
          : null

      // Si el monto pendiente no estaba asignado o quedó en 0 por defecto pero no está pagado
      if (pending === null || (pending === 0 && o.credit_status !== 'paid')) {
        pending = Number(o.total || 0)
        const defaultDue =
          o.due_date ||
          new Date(new Date(o.created_at).getTime() + 30 * 24 * 60 * 60 * 1000).toISOString()

        // Auto-reconciliación en segundo plano en la base de datos
        await admin
          .from('orders')
          .update({
            pending_amount: pending,
            credit_status: 'pending',
            due_date: defaultDue,
            payment_method: 'credito',
          })
          .eq('id', o.id)

        o.pending_amount = pending
        o.credit_status = 'pending'
        o.due_date = defaultDue
        o.payment_method = 'credito'
      }

      if (pending > 0) {
        cleaned.push(o)
      }
    }

    return { success: true, credits: cleaned }
  } catch (err: any) {
    console.error('Excepción en fetchCreditsAction:', err)
    return { success: false, error: err?.message || 'Error al cargar créditos', credits: [] }
  }
}
