'use server'

import { getAdminClient } from '@/lib/supabase/admin'
import { createSupabaseServer } from '@/lib/supabase/server'

export interface CreateEmployeeInput {
  companyId: string
  fullName: string
  phone?: string | null
  identificationId?: string | null
  emailContact?: string | null
  employeeCode: string
  password: string
  customRoleId?: string | null
  storeIds: string[]
}

export interface UpdateEmployeeInput {
  userId: string
  companyId: string
  fullName: string
  phone?: string | null
  identificationId?: string | null
  customRoleId?: string | null
  storeIds: string[]
  newPassword?: string | null
  active?: boolean
}

/**
 * Asegura que una empresa tenga un código único (ej: "IS", "INF", "SMELL")
 * Si no lo tiene, lo genera y persiste en la base de datos.
 */
export async function ensureCompanyCode(companyId: string): Promise<string> {
  const admin = getAdminClient()

  const { data: comp } = await admin
    .from('companies')
    .select('id, name, slug, code, settings')
    .eq('id', companyId)
    .maybeSingle()

  if (!comp) return 'EMP'

  // Si ya tiene código persistido en columna code o settings
  if (comp.code && comp.code.trim()) {
    return comp.code.trim().toUpperCase()
  }
  const settingsCode = (comp.settings as any)?.company_code
  if (settingsCode && typeof settingsCode === 'string' && settingsCode.trim()) {
    return settingsCode.trim().toUpperCase()
  }

  // Si es Infinite Smells, asignar "IS"
  let base = 'IS'
  if (comp.id !== 'c0000000-0000-0000-0000-000000000001' && comp.slug !== 'infinite-smells') {
    // Generar código desde las iniciales o primeras letras
    const words = comp.name.trim().split(/\s+/)
    if (words.length >= 2) {
      base = (words[0][0] + words[1][0]).toUpperCase()
    } else {
      base = comp.name.trim().substring(0, 3).toUpperCase()
    }
    base = base.replace(/[^A-Z0-9]/g, '') || 'EMP'
  }

  // Verificar si existe colisión de código de empresa
  let candidate = base
  let counter = 1
  while (true) {
    const { data: existing } = await admin
      .from('companies')
      .select('id')
      .neq('id', companyId)
      .eq('code', candidate)
      .maybeSingle()

    if (!existing) break
    candidate = `${base}${counter}`
    counter++
  }

  // Guardar en la empresa
  try {
    await admin.from('companies').update({ code: candidate }).eq('id', companyId)
  } catch {}

  try {
    const prevSettings = (comp.settings as any) || {}
    await admin
      .from('companies')
      .update({
        settings: { ...prevSettings, company_code: candidate },
      })
      .eq('id', companyId)
  } catch {}

  return candidate
}

/**
 * Genera el siguiente Código Único de Empleado (ej: IS-101, IS-102...)
 * Comprobando en base de datos que absolutamente nadie más tenga ese ID.
 */
export async function generateUniqueEmployeeCodeAction(companyId: string) {
  try {
    const admin = getAdminClient()
    const companyCode = await ensureCompanyCode(companyId)

    // Buscar todos los employee_code que empiecen por este prefijo
    const { data: existingProfiles } = await admin
      .from('profiles')
      .select('employee_code')
      .ilike('employee_code', `${companyCode}-%`)

    const usedNumbers = new Set<number>()
    for (const p of existingProfiles || []) {
      if (!p.employee_code) continue
      const match = p.employee_code.match(new RegExp(`^${companyCode}-(\\d+)$`, 'i'))
      if (match) {
        usedNumbers.add(parseInt(match[1], 10))
      }
    }

    // Comenzar desde 101
    let nextNum = 101
    while (usedNumbers.has(nextNum)) {
      nextNum++
    }

    // Validar colisión global adicional
    let candidate = `${companyCode}-${nextNum}`
    while (true) {
      const { data: col } = await admin
        .from('profiles')
        .select('id')
        .eq('employee_code', candidate)
        .maybeSingle()

      if (!col) break
      nextNum++
      candidate = `${companyCode}-${nextNum}`
    }

    return {
      success: true,
      companyCode,
      employeeCode: candidate,
    }
  } catch (err: any) {
    console.error('Error generando código único de empleado:', err)
    return { success: false, error: err.message || 'Error generando código de empleado' }
  }
}

/**
 * Verifica en tiempo real si un código de empleado ya está en uso
 */
