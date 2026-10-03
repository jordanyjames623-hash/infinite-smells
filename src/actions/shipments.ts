'use server'

import { getAdminClient } from '@/lib/supabase/admin'
import { verifyServerTenantAccess } from '@/lib/serverAuth'

export interface ServerShipment {
  id: string
  company_id: string
  tracking: string
  courier: string
  origin: string
  supplier: string
  weight_lbs: number
  freight_cost_usd: number
  customs_tax_dop: number
  units_count: number
  status: 'in_transit' | 'customs' | 'received'
  estimated_arrival: string
  notes?: string | null
  created_at: string
}

export interface CreateShipmentInput {
  companyId?: string | null
  tracking: string
  courier: string
  origin?: string
  supplier: string
  weightLbs: number
  freightCostUsd: number
  customsTaxDop: number
  unitsCount: number
  status: 'in_transit' | 'customs' | 'received'
  estimatedArrival: string
  notes?: string | null
}

const DEFAULT_EXAMPLE_SHIPMENTS = [
  {
    tracking: 'EPS-9923841',
    courier: 'EPS Courier / Aéreo',
    origin: 'Miami, USA',
    supplier: 'FragranceX International',
    weight_lbs: 32,
    freight_cost_usd: 145,
    customs_tax_dop: 6500,
    units_count: 28,
    status: 'in_transit' as const,
    estimated_arrival: '2026-10-02',
  },
  {
    tracking: 'BM-8831024',
    courier: 'BM Cargo / Marítimo',
    origin: 'Panamá (Zona Libre)',
    supplier: 'Al Haramain & Lattafa Direct',
    weight_lbs: 110,
    freight_cost_usd: 310,
    customs_tax_dop: 18400,
    units_count: 95,
    status: 'received' as const,
    estimated_arrival: '2026-09-24',
  },
]

// 1. Listar cargas de la empresa autenticada
export async function listShipmentsAction(requestedCompanyId?: string | null) {
  try {
    const auth = await verifyServerTenantAccess(requestedCompanyId)
    if (!auth.authorized || !auth.effectiveCompanyId) {
      return { success: false, error: auth.error || 'No autorizado', shipments: [] }
    }

    const admin = getAdminClient()

    // Intentar consultar desde la tabla formal company_shipments
    const { data: dbShipments, error: dbErr } = await admin
      .from('company_shipments')
      .select('*')
      .eq('company_id', auth.effectiveCompanyId)
      .order('created_at', { ascending: false })

    if (!dbErr && dbShipments) {
      // Normalizar estructura para el frontend
      const normalized: ServerShipment[] = dbShipments.map((s) => ({
        id: s.id,
        company_id: s.company_id,
        tracking: s.tracking,
        courier: s.courier,
        origin: s.origin || 'Miami, USA',
        supplier: s.supplier,
        weight_lbs: Number(s.weight_lbs || 0),
        freight_cost_usd: Number(s.freight_cost_usd || 0),
        customs_tax_dop: Number(s.customs_tax_dop || 0),
        units_count: Number(s.units_count || 1),
        status: s.status || 'in_transit',
        estimated_arrival: s.estimated_arrival || new Date().toISOString().split('T')[0],
        notes: s.notes || null,
        created_at: s.created_at,
      }))

      return { success: true, shipments: normalized }
    }

    // Fallback de contingencia en companies.settings si la tabla aún no ha sido migrada en Supabase Cloud
    const { data: comp } = await admin
      .from('companies')
      .select('settings')
      .eq('id', auth.effectiveCompanyId)
      .maybeSingle()

    const settings = (comp?.settings as any) || {}
    const fallbackList = Array.isArray(settings.shipments) ? settings.shipments : []

    return { success: true, shipments: fallbackList as ServerShipment[] }
  } catch (err: any) {
    console.error('Error en listShipmentsAction:', err)
    return { success: false, error: err.message || 'Error al obtener cargas', shipments: [] }
  }
}

// 2. Crear una nueva carga en Supabase
export async function createShipmentAction(input: CreateShipmentInput) {
  try {
    const auth = await verifyServerTenantAccess(input.companyId)
    if (!auth.authorized || !auth.effectiveCompanyId) {
      return { success: false, error: auth.error || 'No autorizado' }
    }

    const cleanTracking = input.tracking.trim()
    const cleanSupplier = input.supplier.trim()
    if (!cleanTracking || !cleanSupplier) {
      return { success: false, error: 'Número de guía y suplidor son requeridos' }
    }

    const admin = getAdminClient()

    const payload = {
      company_id: auth.effectiveCompanyId,
      tracking: cleanTracking,
      courier: input.courier,
      origin: input.origin || (input.courier.includes('Aéreo') ? 'Miami, USA' : 'Panamá'),
      supplier: cleanSupplier,
      weight_lbs: Number(input.weightLbs) || 1,
      freight_cost_usd: Number(input.freightCostUsd) || 0,
      customs_tax_dop: Number(input.customsTaxDop) || 0,
      units_count: Math.max(1, Number(input.unitsCount) || 1),
      status: input.status,
      estimated_arrival: input.estimatedArrival || new Date().toISOString().split('T')[0],
      notes: input.notes?.trim() || null,
      created_by: auth.user.id,
    }

    // A. Intentar insertar en company_shipments
    const { data: inserted, error: insErr } = await admin
      .from('company_shipments')
      .insert(payload)
      .select()
      .single()

    if (!insErr && inserted) {
      return { success: true, shipment: inserted }
    }

    // B. Fallback persistente en companies.settings si la tabla aún se está creando
    const { data: comp } = await admin
      .from('companies')
      .select('settings')
      .eq('id', auth.effectiveCompanyId)
      .maybeSingle()

    const prevSettings = (comp?.settings as any) || {}
    const existingList = Array.isArray(prevSettings.shipments) ? prevSettings.shipments : []

    const fallbackShipment: ServerShipment = {
      ...payload,
      id: `shp-${Date.now()}`,
      created_at: new Date().toISOString(),
    }

    await admin
      .from('companies')
      .update({
        settings: {
          ...prevSettings,
          shipments: [fallbackShipment, ...existingList],
        },
      })
      .eq('id', auth.effectiveCompanyId)

    return { success: true, shipment: fallbackShipment }
  } catch (err: any) {
    console.error('Error en createShipmentAction:', err)
    return { success: false, error: err.message || 'Error al guardar carga' }
  }
}

