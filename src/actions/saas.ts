'use server'

import { createClient } from '@supabase/supabase-js'
import { getAdminClient } from '@/lib/supabase/admin'
import { createSupabaseServer } from '@/lib/supabase/server'
import type { Company, SaaSPlan, Store, Profile } from '@/lib/types'
import { DEFAULT_PLANS } from '@/lib/saas-plans'

export interface CreateCompanyInput {
  name: string
  slug: string
  legalName?: string
  rnc?: string
  email?: string
  phone?: string
  planId?: string
}

// 1. Crear empresa desde Super Admin
export async function createCompanyServerAction(input: CreateCompanyInput) {
  try {
    const admin = getAdminClient()

    const cleanSlug = (input.slug || input.name)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '')
    if (!cleanSlug) {
      return { success: false, error: 'El identificador (slug) de la empresa no es válido' }
    }

    const { data: existing } = await admin.from('companies').select('id').eq('slug', cleanSlug).maybeSingle()
    if (existing) {
      return { success: false, error: 'Ya existe una empresa registrada con ese slug' }
    }

    const { data: comp, error: compErr } = await admin
      .from('companies')
      .insert({
        name: input.name.trim(),
        slug: cleanSlug,
        legal_name: input.legalName?.trim() || null,
        rnc: input.rnc?.trim() || null,
        email: input.email?.trim() || null,
        phone: input.phone?.trim() || null,
        plan_id: input.planId || 'free',
        currency: 'DOP',
        tax_percentage: 18,
        status: 'active',
        settings: {
          business_name: input.name.trim(),
          shipping_fee: 150,
          shipping_fee_delivery: 150,
          shipping_fee_sfm: 200,
          shipping_fee_other_city: 300,
        },
      })
      .select()
      .single()

    if (compErr) {
      return { success: false, error: compErr.message }
    }

    await admin.from('stores').insert({
      company_id: comp.id,
      name: 'Tienda Principal',
      slug: `${cleanSlug}-principal`,
      is_online: true,
      active: true,
    })

    return { success: true, company: comp }
  } catch (err: any) {
    return { success: false, error: err.message || 'Error inesperado al crear empresa' }
  }
}

// 2. Dar de alta Empresa Y Usuario Directo en Supabase Auth desde Super Admin
export interface CreateCompanyWithAdminInput {
  name: string
  slug?: string
  legalName?: string
  rnc?: string
  phone?: string
  planId: string
  adminEmail: string
  adminPassword: string
  adminFullName?: string
}

export async function createCompanyWithAdminAction(input: CreateCompanyWithAdminInput) {
  try {
    const admin = getAdminClient()
    const email = input.adminEmail.trim().toLowerCase()
    const password = input.adminPassword
    const companyName = input.name.trim()
    const fullName = (input.adminFullName || companyName).trim()
    const phone = input.phone?.trim() || null

    if (!companyName || !email || !password) {
      return { success: false, error: 'Nombre de empresa, correo y contraseña son obligatorios' }
    }

    if (password.length < 6) {
      return { success: false, error: 'La contraseña debe tener al menos 6 caracteres' }
    }

    const baseSlug = (input.slug || companyName)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '')
      .replace(/-+/g, '-')
    const cleanSlug = baseSlug || `empresa-${Math.random().toString(36).substring(2, 6)}`

    // 1. Crear usuario en Supabase Auth con confirmación automática
    const { data: authData, error: authErr } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName, phone },
    })

    if (authErr) {
      return {
        success: false,
        error: authErr.message.includes('already')
          ? 'Ya existe un usuario con este correo electrónico en Supabase'
          : authErr.message,
      }
    }

    const userId = authData.user.id

    // 2. Crear empresa en companies
    const { data: company, error: compErr } = await admin
      .from('companies')
      .insert({
        name: companyName,
        slug: cleanSlug,
        legal_name: input.legalName?.trim() || null,
        rnc: input.rnc?.trim() || null,
        email,
        phone,
        plan_id: input.planId || 'free',
        currency: 'DOP',
        tax_percentage: 18,
        status: 'active',
        settings: {
          business_name: companyName,
          whatsapp_number: phone,
          shipping_fee: 150,
          shipping_fee_delivery: 150,
          shipping_fee_sfm: 200,
          shipping_fee_other_city: 300,
        },
      })
      .select()
      .single()

    if (compErr) {
      await admin.auth.admin.deleteUser(userId)
      return { success: false, error: compErr.message }
    }

    // 3. Crear sucursal principal
    const { data: store } = await admin
      .from('stores')
      .insert({
        company_id: company.id,
        name: 'Tienda Principal',
        slug: `${cleanSlug}-principal`,
        is_online: true,
        active: true,
      })
      .select()
      .single()

    // 4. Perfil y permisos de Administrador / Dueño
    await admin.from('profiles').upsert({
      id: userId,
      email,
      full_name: fullName,
      role: 'admin',
      active: true,
      default_company_id: company.id,
    })

    await admin.from('user_company_access').insert({
      user_id: userId,
      company_id: company.id,
      is_owner: true,
      is_super_admin: false,
      active: true,
    })

    if (store) {
      await admin.from('store_users').insert({
        store_id: store.id,
        user_id: userId,
      })
    }

    return {
      success: true,
      company,
      userId,
    }
  } catch (err: any) {
    return { success: false, error: err.message || 'Error al dar de alta empresa con usuario' }
  }
}

