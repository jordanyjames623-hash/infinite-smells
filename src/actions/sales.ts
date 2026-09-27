'use server'

import { getAdminClient } from '@/lib/supabase/admin'
import { createSupabaseServer } from '@/lib/supabase/server'

export interface FlashSaleInput {
  storeId: string
  productId?: string | null
  productName: string
  sku?: string | null
  quantity?: number
  investmentAmount: number
  saleAmount: number
  customerId?: string | null
  customerName?: string | null
  customerPhone?: string | null
  paymentMethod: string
  notes?: string | null
}

export async function createFlashSaleOrder(params: FlashSaleInput) {
  try {
    // 1. Verificación de seguridad de sesión en el servidor (solo personal activo)
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) {
      return { success: false, error: 'No autorizado: Debes iniciar sesión como personal' }
    }

    const admin = getAdminClient()

    // 2. Verificar que la cuenta esté activa y tenga rol autorizado
    const { data: profile } = await admin
      .from('profiles')
      .select('id, role, active')
      .eq('id', user.id)
      .maybeSingle()

    if (!profile || !profile.active) {
      return { success: false, error: 'Acceso denegado: Tu cuenta no tiene permisos para crear ventas' }
    }

    const isStaff = ['admin', 'manager', 'employee'].includes(profile.role)
    if (!isStaff) {
      return { success: false, error: 'Rol no autorizado para generar ventas' }
    }

    if (!params.storeId) {
      return { success: false, error: 'Selecciona un punto de venta válido' }
    }

    // Si es empleado, verificar asignación formal al punto de venta
    if (profile.role === 'employee') {
      const { data: link } = await admin
        .from('store_users')
        .select('store_id')
        .eq('user_id', user.id)
        .eq('store_id', params.storeId)
        .maybeSingle()

      if (!link) {
        return { success: false, error: 'No tienes asignado este punto de venta' }
      }
    }

    // 3. Validaciones de negocio
    const qty = Math.max(1, Number(params.quantity) || 1)
    const total = Number(params.saleAmount)
    const investment = Number(params.investmentAmount) || 0
    const profit = total - investment

    if (total <= 0) {
      return { success: false, error: 'El monto de venta debe ser mayor a 0' }
    }

    const machineTag = `[VENTA_FLASH:inv=${investment}:sale=${total}:profit=${profit}]`
    const humanTag = `[VENTA_FLASH] Inversión: RD$${investment.toLocaleString('es-DO')} | Venta: RD$${total.toLocaleString('es-DO')} | Ganancia: RD$${profit.toLocaleString('es-DO')}`
    const fullNotes = [params.notes?.trim(), machineTag, humanTag].filter(Boolean).join(' · ')

    // 4. Insertar orden formal sin alterar inventario (stock_committed: false)
    const { data: order, error: orderErr } = await admin
      .from('orders')
      .insert({
        source: 'pos',
        store_id: params.storeId,
        customer_id: params.customerId || null,
        customer_name: params.customerName?.trim() || 'Cliente Venta Rápida',
        customer_phone: params.customerPhone?.trim() || null,
        delivery_method: 'pickup',
        status: 'delivered',
        stock_committed: false,
        payment_method: params.paymentMethod || 'efectivo',
        subtotal: total,
        discount_percent: 0,
        discount_fixed: 0,
        discount_amount: 0,
        shipping: 0,
        total: total,
        notes: fullNotes,
        created_by: user.id, // Auditoría y trazabilidad
      })
      .select('id, order_number, total, customer_name, customer_phone')
      .single()

    if (orderErr || !order) {
      console.error('Error insertando orden flash en Supabase:', orderErr)
      return { success: false, error: orderErr?.message || 'Error al guardar la venta flash' }
    }

    // 5. Insertar línea en order_items con los detalles del producto para la factura
    const unitPrice = total / qty
    const { error: itemErr } = await admin.from('order_items').insert({
      order_id: order.id,
      product_id: params.productId || null,
      product_name: params.productName,
      sku: params.sku || null,
      quantity: qty,
      unit_price: unitPrice,
    })

    if (itemErr) {
      console.warn('Aviso: no se pudo insertar order_item flash:', itemErr.message)
    }

    try {
      await admin.from('order_status_history').insert({
        order_id: order.id,
        status: 'delivered',
      })
    } catch {
      // Ignorar si la tabla no está disponible
    }

    return {
      success: true,
      order: {
        id: order.id,
        order_number: order.order_number,
        total: order.total,
        customer_name: order.customer_name,
        customer_phone: order.customer_phone,
      },
    }
  } catch (err: any) {
    console.error('Excepción en createFlashSaleOrder:', err)
    return { success: false, error: err?.message || 'Error inesperado' }
  }
}

