'use server'

import { getAdminClient } from '@/lib/supabase/admin'
import { requireTenantRole, verifyServerTenantAccess } from '@/lib/serverAuth'
import { checkCompanyPlanLimit } from './saas'
import { registrarAuditoria } from '@/actions/audit'
import type { Product } from '@/lib/types'

export interface CreateProductInput {
  companyId?: string | null
  name: string
  brand?: string | null
  sku: string
  slug: string
  description?: string | null
  notes?: string | null
  category_id?: string | null
  price: number
  active?: boolean
  featured?: boolean
  size_type?: 'liquid' | 'superior' | 'inferior' | null
  size_value?: string | null
  parent_id?: string | null
  // Costo unitario (solo lo pasa la página cuando el usuario es manager y
  // escribió un costo). Va por cliente admin: el upsert de navegador daba
  // 42501 (sin política INSERT para product_costs) y dejaba el producto
  // huérfano sin costo.
  unit_cost?: number | null
}

export async function createProductAction(input: CreateProductInput) {
  try {
    // 1. Validación estricta de autenticación y autorización de tenant (prevención BOLA/IDOR)
    const auth = await verifyServerTenantAccess(input.companyId)
    if (!auth.authorized || !auth.effectiveCompanyId) {
      return { success: false, error: auth.error || 'No autorizado para operar en esta empresa' }
    }

    const admin = getAdminClient()

    // 2. Validar límite de productos según plan del tenant
    if (!auth.isSuperAdmin) {
      const limitCheck = await checkCompanyPlanLimit(auth.effectiveCompanyId, 'products', 1)
      if (!limitCheck.allowed) {
        return { success: false, error: limitCheck.error }
      }
    }

    // 3. Insertar producto vinculado al tenant verificado por el servidor
    const { data: prod, error: insErr } = await admin
      .from('products')
      .insert({
        company_id: auth.effectiveCompanyId,
        name: input.name.trim(),
        brand: input.brand?.trim() || null,
        sku: input.sku.trim(),
        slug: input.slug.trim(),
        description: input.description?.trim() || null,
        notes: input.notes?.trim() || null,
        category_id: input.category_id || null,
        price: input.price,
        active: input.active !== undefined ? input.active : true,
        featured: Boolean(input.featured),
        size_type: input.size_type || null,
        size_value: input.size_value?.trim() || null,
        parent_id: input.parent_id || null,
      })
      .select('id')
      .single()

    if (insErr) {
      return { success: false, error: insErr.message }
    }

    // Hotfix Etapa 2: el costo se guarda aquí, con el cliente admin, tras
    // el insert de products (misma carga y misma clave de conflicto que el
    // upsert de navegador que hacía la página).
    if (input.unit_cost !== undefined && input.unit_cost !== null) {
      const { error: costErr } = await admin
        .from('product_costs')
        .upsert({ product_id: prod.id, unit_cost: Number(input.unit_cost) }, { onConflict: 'product_id' })
      if (costErr) {
        return { success: false, error: costErr.message }
      }
    }

    // Registrar auditoría formal en creación de producto
    try {
      await registrarAuditoria({
        companyId: auth.effectiveCompanyId,
        modulo: 'productos',
        accion: 'CREATE',
        registro_id: prod.id,
        detalle: {
          id: prod.id,
          nombre: input.name.trim(),
          sku: input.sku.trim(),
          precio: input.price,
          marca: input.brand?.trim() || null,
          size_type: input.size_type || null,
          size_value: input.size_value || null,
          parent_id: input.parent_id || null,
        },
      })
    } catch (auditErr: any) {
      console.error('AUDIT FAILED:', auditErr)
    }

    return { success: true, id: prod.id }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al crear producto' }
  }
}

/**
 * Guarda (upsert) el costo unitario de un producto existente.
 * Hotfix regresión Etapa 2: al mover el upsert de product_costs dentro de
 * createProductAction, la edición dejó de guardar el costo en silencio.
 * Espejo exacto de ese bloque (mismo cliente admin, misma carga, misma
 * clave de conflicto); solo la usa la rama de edición de la página.
 */
