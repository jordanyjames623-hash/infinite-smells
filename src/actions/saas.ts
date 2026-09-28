'use server'

import { getAdminClient } from '@/lib/supabase/admin'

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
      is_online: false,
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
        is_online: false,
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
  fullName: string
  businessName: string
  email: string
  phone: string
  password: string
}

export async function registerNewTenantAction(input: RegisterTenantInput) {
  try {
    const admin = getAdminClient()
    const email = input.email.trim().toLowerCase()
    const businessName = input.businessName.trim()
    const fullName = input.fullName.trim()
    const phone = input.phone.trim()

    if (!email || !input.password || !businessName) {
      return { success: false, error: 'Todos los campos obligatorios deben completarse' }
    }

    const baseSlug =
      businessName
        .toLowerCase()
        .replace(/[^\w\s-]/g, '')
        .replace(/[\s_-]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'empresa'
    const cleanSlug = `${baseSlug}-${Math.random().toString(36).substring(2, 6)}`

    const { data: authData, error: authErr } = await admin.auth.admin.createUser({
      email,
      password: input.password,
      email_confirm: true,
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

    const userId = authData.user.id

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
        is_online: false,
        active: true,
      })
      .select()
      .single()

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
    return { success: false, error: err.message || 'Error durante el registro' }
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
    }

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Error al actualizar empresa' }
  }
}

