'use server'

import { getAdminClient } from '@/lib/supabase/admin'
import { createSupabaseServer } from '@/lib/supabase/server'

export interface SaveSettingsInput {
  businessName: string
  whatsappNumber: string
  shippingFeeDelivery: number
  shippingFeeSfm: number
  shippingFeeOtherCity: number
}

export async function saveSettingsAction(params: SaveSettingsInput) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) {
      return { success: false, error: 'No autorizado' }
    }

    const admin = getAdminClient()

    const deliveryFee = Math.max(0, Number(params.shippingFeeDelivery) || 0)
    const sfmFee = Math.max(0, Number(params.shippingFeeSfm) || 0)
    const otherCityFee = Math.max(0, Number(params.shippingFeeOtherCity) || 0)

    const payload = [
      { key: 'business_name', value: params.businessName.trim() || 'Infinite Smells', is_public: true },
      { key: 'whatsapp_number', value: params.whatsappNumber.trim(), is_public: true },
      { key: 'shipping_fee', value: deliveryFee, is_public: true },
      { key: 'shipping_fee_delivery', value: deliveryFee, is_public: true },
      { key: 'shipping_fee_sfm', value: sfmFee, is_public: true },
      { key: 'shipping_fee_other_city', value: otherCityFee, is_public: true },
    ]

    let { error } = await admin.from('settings').upsert(payload, { onConflict: 'key' })
    if (error) {
      const userRes = await userClient.from('settings').upsert(payload, { onConflict: 'key' })
      error = userRes.error
    }

    if (error) {
      return { success: false, error: error.message }
    }

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al guardar configuración' }
  }
}

/**
 * Borrado seguro y total de historial de ventas, pedidos, movimientos de caja
 * e inventario sin afectar catálogo de productos, existencias ni clientes.
 */
export async function resetSalesAndHistoryAction(adminKey: string) {
  try {
    if (!adminKey || adminKey.trim() !== 'James161423') {
      return { success: false, error: 'Contraseña de autorización incorrecta. Acción denegada.' }
    }

    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) {
      return { success: false, error: 'No autorizado: Debes iniciar sesión como administrador' }
    }

    const admin = getAdminClient()

    // 1. Intentar primero ejecutar la función RPC oficial en Supabase si existe
    try {
      const { error: rpcErr } = await admin.rpc('reset_sales_and_history', {
        admin_key: adminKey,
      })
      if (!rpcErr) {
        return { success: true, message: 'Historial de ventas, pedidos y movimientos reseteado exitosamente.' }
      }
      console.warn('Aviso: RPC reset_sales_and_history no disponible o falló:', rpcErr.message)
    } catch (rpcEx) {
      console.warn('Excepción llamando RPC reset_sales_and_history:', rpcEx)
    }

    // 2. Fallback de borrado en cascada en orden estricto de dependencias (para no violar FKs)
    // A. Pagos de órdenes y recibos
    await admin.from('order_payments').delete().neq('id', '00000000-0000-0000-0000-000000000000')
    await admin.from('receipts').delete().neq('id', '00000000-0000-0000-0000-000000000000')
    await admin.from('order_status_history').delete().neq('id', '00000000-0000-0000-0000-000000000000')

    // B. Renglones de pedidos (order_items)
    await admin.from('order_items').delete().neq('id', '00000000-0000-0000-0000-000000000000')

    // C. Pedidos principales (orders)
    await admin.from('orders').delete().neq('id', '00000000-0000-0000-0000-000000000000')

    // D. Ventas y liquidaciones de colaboradores
    await admin.from('collaborator_payouts').delete().neq('id', '00000000-0000-0000-0000-000000000000')
    await admin.from('collaborator_sales').delete().neq('id', '00000000-0000-0000-0000-000000000000')

    // E. Movimientos de inventario del historial (las existencias en 'inventory' se preservan)
    await admin.from('inventory_movements').delete().neq('id', '00000000-0000-0000-0000-000000000000')

    // F. Turnos y movimientos de caja
    await admin.from('cash_movements').delete().neq('id', '00000000-0000-0000-0000-000000000000')
    await admin.from('cash_shifts').delete().neq('id', '00000000-0000-0000-0000-000000000000')

    return {
      success: true,
      message: 'Historial de ventas, pedidos y movimientos eliminado permanentemente con éxito.',
    }
  } catch (err: any) {
    console.error('Error en resetSalesAndHistoryAction:', err)
    return { success: false, error: err?.message || 'Error al eliminar historial' }
  }
}
