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
 * Soporta el esquema en español (modulo, accion, registro_id, detalle, usuario_id)
 * y el esquema en inglés (action, module, entity_id, user_id, new_values).
 * Nota: desde la migración P1 (20261028_p1_seguridad.sql) audit_logs SÍ
 * posee company_id; el payload con company_id se intenta primero y los
 * payloads sin ella quedan como fallback pre-migración.
 */
export async function registrarAuditoria(params: RegistrarAuditoriaParams): Promise<{ success: boolean; error?: string }> {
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

    // SEC-016: sin sesión no se registra nada (antes cualquier POST sin
    // sesión podía inyectar eventos falsos en el log).
    if (!userId) {
      return { success: false, error: 'No autorizado' }
    }

    // SEC-016: la empresa del evento debe ser una a la que el llamador
    // tenga acceso activo (o super-admin). Sin empresa, solo super-admin.
    const callerCompanyId = params.companyId?.trim() ? String(params.companyId).trim() : null
    const { data: auditProfile } = await admin
      .from('profiles')
      .select('active, is_super_admin')
      .eq('id', userId)
      .maybeSingle()
    if (!(auditProfile?.active && auditProfile?.is_super_admin)) {
      if (!callerCompanyId) {
        return { success: false, error: 'No autorizado' }
      }
      const { data: auditAccess } = await admin
        .from('user_company_access')
        .select('id')
        .eq('user_id', userId)
        .eq('company_id', callerCompanyId)
        .eq('active', true)
        .maybeSingle()
      if (!auditAccess) {
        return { success: false, error: 'No autorizado' }
      }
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

    // Intentos ordenados según las columnas existentes en producción.
    // Primero el payload con company_id (migración P1); si la columna aún
    // no existe, el insert falla y se prueban los payloads sin ella.
    const payloads = [
      ...(callerCompanyId
        ? [
            {
              usuario_id: userId,
              user_id: userId,
              accion: finalAction,
              action: finalAction,
              modulo: moduleNormalized,
              module: moduleNormalized,
              registro_id: params.registro_id ? String(params.registro_id) : null,
              entity_id: params.registro_id ? String(params.registro_id) : null,
              company_id: callerCompanyId,
              detalle: finalNew,
              new_values: finalNew,
              old_values: finalOld,
            },
          ]
        : []),
      // 1. Esquema real en español (confirmado por PostgreSQL HINT modulo)
      {
        usuario_id: userId,
        user_id: userId,
        accion: finalAction,
        action: finalAction,
        modulo: moduleNormalized,
        module: moduleNormalized,
        registro_id: params.registro_id ? String(params.registro_id) : null,
        entity_id: params.registro_id ? String(params.registro_id) : null,
        detalle: finalNew,
        new_values: finalNew,
        old_values: finalOld,
      },
      // 2. Solo columnas en español
      {
        usuario_id: userId,
        accion: finalAction,
        modulo: moduleNormalized,
        registro_id: params.registro_id ? String(params.registro_id) : null,
        detalle: finalNew,
      },
      // 3. Solo columnas en inglés
      {
        user_id: userId,
        action: finalAction,
        module: moduleNormalized,
        entity_id: params.registro_id ? String(params.registro_id) : null,
        new_values: finalNew,
        old_values: finalOld,
      },
      // 4. Fallback con INSERT si hay CHECK constraint
      ...(finalAction === 'CREATE' ? [
        {
          usuario_id: userId,
          accion: 'INSERT',
          modulo: moduleNormalized,
          registro_id: params.registro_id ? String(params.registro_id) : null,
          detalle: finalNew,
        }
      ] : []),
    ]

    let lastError: any = null

    // Intento 1: Con cliente admin
    for (let i = 0; i < payloads.length; i++) {
      const p = payloads[i]
      const res = await (admin.from('audit_logs') as any).insert(p)
      if (!res.error) {
        return { success: true }
      }
      lastError = res.error
    }

    // SEC-016: sin segundo intento con el cliente del usuario: el INSERT
    // queda reservado a service_role (la migración P1 retira la política
    // de INSERT para authenticated; el acceso directo por API ya no puede
    // escribir en el log).

    const errorMsg = lastError?.message || lastError?.error_description || JSON.stringify(lastError) || 'Error al insertar en audit_logs'
    console.error('[AUDITORIA SERVER] Error al insertar audit_logs:', errorMsg)
    return { success: false, error: errorMsg }
  } catch (err: any) {
    const errorMsg = err?.message || String(err)
    console.error('[AUDITORIA SERVER] Excepción al registrar auditoría:', errorMsg)
    return { success: false, error: errorMsg }
  }
}
