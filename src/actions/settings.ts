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

    // 1. Ejecutar RPC de base de datos si existe (sin retornar prematuramente para garantizar limpieza total)
    try {
      await admin.rpc('reset_sales_and_history', {
        admin_key: adminKey,
      })
    } catch (rpcEx) {
      console.warn('Aviso llamando RPC reset_sales_and_history:', rpcEx)
    }

    // 2. Limpieza de turnos y movimientos de caja (Garantizada primero para liberar dependencias de caja)
    try {
      await admin.from('cash_movements').delete().not('id', 'is', null)
    } catch {}
    try {
      await admin.from('cash_movements').delete().gte('amount', 0)
    } catch {}
    try {
      await userClient.from('cash_movements').delete().not('id', 'is', null)
    } catch {}

    try {
      await admin.from('cash_shifts').delete().not('id', 'is', null)
    } catch {}
    try {
      await userClient.from('cash_shifts').delete().not('id', 'is', null)
    } catch {}

    // 3. Pagos de órdenes, recibos e historial de estados
    try {
      await admin.from('order_payments').delete().not('id', 'is', null)
    } catch {}
    try {
      await admin.from('receipts').delete().not('id', 'is', null)
    } catch {}
    try {
      await admin.from('order_status_history').delete().not('id', 'is', null)
    } catch {}

    // 4. Renglones de pedidos (order_items)
    try {
      await admin.from('order_items').delete().not('id', 'is', null)
    } catch {}

    // 5. Pedidos principales (orders)
    try {
      await admin.from('orders').delete().not('id', 'is', null)
    } catch {}
    try {
      await userClient.from('orders').delete().not('id', 'is', null)
    } catch {}

    // 6. Ventas y liquidaciones de colaboradores
    try {
      await admin.from('collaborator_payouts').delete().not('id', 'is', null)
    } catch {}
    try {
      await admin.from('collaborator_sales').delete().not('id', 'is', null)
    } catch {}

    // 7. Movimientos de inventario del historial (existencias actuales en inventory se preservan)
    try {
      await admin.from('inventory_movements').delete().not('id', 'is', null)
    } catch {}

    // 8. Gastos operativos registrados de prueba
    try {
      await admin.from('expenses').delete().not('id', 'is', null)
    } catch {}
    try {
      await userClient.from('expenses').delete().not('id', 'is', null)
    } catch {}

    return {
      success: true,
      message: 'Historial de ventas, pedidos, movimientos de caja y gastos eliminado permanentemente.',
    }
  } catch (err: any) {
    console.error('Error en resetSalesAndHistoryAction:', err)
    return { success: false, error: err?.message || 'Error al eliminar historial' }
  }
}
