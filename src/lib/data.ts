import { createClient } from '@supabase/supabase-js'
import { FALLBACK_WHATSAPP, BRAND } from './config'
import type { CatalogProduct, Category, PublicSettings, DecantOption, Store } from './types'
import type { MotherBottle } from '@/actions/decants'

// ID de la empresa Infinite Smells en la base de datos multiempresa SaaS
export const INFINITE_SMELLS_COMPANY_ID =
  process.env.NEXT_PUBLIC_COMPANY_ID || 'c0000000-0000-0000-0000-000000000001'

// Cliente anónimo y sin caché: el catálogo público solo puede leer la vista
// "catalog_products", las categorías activas y los ajustes marcados como públicos.
function publicClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, { ...init, cache: 'no-store' }) },
  })
}

export async function getPublicMotherBottles(): Promise<MotherBottle[]> {
  try {
    const { data } = await publicClient()
      .from('settings')
      .select('value')
      .eq('key', 'active_mother_bottles')
      .maybeSingle()

    if (!data || !data.value) return []
    let parsed: MotherBottle[] = []
    if (typeof data.value === 'string') {
      try {
        parsed = JSON.parse(data.value)
      } catch {
        parsed = []
      }
    } else if (Array.isArray(data.value)) {
      parsed = data.value
    }
    return parsed
  } catch {
    return []
  }
}

export async function getPublicWholesalePrices(): Promise<Record<string, number>> {
  try {
    const { data } = await publicClient()
      .from('settings')
      .select('value')
      .eq('key', 'product_wholesale_prices')
      .maybeSingle()

    if (!data || !data.value) return {}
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
  } catch {
    return {}
  }
}

export async function getCatalog(): Promise<CatalogProduct[]> {
  const [prodsRes, bottles, wholesaleMap] = await Promise.all([
    publicClient()
      .from('catalog_products')
      .select('*')
      .eq('company_id', INFINITE_SMELLS_COMPANY_ID)
      .order('featured', { ascending: false })
      .order('name'),
    getPublicMotherBottles(),
    getPublicWholesalePrices(),
  ])

  const bottlesByProduct = new Map<string, MotherBottle>()
  for (const b of bottles) {
    if (b.productId) bottlesByProduct.set(b.productId, b)
  }

  // Filtrar productos directos tipo "-decant-5ml" para que no se dupliquen las tarjetas en el catálogo,
  // y en su lugar el perfume matriz tenga el selector interactivo de decants en su misma tarjeta.
  const rawList = ((prodsRes.data ?? []) as CatalogProduct[]).map((p) => {
    const bottle = bottlesByProduct.get(p.id)
    const hasDecants = Boolean(bottle && Number(bottle.remainingMl) >= 5)

    let decantsObj: { size5ml?: DecantOption; size10ml?: DecantOption } | undefined = undefined
    if (bottle && Number(bottle.remainingMl) >= 5) {
      decantsObj = {
        size5ml: {
          size: '5ml',
          price: Number(bottle.price5ml || 450),
          productId: bottle.decant5Id || p.id,
          availableQty: Math.floor(Number(bottle.remainingMl) / 5),
        },
        size10ml: {
          size: '10ml',
          price: Number(bottle.price10ml || 850),
          productId: bottle.decant10Id || p.id,
          availableQty: Math.floor(Number(bottle.remainingMl) / 10),
        },
      }
    }

    const wPrice = wholesaleMap[p.id] ? Number(wholesaleMap[p.id]) : null

    return {
      ...p,
      price: Number(p.price),
      wholesale_price: wPrice && wPrice > 0 ? wPrice : null,
      original_price: p.original_price ? Number(p.original_price) : null,
      discount_percent: p.discount_percent ? Number(p.discount_percent) : 0,
      has_decants: hasDecants,
      remaining_ml: bottle ? Number(bottle.remainingMl) : undefined,
      decants: decantsObj,
    }
  })

  return rawList.filter((p) => !p.slug.endsWith('-decant-5ml') && !p.slug.endsWith('-decant-10ml'))
}

