import { createClient } from '@supabase/supabase-js'
import { FALLBACK_WHATSAPP, BRAND } from './config'
import type { CatalogProduct, Category, PublicSettings } from './types'

// Cliente anónimo y sin caché: el catálogo público solo puede leer la vista
// "catalog_products", las categorías activas y los ajustes marcados como públicos.
function publicClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, { ...init, cache: 'no-store' }) },
  })
}

export async function getCatalog(): Promise<CatalogProduct[]> {
  const { data } = await publicClient()
    .from('catalog_products')
    .select('*')
    .order('featured', { ascending: false })
    .order('name')
  return ((data ?? []) as CatalogProduct[]).map((p) => ({
    ...p,
    price: Number(p.price),
    original_price: p.original_price ? Number(p.original_price) : null,
    discount_percent: p.discount_percent ? Number(p.discount_percent) : 0,
  }))
}

export async function getProductBySlug(slug: string): Promise<CatalogProduct | null> {
  const { data } = await publicClient().from('catalog_products').select('*').eq('slug', slug).maybeSingle()
  return data
    ? ({
        ...data,
        price: Number(data.price),
        original_price: data.original_price ? Number(data.original_price) : null,
        discount_percent: data.discount_percent ? Number(data.discount_percent) : 0,
      } as CatalogProduct)
    : null
}

export async function getCategories(): Promise<Category[]> {
  const { data } = await publicClient().from('categories').select('*').eq('active', true).order('sort_order')
  return (data ?? []) as Category[]
}

export async function getPublicSettings(): Promise<PublicSettings> {
  const { data } = await publicClient().from('settings').select('key,value')
  const map = new Map<string, unknown>(((data ?? []) as { key: string; value: unknown }[]).map((r) => [r.key, r.value]))
  const wa = String(map.get('whatsapp_number') ?? '').trim()
  return {
    name: String(map.get('business_name') ?? BRAND),
    whatsapp: wa || FALLBACK_WHATSAPP,
    shippingFee: Number(map.get('shipping_fee') ?? 0),
  }
}