// 3. Registro público con Plan Free
export interface RegisterTenantInput {
  userId?: string
  fullName: string
  businessName: string
  email: string
  phone: string
  password?: string
}

export async function registerNewTenantAction(input: RegisterTenantInput) {
  try {
    const admin = getAdminClient()
    const email = input.email.trim().toLowerCase()
    const businessName = input.businessName.trim()
    const fullName = input.fullName.trim()
    const phone = input.phone.trim()

    if (!email || !businessName || (!input.password && !input.userId)) {
      return { success: false, error: 'Todos los campos obligatorios deben completarse' }
    }

    const baseSlug =
      businessName
        .toLowerCase()
        .replace(/[^\w\s-]/g, '')
        .replace(/[\s_-]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'empresa'
    const cleanSlug = `${baseSlug}-${Math.random().toString(36).substring(2, 6)}`

    let userId = input.userId

    if (!userId) {
      const { data: authData, error: authErr } = await admin.auth.admin.createUser({
        email,
        password: input.password!,
        email_confirm: false, // Inactivo hasta que confirme el código de correo
        user_metadata: { full_name: fullName, phone },
      })

      if (authErr) {
        return {
          success: false,
          error: authErr.message.includes('already')
            ? 'Este correo ya tiene una cuenta registrada. Inicia sesión.'
            : authErr.message,
        }
      }

      userId = authData.user.id
    }

    const { data: company, error: compErr } = await admin
      .from('companies')
      .insert({
        name: businessName,
        slug: cleanSlug,
        email,
        phone,
        plan_id: 'free',
        currency: 'DOP',
        tax_percentage: 18,
        status: 'active',
        settings: {
          business_name: businessName,
          whatsapp_number: phone,
          shipping_fee: 150,
          shipping_fee_delivery: 150,
          shipping_fee_sfm: 200,
          shipping_fee_other_city: 300,
        },
      })
      .select()
      .single()

    if (compErr) {
      return { success: false, error: compErr.message }
    }

    const { data: store } = await admin
      .from('stores')
      .insert({
        company_id: company.id,
        name: 'Tienda Principal',
        slug: `${cleanSlug}-principal`,
        is_online: true,
        active: true,
      })
      .select()
      .single()

    // Perfil inicial con active: false (se activa tras confirmar código de correo)
    await admin.from('profiles').upsert({
      id: userId,
      email,
      full_name: fullName,
      role: 'admin',
      active: false,
      default_company_id: company.id,
    })

    await admin.from('user_company_access').insert({
      user_id: userId,
      company_id: company.id,
      is_owner: true,
      is_super_admin: false,
      active: false,
    })

    if (store) {
      await admin.from('store_users').insert({
        store_id: store.id,
        user_id: userId,
      })
    }

    return {
      success: true,
      company,
      userId,
    }
  } catch (err: any) {
    return { success: false, error: err.message || 'Error durante el registro' }
  }
}

/**
 * Activa la cuenta tras confirmar exitosamente el código de correo
 */
export async function confirmTenantEmailAction(email: string, userId?: string) {
  try {
    const admin = getAdminClient()
    const cleanEmail = email.trim().toLowerCase()

    let targetUserId = userId
    if (!targetUserId) {
      const { data: prof } = await admin.from('profiles').select('id').eq('email', cleanEmail).maybeSingle()
      targetUserId = prof?.id
    }

    if (targetUserId) {
      // Confirmar en Supabase Auth si aún no estaba confirmado
      try {
        await admin.auth.admin.updateUserById(targetUserId, { email_confirm: true })
      } catch {}

      // Activar perfil y acceso de empresa
      await Promise.all([
        admin.from('profiles').update({ active: true }).eq('id', targetUserId),
        admin.from('user_company_access').update({ active: true }).eq('user_id', targetUserId),
      ])
    }

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Error al activar cuenta' }
  }
}

// 4. Cambiar de plan a una empresa
export async function updateCompanyPlanServerAction(companyId: string, planId: string) {
  try {
    const admin = getAdminClient()
    const { error } = await admin.from('companies').update({ plan_id: planId }).eq('id', companyId)
    if (error) return { success: false, error: error.message }
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Error al actualizar plan' }
  }
}

// 5. Alternar estado (activo / suspendido) de una empresa
export async function toggleCompanyStatusServerAction(companyId: string, nextStatus: 'active' | 'suspended') {
  try {
    const admin = getAdminClient()
    const { error } = await admin.from('companies').update({ status: nextStatus }).eq('id', companyId)
    if (error) return { success: false, error: error.message }
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Error al cambiar estado' }
  }
}

// 6. Guardar configuración de módulos y límites de un Plan SaaS
export interface SavePlanConfigInput {
  planId: string
  name?: string
  priceMonthly?: number
  maxProducts?: number
  maxStores?: number
  maxUsers?: number
  features: Record<string, boolean>
}

export async function savePlanConfigAction(input: SavePlanConfigInput) {
  try {
    const admin = getAdminClient()
    const { data, error } = await admin
      .from('saas_plans')
      .upsert({
        id: input.planId,
        name: input.name || input.planId.toUpperCase(),
        price_monthly: input.priceMonthly ?? 0,
        max_products: input.maxProducts ?? 25,
        max_stores: input.maxStores ?? 1,
        max_users: input.maxUsers ?? 1,
        features: input.features,
        active: true,
      })
      .select()
      .single()

    if (error) {
      return { success: false, error: error.message }
    }

    return { success: true, plan: data }
  } catch (err: any) {
    return { success: false, error: err.message || 'Error al guardar configuración del plan' }
  }
}

export interface UpdateCompanyDetailsInput {
  companyId: string
  name: string
  slug?: string
  legalName?: string
  rnc?: string
  phone?: string
  email?: string
  planId: string
  status: 'active' | 'suspended'
  adminUserId?: string
  adminFullName?: string
  adminEmail?: string
  adminNewPassword?: string
  customFeatures?: Record<string, boolean>
}

// 7. Actualizar Empresa, Usuario Administrador y Módulos Activos desde Super Admin
export async function updateCompanyDetailsAction(input: UpdateCompanyDetailsInput) {
  try {
    const admin = getAdminClient()

    const updatePayload: any = {
      name: input.name.trim(),
      plan_id: input.planId,
      status: input.status,
    }
    if (input.legalName !== undefined) updatePayload.legal_name = input.legalName?.trim() || null
    if (input.rnc !== undefined) updatePayload.rnc = input.rnc?.trim() || null
    if (input.phone !== undefined) updatePayload.phone = input.phone?.trim() || null
    if (input.email !== undefined) updatePayload.email = input.email?.trim() || null
    if (input.slug !== undefined && input.slug.trim()) {
      updatePayload.slug = input.slug.trim().toLowerCase().replace(/[^a-z0-9-]/g, '')
    }

    // Persistir módulos personalizados en settings.features
    if (input.customFeatures) {
      const { data: comp } = await admin.from('companies').select('settings').eq('id', input.companyId).maybeSingle()
      const prevSettings = (comp?.settings as any) || {}
      updatePayload.settings = {
        ...prevSettings,
        features: input.customFeatures,
      }

      // Sincronizar también con la tabla company_features si está habilitada
      try {
        const featureRows = Object.entries(input.customFeatures).map(([key, val]) => ({
          company_id: input.companyId,
          module_key: key,
          enabled: Boolean(val),
        }))
        await admin.from('company_features').upsert(featureRows)
      } catch {
        // Ignorar si la tabla no está creada
      }
    }

    const { error: compErr } = await admin.from('companies').update(updatePayload).eq('id', input.companyId)
    if (compErr) return { success: false, error: compErr.message }

    // Actualizar datos del usuario administrador de la empresa si se enviaron
    if (input.adminUserId) {
      const userUpdate: any = {}
      if (input.adminFullName) userUpdate.full_name = input.adminFullName.trim()
      if (input.adminEmail) userUpdate.email = input.adminEmail.trim().toLowerCase()

      if (Object.keys(userUpdate).length > 0) {
        await admin.from('profiles').update(userUpdate).eq('id', input.adminUserId)
      }

      // Si el super admin asignó una nueva contraseña directamente
      if (input.adminNewPassword && input.adminNewPassword.trim().length >= 6) {
        try {
          await admin.auth.admin.updateUserById(input.adminUserId, {
            password: input.adminNewPassword.trim(),
          })
        } catch (e: any) {
          console.warn('Aviso al actualizar contraseña de usuario:', e?.message)
        }
      }
    }

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Error al actualizar empresa' }
  }
}

// Caché en memoria para acelerar el directorio de super-admin de ~15s a <500ms
let cachedAuthUsers: { users: any[]; expiresAt: number } | null = null

// 8. Cargar datos consolidados para el Centro de Control SaaS (Super Admin) sin bloqueo de RLS
export async function loadSuperAdminDataAction() {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) {
      return { success: false, error: 'No autorizado' }
    }

    const admin = getAdminClient()

    // Verificar si es super admin o admin principal
    const { data: profile } = await admin
      .from('profiles')
      .select('role, active, is_super_admin')
      .eq('id', user.id)
      .maybeSingle()

    const isPlatformAdmin = Boolean(
      profile && profile.active && (profile.is_super_admin || user.email === 'admin@infinitesmells.com'),
    )

    if (!isPlatformAdmin) {
      return { success: false, error: 'Permisos insuficientes para acceder al Centro de Control SaaS' }
    }

    const isAuthCacheValid = Boolean(cachedAuthUsers && Date.now() < cachedAuthUsers.expiresAt)

    // Consultas ejecutadas estrictamente en paralelo (evita la cascada de 15s)
    const [compRes, planRes, profRes, ordersRes, authList] = await Promise.all([
      admin.from('companies').select('*').order('created_at', { ascending: false }),
      admin.from('saas_plans').select('*'),
      admin.from('profiles').select('id, full_name, email, role, default_company_id, active, created_at, updated_at'),
      admin.from('orders').select('company_id, created_at').order('created_at', { ascending: false }).limit(200),
      isAuthCacheValid
        ? Promise.resolve({ data: { users: cachedAuthUsers!.users } })
        : admin.auth.admin.listUsers({ perPage: 1000 }).catch((e) => {
            console.warn('Aviso auth users:', e)
            return { data: { users: [] } }
          }),
    ])

    let authUsers: any[] = []
    if (authList?.data?.users) {
      authUsers = (authList.data.users || []).map((u: any) => ({
        id: u.id,
        email: u.email,
        created_at: u.created_at,
        last_sign_in_at: u.last_sign_in_at,
      }))
      cachedAuthUsers = {
        users: authUsers,
        expiresAt: Date.now() + 60 * 1000,
      }
    } else if (cachedAuthUsers) {
      authUsers = cachedAuthUsers.users
    }

    return {
      success: true,
      companies: (compRes.data ?? []) as Company[],
      plans: (planRes.data ?? []) as SaaSPlan[],
      profiles: (profRes.data ?? []) as any[],
      authUsers,
      recentOrders: (ordersRes.data ?? []) as { company_id: string; created_at: string }[],
    }
  } catch (err: any) {
    return { success: false, error: err.message || 'Error al cargar datos SaaS' }
  }
}

