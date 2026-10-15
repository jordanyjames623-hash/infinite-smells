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

    const payload: Record<string, any> = {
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

    const admin = getAdminClient()
    let { error } = await admin.from('audit_logs').insert(payload)

    if (error) {
      // Si adminClient falla o faltan columnas nuevas en DB, limpiar campos extendidos
      const fallbackPayload = {
        company_id: effectiveCompanyId,
        user_id: userId,
        action: params.accion,
        module: params.modulo,
        entity_id: params.registro_id ? String(params.registro_id) : null,
        new_values: params.detalle || null,
      }
      const retry = await admin.from('audit_logs').insert(fallbackPayload)
      if (retry.error) {
        await userClient.from('audit_logs').insert(fallbackPayload)
      }
    }

    return { success: true }
  } catch (err: any) {
    console.warn('Aviso en registrarAuditoria:', err?.message)
    return { success: false, error: err?.message }
  }
}
