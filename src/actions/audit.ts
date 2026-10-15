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
 * Nota: La tabla audit_logs en producción NO posee columna company_id.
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

    // Intentos ordenados según las columnas existentes en producción
    const payloads = [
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
        console.log(`[AUDITORIA SERVER] Evento registrado con éxito en intento ${i + 1}`)
        return { success: true }
      }
      lastError = res.error
    }

    // Intento 2: Con cliente de usuario autenticado
    for (let i = 0; i < payloads.length; i++) {
      const p = payloads[i]
      const res = await (userClient.from('audit_logs') as any).insert(p)
      if (!res.error) {
        console.log(`[AUDITORIA SERVER] Evento registrado con éxito en userClient intento ${i + 1}`)
        return { success: true }
      }
      lastError = res.error
    }

    const errorMsg = lastError?.message || lastError?.error_description || JSON.stringify(lastError) || 'Error al insertar en audit_logs'
    console.error('[AUDITORIA SERVER] Error al insertar audit_logs:', errorMsg)
    return { success: false, error: errorMsg }
  } catch (err: any) {
    const errorMsg = err?.message || String(err)
    console.error('[AUDITORIA SERVER] Excepción al registrar auditoría:', errorMsg)
    return { success: false, error: errorMsg }
  }
}
