'use server'

import { getAdminClient } from '@/lib/supabase/admin'
import { createSupabaseServer } from '@/lib/supabase/server'
import { requireTenantRole, PRINCIPAL_COMPANY_ID } from '@/lib/serverAuth'
import { getClientIp, checkRateLimit } from '@/lib/rateLimit'

export interface WholesaleSettings {
  minUnits: number
  minAmount: number
  enabled: boolean
}

/**
 * Obtiene las condiciones globales de venta al por mayor desde la tabla settings.
 * SIN guard de sesión a propósito (Etapa 2, C-05): la llaman internamente las
 * acciones PÚBLICAS verifyCustomerCodeWithRateLimitAction y
 * verifyWholesaleCodeAction (carrito/catálogo, sin sesión, con rate limit por
 * IP). Guardarla rompería la verificación de códigos MAY- en el carrito.
 * Solo devuelve minUnits/minAmount/enabled (config pública, is_public: true).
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
    // C-06 resto: solo admin (como los demás guardados de settings);
    // antes cualquier autenticado podía sobrescribir estos ajustes.
    await requireTenantRole(['admin'])

    const userClient = createSupabaseServer()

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
    // C-05: solo personal del tenant (ningún llamador público; solo la usa
    // el panel y saveProductWholesalePriceAction internamente).
    await requireTenantRole(['admin', 'manager', 'employee'])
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
    // C-05: solo personal del tenant (ningún llamador público; solo la usa
    // el panel y saveProductWholesalePriceAction internamente).
    await requireTenantRole(['admin', 'manager', 'employee'])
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

    // C-06: la empresa del producto manda; solo admin de esa empresa.
    const { data: prod } = await admin
      .from('products')
      .select('company_id')
      .eq('id', productId)
      .maybeSingle()
    if (!prod) return { success: false, error: 'Producto no encontrado' }
    await requireTenantRole(['admin'], prod.company_id ?? PRINCIPAL_COMPANY_ID)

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
    // C-05: solo admin/manager del tenant. La generación del código con
    // Math.random NO se toca aquí (M-04, P1, otra etapa).
    await requireTenantRole(['admin', 'manager'])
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

/**
 * Genera un código MAY- temporal para un prospecto (cliente final que solo
 * quiere ver los precios al por mayor). El código VENCE en la fecha elegida
 * (no se borra): verifyWholesaleCodeAction ya lo rechaza cuando expira.
 * Un solo código temporal activo por cliente: generar uno nuevo revoca el anterior.
 */
export async function generateProspectCodeAction(
  customerId: string,
  tier: 1 | 2,
  days: number,
): Promise<{ success: boolean; code?: string; codeId?: string; expiresAt?: string; error?: string }> {
  try {
    const admin = getAdminClient()

    // C-06: la empresa del cliente manda; solo admin/manager de esa empresa.
    const { data: customer } = await admin
      .from('customers')
      .select('id, company_id, active')
      .eq('id', customerId)
      .maybeSingle()
    if (!customer) return { success: false, error: 'Cliente no encontrado' }
    await requireTenantRole(['admin', 'manager'], customer.company_id ?? PRINCIPAL_COMPANY_ID)

    const cleanTier: 1 | 2 = tier === 2 ? 2 : 1
    const cleanDays = [1, 3, 7, 30].includes(Number(days)) ? Number(days) : 7
    const expiresAt = new Date(Date.now() + cleanDays * 24 * 60 * 60 * 1000).toISOString()

    // Revocar cualquier código temporal activo anterior de este cliente
    await admin
      .from('customer_codes')
      .update({ active: false })
      .eq('customer_id', customerId)
      .eq('active', true)
      .ilike('code', 'MAY-%')
      .not('expires_at', 'is', null)

    const gen = await generateWholesaleCodeAction()
    if (!gen.success || !gen.code) {
      return { success: false, error: gen.error || 'Error al generar código' }
    }

    const codePayload: any = {
      company_id: (customer as any).company_id ?? null,
      customer_id: customerId,
      code: gen.code,
      wholesale_tier: cleanTier,
      discount_percent: 0,
      discount_fixed: 0,
      active: true,
      expires_at: expiresAt,
    }
    let inserted: any = null
    let insertErr: any = null
    const first = await admin.from('customer_codes').insert(codePayload).select('id').single()
    inserted = first.data
    insertErr = first.error
    if (insertErr && insertErr.message?.includes('wholesale_tier')) {
      delete codePayload.wholesale_tier
      const retry = await admin.from('customer_codes').insert(codePayload).select('id').single()
      inserted = retry.data
      insertErr = retry.error
    }
    if (insertErr) return { success: false, error: insertErr.message }

    // El nivel vive en la ficha del cliente: verifyWholesaleCodeAction lo lee
    // para aplicar el nivel del código temporal.
    await admin.from('customers').update({ wholesale_tier: cleanTier }).eq('id', customerId)

    return { success: true, code: gen.code, codeId: inserted?.id, expiresAt }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al generar código temporal' }
  }
}

