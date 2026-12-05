import { cache } from 'react'
import { createClient } from '@supabase/supabase-js'
import { headers } from 'next/headers'
import { getAdminClient } from '@/lib/supabase/admin'
import { FALLBACK_WHATSAPP, BRAND } from './config'
import type { CatalogProduct, Category, PublicSettings, DecantOption, Store, Company, BankAccount } from './types'
import type { MotherBottle } from '@/actions/decants'

// ID de la empresa Infinite Smells en la base de datos multiempresa SaaS
export const INFINITE_SMELLS_COMPANY_ID =
  process.env.NEXT_PUBLIC_COMPANY_ID || 'c0000000-0000-0000-0000-000000000001'

// Caché en memoria para evitar cascadas y llamadas redundantes a Supabase en SSR
const TTL_MS = 5 * 60 * 1000 // 5 minutos
const companyCache = new Map<string, { data: Company | null; expiresAt: number }>()
const publicSettingsCache = new Map<string, { data: PublicSettings; expiresAt: number }>()
const categoriesCache = new Map<string, { data: Category[]; expiresAt: number }>()
const storesCache = new Map<string, { data: Store[]; expiresAt: number }>()

export function invalidatePublicCache(companyId?: string) {
  if (companyId) {
    const clean = companyId.toLowerCase()
    companyCache.delete(clean)
    publicSettingsCache.delete(clean)
    categoriesCache.delete(clean)
    storesCache.delete(clean)
  } else {
    companyCache.clear()
    publicSettingsCache.clear()
    categoriesCache.clear()
    storesCache.clear()
  }
}

// Cliente anónimo para consultas públicas
function publicClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, { ...init, cache: 'no-store' }) },
  })
}

// Cliente seguro para resolver inquilinos (Tenants) en SSR
function serverClient() {
  try {
    return getAdminClient()
  } catch {
    return publicClient()
  }
}

/**
 * Busca y retorna la empresa por su ID o por su slug alfanumérico único.
 * Optimizado con React cache() y caché en memoria con TTL de 60s.
 */
export const getCompanyBySlugOrId = cache(async function getCompanyBySlugOrId(slugOrId?: string): Promise<Company | null> {
  if (!slugOrId) return null
  const clean = slugOrId.toLowerCase().trim()

  const cached = companyCache.get(clean)
  if (cached && Date.now() < cached.expiresAt) {
    return cached.data
  }

  try {
    const db = serverClient()
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clean)
    if (isUuid) {
      const { data } = await db.from('companies').select('*').eq('id', clean).maybeSingle()
      if (data) {
        const comp = data as Company
        companyCache.set(clean, { data: comp, expiresAt: Date.now() + TTL_MS })
        if (comp.slug) companyCache.set(comp.slug.toLowerCase(), { data: comp, expiresAt: Date.now() + TTL_MS })
        return comp
      }
    }

    // Coincidencia rápida en una sola consulta
    const { data } = await db
      .from('companies')
      .select('*')
      .or(`slug.eq.${clean},slug.ilike.${clean}%,name.ilike.${clean.replace(/-/g, ' ')}%`)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    const result = (data as Company) || null
    companyCache.set(clean, { data: result, expiresAt: Date.now() + TTL_MS })
    if (result?.id) companyCache.set(result.id, { data: result, expiresAt: Date.now() + TTL_MS })
    if (result?.slug) companyCache.set(result.slug.toLowerCase(), { data: result, expiresAt: Date.now() + TTL_MS })
    return result
  } catch (err) {
    console.error('Error buscando empresa por slug/id:', err)
    return null
  }
})

/**
 * Resuelve la empresa activa para el catálogo público.
 * Deduplicado por petición (React cache).
 */
