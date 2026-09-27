'use server'

import { getAdminClient } from '@/lib/supabase/admin'
import { createSupabaseServer } from '@/lib/supabase/server'

export interface CreateSupplierInput {
  companyId?: string | null
  name: string
  rnc?: string | null
  contactName?: string | null
  phone?: string | null
  email?: string | null
  address?: string | null
  notes?: string | null
}

export async function createSupplierAction(params: CreateSupplierInput) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) {
      return { success: false, error: 'No autorizado: Debes iniciar sesión como personal' }
    }

    const admin = getAdminClient()

    const { data: profile } = await admin
      .from('profiles')
      .select('id, role, default_company_id, active')
      .eq('id', user.id)
      .maybeSingle()

    if (!profile || !profile.active) {
      return { success: false, error: 'Acceso denegado: Tu cuenta no tiene permisos activos' }
    }

    const effectiveCompanyId =
      params.companyId ||
      profile.default_company_id ||
      'c0000000-0000-0000-0000-000000000001'

    const cleanName = params.name.trim()
    if (!cleanName) {
      return { success: false, error: 'El nombre del proveedor es obligatorio' }
    }

    const { data: supplier, error } = await admin
      .from('suppliers')
      .insert({
        company_id: effectiveCompanyId,
        name: cleanName,
        rnc: params.rnc?.trim() || null,
        contact_name: params.contactName?.trim() || null,
        phone: params.phone?.trim() || null,
        email: params.email?.trim() || null,
        address: params.address?.trim() || null,
        notes: params.notes?.trim() || null,
        active: true,
      })
      .select()
      .single()

    if (error) {
      console.error('Error insertando proveedor en Supabase:', error)
      return { success: false, error: error.message }
    }

    return { success: true, supplier }
  } catch (err: any) {
    console.error('Excepción en createSupplierAction:', err)
    return { success: false, error: err?.message || 'Error inesperado al crear proveedor' }
  }
}

export interface CreatePurchaseOrderInput {
  companyId?: string | null
  storeId: string
  supplierId?: string | null
  total: number
  notes?: string | null
}

export async function createPurchaseOrderAction(params: CreatePurchaseOrderInput) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) {
      return { success: false, error: 'No autorizado: Debes iniciar sesión como personal' }
    }

    const admin = getAdminClient()

    const { data: profile } = await admin
      .from('profiles')
      .select('id, role, default_company_id, active')
      .eq('id', user.id)
      .maybeSingle()

    if (!profile || !profile.active) {
      return { success: false, error: 'Acceso denegado: Tu cuenta no tiene permisos activos' }
    }

    const effectiveCompanyId =
      params.companyId ||
      profile.default_company_id ||
      'c0000000-0000-0000-0000-000000000001'

    if (!params.storeId) {
      return { success: false, error: 'Selecciona una sucursal para la recepción' }
    }

    const tot = Number(params.total) || 0
    if (tot <= 0) {
      return { success: false, error: 'El total estimado debe ser mayor a 0' }
    }

    const { data: order, error } = await admin
      .from('purchase_orders')
      .insert({
        company_id: effectiveCompanyId,
        store_id: params.storeId,
        supplier_id: params.supplierId || null,
        total: tot,
        subtotal: tot,
        status: 'ordered',
        notes: params.notes?.trim() || null,
        created_by: user.id,
      })
      .select()
      .single()

    if (error) {
      console.error('Error creando orden de compra:', error)
      return { success: false, error: error.message }
    }

    return { success: true, order }
  } catch (err: any) {
    console.error('Excepción en createPurchaseOrderAction:', err)
    return { success: false, error: err?.message || 'Error inesperado al emitir orden de compra' }
  }
}

export async function receivePurchaseOrderAction(orderId: string) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) {
      return { success: false, error: 'No autorizado' }
    }

    const admin = getAdminClient()

    const { data: order, error } = await admin
      .from('purchase_orders')
      .update({
        status: 'received',
        received_at: new Date().toISOString(),
      })
      .eq('id', orderId)
      .select()
      .single()

    if (error) {
      return { success: false, error: error.message }
    }

    return { success: true, order }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error inesperado al recibir orden' }
  }
}
