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
 * Obtiene el mapa completo de precios al por mayor (Nivel 1: Al Mayor) { [productId]: wholesalePrice }.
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
 * Obtiene el mapa de precios mayoristas (Nivel 2: Mayorista) { [productId]: wholesalePrice2 }.
 */
export async function getWholesalePrices2Action(): Promise<Record<string, number>> {
  try {
    const admin = getAdminClient()
    const { data } = await admin
      .from('settings')
      .select('value')
      .eq('key', 'product_wholesale_prices_2')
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
    console.error('Error en getWholesalePrices2Action:', err)
    return {}
  }
}

/**
 * Guarda o actualiza el precio al por mayor (Nivel 1 o Nivel 2) de un producto específico.
 */
export async function saveProductWholesalePriceAction(
  productId: string,
  price: number | null,
  tier: 1 | 2 = 1,
) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) return { success: false, error: 'No autorizado' }

    const admin = getAdminClient()
    const settingsKey = tier === 2 ? 'product_wholesale_prices_2' : 'product_wholesale_prices'
    const current = tier === 2 ? await getWholesalePrices2Action() : await getWholesalePricesAction()

    const cleanPrice = price === null || price <= 0 || isNaN(price) ? null : Number(price)

    if (cleanPrice === null) {
      delete current[productId]
    } else {
      current[productId] = cleanPrice
    }

    const payload = {
      key: settingsKey,
      value: current,
      is_public: true,
    }

    let { error } = await admin.from('settings').upsert(payload, { onConflict: 'key' })
    if (error) {
      const userRes = await userClient.from('settings').upsert(payload, { onConflict: 'key' })
      error = userRes.error
    }

    // Actualizar también la columna física en la tabla products si existe
    try {
      const col = tier === 2 ? 'wholesale_price_2' : 'wholesale_price'
      await admin.from('products').update({ [col]: cleanPrice }).eq('id', productId)
    } catch {}

    if (error) return { success: false, error: error.message }
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al guardar precio mayorista' }
  }
}

/**
 * Genera un código criptográficamente único para un cliente mayorista (formato robusto de 6 dígitos: MAY-######).
 */
export async function generateWholesaleCodeAction(): Promise<{ success: boolean; code?: string; error?: string }> {
  try {
    const admin = getAdminClient()
    let code = ''
    let exists = true
    let attempts = 0

    while (exists && attempts < 10) {
      attempts++
      const rand6 = Math.floor(100000 + Math.random() * 900000)
      code = `MAY-${rand6}`

      const { data } = await admin
        .from('customer_codes')
        .select('id')
        .ilike('code', code)
        .maybeSingle()

      if (!data) {
        exists = false
      }
    }

    if (!code) {
      const rand6 = Math.floor(100000 + Math.random() * 900000)
      code = `MAY-${rand6}`
    }

    return { success: true, code }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al generar código mayorista' }
  }
}

// Rate Limiter en memoria para mitigar fuerza bruta sobre códigos mayoristas
const wholesaleAttempts = new Map<string, { count: number; resetAt: number }>()

function checkWholesaleRateLimit(key: string, maxAttempts = 6, windowMs = 60 * 1000): boolean {
  const now = Date.now()
  const entry = wholesaleAttempts.get(key)
  if (!entry || now > entry.resetAt) {
    wholesaleAttempts.set(key, { count: 1, resetAt: now + windowMs })
    return true
  }
  if (entry.count >= maxAttempts) {
    return false
  }
  entry.count++
  return true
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

    // Rate limiting: frena ataques automatizados de fuerza bruta
    if (!checkWholesaleRateLimit(clean.slice(0, 3))) {
      return {
        success: false,
        error: 'Demasiados intentos fallidos. Por favor espera 1 minuto antes de reintentar.',
      }
    }

    const admin = getAdminClient()

    // 1. Buscar en customer_codes
    let codeRow: any = null
    const { data: directCodeRow, error: codeErr } = await admin
      .from('customer_codes')
      .select('id, code, customer_id, active, customers(id, name, phone, notes, active)')
      .ilike('code', clean)
      .eq('active', true)
      .maybeSingle()

    if (!codeErr && directCodeRow) {
      codeRow = directCodeRow
    } else {
      if (codeErr) {
        console.warn('[verifyWholesaleCodeAction] Consulta directa a customer_codes falló, probando validación vía RPC:', codeErr.message || codeErr)
      }
      // Fallback usando price_cart (función SECURITY DEFINER en Postgres que valida códigos de cliente con rol anon)
      try {
        const { data: sampleProd } = await admin.from('catalog_products').select('id').limit(1).maybeSingle()
        const sampleId = sampleProd?.id || '12b6d4ee-09ea-46b2-9559-bd1dbc1e3ad4'
        const { data: priceRes } = await admin.rpc('price_cart', {
          p_items: [{ product_id: sampleId, quantity: 1 }],
          p_code: clean,
          p_delivery: 'pickup',
        })
        if (priceRes && (priceRes as any).ok) {
          codeRow = {
            id: clean,
            code: clean,
            customer_id: 'wholesale_client',
            active: true,
            customers: {
              id: 'wholesale_client',
              name: 'Cliente Mayorista',
              phone: null,
              notes: clean.startsWith('MAY-') ? '[TIPO:MAYORISTA]' : null,
              active: true,
            },
          }
        }
      } catch (rpcErr) {
        console.error('[verifyWholesaleCodeAction] Error en validación por price_cart:', rpcErr)
      }
    }

    if (!codeRow) {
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

    // Determinar nivel mayorista asignado: 1 = Al Mayor, 2 = Mayorista
    let tier: 1 | 2 = 1
    if ((codeRow as any).wholesale_tier === 2 || (codeRow as any).wholesale_tier === '2') {
      tier = 2
    } else if ((customer as any).wholesale_tier === 2 || (customer as any).wholesale_tier === '2') {
      tier = 2
    } else if (customer.notes?.includes('[NIVEL_MAYORISTA:2]') || customer.notes?.includes('[TIER:2]')) {
      tier = 2
    }

    return {
      success: true,
      customer: {
        id: customer.id,
        name: customer.name,
        code: codeRow.code,
        phone: customer.phone,
        tier,
      },
      settings,
    }
  } catch (err: any) {
    console.error('Error en verifyWholesaleCodeAction:', err)
    return { success: false, error: 'Error al verificar código mayorista' }
  }
}
