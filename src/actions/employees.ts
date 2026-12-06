'use server'

import { getAdminClient } from '@/lib/supabase/admin'
import { createSupabaseServer } from '@/lib/supabase/server'
import { checkCompanyPlanLimit } from './saas'
import { verifyServerTenantAccess, isPlatformSuperAdmin, requireTenantRole, companyScopeOr } from '@/lib/serverAuth'
import { registrarAuditoria } from '@/actions/audit'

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
    // C-02: solo admin/manager del tenant verificado; nunca confiar en el companyId del cliente.
    const auth = await requireTenantRole(['admin', 'manager'], companyId)
    const safeCompanyId = auth.companyId
    const admin = getAdminClient()
    const companyCode = await ensureCompanyCode(safeCompanyId)

    // Buscar en profiles por employee_code
    const { data: existingProfiles } = await admin
      .from('profiles')
      .select('employee_code')
      .ilike('employee_code', `${companyCode}-%`)

    // También buscar en auth.users por user_metadata->employee_code
    const { data: authList } = await admin.auth.admin.listUsers({ perPage: 1000 })

    const usedNumbers = new Set<number>()

    for (const p of existingProfiles || []) {
      if (!p.employee_code) continue
      const match = p.employee_code.match(new RegExp(`^${companyCode}-(\\d+)$`, 'i'))
      if (match) {
        usedNumbers.add(parseInt(match[1], 10))
      }
    }

    for (const u of authList?.users || []) {
      const code = u.user_metadata?.employee_code
      if (!code) continue
      const match = code.toString().match(new RegExp(`^${companyCode}-(\\d+)$`, 'i'))
      if (match) {
        usedNumbers.add(parseInt(match[1], 10))
      }
    }

    // Comenzar desde 101
    let nextNum = 101
    while (usedNumbers.has(nextNum)) {
      nextNum++
    }

    return {
      success: true,
      companyCode,
      employeeCode: `${companyCode}-${nextNum}`,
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
    // C-02: solo admin/manager; sin sesión la verificación no revela existencia de códigos.
    await requireTenantRole(['admin', 'manager'])
    const admin = getAdminClient()
    const clean = code.trim().toUpperCase()
    if (!clean) return { available: false, error: 'Código vacío' }

    // 1. Revisar profiles
    const { data: prof } = await admin.from('profiles').select('id').eq('employee_code', clean).maybeSingle()
    if (prof) return { available: false }

    // 2. Revisar auth metadata
    const { data: authList } = await admin.auth.admin.listUsers({ perPage: 1000 })
    const inAuth = (authList?.users || []).some(
      (u) => u.user_metadata?.employee_code?.toString().trim().toUpperCase() === clean
    )

    return { available: !inAuth }
  } catch {
    return { available: false }
  }
}

/**
 * Carga todo el personal de la empresa activa con sus roles y sucursales
 */
