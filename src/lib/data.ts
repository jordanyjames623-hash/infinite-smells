import { unstable_noStore as noStore } from 'next/cache';
import { createClient } from '@supabase/supabase-js'
import { FALLBACK_WHATSAPP, BRAND } from './config'
import type { CatalogProduct, Category, PublicSettings } from './types'

// Cliente anónimo y sin caché: el catálogo público solo puede leer la vista
// "catalog_products", las categorías activas y los ajustes marcados como públicos.
function publicClient() {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fmfcepxbpkrbpyivguni.supabase.co").trim();
  const key = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZtZmNlcHhicGtyYnB5aXZndW5pIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODk4Njc1MDMsImV4cCI6MjEwNTQ0MzUwM30._OMupu-jXcACJT-D6YJBtO0JHyhXglomLZwnGo4XrkU").trim();
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, { ...init, next: { revalidate: 60 } }) },
  })
}

export async function getCatalog(): Promise<CatalogProduct[]> {
  const { data } = await publicClient()
    .from('catalog_products')
    .select('*')
    .order('featured', { ascending: false })
    .order('name')
  return ((data ?? []) as CatalogProduct[]).map((p) => ({ ...p, price: Number(p.price) }))
}

export async function getProductBySlug(slug: string) {
  noStore();: Promise<CatalogProduct | null> {
  const { data } = await publicClient().from('catalog_products').select('*').eq('slug', slug).maybeSingle()
  return data ? ({ ...data, price: Number(data.price) } as CatalogProduct) : null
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
