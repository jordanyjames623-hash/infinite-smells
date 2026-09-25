'use server'
import { createClient } from '@supabase/supabase-js'

export async function registerCommission(orderNumber, collaboratorCode, subtotal) {
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY)
  try {
    const { data: collab } = await admin.from('collaborators').select('id, commission_percent').eq('code', collaboratorCode).eq('active', true).single()
    if (!collab) return { success: false, error: 'Colaborador inválido' }

    const { data: order } = await admin.from('orders').select('id').eq('order_number', orderNumber).single()
    if (!order) return { success: false, error: 'Orden no encontrada' }

    const { error } = await admin.from('collaborator_sales').insert({
      collaborator_id: collab.id, order_id: order.id, total_amount: subtotal, total_commission: subtotal * (collab.commission_percent / 100)
    })
    return { success: !error, error: error?.message }
  } catch (err) {
    return { success: false, error: err.message }
  }
}

export async function finalizeCheckout(orderNumber, payload) {
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY)
  // Limpia valores nulos para evitar choques en Supabase
  Object.keys(payload).forEach(k => payload[k] === undefined && delete payload[k])
  await admin.from('orders').update(payload).eq('order_number', orderNumber)
  return { success: true }
}