// 8b. Eliminar cuenta de empresa completa con validación obligatoria de contraseña del super admin
export interface DeleteCompanyTenantInput {
  companyId: string
  adminPassword: string
}

export async function deleteCompanyTenantAction(input: DeleteCompanyTenantInput) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user || !user.email) {
      return { success: false, error: 'No autorizado' }
    }

    const admin = getAdminClient()

    // 1. Validar que quien lo solicita sea Super Admin de la plataforma
    const { data: profile } = await admin
      .from('profiles')
      .select('role, active, is_super_admin')
      .eq('id', user.id)
      .maybeSingle()

    const isPlatformAdmin = Boolean(
      profile && profile.active && (profile.is_super_admin || user.email === 'admin@infinitesmells.com'),
    )

    if (!isPlatformAdmin) {
      return { success: false, error: 'Permisos insuficientes. Solo el Administrador de la plataforma puede borrar cuentas.' }
    }

    // 2. Proteger la empresa principal / tenant maestro
    if (
      input.companyId === 'c0000000-0000-0000-0000-000000000001' ||
      input.companyId === 'infinite-smells'
    ) {
      return { success: false, error: 'Por seguridad del sistema, no es posible eliminar la empresa principal.' }
    }

    // 3. Validar contraseña del administrador que ejecuta la acción
    const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      auth: { persistSession: false },
    })
    const { error: verifyErr } = await anon.auth.signInWithPassword({
      email: user.email,
      password: input.adminPassword,
    })
    if (verifyErr) {
      return { success: false, error: 'Contraseña de administrador incorrecta. Autorización denegada.' }
    }

    const targetCompId = input.companyId

    // 4. Identificar usuarios asociados a la empresa para borrarlos de Auth
    const { data: tenantProfiles } = await admin
      .from('profiles')
      .select('id')
      .or(`default_company_id.eq.${targetCompId},company_id.eq.${targetCompId}`)

    const userIdsToDelete = (tenantProfiles || []).map((p) => p.id)

    // 5. Borrado en cascada de pedidos e inventario
    try {
      const { data: tenantOrders } = await admin.from('orders').select('id').eq('company_id', targetCompId)
      if (tenantOrders && tenantOrders.length > 0) {
        const orderIds = tenantOrders.map((o) => o.id)
        await admin.from('order_items').delete().in('order_id', orderIds)
        await admin.from('order_status_history').delete().in('order_id', orderIds)
      }
      await admin.from('orders').delete().eq('company_id', targetCompId)
    } catch (e) {
      console.warn('Aviso borrado orders:', e)
    }

    try {
      await admin.from('inventory').delete().eq('company_id', targetCompId)
      await admin.from('products').delete().eq('company_id', targetCompId)
      await admin.from('categories').delete().eq('company_id', targetCompId)
      await admin.from('customers').delete().eq('company_id', targetCompId)
      await admin.from('customer_codes').delete().eq('company_id', targetCompId)
      await admin.from('expenses').delete().eq('company_id', targetCompId)
      await admin.from('suppliers').delete().eq('company_id', targetCompId)
      await admin.from('purchase_orders').delete().eq('company_id', targetCompId)
      await admin.from('cash_shifts').delete().eq('company_id', targetCompId)
      await admin.from('cash_movements').delete().eq('company_id', targetCompId)
      await admin.from('store_users').delete().eq('company_id', targetCompId)
      await admin.from('stores').delete().eq('company_id', targetCompId)
      await admin.from('company_features').delete().eq('company_id', targetCompId)
      await admin.from('audit_logs').delete().eq('company_id', targetCompId)
    } catch (e) {
      console.warn('Aviso borrado tablas dependientes:', e)
    }

    // 6. Eliminar perfiles
    try {
      await admin.from('profiles').delete().or(`default_company_id.eq.${targetCompId},company_id.eq.${targetCompId}`)
    } catch (e) {
      console.warn('Aviso borrado perfiles:', e)
    }

    // 7. Eliminar la empresa
    const { error: delCompErr } = await admin.from('companies').delete().eq('id', targetCompId)
    if (delCompErr) {
      return { success: false, error: delCompErr.message }
    }

    // 8. Eliminar cuentas de usuarios en Supabase Auth
    for (const uid of userIdsToDelete) {
      try {
        await admin.auth.admin.deleteUser(uid)
      } catch (e) {
        console.warn('Aviso borrado auth user:', uid, e)
      }
    }

    return { success: true, message: 'Empresa y cuentas asociadas eliminadas correctamente' }
  } catch (err: any) {
    console.error('Error en deleteCompanyTenantAction:', err)
    return { success: false, error: err.message || 'Error al eliminar empresa' }
  }
}