export async function checkEmployeeCodeAvailabilityAction(code: string) {
  try {
    const admin = getAdminClient()
    const clean = code.trim().toUpperCase()
    if (!clean) return { available: false, error: 'Código vacío' }

    const { data } = await admin.from('profiles').select('id').eq('employee_code', clean).maybeSingle()
    return { available: !data }
  } catch {
    return { available: false }
  }
}

/**
 * Carga todo el personal de la empresa activa con sus roles y sucursales
 */
export async function fetchEmployeesAction(companyId: string) {
  try {
    const admin = getAdminClient()
    const companyCode = await ensureCompanyCode(companyId)

    // 1. Obtener los perfiles pertenecientes a la empresa
    const { data: accessRows } = await admin
      .from('user_company_access')
      .select('user_id, role_id, is_owner, active')
      .eq('company_id', companyId)

    const userIds = (accessRows || []).map((a) => a.user_id)

    // Si aún no están en user_company_access, buscar por default_company_id
    let profilesQuery = admin.from('profiles').select('*').order('created_at')
    if (userIds.length > 0) {
      profilesQuery = profilesQuery.or(`id.in.(${userIds.join(',')}),default_company_id.eq.${companyId}`)
    } else {
      profilesQuery = profilesQuery.eq('default_company_id', companyId)
    }

    const { data: rawProfiles, error: profErr } = await profilesQuery
    if (profErr) throw profErr

    // 2. Obtener roles de la empresa
    const { data: roles } = await admin
      .from('roles')
      .select('id, name, description, is_system')
      .or(`company_id.eq.${companyId},is_system.eq.true`)
      .order('created_at')

    // 3. Obtener sucursales de la empresa
    const { data: stores } = await admin
      .from('stores')
      .select('id, name, is_online, active')
      .eq('company_id', companyId)
      .order('name')

    // 4. Obtener enlaces de store_users
    const { data: storeLinks } = await admin.from('store_users').select('store_id, user_id')

    const roleMap = new Map((roles || []).map((r) => [r.id, r]))
    const storeMap = new Map((stores || []).map((s) => [s.id, s]))

    const employees = (rawProfiles || []).map((p) => {
      const access = (accessRows || []).find((a) => a.user_id === p.id)
      const assignedRoleId = p.custom_role_id || access?.role_id
      const roleObj = assignedRoleId ? roleMap.get(assignedRoleId) : null

      const userStoreIds = (storeLinks || []).filter((l) => l.user_id === p.id).map((l) => l.store_id)
      const userStores = userStoreIds.map((sid) => storeMap.get(sid)).filter(Boolean)

      return {
        id: p.id,
        fullName: p.full_name || p.email,
        email: p.email,
        phone: p.phone || '',
        identificationId: p.identification_id || '',
        employeeCode: p.employee_code || '',
        role: p.role || 'employee',
        roleId: assignedRoleId || null,
        roleName: roleObj ? roleObj.name : p.role === 'admin' ? 'Administrador' : p.role === 'manager' ? 'Gerente' : 'Empleado',
        isOwner: Boolean(access?.is_owner || p.role === 'admin'),
        active: Boolean(p.active && (access ? access.active : true)),
        stores: userStores,
        storeIds: userStoreIds,
        createdAt: p.created_at,
      }
    })

    return {
      success: true,
      employees,
      roles: roles || [],
      stores: stores || [],
      companyCode,
    }
  } catch (err: any) {
    console.error('Error cargando empleados:', err)
    return { success: false, error: err.message || 'Error cargando lista de empleados', employees: [] }
  }
}

/**
 * Da de alta un nuevo empleado generando credenciales de acceso (ID + Contraseña)
 */
