import { createClient } from '@supabase/supabase-js'
import { FALLBACK_WHATSAPP, BRAND } from './config'
import type { CatalogProduct, Category, PublicSettings } from './types'

function publicClient() {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fmfcepxbpkrbpyivguni.supabase.co").trim();
  const key = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZtZmNlcHhicGtyYnB5aXZndW5pIiwicm9sZSI6ImFub24iLCJpYXQiOjE3MDk4Njc1MDMsImV4cCI6MjAyNTQ0MzUwM30._OMupu-jXcAEN4yX_T4nC_77W0sN1bQd3R1z3F9h8").trim();
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
}

export async function getCatalog(): Promise<CatalogProduct[]> {
  try {
    const { data, error } = await publicClient()
      .from('catalog_products')
      .select('*')
      .order('featured', { ascending: false })
      .order('name');
    if (error || !data) return [];
    return data.map((p: any) => ({ ...p, price: Number(p.price) }));
  } catch {
    return [];
  }
}

export async function getProductBySlug(slug: string): Promise<CatalogProduct | null> {
  try {
    const { data, error } = await publicClient()
      .from('catalog_products')
      .select('*')
      .eq('slug', slug)
      .maybeSingle();
    if (error || !data) return null;
    return { ...data, price: Number(data.price) } as CatalogProduct;
  } catch {
    return null;
  }
}

export async function getCategories(): Promise<Category[]> {
  try {
    const { data, error } = await publicClient()
      .from('categories')
      .select('*')
      .eq('active', true)
      .order('sort_order');
    return (data ?? []) as Category[];
  } catch {
    return [];
  }
}

export async function getPublicSettings(): Promise<PublicSettings> {
  try {
    const { data } = await publicClient()
      .from('settings')
      .select('*')
      .limit(1)
      .maybeSingle();

    const d = data as any;
    const settings = {
      name: d?.name || (BRAND as any)?.name || 'Infinite Smells',
      whatsapp: d?.whatsapp || FALLBACK_WHATSAPP,
      shippingFee: Number(d?.shippingFee ?? d?.shipping_fee ?? 0),
      address: d?.address || (BRAND as any)?.address || '',
      schedule: d?.schedule || (BRAND as any)?.schedule || '',
      instagram: d?.instagram || '',
      facebook: d?.facebook || '',
      tiktok: d?.tiktok || ''
    };

    return settings as unknown as PublicSettings;
  } catch {
    return {
      name: (BRAND as any)?.name || 'Infinite Smells',
      whatsapp: FALLBACK_WHATSAPP,
      shippingFee: 0,
      address: (BRAND as any)?.address || '',
      schedule: (BRAND as any)?.schedule || '',
      instagram: '',
      facebook: '',
      tiktok: ''
    } as unknown as PublicSettings;
  }
}

export const getSettings = getPublicSettings;
