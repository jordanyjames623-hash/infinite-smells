'use server'

import { createSupabaseServer } from '@/lib/supabase/server'
import { getAdminClient } from '@/lib/supabase/admin'

export interface RegistrarAuditoriaParams {
  companyId?: string | null
  accion: string
  modulo: string
  registro_id?: string | null
  detalle?: Record<string, unknown> | null
}

/**
 * Registra un evento de trazabilidad inmutable en la tabla audit_logs de Supabase.
 */
export async function registrarAuditoria(params: RegistrarAuditoriaParams) {
  try {
    const userClient = createSupabaseServer()
    let userId: string | null = null
    let userEmail: string | null = null

    try {
      const {
        data: { user },
      } = await userClient.auth.getUser()
      if (user) {
        userId = user.id
        userEmail = user.email || null
      }
    } catch {
      // Entorno sin sesión activa
    }

    const effectiveCompanyId = params.companyId || 'c0000000-0000-0000-0000-000000000001'

    const fullPayload: Record<string, any> = {
      company_id: effectiveCompanyId,
      usuario_id: userId,
      usuario_email: userEmail,
      user_id: userId,
      accion: params.accion,
      action: params.accion,
      modulo: params.modulo,
      module: params.modulo,
      registro_id: params.registro_id ? String(params.registro_id) : null,
      entity_id: params.registro_id ? String(params.registro_id) : null,
      detalle: params.detalle || null,
      new_values: params.detalle || null,
    }

    const basePayload: Record<string, any> = {
      company_id: effectiveCompanyId,
      user_id: userId,
      action: params.accion,
      module: params.modulo,
      entity_id: params.registro_id ? String(params.registro_id) : null,
      new_values: params.detalle || null,
    }

    const admin = getAdminClient()

    // 1. Probar con cliente de usuario autenticado (cookies)
    let userInsert = await userClient.from('audit_logs').insert(fullPayload)
    if (userInsert.error) {
      userInsert = await userClient.from('audit_logs').insert(basePayload)
    }

    if (!userInsert.error) {
      return { success: true }
    }

    // 2. Probar con cliente admin
    let adminInsert = await admin.from('audit_logs').insert(fullPayload)
    if (adminInsert.error) {
      adminInsert = await admin.from('audit_logs').insert(basePayload)
    }

    if (adminInsert.error) {
      console.error('[AUDITORIA SERVER] Error crítico al insertar audit_logs:', adminInsert.error, userInsert.error)
      return { success: false, error: adminInsert.error.message }
    }

    return { success: true }
  } catch (err: any) {
    console.error('[AUDITORIA SERVER] Excepción al registrar auditoría:', err?.message)
    return { success: false, error: err?.message }
  }
}