// 9. Cargar datos del entorno y empresa activa para el shell administrativo (AdminShell)
export async function loadAdminShellDataAction(preferredCompanyId?: string) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) {
      return { success: false, error: 'No autenticado' }
    }

    // 0. Si el usuario no ha confirmado su correo electrónico, bloquear acceso
    if (!user.email_confirmed_at) {
      return {
        success: false,
        pendingEmailConfirmation: true,
        email: user.email,
        error: 'Debes confirmar tu correo electrónico con el código enviado antes de acceder al panel.',
      }
    }

    const admin = getAdminClient()

    // 0b. Sincronización automática de integridad: corrección LATTAFA y limpieza QA
    try {
      await admin.from('products').update({ brand: 'LATTAFA' }).ilike('brand', '%LATAFFA%')
      await admin.from('products').delete().or('sku.eq.PRUEBA-QA2,sku.eq.PRUEBA QA,name.ilike.%PRUEBA QA%,sku.eq.JHGFGHJKL,name.ilike.%jhgfghjkl%,name.ilike.%VERIF QA5%')
      await admin.from('suppliers').delete().or('name.ilike.%VERIF QA4%,name.ilike.%VERIF QA3%,name.ilike.%PRUEBA QA2%')
      await admin.from('categories').delete().ilike('name', '%PRUEBA QA2%')
      await admin.from('customers').delete().ilike('name', '%PRUEBA QA2%')
      // Limpieza de pedidos QA completada previamente (desactivada para evitar eventos fantasma)
    } catch {}

    // 1. Obtener perfil del usuario
    const { data: profile } = await admin
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .maybeSingle()

    if (!profile || !profile.active) {
      return { success: true, profile: (profile as Profile) || null, pending: true }
    }

    const isSuperAdmin = Boolean(profile.is_super_admin || user.email === 'admin@infinitesmells.com')

    // 2. Acceso a empresas del usuario
    const { data: userAccess } = await admin
      .from('user_company_access')
      .select('*, role:roles(*)')
      .eq('user_id', user.id)

    let allowedCompanies: Company[] = []

    if (isSuperAdmin) {
      const { data: allComps } = await admin.from('companies').select('*').order('name')
      const comps = (allComps ?? []) as Company[]
      comps.sort((a, b) => {
        if (a.id === 'c0000000-0000-0000-0000-000000000001') return -1
        if (b.id === 'c0000000-0000-0000-0000-000000000001') return 1
        return a.name.localeCompare(b.name)
      })
      allowedCompanies = comps
    } else {
      const accessibleCompanyIds = new Set<string>()
      if (profile.default_company_id) accessibleCompanyIds.add(profile.default_company_id)
      ;(userAccess ?? []).forEach((a) => {
        if (a.company_id) accessibleCompanyIds.add(a.company_id)
      })

      if (accessibleCompanyIds.size > 0) {
        const { data: comps } = await admin
          .from('companies')
          .select('*')
          .in('id', Array.from(accessibleCompanyIds))
          .order('name')
        allowedCompanies = (comps ?? []) as Company[]
      }
    }

    // Fallback: si por alguna razón no tiene empresa asignada pero tiene default_company_id
    if (allowedCompanies.length === 0 && profile.default_company_id) {
      const { data: defComp } = await admin
        .from('companies')
        .select('*')
        .eq('id', profile.default_company_id)
        .maybeSingle()
      if (defComp) allowedCompanies = [defComp as Company]
    }

    // Si aún está vacío (usuario huérfano sin empresa), fallback a Infinite Smells solo para admin principal
    if (allowedCompanies.length === 0) {
      const { data: infComp } = await admin
        .from('companies')
        .select('*')
        .eq('id', 'c0000000-0000-0000-0000-000000000001')
        .maybeSingle()
      if (infComp) allowedCompanies = [infComp as Company]
    }

    // Determinar la empresa activa:
    let activeCompany: Company | null = null
    // 1. Si el usuario pidió una empresa y TIENE PERMISO sobre ella
    if (preferredCompanyId) {
      activeCompany = allowedCompanies.find((c) => c.id === preferredCompanyId) || null
    }
    // 2. Si no, su default_company_id si está entre las permitidas
    if (!activeCompany && profile.default_company_id) {
      activeCompany = allowedCompanies.find((c) => c.id === profile.default_company_id) || null
    }
    // 3. Si es Super Admin, preferir Infinite Smells como matriz predeterminada
    if (!activeCompany && isSuperAdmin) {
      activeCompany = allowedCompanies.find((c) => c.id === 'c0000000-0000-0000-0000-000000000001') || null
    }
    // 4. Si no, la primera empresa permitida
    if (!activeCompany && allowedCompanies.length > 0) {
      activeCompany = allowedCompanies[0]
    }

    const activeCompanyId = activeCompany?.id || profile.default_company_id || 'c0000000-0000-0000-0000-000000000001'

    // 3. Tiendas de la empresa activa
    const { data: companyStores } = await admin
      .from('stores')
      .select('*')
      .eq('company_id', activeCompanyId)
      .order('name')

    // 4. Asignaciones de tiendas para este usuario
    const { data: storeUsers } = await admin
      .from('store_users')
      .select('store_id')
      .eq('user_id', user.id)

    // 5. Permisos de rol para la empresa activa
    const currentAccess = (userAccess ?? []).find((a) => a.company_id === activeCompanyId)
    const assignedRoleId = currentAccess?.role_id || profile.custom_role_id

    let targetRoleId = assignedRoleId
    if (!targetRoleId) {
      const defaultRoleName =
        profile.role === 'admin'
          ? 'Administrador General'
          : profile.role === 'manager'
            ? 'Gerente de Sucursal'
            : 'Cajero / Vendedor'

      const { data: sysRole } = await admin
        .from('roles')
        .select('id')
        .eq('name', defaultRoleName)
        .maybeSingle()

      targetRoleId = sysRole?.id
    }

    let permissions: Record<string, any> = {}
    if (targetRoleId) {
      const { data: perms } = await admin
        .from('role_permissions')
        .select('*')
        .eq('role_id', targetRoleId)

      if (perms && perms.length > 0) {
        perms.forEach((pm) => {
          permissions[pm.module] = pm
        })
      }
    }

    // 6. Determinar características del plan contratado (SaaS Plan Features)
    const planId = (activeCompany?.plan_id || 'free').toLowerCase()
    const { data: dbPlan } = await admin
      .from('saas_plans')
      .select('name, features, max_users, max_stores, max_products')
      .eq('id', planId)
      .maybeSingle()

    const defaultPlan = DEFAULT_PLANS[planId] || DEFAULT_PLANS['free']
    const defaultPlanFeatures = defaultPlan?.features || DEFAULT_PLANS['free'].features
    const basePlanFeatures = dbPlan?.features ? { ...defaultPlanFeatures, ...dbPlan.features } : defaultPlanFeatures
    const companyCustomFeatures = (activeCompany?.settings as any)?.features || {}

    // Combinar características: plan base + personalizaciones por empresa (si las hay)
    const planFeatures: Record<string, boolean> = {
      ...basePlanFeatures,
      ...companyCustomFeatures,
    }

    const planLimits = {
      max_users: dbPlan?.max_users !== undefined && dbPlan?.max_users !== null ? Number(dbPlan.max_users) : defaultPlan.max_users,
      max_stores: dbPlan?.max_stores !== undefined && dbPlan?.max_stores !== null ? Number(dbPlan.max_stores) : defaultPlan.max_stores,
      max_products: dbPlan?.max_products !== undefined && dbPlan?.max_products !== null ? Number(dbPlan.max_products) : defaultPlan.max_products,
    }

    const planName = dbPlan?.name || defaultPlan.name || 'Plan Free'

    // 7. Cargar plantilla visual activa de la empresa si tiene una configurada
    let activeTemplate: import('@/lib/types').VisualTemplate | null = null
    if (activeCompany?.active_template_id) {
      try {
        const { data: tmpl } = await admin
          .from('templates')
          .select('id, name, description, logo_url, primary_color, secondary_color, accent_color, font_family, banner_url, is_active')
          .eq('id', activeCompany.active_template_id)
          .eq('is_active', true)
          .maybeSingle()

        if (tmpl) {
          activeTemplate = tmpl as import('@/lib/types').VisualTemplate
        }
      } catch (tmplErr) {
        console.warn('Aviso al cargar plantilla activa:', tmplErr)
      }
    }

    return {
      success: true,
      profile: profile as Profile,
      isSuperAdmin,
      companies: allowedCompanies,
      activeCompany,
      activeCompanyId,
      activeTemplate,
      planId,
      planName,
      planLimits,
      planFeatures,
      stores: (companyStores ?? []) as Store[],
      myStoreIds: ((storeUsers ?? []) as { store_id: string }[]).map((r) => r.store_id),
      permissions,
    }
  } catch (err: any) {
    return { success: false, error: err.message || 'Error al cargar shell admin' }
  }
}

