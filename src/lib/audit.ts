import { registrarAuditoria as registrarAuditoriaAction, type RegistrarAuditoriaParams } from '@/actions/audit'

export type { RegistrarAuditoriaParams }

/**
 * Función helper universal para registrar eventos en el Centro de Auditoría.
 * Todas las inserciones se delegan estrictamente al Server Action en el servidor
 * para prevenir inyecciones directas desde el navegador o rol anónimo.
 */
export async function registrarAuditoria(params: RegistrarAuditoriaParams): Promise<{ success: boolean; error?: string }> {
  try {
    const srvRes = await registrarAuditoriaAction(params)
    if (srvRes && srvRes.success) {
      return { success: true }
    }
    console.error('AUDIT FAILED (server action):', srvRes?.error || 'Desconocido')
    return { success: false, error: srvRes?.error || 'Error al registrar auditoría' }
  } catch (srvErr: any) {
    const msg = srvErr?.message || String(srvErr)
    console.error('AUDIT FAILED (server exception):', msg)
    return { success: false, error: msg }
  }
}
