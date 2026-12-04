'use server'

import { getAdminClient } from '@/lib/supabase/admin'
import { requireTenantRole } from '@/lib/serverAuth'

// C-03 (Etapa 3, P0 dic-2026): la empresa del registro manda.
// Los registros legacy con company_id NULL pertenecen a la empresa principal
// (misma regla que la lectura de productos en src/app/admin/(panel)/productos/page.tsx:
// company_id.is.null solo se admite cuando la empresa es la principal).
const PRINCIPAL_COMPANY_ID = 'c0000000-0000-0000-0000-000000000001'

export async function deleteCategoryAction(categoryId: string) {
  try {
    const admin = getAdminClient()

    const { data: category, error: fetchErr } = await admin
      .from('categories')
      .select('company_id')
      .eq('id', categoryId)
      .maybeSingle()

    if (fetchErr || !category) {
      return { success: false, error: 'Categoría no encontrada' }
    }

    // NULL legacy -> empresa principal; un admin de otra empresa no pasa.
    const recordCompanyId = category.company_id ?? PRINCIPAL_COMPANY_ID
    await requireTenantRole(['admin'], recordCompanyId)

    const { error } = await admin.from('categories').delete().eq('id', categoryId)
    if (error) return { success: false, error: error.message }

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al eliminar categoría' }
  }
}

export interface CreateCategoryInput {
  companyId?: string | null
  name: string
  slug: string
  sort_order?: number
  active?: boolean
}

// Hotfix regresión Etapa 2 (P0 dic-2026): el INSERT de categoría iba por
// navegador (anon key, RLS aplica) y no hay política INSERT para categories
// en el repo -> 42501 permission denied. Ahora va por Server Action con
// cliente admin y empresa resuelta por la sesión. Mismo patrón y roles que
// createCustomerAction.
export async function createCategoryAction(params: CreateCategoryInput) {
  try {
    const auth = await requireTenantRole(['admin', 'manager'], params.companyId)
    const admin = getAdminClient()
    const effectiveCompanyId = auth.companyId

    const cleanName = params.name.trim()
    if (!cleanName) {
      return { ok: false as const, error: 'El nombre de la categoría es obligatorio' }
    }

    const { data: category, error } = await admin
      .from('categories')
      .insert({
        company_id: effectiveCompanyId,
        name: cleanName,
        slug: params.slug.trim(),
        sort_order: params.sort_order ?? 0,
        active: params.active !== undefined ? params.active : true,
      })
      .select('id')
      .single()

    if (error) return { ok: false as const, error: error.message }
    return { ok: true as const, id: category.id as string }
  } catch (err: any) {
    return { ok: false as const, error: err?.message || 'Error al crear categoría' }
  }
}
