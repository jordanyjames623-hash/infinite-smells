'use server'

import { getAdminClient } from '@/lib/supabase/admin'
import { createSupabaseServer } from '@/lib/supabase/server'
import { registerCommission } from '@/actions/checkout'
import { activateRegistrationForOrderAction } from '@/actions/collaboratorRegistration'
import { registrarAuditoria } from '@/actions/audit'
import type { OrderStatus } from '@/lib/types'
import { verifyServerTenantAccess } from '@/lib/serverAuth'

export interface UpdateOrderStatusParams {
  orderId: string
  nextStatus: OrderStatus
  fulfillStoreId?: string | null
}

// Restaurar stock al cancelar (o reactivar a pendiente) un pedido que ya
// tenía stock descontado. Patrón copiado de sales.ts (updateSaleRecord /
// deleteSaleRecord): RPC con userClient (lleva JWT, is_manager_up() pasa) ->
// RPC con admin -> escritura directa en inventory + movimiento. La RPC
// adjust_inventory rechaza hoy los motivos 'return'/'order_cancel'/'sale'
// (A-07: solo acepta 'restock'/'adjustment'), así que el paso directo es el
// que garantiza la devolución sin depender del SQL pendiente.
async function restoreStockForCancelledOrder(
  admin: any,
  userClient: any,
  order: {
    id: string
    order_number: number
    store_id: string
    order_items?: { product_id: string | null; quantity: number; product_name?: string | null }[]
  },
): Promise<void> {
  for (const item of order.order_items || []) {
    if (!item.product_id) continue
    const qtyToRestore = Math.abs(Number(item.quantity) || 1)
    const noteText = `Cancelación/Devolución Pedido #${order.order_number}: ${item.product_name || ''}`.trim()
    let restored = false

    // 1. RPC oficial con userClient (JWT de la sesión: is_manager_up() pasa)
    try {
      const { error: rpcErr } = await userClient.rpc('adjust_inventory', {
        p_product: item.product_id,
        p_store: order.store_id,
        p_delta: qtyToRestore,
        p_reason: 'order_cancel',
        p_note: noteText,
      })
      if (!rpcErr) restored = true
    } catch {}

    // 2. RPC con admin
    if (!restored) {
      try {
        const { error: rpcAdminErr } = await admin.rpc('adjust_inventory', {
          p_product: item.product_id,
          p_store: order.store_id,
          p_delta: qtyToRestore,
          p_reason: 'order_cancel',
          p_note: noteText,
        })
        if (!rpcAdminErr) restored = true
      } catch {}
    }

    // 3. Escritura directa en inventory + movimiento (no depende de la RPC)
    if (!restored) {
      try {
        let invRows: { product_id: string; store_id: string; quantity: number }[] = []
        const { data: uInv } = await userClient
          .from('inventory')
          .select('product_id, store_id, quantity')
          .eq('product_id', item.product_id)
        if (uInv && uInv.length > 0) invRows = uInv
        else {
          const { data: aInv } = await admin
            .from('inventory')
            .select('product_id, store_id, quantity')
            .eq('product_id', item.product_id)
          if (aInv) invRows = aInv
        }

        const targetRow = invRows.find((r) => r.store_id === order.store_id) || invRows[0]
        const targetStoreId = targetRow?.store_id || order.store_id

        if (targetStoreId) {
          const curQty = Number(targetRow?.quantity || 0)
          const nextQty = curQty + qtyToRestore
          const { error: uUpd } = await userClient
            .from('inventory')
            .update({ quantity: nextQty })
            .eq('product_id', item.product_id)
            .eq('store_id', targetStoreId)
          if (uUpd) {
            await admin
              .from('inventory')
              .update({ quantity: nextQty })
              .eq('product_id', item.product_id)
              .eq('store_id', targetStoreId)
          }
        } else if (order.store_id) {
          await admin.from('inventory').upsert(
            { product_id: item.product_id, store_id: order.store_id, quantity: qtyToRestore },
            { onConflict: 'product_id,store_id' },
          )
        }

        if (targetStoreId) {
          const movePayload = {
            store_id: targetStoreId,
            product_id: item.product_id,
            delta: qtyToRestore,
            reason: 'order_cancel',
            note: noteText,
          }
          // El cliente de Supabase devuelve el error en { error } en vez de
          // lanzarlo: el try/catch no rescata el fallo de RLS (la tabla no
          // tiene política de INSERT) y el respaldo al admin nunca corría.
          // Revisar el error devuelto y reintentar por admin (#234b).
          const { error: mErr } = await userClient
            .from('inventory_movements')
            .insert(movePayload)
          if (mErr) {
            await admin.from('inventory_movements').insert(movePayload)
          }
        }
        restored = true
      } catch (e) {
        console.warn('Devolución de inventario en cancelación falló:', e)
      }
    }
  }
}

