'use server'

import { getAdminClient } from '@/lib/supabase/admin'
import { createSupabaseServer } from '@/lib/supabase/server'
import { createPayableAction } from '@/actions/payables'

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

export interface PurchaseOrderItemInput {
  productId: string
  productName: string
  sku?: string | null
  brand?: string | null
  size?: string | null
  quantity: number
  unitCost: number
}

export interface CreatePurchaseOrderInput {
  companyId?: string | null
  storeId: string
  supplierId?: string | null
  items: PurchaseOrderItemInput[]
  handlingCost?: number
  shippingCost?: number
  notes?: string | null
  status?: 'draft' | 'ordered'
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

    // Cálculos financieros
    const items = params.items || []
    const itemsSubtotal = items.reduce(
      (sum, it) => sum + (Math.max(1, Number(it.quantity) || 1) * Math.max(0, Number(it.unitCost) || 0)),
      0,
    )
    const handling = Math.max(0, Number(params.handlingCost) || 0)
    const shipping = Math.max(0, Number(params.shippingCost) || 0)
    const total = itemsSubtotal + handling + shipping

    if (total <= 0 && items.length === 0) {
      return { success: false, error: 'Agrega al menos un producto a la orden de compra' }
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

    const metaTag = `[OC_DATA:subtotal=${itemsSubtotal}:handling=${handling}:shipping=${shipping}:total=${total}]`
    const itemsTag = `[OC_ITEMS:${JSON.stringify(items)}]`
    const cleanUserNotes = (params.notes || '')
      .replace(/\[OC_DATA:[^\]]+\]/g, '')
      .replace(/\[OC_ITEMS:[^\]]+\]/g, '')
      .trim()
    const fullNotes = [cleanUserNotes, metaTag, itemsTag].filter(Boolean).join(' · ')

    const orderPayload = {
      company_id: effectiveCompanyId,
      store_id: targetStoreId,
      supplier_id: validSupplierId,
      total: total,
      subtotal: itemsSubtotal,
      status: params.status || 'draft', // Por Confirmar / En Espera
      notes: fullNotes,
      created_by: user.id,
    }

    let { data: order, error } = await admin
      .from('purchase_orders')
      .insert(orderPayload)
      .select('*, supplier:suppliers(*)')
      .single()

    if (error) {
      const userRes = await userClient
        .from('purchase_orders')
        .insert(orderPayload)
        .select('*, supplier:suppliers(*)')
        .single()

      if (!userRes.error) {
        order = userRes.data
        error = null
      } else {
        error = userRes.error
      }
    }

    if (error || !order) {
      console.error('Error creando orden de compra:', error)
      return { success: false, error: error?.message || 'Error al guardar orden' }
    }

    // Insertar renglones en purchase_order_items
    if (items.length > 0) {
      for (const it of items) {
        const itemSubtotal = (Math.max(1, Number(it.quantity) || 1) * Math.max(0, Number(it.unitCost) || 0))
        const baseItem = {
          purchase_id: order.id,
          product_id: it.productId,
          quantity_ordered: Math.max(1, Number(it.quantity) || 1),
          unit_cost: Math.max(0, Number(it.unitCost) || 0),
          subtotal: itemSubtotal,
        }
        try {
          await admin.from('purchase_order_items').insert({
            ...baseItem,
            size: it.size || '100ml',
          })
        } catch {
          await admin.from('purchase_order_items').insert(baseItem)
        }
      }
    }

    return { success: true, order }
  } catch (err: any) {
    console.error('Excepción en createPurchaseOrderAction:', err)
    return { success: false, error: err?.message || 'Error inesperado al emitir orden de compra' }
  }
}

export interface UpdatePurchaseOrderInput {
  orderId: string
  supplierId?: string | null
  storeId?: string | null
  items: PurchaseOrderItemInput[]
  handlingCost?: number
  shippingCost?: number
  invoiceNumber?: string | null
  notes?: string | null
  status?: 'draft' | 'ordered' | 'received' | 'cancelled'
}

