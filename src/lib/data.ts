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
  const { data } = await publicClient()
    .from('catalog_products')
    .select('*')
    .order('featured', { ascending: false })
    .order('name');
  return ((data ?? []) as CatalogProduct[]).map((p) => ({ ...p, price: Number(p.price) }));
}

export async function getProductBySlug(slug: string): Promise<CatalogProduct | null> {
  const { data } = await publicClient()
    .from('catalog_products')
    .select('*')
    .eq('slug', slug)
    .maybeSingle();
  return data ? ({ ...data, price: Number(data.price) } as CatalogProduct) : null;
}

export async function getCategories(): Promise<Category[]> {
  const { data } = await publicClient()
    .from('categories')
    .select('*')
    .eq('active', true)
    .order('sort_order');
  return (data ?? []) as Category[];
}

export async function getPublicSettings(): Promise<PublicSettings> {
  const { data } = await publicClient()
    .from('settings')
    .select('*')
    .limit(1)
    .maybeSingle();

  const settingsObj: any = {
    whatsapp: (data as any)?.whatsapp || FALLBACK_WHATSAPP,
    business_name: (data as any)?.business_name || (BRAND as any)?.name || 'Infinite Smells',
    address: (data as any)?.address || (BRAND as any)?.address || '',
    schedule: (data as any)?.schedule || (BRAND as any)?.schedule || '',
    instagram: (data as any)?.instagram || '',
    facebook: (data as any)?.facebook || '',
    tiktok: (data as any)?.tiktok || ''
  };

  return settingsObj as PublicSettings;
}

export const getSettings = getPublicSettings;
