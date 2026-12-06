'use server'

import { getAdminClient } from '@/lib/supabase/admin'
import { createSupabaseServer } from '@/lib/supabase/server'
import { checkCompanyPlanLimit, clearShellCache } from './saas'
import { verifyServerTenantAccess, requireTenantRole, companyScopeOr, PRINCIPAL_COMPANY_ID } from '@/lib/serverAuth'

export interface CreateStoreInput {
  companyId?: string | null
  name: string
  slug: string
  is_online?: boolean
  active?: boolean
}

export async function createStoreAction(input: CreateStoreInput) {
  try {
    const auth = await verifyServerTenantAccess(input.companyId)
    if (!auth.authorized || !auth.effectiveCompanyId) {
      return { success: false, error: auth.error || 'No autorizado para operar en esta empresa' }
    }

    const admin = getAdminClient()

    if (auth.role !== 'admin' && !auth.isSuperAdmin) {
      return { success: false, error: 'Solo los administradores pueden crear puntos de venta' }
    }

    // 2. Validar límite de sucursales según plan
    if (!auth.isSuperAdmin) {
      const limitCheck = await checkCompanyPlanLimit(auth.effectiveCompanyId, 'stores', 1)
      if (!limitCheck.allowed) {
        return { success: false, error: limitCheck.error }
      }
    }

    // 3. Crear sucursal
    const { data: store, error: insErr } = await admin
      .from('stores')
      .insert({
        company_id: auth.effectiveCompanyId,
        name: input.name.trim(),
        slug: input.slug.trim(),
        is_online: Boolean(input.is_online),
        active: input.active !== undefined ? Boolean(input.active) : true,
      })
      .select()
      .single()

    if (insErr) {
      return { success: false, error: insErr.message }
    }

    // Invalidar el caché del shell (45 s): si no, la lista de tiendas
    // sigue mostrando el estado anterior hasta que expire.
    await clearShellCache()

    return { success: true, store }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al crear punto de venta' }
  }
}

export interface DeleteStoreOptions {
  forceReassignToStoreId?: string
}

export async function deleteStoreAction(storeId: string, options?: DeleteStoreOptions) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) {
      return { success: false, error: 'No autorizado: Debes iniciar sesión' }
    }

    const admin = getAdminClient()

    // 1. Verificar perfil activo (el rol se verifica con requireTenantRole abajo)
    const { data: profile } = await admin
      .from('profiles')
      .select('id, role, active, default_company_id')
      .eq('id', user.id)
      .maybeSingle()

    if (!profile || !profile.active) {
      return { success: false, error: 'Acceso denegado' }
    }

    // 2. Obtener datos de la sucursal
    const { data: store, error: storeErr } = await admin
      .from('stores')
      .select('*')
      .eq('id', storeId)
      .maybeSingle()

    if (storeErr || !store) {
      return { success: false, error: 'Punto de venta no encontrado' }
    }

    // C-06 resto: rol admin por empresa (no el profile.role global) y
    // NULL legacy = principal. Lanza si no hay permiso; el catch exterior
    // lo devuelve como error visible.
    await requireTenantRole(['admin'], store.company_id ?? PRINCIPAL_COMPANY_ID)

    // C-06 resto: la empresa es la de la sucursal; NULL legacy = principal.
    const companyId = store.company_id ?? PRINCIPAL_COMPANY_ID

    // 3. Validar que no sea la única sucursal
    const { count: totalStores } = await admin
      .from('stores')
      .select('*', { count: 'exact', head: true })
      .or(companyScopeOr(companyId) ?? `company_id.eq.${companyId}`)

    if ((totalStores ?? 0) <= 1) {
      return {
        success: false,
        error: 'No puedes eliminar la única sucursal existente. Tu empresa debe tener al menos un punto de venta.',
      }
    }

    // 4. Validar si es el punto online
    if (store.is_online) {
      return {
        success: false,
        error: 'No puedes eliminar el punto de venta "Online" del catálogo. Primero edita otra sucursal y márcala como Online.',
      }
    }

    // 5. Verificar órdenes asociadas
    const { count: ordersCount } = await admin
      .from('orders')
      .select('*', { count: 'exact', head: true })
      .eq('store_id', storeId)

    if ((ordersCount ?? 0) > 0) {
      if (options?.forceReassignToStoreId) {
        // C-06: la sucursal destino debe existir y pertenecer a la misma
        // empresa que la sucursal a eliminar; si no, la reasignación
        // movería pedidos, gastos, movimientos, turnos y órdenes a otro
        // tenant (o a una sucursal inexistente).
        const targetId = options.forceReassignToStoreId
        const { data: targetStore } = await admin
          .from('stores')
          .select('id, company_id')
          .eq('id', targetId)
          .maybeSingle()
        // C-06 resto: comparar empresas normalizadas (NULL legacy = principal).
        const targetCompanyId = targetStore?.company_id ?? PRINCIPAL_COMPANY_ID
        if (!targetStore || targetCompanyId !== companyId) {
          return {
            success: false,
            error: 'La sucursal destino no existe o pertenece a otra empresa.',
          }
        }
        // Reasignar órdenes, gastos y movimientos a la sucursal destino
        await admin.from('orders').update({ store_id: targetId }).eq('store_id', storeId)
        await admin.from('expenses').update({ store_id: targetId }).eq('store_id', storeId)
        await admin.from('inventory_movements').update({ store_id: targetId }).eq('store_id', storeId)
        await admin.from('cash_shifts').update({ store_id: targetId }).eq('store_id', storeId)
        await admin.from('purchase_orders').update({ store_id: targetId }).eq('store_id', storeId)
      } else {
        return {
          success: false,
          hasOrders: true,
          ordersCount: ordersCount ?? 0,
          error: `Esta sucursal tiene ${ordersCount} pedido(s) registrado(s). Puedes reasignar sus pedidos a otra sucursal para poder eliminarla, o desactivarla marcándola como Inactiva.`,
        }
      }
    }

    // 6. Limpiar dependencias sin conflicto
    await admin.from('store_users').delete().eq('store_id', storeId)
    await admin.from('inventory').delete().eq('store_id', storeId)
    await admin.from('inventory_movements').delete().eq('store_id', storeId)
    await admin.from('expenses').delete().eq('store_id', storeId)
    await admin.from('cash_shifts').delete().eq('store_id', storeId)

    // 7. Eliminar la sucursal
    const { error: delErr } = await admin.from('stores').delete().eq('id', storeId)
    if (delErr) {
      return { success: false, error: delErr.message }
    }

    // Invalidar el caché del shell (45 s): si no, la lista de tiendas
    // sigue mostrando la sucursal borrada hasta que expire.
    await clearShellCache()

    return { success: true }
  } catch (err: any) {
    console.error('Error al eliminar sucursal:', err)
    return { success: false, error: err?.message || 'Error inesperado al eliminar punto de venta' }
  }
}
