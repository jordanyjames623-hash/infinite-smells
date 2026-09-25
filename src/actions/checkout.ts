'use server'
import { createClient } from '@supabase/supabase-js'

export async function finalizeCheckout(orderNumber: number, payload: any) {
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
  Object.keys(payload).forEach(k => payload[k] === undefined && delete payload[k])
  const { error } = await admin.from('orders').update(payload).eq('order_number', orderNumber)
  return { success: !error, error: error?.message }
}

export async function registerCommission(orderNumber: number, collabCodeOrId: string, subtotal: number) {
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
  try {
    let collab;
    if (collabCodeOrId.includes('-')) {
      const { data } = await admin.from('collaborators').select('id, commission_percent').eq('id', collabCodeOrId).single()
      collab = data;
    } else {
      const { data } = await admin.from('collaborators').select('id, commission_percent').ilike('code', collabCodeOrId.trim()).single()
      collab = data;
    }

    if (!collab) return { success: false, error: 'Colaborador no encontrado' }

    const { data: order } = await admin.from('orders').select('id').eq('order_number', orderNumber).single()
    if (!order) return { success: false, error: 'Orden no encontrada' }

    const { data: existing } = await admin.from('collaborator_sales').select('id').eq('order_id', order.id).maybeSingle()
    if (existing) return { success: true }

    const { error } = await admin.from('collaborator_sales').insert({
      collaborator_id: collab.id,
      order_id: order.id,
      total_amount: subtotal,
      total_commission: subtotal * (collab.commission_percent / 100)
    })

    if (error) throw error
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message }
  }
}
