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

// 1. Crear empresa desde Super Admin sin bloqueos de RLS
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

    // Verificar si el slug ya existe
    const { data: existing } = await admin.from('companies').select('id').eq('slug', cleanSlug).maybeSingle()
    if (existing) {
      return { success: false, error: 'Ya existe una empresa registrada con ese slug' }
    }

    // Insertar la empresa con permisos elevados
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

    // Crear sucursal principal automática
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

// 2. Registro público de nuevos clientes con Plan Free automático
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

    // Crear el usuario en Supabase Auth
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

    // Crear empresa con PLAN FREE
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

    // Crear sucursal inicial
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

    // Crear o actualizar perfil
    await admin.from('profiles').upsert({
      id: userId,
      email,
      full_name: fullName,
      role: 'admin',
      active: true,
      default_company_id: company.id,
    })

    // Vincular al usuario como dueño de la empresa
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

// 3. Cambiar de plan a una empresa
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