export async function createEmployeeAction(input: CreateEmployeeInput) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user: caller },
    } = await userClient.auth.getUser()

    if (!caller) {
      return { success: false, error: 'No autorizado: Debes iniciar sesión como administrador' }
    }

    const admin = getAdminClient()

    // Verificar permisos del creador
    const { data: callerAccess } = await admin
      .from('user_company_access')
      .select('is_owner, role_id')
      .eq('user_id', caller.id)
      .eq('company_id', input.companyId)
      .maybeSingle()

    const { data: callerProf } = await admin
      .from('profiles')
      .select('role, is_super_admin')
      .eq('id', caller.id)
      .maybeSingle()

    const canManage =
      callerProf?.is_super_admin ||
      callerProf?.role === 'admin' ||
      callerAccess?.is_owner

    if (!canManage) {
      return { success: false, error: 'Acceso denegado: Solo administradores pueden crear empleados' }
    }

    const fullName = input.fullName.trim()
    const password = input.password
    const code = input.employeeCode.trim().toUpperCase()

    if (!fullName) return { success: false, error: 'El nombre completo es obligatorio' }
    if (!password || password.length < 6) {
      return { success: false, error: 'La contraseña debe tener al menos 6 caracteres' }
    }
    if (!code) return { success: false, error: 'El código único de empleado es obligatorio' }

    // 1. Validar que el código no exista en absolutamente ningún perfil
    const { data: codeCheck } = await admin.from('profiles').select('id').eq('employee_code', code).maybeSingle()
    if (codeCheck) {
      return { success: false, error: `El código \"${code}\" ya está asignado a otro usuario. Genera uno nuevo.` }
    }

    // 2. Resolver datos de la empresa para el slug
    const { data: company } = await admin
      .from('companies')
      .select('id, slug, name')
      .eq('id', input.companyId)
      .single()

    const compSlug = company?.slug || 'infinite'

    // 3. Email de autenticación (si el usuario ingresó email de contacto se usa, si no, se genera email institucional único con su código)
    let authEmail = (input.emailContact || '').trim().toLowerCase()
    if (!authEmail || !authEmail.includes('@')) {
      const cleanSub = code.toLowerCase().replace(/[^a-z0-9]/g, '')
      authEmail = `${cleanSub}@equipo.${compSlug}.com`
    }

    // 4. Crear usuario en Supabase Auth
    const { data: authData, error: authErr } = await admin.auth.admin.createUser({
      email: authEmail,
      password: password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName,
        phone: input.phone || null,
        employee_code: code,
        company_id: input.companyId,
      },
    })

    if (authErr) {
      return {
        success: false,
        error: authErr.message.includes('already')
          ? `Ya existe una cuenta con el correo ${authEmail}. Usa otro código o correo.`
          : authErr.message,
      }
    }

    const newUserId = authData.user.id

    // 5. Determinar rol del sistema base según el rol personalizado seleccionado
    let systemRole: 'employee' | 'manager' | 'admin' = 'employee'
    let roleDisplayName = 'Empleado'

    if (input.customRoleId) {
      const { data: customRole } = await admin.from('roles').select('name').eq('id', input.customRoleId).maybeSingle()
      if (customRole) {
        roleDisplayName = customRole.name
        const lower = customRole.name.toLowerCase()
        if (lower.includes('admin') || lower.includes('dueño') || lower.includes('propietario')) {
          systemRole = 'admin'
        } else if (lower.includes('gerente') || lower.includes('supervisor') || lower.includes('contador')) {
          systemRole = 'manager'
        }
      }
    }

    // 6. Asentar perfil en tabla profiles
    await admin.from('profiles').upsert({
      id: newUserId,
      email: authEmail,
      full_name: fullName,
      phone: input.phone?.trim() || null,
      identification_id: input.identificationId?.trim() || null,
      employee_code: code,
      role: systemRole,
      custom_role_id: input.customRoleId || null,
      default_company_id: input.companyId,
      active: true,
    })

    // 7. Asentar acceso en user_company_access
    await admin.from('user_company_access').upsert({
      user_id: newUserId,
      company_id: input.companyId,
      role_id: input.customRoleId || null,
      is_owner: false,
      is_super_admin: false,
      active: true,
    })

    // 8. Asignar sucursales en store_users
    if (input.storeIds && input.storeIds.length > 0) {
      const storeInserts = input.storeIds.map((sid) => ({
        store_id: sid,
        user_id: newUserId,
      }))
      await admin.from('store_users').insert(storeInserts)
    }

    // Obtener nombres de tiendas asignadas para la ficha
    const { data: assignedStores } = await admin
      .from('stores')
      .select('name')
      .in('id', input.storeIds || [])

    const storeNames = (assignedStores || []).map((s) => s.name).join(', ') || 'Todas las sucursales'

    return {
      success: true,
      employee: {
        id: newUserId,
        fullName,
        employeeCode: code,
        email: authEmail,
        password,
        phone: input.phone || '',
        roleName: roleDisplayName,
        storeNames,
        companyName: company?.name || 'Infinite Smells',
      },
      message: `¡Empleado \"${fullName}\" creado con éxito! Código: ${code}`,
    }
  } catch (err: any) {
    console.error('Error en createEmployeeAction:', err)
    return { success: false, error: err.message || 'Error al crear empleado' }
  }
}

/**
 * Actualiza los datos de un empleado, reasignación de rol, tiendas o contraseña
 */