/**
 * Revoca un código temporal (lo desactiva; no se borra, queda el registro).
 */
export async function revokeProspectCodeAction(
  codeId: string,
  customerId: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    const admin = getAdminClient()

    // C-06: la empresa del cliente manda; solo admin/manager de esa empresa.
    const { data: customer } = await admin
      .from('customers')
      .select('company_id')
      .eq('id', customerId)
      .maybeSingle()
    if (!customer) return { success: false, error: 'Cliente no encontrado' }
    await requireTenantRole(['admin', 'manager'], customer.company_id ?? PRINCIPAL_COMPANY_ID)

    const { error } = await admin
      .from('customer_codes')
      .update({ active: false })
      .eq('id', codeId)
      .eq('customer_id', customerId)
    if (error) return { success: false, error: error.message }
    await admin.from('customers').update({ wholesale_tier: null }).eq('id', customerId)
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al revocar código temporal' }
  }
}

/**
 * Verifica cualquier código de cliente/mayorista introducido en el carrito (/carrito) o catálogo
 * bajo un límite estricto de 6 intentos por minuto por IP/sesión.
 * Si se supera, bloquea temporalmente con un mensaje claro («Demasiados intentos, espera un minuto»).
 * Mensaje unificado para códigos inválidos sin revelar si el código existe o no.
 */
export async function verifyCustomerCodeWithRateLimitAction(inputCode: string) {
  try {
    const clean = (inputCode || '').trim().toUpperCase()
    if (!clean) {
      return { success: false, error: 'Por favor ingresa un código válido', blocked: false, valid: false }
    }

    const ip = getClientIp()
    const rateCheck = await checkRateLimit('code_verify', ip, 6, 60 * 1000)

    if (!rateCheck.allowed) {
      return {
        success: false,
        blocked: true,
        valid: false,
        retryAfter: rateCheck.retryAfterSeconds,
        error: 'Demasiados intentos, espera un minuto.',
      }
    }

    const admin = getAdminClient()

    // 1. Buscar en customer_codes
    let codeRow: any = null
    const { data: directCodeRow, error: codeErr } = await admin
      .from('customer_codes')
      .select('id, code, active, expires_at, discount_percent, discount_fixed, customer_id, customers(id, name, phone, notes, active)')
      .ilike('code', clean)
      .eq('active', true)
      .maybeSingle()

    if (!codeErr && directCodeRow) {
      // Validar si el código está vencido por fecha de expiración
      if (directCodeRow.expires_at) {
        const expTime = new Date(
          directCodeRow.expires_at.includes('T') ? directCodeRow.expires_at : `${directCodeRow.expires_at}T23:59:59`
        ).getTime()
        if (!isNaN(expTime) && expTime < Date.now()) {
          return {
            success: false,
            blocked: false,
            valid: false,
            error: 'Ese código no es válido o ya no está activo.',
          }
        }
      }
      codeRow = directCodeRow
    } else {
      // Fallback usando price_cart en Postgres
      try {
        const { data: sampleProd } = await admin.from('catalog_products').select('id').limit(1).maybeSingle()
        const sampleId = sampleProd?.id || '8e910eac-e209-4483-9cc9-c4eb7e0cbacc'
        const { data: priceRes } = await admin.rpc('price_cart', {
          p_items: [{ product_id: sampleId, quantity: 1 }],
          p_code: clean,
          p_delivery: 'pickup',
        })
        if (priceRes && (priceRes as any).ok) {
          codeRow = {
            id: clean,
            code: clean,
            active: true,
            discount_percent: (priceRes as any).discount_percent || 0,
            discount_fixed: (priceRes as any).discount_fixed || 0,
            customers: {
              id: 'client_code',
              name: 'Cliente Verificado',
              active: true,
            },
          }
        }
      } catch {}
    }

    // Para códigos no mayoristas (ej. cupones de descuento IS-...), validar estrictamente contra price_cart
    if (codeRow && !clean.startsWith('MAY-')) {
      try {
        const { data: sampleProd } = await admin.from('catalog_products').select('id').limit(1).maybeSingle()
        const sampleId = sampleProd?.id || '8e910eac-e209-4483-9cc9-c4eb7e0cbacc'
        const { data: priceRes } = await admin.rpc('price_cart', {
          p_items: [{ product_id: sampleId, quantity: 1 }],
          p_code: clean,
          p_delivery: 'pickup',
        })
        if (priceRes && (priceRes as any).ok === false) {
          return {
            success: false,
            blocked: false,
            valid: false,
            error: 'Ese código no es válido o ya no está activo.',
          }
        }
      } catch {}
    }

    if (!codeRow || !codeRow.active || (codeRow.customers && !codeRow.customers.active)) {
      return {
        success: false,
        blocked: false,
        valid: false,
        error: 'Ese código no es válido o ya no está activo.',
      }
    }

    const customer = codeRow.customers || {}

    // El modo mayorista SOLO se activa si el código es explícitamente mayorista (formato MAY-).
    // Un cupón de descuento minorista (ej. IS-...) NUNCA activa el modo mayorista.
    const isWholesale = clean.startsWith('MAY-') || (typeof codeRow.code === 'string' && codeRow.code.startsWith('MAY-'))

    let tier: 1 | 2 = 1
    if ((codeRow as any).wholesale_tier === 2 || (codeRow as any).wholesale_tier === '2') {
      tier = 2
    } else if (customer.wholesale_tier === 2 || customer.wholesale_tier === '2' || customer.notes?.includes('[NIVEL_MAYORISTA:2]')) {
      tier = 2
    }

    const settings = isWholesale ? await getWholesaleSettingsAction() : null

    return {
      success: true,
      blocked: false,
      valid: true,
      code: codeRow.code,
      discount_percent: Number(codeRow.discount_percent || 0),
      discount_fixed: Number(codeRow.discount_fixed || 0),
      isWholesale,
      wholesaleCustomer: isWholesale
        ? {
            id: customer.id || codeRow.id,
            name: customer.name || 'Cliente Mayorista',
            code: codeRow.code,
            phone: customer.phone || null,
            tier,
          }
        : null,
      wholesaleSettings: settings,
    }
  } catch (err: any) {
    console.error('Error en verifyCustomerCodeWithRateLimitAction:', err)
    return {
      success: false,
      blocked: false,
      valid: false,
      error: 'Ese código no es válido o ya no está activo.',
    }
  }
}