export async function updateOrderStatusAction({
  orderId,
  nextStatus,
  fulfillStoreId,
}: UpdateOrderStatusParams) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) {
      return { success: false, error: 'No autorizado: Debes iniciar sesión como personal' }
    }

    const admin = getAdminClient()

    // 1. Obtener datos actuales del pedido
    const { data: order, error: orderErr } = await admin
      .from('orders')
      .select('*, order_items(*)')
      .eq('id', orderId)
      .maybeSingle()

    if (orderErr || !order) {
      return { success: false, error: 'Pedido no encontrado' }
    }

    // SEC-012: la empresa del registro manda. Solo personal con acceso a
    // esa empresa (o super-admin) puede mutarla; de otra empresa: no.
    const orderCompanyId = (order as any).company_id as string | null
    const tenantAuth = await verifyServerTenantAccess(orderCompanyId)
    if (!tenantAuth.authorized || (!orderCompanyId && !tenantAuth.isSuperAdmin)) {
      return { success: false, error: 'No autorizado' }
    }

    const previousStatus = order.status as OrderStatus
    const targetStore = fulfillStoreId || order.store_id

    // 2. Si el pedido estaba pendiente y pasa a un estado operativo (preparando, enviado, entregado),
    // tramitar comisiones de colaboradores si las tiene
    if (
      previousStatus === 'pending' &&
      (nextStatus === 'preparing' || nextStatus === 'shipped' || nextStatus === 'delivered')
    ) {
      try {
        await registerCommission(order.id)
      } catch (err) {
        console.warn('Aviso: no se pudo auto-registrar comisión:', err)
      }

      try {
        await admin.rpc('confirm_collaborator_order', { p_order_id: order.id })
      } catch {
        // Ignorar si la función no aplica
      }
    }

    // 3. Manejo de inventario y transición mediante RPC set_order_status
    let rpcSuccess = false

    // Si estaba en pending y va hacia preparando, enviado o entregado:
    // La RPC de base de datos suele descontar inventario en el paso 'confirmed'.
    if (
      previousStatus === 'pending' &&
      !order.stock_committed &&
      (nextStatus === 'preparing' || nextStatus === 'shipped' || nextStatus === 'delivered')
    ) {
      // Primero confirmamos para descontar inventario en la BD
      const { error: confErr } = await admin.rpc('set_order_status', {
        p_order: order.id,
        p_status: 'confirmed',
        p_fulfill_store: targetStore !== order.store_id ? targetStore : null,
      })

      if (!confErr) {
        // Luego cambiamos al estado deseado (preparando, enviado o entregado)
        const { error: nextErr } = await admin.rpc('set_order_status', {
          p_order: order.id,
          p_status: nextStatus,
          p_fulfill_store: null,
        })
        if (!nextErr) {
          rpcSuccess = true
        }
      }
    } else {
      // Transición directa
      const { error: directErr } = await admin.rpc('set_order_status', {
        p_order: order.id,
        p_status: nextStatus,
        p_fulfill_store: targetStore !== order.store_id ? targetStore : null,
      })
      if (!directErr) {
        rpcSuccess = true
      }
    }

    // 3.5. Cancelar por la vía RPC exitosa NO devuelve stock por sí sola.
    // La devolución se decide SOLO por el estado PREVIO (confirmed /
    // preparing / shipped / delivered tenían stock descontado; pending no, y
    // cancelled no se vuelve a cancelar). NO se lee stock_committed para
    // decidir: la v2 lo leía y la devolución fallaba igual dentro, porque
    // adjust_inventory rechaza el motivo 'return' (A-07) y no había plan B.
    // restoreStockForCancelledOrder usa el patrón de sales.ts (RPC con
    // userClient -> RPC con admin -> escritura directa) para que la
    // devolución no dependa de la RPC.
    if (
      rpcSuccess &&
      nextStatus === 'cancelled' &&
      previousStatus !== 'pending' &&
      previousStatus !== 'cancelled'
    ) {
      await restoreStockForCancelledOrder(admin, userClient, order)
      await admin
        .from('orders')
        .update({ stock_committed: false })
        .eq('id', order.id)
    }

    // 4. Si la RPC falló o no aplicó (por ejemplo, transiciones libres entre los 5 estados),
    // aplicar fallback directo y seguro en base de datos garantizando integridad de inventario y estado
    if (!rpcSuccess) {
      // Si el pedido no tenía stock descontado y entra a preparación/envío/entrega:
      if (
        !order.stock_committed &&
        (nextStatus === 'preparing' || nextStatus === 'shipped' || nextStatus === 'delivered')
      ) {
        // Descontar inventario de cada item
        for (const item of order.order_items || []) {
          if (item.product_id) {
            try {
              await admin.rpc('adjust_inventory', {
                p_product: item.product_id,
                p_store: targetStore,
                p_delta: -Math.abs(Number(item.quantity) || 1),
                p_reason: 'sale',
                p_note: `Pedido #${order.order_number} (${nextStatus})`,
              })
            } catch (e) {
              console.warn('Fallback adjust_inventory falló:', e)
            }
          }
        }
        await admin
          .from('orders')
          .update({
            status: nextStatus,
            stock_committed: true,
            store_id: targetStore,
          })
          .eq('id', order.id)
      } else if (
        (nextStatus === 'cancelled' || nextStatus === 'pending') &&
        previousStatus !== 'pending' &&
        previousStatus !== 'cancelled'
      ) {
        // Devolver inventario si se cancela o regresa a pendiente.
        // Sin cambio de comportamiento en 'pending' (la reactivación sigue
        // devolviendo como hoy); solo cambia la puerta: estado previo en vez
        // de stock_committed, y la devolución usa el helper con plan B.
        await restoreStockForCancelledOrder(admin, userClient, order)
        await admin
          .from('orders')
          .update({
            status: nextStatus,
            stock_committed: false,
          })
          .eq('id', order.id)
      } else {
        // Cambio de estado sin alteración de inventario
        await admin
          .from('orders')
          .update({
            status: nextStatus,
          })
          .eq('id', order.id)
      }

      // Asentar en historial de estado
      try {
        await admin.from('order_status_history').insert({
          order_id: order.id,
          status: nextStatus,
        })
      } catch {
        // Ignorar si no está disponible
      }
    }

    // 5. Auto-registro de colaborador: si el pedido llegó a Entregado y
    // tiene una solicitud pendiente vinculada (marcador en notes o
    // teléfono + nombre), activar el código. Nunca rompe el cambio de
    // estado: cualquier fallo solo queda en el log y el admin puede activar
    // manual desde Solicitudes pendientes.
    if (nextStatus === 'delivered') {
      try {
        const act = await activateRegistrationForOrderAction(order.id)
        if (!act.success) {
          console.warn('Aviso: no se pudo activar auto-registro de colaborador:', act.error)
        }
      } catch (err) {
        console.warn('Aviso: error activando auto-registro de colaborador:', err)
      }
    }

    try {
      await registrarAuditoria({
        companyId: order.company_id,
        modulo: 'pedidos',
        accion: 'UPDATE',
        registro_id: order.id,
        detalle: {
          id: order.id,
          order_number: order.order_number,
          estado_anterior: previousStatus,
          estado_nuevo: nextStatus,
          cliente: order.customer_name,
        },
      })
    } catch {}

    return { success: true }
  } catch (err: any) {
    console.error('Error en updateOrderStatusAction:', err)
    return { success: false, error: err?.message || 'Error al actualizar estado del pedido' }
  }
}