export async function saveProductCostAction(productId: string, unitCost: number) {
  try {
    await requireTenantRole(['admin', 'manager'])
    const admin = getAdminClient()
    const { error } = await admin
      .from('product_costs')
      .upsert({ product_id: productId, unit_cost: Number(unitCost) }, { onConflict: 'product_id' })
    if (error) {
      return { success: false, error: error.message }
    }
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al guardar el costo' }
  }
}

/**
 * Vincula un producto existente como variante de un producto padre.
 */
export async function linkProductVariantAction(params: {
  parentId: string
  childId: string
  companyId?: string | null
}) {
  try {
    const auth = await verifyServerTenantAccess(params.companyId)
    if (!auth.authorized || !auth.effectiveCompanyId) {
      return { success: false, error: 'No autorizado' }
    }

    if (params.parentId === params.childId) {
      return { success: false, error: 'Un producto no puede ser variante de sí mismo' }
    }

    const admin = getAdminClient()
    const { error } = await admin
      .from('products')
      .update({ parent_id: params.parentId })
      .eq('id', params.childId)
      .eq('company_id', auth.effectiveCompanyId)

    if (error) return { success: false, error: error.message }

    await registrarAuditoria({
      companyId: auth.effectiveCompanyId,
      modulo: 'productos',
      accion: 'UPDATE',
      registro_id: params.childId,
      detalle: { accion: 'vincular_variante', parent_id: params.parentId },
    })

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al vincular variante' }
  }
}

/**
 * Desvincula una variante de su producto padre.
 */
export async function unlinkProductVariantAction(params: {
  childId: string
  companyId?: string | null
}) {
  try {
    const auth = await verifyServerTenantAccess(params.companyId)
    if (!auth.authorized || !auth.effectiveCompanyId) {
      return { success: false, error: 'No autorizado' }
    }

    const admin = getAdminClient()
    const { error } = await admin
      .from('products')
      .update({ parent_id: null })
      .eq('id', params.childId)
      .eq('company_id', auth.effectiveCompanyId)

    if (error) return { success: false, error: error.message }

    await registrarAuditoria({
      companyId: auth.effectiveCompanyId,
      modulo: 'productos',
      accion: 'UPDATE',
      registro_id: params.childId,
      detalle: { accion: 'desvincular_variante', parent_id: null },
    })

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al desvincular variante' }
  }
}

/**
 * Obtiene las variantes de un producto padre.
 */
export async function getProductVariantsAction(productId: string) {
  try {
    const admin = getAdminClient()
    const { data, error } = await admin
      .from('products')
      .select('*')
      .eq('parent_id', productId)
      .order('name')

    if (error) return { success: false, error: error.message, variants: [] }

    return { success: true, variants: (data || []) as Product[] }
  } catch (err: any) {
    return { success: false, error: err?.message, variants: [] }
  }
}

// C-03 (Etapa 3, P0 dic-2026): la empresa del registro manda.
// Los registros legacy con company_id NULL pertenecen a la empresa principal
// (misma regla que la lectura de productos en src/app/admin/(panel)/productos/page.tsx).
const PRINCIPAL_COMPANY_ID = 'c0000000-0000-0000-0000-000000000001'

/**
 * Elimina un producto y sus datos dependientes (inventario y costos).
 */
export async function deleteProductAction(productId: string) {
  try {
    const admin = getAdminClient()

    const { data: product, error: fetchErr } = await admin
      .from('products')
      .select('company_id')
      .eq('id', productId)
      .maybeSingle()

    if (fetchErr || !product) {
      return { success: false, error: 'Producto no encontrado' }
    }

    // NULL legacy -> empresa principal; un admin de otra empresa no pasa.
    const recordCompanyId = product.company_id ?? PRINCIPAL_COMPANY_ID
    await requireTenantRole(['admin'], recordCompanyId)

    // Dependencias primero (mismo orden que el borrado directo actual).
    await admin.from('inventory').delete().eq('product_id', productId)
    await admin.from('product_costs').delete().eq('product_id', productId)

    const { error } = await admin.from('products').delete().eq('id', productId)
    if (error) return { success: false, error: error.message }

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al eliminar producto' }
  }
}