export const resolveCompany = cache(async function resolveCompany(companyIdOrSlug?: string): Promise<{
  company: Company | null
  companyId: string
  isMaster: boolean
}> {
  let target = companyIdOrSlug

  // Si no se pasó explícitamente, intentar resolver desde los headers inyectados por el middleware
  if (!target) {
    try {
      const h = headers()
      const headerCompanyId = h.get('x-company-id')
      const headerCompanySlug = h.get('x-company-slug')
      if (headerCompanyId) {
        target = headerCompanyId
      } else if (headerCompanySlug) {
        target = headerCompanySlug
      }
    } catch {
      // Fuera del contexto de request en Next.js
    }
  }

  if (!target || target === 'infinite-smells' || target === INFINITE_SMELLS_COMPANY_ID) {
    let master = await getCompanyBySlugOrId(INFINITE_SMELLS_COMPANY_ID)
    if (!master) {
      master = await getCompanyBySlugOrId('infinite-smells')
    }
    const resolvedId = master?.id || INFINITE_SMELLS_COMPANY_ID
    return {
      company: master,
      companyId: resolvedId,
      isMaster: true,
    }
  }

  const found = await getCompanyBySlugOrId(target)
  if (found) {
    const isMaster = found.id === INFINITE_SMELLS_COMPANY_ID || found.slug === 'infinite-smells'
    return { company: found, companyId: found.id, isMaster }
  }

  // Fallback si no encuentra el target: retornar la empresa principal
  let master = await getCompanyBySlugOrId(INFINITE_SMELLS_COMPANY_ID)
  if (!master) {
    master = await getCompanyBySlugOrId('infinite-smells')
  }
  const resolvedId = master?.id || INFINITE_SMELLS_COMPANY_ID
  return { company: master, companyId: resolvedId, isMaster: true }
})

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

