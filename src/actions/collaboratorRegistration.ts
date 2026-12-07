'use server'

import { randomBytes, randomInt } from 'crypto'
import { getAdminClient } from '@/lib/supabase/admin'
import { checkRateLimit, getClientIp } from '@/lib/rateLimit'
import { registrarAuditoria } from '@/actions/audit'
import { PRINCIPAL_COMPANY_ID, requireTenantRole, verifyServerTenantAccess } from '@/lib/serverAuth'

// Auto-registro de colaborador (tanda dic-2026).
//
// Regla madre: el registro público solo crea una SOLICITUD pendiente en
// `collaborator_registrations`. Ninguna acción pública inserta en
// `collaborators` ni pone `active = true`. El colaborador solo nace en
// servidor: (a) automático, cuando el pedido calificante (mínimo 2 piezas,
// mismo teléfono) se marca como Entregado en `updateOrderStatusAction`;
// (b) manual, cuando el admin pulsa Aceptar en la solicitud pendiente.
// El código es COL-###### generado con `crypto.randomInt` (NO se reutiliza
// `generateWholesaleCodeAction`: M-04(2) sigue abierto).

// 'use server' solo permite exportar funciones async: estas constantes y
// `normalizePhone` son privadas del módulo (ningún otro archivo las usa).
const COLLABORATOR_DEFAULT_DISCOUNT = 10
const COLLABORATOR_DEFAULT_COMMISSION = 10

