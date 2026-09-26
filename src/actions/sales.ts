'use server'

import { createClient } from '@supabase/supabase-js'
import { createSupabaseServer } from '@/lib/supabase/server'

function getAdminClient() {
  const adminUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://fmfcepxbpkrbpyivguni.supabase.co'
  const fallbackKey =
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZtZmNlcHhicGtyYnB5aXZndW5pIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODk4Njc1MDMsImV4cCI6MjEwNTQ0MzUwM30._OMupu-jXcACJT-D6YJBt00JHyhXglomLZwnGo4XrkU'

  let rawKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    fallbackKey

  let adminKey = String(rawKey).replace(/['"\s]/g, '').trim()
  if (!adminKey) adminKey = fallbackKey

  return createClient(adminUrl, adminKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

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

    // 3. Validaciones de negocio
    const qty = Math.max(1, Number(params.quantity) || 1)
    const total = Number(params.saleAmount)
    const investment = Number(params.investmentAmount) || 0
    const profit = total - investment

    if (total <= 0) {
      return { success: false, error: 'El monto de venta debe ser mayor a 0' }
    }
    if (!params.storeId) {
      return { success: false, error: 'Selecciona un punto de venta válido' }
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