export async function getPublicWholesalePrices2(): Promise<Record<string, number>> {
  try {
    const { data } = await publicClient()
      .from('settings')
      .select('value')
      .eq('key', 'product_wholesale_prices_2')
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

/**
 * Obtiene el catálogo de productos de la empresa indicada.
 * Optimizado para enviar un payload ligero a las tarjetas del catálogo sin campos pesados redundantes.
 */
export async function getCatalog(companyIdOrSlug?: string): Promise<CatalogProduct[]> {
  const { companyId, isMaster } = await resolveCompany(companyIdOrSlug)
  const db = serverClient()

  let prodsQuery = db.from('catalog_products').select('*')
  if (isMaster) {
    prodsQuery = prodsQuery.or(`company_id.eq.${companyId},company_id.is.null`)
  } else {
    prodsQuery = prodsQuery.eq('company_id', companyId)
  }

  // 1. Obtener sucursales activas de la empresa para sincronizar el stock real
  let storesQuery = db.from('stores').select('id, name, is_online, active')
  if (isMaster) {
    storesQuery = storesQuery.or(`company_id.eq.${companyId},company_id.is.null`)
  } else {
    storesQuery = storesQuery.eq('company_id', companyId)
  }

  const [prodsRes, bottles, wholesaleMap, wholesaleMap2, storesRes] = await Promise.all([
    prodsQuery.order('featured', { ascending: false }).order('name'),
    isMaster ? getPublicMotherBottles() : Promise.resolve([]),
    isMaster ? getPublicWholesalePrices() : Promise.resolve<Record<string, number>>({}),
    isMaster ? getPublicWholesalePrices2() : Promise.resolve<Record<string, number>>({}),
    storesQuery,
  ])

  if (prodsRes.error) {
    console.error('[getCatalog] Error cargando catalog_products:', prodsRes.error.message || prodsRes.error)
  }

  let prodsList = (prodsRes.data ?? []) as any[]

  if (prodsList.length === 0) {
    try {
      let fallbackQ = db.from('products').select('*')
      if (isMaster) {
        fallbackQ = fallbackQ.or(`company_id.eq.${companyId},company_id.is.null`)
      } else {
        fallbackQ = fallbackQ.eq('company_id', companyId)
      }
      const { data: fbData, error: fbErr } = await fallbackQ.order('featured', { ascending: false }).order('name')
      if (fbErr) {
        console.error('[getCatalog] Error en fallback directo a products:', fbErr.message || fbErr)
      } else if (fbData && fbData.length > 0) {
        prodsList = fbData
      }
    } catch (fbErr) {
      console.error('[getCatalog] Excepción en fallback directo a products:', fbErr)
    }
  }

  const activeStores = (storesRes.data ?? []).filter((s) => s.active)
  let onlineStore = activeStores.find((s) => s.is_online)

  if (!onlineStore && activeStores.length > 0) {
    const firstStore = activeStores[0]
    try {
      await db.from('stores').update({ is_online: true }).eq('id', firstStore.id)
      firstStore.is_online = true
      onlineStore = firstStore
    } catch {}
  }

  // Fuente única de verdad: consultar todas las sucursales activas de la empresa
  const targetStoreIds = activeStores.map((s) => s.id)

  // 2. Consultar inventario real directamente en la tabla inventory
  const stockByProduct = new Map<string, number>()
  if (targetStoreIds.length > 0) {
    const { data: invRows } = await db
      .from('inventory')
      .select('product_id, quantity')
      .in('store_id', targetStoreIds)

    for (const inv of invRows ?? []) {
      const current = stockByProduct.get(inv.product_id) ?? 0
      stockByProduct.set(inv.product_id, current + Number(inv.quantity || 0))
    }
  } else {
    const prodIds = prodsList.map((p) => p.id)
    if (prodIds.length > 0) {
      const { data: invRows } = await db
        .from('inventory')
        .select('product_id, quantity')
        .in('product_id', prodIds)

      for (const inv of invRows ?? []) {
        const current = stockByProduct.get(inv.product_id) ?? 0
        stockByProduct.set(inv.product_id, current + Number(inv.quantity || 0))
      }
    }
  }

  const bottlesByProduct = new Map<string, MotherBottle>()
  for (const b of bottles) {
    if (b.productId) bottlesByProduct.set(b.productId, b)
  }

  const variantCounts = new Map<string, number>()
  for (const item of prodsList) {
    if ((item as any).parent_id) {
      variantCounts.set((item as any).parent_id, (variantCounts.get((item as any).parent_id) || 0) + 1)
    }
  }

  const rawList = prodsList.map((p) => {
    const bottle = bottlesByProduct.get(p.id)
    const hasDecants = Boolean(bottle && Number(bottle.remainingMl) >= 5)

    const realStock = stockByProduct.get(p.id)
    let inStock = false
    let availability: 'in' | 'low' | 'out' = 'out'

    // Si existen sucursales activas o datos en inventory, manda la existencia física real
    if (targetStoreIds.length > 0 || stockByProduct.size > 0) {
      const qty = realStock ?? 0
      inStock = qty > 0
      availability = qty <= 0 ? 'out' : qty <= 3 ? 'low' : 'in'
    } else {
      inStock = Boolean(p.in_stock)
      availability = p.availability || (inStock ? 'in' : 'out')
    }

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

    const wPrice = wholesaleMap[p.id]
      ? Number(wholesaleMap[p.id])
      : p.wholesale_price
      ? Number(p.wholesale_price)
      : null

    const wPrice2 = wholesaleMap2[p.id]
      ? Number(wholesaleMap2[p.id])
      : (p as any).wholesale_price_2
      ? Number((p as any).wholesale_price_2)
      : null

    const rawBrand = p.brand ? p.brand.trim() : null
    const normalizedBrand =
      rawBrand && (rawBrand.toUpperCase() === 'LATAFFA' || rawBrand.toUpperCase() === 'LATTAFA')
        ? 'LATTAFA'
        : rawBrand

    return {
      ...p,
      brand: normalizedBrand,
      // Reducción quirúrgica de peso de payload: en la grilla del catálogo solo se necesita un extracto ligero
      description: p.description ? String(p.description).slice(0, 80) : null,
      price: Number(p.price),
      wholesale_price: wPrice && wPrice > 0 ? wPrice : null,
      wholesale_price_2: wPrice2 && wPrice2 > 0 ? wPrice2 : null,
      original_price: p.original_price ? Number(p.original_price) : null,
      discount_percent: p.discount_percent ? Number(p.discount_percent) : 0,
      in_stock: inStock,
      availability,
      has_decants: hasDecants,
      remaining_ml: bottle ? Number(bottle.remainingMl) : undefined,
      decants: decantsObj,
      size_type: p.size_type || null,
      size_value: p.size_value || null,
      parent_id: p.parent_id || null,
      variant_count: variantCounts.get(p.id) || 0,
    } as CatalogProduct
  })

  return rawList.filter((p) => !p.slug.endsWith('-decant-5ml') && !p.slug.endsWith('-decant-10ml'))
}

/**
 * Obtiene el detalle completo de un producto por su slug, con su descripción íntegra e inventario.
 */
export async function getProductBySlug(slug: string, companyIdOrSlug?: string): Promise<CatalogProduct | null> {
  const { companyId, isMaster } = await resolveCompany(companyIdOrSlug)
  const db = serverClient()

  let query = db.from('catalog_products').select('*').eq('slug', slug)
  if (isMaster) {
    query = query.or(`company_id.eq.${companyId},company_id.is.null`)
  } else {
    query = query.eq('company_id', companyId)
  }

  let { data, error: catErr } = await query.maybeSingle()
  if (catErr) {
    console.error('[getProductBySlug] Error en catalog_products:', catErr.message || catErr)
  }

  if (!data) {
    let pQ = db.from('products').select('*').eq('slug', slug)
    if (isMaster) {
      pQ = pQ.or(`company_id.eq.${companyId},company_id.is.null`)
    } else {
      pQ = pQ.eq('company_id', companyId)
    }
    const { data: pData, error: pErr } = await pQ.maybeSingle()
    if (pErr) console.error('[getProductBySlug] Error en fallback directo a products:', pErr)
    if (!pData) return null
    data = pData
  }

  try {
    const { data: prodData } = await db.from('products').select('*').eq('id', data.id).maybeSingle()
    const foundDesc =
      prodData?.description ||
      prodData?.descripcion ||
      prodData?.descripción ||
      prodData?.notes ||
      data.description ||
      (data as any).descripcion ||
      (data as any).descripción ||
      (data as any).notes

    if (foundDesc) {
      data.description = String(foundDesc).trim()
      ;(data as any).descripcion = data.description
    }

    const currentBrand = prodData?.brand || data.brand
    if (
      currentBrand &&
      (currentBrand.trim().toUpperCase() === 'LATAFFA' || currentBrand.trim().toUpperCase() === 'LATTAFA')
    ) {
      data.brand = 'LATTAFA'
    }
  } catch (err) {
    console.error('Error sincronizando detalles de producto:', err)
  }

  // Sincronizar inventario real
  let storesQuery = db.from('stores').select('id, name, is_online, active')
  if (isMaster) {
    storesQuery = storesQuery.or(`company_id.eq.${companyId},company_id.is.null`)
  } else {
    storesQuery = storesQuery.eq('company_id', companyId)
  }

  const [bottles, wholesaleMap, wholesaleMap2, storesRes] = await Promise.all([
    isMaster ? getPublicMotherBottles() : Promise.resolve([]),
    isMaster ? getPublicWholesalePrices() : Promise.resolve<Record<string, number>>({}),
    isMaster ? getPublicWholesalePrices2() : Promise.resolve<Record<string, number>>({}),
    storesQuery,
  ])

  const activeStores = (storesRes.data ?? []).filter((s) => s.active)
  // Fuente única de verdad: consultar todas las sucursales activas de la empresa (igual que getCatalog)
  const targetStoreIds = activeStores.map((s) => s.id)

  let inStock = false
  let availability: 'in' | 'low' | 'out' = 'out'

  let realStock: number | undefined = undefined
  if (targetStoreIds.length > 0) {
    const { data: invRows } = await db
      .from('inventory')
      .select('quantity')
      .eq('product_id', data.id)
      .in('store_id', targetStoreIds)
    if (invRows && invRows.length > 0) {
      realStock = invRows.reduce((acc, r) => acc + Number(r.quantity || 0), 0)
    } else {
      realStock = 0
    }
  } else {
    const { data: invRows } = await db
      .from('inventory')
      .select('quantity')
      .eq('product_id', data.id)
    if (invRows && invRows.length > 0) {
      realStock = invRows.reduce((acc, r) => acc + Number(r.quantity || 0), 0)
    }
  }

  if (targetStoreIds.length > 0 || realStock !== undefined) {
    const qty = realStock ?? 0
    inStock = qty > 0
    availability = qty <= 0 ? 'out' : qty <= 3 ? 'low' : 'in'
  } else {
    inStock = Boolean(data.in_stock)
    availability = data.availability || (inStock ? 'in' : 'out')
  }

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

  const wPrice = wholesaleMap[data.id]
    ? Number(wholesaleMap[data.id])
    : data.wholesale_price
    ? Number(data.wholesale_price)
    : null

  const wPrice2 = wholesaleMap2[data.id]
    ? Number(wholesaleMap2[data.id])
    : (data as any).wholesale_price_2
    ? Number((data as any).wholesale_price_2)
    : null

  const parentId = (data as any).parent_id || data.id
  let rawVariants: any[] = []
  const variantStockMap = new Map<string, number>()
  try {
    let vQuery = db.from('products').select('*')
    if (isMaster) {
      vQuery = vQuery.or(`company_id.eq.${companyId},company_id.is.null`)
    } else {
      vQuery = vQuery.eq('company_id', companyId)
    }
    vQuery = vQuery.or(`id.eq.${parentId},parent_id.eq.${parentId}`).eq('active', true)
    const { data: vList } = await vQuery.order('price', { ascending: true })
    rawVariants = vList || []

    const variantIds = rawVariants.map((v) => v.id)
    if (variantIds.length > 0) {
      let invQ = db.from('inventory').select('product_id, quantity').in('product_id', variantIds)
      if (targetStoreIds.length > 0) {
        invQ = invQ.in('store_id', targetStoreIds)
      }
      const { data: vInvRows } = await invQ
      if (vInvRows) {
        for (const r of vInvRows) {
          variantStockMap.set(r.product_id, (variantStockMap.get(r.product_id) || 0) + Number(r.quantity || 0))
        }
      }
    }
  } catch (err) {
    console.warn('Error cargando variantes:', err)
  }

  const mappedVariants: CatalogProduct[] = rawVariants
    .filter((v) => !v.slug?.endsWith('-decant-5ml') && !v.slug?.endsWith('-decant-10ml'))
    .map((v) => {
      let vInStock = false
      let vAvail: 'in' | 'low' | 'out' = 'out'
      if (targetStoreIds.length > 0 || variantStockMap.size > 0) {
        const s = variantStockMap.get(v.id) ?? 0
        vInStock = s > 0
        vAvail = s <= 0 ? 'out' : s <= 3 ? 'low' : 'in'
      } else {
        vInStock = Boolean(v.in_stock ?? true)
        vAvail = (v.availability as any) || (vInStock ? 'in' : 'out')
      }
      return {
        ...v,
        price: Number(v.price),
        wholesale_price: wholesaleMap[v.id]
          ? Number(wholesaleMap[v.id])
          : v.wholesale_price
          ? Number(v.wholesale_price)
          : null,
        wholesale_price_2: wholesaleMap2[v.id]
          ? Number(wholesaleMap2[v.id])
          : (v as any).wholesale_price_2
          ? Number((v as any).wholesale_price_2)
          : null,
        original_price: v.original_price ? Number(v.original_price) : null,
        discount_percent: v.discount_percent ? Number(v.discount_percent) : 0,
        in_stock: vInStock,
        availability: vAvail,
        size_type: v.size_type || null,
        size_value: v.size_value || null,
        parent_id: v.parent_id || null,
      } as CatalogProduct
    })

  const hasVariantsInStock = mappedVariants.length > 0 && mappedVariants.some((mv) => mv.in_stock)
  const effectiveInStock = mappedVariants.length > 1 ? hasVariantsInStock : inStock
  const effectiveAvailability = mappedVariants.length > 1
    ? (hasVariantsInStock ? (mappedVariants.some((mv) => mv.availability === 'in') ? 'in' : 'low') : 'out')
    : availability

  return {
    ...data,
    price: Number(data.price),
    wholesale_price: wPrice && wPrice > 0 ? wPrice : null,
    wholesale_price_2: wPrice2 && wPrice2 > 0 ? wPrice2 : null,
    original_price: data.original_price ? Number(data.original_price) : null,
    discount_percent: data.discount_percent ? Number(data.discount_percent) : 0,
    in_stock: effectiveInStock,
    availability: effectiveAvailability,
    has_decants: hasDecants,
    remaining_ml: bottle ? Number(bottle.remainingMl) : undefined,
    decants: decantsObj,
    size_type: (data as any).size_type || null,
    size_value: (data as any).size_value || null,
    parent_id: (data as any).parent_id || null,
    variants: mappedVariants.length > 1 ? mappedVariants : [],
    variant_count: mappedVariants.length > 1 ? mappedVariants.length : 0,
  } as CatalogProduct
}

/**
 * Obtiene las categorías de la empresa activa con caché de 60s.
 */
export async function getCategories(companyIdOrSlug?: string): Promise<Category[]> {
  const { companyId, isMaster } = await resolveCompany(companyIdOrSlug)
  const cacheKey = companyId.toLowerCase()
  const cached = categoriesCache.get(cacheKey)
  if (cached && Date.now() < cached.expiresAt) {
    return cached.data
  }

  const db = serverClient()

  let query = db.from('categories').select('*').eq('active', true)
  if (isMaster) {
    query = query.or(`company_id.eq.${companyId},company_id.is.null`)
  } else {
    query = query.eq('company_id', companyId)
  }

  const { data } = await query.order('sort_order')
  const cats = (data ?? []) as Category[]

  const hasDecants = cats.some((c) => c.slug === 'decants' || c.slug === 'decant')
  if (!hasDecants && isMaster) {
    cats.push({
      id: 'cat_decants_filter',
      name: 'Decants',
      slug: 'decants',
      sort_order: 99,
      active: true,
    })
  }

  categoriesCache.set(cacheKey, { data: cats, expiresAt: Date.now() + TTL_MS })
  return cats
}

export async function getPublicStores(companyIdOrSlug?: string): Promise<Store[]> {
  const { companyId, isMaster } = await resolveCompany(companyIdOrSlug)
  const cacheKey = companyId.toLowerCase()
  const cached = storesCache.get(cacheKey)
  if (cached && Date.now() < cached.expiresAt) {
    return cached.data
  }

  const db = serverClient()

  let query = db.from('stores').select('*').eq('active', true)
  if (isMaster) {
    query = query.or(`company_id.eq.${companyId},company_id.is.null`)
  } else {
    query = query.eq('company_id', companyId)
  }

  const { data } = await query.order('name')
  const stores = (data ?? []) as Store[]
  storesCache.set(cacheKey, { data: stores, expiresAt: Date.now() + TTL_MS })
  return stores
}

/**
 * Obtiene los ajustes públicos según la empresa activa.
 * Memorizado por petición y en memoria con TTL de 60s.
 */
export const getPublicSettings = cache(async function getPublicSettings(companyIdOrSlug?: string): Promise<PublicSettings> {
  const { company, companyId, isMaster } = await resolveCompany(companyIdOrSlug)
  const cacheKey = companyId.toLowerCase()
  const cached = publicSettingsCache.get(cacheKey)
  if (cached && Date.now() < cached.expiresAt) {
    return cached.data
  }

  const db = serverClient()

  let activeTemplate: import('./types').TemplateBranding | null = null
  const targetTemplateId = company?.active_template_id

  if (targetTemplateId) {
    try {
      const { data: tmpl } = await db
        .from('templates')
        .select('id, name, logo_url, primary_color, secondary_color, accent_color, font_family, banner_url, is_active')
        .eq('id', targetTemplateId)
        .eq('is_active', true)
        .maybeSingle()

      if (tmpl) {
        activeTemplate = {
          id: tmpl.id,
          name: tmpl.name,
          logoUrl: tmpl.logo_url || null,
          primaryColor: tmpl.primary_color,
          secondaryColor: tmpl.secondary_color || null,
          accentColor: tmpl.accent_color || null,
          fontFamily: tmpl.font_family || null,
          bannerUrl: tmpl.banner_url || null,
        }
      }
    } catch {}
  }

  if (!isMaster && company) {
    const map = (company.settings as Record<string, unknown>) || {}
    const wa = String(map.whatsapp_number ?? company.phone ?? '').trim()
    const baseFee = Number(map.shipping_fee ?? 150)
    const feeDelivery = map.shipping_fee_delivery !== undefined ? Number(map.shipping_fee_delivery) : baseFee
    const feeSfm = map.shipping_fee_sfm !== undefined ? Number(map.shipping_fee_sfm) : baseFee
    const feeOtherCity =
      map.shipping_fee_other_city !== undefined
        ? Number(map.shipping_fee_other_city)
        : map.shipping_fee_otra_ciudad !== undefined
        ? Number(map.shipping_fee_otra_ciudad)
        : 300

    const logoUrl = activeTemplate?.logoUrl || company.logo_url || (map.logo_url ? String(map.logo_url) : undefined)
    const slogan = map.catalog_slogan ? String(map.catalog_slogan) : undefined
    const instagramUrl = map.instagram_url ? String(map.instagram_url) : undefined
    const tiktokUrl = map.tiktok_url ? String(map.tiktok_url) : undefined
    const facebookUrl = map.facebook_url ? String(map.facebook_url) : undefined

    const wholesaleMinUnits = map.wholesale_min_units !== undefined ? Number(map.wholesale_min_units) : 3
    const wholesaleMinAmount = map.wholesale_min_amount !== undefined ? Number(map.wholesale_min_amount) : 0
    const wholesaleEnabled = map.wholesale_enabled !== false

    let bankAccounts: BankAccount[] = []
    if (Array.isArray(map.bank_accounts)) {
      bankAccounts = (map.bank_accounts as BankAccount[]).filter(
        (b) => b && typeof b === 'object' && b.bank && b.account,
      )
    }

    const result: PublicSettings = {
      name: activeTemplate?.name || company.name || String(map.business_name ?? BRAND),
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
      bankAccounts,
      template: activeTemplate,
    }

    publicSettingsCache.set(cacheKey, { data: result, expiresAt: Date.now() + TTL_MS })
    return result
  }

  // Ajustes de Infinite Smells (matriz)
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

  const logoUrl = activeTemplate?.logoUrl || (map.get('logo_url') ? String(map.get('logo_url')) : undefined)
  const slogan = map.get('catalog_slogan') ? String(map.get('catalog_slogan')) : undefined
  const instagramUrl = map.get('instagram_url') ? String(map.get('instagram_url')) : undefined
  const tiktokUrl = map.get('tiktok_url') ? String(map.get('tiktok_url')) : undefined
  const facebookUrl = map.get('facebook_url') ? String(map.get('facebook_url')) : undefined

  const wholesaleMinUnits = map.has('wholesale_min_units') ? Number(map.get('wholesale_min_units')) : 3
  const wholesaleMinAmount = map.has('wholesale_min_amount') ? Number(map.get('wholesale_min_amount')) : 0
  const wholesaleEnabled = map.get('wholesale_enabled') !== false

  let bankAccounts: BankAccount[] = []
  const rawBankVal = map.get('bank_accounts')
  if (Array.isArray(rawBankVal)) {
    bankAccounts = (rawBankVal as BankAccount[]).filter((b) => b && typeof b === 'object' && b.bank && b.account)
  } else if (typeof rawBankVal === 'string') {
    try {
      const parsed = JSON.parse(rawBankVal)
      if (Array.isArray(parsed)) {
        bankAccounts = parsed.filter((b: any) => b && typeof b === 'object' && b.bank && b.account)
      }
    } catch {}
  }

  if (bankAccounts.length === 0 && (!rawBankVal || rawBankVal === '')) {
    bankAccounts = [
      {
        id: 'banreservas',
        bank: 'Banreservas',
        type: 'Cta. Ahorros',
        account: '9607214953',
        holder: 'Jordany Castaños',
        cedula: '402-0658195-7',
      },
      {
        id: 'bhd',
        bank: 'Banco BHD',
        type: 'Cta. Ahorros',
        account: '35905750021',
        holder: 'Jordany Castaños',
        cedula: '402-0658195-7',
      },
      {
        id: 'popular',
        bank: 'Banco Popular',
        type: 'Cta. Ahorros',
        account: '846275493',
        holder: 'Jordany Castaños Genao',
        cedula: '402-0658195-7',
      },
    ]
  }

  const result: PublicSettings = {
    name: activeTemplate?.name || String(map.get('business_name') ?? BRAND),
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
    bankAccounts,
    template: activeTemplate,
  }

  publicSettingsCache.set(cacheKey, { data: result, expiresAt: Date.now() + TTL_MS })
  return result
})
