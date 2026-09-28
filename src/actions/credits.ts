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
