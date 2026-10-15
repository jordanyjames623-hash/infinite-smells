import { registrarAuditoria as registrarAuditoriaAction, type RegistrarAuditoriaParams } from '@/actions/audit'

export type { RegistrarAuditoriaParams }

/**
 * Función helper universal para registrar eventos en el Centro de Auditoría.
 */
export async function registrarAuditoria(params: RegistrarAuditoriaParams) {
  try {
    return await registrarAuditoriaAction(params)
  } catch (err) {
    console.warn('Error registrando auditoría:', err)
    return { success: false }
  }
}
