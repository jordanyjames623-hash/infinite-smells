'use server'

import { getAdminClient } from '@/lib/supabase/admin'
import { requireTenantRole, PRINCIPAL_COMPANY_ID } from '@/lib/serverAuth'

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
    const admin = getAdminClient()

    // C-06: la empresa del registro manda. Al actualizar, verificar contra el
    // company_id del rol objetivo; al crear, contra la empresa solicitada.
    // Los roles de sistema solo los toca un super-admin de plataforma.
    let effectiveCompanyId: string
    if (params.roleId) {
      const { data: targetRole } = await admin
        .from('roles')
        .select('company_id, is_system')
        .eq('id', params.roleId)
        .maybeSingle()
      if (!targetRole) {
        return { success: false, error: 'Rol no encontrado' }
      }
      const auth = await requireTenantRole(['admin'], targetRole.company_id ?? PRINCIPAL_COMPANY_ID)
      if (targetRole.is_system && !auth.isSuperAdmin) {
        return { success: false, error: 'Los roles del sistema solo pueden modificarse por un super-admin de plataforma' }
      }
      effectiveCompanyId = targetRole.company_id ?? ''
    } else {
      const auth = await requireTenantRole(['admin'], params.companyId ?? null)
      effectiveCompanyId = auth.companyId
    }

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
    // Verificar si ya existe un rol con ese nombre para esta empresa (evitar error de restricción única)
    const { data: existingRoles } = await admin
      .from('roles')
      .select('id, name, is_system')
      .eq('company_id', effectiveCompanyId)
      .ilike('name', cleanName)
      .limit(1)

    if (existingRoles && existingRoles.length > 0) {
      const match = existingRoles[0]
      // Si el rol ya existe para esta empresa, actualizarlo en vez de fallar con error de clave duplicada
      const { data: updated, error: updErr } = await admin
        .from('roles')
        .update({
          description: params.description?.trim() || null,
        })
        .eq('id', match.id)
        .select()
        .single()

      if (updErr) return { success: false, error: updErr.message }
      return { success: true, role: updated, message: `El rol "${match.name}" ya existía y fue actualizado.` }
    }

    // Verificar si es un rol de sistema
    const { data: systemRole } = await admin
      .from('roles')
      .select('id, name')
      .eq('is_system', true)
      .ilike('name', cleanName)
      .limit(1)

    if (systemRole && systemRole.length > 0) {
      return {
        success: false,
        error: `"${systemRole[0].name}" es un rol predeterminado del sistema. Elige otro nombre (ej: "${cleanName} de Tienda" o "${cleanName} Comercial").`,
      }
    }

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