const REGISTRATION_MARKER_RE =
  /\[REGISTRO-COLABORADOR:\s*([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\]/i
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function normalizePhone(raw: string): string {
  return String(raw || '').replace(/\D/g, '')
}

function generateCollaboratorCode(): string {
  return `COL-${String(randomInt(0, 1_000_000)).padStart(6, '0')}`
}

type AdminClient = ReturnType<typeof getAdminClient>

async function findActiveCollaboratorByPhone(admin: AdminClient, phoneDigits: string) {
  if (!phoneDigits) return null
  const { data } = await admin
    .from('collaborators')
    .select('id, name, code, phone, active')
    .eq('active', true)
  return (
    (data || []).find((c: any) => normalizePhone(c.phone || '') === phoneDigits) || null
  )
}

// Resultado discriminado de la activación. `success` es literal
// (`true | false`), no `boolean`: con `success: boolean` el llamador no
// puede estrechar con `if (!res.success) return` y el build de Vercel
// falla con TS2339 al leer `alreadyActive`/`code` (pasó en el PR #30,
// misma familia que `res.blocked` en el PR #29).
type ActivationResult =
  | { success: true; alreadyActive: boolean; code: string | null; collaboratorId: string | null }
  | { success: false; error: string }

// Núcleo de activación, compartido por la vía automática (al entregar) y la
// manual (Aceptar del admin). Idempotente: si la solicitud ya está activa,
// no hace nada. Devuelve el código asignado.
async function activateRegistration(
  admin: AdminClient,
  registrationId: string,
  opts: { activatedVia: 'auto' | 'manual'; orderNumber?: number | null },
): Promise<ActivationResult> {
  const { data: reg, error } = await admin
    .from('collaborator_registrations')
    .select('*')
    .eq('id', registrationId)
    .maybeSingle()
  if (error || !reg) return { success: false, error: 'Solicitud no encontrada.' }
  if (reg.status === 'active') {
    return { success: true, alreadyActive: true, code: reg.code, collaboratorId: reg.collaborator_id }
  }
  if (reg.status !== 'pending') {
    return { success: false, error: 'Esta solicitud ya no está pendiente.' }
  }
  if (reg.company_id !== PRINCIPAL_COMPANY_ID) {
    return { success: false, error: 'Solicitud de otra empresa.' }
  }

  // A6: unicidad en el momento de activar (el admin pudo crear un
  // colaborador manual con ese teléfono entre el registro y la entrega).
  const existing = await findActiveCollaboratorByPhone(admin, normalizePhone(reg.phone))
  if (existing) {
    return { success: false, error: 'Ya existe un colaborador activo con este teléfono.' }
  }

  // Código COL-###### con inserción atómica y reintento ante 23505
  // (`collaborators_code_key` es UNIQUE global). 23505 aquí solo puede ser
  // colisión de código (el id es un uuid aleatorio).
  let collab: any = null
  let lastErr: any = null
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = generateCollaboratorCode()
    const { data, error: insErr } = await admin
      .from('collaborators')
      .insert({
        name: reg.name,
        phone: reg.phone,
        code,
        discount_percent: COLLABORATOR_DEFAULT_DISCOUNT,
        commission_percent: COLLABORATOR_DEFAULT_COMMISSION,
        company_id: PRINCIPAL_COMPANY_ID,
        collaborator_type: 'affiliate',
        active: true,
      })
      .select('id, code')
      .single()
    if (!insErr && data) {
      collab = data
      break
    }
    lastErr = insErr
    if ((insErr as any)?.code !== '23505') break
  }
  if (!collab) {
    return { success: false, error: lastErr?.message || 'No se pudo crear el colaborador.' }
  }

  // Marcar la solicitud solo si sigue pendiente (carrera: un segundo
  // intento no re-activa; el colaborador ya creado no se borra).
  const { error: updErr } = await admin
    .from('collaborator_registrations')
    .update({
      status: 'active',
      collaborator_id: collab.id,
      code: collab.code,
      activated_at: new Date().toISOString(),
      order_number: opts.orderNumber ?? reg.order_number ?? null,
      activated_via: opts.activatedVia,
    })
    .eq('id', reg.id)
    .eq('status', 'pending')
  if (updErr) {
    return {
      success: false,
      error: 'La solicitud cambió antes de activarse. Revisa la lista de colaboradores.',
    }
  }

  try {
    await registrarAuditoria({
      companyId: PRINCIPAL_COMPANY_ID,
      modulo: 'colaboradores',
      accion: 'CREATE',
      registro_id: collab.id,
      detalle: {
        id: collab.id,
        nombre: reg.name,
        codigo: collab.code,
        origen: 'auto-registro',
        activacion: opts.activatedVia,
        pedido: opts.orderNumber ?? reg.order_number ?? null,
      },
    })
  } catch {
    // La auditoría nunca rompe la activación.
  }

  return { success: true, alreadyActive: false, code: collab.code, collaboratorId: collab.id }
}

// 1. Registro público: crea solo una solicitud pendiente (nunca un
// colaborador). Rate limit 5/hora por IP (A9) + un teléfono, una solicitud
// pendiente (A6).
export async function registerCollaboratorAction(form: { name: string; phone: string }) {
  try {
    const name = String(form?.name || '')
      .trim()
      .slice(0, 100)
    const phoneDigits = normalizePhone(form?.phone || '').slice(0, 15)
    if (name.length < 2) {
      return { success: false, error: 'Escribe tu nombre completo.' }
    }
    if (phoneDigits.length < 7) {
      return { success: false, error: 'Escribe un número de WhatsApp válido.' }
    }

    const limit = await checkRateLimit('collab-register', getClientIp(), 5, 3_600_000)
    if (!limit.allowed) {
      return {
        success: false,
        error: 'Demasiados registros desde esta conexión. Inténtalo más tarde.',
      }
    }

    const admin = getAdminClient()

    const { data: pending } = await admin
      .from('collaborator_registrations')
      .select('id, token')
      .eq('company_id', PRINCIPAL_COMPANY_ID)
      .eq('phone', phoneDigits)
      .eq('status', 'pending')
      .maybeSingle()
    if (pending) {
      return {
        success: false,
        error: 'Ya existe una solicitud pendiente con este número. Revisa tu enlace de seguimiento o escribe a la tienda.',
      }
    }

    const existing = await findActiveCollaboratorByPhone(admin, phoneDigits)
    if (existing) {
      return { success: false, error: 'Este número ya tiene un colaborador activo.' }
    }

    const token = randomBytes(24).toString('hex')
    const { data: inserted, error } = await admin
      .from('collaborator_registrations')
      .insert({
        company_id: PRINCIPAL_COMPANY_ID,
        name,
        phone: phoneDigits,
        status: 'pending',
        token,
      })
      .select('id, token')
      .single()
    if (error || !inserted) {
      // Carrera: otra solicitud pendiente con el mismo teléfono (índice
      // único parcial uq_collab_reg_phone_pending).
      if ((error as any)?.code === '23505') {
        return {
          success: false,
          error: 'Ya existe una solicitud pendiente con este número.',
        }
      }
      return { success: false, error: 'No se pudo registrar tu solicitud. Inténtalo de nuevo.' }
    }

    return { success: true, registrationId: inserted.id as string, token: inserted.token as string }
  } catch (err: any) {
    return { success: false, error: err?.message || 'No se pudo registrar tu solicitud.' }
  }
}

// 2. Seguimiento por token opaco (nunca lectura directa desde el navegador).
// Si la solicitud sigue pendiente y ya hay un pedido ligado por el marcador,
// devuelve ese pedido para mostrar "Pedido en curso".
export async function getRegistrationStatusAction(token: string) {
  try {
    const cleanToken = String(token || '')
      .trim()
      .slice(0, 100)
    if (!cleanToken) {
      return { success: false, error: 'Enlace de seguimiento no válido.' }
    }

    const admin = getAdminClient()
    const { data: reg, error } = await admin
      .from('collaborator_registrations')
      .select(
        'id, name, phone, status, order_number, code, collaborator_id, created_at, activated_at',
      )
      .eq('token', cleanToken)
      .maybeSingle()
    if (error || !reg) {
      return { success: false, error: 'No encontramos esa solicitud. Revisa el enlace.' }
    }

    let discountPercent: number | null = null
    if (reg.status === 'active' && reg.collaborator_id) {
      const { data: collab } = await admin
        .from('collaborators')
        .select('discount_percent, code')
        .eq('id', reg.collaborator_id)
        .maybeSingle()
      if (collab) discountPercent = Number(collab.discount_percent ?? COLLABORATOR_DEFAULT_DISCOUNT)
    }

    let linkedOrder: { order_number: number; status: string } | null = null
    if (reg.status === 'pending') {
      const { data: order } = await admin
        .from('orders')
        .select('order_number, status')
        .like('notes', `%[REGISTRO-COLABORADOR: ${reg.id}]%`)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (order) linkedOrder = { order_number: order.order_number, status: order.status }
    }

    return {
      success: true,
      registration: {
        id: reg.id,
        name: reg.name,
        phone: reg.phone,
        status: reg.status,
        order_number: reg.order_number,
        code: reg.code,
        created_at: reg.created_at,
        activated_at: reg.activated_at,
        discount_percent: discountPercent,
        linkedOrder,
      },
    }
  } catch (err: any) {
    return { success: false, error: err?.message || 'No se pudo consultar el estado.' }
  }
}

// 3. Aceptación anticipada del admin (override manual auditado, §7.2): crea
// el colaborador antes de que el pedido se entregue. Solo personal con
// acceso a la empresa principal. El camino público sigue exigiendo el pedido
// entregado de 2 piezas.
export async function acceptRegistrationAction(registrationId: string): Promise<ActivationResult> {
  try {
    const cleanId = String(registrationId || '').trim()
    if (!UUID_RE.test(cleanId)) {
      return { success: false, error: 'Solicitud no válida.' }
    }
    await requireTenantRole(['admin', 'manager'], PRINCIPAL_COMPANY_ID)
    const admin = getAdminClient()
    const res = await activateRegistration(admin, cleanId, { activatedVia: 'manual' })
    if (!res.success) return res
    if (res.alreadyActive) {
      return { success: true, alreadyActive: true, code: res.code, collaboratorId: res.collaboratorId }
    }
    return { success: true, alreadyActive: false, code: res.code, collaboratorId: res.collaboratorId }
  } catch (err: any) {
    return { success: false, error: err?.message || 'No se pudo aceptar la solicitud.' }
  }
}

// 4. Eliminar una solicitud pendiente (admin). Sin guardas de mercancía ni
// comisiones: aún no es un colaborador. Una solicitud ya activa no se borra
// por aquí: se elimina desde el colaborador (`deleteCollaboratorAction`).
export async function deleteRegistrationAction(registrationId: string) {
  try {
    const cleanId = String(registrationId || '').trim()
    if (!UUID_RE.test(cleanId)) {
      return { success: false, error: 'Solicitud no válida.' }
    }
    await requireTenantRole(['admin', 'manager'], PRINCIPAL_COMPANY_ID)
    const admin = getAdminClient()

    const { data: reg } = await admin
      .from('collaborator_registrations')
      .select('id, name, phone, status')
      .eq('id', cleanId)
      .maybeSingle()
    if (!reg) {
      return { success: false, error: 'La solicitud no existe o ya fue eliminada.' }
    }
    if (reg.status === 'active') {
      return {
        success: false,
        error: 'Esta solicitud ya está activa: elimínala desde el colaborador.',
      }
    }

    const { error } = await admin.from('collaborator_registrations').delete().eq('id', cleanId)
    if (error) {
      return { success: false, error: error.message }
    }

    try {
      await registrarAuditoria({
        companyId: PRINCIPAL_COMPANY_ID,
        modulo: 'colaboradores',
        accion: 'DELETE',
        registro_id: reg.id,
        detalle: {
          id: reg.id,
          nombre: reg.name,
          telefono: reg.phone,
          motivo: 'Solicitud de auto-registro eliminada por el admin',
        },
      })
    } catch {
      // La auditoría nunca rompe la eliminación.
    }

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || 'No se pudo eliminar la solicitud.' }
  }
}

