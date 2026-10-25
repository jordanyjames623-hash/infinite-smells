export interface ParsedHost {
  host: string
  subdomain: string | null
  isAdminHost: boolean
  isRootDomain: boolean
  isClientSubdomain: boolean
  isTransitionHost: boolean
}

export interface CachedTenant {
  id: string
  slug: string
  name: string
  active: boolean
  settings?: Record<string, unknown>
  cachedAt: number
}

// Cache en memoria con TTL de 5 minutos (300 segundos)
const tenantCache = new Map<string, CachedTenant | null>()
const CACHE_TTL_MS = 5 * 60 * 1000

export const FALLBACK_COMPANY_ID = 'c0000000-0000-0000-0000-000000000001'

/**
 * Retorna el ID de la empresa principal (dueño).
 * Valida la existencia de NEXT_PUBLIC_COMPANY_ID y emite alerta si falta.
 */
export function getOwnerCompanyId(): string {
  const configured = (process.env.NEXT_PUBLIC_COMPANY_ID || '').trim()
  if (!configured) {
    if (typeof window === 'undefined') {
      console.error(
        '[TENANT] NEXT_PUBLIC_COMPANY_ID no configurado o inválido. Configúralo en Vercel con el UUID real de la empresa de public.companies.'
      )
    }
    return FALLBACK_COMPANY_ID
  }
  return configured
}

export const INFINITE_SMELLS_COMPANY_ID = getOwnerCompanyId()

/**
 * Analiza el hostname de la petición para determinar el tipo de host y subdominio.
 */
export function parseHost(rawHost: string | null | undefined): ParsedHost {
  const host = (rawHost || '').split(':')[0].toLowerCase().trim()

  // 1. Host administrativo dedicado (producción y desarrollo local)
  if (host === 'admin.infinite-smells.com' || host === 'admin.localhost') {
    return {
      host,
      subdomain: 'admin',
      isAdminHost: true,
      isRootDomain: false,
      isClientSubdomain: false,
      isTransitionHost: false,
    }
  }

  // 2. Dominio raíz del dueño (catálogo oficial Infinite Smells)
  if (host === 'infinite-smells.com' || host === 'www.infinite-smells.com') {
    return {
      host,
      subdomain: null,
      isAdminHost: false,
      isRootDomain: true,
      isClientSubdomain: false,
      isTransitionHost: false,
    }
  }

  // 3. Subdominios de clientes en infinite-smells.com (ej: cliente1.infinite-smells.com)
  if (host.endsWith('.infinite-smells.com')) {
    const sub = host.slice(0, -'.infinite-smells.com'.length).trim()
    if (sub && sub !== 'www' && sub !== 'admin') {
      return {
        host,
        subdomain: sub,
        isAdminHost: false,
        isRootDomain: false,
        isClientSubdomain: true,
        isTransitionHost: false,
      }
    }
    return {
      host,
      subdomain: null,
      isAdminHost: false,
      isRootDomain: true,
      isClientSubdomain: false,
      isTransitionHost: false,
    }
  }

  // 4. Subdominios locales para pruebas (ej: cliente1.localhost)
  if (host.endsWith('.localhost')) {
    const sub = host.slice(0, -'.localhost'.length).trim()
    if (sub && sub !== 'www' && sub !== 'admin') {
      return {
        host,
        subdomain: sub,
        isAdminHost: false,
        isRootDomain: false,
        isClientSubdomain: true,
        isTransitionHost: false,
      }
    }
  }

  // 5. Host de transición (infinite-smells-gmss.vercel.app, *.vercel.app, localhost, 127.0.0.1)
  return {
    host,
    subdomain: null,
    isAdminHost: false,
    isRootDomain: true,
    isClientSubdomain: false,
    isTransitionHost: true,
  }
}

/**
 * Consulta la caché en memoria para una empresa por slug.
 */
export function getCachedTenant(slug: string): CachedTenant | null | undefined {
  const clean = slug.toLowerCase().trim()
  const entry = tenantCache.get(clean)
  if (entry === undefined) return undefined
  if (Date.now() - (entry?.cachedAt || 0) > CACHE_TTL_MS) {
    tenantCache.delete(clean)
    return undefined
  }
  return entry
}

/**
 * Guarda en caché el resultado de resolución de un tenant por 60s.
 */
export function setCachedTenant(slug: string, tenant: CachedTenant | null): void {
  const clean = slug.toLowerCase().trim()
  if (tenant) {
    tenantCache.set(clean, { ...tenant, cachedAt: Date.now() })
  } else {
    // Cachear resultado negativo (404) temporalmente para evitar flooding a DB
    tenantCache.set(clean, null)
  }
}
