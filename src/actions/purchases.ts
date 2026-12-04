'use server'

import { getAdminClient } from '@/lib/supabase/admin'
import { createSupabaseServer } from '@/lib/supabase/server'
import { createPayableAction } from '@/actions/payables'
import { verifyServerTenantAccess, requireTenantRole, companyScopeOr } from '@/lib/serverAuth'
import { registrarAuditoria } from '@/actions/audit'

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
    const auth = await verifyServerTenantAccess(params.companyId)
    if (!auth.authorized || !auth.effectiveCompanyId) {
      return { success: false, error: auth.error || 'No autorizado para operar en esta empresa' }
    }

    const admin = getAdminClient()
    const effectiveCompanyId = auth.effectiveCompanyId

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
      const userClient = createSupabaseServer()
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

    // Registrar auditoría formal en creación de proveedor
    try {
      await registrarAuditoria({
        companyId: effectiveCompanyId,
        modulo: 'proveedores',
        accion: 'CREATE',
        registro_id: supplier.id,
        detalle: { id: supplier.id, nombre: cleanName, rnc: params.rnc, telefono: params.phone },
      })
    } catch (auditErr: any) {
      console.error('AUDIT FAILED:', auditErr)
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
  invoiceNumber?: string | null
  notes?: string | null
  status?: 'draft' | 'ordered'
}