// 5. Activación automática al entregar (interna, llamada desde
// `updateOrderStatusAction`). Verifica en servidor: pedido entregado,
// solicitud pendiente vinculada por marcador (o teléfono + nombre como
// respaldo), identidad (teléfono del pedido == solicitud), mínimo 2 piezas
// desde las filas guardadas, empresa principal y unicidad de teléfono.
// Idempotente: si la solicitud ya está activa, no hace nada.
export async function activateRegistrationForOrderAction(orderId: string) {
  try {
    const cleanId = String(orderId || '').trim()
    if (!UUID_RE.test(cleanId)) {
      return { success: false, error: 'Pedido no válido.' }
    }

    const admin = getAdminClient()
    const { data: order, error: orderErr } = await admin
      .from('orders')
      .select('id, order_number, status, customer_name, customer_phone, notes, company_id, order_items(quantity)')
      .eq('id', cleanId)
      .maybeSingle()
    if (orderErr || !order) {
      return { success: false, error: 'Pedido no encontrado.' }
    }
    if (order.status !== 'delivered') {
      return { success: false, error: 'El pedido no está entregado.' }
    }

    // La activación solo la dispara personal autorizado sobre el pedido
    // (misma regla que `updateOrderStatusAction`: sin empresa, solo super-admin).
    const tenantAuth = await verifyServerTenantAccess(order.company_id as string | null)
    if (!tenantAuth.authorized || (!order.company_id && !tenantAuth.isSuperAdmin)) {
      return { success: false, error: 'No autorizado' }
    }

    const orderPhone = normalizePhone(order.customer_phone || '')
    const orderName = String(order.customer_name || '').trim().toLowerCase()

    // Solicitud vinculada: marcador en notes (camino principal) o
    // teléfono + nombre como respaldo.
    let registration: any = null
    const marker = String(order.notes || '').match(REGISTRATION_MARKER_RE)
    if (marker?.[1]) {
      const { data } = await admin
        .from('collaborator_registrations')
        .select('*')
        .eq('id', marker[1])
        .maybeSingle()
      if (data) registration = data
    }
    if (!registration && orderPhone) {
      const { data } = await admin
        .from('collaborator_registrations')
        .select('*')
        .eq('company_id', PRINCIPAL_COMPANY_ID)
        .eq('phone', orderPhone)
        .eq('status', 'pending')
        .order('created_at', { ascending: false })
        .limit(5)
      registration =
        (data || []).find(
          (r: any) => String(r.name || '').trim().toLowerCase() === orderName,
        ) || null
    }
    if (!registration) {
      return { success: true, message: 'Sin solicitud de auto-registro vinculada a este pedido.' }
    }
    if (registration.status === 'active') {
      return { success: true, alreadyActive: true, code: registration.code }
    }
    if (registration.status !== 'pending') {
      return { success: true, message: 'La solicitud ya no está pendiente.' }
    }

    // Identidad: el teléfono del pedido debe ser el de la solicitud (A10).
    if (!orderPhone || normalizePhone(registration.phone) !== orderPhone) {
      return { success: false, error: 'El teléfono del pedido no coincide con la solicitud.' }
    }
    if (registration.company_id !== PRINCIPAL_COMPANY_ID) {
      return { success: false, error: 'Solicitud de otra empresa.' }
    }

    // Mínimo 2 piezas desde las filas guardadas, nunca desde totales del cliente (A5).
    const units = (order.order_items || []).reduce(
      (acc: number, it: any) => acc + (Number(it.quantity) || 0),
      0,
    )
    if (units < 2) {
      return { success: false, error: 'El pedido no llega a 2 piezas.' }
    }

    return await activateRegistration(admin, registration.id, {
      activatedVia: 'auto',
      orderNumber: order.order_number,
    })
  } catch (err: any) {
    return { success: false, error: err?.message || 'No se pudo activar la solicitud.' }
  }
}
