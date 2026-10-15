'use server'

import { createSupabaseServer } from '@/lib/supabase/server'
import { getAdminClient } from '@/lib/supabase/admin'

export interface RegistrarAuditoriaParams {
  companyId?: string | null
  store_id?: string | null
  accion: 'CREATE' | 'UPDATE' | 'DELETE' | string
  modulo: string
  registro_id?: string | null
  detalle?: Record<string, unknown> | null
  old_values?: Record<string, unknown> | null
}

const isValidUuid = (val: any): boolean =>
  typeof val === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val.trim())

/**
 * Registra un evento de trazabilidad inmutable en la tabla audit_logs de Supabase.
 * Esquema canónico real de producción: (action, module, entity_id, user_id, old_values, new_values, created_at)
 * Nota: La tabla audit_logs en producción NO posee columna company_id.
 */
export async function registrarAuditoria(params: RegistrarAuditoriaParams): Promise<{ success: boolean; error?: string }> {
  // Advertir si falta la clave de servicio en el entorno de servidor
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error('[AUDITORIA] FALTA SUPABASE_SERVICE_ROLE_KEY en el entorno')
  }

  try {
    const userClient = createSupabaseServer()
    const admin = getAdminClient()

    let userId: string | null = null

    try {
      const { data: { user } } = await userClient.auth.getUser()
      if (user && isValidUuid(user.id)) {
        userId = user.id
      }
    } catch {
      // Sin sesión activa
    }

    // Normalizar acción y módulo
    const actRaw = String(params.accion || 'CREATE').toUpperCase().trim()
    const isDelete = actRaw.includes('DELETE') || actRaw.includes('ELIMIN')
    const isUpdate = actRaw.includes('UPDATE') || actRaw.includes('EDIT') || actRaw.includes('ACTUALIZ')
    const finalAction = isDelete ? 'DELETE' : isUpdate ? 'UPDATE' : 'CREATE'
    const moduleNormalized = String(params.modulo || 'general').toLowerCase().trim()

    let safeDetail: any = null
    try {
      if (params.detalle) safeDetail = JSON.parse(JSON.stringify(params.detalle))
    } catch {
      safeDetail = null
    }

    let safeOld: any = null
    try {
      if (params.old_values) safeOld = JSON.parse(JSON.stringify(params.old_values))
    } catch {
      safeOld = null
    }

    const finalOld = isDelete ? (safeDetail || safeOld) : safeOld
    const finalNew = safeDetail

    // Payload canónico estricto usando ÚNICAMENTE las columnas reales de audit_logs:
    // (action, module, entity_id, user_id, old_values, new_values)
    const canonicalPayload = {
      user_id: userId,
      action: finalAction,
      module: moduleNormalized,
      entity_id: params.registro_id ? String(params.registro_id) : null,
      old_values: finalOld,
      new_values: finalNew,
    }

    // Reintento alternativo solo con action='INSERT' si la acción es CREATE y existe CHECK constraint en base de datos
    const payloads = [
      canonicalPayload,
      ...(finalAction === 'CREATE' ? [{ ...canonicalPayload, action: 'INSERT' }] : []),
    ]

    let lastError: any = null

    // Intento 1: Con cliente admin (service_role si está configurado, o anon)
    for (let i = 0; i < payloads.length; i++) {
      const p = payloads[i]
      const res = await (admin.from('audit_logs') as any).insert(p)
      if (!res.error) {
        console.log(`[AUDITORIA SERVER] Evento registrado exitosamente: action=${p.action}, module=${p.module}`)
        return { success: true }
      }
      lastError = res.error
    }

    // Intento 2: Con cliente de usuario autenticado (aprovechando políticas RLS de authenticated)
    for (let i = 0; i < payloads.length; i++) {
      const p = payloads[i]
      const res = await (userClient.from('audit_logs') as any).insert(p)
      if (!res.error) {
        console.log(`[AUDITORIA SERVER] Evento registrado exitosamente: action=${p.action}, module=${p.module}`)
        return { success: true }
      }
      lastError = res.error
    }

    const errorMsg = lastError?.message || lastError?.error_description || JSON.stringify(lastError) || 'Error desconocido al insertar en audit_logs'
    console.error('[AUDITORIA SERVER] Error al insertar audit_logs:', errorMsg)
    return { success: false, error: errorMsg }
  } catch (err: any) {
    const errorMsg = err?.message || String(err)
    console.error('[AUDITORIA SERVER] Excepción al registrar auditoría:', errorMsg)
    return { success: false, error: errorMsg }
  }
}