// Cargar roles y permisos con cliente administrativo seguro
export async function fetchRolesDataAction(companyId?: string | null) {
  try {
    // C-05: solo admin/manager del tenant verificado.
    const auth = await requireTenantRole(['admin', 'manager'], companyId)
    const admin = getAdminClient()
    const effectiveCompanyId = auth.companyId

    const { data: rList, error: rErr } = await admin
      .from('roles')
      .select('*')
      // C-06 resto: company_id.is.null solo para la principal (legacy);
      // los roles de sistema (is_system) sí se ven en todas las empresas.
      .or(
        effectiveCompanyId === PRINCIPAL_COMPANY_ID
          ? `company_id.eq.${effectiveCompanyId},is_system.eq.true,company_id.is.null`
          : `company_id.eq.${effectiveCompanyId},is_system.eq.true`,
      )
      .order('created_at')

    if (rErr) console.warn('Aviso cargando roles:', rErr.message)

    // C-05: permisos solo de los roles devueltos (antes se leían TODOS
    // los role_permissions de todas las empresas).
    const roleIds = (rList || []).map((r) => r.id)
    let permList: any[] = []
    if (roleIds.length > 0) {
      const { data } = await admin.from('role_permissions').select('*').in('role_id', roleIds)
      permList = data || []
    }

    const fullRoles = (rList || []).map((r) => ({
      ...r,
      permissions: (permList || []).filter((p) => p.role_id === r.id),
    }))

    return { success: true, roles: fullRoles }
  } catch (err: any) {
    return { success: false, error: err?.message, roles: [] }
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
    const admin = getAdminClient()

    // C-06: la empresa del rol objetivo manda; los roles de sistema solo los
    // toca un super-admin de plataforma.
    const { data: targetRole } = await admin
      .from('roles')
      .select('company_id, is_system')
      .eq('id', params.roleId)
      .maybeSingle()
    if (!targetRole) {
      return { success: false, error: 'Rol no encontrado' }
    }
    const auth = await requireTenantRole(['admin'], targetRole.company_id ?? PRINCIPAL_COMPANY_ID)
    if (targetRole.is_system && !auth.isSuperAdmin) {
      return { success: false, error: 'Los roles del sistema solo pueden modificarse por un super-admin de plataforma' }
    }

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
    const admin = getAdminClient()

    // C-06: la empresa del rol objetivo manda; los roles de sistema solo los
    // toca un super-admin de plataforma.
    const { data: targetRole } = await admin
      .from('roles')
      .select('company_id, is_system')
      .eq('id', params.roleId)
      .maybeSingle()
    if (!targetRole) {
      return { success: false, error: 'Rol no encontrado' }
    }
    const auth = await requireTenantRole(['admin'], targetRole.company_id ?? PRINCIPAL_COMPANY_ID)
    if (targetRole.is_system && !auth.isSuperAdmin) {
      return { success: false, error: 'Los roles del sistema solo pueden modificarse por un super-admin de plataforma' }
    }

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

export async function bulkUpdateRolePermissionsAction(params: {
  roleId: string
  mode: 'view_only' | 'all' | 'none'
}) {
  try {
    const admin = getAdminClient()

    // C-06: la empresa del rol objetivo manda; los roles de sistema solo los
    // toca un super-admin de plataforma.
    const { data: targetRole } = await admin
      .from('roles')
      .select('company_id, is_system')
      .eq('id', params.roleId)
      .maybeSingle()
    if (!targetRole) {
      return { success: false, error: 'Rol no encontrado' }
    }
    const auth = await requireTenantRole(['admin'], targetRole.company_id ?? PRINCIPAL_COMPANY_ID)
    if (targetRole.is_system && !auth.isSuperAdmin) {
      return { success: false, error: 'Los roles del sistema solo pueden modificarse por un super-admin de plataforma' }
    }

    const { roleId, mode } = params

    for (const modKey of MODULES) {
      const payload = {
        role_id: roleId,
        module: modKey,
        can_view: mode === 'all' || mode === 'view_only',
        can_create: mode === 'all',
        can_edit: mode === 'all',
        can_delete: mode === 'all',
        can_approve: mode === 'all',
        can_export: mode === 'all',
      }

      const { data: existing } = await admin
        .from('role_permissions')
        .select('id')
        .eq('role_id', roleId)
        .eq('module', modKey)
        .maybeSingle()

      if (existing) {
        await admin.from('role_permissions').update(payload).eq('id', existing.id)
      } else {
        await admin.from('role_permissions').insert(payload)
      }
    }

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error en actualización masiva de permisos' }
  }
}

export async function deleteRoleAction(roleId: string) {
  try {
    const admin = getAdminClient()

    // C-06: la empresa del rol objetivo manda; los roles de sistema solo los
    // elimina un super-admin de plataforma.
    const { data: targetRole } = await admin
      .from('roles')
      .select('company_id, is_system')
      .eq('id', roleId)
      .maybeSingle()
    if (!targetRole) {
      return { success: false, error: 'Rol no encontrado' }
    }
    const auth = await requireTenantRole(['admin'], targetRole.company_id ?? PRINCIPAL_COMPANY_ID)
    if (targetRole.is_system && !auth.isSuperAdmin) {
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