export async function updatePurchaseOrderAction(params: UpdatePurchaseOrderInput) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) {
      return { success: false, error: 'No autorizado' }
    }

    const admin = getAdminClient()

    const items = params.items || []
    const itemsSubtotal = items.reduce(
      (sum, it) => sum + (Math.max(1, Number(it.quantity) || 1) * Math.max(0, Number(it.unitCost) || 0)),
      0,
    )
    const handling = Math.max(0, Number(params.handlingCost) || 0)
    const shipping = Math.max(0, Number(params.shippingCost) || 0)
    const total = itemsSubtotal + handling + shipping

    const metaTag = `[OC_DATA:subtotal=${itemsSubtotal}:handling=${handling}:shipping=${shipping}:total=${total}]`
    const itemsTag = `[OC_ITEMS:${JSON.stringify(items)}]`
    const invoiceTag = params.invoiceNumber ? `[FACTURA:${params.invoiceNumber.trim()}]` : ''
    const cleanUserNotes = (params.notes || '')
      .replace(/\[OC_DATA:[^\]]+\]/g, '')
      .replace(/\[OC_ITEMS:[^\]]+\]/g, '')
      .replace(/\[FACTURA:[^\]]+\]/g, '')
      .trim()
    const fullNotes = [cleanUserNotes, invoiceTag, metaTag, itemsTag].filter(Boolean).join(' · ')

    const updatePayload: Record<string, any> = {
      subtotal: itemsSubtotal,
      total: total,
      status: params.status || 'ordered',
      notes: fullNotes,
    }

    if (params.supplierId !== undefined) updatePayload.supplier_id = params.supplierId || null
    if (params.storeId !== undefined) updatePayload.store_id = params.storeId

    const { data: updatedOrder, error: updErr } = await admin
      .from('purchase_orders')
      .update(updatePayload)
      .eq('id', params.orderId)
      .select('*, supplier:suppliers(*)')
      .single()

    if (updErr || !updatedOrder) {
      return { success: false, error: updErr?.message || 'Error actualizando orden de compra' }
    }

    // Reemplazar items en purchase_order_items
    try {
      await admin.from('purchase_order_items').delete().eq('purchase_id', params.orderId)
      if (items.length > 0) {
        for (const it of items) {
          const itemSubtotal = (Math.max(1, Number(it.quantity) || 1) * Math.max(0, Number(it.unitCost) || 0))
          const baseItem = {
            purchase_id: params.orderId,
            product_id: it.productId,
            quantity_ordered: Math.max(1, Number(it.quantity) || 1),
            unit_cost: Math.max(0, Number(it.unitCost) || 0),
            subtotal: itemSubtotal,
          }
          try {
            await admin.from('purchase_order_items').insert({
              ...baseItem,
              size: it.size || '100ml',
            })
          } catch {
            await admin.from('purchase_order_items').insert(baseItem)
          }
        }
      }
    } catch (e: any) {
      console.warn('Aviso sincronizando renglones en purchase_order_items:', e.message)
    }

    return { success: true, order: updatedOrder }
  } catch (err: any) {
    console.error('Error en updatePurchaseOrderAction:', err)
    return { success: false, error: err?.message || 'Error inesperado al actualizar orden' }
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

    // 1. Obtener la orden antes de actualizar
    const { data: currentOrder, error: fetchErr } = await admin
      .from('purchase_orders')
      .select('*, supplier:suppliers(name)')
      .eq('id', orderId)
      .maybeSingle()

    if (fetchErr || !currentOrder) {
      return { success: false, error: 'Orden de compra no encontrada' }
    }

    // 2. Actualizar estado a recibida
    let { data: order, error } = await admin
      .from('purchase_orders')
      .update({
        status: 'received',
        received_at: new Date().toISOString(),
      })
      .eq('id', orderId)
      .select('*, supplier:suppliers(name)')
      .single()

    if (error) {
      const userRes = await userClient
        .from('purchase_orders')
        .update({
          status: 'received',
          received_at: new Date().toISOString(),
        })
        .eq('id', orderId)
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
      return { success: false, error: error.message }
    }

    // 3. Crear automáticamente cuenta por pagar para la orden recibida
    try {
      const supplierName = order?.supplier?.name || currentOrder?.supplier?.name || 'Suplidor Comercial'
      const tot = Number(order?.total || currentOrder?.total || 0)

      if (tot > 0) {
        await createPayableAction({
          companyId: order.company_id,
          storeId: order.store_id,
          supplierId: order.supplier_id || null,
          category: 'supplier',
          creditorName: supplierName,
          concept: `Recepción Orden de Compra #${order.order_number}`,
          totalAmount: tot,
          pendingAmount: tot,
          referenceNumber: `OC-${order.order_number}`,
          notes: order.notes || 'Asentado automáticamente desde el módulo de compras',
        })
      }
    } catch (payableErr) {
      console.warn('Aviso generando cuenta por pagar para orden recibida:', payableErr)
    }

    // 4. Si la orden tiene renglones en purchase_order_items, ingresar existencias a inventory
    try {
      let orderItems: any[] = []
      const { data: dbItems } = await admin
        .from('purchase_order_items')
        .select('product_id, quantity_ordered')
        .eq('purchase_id', order.id)

      if (dbItems && dbItems.length > 0) {
        orderItems = dbItems
      } else if (order.notes?.includes('[OC_ITEMS:')) {
        const match = order.notes.match(/\[OC_ITEMS:(\[.+?\])\]/)
        if (match) {
          try {
            const parsed = JSON.parse(match[1])
            orderItems = parsed.map((p: any) => ({
              product_id: p.productId,
              quantity_ordered: p.quantity,
            }))
          } catch {}
        }
      }

      if (orderItems && orderItems.length > 0) {
        for (const it of orderItems) {
          const qty = Number(it.quantity_ordered || 0)
          if (qty > 0 && it.product_id) {
            await admin.rpc('adjust_inventory', {
              p_product: it.product_id,
              p_store: order.store_id,
              p_delta: qty,
              p_reason: 'restock',
              p_note: `Recepción Orden de Compra #${order.order_number}`,
            })
          }
        }
      }
    } catch (invErr) {
      console.warn('Aviso ingresando inventario de orden de compra:', invErr)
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
 * Carga proveedores, catálogo de productos y órdenes de compra con bypass seguro de RLS en servidor.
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
      const userSup = await userClient.from('suppliers').select('*').order('name')
      suppliers = userSup.data || []
    }

    // 2. Cargar catálogo de productos y costos para el selector interactivo
    const [prodsRes, costsRes] = await Promise.all([
      admin.from('products').select('id, name, sku, brand, price').eq('active', true).order('name'),
      admin.from('product_costs').select('product_id, unit_cost'),
    ])

    const costMap = new Map(((costsRes.data || []) as any[]).map((c) => [c.product_id, Number(c.unit_cost || 0)]))
    const catalogProducts = ((prodsRes.data || []) as any[]).map((p) => ({
      ...p,
      suggestedCost: costMap.get(p.id) || Math.round(Number(p.price || 0) * 0.65),
    }))

    // 3. Cargar órdenes de compra con items asociados
    let ordersQuery = admin
      .from('purchase_orders')
      .select('*, supplier:suppliers(*), items:purchase_order_items(*, product:products(id, name, sku, brand, price))')
      .order('created_at', { ascending: false })

    if (params?.companyId) {
      ordersQuery = ordersQuery.or(`company_id.eq.${params.companyId},company_id.is.null`)
    }

    let { data: rawOrders, error: ordErr } = await ordersQuery

    if (ordErr) {
      const userOrd = await userClient
        .from('purchase_orders')
        .select('*, supplier:suppliers(*)')
        .order('created_at', { ascending: false })
      rawOrders = userOrd.data || []
    }

    const parsedOrders = (rawOrders || []).map((o: any) => {
      let decodedItems: any[] = []
      let handling = 0
      let shipping = 0
      let subtotal = Number(o.subtotal || 0)
      let invoiceNum = ''

      if (o.notes) {
        const dataMatch = o.notes.match(/\[OC_DATA:subtotal=([\d.]+):handling=([\d.]+):shipping=([\d.]+):total=([\d.]+)\]/)
        if (dataMatch) {
          subtotal = Number(dataMatch[1]) || subtotal
          handling = Number(dataMatch[2]) || 0
          shipping = Number(dataMatch[3]) || 0
        }

        const invMatch = o.notes.match(/\[FACTURA:([^\]]+)\]/)
        if (invMatch) {
          invoiceNum = invMatch[1].trim()
        }

        const itemsMatch = o.notes.match(/\[OC_ITEMS:(\[.+?\])\]/)
        if (itemsMatch) {
          try {
            decodedItems = JSON.parse(itemsMatch[1])
          } catch {}
        }
      }

      // Si no vinieron items por notas, usar los de la relación purchase_order_items
      if (decodedItems.length === 0 && o.items && o.items.length > 0) {
        decodedItems = o.items.map((it: any) => ({
          productId: it.product_id,
          productName: it.product?.name || 'Fragancia',
          sku: it.product?.sku || '',
          brand: it.product?.brand || '',
          size: it.size || '100ml',
          quantity: it.quantity_ordered,
          unitCost: Number(it.unit_cost || 0),
          subtotal: Number(it.subtotal || 0),
        }))
      }

      return {
        ...o,
        items: decodedItems,
        handling_cost: handling,
        shipping_cost: shipping,
        subtotal_products: subtotal,
        invoice_number: invoiceNum,
      }
    })

    return {
      success: true,
      suppliers: suppliers || [],
      orders: parsedOrders || [],
      products: catalogProducts || [],
    }
  } catch (err: any) {
    console.error('Error en fetchPurchasesDataAction:', err)
    return {
      success: false,
      error: err?.message || 'Error al cargar compras y proveedores',
      suppliers: [],
      orders: [],
      products: [],
    }
  }
}

