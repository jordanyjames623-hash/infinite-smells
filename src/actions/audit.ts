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

/**
 * Registra un evento de trazabilidad inmutable en la tabla audit_logs de Supabase.
 * Normaliza la acción a 'CREATE' | 'UPDATE' | 'DELETE' y garantiza el módulo y detalle.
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

    const admin = getAdminClient()
    let effectiveCompanyId = params.companyId

    // Resolver un company_id real y válido para evitar fallos de clave foránea en audit_logs
    if (!effectiveCompanyId || effectiveCompanyId === 'c0000000-0000-0000-0000-000000000001') {
      try {
        const { data: lastOrder } = await admin
          .from('orders')
          .select('company_id')
          .not('company_id', 'is', null)
          .limit(1)
          .maybeSingle()
        if (lastOrder?.company_id) effectiveCompanyId = lastOrder.company_id
      } catch {}

      if (!effectiveCompanyId || effectiveCompanyId === 'c0000000-0000-0000-0000-000000000001') {
        try {
          const { data: userOrder } = await userClient
            .from('orders')
            .select('company_id')
            .not('company_id', 'is', null)
            .limit(1)
            .maybeSingle()
          if (userOrder?.company_id) effectiveCompanyId = userOrder.company_id
        } catch {}
      }

      if (!effectiveCompanyId || effectiveCompanyId === 'c0000000-0000-0000-0000-000000000001') {
        try {
          const { data: anyComp } = await admin.from('companies').select('id').limit(1).maybeSingle()
          if (anyComp?.id) effectiveCompanyId = anyComp.id
        } catch {}
      }
    }

    if (!effectiveCompanyId) {
      effectiveCompanyId = 'c0000000-0000-0000-0000-000000000001'
    }

    // Normalizar acción a estándar UPPERCASE estricto: 'CREATE' | 'UPDATE' | 'DELETE'
    const actRaw = String(params.accion || 'CREATE').toUpperCase()
    const isDelete = actRaw.includes('DELETE') || actRaw.includes('ELIMIN')
    const finalAction = isDelete
      ? 'DELETE'
      : (actRaw.includes('UPDATE') || actRaw.includes('EDIT') || actRaw.includes('ACTUALIZ'))
      ? 'UPDATE'
      : 'CREATE'

    const moduleNormalized = String(params.modulo || 'general').toLowerCase()

    const payloadsToTry = [
      // 1. Esquema base estándar de Supabase (con action, module, new_values, old_values)
      {
        company_id: effectiveCompanyId,
        user_id: userId,
        action: finalAction,
        module: moduleNormalized,
        entity_id: params.registro_id ? String(params.registro_id) : null,
        new_values: params.detalle || null,
        old_values: isDelete ? (params.detalle || params.old_values || null) : (params.old_values || null),
      },
      // 2. Esquema extendido bilingüe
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
        new_values: params.detalle || null,
        detalle: params.detalle || null,
        old_values: isDelete ? (params.detalle || params.old_values || null) : (params.old_values || null),
      },
      // 3. Fallback con INSERT si el check constraint de action solo admite INSERT/UPDATE/DELETE
      ...(finalAction === 'CREATE' ? [
        {
          company_id: effectiveCompanyId,
          user_id: userId,
          action: 'INSERT',
          module: moduleNormalized,
          entity_id: params.registro_id ? String(params.registro_id) : null,
          new_values: params.detalle || null,
        }
      ] : []),
      // 4. Intento sin company_id (si la columna permite nulos en la tabla activa)
      {
        user_id: userId,
        action: finalAction,
        module: moduleNormalized,
        entity_id: params.registro_id ? String(params.registro_id) : null,
        new_values: params.detalle || null,
        old_values: isDelete ? (params.detalle || params.old_values || null) : (params.old_values || null),
      },
    ]

    let lastError: any = null

    // Probar primero con admin client (bypass de RLS mediante service role / anon directo)
    for (const p of payloadsToTry) {
      const res = await (admin.from('audit_logs') as any).insert(p)
      if (!res.error) {
        return { success: true }
      }
      lastError = res.error
    }

    // Probar con userClient autenticado (cookies de sesión)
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