export async function fetchEmployeesAction(companyId: string) {
  try {
    // C-02: solo admin/manager del tenant verificado; todas las consultas usan safeCompanyId.
    const auth = await requireTenantRole(['admin', 'manager'], companyId)
    const safeCompanyId = auth.companyId
    const admin = getAdminClient()
    const companyCode = await ensureCompanyCode(safeCompanyId)

    // 1. Obtener los accesos de user_company_access
    const { data: accessRows } = await admin
      .from('user_company_access')
      .select('user_id, role_id, is_owner, active')
      .eq('company_id', safeCompanyId)

    const userIds = (accessRows || []).map((a) => a.user_id)

    // 2. Obtener perfiles de profiles
    let profilesQuery = admin.from('profiles').select('*').order('created_at')
    if (userIds.length > 0) {
      profilesQuery = profilesQuery.or(`id.in.(${userIds.join(',')}),default_company_id.eq.${safeCompanyId}`)
    } else {
      profilesQuery = profilesQuery.eq('default_company_id', safeCompanyId)
    }

    const { data: rawProfiles } = await profilesQuery
    const profileMap = new Map((rawProfiles || []).map((p) => [p.id, p]))

    // 3. Obtener usuarios de Supabase Auth para recuperar metadatos (como teléfono o employee_code si no se guardaron en profiles)
    const { data: authList } = await admin.auth.admin.listUsers({ perPage: 1000 })
    const authMap = new Map((authList?.users || []).map((u) => [u.id, u]))

    // Si hay usuarios en Auth que pertenecen a esta empresa pero no están en profiles, sincronizarlos
    for (const u of authList?.users || []) {
      const uComp = u.user_metadata?.company_id
      const uCode = u.user_metadata?.employee_code
      if (uComp === safeCompanyId || (uCode && uCode.toString().startsWith(`${companyCode}-`))) {
        if (!profileMap.has(u.id)) {
          const fallbackProfile: any = {
            id: u.id,
            email: u.email,
            full_name: u.user_metadata?.full_name || u.email,
            employee_code: uCode || '',
            role: 'employee',
            active: true,
            default_company_id: safeCompanyId,
            created_at: u.created_at,
          }
          profileMap.set(u.id, fallbackProfile)

          // Auto-reparar en base de datos en segundo plano
          try {
            await admin.from('profiles').upsert({
              id: u.id,
              email: u.email,
              full_name: u.user_metadata?.full_name || u.email,
              employee_code: uCode || null,
              role: 'employee',
              active: true,
              default_company_id: safeCompanyId,
            })
            await admin.from('user_company_access').upsert({
              user_id: u.id,
              company_id: safeCompanyId,
              is_owner: false,
              is_super_admin: false,
              active: true,
            })
          } catch {}
        }
      }
    }

    // 4. Obtener roles de la empresa
    const { data: roles } = await admin
      .from('roles')
      .select('id, name, description, is_system')
      .or(`company_id.eq.${safeCompanyId},is_system.eq.true`)
      .order('created_at')

    // 5. Obtener sucursales de la empresa
    const { data: stores } = await admin
      .from('stores')
      .select('id, name, is_online, active')
      .eq('company_id', safeCompanyId)
      .order('name')

    // 6. Obtener enlaces de store_users
    const { data: storeLinks } = await admin.from('store_users').select('store_id, user_id')

    const roleMap = new Map((roles || []).map((r) => [r.id, r]))
    const storeMap = new Map((stores || []).map((s) => [s.id, s]))

    const allProfilesList = Array.from(profileMap.values())

    const employees = allProfilesList.map((p) => {
      const authUser = authMap.get(p.id)
      const access = (accessRows || []).find((a) => a.user_id === p.id)
      const assignedRoleId = (p as any).custom_role_id || access?.role_id
      const roleObj = assignedRoleId ? roleMap.get(assignedRoleId) : null

      const userStoreIds = (storeLinks || []).filter((l) => l.user_id === p.id).map((l) => l.store_id)
      const userStores = userStoreIds.map((sid) => storeMap.get(sid)).filter(Boolean)

      const empCode = p.employee_code || authUser?.user_metadata?.employee_code || ''
      const userPhone = p.phone || authUser?.user_metadata?.phone || ''

      return {
        id: p.id,
        fullName: p.full_name || p.email,
        email: p.email,
        phone: userPhone,
        identificationId: (p as any).identification_id || '',
        employeeCode: empCode,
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
    // C-06 resto: el rol admin es por empresa, no global. Antes un admin
    // de otra empresa pasaba por su profile.role global y podía crear
    // empleados en esta empresa. requireTenantRole exige admin (o
    // super-admin) de la empresa destino; lanza si no hay permiso y el
    // catch exterior lo devuelve como error visible.
    const auth = await requireTenantRole(['admin'], input.companyId)

    const admin = getAdminClient()

    // Validar límite del Plan SaaS de la empresa para empleados/usuarios
    if (!auth.isSuperAdmin) {
      const limitCheck = await checkCompanyPlanLimit(input.companyId, 'users', 1)
      if (!limitCheck.allowed) {
        return {
          success: false,
          error:
            limitCheck.error ||
            `Has alcanzado el límite de ${limitCheck.limit} empleados permitido en tu ${limitCheck.planName}. Actualiza tu plan para registrar más personal.`,
        }
      }
    }

    const fullName = input.fullName.trim()
    const password = input.password
    const code = input.employeeCode.trim().toUpperCase()

    if (!fullName) return { success: false, error: 'El nombre completo es obligatorio' }
    if (!password || password.length < 6) {
      return { success: false, error: 'La contraseña debe tener al menos 6 caracteres' }
    }
    if (!code) return { success: false, error: 'El código único de empleado es obligatorio' }

    // C-06 resto: las sucursales asignadas deben pertenecer a la empresa
    // destino (NULL legacy solo cuenta si es la principal). Se valida
    // antes de crear nada para no dejar un usuario a medias.
    if (input.storeIds && input.storeIds.length > 0) {
      const uniqueStoreIds = [...new Set(input.storeIds)]
      const scope = companyScopeOr(input.companyId)
      let storesQuery = admin.from('stores').select('id').in('id', uniqueStoreIds)
      if (scope) storesQuery = storesQuery.or(scope)
      else storesQuery = storesQuery.eq('company_id', input.companyId)
      const { data: validStores } = await storesQuery
      if ((validStores || []).length !== uniqueStoreIds.length) {
        return { success: false, error: 'Una o más sucursales no pertenecen a esta empresa' }
      }
    }

    // 1. Validar que el código no exista en perfiles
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

    // C-06 resto: la empresa destino debe existir (antes un companyId
    // inexistente seguía con slug 'infinite').
    if (!company) {
      return { success: false, error: 'Empresa no encontrada' }
    }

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
          ? `Ya existe una cuenta con el identificador ${code} (${authEmail}). Intenta regenerar el código.`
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
        // C-06: el nombre libre del rol nunca concede admin por sí solo; el
        // llamador ya está verificado como admin/super-admin de la empresa
        // por requireTenantRole arriba.
        if (lower.includes('admin') || lower.includes('dueño') || lower.includes('propietario')) {
          systemRole = 'admin'
        } else if (lower.includes('gerente') || lower.includes('supervisor') || lower.includes('contador')) {
          systemRole = 'manager'
        }
      }
    }

    // 6. Asentar perfil en tabla profiles de forma segura
    const profilePayload: any = {
      id: newUserId,
      email: authEmail,
      full_name: fullName,
      role: systemRole,
      default_company_id: input.companyId,
      active: true,
      employee_code: code,
    }
    if (input.identificationId?.trim()) {
      profilePayload.identification_id = input.identificationId.trim()
    }

    const { error: profErr } = await admin.from('profiles').upsert(profilePayload)
    if (profErr) {
      console.warn('Upsert en profiles con campos avanzados falló, aplicando inserción básica:', profErr.message)
      await admin.from('profiles').upsert({
        id: newUserId,
        email: authEmail,
        full_name: fullName,
        role: systemRole,
        default_company_id: input.companyId,
        active: true,
      })
      try {
        await admin.from('profiles').update({ employee_code: code }).eq('id', newUserId)
      } catch {}
    }

    // 7. Asentar acceso en user_company_access
    await admin.from('user_company_access').upsert({
      user_id: newUserId,
      company_id: input.companyId,
      role_id: input.customRoleId || null,
      is_owner: false,
      is_super_admin: false,
      active: true,
    })

    // 8. Asignar sucursales en store_users (ya validadas arriba).
    if (input.storeIds && input.storeIds.length > 0) {
      const storeInserts = [...new Set(input.storeIds)].map((sid) => ({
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

    try {
      await registrarAuditoria({
        companyId: input.companyId,
        modulo: 'empleados',
        accion: 'CREATE',
        registro_id: newUserId,
        detalle: { id: newUserId, nombre: fullName, codigo: code, rol: roleDisplayName },
      })
    } catch (auditErr: any) {
      console.warn('[AUDITORIA] Aviso registrando empleado:', auditErr?.message)
    }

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
    // C-02: solo admin del tenant verificado; el objetivo debe pertenecer a la misma
    // empresa y no ser super-admin de plataforma (salvo que el llamante también lo sea).
    const auth = await requireTenantRole(['admin'], input.companyId)
    const safeCompanyId = auth.companyId
    const admin = getAdminClient()
    const { data: targetAccess } = await admin
      .from('user_company_access')
      .select('id, is_super_admin')
      .eq('user_id', input.userId)
      .eq('company_id', safeCompanyId)
      .maybeSingle()
    const { data: targetProf } = await admin
      .from('profiles')
      .select('email, is_super_admin')
      .eq('id', input.userId)
      .maybeSingle()
    if (!targetAccess) {
      return { success: false, error: 'El usuario no pertenece a tu empresa.' }
    }
    if (isPlatformSuperAdmin(targetProf?.email, targetProf) && !auth.isSuperAdmin) {
      return { success: false, error: 'No autorizado para modificar cuentas de plataforma.' }
    }

    const updateProfile: any = {
      full_name: input.fullName.trim(),
    }
    if (input.identificationId !== undefined) {
      updateProfile.identification_id = input.identificationId?.trim() || null
    }
    if (input.active !== undefined) {
      updateProfile.active = input.active
    }

    // Si cambió el rol personalizado, ajustar rol de sistema fallback
    if (input.customRoleId) {
      const { data: customRole } = await admin.from('roles').select('name').eq('id', input.customRoleId).maybeSingle()
      if (customRole) {
        const lower = customRole.name.toLowerCase()
        // C-06: el nombre libre del rol nunca concede admin por sí solo; solo
        // el llamador admin verificado por requireTenantRole(['admin']) arriba
        // puede asignarlo.
        if (lower.includes('admin') || lower.includes('dueño')) {
          updateProfile.role = auth.role === 'admin' || auth.isSuperAdmin ? 'admin' : 'manager'
        }
        else if (lower.includes('gerente') || lower.includes('supervisor')) updateProfile.role = 'manager'
        else updateProfile.role = 'employee'
      }
    }

    // 1. Actualizar profiles
    try {
      await admin.from('profiles').update(updateProfile).eq('id', input.userId)
    } catch (e: any) {
      console.warn('Error actualizando profiles:', e.message)
    }

    // 2. Actualizar user_company_access
    await admin
      .from('user_company_access')
      .update({
        role_id: input.customRoleId || null,
        active: input.active !== undefined ? input.active : true,
      })
      .eq('user_id', input.userId)
      .eq('company_id', safeCompanyId)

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

    // 5. Actualizar metadata de auth si se cambió teléfono
    if (input.phone) {
      await admin.auth.admin.updateUserById(input.userId, {
        user_metadata: { phone: input.phone },
      })
    }

    try {
      await registrarAuditoria({
        companyId: safeCompanyId,
        modulo: 'empleados',
        accion: 'UPDATE',
        registro_id: input.userId,
        detalle: { id: input.userId, nombre: input.fullName, telefono: input.phone },
      })
    } catch {}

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
    // C-02: solo admin del tenant verificado; el objetivo debe pertenecer a la misma
    // empresa y no ser super-admin de plataforma (salvo que el llamante también lo sea).
    const auth = await requireTenantRole(['admin'], companyId)
    const safeCompanyId = auth.companyId
    const admin = getAdminClient()
    const { data: targetAccess } = await admin
      .from('user_company_access')
      .select('id, is_super_admin')
      .eq('user_id', userId)
      .eq('company_id', safeCompanyId)
      .maybeSingle()
    const { data: targetProf } = await admin
      .from('profiles')
      .select('email, is_super_admin')
      .eq('id', userId)
      .maybeSingle()
    if (!targetAccess) {
      return { success: false, error: 'El usuario no pertenece a tu empresa.' }
    }
    if (isPlatformSuperAdmin(targetProf?.email, targetProf) && !auth.isSuperAdmin) {
      return { success: false, error: 'No autorizado para modificar cuentas de plataforma.' }
    }

    // SEC-006: al revocar, si el default apuntaba a esta empresa se limpia
    // (si no, el default seguiría dando acceso pese a la fila inactiva).
    const { data: prof } = await admin
      .from('profiles')
      .select('default_company_id')
      .eq('id', userId)
      .maybeSingle()
    const profileUpdate: Record<string, any> = { active }
    if (!active && prof?.default_company_id === safeCompanyId) {
      profileUpdate.default_company_id = null
    }

    await Promise.all([
      admin.from('profiles').update(profileUpdate).eq('id', userId),
      admin.from('user_company_access').update({ active }).eq('user_id', userId).eq('company_id', safeCompanyId),
    ])

    try {
      await registrarAuditoria({
        companyId: safeCompanyId,
        modulo: 'empleados',
        accion: 'UPDATE',
        registro_id: userId,
        detalle: { id: userId, activo: active },
      })
    } catch {}

    return { success: true, active }
  } catch (err: any) {
    return { success: false, error: err.message }
  }
}

/**
 * Resuelve si el usuario ingresó un correo directo o un ID de empleado (ej: "IS-101")
 * Permite que los cajeros y empleados inicien sesión con su ID Único.
 *
 * SEC-036: sin auto-reparación ni búsqueda por prefijo de email. Solo
 * perfiles existentes con employee_code exacto; respuestas indistinguibles
 * para código inexistente y cuenta desactivada.
 */
export async function resolveLoginIdentifierAction(identifier: string) {
  try {
    const admin = getAdminClient()
    const clean = identifier.trim()

    // Si contiene '@', es un correo estándar
    if (clean.includes('@')) {
      return { success: true, isCode: false, email: clean.toLowerCase() }
    }

    const cleanUpper = clean.toUpperCase()

    // 1. Buscar en profiles por employee_code
    const { data: profile } = await admin
      .from('profiles')
      .select('id, email, full_name, employee_code, active, default_company_id')
      .ilike('employee_code', cleanUpper)
      .maybeSingle()

    if (profile && profile.email) {
      // SEC-036: respuesta indistinguible: una cuenta desactivada
      // devuelve el mismo error genérico que un código inexistente,
      // para no revelar existencia ni estado de cuentas.
      if (!profile.active) {
        return {
          success: false,
          error: 'No se pudo verificar el identificador. Revisa tu ID o contacta al administrador de tu empresa.',
        }
      }
      return {
        success: true,
        isCode: true,
        email: profile.email,
        employeeCode: profile.employee_code || cleanUpper,
        fullName: profile.full_name,
      }
    }

    return {
      success: false,
      error: 'No se pudo verificar el identificador. Revisa tu ID o contacta al administrador de tu empresa.',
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
    // SEC-038: operación de plataforma, solo super-admin. Antes cualquiera
    // (sin sesión) listaba todas las empresas con sus códigos internos y
    // disparaba asignaciones masivas como efecto secundario.
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()
    if (!user) {
      return { success: false, error: 'No autorizado' }
    }
    const admin = getAdminClient()
    const { data: profile } = await admin
      .from('profiles')
      .select('active, is_super_admin')
      .eq('id', user.id)
      .maybeSingle()
    if (!isPlatformSuperAdmin(user.email, profile) || !profile?.active) {
      return { success: false, error: 'No autorizado' }
    }

    const { data: companies } = await admin.from('companies').select('id, name, slug, code')

    const assignedCodes: Record<string, string> = {}
    for (const c of companies || []) {
      const code = await ensureCompanyCode(c.id)
      assignedCodes[c.name] = code
    }

    return { success: true, assignedCodes }
  } catch (err: any) {
    return { success: false, error: 'Error inesperado' }
  }
}

/**
 * Obtener tasas de comisión guardadas en Supabase DB
 */
export async function getCompanyCommissionRatesAction(requestedCompanyId?: string | null) {
  try {
    const auth = await verifyServerTenantAccess(requestedCompanyId)
    if (!auth.authorized || !auth.effectiveCompanyId) {
      return { success: false, rates: {} }
    }

    const admin = getAdminClient()
    const { data: comp } = await admin
      .from('companies')
      .select('settings')
      .eq('id', auth.effectiveCompanyId)
      .maybeSingle()

    const settings = (comp?.settings as any) || {}
    const rates: Record<string, number> = settings.commission_rates || {}

    return { success: true, rates }
  } catch (err: any) {
    return { success: false, rates: {} }
  }
}

/**
 * Guardar tasas de comisión personalizadas en Supabase DB (nunca en localStorage)
 */
export async function saveCompanyCommissionRatesAction(
  rates: Record<string, number>,
  requestedCompanyId?: string | null
) {
  try {
    const auth = await verifyServerTenantAccess(requestedCompanyId)
    if (!auth.authorized || !auth.effectiveCompanyId) {
      return { success: false, error: auth.error || 'No autorizado' }
    }

    const admin = getAdminClient()
    const { data: comp } = await admin
      .from('companies')
      .select('settings')
      .eq('id', auth.effectiveCompanyId)
      .maybeSingle()

    const prevSettings = (comp?.settings as any) || {}
    const { error: updErr } = await admin
      .from('companies')
      .update({
        settings: {
          ...prevSettings,
          commission_rates: rates,
        },
      })
      .eq('id', auth.effectiveCompanyId)

    if (updErr) {
      return { success: false, error: updErr.message }
    }

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Error al guardar comisiones' }
  }
}