// Eliminar un proveedor comercial
export async function deleteSupplierAction(supplierId: string) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) {
      return { success: false, error: 'No autorizado' }
    }

    const admin = getAdminClient()

    // Desasociar órdenes de compra asociadas a este suplidor para evitar error de clave foránea
    await admin.from('purchase_orders').update({ supplier_id: null }).eq('supplier_id', supplierId)

    const { error } = await admin.from('suppliers').delete().eq('id', supplierId)
    if (error) {
      const userRes = await userClient.from('suppliers').delete().eq('id', supplierId)
      if (userRes.error) return { success: false, error: userRes.error.message }
    }

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al eliminar proveedor' }
  }
}

// Eliminar o anular una orden de compra
export async function deletePurchaseOrderAction(orderId: string) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) {
      return { success: false, error: 'No autorizado' }
    }

    const admin = getAdminClient()

    // Eliminar renglones vinculados en purchase_order_items si existen
    await admin.from('purchase_order_items').delete().eq('purchase_id', orderId)

    const { error } = await admin.from('purchase_orders').delete().eq('id', orderId)
    if (error) {
      const userRes = await userClient.from('purchase_orders').delete().eq('id', orderId)
      if (userRes.error) return { success: false, error: userRes.error.message }
    }

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al eliminar orden de compra' }
  }
}

