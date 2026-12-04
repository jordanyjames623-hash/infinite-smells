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

export interface CreateCustomerInput {
  companyId?: string | null
  name: string
  phone?: string | null
  notes?: string | null
  active?: boolean
  customer_type?: 'final' | 'wholesale'
  wholesale_tier?: 1 | 2 | null
  discount_percent?: number | null
  credit_enabled?: boolean
  credit_limit?: number | null
}

// Hotfix regresión Etapa 2 (P0 dic-2026): el INSERT de cliente iba por
// navegador (anon key, RLS aplica) y no hay política INSERT para customers
// en el repo -> 42501 permission denied. Ahora va por Server Action con
// cliente admin y empresa resuelta por la sesión. Los campos nuevos solo
// se incluyen si el llamador los pasa, para que el reintento sin columnas
// de la página no los vuelva a enviar.
export async function createCustomerAction(params: CreateCustomerInput) {
  try {
    const auth = await requireTenantRole(['admin', 'manager'], params.companyId)
    const admin = getAdminClient()
    const effectiveCompanyId = auth.companyId

    const cleanName = params.name.trim()
    if (!cleanName) {
      return { ok: false as const, error: 'El nombre del cliente es obligatorio' }
    }

    const customerPayload: Record<string, unknown> = {
      company_id: effectiveCompanyId,
      name: cleanName,
      phone: params.phone?.trim() || null,
      notes: params.notes || null,
      active: params.active !== undefined ? params.active : true,
    }
    if (params.customer_type !== undefined) customerPayload.customer_type = params.customer_type
    if (params.wholesale_tier !== undefined) customerPayload.wholesale_tier = params.wholesale_tier
    if (params.discount_percent !== undefined) customerPayload.discount_percent = params.discount_percent
    if (params.credit_enabled !== undefined) customerPayload.credit_enabled = params.credit_enabled
    if (params.credit_limit !== undefined) customerPayload.credit_limit = params.credit_limit

    const { data: customer, error } = await admin
      .from('customers')
      .insert(customerPayload)
      .select('id')
      .single()

    if (error) return { ok: false as const, error: error.message }
    return { ok: true as const, id: customer.id as string }
  } catch (err: any) {
    return { ok: false as const, error: err?.message || 'Error al crear cliente' }
  }
}