export async function updateEmployeeAction(input: UpdateEmployeeInput) {
  try {
    const admin = getAdminClient()

    const updateProfile: any = {
      full_name: input.fullName.trim(),
      phone: input.phone?.trim() || null,
      identification_id: input.identificationId?.trim() || null,
      custom_role_id: input.customRoleId || null,
    }

    if (input.active !== undefined) {
      updateProfile.active = input.active
    }

    // Si cambió el rol personalizado, ajustar rol de sistema fallback
    if (input.customRoleId) {
      const { data: customRole } = await admin.from('roles').select('name').eq('id', input.customRoleId).maybeSingle()
      if (customRole) {
        const lower = customRole.name.toLowerCase()
        if (lower.includes('admin') || lower.includes('dueño')) updateProfile.role = 'admin'
        else if (lower.includes('gerente') || lower.includes('supervisor')) updateProfile.role = 'manager'
        else updateProfile.role = 'employee'
      }
    }

    // 1. Actualizar profiles
    const { error: profErr } = await admin.from('profiles').update(updateProfile).eq('id', input.userId)
    if (profErr) throw profErr

    // 2. Actualizar user_company_access
    await admin
      .from('user_company_access')
      .update({
        role_id: input.customRoleId || null,
        active: input.active !== undefined ? input.active : true,
      })
      .eq('user_id', input.userId)
      .eq('company_id', input.companyId)

    // 3. Reasignar sucursales
    await admin.from('store_users').delete().eq('user_id', input.userId)
    if (input.storeIds && input.storeIds.length > 0) {
      const storeInserts = input.storeIds.map((sid) => ({
        store_id: sid,
        user_id: input.userId,
      }))
      await admin.from('store_users').insert(storeInserts)
    }

    // 4. Cambiar contraseña si se especificó
    if (input.newPassword && input.newPassword.trim().length >= 6) {
      await admin.auth.admin.updateUserById(input.userId, {
        password: input.newPassword.trim(),
      })
    }

    return { success: true, message: 'Datos del empleado actualizados con éxito' }
  } catch (err: any) {
    console.error('Error en updateEmployeeAction:', err)
    return { success: false, error: err.message || 'Error al actualizar empleado' }
  }
}

/**
 * Alterna el estado activo/inactivo de un empleado (corte de acceso inmediato)
 */
export async function toggleEmployeeStatusAction(userId: string, companyId: string, active: boolean) {
  try {
    const admin = getAdminClient()

    await Promise.all([
      admin.from('profiles').update({ active }).eq('id', userId),
      admin.from('user_company_access').update({ active }).eq('user_id', userId).eq('company_id', companyId),
    ])

    return { success: true, active }
  } catch (err: any) {
    return { success: false, error: err.message }
  }
}

/**
 * Resuelve si el usuario ingresó un correo directo o un ID de empleado (ej: "IS-101")
 * Permite que los cajeros y empleados inicien sesión con su ID Único.
 */
export async function resolveLoginIdentifierAction(identifier: string) {
  try {
    const admin = getAdminClient()
    const clean = identifier.trim()

    // Si contiene '@', es un correo estándar
    if (clean.includes('@')) {
      return { success: true, isCode: false, email: clean.toLowerCase() }
    }

    // Si no contiene '@', buscar en profiles por employee_code
    const { data: profile, error } = await admin
      .from('profiles')
      .select('id, email, full_name, employee_code, active, default_company_id')
      .ilike('employee_code', clean)
      .maybeSingle()

    if (error || !profile) {
      return {
        success: false,
        error: `No existe ningún empleado registrado con el código \"${clean.toUpperCase()}\". Verifica tu ID.`,
      }
    }

    if (!profile.active) {
      return {
        success: false,
        error: `El usuario \"${profile.employee_code}\" está desactivado. Contacta al administrador de tu empresa.`,
      }
    }

    return {
      success: true,
      isCode: true,
      email: profile.email,
      employeeCode: profile.employee_code,
      fullName: profile.full_name,
    }
  } catch (err: any) {
    console.error('Error resolviendo identificador de login:', err)
    return { success: false, error: 'Error al verificar credenciales' }
  }
}

/**
 * Asegura que todas las empresas existentes en la base de datos tengan su código único asignado
 */
export async function initializeAllCompanyCodesAction() {
  try {
    const admin = getAdminClient()
    const { data: companies } = await admin.from('companies').select('id, name, slug, code')

    const assignedCodes: Record<string, string> = {}
    for (const c of companies || []) {
      const code = await ensureCompanyCode(c.id)
      assignedCodes[c.name] = code
    }

    return { success: true, assignedCodes }
  } catch (err: any) {
    return { success: false, error: err.message }
  }
}