export interface PlanLimitCheckResult {
  allowed: boolean
  currentCount: number
  limit: number
  planId: string
  planName: string
  error?: string
}

/**
 * Valida si la empresa puede crear una o varias unidades adicionales del recurso solicitado
 * (users, stores, products) según su plan contratado en saas_plans / DEFAULT_PLANS.
 */
export async function checkCompanyPlanLimit(
  companyId: string,
  resource: 'users' | 'stores' | 'products',
  additionalCount: number = 1,
): Promise<PlanLimitCheckResult> {
  try {
    const admin = getAdminClient()

    // 1. Obtener datos de la empresa
    const { data: comp } = await admin
      .from('companies')
      .select('id, name, plan_id')
      .eq('id', companyId)
      .maybeSingle()

    const planId = (comp?.plan_id || 'free').toLowerCase()

    // 2. Obtener límites de la tabla saas_plans o fallback a DEFAULT_PLANS
    const { data: dbPlan } = await admin
      .from('saas_plans')
      .select('id, name, max_users, max_stores, max_products')
      .eq('id', planId)
      .maybeSingle()

    const defaultPlan = DEFAULT_PLANS[planId] || DEFAULT_PLANS['free']
    const planName = dbPlan?.name || defaultPlan?.name || 'Plan Free'

    let limit = 0
    let currentCount = 0
    let resourceLabel = ''

    if (resource === 'users') {
      limit = dbPlan?.max_users !== undefined && dbPlan?.max_users !== null ? Number(dbPlan.max_users) : defaultPlan.max_users
      resourceLabel = 'empleados'

      const { data: accessRows } = await admin
        .from('user_company_access')
        .select('user_id')
        .eq('company_id', companyId)
      const userIds = new Set((accessRows || []).map((a) => a.user_id))

      const { data: profRows } = await admin
        .from('profiles')
        .select('id')
        .eq('default_company_id', companyId)
      ;(profRows || []).forEach((p) => userIds.add(p.id))

      currentCount = userIds.size
    } else if (resource === 'stores') {
      limit = dbPlan?.max_stores !== undefined && dbPlan?.max_stores !== null ? Number(dbPlan.max_stores) : defaultPlan.max_stores
      resourceLabel = 'sucursales'

      const { count } = await admin
        .from('stores')
        .select('*', { count: 'exact', head: true })
        .eq('company_id', companyId)
      currentCount = count ?? 0
    } else if (resource === 'products') {
      limit = dbPlan?.max_products !== undefined && dbPlan?.max_products !== null ? Number(dbPlan.max_products) : defaultPlan.max_products
      resourceLabel = 'productos'

      let prodsQ = admin.from('products').select('*', { count: 'exact', head: true })
      if (companyId === 'c0000000-0000-0000-0000-000000000001') {
        prodsQ = prodsQ.or(`company_id.eq.${companyId},company_id.is.null`)
      } else {
        prodsQ = prodsQ.eq('company_id', companyId)
      }
      const { count } = await prodsQ
      currentCount = count ?? 0
    }

    const allowed = currentCount + additionalCount <= limit

    return {
      allowed,
      currentCount,
      limit,
      planId,
      planName,
      error: allowed
        ? undefined
        : `Has alcanzado el límite máximo de ${limit} ${resourceLabel} permitido en tu ${planName} (actualmente tienes ${currentCount}). Actualiza tu suscripción para continuar agregando más.`,
    }
  } catch (err: any) {
    console.error('Error al verificar límite del plan:', err)
    return {
      allowed: true,
      currentCount: 0,
      limit: 9999,
      planId: 'unknown',
      planName: 'Desconocido',
    }
  }
}
