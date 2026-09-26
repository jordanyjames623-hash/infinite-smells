'use server'

import { createClient } from '@supabase/supabase-js'

function getAdminClient() {
  const adminUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://fmfcepxbpkrbpyivguni.supabase.co'
  const fallbackKey =
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZtZmNlcHhicGtyYnB5aXZndW5pIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODk4Njc1MDMsImV4cCI6MjEwNTQ0MzUwM30._OMupu-jXcACJT-D6YJBt00JHyhXglomLZwnGo4XrkU'

  let rawKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    fallbackKey

  let adminKey = String(rawKey).replace(/['"\s]/g, '').trim()
  if (!adminKey) adminKey = fallbackKey

  return createClient(adminUrl, adminKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

// Actualiza de inmediato el pedido en el servidor al momento de hacer el checkout en /carrito
export async function finalizeCheckout(orderNumber: number, payload: Record<string, any>) {
  try {
    const admin = getAdminClient()
    const { error } = await admin
      .from('orders')
      .update(payload)
      .eq('order_number', Number(orderNumber))

    if (error) {
      console.error('Error al actualizar orden en finalizeCheckout:', error)
      return { success: false, error: error.message }
    }
    return { success: true }
  } catch (err: any) {
    console.error('Excepción en finalizeCheckout:', err)
    return { success: false, error: err?.message || 'Error desconocido' }
  }
}

// Registra la comisión al colaborador y aplica el descuento en la orden si faltaba
export async function registerCommission(orderIdentifier: number | string) {
  try {
    const admin = getAdminClient()

    // 1. Buscar la orden por order_number o por id (UUID)
    let query = admin.from('orders').select('*')
    const parsedNum = Number(orderIdentifier)
    if (!isNaN(parsedNum) && parsedNum > 0) {
      query = query.eq('order_number', parsedNum)
    } else {
      query = query.eq('id', String(orderIdentifier))
    }

    const { data: order, error: orderErr } = await query.maybeSingle()

    if (orderErr) {
      return { success: false, error: `Error DB al buscar orden: ${orderErr.message}` }
    }
    if (!order) {
      return { success: false, error: `Orden #${orderIdentifier} no encontrada en la base de datos` }
    }

    // 2. Prevenir pagos de comisión duplicados
    const { data: existing } = await admin
      .from('collaborator_sales')
      .select('id')
      .eq('order_id', order.id)
      .maybeSingle()

    if (existing) {
      return { success: true, message: 'Comisión ya registrada previamente' }
    }

    // 3. Extraer el colaborador: primero de code_used, luego de las notas
    let code = (order.code_used || '').trim()
    let collabId: string | null = null

    if (!code && order.notes) {
      // Regex flexible para: [Colaborador: maria (MARIA-1J) ID:65567228-f1fe-44d8-8ed1-2228e53a7c2d]
      const match = order.notes.match(/Colaborador:\s*([^(\]]+)?\s*\(([^)]+)\)(?:\s*ID:([a-f0-9-]+))?/i)
      if (match) {
        code = match[2]?.trim() || ''
        collabId = match[3]?.trim() || null
      } else {
        const simple = order.notes.match(/\(([^)]+)\)/)
        code = simple ? simple[1]?.trim() : ''
      }
    }

    // Si el pedido no proviene de ningún colaborador, simplemente continuar
    if (!code && !collabId) {
      return { success: true, message: 'Pedido regular sin colaborador' }
    }

    // 4. Validar el colaborador en la base de datos
    let collab = null
    if (collabId) {
      const { data } = await admin.from('collaborators').select('*').eq('id', collabId).maybeSingle()
      collab = data
    }
    if (!collab && code) {
      const { data } = await admin.from('collaborators').select('*').ilike('code', code).maybeSingle()
      collab = data
    }

    if (!collab) {
      return { success: false, error: `Colaborador no encontrado con código: ${code}` }
    }

    // 5. Cálculos exactos
    const subtotal = Number(order.subtotal || 0)
    const discountPct = Number(collab.discount_percent || 0)
    const commissionPct = Number(collab.commission_percent || 0)

    const discountAmount =
      Number(order.discount_amount) > 0 ? Number(order.discount_amount) : Math.round((subtotal * discountPct) / 100)
    const finalTotal =
      Number(order.total) < subtotal
        ? Number(order.total)
        : Math.max(0, subtotal - discountAmount + Number(order.shipping || 0))
    const commissionAmount = Math.round((subtotal * commissionPct) / 100)

    // 6. Asegurar que la orden guarde el descuento y el código
    await admin
      .from('orders')
      .update({
        code_used: collab.code,
        discount_amount: discountAmount,
        total: finalTotal,
      })
      .eq('id', order.id)

    // 7. Insertar el registro en collaborator_sales
    const { error: insertErr } = await admin.from('collaborator_sales').insert({
      collaborator_id: collab.id,
      order_id: order.id,
      total_amount: subtotal,
      total_commission: commissionAmount,
    })

    if (insertErr) {
      return { success: false, error: `Error al insertar en collaborator_sales: ${insertErr.message}` }
    }

    return { success: true }
  } catch (err: any) {
    console.error('Error en registerCommission:', err)
    return { success: false, error: err?.message || 'Error desconocido al registrar comisión' }
  }
}