export interface ExpenseInput {
  storeId: string
  concept: string
  category: string
  amount: number
  paymentMethod: string
  beneficiary?: string | null
  reference?: string | null
  notes?: string | null
}

export async function createExpenseRecord(params: ExpenseInput) {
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
      .select('id, role, active')
      .eq('id', user.id)
      .maybeSingle()

    if (!profile || !profile.active) {
      return { success: false, error: 'Acceso denegado: Tu cuenta no tiene permisos para registrar gastos' }
    }

    const isStaff = ['admin', 'manager', 'employee'].includes(profile.role)
    if (!isStaff) {
      return { success: false, error: 'Rol no autorizado para registrar gastos' }
    }

    if (!params.storeId) {
      return { success: false, error: 'Selecciona un punto de venta válido' }
    }

    if (profile.role === 'employee') {
      const { data: link } = await admin
        .from('store_users')
        .select('store_id')
        .eq('user_id', user.id)
        .eq('store_id', params.storeId)
        .maybeSingle()

      if (!link) {
        return { success: false, error: 'No tienes asignado este punto de venta' }
      }
    }

    const amount = Number(params.amount) || 0
    if (amount <= 0) {
      return { success: false, error: 'El monto del gasto debe ser mayor a 0' }
    }

    const cleanConcept = (params.concept || '').trim()
    if (!cleanConcept) {
      return { success: false, error: 'El concepto o descripción del gasto es obligatorio' }
    }

    const category = (params.category || 'General').trim()
    const beneficiary = (params.beneficiary || '').trim()
    const reference = (params.reference || '').trim()
    const extraNotes = (params.notes || '').trim()

    // 1. Intento de inserción en tabla expenses si existiera
    try {
      const { data: expRow, error: expErr } = await admin
        .from('expenses')
        .insert({
          store_id: params.storeId,
          concept: cleanConcept,
          category,
          amount,
          payment_method: params.paymentMethod || 'efectivo',
          beneficiary: beneficiary || null,
          reference: reference || null,
          notes: extraNotes || null,
          created_by: user.id,
        })
        .select()
        .maybeSingle()

      if (!expErr && expRow) {
        return {
          success: true,
          expense: {
            id: expRow.id,
            concept: cleanConcept,
            category,
            amount,
            beneficiary,
          },
        }
      }
    } catch {
      // Ignorar si no existe tabla expenses en Postgres
    }

    // 2. Registro seguro y compatible en orders (auditoría sin alterar ventas globales)
    const machineTag = `[GASTO:amount=${amount}:category=${category}]`
    const humanTag = `[GASTO] Concepto: ${cleanConcept} | Cat: ${category} | Monto: RD$${amount.toLocaleString('es-DO')}${beneficiary ? ` | Proveedor: ${beneficiary}` : ''}${reference ? ` | Ref: ${reference}` : ''}`
    const fullNotes = [extraNotes, machineTag, humanTag].filter(Boolean).join(' · ')

    const { data: order, error: orderErr } = await admin
      .from('orders')
      .insert({
        source: 'pos',
        store_id: params.storeId,
        customer_name: beneficiary || `Gasto: ${category}`,
        customer_phone: null,
        delivery_method: 'pickup',
        status: 'delivered',
        stock_committed: false,
        payment_method: params.paymentMethod || 'efectivo',
        subtotal: 0,
        discount_percent: 0,
        discount_fixed: 0,
        discount_amount: 0,
        shipping: 0,
        total: 0, // 0 para no alterar las métricas de ingresos
        notes: fullNotes,
        created_by: user.id,
      })
      .select('id, order_number, total, customer_name')
      .single()

    if (orderErr || !order) {
      console.error('Error insertando orden de gasto en Supabase:', orderErr)
      return { success: false, error: orderErr?.message || 'Error al guardar el gasto' }
    }

    await admin.from('order_items').insert({
      order_id: order.id,
      product_name: `[GASTO: ${category}] ${cleanConcept}`,
      quantity: 1,
      unit_price: amount,
    })

    return {
      success: true,
      expense: {
        id: order.id,
        order_number: order.order_number,
        concept: cleanConcept,
        category,
        amount,
        beneficiary,
      },
    }
  } catch (err: any) {
    console.error('Excepción en createExpenseRecord:', err)
    return { success: false, error: err?.message || 'Error inesperado al registrar el gasto' }
  }
}

