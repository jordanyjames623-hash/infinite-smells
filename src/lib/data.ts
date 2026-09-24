import { createClient } from '@supabase/supabase-js'
import { FALLBACK_WHATSAPP, BRAND } from './config'
import type { CatalogProduct, Category, PublicSettings } from './types'

function publicClient() {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fmfcepxbpkrbpyivguni.supabase.co").trim();
  const key = (
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZtZmNlcHhicGtyYnB5aXZndW5pIiwicm9sZSI6ImFub24iLCJpYXQiOjE3MDk4Njc1MDMsImV4cCI6MjAyNTQ0MzUwM30._OMupu-jXcACJT-D6YJBtO0JHyhXglomLZwnGo4XrkU"
  ).trim();
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
}

export async function getCatalog(): Promise<CatalogProduct[]> {
  try {
    const { data, error } = await publicClient()
      .from("catalog_products")
      .select("*")
      .order("featured", { ascending: false })
      .order("name");
    if (error || !data) return [];
    
    let invMap = new Map();
    try {
      const { data: invData } = await publicClient().from("inventory").select("product_id, quantity");
      if (invData) invData.forEach(i => invMap.set(i.product_id, i.quantity));
    } catch(e) {}

    return data.map((p: any) => {
      const qty = invMap.get(p.id);
      return { 
        ...p, 
        availability: qty === 0 ? "out" : p.availability,
        price: Number(p.price), 
        original_price: p.original_price ? Number(p.original_price) : null, 
        discount_percent: p.discount_percent ? Number(p.discount_percent) : 0 
      };
    });
  } catch { return []; }
}

export async function getProductBySlug(slug: string): Promise<CatalogProduct | null> {
  try {
    const { data, error } = await publicClient()
      .from("catalog_products")
      .select("*")
      .eq("slug", slug)
      .maybeSingle();
    if (error || !data) return null;
    
    let isOut = false;
    try {
      const { data: invData } = await publicClient().from("inventory").select("quantity").eq("product_id", data.id).maybeSingle();
      if (invData && invData.quantity === 0) isOut = true;
    } catch(e) {}

    return { 
      ...data, 
      availability: isOut ? "out" : data.availability,
      price: Number(data.price) 
    } as CatalogProduct;
  } catch { return null; }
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
  const fallback: PublicSettings = {
    name: typeof BRAND === 'string' ? BRAND : 'Infinite Smells',
    whatsapp: FALLBACK_WHATSAPP || '18092498196',
    shippingFee: 0
  };

  try {
    const { data } = await publicClient()
      .from('settings')
      .select('*')
      .limit(1)
      .maybeSingle();

    if (!data) return fallback;

    const d = data as any;
    return {
      name: d.name || d.business_name || fallback.name,
      whatsapp: d.whatsapp || fallback.whatsapp,
      shippingFee: Number(d.shippingFee ?? d.shipping_fee ?? 0)
    };
  } catch {
    return fallback;
  }
}

export const getSettings = getPublicSettings;