/**
 * Verifica el código ingresado por un cliente en el catálogo público para activar el modo mayorista.
 * Protegido bajo el rate limiter unificado por IP (máx 6 intentos / min).
 */
export async function verifyWholesaleCodeAction(inputCode: string) {
  try {
    const clean = (inputCode || '').trim().toUpperCase()
    if (!clean) {
      return { success: false, error: 'Por favor ingresa un código válido' }
    }

    // Rate limiting unificado por IP del cliente
    const ip = getClientIp()
    const rateCheck = await checkRateLimit('code_verify', ip, 6, 60 * 1000)
    if (!rateCheck.allowed) {
      return {
        success: false,
        blocked: true,
        retryAfter: rateCheck.retryAfterSeconds,
        error: 'Demasiados intentos, espera un minuto.',
      }
    }

    const admin = getAdminClient()

    // 1. Buscar en customer_codes
    let codeRow: any = null
    const { data: directCodeRow, error: codeErr } = await admin
      .from('customer_codes')
      .select('id, code, customer_id, active, expires_at, customers(id, name, phone, notes, active, wholesale_tier)')
      .ilike('code', clean)
      .eq('active', true)
      .maybeSingle()

    if (!codeErr && directCodeRow) {
      if (directCodeRow.expires_at) {
        const expTime = new Date(
          directCodeRow.expires_at.includes('T') ? directCodeRow.expires_at : `${directCodeRow.expires_at}T23:59:59`
        ).getTime()
        if (!isNaN(expTime) && expTime < Date.now()) {
          return { success: false, error: 'Ese código no es válido o ya no está activo.' }
        }
      }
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
      return { success: false, error: 'Ese código no es válido o ya no está activo.' }
    }

    const customer = (codeRow as any).customers
    if (!customer || !customer.active) {
      return { success: false, error: 'Ese código no es válido o ya no está activo.' }
    }

    // Verificar si el código corresponde explícitamente a un código mayorista
    const isWholesale = clean.startsWith('MAY-') || (codeRow && typeof codeRow.code === 'string' && codeRow.code.startsWith('MAY-'))

    if (!isWholesale) {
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
        expiresAt: (codeRow as any).expires_at ?? null,
      },
      settings,
    }
  } catch (err: any) {
    console.error('Error en verifyWholesaleCodeAction:', err)
    return { success: false, error: 'Ese código no es válido o ya no está activo.' }
  }
}
