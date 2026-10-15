'use server'

import { getAdminClient } from '@/lib/supabase/admin'
import { verifyServerTenantAccess } from '@/lib/serverAuth'
import { checkCompanyPlanLimit } from './saas'
import { registrarAuditoria } from '@/actions/audit'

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
      })
      .select('id')
      .single()

    if (insErr) {
      return { success: false, error: insErr.message }
    }

    // Registrar auditoría formal en creación de producto
    try {
      await registrarAuditoria({
        companyId: auth.effectiveCompanyId,
        modulo: 'productos',
        accion: 'crear producto',
        registro_id: prod.id,
        detalle: {
          id: prod.id,
          name: input.name.trim(),
          brand: input.brand?.trim() || null,
          sku: input.sku.trim(),
          price: input.price,
        },
      })
    } catch (auditErr: any) {
      console.error('[AUDITORIA] Error registrando creación de producto:', auditErr?.message)
    }

    return { success: true, id: prod.id }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al crear producto' }
  }
}