export async function getProductBySlug(slug: string): Promise<CatalogProduct | null> {
  const { data } = await publicClient()
    .from('catalog_products')
    .select('*')
    .eq('company_id', INFINITE_SMELLS_COMPANY_ID)
    .eq('slug', slug)
    .maybeSingle()
  if (!data) return null

  const [bottles, wholesaleMap] = await Promise.all([
    getPublicMotherBottles(),
    getPublicWholesalePrices(),
  ])
  const bottle = bottles.find((b) => b.productId === data.id)
  const hasDecants = Boolean(bottle && Number(bottle.remainingMl) >= 5)

  let decantsObj: { size5ml?: DecantOption; size10ml?: DecantOption } | undefined = undefined
  if (bottle && Number(bottle.remainingMl) >= 5) {
    decantsObj = {
      size5ml: {
        size: '5ml',
        price: Number(bottle.price5ml || 450),
        productId: bottle.decant5Id || data.id,
        availableQty: Math.floor(Number(bottle.remainingMl) / 5),
      },
      size10ml: {
        size: '10ml',
        price: Number(bottle.price10ml || 850),
        productId: bottle.decant10Id || data.id,
        availableQty: Math.floor(Number(bottle.remainingMl) / 10),
      },
    }
  }

  const wPrice = wholesaleMap[data.id] ? Number(wholesaleMap[data.id]) : null

  return {
    ...data,
    price: Number(data.price),
    wholesale_price: wPrice && wPrice > 0 ? wPrice : null,
    original_price: data.original_price ? Number(data.original_price) : null,
    discount_percent: data.discount_percent ? Number(data.discount_percent) : 0,
    has_decants: hasDecants,
    remaining_ml: bottle ? Number(bottle.remainingMl) : undefined,
    decants: decantsObj,
  } as CatalogProduct
}

export async function getCategories(): Promise<Category[]> {
  const { data } = await publicClient()
    .from('categories')
    .select('*')
    .eq('company_id', INFINITE_SMELLS_COMPANY_ID)
    .eq('active', true)
    .order('sort_order')
  const cats = ((data ?? []) as Category[])

  // Asegurar que exista la categoría 'Decants' para filtrar en el catálogo
  const hasDecants = cats.some((c) => c.slug === 'decants' || c.slug === 'decant')
  if (!hasDecants) {
    cats.push({
      id: 'cat_decants_filter',
      name: 'Decants',
      slug: 'decants',
      sort_order: 99,
      active: true,
    })
  }
  return cats
}

export async function getPublicStores(): Promise<Store[]> {
  const { data } = await publicClient()
    .from('stores')
    .select('*')
    .eq('company_id', INFINITE_SMELLS_COMPANY_ID)
    .eq('active', true)
    .order('name')
  return ((data ?? []) as Store[])
}

export async function getPublicSettings(): Promise<PublicSettings> {
  const { data } = await publicClient().from('settings').select('key,value')
  const map = new Map<string, unknown>(((data ?? []) as { key: string; value: unknown }[]).map((r) => [r.key, r.value]))
  const wa = String(map.get('whatsapp_number') ?? '').trim()
  const baseFee = Number(map.get('shipping_fee') ?? 150)
  const feeDelivery = map.has('shipping_fee_delivery') ? Number(map.get('shipping_fee_delivery')) : baseFee
  const feeSfm = map.has('shipping_fee_sfm') ? Number(map.get('shipping_fee_sfm')) : baseFee
  const feeOtherCity = map.has('shipping_fee_other_city')
    ? Number(map.get('shipping_fee_other_city'))
    : map.has('shipping_fee_otra_ciudad')
    ? Number(map.get('shipping_fee_otra_ciudad'))
    : 300

  const logoUrl = map.get('logo_url') ? String(map.get('logo_url')) : undefined
  const slogan = map.get('catalog_slogan') ? String(map.get('catalog_slogan')) : undefined
  const instagramUrl = map.get('instagram_url') ? String(map.get('instagram_url')) : undefined
  const tiktokUrl = map.get('tiktok_url') ? String(map.get('tiktok_url')) : undefined
  const facebookUrl = map.get('facebook_url') ? String(map.get('facebook_url')) : undefined

  const wholesaleMinUnits = map.has('wholesale_min_units') ? Number(map.get('wholesale_min_units')) : 3
  const wholesaleMinAmount = map.has('wholesale_min_amount') ? Number(map.get('wholesale_min_amount')) : 0
  const wholesaleEnabled = map.get('wholesale_enabled') !== false

  return {
    name: String(map.get('business_name') ?? BRAND),
    whatsapp: wa || FALLBACK_WHATSAPP,
    logoUrl,
    slogan,
    instagramUrl,
    tiktokUrl,
    facebookUrl,
    shippingFee: feeDelivery,
    shippingRates: {
      delivery: feeDelivery,
      sfm: feeSfm,
      otherCity: feeOtherCity,
    },
    wholesaleMinUnits,
    wholesaleMinAmount,
    wholesaleEnabled,
  }
}
