'use server'

import { getAdminClient } from '@/lib/supabase/admin'
import { requireTenantRole } from '@/lib/serverAuth'

// C-03 (Etapa 3, P0 dic-2026): la empresa del registro manda.
// Los registros legacy con company_id NULL pertenecen a la empresa principal
// (misma regla que la lectura de productos en src/app/admin/(panel)/productos/page.tsx:
// company_id.is.null solo se admite cuando la empresa es la principal).
const PRINCIPAL_COMPANY_ID = 'c0000000-0000-0000-0000-000000000001'

export async function deleteCustomerAction(customerId: string) {
  try {
    const admin = getAdminClient()

    const { data: customer, error: fetchErr } = await admin
      .from('customers')
      .select('company_id')
      .eq('id', customerId)
      .maybeSingle()

    if (fetchErr || !customer) {
      return { success: false, error: 'Cliente no encontrado' }
    }

    // NULL legacy -> empresa principal; un admin de otra empresa no pasa.
    const recordCompanyId = customer.company_id ?? PRINCIPAL_COMPANY_ID
    await requireTenantRole(['admin'], recordCompanyId)

    // Códigos del cliente primero (mismo orden que el borrado directo actual).
    await admin.from('customer_codes').delete().eq('customer_id', customerId)

    const { error } = await admin.from('customers').delete().eq('id', customerId)
    if (error) return { success: false, error: error.message }

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al eliminar cliente' }
  }
}