export async function createPurchaseOrderAction(params: CreatePurchaseOrderInput) {
  try {
    const auth = await verifyServerTenantAccess(params.companyId)
    if (!auth.authorized || !auth.effectiveCompanyId) {
      return { success: false, error: auth.error || 'No autorizado para operar en esta empresa' }
    }

    const admin = getAdminClient()
    const effectiveCompanyId = auth.effectiveCompanyId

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
    const invoiceTag = params.invoiceNumber ? `[FACTURA:${params.invoiceNumber.trim()}]` : ''
    const cleanUserNotes = (params.notes || '')
      .replace(/\[OC_DATA:[^\]]+\]/g, '')
      .replace(/\[OC_ITEMS:[^\]]+\]/g, '')
      .replace(/\[FACTURA:[^\]]+\]/g, '')
      .trim()
    const fullNotes = [cleanUserNotes, invoiceTag, metaTag, itemsTag].filter(Boolean).join(' · ')

    const orderPayload = {
      company_id: effectiveCompanyId,
      store_id: targetStoreId,
      supplier_id: validSupplierId,
      total: total,
      subtotal: itemsSubtotal,
      status: params.status || 'draft', // Por Confirmar / En Espera
      notes: fullNotes,
      created_by: auth.user.id,
    }

    let { data: order, error } = await admin
      .from('purchase_orders')
      .insert(orderPayload)
      .select('*, supplier:suppliers(*)')
      .single()

    if (error) {
      const userClient = createSupabaseServer()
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
    const admin = getAdminClient()

    // C-06: la empresa del registro manda
    const { data: existingOrder, error: fetchErr } = await admin
      .from('purchase_orders')
      .select('company_id')
      .eq('id', params.orderId)
      .maybeSingle()

    if (fetchErr || !existingOrder) {
      return { success: false, error: 'Orden de compra no encontrada' }
    }

    const auth = await requireTenantRole(['admin', 'manager', 'employee'], existingOrder.company_id)
    if (!existingOrder.company_id && !auth.isSuperAdmin) {
      return { success: false, error: 'No autorizado: orden sin empresa asignada' }
    }

    // C-06: la sucursal destino también debe pertenecer a la empresa de la orden
    if (params.storeId !== undefined && params.storeId) {
      const { data: storeRow } = await admin
        .from('stores')
        .select('company_id')
        .eq('id', params.storeId)
        .maybeSingle()
      if (!storeRow || (!auth.isSuperAdmin && storeRow.company_id !== auth.companyId)) {
        return { success: false, error: 'Sucursal no encontrada en tu empresa' }
      }
    }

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

    // C-06: la empresa del registro manda
    const auth = await requireTenantRole(['admin', 'manager', 'employee'], currentOrder.company_id)
    if (!currentOrder.company_id && !auth.isSuperAdmin) {
      return { success: false, error: 'No autorizado: orden sin empresa asignada' }
    }

    if (currentOrder.status === 'received') {
      return { success: false, error: 'Esta orden ya fue recibida previamente y su inventario fue procesado' }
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

    // 4. Procesar renglones de forma 100% INDIVIDUAL E INDEPENDIENTE:
    //    a) Costo Promedio Ponderado por producto:
    //       (Stock_Actual * Costo_Anterior + Nuevas_Uds * Costo_Nuevo) / (Stock_Actual + Nuevas_Uds)
    //    b) Actualización de costo en product_costs
    //    c) Recálculo de nuevo precio de venta (PVP) según su margen % previo
    //    d) Ajuste de inventario (+stock) en la sucursal
    const updatedProductsSummary: Array<{
      productId: string
      name: string
      quantity: number
      previousStock: number
      previousCost: number
      supplierUnitCost: number
      weightedCost: number
      previousPrice: number
      newPrice: number
    }> = []

    try {
      let orderItems: any[] = []
      const { data: dbItems } = await admin
        .from('purchase_order_items')
        .select('product_id, quantity_ordered, unit_cost')
        .eq('purchase_id', order.id)

      if (dbItems && dbItems.length > 0) {
        orderItems = dbItems.map((it: any) => ({
          product_id: it.product_id,
          quantity_ordered: Number(it.quantity_ordered) || 1,
          unit_cost: Number(it.unit_cost) || 0,
        }))
      } else if (order.notes?.includes('[OC_ITEMS:')) {
        const match = order.notes.match(/\[OC_ITEMS:(\[.+?\])\]/)
        if (match) {
          try {
            const parsed = JSON.parse(match[1])
            orderItems = parsed.map((p: any) => ({
              product_id: p.productId,
              quantity_ordered: Number(p.quantity) || 1,
              unit_cost: Number(p.unitCost) || 0,
            }))
          } catch {}
        }
      }

      if (orderItems && orderItems.length > 0) {
        for (const it of orderItems) {
          const qty = Number(it.quantity_ordered || 0)
          const supplierCost = Number(it.unit_cost || 0)
          if (qty <= 0 || !it.product_id) continue

          // 1) Consultar stock actual de esta fragancia en la sucursal de recepción
          const { data: invRow } = await admin
            .from('inventory')
            .select('quantity')
            .eq('product_id', it.product_id)
            .eq('store_id', order.store_id)
            .maybeSingle()

          const previousStock = Math.max(0, Number(invRow?.quantity || 0))

          // 2) Consultar costo unitario registrado previamente
          const { data: costRow } = await admin
            .from('product_costs')
            .select('unit_cost')
            .eq('product_id', it.product_id)
            .maybeSingle()

          const previousCost = Number(costRow?.unit_cost || 0)

          // 3) Consultar precio de venta PVP registrado previamente
          const { data: prodRow } = await admin
            .from('products')
            .select('id, name, price')
            .eq('id', it.product_id)
            .maybeSingle()

          const previousPrice = Number(prodRow?.price || 0)

          // 4) ECUACIÓN DE COSTO PROMEDIO PONDERADO INDIVIDUAL:
          //    (Stock_Actual * Costo_Anterior + Nuevas_Unidades * Costo_Nuevo) / (Stock_Actual + Nuevas_Unidades)
          let weightedCost = supplierCost
          if (previousStock > 0 && previousCost > 0 && supplierCost > 0) {
            weightedCost = Math.round(
              (previousStock * previousCost + qty * supplierCost) / (previousStock + qty)
            )
          } else if (supplierCost > 0) {
            weightedCost = Math.round(supplierCost)
          } else if (previousCost > 0) {
            weightedCost = previousCost
          }

          // 5) DETERMINAR MARGEN PORCENTUAL PREVIO DEL PRODUCTO
          let marginRatio = 0.5 // Default 50% si no tenía costo previo
          if (previousCost > 0 && previousPrice > previousCost) {
            marginRatio = (previousPrice - previousCost) / previousCost
          } else if (supplierCost > 0 && previousPrice > supplierCost) {
            marginRatio = (previousPrice - supplierCost) / supplierCost
          }

          // 6) NUEVO PRECIO DE VENTA (PVP) CALCULADO
          let newSellingPrice = previousPrice
          if (weightedCost > 0) {
            newSellingPrice = Math.round(weightedCost * (1 + marginRatio))
          }

          // 7) ACTUALIZAR COSTO PROMEDIO EN PRODUCT_COSTS
          if (weightedCost > 0) {
            await admin.from('product_costs').upsert(
              { product_id: it.product_id, unit_cost: weightedCost },
              { onConflict: 'product_id' }
            )
          }

          // 8) ACTUALIZAR PVP EN PRODUCTS
          if (newSellingPrice > 0 && newSellingPrice !== previousPrice) {
            await admin.from('products').update({ price: newSellingPrice }).eq('id', it.product_id)
          }

          // 9) INGRESAR EXISTENCIAS FÍSICAS A INVENTORY
          await admin.rpc('adjust_inventory', {
            p_product: it.product_id,
            p_store: order.store_id,
            p_delta: qty,
            p_reason: 'restock',
            p_note: `Recepción Orden #${order.order_number} (+${qty} uds. Costo prom: RD$ ${weightedCost}, Nuevo PVP: RD$ ${newSellingPrice})`,
          })

          updatedProductsSummary.push({
            productId: it.product_id,
            name: prodRow?.name || 'Fragancia',
            quantity: qty,
            previousStock,
            previousCost,
            supplierUnitCost: supplierCost,
            weightedCost,
            previousPrice,
            newPrice: newSellingPrice,
          })
        }
      }
    } catch (invErr) {
      console.warn('Aviso procesando inventario y costos de orden de compra:', invErr)
    }

    return { success: true, order, updatedProducts: updatedProductsSummary }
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
    // C-05: solo personal del tenant; la empresa la resuelve la sesión.
    // (Se elimina además el DELETE de proveedores VERIF QA3/QA4 que se
    // ejecutaba en cada llamada a esta acción de lectura.)
    const auth = await requireTenantRole(['admin', 'manager'], params?.companyId)
    const admin = getAdminClient()
    const userClient = createSupabaseServer()

    // 1. Cargar proveedores
    // Hotfix Etapa 2: NULL legacy = empresa principal (ver companyScopeOr).
    const companyScope = companyScopeOr(auth.companyId)
    let suppliersQuery = admin.from('suppliers').select('*').order('name')
    if (companyScope) suppliersQuery = suppliersQuery.or(companyScope)
    else suppliersQuery = suppliersQuery.eq('company_id', auth.companyId)

    let { data: suppliers, error: supErr } = await suppliersQuery
    if (supErr) {
      let userSupQuery = userClient.from('suppliers').select('*').order('name')
      if (companyScope) userSupQuery = userSupQuery.or(companyScope)
      else userSupQuery = userSupQuery.eq('company_id', auth.companyId)
      const userSup = await userSupQuery
      suppliers = userSup.data || []
    }

    // 2. Cargar catálogo de productos, costos e inventario para el selector interactivo
    let productsQuery = admin.from('products').select('id, name, sku, brand, price').eq('active', true).order('name')
    if (companyScope) productsQuery = productsQuery.or(companyScope)
    else productsQuery = productsQuery.eq('company_id', auth.companyId)
    const [prodsRes, costsRes, invRes] = await Promise.all([
      productsQuery,
      admin.from('product_costs').select('product_id, unit_cost'),
      params?.storeId
        ? admin.from('inventory').select('product_id, quantity').eq('store_id', params.storeId)
        : admin.from('inventory').select('product_id, quantity'),
    ])

    const costMap = new Map(((costsRes.data || []) as any[]).map((c) => [c.product_id, Number(c.unit_cost || 0)]))
    const stockMap = new Map<string, number>()
    for (const row of (invRes.data || []) as any[]) {
      stockMap.set(row.product_id, (stockMap.get(row.product_id) || 0) + Number(row.quantity || 0))
    }

    const catalogProducts = ((prodsRes.data || []) as any[]).map((p) => {
      const currentCost = costMap.get(p.id) || Math.round(Number(p.price || 0) * 0.65)
      const currentPrice = Number(p.price || 0)
      const marginPct = currentCost > 0 ? Math.round(((currentPrice - currentCost) / currentCost) * 100) : 50
      return {
        ...p,
        suggestedCost: currentCost,
        currentCost,
        marginPct,
        stock: stockMap.get(p.id) || 0,
      }
    })

    // 3. Cargar órdenes de compra con items asociados
    let ordersQuery = admin
      .from('purchase_orders')
      .select('*, supplier:suppliers(*), items:purchase_order_items(*, product:products(id, name, sku, brand, price))')
      .order('created_at', { ascending: false })
    if (companyScope) ordersQuery = ordersQuery.or(companyScope)
    else ordersQuery = ordersQuery.eq('company_id', auth.companyId)

    let { data: rawOrders, error: ordErr } = await ordersQuery

    if (ordErr) {
      let userOrdQuery = userClient
        .from('purchase_orders')
        .select('*, supplier:suppliers(*)')
        .order('created_at', { ascending: false })
      if (companyScope) userOrdQuery = userOrdQuery.or(companyScope)
      else userOrdQuery = userOrdQuery.eq('company_id', auth.companyId)
      const userOrd = await userOrdQuery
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
    const admin = getAdminClient()

    // C-06: la empresa del registro manda
    const { data: supplier, error: fetchErr } = await admin
      .from('suppliers')
      .select('company_id')
      .eq('id', supplierId)
      .maybeSingle()

    if (fetchErr || !supplier) {
      return { success: false, error: 'Proveedor no encontrado' }
    }

    const auth = await requireTenantRole(['admin', 'manager', 'employee'], supplier.company_id)
    if (!supplier.company_id && !auth.isSuperAdmin) {
      return { success: false, error: 'No autorizado: proveedor sin empresa asignada' }
    }

    // Desasociar órdenes de compra y cuentas por pagar asociadas a este suplidor para evitar error de clave foránea
    try {
      await admin.from('purchase_orders').update({ supplier_id: null }).eq('supplier_id', supplierId)
      await admin.from('accounts_payable').update({ supplier_id: null }).eq('supplier_id', supplierId)
    } catch (e: any) {
      console.warn('Aviso desasociando dependencias de suplidor:', e?.message)
    }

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
    const admin = getAdminClient()

    // C-06: la empresa del registro manda
    const { data: order, error: fetchErr } = await admin
      .from('purchase_orders')
      .select('company_id')
      .eq('id', orderId)
      .maybeSingle()

    if (fetchErr || !order) {
      return { success: false, error: 'Orden de compra no encontrada' }
    }

    const auth = await requireTenantRole(['admin', 'manager', 'employee'], order.company_id)
    if (!order.company_id && !auth.isSuperAdmin) {
      return { success: false, error: 'No autorizado: orden sin empresa asignada' }
    }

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

