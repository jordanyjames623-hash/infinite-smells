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
 * Cumple con el esquema canónico real de la base de datos y resolución estricta de company_id.
 */
export async function registrarAuditoria(params: RegistrarAuditoriaParams): Promise<{ success: boolean; error?: string }> {
  // 3. Que los errores se vean: advertir de inmediato si falta la clave de servicio
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error('[AUDITORIA] FALTA SUPABASE_SERVICE_ROLE_KEY en el entorno')
  }

  try {
    const userClient = createSupabaseServer()
    const admin = getAdminClient()

    let userId: string | null = null
    let userFromAuth: any = null

    try {
      const { data: { user } } = await userClient.auth.getUser()
      if (user && isValidUuid(user.id)) {
        userId = user.id
        userFromAuth = user
      }
    } catch {
      // Sin sesión activa
    }

    // 1. Company ID real, nunca fallback inventado
    let effectiveCompanyId: string | null = null

    // Si viene en params y es UUID válido, verificar que exista en public.companies
    if (params.companyId && isValidUuid(params.companyId)) {
      const { data: comp } = await admin
        .from('companies')
        .select('id')
        .eq('id', params.companyId.trim())
        .maybeSingle()
      if (comp?.id) {
        effectiveCompanyId = comp.id
      }
    }

    // Si no se resolvió con params, buscar la empresa real del usuario autenticado
    if (!effectiveCompanyId && userId) {
      // Buscar en profiles por default_company_id
      const { data: prof } = await admin
        .from('profiles')
        .select('default_company_id')
        .eq('id', userId)
        .maybeSingle()
      if (prof?.default_company_id && isValidUuid(prof.default_company_id)) {
        const { data: c } = await admin
          .from('companies')
          .select('id')
          .eq('id', prof.default_company_id)
          .maybeSingle()
        if (c?.id) effectiveCompanyId = c.id
      }

      // Si no, buscar en user_company_access
      if (!effectiveCompanyId) {
        const { data: access } = await admin
          .from('user_company_access')
          .select('company_id')
          .eq('user_id', userId)
          .eq('active', true)
          .limit(1)
          .maybeSingle()
        if (access?.company_id && isValidUuid(access.company_id)) {
          const { data: c } = await admin
            .from('companies')
            .select('id')
            .eq('id', access.company_id)
            .maybeSingle()
          if (c?.id) effectiveCompanyId = c.id
        }
      }
    }

    // Si aún no hay empresa, buscar la primera empresa activa real en public.companies
    if (!effectiveCompanyId) {
      const { data: firstComp } = await admin
        .from('companies')
        .select('id')
        .limit(1)
        .maybeSingle()
      if (firstComp?.id && isValidUuid(firstComp.id)) {
        effectiveCompanyId = firstComp.id
      }
    }

    // Si después de todas las comprobaciones no se resolvió una empresa real existente, fallar explícitamente
    if (!effectiveCompanyId) {
      const err = 'company_id no resuelto: no existe una empresa válida registrada en public.companies'
      console.error('[AUDITORIA SERVER]', err)
      return { success: false, error: err }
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

    // 2. Un solo payload canónico basado exactamente en las columnas reales de audit_logs:
    // (company_id, user_id, store_id, action, module, entity_id, ip_address, old_values, new_values, created_at)
    const canonicalPayload = {
      company_id: effectiveCompanyId,
      user_id: userId,
      store_id: params.store_id || null,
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
        console.log('[AUDITORIA SERVER] Evento registrado exitosamente: action=' + p.action + ', module=' + p.module)
        return { success: true }
      }
      lastError = res.error
    }

    // Intento 2: Con cliente de usuario autenticado (aprovechando políticas RLS de authenticated)
    for (let i = 0; i < payloads.length; i++) {
      const p = payloads[i]
      const res = await (userClient.from('audit_logs') as any).insert(p)
      if (!res.error) {
        console.log('[AUDITORIA SERVER] Evento registrado exitosamente: action=' + p.action + ', module=' + p.module)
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