/**
 * Elimina una cotización u orden en Supabase limpiando items de pedido y la orden
 */
export async function deleteOrderAction(orderId: string) {
  try {
    const admin = getAdminClient()
    const userClient = createSupabaseServer()

    // 0. Capturar orden antes de eliminar para auditoría
    const { data: orderToDelete } = await admin
      .from('orders')
      .select('id, order_number, customer_name, company_id')
      .eq('id', orderId)
      .maybeSingle()

    // SEC-010: solo personal con acceso activo a la empresa del pedido
    // (o super-admin) puede borrarlo. Sin sesión o de otra empresa: no.
    const {
      data: { user: deleteUser },
    } = await userClient.auth.getUser()
    if (!deleteUser) {
      return { success: false, error: 'No autorizado' }
    }
    if (!orderToDelete) {
      return { success: false, error: 'Pedido no encontrado' }
    }
    const { data: deleteProfile } = await admin
      .from('profiles')
      .select('active, is_super_admin')
      .eq('id', deleteUser.id)
      .maybeSingle()
    if (!(deleteProfile?.active && deleteProfile?.is_super_admin)) {
      const { data: deleteAccess } = await admin
        .from('user_company_access')
        .select('id')
        .eq('user_id', deleteUser.id)
        .eq('company_id', orderToDelete.company_id)
        .eq('active', true)
        .maybeSingle()
      if (!deleteAccess) {
        return { success: false, error: 'No autorizado' }
      }
    }

    // 1. Eliminar primero los items de la orden para evitar violaciones de clave foránea
    await admin.from('order_items').delete().eq('order_id', orderId)
    await userClient.from('order_items').delete().eq('order_id', orderId)

    // 2. Eliminar la orden
    let res = await admin.from('orders').delete().eq('id', orderId)
    if (res.error) {
      res = await userClient.from('orders').delete().eq('id', orderId)
    }

    if (res.error) {
      return { success: false, error: res.error.message }
    }

    if (orderToDelete) {
      try {
        await registrarAuditoria({
          companyId: orderToDelete.company_id,
          modulo: 'pedidos',
          accion: 'DELETE',
          registro_id: orderToDelete.id,
          detalle: {
            id: orderToDelete.id,
            order_number: orderToDelete.order_number,
            cliente: orderToDelete.customer_name,
          },
        })
      } catch {}
    }

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al eliminar cotización' }
  }
}
