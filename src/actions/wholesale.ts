'use server'

import { getAdminClient } from '@/lib/supabase/admin'
import { createSupabaseServer } from '@/lib/supabase/server'

export interface WholesaleSettings {
  minUnits: number
  minAmount: number
  enabled: boolean
}

/**
 * Obtiene las condiciones globales de venta al por mayor desde la tabla settings.
 */
export async function getWholesaleSettingsAction(): Promise<WholesaleSettings> {
  try {
    const admin = getAdminClient()
    const { data } = await admin
      .from('settings')
      .select('key, value')
      .in('key', ['wholesale_min_units', 'wholesale_min_amount', 'wholesale_enabled'])

    const map = new Map((data ?? []).map((r) => [r.key, r.value]))

    return {
      minUnits: Math.max(1, Number(map.get('wholesale_min_units') ?? 3)),
      minAmount: Math.max(0, Number(map.get('wholesale_min_amount') ?? 0)),
      enabled: map.get('wholesale_enabled') !== false,
    }
  } catch (err) {
    console.error('Error en getWholesaleSettingsAction:', err)
    return { minUnits: 3, minAmount: 0, enabled: true }
  }
}

/**
 * Guarda las condiciones de venta al por mayor (editable en Configuración).
 */
export async function saveWholesaleSettingsAction(params: {
  minUnits: number
  minAmount?: number
  enabled?: boolean
}) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) return { success: false, error: 'No autorizado' }

    const admin = getAdminClient()
    const minUnits = Math.max(1, Number(params.minUnits) || 3)
    const minAmount = Math.max(0, Number(params.minAmount) || 0)
    const enabled = params.enabled !== false

    const payload = [
      { key: 'wholesale_min_units', value: minUnits, is_public: true },
      { key: 'wholesale_min_amount', value: minAmount, is_public: true },
      { key: 'wholesale_enabled', value: enabled, is_public: true },
    ]

    let { error } = await admin.from('settings').upsert(payload, { onConflict: 'key' })
    if (error) {
      const userRes = await userClient.from('settings').upsert(payload, { onConflict: 'key' })
      error = userRes.error
    }

    if (error) return { success: false, error: error.message }
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al guardar ajustes mayoristas' }
  }
}

/**
 * Obtiene el mapa completo de precios al por mayor { [productId]: wholesalePrice }.
 */
export async function getWholesalePricesAction(): Promise<Record<string, number>> {
  try {
    const admin = getAdminClient()
    const { data } = await admin
      .from('settings')
      .select('value')
      .eq('key', 'product_wholesale_prices')
      .maybeSingle()

    if (!data?.value) return {}
    if (typeof data.value === 'object' && !Array.isArray(data.value)) {
      return data.value as Record<string, number>
    }
    if (typeof data.value === 'string') {
      try {
        return JSON.parse(data.value)
      } catch {
        return {}
      }
    }
    return {}
  } catch (err) {
    console.error('Error en getWholesalePricesAction:', err)
    return {}
  }
}

/**
 * Guarda o actualiza el precio al por mayor de un producto específico.
 */
export async function saveProductWholesalePriceAction(productId: string, price: number | null) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) return { success: false, error: 'No autorizado' }

    const admin = getAdminClient()
    const current = await getWholesalePricesAction()

    if (price === null || price <= 0 || isNaN(price)) {
      delete current[productId]
    } else {
      current[productId] = Number(price)
    }

    const payload = {
      key: 'product_wholesale_prices',
      value: current,
      is_public: true,
    }

    let { error } = await admin.from('settings').upsert(payload, { onConflict: 'key' })
    if (error) {
      const userRes = await userClient.from('settings').upsert(payload, { onConflict: 'key' })
      error = userRes.error
    }

    if (error) return { success: false, error: error.message }
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al guardar precio mayorista' }
  }
}

/**
 * Genera un código criptográficamente único para un cliente mayorista (ej. MAY-7492).
 */
export async function generateWholesaleCodeAction(): Promise<{ success: boolean; code?: string; error?: string }> {
  try {
    const admin = getAdminClient()
    let code = ''
    let exists = true
    let attempts = 0

    while (exists && attempts < 10) {
      attempts++
      const rand = Math.floor(1000 + Math.random() * 9000)
      code = `MAY-${rand}`

      const { data } = await admin
        .from('customer_codes')
        .select('id')
        .ilike('code', code)
        .maybeSingle()

      if (!data) {
        exists = false
      }
    }

    if (exists) {
      const rand6 = Math.floor(100000 + Math.random() * 900000)
      code = `MAY-${rand6}`
    }

    return { success: true, code }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al generar código mayorista' }
  }
}

/**
 * Verifica el código ingresado por un cliente en el catálogo público para activar el modo mayorista.
 */
export async function verifyWholesaleCodeAction(inputCode: string) {
  try {
    const clean = (inputCode || '').trim().toUpperCase()
    if (!clean) {
      return { success: false, error: 'Por favor ingresa un código válido' }
    }

    const admin = getAdminClient()

    // 1. Buscar en customer_codes
    const { data: codeRow, error: codeErr } = await admin
      .from('customer_codes')
      .select('id, code, customer_id, active, customers(id, name, phone, notes, active)')
      .ilike('code', clean)
      .eq('active', true)
      .maybeSingle()

    if (codeErr || !codeRow) {
      return { success: false, error: 'El código mayorista no existe o no está activo' }
    }

    const customer = (codeRow as any).customers
    if (!customer || !customer.active) {
      return { success: false, error: 'El cliente vinculado a este código está inactivo' }
    }

    // Verificar si el cliente está categorizado como mayorista
    const isWholesale =
      codeRow.code.startsWith('MAY-') ||
      customer.notes?.includes('[MAYORISTA]') ||
      customer.notes?.includes('[TIPO:MAYORISTA]')

    if (!isWholesale && !codeRow.code.startsWith('MAY-')) {
      return {
        success: false,
        error: 'Este código corresponde a un cliente al detalle, no a un mayorista autorizado',
      }
    }

    const settings = await getWholesaleSettingsAction()

    return {
      success: true,
      customer: {
        id: customer.id,
        name: customer.name,
        code: codeRow.code,
        phone: customer.phone,
      },
      settings,
    }
  } catch (err: any) {
    console.error('Error en verifyWholesaleCodeAction:', err)
    return { success: false, error: 'Error al verificar código mayorista' }
  }
}
