'use server'
import { createClient } from '@supabase/supabase-js'

export async function finalizeCheckout(orderNumber: number, payload: any) {
  // Función inactiva: el servidor ahora se encarga de todo automáticamente
  return { success: true }
}

export async function registerCommission(orderNumber: number) {
  const adminUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const adminKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!adminUrl || !adminKey) return { success: false, error: 'Faltan llaves de servidor' }

  const admin = createClient(adminUrl, adminKey)

  try {
    // 1. Leer el pedido intacto
    const { data: order } = await admin.from('orders').select('*').eq('order_number', orderNumber).single()
    if (!order) return { success: false, error: 'Orden no encontrada' }

    // 2. Prevenir pagos duplicados
    const { data: existing } = await admin.from('collaborator_sales').select('id').eq('order_id', order.id).maybeSingle()
    if (existing) return { success: true }

    // 3. Buscar el código en las notas de texto
    if (!order.notes || !order.notes.includes('[Colaborador:')) return { success: true }
    const match = order.notes.match(/Colaborador: .*?\((.*?)\)/)
    const code = match ? match[1].trim() : null
    if (!code) return { success: false, error: 'No se pudo extraer el código' }

    // 4. Validar el colaborador
    const { data: collab } = await admin.from('collaborators').select('*').ilike('code', code).single()
    if (!collab) return { success: false, error: 'Código de colaborador inválido: ' + code }

    // 5. Calcular la matemática exacta
    const subtotal = Number(order.subtotal)
    const discountAmount = Math.round(subtotal * (Number(collab.discount_percent || 0) / 100))
    const finalTotal = Math.max(0, subtotal - discountAmount)
    const commissionAmount = subtotal * (Number(collab.commission_percent || 0) / 100)

    // 6. SANAR EL PEDIDO: Aplica el descuento por la fuerza
    const { error: updateErr } = await admin.from('orders').update({
      code_used: collab.code,
      discount_amount: discountAmount,
      total: finalTotal
    }).eq('id', order.id)
    if (updateErr) throw updateErr

    // 7. PAGAR COMISIÓN
    const { error: insertErr } = await admin.from('collaborator_sales').insert({
      collaborator_id: collab.id,
      order_id: order.id,
      total_amount: subtotal,
      total_commission: commissionAmount
    })
    if (insertErr) throw insertErr

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message }
  }
}
