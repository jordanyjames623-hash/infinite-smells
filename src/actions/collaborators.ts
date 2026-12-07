'use server'

import { getAdminClient } from '@/lib/supabase/admin'
import { createSupabaseServer } from '@/lib/supabase/server'
import { registrarAuditoria } from '@/actions/audit'

/**
 * Elimina un colaborador del sistema bajo estrictas validaciones de seguridad:
 * 1. El colaborador no debe tener mercancía asignada en mano (> 0 unidades).
 * 2. El colaborador no debe tener comisiones acumuladas pendientes de liquidar (> RD$0).
 * 3. Registra el evento en el Centro de Auditoría (audit_logs).
 */
export async function deleteCollaboratorAction(collaboratorId: string, companyId?: string | null) {
  try {
    const cleanId = String(collaboratorId || '').trim()
    if (!cleanId) {
      return { success: false, error: 'Identificador de colaborador no válido' }
    }

    const admin = getAdminClient()
    const userClient = createSupabaseServer()

    // 1. Obtener datos actuales del colaborador
    let { data: collab, error: fetchErr } = await admin
      .from('collaborators')
      .select('id, name, code, company_id')
      .eq('id', cleanId)
      .maybeSingle()

    if (fetchErr || !collab) {
      const userRes = await userClient
        .from('collaborators')
        .select('id, name, code, company_id')
        .eq('id', cleanId)
        .maybeSingle()
      if (userRes.data) {
        collab = userRes.data
        fetchErr = null
      }
    }

    if (fetchErr || !collab) {
      return { success: false, error: 'El colaborador no existe o ya fue eliminado' }
    }

    // SEC-010: solo personal con acceso activo a la empresa del colaborador
    // (o super-admin) puede borrarlo. Sin sesión o de otra empresa: no.
    const {
      data: { user: deleteUser },
    } = await userClient.auth.getUser()
    if (!deleteUser) {
      return { success: false, error: 'No autorizado' }
    }
    const { data: deleteProfile } = await admin
      .from('profiles')
      .select('active, is_super_admin')
      .eq('id', deleteUser.id)
      .maybeSingle()
    if (!(deleteProfile?.active && deleteProfile?.is_super_admin)) {
      const { data: deleteAccess } = await admin
        .from('user_company_access')
        .select('id')
        .eq('user_id', deleteUser.id)
        .eq('company_id', collab.company_id)
        .eq('active', true)
        .maybeSingle()
      if (!deleteAccess) {
        return { success: false, error: 'No autorizado' }
      }
    }

    // 2. REGLA DE SEGURIDAD 1: Validar si tiene mercancía asignada en la calle (> 0 uds)
    const { data: invRows } = await admin
      .from('collaborator_inventory')
      .select('id, quantity')
      .eq('collaborator_id', cleanId)

    const totalStock = (invRows || []).reduce((acc, it) => acc + Math.max(0, Number(it.quantity || 0)), 0)
    if (totalStock > 0) {
      return {
        success: false,
        error: `No se puede eliminar a "${collab.name}": Tiene ${totalStock} unidad(es) de mercancía asignada en mano. Retira o liquida la mercancía antes de eliminarlo.`,
      }
    }

    // 3. REGLA DE SEGURIDAD 2: Validar si tiene comisiones pendientes por pagar (> RD$0)
    const [{ data: salesRows }, { data: payoutRows }] = await Promise.all([
      admin.from('collaborator_sales').select('total_commission').eq('collaborator_id', cleanId),
      admin.from('collaborator_payouts').select('amount').eq('collaborator_id', cleanId),
    ])

    const earned = (salesRows || []).reduce((acc, s) => acc + Number(s.total_commission || 0), 0)
    const paid = (payoutRows || []).reduce((acc, p) => acc + Number(p.amount || 0), 0)
    const pendingCommission = Math.max(0, earned - paid)

    if (pendingCommission > 0) {
      return {
        success: false,
        error: `No se puede eliminar a "${collab.name}": Tiene RD$${pendingCommission.toLocaleString()} en comisiones pendientes por pagar. Entrega o liquida el balance antes de eliminarlo.`,
      }
    }

    // 4. Limpiar registros accesorios en 0 de inventario, ventas y pagos para prevenir violaciones de foreign key
    // (incluye la solicitud de auto-registro: su `collaborator_id` referencia
    // a este colaborador y sin borrarla el DELETE viola la FK
    // `collaborator_registration` — pasó en la verificación en vivo del PR #30).
    try {
      await admin.from('collaborator_inventory').delete().eq('collaborator_id', cleanId)
      await admin.from('collaborator_payouts').delete().eq('collaborator_id', cleanId)
      await admin.from('collaborator_sales').delete().eq('collaborator_id', cleanId)
      await admin.from('collaborator_registrations').delete().eq('collaborator_id', cleanId)
    } catch (cleanupErr: any) {
      console.warn('Aviso limpiando registros accesorios de colaborador:', cleanupErr?.message)
    }

    // 5. Eliminar el registro del colaborador
    let { error: deleteErr } = await admin.from('collaborators').delete().eq('id', cleanId)
    if (deleteErr) {
      const userDel = await userClient.from('collaborators').delete().eq('id', cleanId)
      if (userDel.error) {
        return { success: false, error: userDel.error.message || deleteErr.message }
      }
    }

    // 6. Asentar en Centro de Auditoría
    try {
      await registrarAuditoria({
        companyId: companyId || collab.company_id,
        modulo: 'colaboradores',
        accion: 'DELETE',
        registro_id: collab.id,
        detalle: {
          id: collab.id,
          nombre: collab.name,
          codigo: collab.code,
          motivo: 'Eliminación manual desde módulo de colaboradores',
        },
      })
    } catch (auditErr: any) {
      console.warn('Aviso registrando auditoría de eliminación de colaborador:', auditErr?.message)
    }

    return {
      success: true,
      message: `Colaborador "${collab.name}" eliminado correctamente`,
    }
  } catch (err: any) {
    console.error('Excepción en deleteCollaboratorAction:', err)
    return { success: false, error: err?.message || 'Error inesperado al eliminar colaborador' }
  }
}
