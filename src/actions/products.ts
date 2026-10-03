'use server'

import { getAdminClient } from '@/lib/supabase/admin'
import { createSupabaseServer } from '@/lib/supabase/server'
import { checkCompanyPlanLimit } from './saas'

export interface CreateProductInput {
  companyId: string
  name: string
  brand?: string | null
  sku: string
  slug: string
  description?: string | null
  notes?: string | null
  category_id?: string | null
  price: number
  active?: boolean
  featured?: boolean
}

export async function createProductAction(input: CreateProductInput) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) {
      return { success: false, error: 'No autorizado: Debes iniciar sesión' }
    }

    const admin = getAdminClient()

    // 1. Verificar perfil
    const { data: profile } = await admin
      .from('profiles')
      .select('id, role, active, is_super_admin')
      .eq('id', user.id)
      .maybeSingle()

    if (!profile || !profile.active) {
      return { success: false, error: 'Acceso denegado' }
    }

    // 2. Validar límite de productos según plan
    if (!profile.is_super_admin) {
      const limitCheck = await checkCompanyPlanLimit(input.companyId, 'products', 1)
      if (!limitCheck.allowed) {
        return { success: false, error: limitCheck.error }
      }
    }

    // 3. Insertar producto
    const { data: prod, error: insErr } = await admin
      .from('products')
      .insert({
        company_id: input.companyId,
        name: input.name.trim(),
        brand: input.brand?.trim() || null,
        sku: input.sku.trim(),
        slug: input.slug.trim(),
        description: input.description?.trim() || null,
        notes: input.notes?.trim() || null,
        category_id: input.category_id || null,
        price: input.price,
        active: input.active !== undefined ? input.active : true,
        featured: Boolean(input.featured),
      })
      .select('id')
      .single()

    if (insErr) {
      return { success: false, error: insErr.message }
    }

    return { success: true, id: prod.id }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al crear producto' }
  }
}