// 3. Cambiar estado de una carga (in_transit <-> received)
export async function updateShipmentStatusAction(
  shipmentId: string,
  newStatus: 'in_transit' | 'customs' | 'received',
  companyId?: string | null
) {
  try {
    const auth = await verifyServerTenantAccess(companyId)
    if (!auth.authorized || !auth.effectiveCompanyId) {
      return { success: false, error: auth.error || 'No autorizado' }
    }

    const admin = getAdminClient()

    // Intentar en la tabla company_shipments
    const { error: updErr } = await admin
      .from('company_shipments')
      .update({ status: newStatus, updated_at: new Date().toISOString() })
      .eq('id', shipmentId)
      .eq('company_id', auth.effectiveCompanyId)

    if (!updErr) {
      return { success: true }
    }

    // Fallback en companies.settings
    const { data: comp } = await admin
      .from('companies')
      .select('settings')
      .eq('id', auth.effectiveCompanyId)
      .maybeSingle()

    const prevSettings = (comp?.settings as any) || {}
    const existingList: ServerShipment[] = Array.isArray(prevSettings.shipments) ? prevSettings.shipments : []

    const updated = existingList.map((s) => (s.id === shipmentId ? { ...s, status: newStatus } : s))

    await admin
      .from('companies')
      .update({
        settings: {
          ...prevSettings,
          shipments: updated,
        },
      })
      .eq('id', auth.effectiveCompanyId)

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Error al actualizar estado de carga' }
  }
}

// 4. Eliminar una carga en Supabase
export async function deleteShipmentAction(shipmentId: string, companyId?: string | null) {
  try {
    const auth = await verifyServerTenantAccess(companyId)
    if (!auth.authorized || !auth.effectiveCompanyId) {
      return { success: false, error: auth.error || 'No autorizado' }
    }

    const admin = getAdminClient()

    // Intentar en company_shipments
    const { error: delErr } = await admin
      .from('company_shipments')
      .delete()
      .eq('id', shipmentId)
      .eq('company_id', auth.effectiveCompanyId)

    if (!delErr) {
      return { success: true }
    }

    // Fallback en companies.settings
    const { data: comp } = await admin
      .from('companies')
      .select('settings')
      .eq('id', auth.effectiveCompanyId)
      .maybeSingle()

    const prevSettings = (comp?.settings as any) || {}
    const existingList: ServerShipment[] = Array.isArray(prevSettings.shipments) ? prevSettings.shipments : []

    const updated = existingList.filter((s) => s.id !== shipmentId)

    await admin
      .from('companies')
      .update({
        settings: {
          ...prevSettings,
          shipments: updated,
        },
      })
      .eq('id', auth.effectiveCompanyId)

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Error al eliminar carga' }
  }
}

// 5. Migrar cargas existentes de localStorage hacia Supabase DB (one-time automatic migration)
export async function migrateLegacyLocalStorageShipmentsAction(
  legacyList: any[],
  companyId?: string | null
) {
  try {
    if (!Array.isArray(legacyList) || legacyList.length === 0) {
      return { success: true, count: 0 }
    }

    const auth = await verifyServerTenantAccess(companyId)
    if (!auth.authorized || !auth.effectiveCompanyId) {
      return { success: false, error: 'No autorizado para migrar' }
    }

    const admin = getAdminClient()

    // Validar si la empresa ya tiene cargas registradas
    const current = await listShipmentsAction(auth.effectiveCompanyId)
    if (current.shipments && current.shipments.length > 0) {
      // Ya tiene datos en Supabase, no duplicar
      return { success: true, count: 0 }
    }

    // Insertar registros en Supabase
    for (const item of legacyList) {
      await createShipmentAction({
        companyId: auth.effectiveCompanyId,
        tracking: item.tracking || `GUIA-${Date.now()}`,
        courier: item.courier || 'Courier General',
        origin: item.origin || 'Miami, USA',
        supplier: item.supplier || 'Proveedor Internacional',
        weightLbs: Number(item.weightLbs || item.weight_lbs || 10),
        freightCostUsd: Number(item.freightCostUsd || item.freight_cost_usd || 50),
        customsTaxDop: Number(item.customsTaxDop || item.customs_tax_dop || 2000),
        unitsCount: Number(item.unitsCount || item.units_count || 10),
        status: item.status === 'received' ? 'received' : 'in_transit',
        estimatedArrival: item.estimatedArrival || item.estimated_arrival || new Date().toISOString().split('T')[0],
      })
    }

    return { success: true, count: legacyList.length }
  } catch (e) {
    console.warn('Aviso en migración de cargas:', e)
    return { success: false, count: 0 }
  }
}
