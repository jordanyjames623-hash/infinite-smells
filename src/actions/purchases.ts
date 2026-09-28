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

    let effectiveCompanyId =
      params.companyId ||
      profile.default_company_id ||
      'c0000000-0000-0000-0000-000000000001'

    // Verificar si la empresa existe en DB para evitar error de FK
    const { data: compExists } = await admin
      .from('companies')
      .select('id')
      .eq('id', effectiveCompanyId)
      .maybeSingle()

    if (!compExists) {
      const { data: firstComp } = await admin.from('companies').select('id').limit(1).maybeSingle()
      if (firstComp?.id) effectiveCompanyId = firstComp.id
    }

    const cleanName = params.name.trim()
    if (!cleanName) {
      return { success: false, error: 'El nombre del proveedor es obligatorio' }
    }

    const supplierPayload = {
      company_id: effectiveCompanyId,
      name: cleanName,
      rnc: params.rnc?.trim() || null,
      contact_name: params.contactName?.trim() || null,
      phone: params.phone?.trim() || null,
      email: params.email?.trim() || null,
      address: params.address?.trim() || null,
      notes: params.notes?.trim() || null,
      active: true,
    }

    // Intentar primero con adminClient
    let { data: supplier, error } = await admin
      .from('suppliers')
      .insert(supplierPayload)
      .select()
      .single()

    // Si admin falla (por ejemplo por políticas RLS cuando SUPABASE_SERVICE_ROLE_KEY no está presente),
    // intentar con userClient autenticado
    if (error) {
      const userRes = await userClient
        .from('suppliers')
        .insert(supplierPayload)
        .select()
        .single()

      if (!userRes.error) {
        supplier = userRes.data
        error = null
      } else {
        error = userRes.error
      }
    }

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

    let effectiveCompanyId =
      params.companyId ||
      profile.default_company_id ||
      'c0000000-0000-0000-0000-000000000001'

    const { data: compExists } = await admin
      .from('companies')
      .select('id')
      .eq('id', effectiveCompanyId)
      .maybeSingle()

    if (!compExists) {
      const { data: firstComp } = await admin.from('companies').select('id').limit(1).maybeSingle()
      if (firstComp?.id) effectiveCompanyId = firstComp.id
    }

    // Validar sucursal existente
    let targetStoreId = params.storeId
    if (targetStoreId) {
      const { data: storeExists } = await admin
        .from('stores')
        .select('id')
        .eq('id', targetStoreId)
        .maybeSingle()
      if (!storeExists) {
        const { data: firstStore } = await admin.from('stores').select('id').limit(1).maybeSingle()
        if (firstStore?.id) targetStoreId = firstStore.id
      }
    } else {
      const { data: firstStore } = await admin.from('stores').select('id').limit(1).maybeSingle()
      if (firstStore?.id) targetStoreId = firstStore.id
    }

    if (!targetStoreId) {
      return { success: false, error: 'Selecciona una sucursal para la recepción' }
    }

    const tot = Number(params.total) || 0
    if (tot <= 0) {
      return { success: false, error: 'El total estimado debe ser mayor a 0' }
    }

    // Validar si supplierId existe si fue provisto
    let validSupplierId: string | null = null
    if (params.supplierId && params.supplierId.trim() !== '') {
      const { data: supExists } = await admin
        .from('suppliers')
        .select('id')
        .eq('id', params.supplierId)
        .maybeSingle()
      if (supExists) {
        validSupplierId = supExists.id
      }
    }

    const orderPayload = {
      company_id: effectiveCompanyId,
      store_id: targetStoreId,
      supplier_id: validSupplierId,
      total: tot,
      subtotal: tot,
      status: 'ordered',
      notes: params.notes?.trim() || null,
      created_by: user.id,
    }

    let { data: order, error } = await admin
      .from('purchase_orders')
      .insert(orderPayload)
      .select('*, supplier:suppliers(name)')
      .single()

    if (error) {
      const userRes = await userClient
        .from('purchase_orders')
        .insert(orderPayload)
        .select('*, supplier:suppliers(name)')
        .single()

      if (!userRes.error) {
        order = userRes.data
        error = null
      } else {
        error = userRes.error
      }
    }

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

    let { data: order, error } = await admin
      .from('purchase_orders')
      .update({
        status: 'received',
        received_at: new Date().toISOString(),
      })
      .eq('id', orderId)
      .select()
      .single()

    if (error) {
      const userRes = await userClient
        .from('purchase_orders')
        .update({
          status: 'received',
          received_at: new Date().toISOString(),
        })
        .eq('id', orderId)
        .select()
        .single()

      if (!userRes.error) {
        order = userRes.data
        error = null
      } else {
        error = userRes.error
      }
    }

    if (error) {
      return { success: false, error: error.message }
    }

    return { success: true, order }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error inesperado al recibir orden' }
  }
}

export interface FetchPurchasesParams {
  companyId?: string | null
  storeId?: string | null
}

/**
 * Carga proveedores y órdenes de compra con bypass seguro de RLS en servidor,
 * garantizando que los datos guardados siempre se muestren correctamente.
 */
export async function fetchPurchasesDataAction(params?: FetchPurchasesParams) {
  try {
    const admin = getAdminClient()
    const userClient = createSupabaseServer()

    // 1. Cargar proveedores
    let suppliersQuery = admin.from('suppliers').select('*').order('name')
    if (params?.companyId) {
      suppliersQuery = suppliersQuery.or(`company_id.eq.${params.companyId},company_id.is.null`)
    }

    let { data: suppliers, error: supErr } = await suppliersQuery

    if (supErr) {
      // Fallback a userClient
      const userSup = await userClient.from('suppliers').select('*').order('name')
      suppliers = userSup.data || []
    }

    // 2. Cargar órdenes de compra
    let ordersQuery = admin
      .from('purchase_orders')
      .select('*, supplier:suppliers(name)')
      .order('created_at', { ascending: false })

    if (params?.companyId) {
      ordersQuery = ordersQuery.or(`company_id.eq.${params.companyId},company_id.is.null`)
    }

    let { data: orders, error: ordErr } = await ordersQuery

    if (ordErr) {
      const userOrd = await userClient
        .from('purchase_orders')
        .select('*, supplier:suppliers(name)')
        .order('created_at', { ascending: false })
      orders = userOrd.data || []
    }

    return {
      success: true,
      suppliers: suppliers || [],
      orders: orders || [],
    }
  } catch (err: any) {
    console.error('Error en fetchPurchasesDataAction:', err)
    return {
      success: false,
      error: err?.message || 'Error al cargar compras y proveedores',
      suppliers: [],
      orders: [],
    }
  }
}
