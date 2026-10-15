import { registrarAuditoria as registrarAuditoriaAction, type RegistrarAuditoriaParams } from '@/actions/audit'
import { getSupabase } from '@/lib/supabase/client'

export type { RegistrarAuditoriaParams }

/**
 * Función helper universal para registrar eventos en el Centro de Auditoría.
 * Soporta ejecución tanto en cliente (browser con JWT autenticado) como en servidor.
 */
export async function registrarAuditoria(params: RegistrarAuditoriaParams) {
  let insertedOnClient = false

  // 1. Si estamos en el navegador, insertar directamente con el cliente autenticado
  if (typeof window !== 'undefined') {
    try {
      const supabase = getSupabase()
      const {
        data: { user },
      } = await supabase.auth.getUser()
      const effectiveCompanyId = params.companyId || 'c0000000-0000-0000-0000-000000000001'

      const isDelete = params.accion.toLowerCase().includes('eliminar') || params.accion.toLowerCase().includes('delete')

      // Intento 1: esquema extendido (columnas en español y en inglés)
      const fullPayload = {
        company_id: effectiveCompanyId,
        user_id: user?.id || null,
        usuario_id: user?.id || null,
        usuario_email: user?.email || null,
        action: params.accion,
        accion: params.accion,
        module: params.modulo,
        modulo: params.modulo,
        entity_id: params.registro_id ? String(params.registro_id) : null,
        registro_id: params.registro_id ? String(params.registro_id) : null,
        new_values: params.detalle || null,
        detalle: params.detalle || null,
        old_values: isDelete ? params.detalle : null,
      }

      let res = await supabase.from('audit_logs').insert(fullPayload)

      // Intento 2: si falla por columna inexistente, usar esquema base garantizado
      if (res.error) {
        const basePayload = {
          company_id: effectiveCompanyId,
          user_id: user?.id || null,
          action: params.accion,
          module: params.modulo,
          entity_id: params.registro_id ? String(params.registro_id) : null,
          new_values: params.detalle || null,
          old_values: isDelete ? params.detalle : null,
        }
        res = await supabase.from('audit_logs').insert(basePayload)
      }

      if (res.error) {
        console.error('[AUDITORIA] Error al insertar en audit_logs desde cliente:', res.error)
      } else {
        insertedOnClient = true
      }
    } catch (clientErr) {
      console.error('[AUDITORIA] Excepción en cliente al registrar auditoría:', clientErr)
    }
  }

  // 2. Ejecutar también en el servidor para persistencia completa y trazabilidad
  try {
    const srvRes = await registrarAuditoriaAction(params)
    if (!srvRes.success && !insertedOnClient) {
      console.error('[AUDITORIA] Falló inserción en servidor:', srvRes.error)
    }
    return { success: insertedOnClient || srvRes.success }
  } catch (err: any) {
    if (!insertedOnClient) {
      console.error('[AUDITORIA] Error registrando auditoría en servidor:', err)
    }
    return { success: insertedOnClient }
  }
}
