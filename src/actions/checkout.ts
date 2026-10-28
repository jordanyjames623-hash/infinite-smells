'use server'

import { getAdminClient } from '@/lib/supabase/admin'
import { verifyServerTenantAccess } from '@/lib/serverAuth'
import { createSupabaseServer } from '@/lib/supabase/server'
import { checkRateLimit, getClientIp } from '@/lib/rateLimit'

// Verificación segura de código de colaborador en servidor (evita exponer la tabla a lecturas públicas)
export async function verifyCollaboratorCode(code: string) {
  try {
    const cleanCode = (code || '').trim().toUpperCase().slice(0, 30)
    if (!cleanCode) {
      return { success: false, error: 'Código de colaboración vacío' }
    }

    // SEC-021: mismo rate limit DB de los códigos mayoristas (6/min por IP
    // real). Sin él, los códigos (MARIA-1J y patrones adivinables) se podían
    // enumerar sin freno.
    const codeLimit = await checkRateLimit('collab-code', getClientIp(), 6, 60_000)
    if (!codeLimit.allowed) {
      return { success: false, error: 'Demasiados intentos, espera un minuto.' }
    }

    const admin = getAdminClient()
    const { data: collab, error } = await admin
      .from('collaborators')
      .select('id, name, code, discount_percent, active')
      .ilike('code', cleanCode)
      .eq('active', true)
      .maybeSingle()

    if (error || !collab) {
      return { success: false, error: 'El código de colaboración no existe o no está activo.' }
    }

    return {
      success: true,
      collab: {
        id: collab.id,
        name: collab.name,
        code: collab.code || cleanCode,
        discount_percent: Number(collab.discount_percent || 0),
      },
    }
  } catch {
    return { success: false, error: 'Error al verificar el código.' }
  }
}

// Actualiza de forma segura el pedido tras el checkout web (protegido contra Mass Assignment e IDOR)
export async function finalizeCheckout(
  orderNumber: number,
  payload: Record<string, any>,
  checkoutToken?: string,
) {
  try {
    const num = Number(orderNumber)
    if (isNaN(num) || num <= 0) {
      return { success: false, error: 'Número de orden inválido' }
    }

    // SEC-011: el token de checkout es OBLIGATORIO. Sin él, nadie (ni el
    // propio cliente) puede reescribir un pedido pendiente ajeno o propio.
    if (!checkoutToken || typeof checkoutToken !== 'string' || !checkoutToken.trim()) {
      return { success: false, error: 'Pedido no encontrado o token de seguridad inválido' }
    }
    const cleanToken = checkoutToken.trim()

    const admin = getAdminClient()

    // 1. Verificar existencia y estado del pedido (solo modificable si está pendiente)
    let query = admin
      .from('orders')
      .select('id, order_number, status, subtotal, shipping, checkout_token')
      .eq('order_number', num)

    query = query.eq('checkout_token', cleanToken)

    const { data: order, error: fetchErr } = await query.maybeSingle()

    if (fetchErr || !order) {
      return { success: false, error: 'Pedido no encontrado o token de seguridad inválido' }
    }

    if (order.status !== 'pending') {
      return { success: false, error: 'El pedido ya fue procesado y no puede ser alterado' }
    }

    // 2. Lista blanca estricta de campos permitidos (prevención de Mass Assignment)
    const safeUpdate: Record<string, any> = {}

    if (typeof payload.payment_method === 'string') {
      safeUpdate.payment_method = payload.payment_method.slice(0, 100)
    }
    if (typeof payload.delivery_method === 'string') {
      safeUpdate.delivery_method = payload.delivery_method.slice(0, 100)
    }
    // SEC-011: subtotal, envío y total NUNCA se aceptan del cliente.
    // Quedan los valores guardados en el pedido (la RPC
    // finalize_catalog_order ya persistió los totales al crear el flujo
    // de pago); solo método/referencia/notas/código son editables, y el
    // descuento de colaborador se recalcula en servidor más abajo.
    if (payload.payment_reference === null || typeof payload.payment_reference === 'string') {
      safeUpdate.payment_reference = payload.payment_reference ? String(payload.payment_reference).slice(0, 100) : null
    }
    if (payload.receipt_url === null || (typeof payload.receipt_url === 'string' && payload.receipt_url.startsWith('https://'))) {
      safeUpdate.receipt_url = encodeURI(payload.receipt_url.replace(/["'<>]/g, '').trim())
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

    let updateQuery = admin
      .from('orders')
      .update(safeUpdate)
      .eq('id', order.id)
      .eq('status', 'pending')

    updateQuery = updateQuery.eq('checkout_token', cleanToken)

    const { error: updateErr } = await updateQuery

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

    // Verificación de rol administrativo en profiles
    const { data: profile } = await admin
      .from('profiles')
      .select('role, active')
      .eq('id', user.id)
      .maybeSingle()

    if (!profile || !profile.active || !['admin', 'manager'].includes(profile.role)) {
      return { success: false, error: 'Permisos insuficientes para registrar comisiones' }
    }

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

    // SEC-015: la empresa del pedido manda (antes un admin de A podía
    // comisionar pedidos de B y reescribir sus totales).
    const commCompanyId = (order as any).company_id as string | null
    const commAuth = await verifyServerTenantAccess(commCompanyId)
    if (!commAuth.authorized || (!commCompanyId && !commAuth.isSuperAdmin)) {
      return { success: false, error: 'No autorizado' }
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

    // SEC-015: el colaborador debe ser de la misma empresa del pedido
    // (los colaboradores heredados sin empresa se toleran).
    if (
      (collab as any).company_id &&
      commCompanyId &&
      (collab as any).company_id !== commCompanyId
    ) {
      return { success: false, error: 'El colaborador no pertenece a la empresa del pedido' }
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
      // SEC-015: idempotencia ante carrera (dos llamadas simultáneas):
      // la restricción única por pedido (migración P2) convierte el segundo
      // insert en 23505, que significa "ya registrada", no error.
      if ((insertErr as any).code === '23505') {
        return { success: true, message: 'Comisión ya registrada previamente' }
      }
      return { success: false, error: `Error registrando comisión: ${insertErr.message}` }
    }

    return { success: true }
  } catch (err: any) {
    console.error('Error en registerCommission:', err)
    return { success: false, error: 'Error inesperado al registrar comisión' }
  }
}
