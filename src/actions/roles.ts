'use server'

import { getAdminClient } from '@/lib/supabase/admin'
import { createSupabaseServer } from '@/lib/supabase/server'

const MODULES = [
  'sales',
  'orders',
  'inventory',
  'products',
  'decants',
  'price_health',
  'purchases',
  'shipments',
  'cash',
  'customers',
  'credits',
  'commissions',
  'collaborators',
  'promotions',
  'discounts',
  'categories',
  'stores',
  'users',
  'roles',
  'reports',
  'accounting',
  'audit',
  'data_export',
  'settings',
  'support',
]

export interface SaveRoleInput {
  roleId?: string | null
  companyId?: string | null
  name: string
  description?: string | null
}

export async function saveRoleAction(params: SaveRoleInput) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) {
      return { success: false, error: 'No autorizado: Debes iniciar sesión como personal' }
    }

    const admin = getAdminClient()

    const { data: profile } = await admin
      .from('profiles')
      .select('id, role, default_company_id, active')
      .eq('id', user.id)
      .maybeSingle()

    if (!profile || !profile.active) {
      return { success: false, error: 'Acceso denegado: Tu cuenta no tiene permisos activos' }
    }

    const effectiveCompanyId =
      params.companyId ||
      profile.default_company_id ||
      'c0000000-0000-0000-0000-000000000001'

    const cleanName = params.name.trim()
    if (!cleanName) {
      return { success: false, error: 'El nombre del rol es obligatorio. Escribe un nombre como "Supervisor" o "Vendedor".' }
    }

    // 1. Si es actualización de rol existente
    if (params.roleId) {
      const { data: updated, error } = await admin
        .from('roles')
        .update({
          name: cleanName,
          description: params.description?.trim() || null,
        })
        .eq('id', params.roleId)
        .select()
        .single()

      if (error) {
        return { success: false, error: error.message }
      }

      return { success: true, role: updated }
    }

    // 2. Si es creación de nuevo rol
    const { data: newRole, error } = await admin
      .from('roles')
      .insert({
        company_id: effectiveCompanyId,
        name: cleanName,
        description: params.description?.trim() || null,
        is_system: false,
      })
      .select()
      .single()

    if (error || !newRole) {
      console.error('Error insertando rol en Supabase:', error)
      return { success: false, error: error?.message || 'Error al crear rol' }
    }

    // 3. Inicializar permisos por defecto para cada módulo
    const defaultPerms = MODULES.map((modKey) => ({
      role_id: newRole.id,
      module: modKey,
      can_view: true,
      can_create: false,
      can_edit: false,
      can_delete: false,
      can_approve: false,
      can_export: false,
    }))

    try {
      await admin.from('role_permissions').insert(defaultPerms)
    } catch (e: any) {
      console.warn('Aviso: no se pudieron inicializar permisos por defecto:', e.message)
    }

    return { success: true, role: newRole }
  } catch (err: any) {
    console.error('Excepción en saveRoleAction:', err)
    return { success: false, error: err?.message || 'Error inesperado al guardar rol' }
  }
}

export interface TogglePermissionInput {
  roleId: string
  moduleKey: string
  actionKey: 'can_view' | 'can_create' | 'can_edit' | 'can_delete' | 'can_approve' | 'can_export'
  newValue: boolean
}

export async function togglePermissionAction(params: TogglePermissionInput) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) {
      return { success: false, error: 'No autorizado' }
    }

    const admin = getAdminClient()

    const { data: existing } = await admin
      .from('role_permissions')
      .select('id')
      .eq('role_id', params.roleId)
      .eq('module', params.moduleKey)
      .maybeSingle()

    if (existing) {
      const { error } = await admin
        .from('role_permissions')
        .update({ [params.actionKey]: params.newValue })
        .eq('id', existing.id)

      if (error) return { success: false, error: error.message }
    } else {
      const { error } = await admin.from('role_permissions').insert({
        role_id: params.roleId,
        module: params.moduleKey,
        can_view: params.actionKey === 'can_view' ? params.newValue : true,
        can_create: params.actionKey === 'can_create' ? params.newValue : false,
        can_edit: params.actionKey === 'can_edit' ? params.newValue : false,
        can_delete: params.actionKey === 'can_delete' ? params.newValue : false,
        can_approve: params.actionKey === 'can_approve' ? params.newValue : false,
        can_export: params.actionKey === 'can_export' ? params.newValue : false,
      })

      if (error) return { success: false, error: error.message }
    }

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al actualizar permiso' }
  }
}

export interface ToggleSensitivePermissionInput {
  roleId: string
  flag: 'view_cost' | 'view_profit' | 'view_cash' | 'view_other_employees'
  newValue: boolean
}

export async function toggleSensitivePermissionAction(params: ToggleSensitivePermissionInput) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) {
      return { success: false, error: 'No autorizado' }
    }

    const admin = getAdminClient()
    const targetModule = params.flag === 'view_cash' ? 'cash' : 'financials'

    const { data: existing } = await admin
      .from('role_permissions')
      .select('id')
      .eq('role_id', params.roleId)
      .eq('module', targetModule)
      .maybeSingle()

    if (existing) {
      const { error } = await admin
        .from('role_permissions')
        .update({ [params.flag]: params.newValue })
        .eq('id', existing.id)

      if (error) return { success: false, error: error.message }
    } else {
      const { error } = await admin.from('role_permissions').insert({
        role_id: params.roleId,
        module: targetModule,
        can_view: true,
        [params.flag]: params.newValue,
      })

      if (error) return { success: false, error: error.message }
    }

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al actualizar restricción' }
  }
}

export async function deleteRoleAction(roleId: string) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) {
      return { success: false, error: 'No autorizado' }
    }

    const admin = getAdminClient()

    // Verificar que no sea rol de sistema
    const { data: role } = await admin.from('roles').select('is_system').eq('id', roleId).maybeSingle()
    if (role?.is_system) {
      return { success: false, error: 'Los roles del sistema no pueden eliminarse' }
    }

    const { error } = await admin.from('roles').delete().eq('id', roleId)
    if (error) {
      return { success: false, error: error.message }
    }

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al eliminar rol' }
  }
}