export interface QuotationItemInput {
  productId?: string | null
  name: string
  sku?: string | null
  price: number
  quantity: number
}

export interface QuotationInput {
  storeId: string
  customerId?: string | null
  customerName?: string | null
  customerPhone?: string | null
  items: QuotationItemInput[]
  discountAmount?: number
  notes?: string | null
}

export async function createQuotationOrder(params: QuotationInput) {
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
      .select('id, role, active')
      .eq('id', user.id)
      .maybeSingle()

    if (!profile || !profile.active) {
      return { success: false, error: 'Acceso denegado: Tu cuenta no tiene permisos para crear cotizaciones' }
    }

    if (!params.storeId) {
      return { success: false, error: 'Selecciona un punto de venta válido' }
    }

    if (!params.items || params.items.length === 0) {
      return { success: false, error: 'Agrega al menos un producto a la cotización' }
    }

    const subtotal = params.items.reduce((acc, it) => acc + (Number(it.price) || 0) * (Number(it.quantity) || 1), 0)
    const discount = Math.max(0, Number(params.discountAmount) || 0)
    const total = Math.max(0, subtotal - discount)

    if (total <= 0) {
      return { success: false, error: 'El monto total de la cotización debe ser mayor a 0' }
    }

    const machineTag = `[COTIZACION:valid_days=7:total=${total}:subtotal=${subtotal}:discount=${discount}]`
    const humanTag = `[COTIZACIÓN] Válido por 7 días · Los precios pueden variar · No reserva inventario`
    const fullNotes = [params.notes?.trim(), machineTag, humanTag].filter(Boolean).join(' · ')

    // Insertar orden como cotización (stock_committed: false para NO descontar ni reservar stock)
    const { data: order, error: orderErr } = await admin
      .from('orders')
      .insert({
        source: 'pos',
        store_id: params.storeId,
        customer_id: params.customerId || null,
        customer_name: params.customerName?.trim() || 'Cliente Cotización',
        customer_phone: params.customerPhone?.trim() || null,
        delivery_method: 'pickup',
        status: 'pending',
        stock_committed: false, // NO RESERVA NI AFECTA INVENTARIO
        payment_method: 'cotizacion',
        subtotal: subtotal,
        discount_percent: 0,
        discount_fixed: discount,
        discount_amount: discount,
        shipping: 0,
        total: total,
        notes: fullNotes,
        created_by: user.id,
      })
      .select('id, order_number, total, subtotal, discount_amount, customer_name, customer_phone, created_at, notes')
      .single()

    if (orderErr || !order) {
      console.error('Error insertando cotización en Supabase:', orderErr)
      return { success: false, error: orderErr?.message || 'Error al guardar la cotización' }
    }

    const itemsPayload = params.items.map((it) => ({
      order_id: order.id,
      product_id: it.productId || null,
      product_name: it.name,
      sku: it.sku || null,
      quantity: Math.max(1, Number(it.quantity) || 1),
      unit_price: Number(it.price) || 0,
    }))

    const { error: itemsErr } = await admin.from('order_items').insert(itemsPayload)
    if (itemsErr) {
      console.warn('Aviso: error insertando items de cotización:', itemsErr.message)
    }

    return {
      success: true,
      quotation: {
        id: order.id,
        order_number: order.order_number,
        total: order.total,
        subtotal: order.subtotal,
        discount_amount: order.discount_amount,
        customer_name: order.customer_name,
        customer_phone: order.customer_phone,
        created_at: order.created_at,
        notes: order.notes,
        items: params.items,
      },
    }
  } catch (err: any) {
    console.error('Excepción en createQuotationOrder:', err)
    return { success: false, error: err?.message || 'Error inesperado al crear cotización' }
  }
}


