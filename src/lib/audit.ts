import { registrarAuditoria as registrarAuditoriaAction, type RegistrarAuditoriaParams } from '@/actions/audit'
import { getSupabase } from '@/lib/supabase/client'

export type { RegistrarAuditoriaParams }

/**
 * Función helper universal para registrar eventos en el Centro de Auditoría.
 * Soporta ejecución tanto en cliente (browser con JWT autenticado) como en servidor.
 * Registra de forma explícita cualquier error con console.error("AUDIT FAILED:", error).
 */
export async function registrarAuditoria(params: RegistrarAuditoriaParams): Promise<{ success: boolean; error?: string }> {
  let inserted = false
  let lastErr: any = null

  // 1. Invocar Server Action como método primario con credenciales seguras
  try {
    const srvRes = await registrarAuditoriaAction(params)
    if (srvRes && srvRes.success) {
      inserted = true
      return { success: true }
    } else if (srvRes && !srvRes.success) {
      lastErr = srvRes.error
      console.warn('AUDIT WARNING (server action falló, probando cliente):', srvRes.error)
    }
  } catch (srvErr: any) {
    lastErr = srvErr?.message || srvErr
    console.warn('AUDIT WARNING (server action exception):', srvErr?.message || srvErr)
  }

  // 2. Si estamos en el navegador y el server action no confirmó, intentar directo en cliente
  if (typeof window !== 'undefined' && !inserted) {
    try {
      const supabase = getSupabase()
      const {
        data: { user },
      } = await supabase.auth.getUser()
      const effectiveCompanyId = params.companyId || 'c0000000-0000-0000-0000-000000000001'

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

      const payloads = [
        // 1. Esquema estándar en inglés
        {
          company_id: effectiveCompanyId,
          user_id: user?.id || null,
          action: finalAction,
          module: moduleNormalized,
          entity_id: params.registro_id ? String(params.registro_id) : null,
          new_values: finalNew,
          old_values: finalOld,
        },
        // 2. Fallback de action = INSERT si CREATE tiene check constraint
        ...(finalAction === 'CREATE' ? [
          {
            company_id: effectiveCompanyId,
            user_id: user?.id || null,
            action: 'INSERT',
            module: moduleNormalized,
            entity_id: params.registro_id ? String(params.registro_id) : null,
            new_values: finalNew,
            old_values: finalOld,
          }
        ] : []),
        // 3. Esquema bilingüe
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
          new_values: finalNew,
          detalle: finalNew,
          old_values: finalOld,
        },
        // 4. Fallback sin user_id
        {
          company_id: effectiveCompanyId,
          action: finalAction,
          module: moduleNormalized,
          entity_id: params.registro_id ? String(params.registro_id) : null,
          new_values: finalNew,
          old_values: finalOld,
        },
      ]

      for (const p of payloads) {
        const res = await (supabase.from('audit_logs') as any).insert(p)
        if (!res.error) {
          inserted = true
          return { success: true }
        } else {
          lastErr = res.error
        }
      }
    } catch (clientErr: any) {
      lastErr = clientErr?.message || clientErr
    }
  }

  if (!inserted) {
    console.error('AUDIT FAILED:', lastErr)
  }

  return { success: inserted, error: lastErr?.message || String(lastErr) }
}
