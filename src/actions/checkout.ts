'use server'

import { createClient } from '@supabase/supabase-js'

export async function finalizeCheckout(orderNumber: number, payload: any) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!supabaseUrl || !supabaseServiceKey) return { success: false, error: 'Credenciales faltantes' }

  const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey)

  Object.keys(payload).forEach(k => payload[k] === undefined && delete payload[k])
  const { error } = await supabaseAdmin.from('orders').update(payload).eq('order_number', orderNumber)
  return { success: !error, error: error?.message }
}

export async function registerCommission(orderNumber: number, collaboratorCode: string, subtotal: number) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!supabaseUrl || !supabaseServiceKey) return { success: false, error: 'Credenciales faltantes' }

  const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey)

  try {
    const { data: collab } = await supabaseAdmin.from('collaborators').select('id, commission_percent').ilike('code', collaboratorCode).single()
    if (!collab) return { success: false, error: 'Colaborador no encontrado' }

    const { data: order } = await supabaseAdmin.from('orders').select('id').eq('order_number', orderNumber).single()
    if (!order) return { success: false, error: 'Orden no encontrada' }

    const { data: existing } = await supabaseAdmin.from('collaborator_sales').select('id').eq('order_id', order.id).maybeSingle()
    if (existing) return { success: true }

    const { error } = await supabaseAdmin.from('collaborator_sales').insert({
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
