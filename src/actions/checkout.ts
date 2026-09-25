'use server'

import { createClient } from '@supabase/supabase-js'

export async function registerCommission(orderNumber: number, collaboratorCode: string, subtotal: number) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!supabaseUrl || !supabaseServiceKey) return { success: false, error: 'Faltan credenciales' }

  const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey)

  try {
    const { data: collab, error: collabError } = await supabaseAdmin
      .from('collaborators')
      .select('id, commission_percent')
      .eq('code', collaboratorCode)
      .eq('active', true)
      .single()

    if (collabError || !collab) throw new Error('Colaborador inválido')

    const { data: order, error: orderError } = await supabaseAdmin
      .from('orders')
      .select('id')
      .eq('order_number', orderNumber)
      .single()

    if (orderError || !order) throw new Error('Orden no encontrada')

    const { error: commissionError } = await supabaseAdmin
      .from('collaborator_sales')
      .insert({
        collaborator_id: collab.id,
        order_id: order.id,
        total_amount: subtotal,
        total_commission: subtotal * (collab.commission_percent / 100),
      })

    if (commissionError) throw commissionError
    return { success: true }
  } catch (error: any) {
    return { success: false, error: error.message }
  }
}


export async function finalizeCheckout(orderNumber: number, payload: any) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!supabaseUrl || !supabaseServiceKey) return { success: false }

  const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey)
  const { error } = await supabaseAdmin.from('orders').update(payload).eq('order_number', orderNumber)
  return { success: !error }
}
