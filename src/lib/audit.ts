import { registrarAuditoria as registrarAuditoriaAction, type RegistrarAuditoriaParams } from '@/actions/audit'
import { getSupabase } from '@/lib/supabase/client'

export type { RegistrarAuditoriaParams }

/**
 * Función helper universal para registrar eventos en el Centro de Auditoría.
 * Soporta ejecución tanto en cliente (browser con JWT autenticado) como en servidor.
 */
export async function registrarAuditoria(params: RegistrarAuditoriaParams) {
  let inserted = false

  // Normalizar acción a estándar UPPERCASE: 'CREATE' | 'UPDATE' | 'DELETE'
  const actRaw = String(params.accion || 'CREATE').toUpperCase()
  const isDelete = actRaw.includes('DELETE') || actRaw.includes('ELIMIN')
  const finalAction = isDelete
    ? 'DELETE'
    : (actRaw.includes('UPDATE') || actRaw.includes('EDIT') || actRaw.includes('ACTUALIZ'))
    ? 'UPDATE'
    : 'CREATE'

  const moduleNormalized = String(params.modulo || 'general').toLowerCase()

  // 1. Invocar Server Action como método primario con credenciales seguras
  try {
    const srvRes = await registrarAuditoriaAction({
      ...params,
      accion: finalAction,
      modulo: moduleNormalized,
    })
    if (srvRes && srvRes.success) {
      inserted = true
    }
  } catch (srvErr: any) {
    console.warn('[AUDITORIA] Falló inserción mediante server action:', srvErr?.message)
  }

  // 2. Si estamos en el navegador y el server action no confirmó, intentar directo en cliente
  if (typeof window !== 'undefined' && !inserted) {
    try {
      const supabase = getSupabase()
      const {
        data: { user },
      } = await supabase.auth.getUser()
      const effectiveCompanyId = params.companyId || 'c0000000-0000-0000-0000-000000000001'

      const payloads = [
        {
          company_id: effectiveCompanyId,
          user_id: user?.id || null,
          action: finalAction,
          module: moduleNormalized,
          entity_id: params.registro_id ? String(params.registro_id) : null,
          new_values: params.detalle || null,
          old_values: isDelete ? (params.detalle || params.old_values || null) : (params.old_values || null),
        },
        {
          company_id: effectiveCompanyId,
          user_id: user?.id || null,
          usuario_id: user?.id || null,
          usuario_email: user?.email || null,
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
        {
          user_id: user?.id || null,
          action: finalAction,
          module: moduleNormalized,
          entity_id: params.registro_id ? String(params.registro_id) : null,
          new_values: params.detalle || null,
          old_values: isDelete ? (params.detalle || params.old_values || null) : (params.old_values || null),
        },
      ]

      for (const p of payloads) {
        const res = await (supabase.from('audit_logs') as any).insert(p)
        if (!res.error) {
          inserted = true
          break
        }
      }
    } catch (clientErr: any) {
      console.warn('[AUDITORIA] Excepción en cliente al registrar auditoría:', clientErr?.message)
    }
  }

  return { success: inserted }
}
