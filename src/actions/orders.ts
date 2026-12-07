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

    // 3.5. Cancelar por la vía RPC exitosa NO devuelve stock por sí sola (la devolución
    // solo existía en el fallback). Si el pedido tenía stock descontado ANTES de la
    // transición y pasa a cancelado, devolverlo aquí y marcar stock_committed=false.
    // La decisión usa el estado PREVIO, no una relectura posterior: la RPC puede dejar
    // stock_committed=false sin haber devuelto las unidades, y releer habría saltado
    // la devolución (eso fue lo que dejó el stock en 2 tras cancelar la #32).
    if (
      rpcSuccess &&
      nextStatus === 'cancelled' &&
      previousStatus !== 'pending' &&
      previousStatus !== 'cancelled' &&
      order.stock_committed !== false
    ) {
      for (const item of order.order_items || []) {
        if (item.product_id) {
          try {
            await admin.rpc('adjust_inventory', {
              p_product: item.product_id,
              p_store: order.store_id,
              p_delta: Math.abs(Number(item.quantity) || 1),
              p_reason: 'return',
              p_note: `Cancelación/Devolución Pedido #${order.order_number}`,
            })
          } catch (e) {
            console.warn('Devolución de inventario en cancelación falló:', e)
          }
        }
      }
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
        order.stock_committed !== false &&
        (nextStatus === 'cancelled' || nextStatus === 'pending')
      ) {
        // Devolver inventario si se cancela o regresa a pendiente
        for (const item of order.order_items || []) {
          if (item.product_id) {
            try {
              await admin.rpc('adjust_inventory', {
                p_product: item.product_id,
                p_store: order.store_id,
                p_delta: Math.abs(Number(item.quantity) || 1),
                p_reason: 'return',
                p_note: `Cancelación/Devolución Pedido #${order.order_number}`,
              })
            } catch (e) {
              console.warn('Fallback return inventory falló:', e)
            }
          }
        }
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
