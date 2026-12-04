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
