'use server'

import { getAdminClient } from '@/lib/supabase/admin'
import { verifyServerTenantAccess } from '@/lib/serverAuth'

export interface SystemAlert {
  id: string
  company_id: string | null
  type: 'duplicate_order' | 'stuck_order' | 'negative_stock' | 'error_spike' | 'anomalous_sales'
  severity: 'info' | 'warning' | 'critical'
  title: string
  detail: Record<string, any>
  is_read: boolean
  created_at: string
}

/**
 * Obtiene las alertas del sistema ordenadas por fecha reciente
 */
export async function getSystemAlertsAction(limit = 50): Promise<{
  success: boolean
  alerts: SystemAlert[]
  error?: string
}> {
  try {
    const auth = await verifyServerTenantAccess()
    if (!auth.authorized) {
      return { success: false, alerts: [], error: 'No autorizado' }
    }

    const admin = getAdminClient()
    let query = admin
      .from('system_alerts')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit)

    if (auth.effectiveCompanyId && !auth.isSuperAdmin) {
      query = query.or(`company_id.eq.${auth.effectiveCompanyId},company_id.is.null`)
    }

    const { data, error } = await query

    if (error) {
      return { success: false, alerts: [], error: error.message }
    }

    return { success: true, alerts: (data ?? []) as SystemAlert[] }
  } catch (err: any) {
    return { success: false, alerts: [], error: err.message || 'Error al obtener alertas' }
  }
}

/**
 * Marca una alerta específica como leída
 */
export async function markAlertReadAction(alertId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const auth = await verifyServerTenantAccess()
    if (!auth.authorized) {
      return { success: false, error: 'No autorizado' }
    }

    const admin = getAdminClient()

    // C-06: acotado por empresa como markAllAlertsReadAction: un tenant
    // solo puede marcar como leídas sus propias alertas (o las globales
    // con company_id null); un super-admin no lleva filtro.
    let query = admin
      .from('system_alerts')
      .update({ is_read: true })
      .eq('id', alertId)

    if (auth.effectiveCompanyId && !auth.isSuperAdmin) {
      query = query.or(`company_id.eq.${auth.effectiveCompanyId},company_id.is.null`)
    }

    const { error } = await query

    if (error) {
      return { success: false, error: error.message }
    }

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Error al marcar alerta como leída' }
  }
}

/**
 * Marca todas las alertas activas como leídas
 */
export async function markAllAlertsReadAction(): Promise<{ success: boolean; error?: string }> {
  try {
    const auth = await verifyServerTenantAccess()
    if (!auth.authorized) {
      return { success: false, error: 'No autorizado' }
    }

    const admin = getAdminClient()
    let query = admin
      .from('system_alerts')
      .update({ is_read: true })
      .eq('is_read', false)

    if (auth.effectiveCompanyId && !auth.isSuperAdmin) {
      query = query.or(`company_id.eq.${auth.effectiveCompanyId},company_id.is.null`)
    }

    const { error } = await query

    if (error) {
      return { success: false, error: error.message }
    }

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Error al marcar todas las alertas' }
  }
}

/**
 * Obtiene la cantidad de alertas no leídas para mostrar el badge en el sidebar
 */
export async function getUnreadAlertsCountAction(): Promise<{ count: number }> {
  try {
    const auth = await verifyServerTenantAccess()
    if (!auth.authorized) return { count: 0 }

    const admin = getAdminClient()
    let query = admin
      .from('system_alerts')
      .select('id', { count: 'exact', head: true })
      .eq('is_read', false)

    if (auth.effectiveCompanyId && !auth.isSuperAdmin) {
      query = query.or(`company_id.eq.${auth.effectiveCompanyId},company_id.is.null`)
    }

    const { count, error } = await query
    if (error) return { count: 0 }

    return { count: count ?? 0 }
  } catch {
    return { count: 0 }
  }
}
