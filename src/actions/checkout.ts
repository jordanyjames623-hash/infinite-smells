'use server'

import { createClient } from '@supabase/supabase-js'
import { createSupabaseServer } from '@/lib/supabase/server'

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

// Actualiza de forma segura el pedido tras el checkout web (protegido contra Mass Assignment e IDOR)
export async function finalizeCheckout(orderNumber: number, payload: Record<string, any>) {
  try {
    const num = Number(orderNumber)
    if (isNaN(num) || num <= 0) {
      return { success: false, error: 'Número de orden inválido' }
    }

    const admin = getAdminClient()

    // 1. Verificar existencia y estado del pedido (solo modificable si está pendiente)
    const { data: order, error: fetchErr } = await admin
      .from('orders')
      .select('id, order_number, status, subtotal, shipping')
      .eq('order_number', num)
      .maybeSingle()

    if (fetchErr || !order) {
      return { success: false, error: 'Pedido no encontrado' }
    }

    if (order.status !== 'pending') {
      return { success: false, error: 'El pedido ya fue procesado y no puede ser alterado' }
    }

    // 2. Lista blanca estricta de campos permitidos (prevención de Mass Assignment)
    const safeUpdate: Record<string, any> = {}

    if (typeof payload.payment_method === 'string') {
      safeUpdate.payment_method = payload.payment_method.slice(0, 100)
    }
    if (payload.payment_reference === null || typeof payload.payment_reference === 'string') {
      safeUpdate.payment_reference = payload.payment_reference ? String(payload.payment_reference).slice(0, 100) : null
    }
    if (payload.receipt_url === null || (typeof payload.receipt_url === 'string' && payload.receipt_url.startsWith('https://'))) {
      safeUpdate.receipt_url = payload.receipt_url
    }
    if (payload.notes === null || typeof payload.notes === 'string') {
      safeUpdate.notes = payload.notes ? String(payload.notes).slice(0, 1000) : null
    }

    // Si viene código de colaborador, validar en servidor antes de recalcular cualquier monto
    if (typeof payload.code_used === 'string' && payload.code_used.trim()) {
      const code = payload.code_used.trim().toUpperCase()
      const { data: collab } = await admin
        .from('collaborators')
        .select('code, discount_percent, active')
        .ilike('code', code)
        .eq('active', true)
        .maybeSingle()

      if (collab && collab.discount_percent > 0) {
        const subtotal = Number(order.subtotal || 0)
        const discountAmount = Math.round((subtotal * Number(collab.discount_percent)) / 100)
        const finalTotal = Math.max(0, subtotal - discountAmount + Number(order.shipping || 0))

        safeUpdate.code_used = collab.code
        safeUpdate.discount_amount = discountAmount
        safeUpdate.total = finalTotal
      }
    }

    const { error: updateErr } = await admin
      .from('orders')
      .update(safeUpdate)
      .eq('order_number', num)
      .eq('status', 'pending')

    if (updateErr) {
      console.error('Error al actualizar orden en finalizeCheckout:', updateErr)
      return { success: false, error: 'No se pudo actualizar el pedido' }
    }

    return { success: true }
  } catch (err: any) {
    console.error('Excepción en finalizeCheckout:', err)
    return { success: false, error: 'Error procesando checkout' }
  }
}

// Registra la comisión al colaborador y aplica el descuento en la orden si faltaba
export async function registerCommission(orderIdentifier: number | string) {
  try {
    // Control de acceso: requiere sesión activa de personal
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) {
      return { success: false, error: 'Acceso no autorizado' }
    }

    const admin = getAdminClient()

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
      return { success: false, error: `Orden #${orderIdentifier} no encontrada` }
    }

    // Prevenir comisiones duplicadas
    const { data: existing } = await admin
      .from('collaborator_sales')
      .select('id')
      .eq('order_id', order.id)
      .maybeSingle()

    if (existing) {
      return { success: true, message: 'Comisión ya registrada previamente' }
    }

    let code = (order.code_used || '').trim()
    let collabId: string | null = null

    if (!code && order.notes) {
      const match = order.notes.match(/Colaborador:\s*([^(\]]+)?\s*\((\d+)\)(?:\s*ID:([a-f0-9-]+))?/i)
      if (match) {
        code = match[2]?.trim() || ''
        collabId = match[3]?.trim() || null
      } else {
        const simple = order.notes.match(/\(([^)]+)\)/)
        code = simple ? simple[1]?.trim() : ''
      }
    }

    if (!code && !collabId) {
      return { success: true, message: 'Pedido regular sin colaborador' }
    }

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

    await admin
      .from('orders')
      .update({
        code_used: collab.code,
        discount_amount: discountAmount,
        total: finalTotal,
      })
      .eq('id', order.id)

    const { error: insertErr } = await admin.from('collaborator_sales').insert({
      collaborator_id: collab.id,
      order_id: order.id,
      total_amount: subtotal,
      total_commission: commissionAmount,
    })

    if (insertErr) {
      return { success: false, error: `Error registrando comisión: ${insertErr.message}` }
    }

    return { success: true }
  } catch (err: any) {
    console.error('Error en registerCommission:', err)
    return { success: false, error: 'Error inesperado al registrar comisión' }
  }
}
