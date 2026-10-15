'use server'

import { createSupabaseServer } from '@/lib/supabase/server'
import { getAdminClient } from '@/lib/supabase/admin'

export interface RegistrarAuditoriaParams {
  companyId?: string | null
  accion: 'CREATE' | 'UPDATE' | 'DELETE' | string
  modulo: string
  registro_id?: string | null
  detalle?: Record<string, unknown> | null
  old_values?: Record<string, unknown> | null
}

const isValidUuid = (val: any) =>
  typeof val === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val)

/**
 * Registra un evento de trazabilidad inmutable en la tabla audit_logs de Supabase.
 * Soporta de forma transparente los esquemas de columnas en inglés, bilingüe y diferentes check constraints.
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
      if (user && isValidUuid(user.id)) {
        userId = user.id
        userEmail = user.email || null
      }
    } catch {
      // Sin sesión activa
    }

    const admin = getAdminClient()
    let effectiveCompanyId = params.companyId

    if (!isValidUuid(effectiveCompanyId)) {
      effectiveCompanyId = 'c0000000-0000-0000-0000-000000000001'
    }

    // Normalizar acción
    const actRaw = String(params.accion || 'CREATE').toUpperCase()
    const isDelete = actRaw.includes('DELETE') || actRaw.includes('ELIMIN')
    const isUpdate = actRaw.includes('UPDATE') || actRaw.includes('EDIT') || actRaw.includes('ACTUALIZ')
    const finalAction = isDelete ? 'DELETE' : isUpdate ? 'UPDATE' : 'CREATE'

    const moduleNormalized = String(params.modulo || 'general').toLowerCase()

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

    const payloadsToTry = [
      // 1. Esquema estándar de Supabase (action, module, new_values, old_values)
      {
        company_id: effectiveCompanyId,
        user_id: userId,
        action: finalAction,
        module: moduleNormalized,
        entity_id: params.registro_id ? String(params.registro_id) : null,
        new_values: finalNew,
        old_values: finalOld,
      },
      // 2. Si action es CREATE, reintentar con INSERT por si existe CHECK (action IN ('INSERT', 'UPDATE', 'DELETE'))
      ...(finalAction === 'CREATE' ? [
        {
          company_id: effectiveCompanyId,
          user_id: userId,
          action: 'INSERT',
          module: moduleNormalized,
          entity_id: params.registro_id ? String(params.registro_id) : null,
          new_values: finalNew,
          old_values: finalOld,
        }
      ] : []),
      // 3. Esquema extendido bilingüe si la tabla tiene columnas accion, modulo, detalle
      {
        company_id: effectiveCompanyId,
        user_id: userId,
        usuario_id: userId,
        usuario_email: userEmail,
        action: finalAction,
        accion: finalAction,
        module: moduleNormalized,
        modulo: moduleNormalized,
        entity_id: params.registro_id ? String(params.registro_id) : null,
        registro_id: params.registro_id ? String(params.registro_id) : null,
        new_values: finalNew,
        detalle: finalNew,
        old_values: finalOld,
      },
      // 4. Fallback sin user_id (por si user_id no existe en auth.users)
      {
        company_id: effectiveCompanyId,
        action: finalAction,
        module: moduleNormalized,
        entity_id: params.registro_id ? String(params.registro_id) : null,
        new_values: finalNew,
        old_values: finalOld,
      },
      // 5. Fallback sin user_id y con INSERT
      ...(finalAction === 'CREATE' ? [
        {
          company_id: effectiveCompanyId,
          action: 'INSERT',
          module: moduleNormalized,
          entity_id: params.registro_id ? String(params.registro_id) : null,
          new_values: finalNew,
          old_values: finalOld,
        }
      ] : []),
    ]

    let lastError: any = null

    // Probar con admin client primero
    for (const p of payloadsToTry) {
      const res = await (admin.from('audit_logs') as any).insert(p)
      if (!res.error) {
        return { success: true }
      }
      lastError = res.error
    }

    // Probar con userClient
    for (const p of payloadsToTry) {
      const res = await (userClient.from('audit_logs') as any).insert(p)
      if (!res.error) {
        return { success: true }
      }
      lastError = res.error
    }

    console.error('[AUDITORIA SERVER] Error al insertar audit_logs:', lastError)
    return { success: false, error: lastError?.message || 'Error al registrar auditoría' }
  } catch (err: any) {
    console.error('[AUDITORIA SERVER] Excepción al registrar auditoría:', err?.message)
    return { success: false, error: err?.message }
  }
}
