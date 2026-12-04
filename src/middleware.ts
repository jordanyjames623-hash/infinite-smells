import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import {
  parseHost,
  getCachedTenant,
  setCachedTenant,
  getOwnerCompanyId,
  type CachedTenant,
} from '@/lib/tenant'

interface CookieToSet {
  name: string
  value: string
  options?: Record<string, unknown>
}

interface CachedMiddlewareAuth {
  uid: string
  email: string
  role: string
  active: boolean
  isSuperAdmin: boolean
  tfp: string
  exp: number
}

// 30 días de persistencia garantizada para tokens de sesión (2,592,000 segundos)
const THIRTY_DAYS_SECONDS = 60 * 60 * 24 * 30

// Caché de sesión + perfil en middleware (90 segundos) para evitar tocar BD en cada request/Server Action
const MW_AUTH_TTL_MS = 90 * 1000
const MW_AUTH_COOKIE = 'is_mw_auth_v1'
// SEC-028: inactividad máxima en el panel (8 h). Pasado ese tiempo sin
// actividad, la sesión se cierra y hay que volver a entrar con credenciales.
const LAST_ACTIVE_COOKIE = 'is_last_active_v1'
const INACTIVITY_TIMEOUT_MS = 8 * 60 * 60 * 1000
const mwAuthCache = new Map<string, CachedMiddlewareAuth>()

// SEC-017: sin `https:` genérico en script/style/font (antes cualquier origen
// https podía inyectar scripts/estilos). `unsafe-inline` se mantiene porque
// Next.js 14 lo exige para sus propios scripts en línea; la migración a
// nonces requiere validación en staging y queda como pendiente documentado.
const CSP_POLICY = "default-src 'self'; script-src 'self' 'unsafe-inline' https://nextex-seven.vercel.app https://telegram.org https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: https: blob:; font-src 'self' https://fonts.gstatic.com data:; connect-src 'self' https://*.supabase.co wss://*.supabase.co https://fmfcepxbpkrbpyivguni.supabase.co wss://fmfcepxbpkrbpyivguni.supabase.co wss: ws: https://api.telegram.org https://nextex-seven.vercel.app wss://nextex-seven.vercel.app; frame-src 'self' https://nextex-seven.vercel.app https://challenges.cloudflare.com; frame-ancestors 'none';"

function getTokenFingerprint(cookies: { name: string; value: string }[]): string {
  const authCookies = cookies
    .filter((c) => c.name.startsWith('sb-') && c.name.includes('auth-token'))
    .sort((a, b) => a.name.localeCompare(b.name))
  if (authCookies.length === 0) return ''
  const raw = authCookies.map((c) => c.value).join('')
  // Fingerprint rápido FNV-1a 32-bit + longitud para detectar cualquier rotación de token
  let hash = 2166136261
  for (let i = 0; i < raw.length; i += 4) {
    hash ^= raw.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return `${ (hash >>> 0).toString(36)}_${raw.length}`
}

// SEC-004: secreto HMAC dedicado y fail-closed. En producción falta de
// MW_HMAC_SECRET rompe el arranque (deliberado: un secreto nunca debe
// degradar a la llave pública anon ni a un literal). Firma completa SHA-256
// (64 hex), no truncada a 16 bytes. Las cookies MW antiguas (firma corta)
// se invalidan solas al cambiar el esquema (TTL 90 s).
function getMwHmacSecret(): string {
  const dedicated = (process.env.MW_HMAC_SECRET || '').trim()
  if (dedicated) return dedicated
  if (process.env.NODE_ENV === 'production') {
    throw new Error('MW_HMAC_SECRET no configurado en producción. Configúralo en Vercel antes de desplegar.')
  }
  console.warn('[SEGURIDAD] MW_HMAC_SECRET ausente: usando secreto de desarrollo (solo dev).')
  return 'dev-only-mw-secret-no-usar-en-produccion'
}

async function signPayloadHmac(dataStr: string): Promise<string> {
  const secret = getMwHmacSecret()
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  const sigBuf = await crypto.subtle.sign('HMAC', key, enc.encode(dataStr))
  const bytes = new Uint8Array(sigBuf)
  let hex = ''
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0')
  }
  return hex
}

async function encodeSignedAuthCookie(payload: CachedMiddlewareAuth): Promise<string> {
  try {
    const json = JSON.stringify(payload)
    const b64 = btoa(encodeURIComponent(json))
    const sig = await signPayloadHmac(b64)
    return `${b64}.${sig}`
  } catch {
    return ''
  }
}

async function decodeSignedAuthCookie(rawCookie: string | undefined, expectedTfp: string): Promise<CachedMiddlewareAuth | null> {
  if (!rawCookie || !expectedTfp) return null
  try {
    const dotIdx = rawCookie.lastIndexOf('.')
    if (dotIdx <= 0) return null
    const b64 = rawCookie.slice(0, dotIdx)
    const sig = rawCookie.slice(dotIdx + 1)
    const expectedSig = await signPayloadHmac(b64)
    if (sig !== expectedSig) return null
    const parsed = JSON.parse(decodeURIComponent(atob(b64))) as CachedMiddlewareAuth
    if (!parsed || parsed.tfp !== expectedTfp || Date.now() >= parsed.exp) {
      return null
    }
    return parsed
  } catch {
    return null
  }
}

function applySecurityHeaders(res: NextResponse, isPrivate = false): NextResponse {
  res.headers.set('X-Frame-Options', 'DENY')
  res.headers.set('X-Content-Type-Options', 'nosniff')
  res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
  res.headers.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload')
  res.headers.set('Content-Security-Policy', CSP_POLICY)

  if (isPrivate) {
    res.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0')
    res.headers.set('Pragma', 'no-cache')
    res.headers.set('Expires', '0')
  }

  return res
}

function notFoundResponse(title = 'Página no encontrada', message = 'El recurso solicitado no existe o no está disponible.') {
  const html = `<!DOCTYPE html><html lang="es"><head><title>${title}</title><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/><style>body{background:#07130b;color:#f5f3ef;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:1.5rem;box-sizing:border-box}div{max-width:480px;text-align:center;background:rgba(255,255,255,0.02);border:1px solid rgba(255,255,255,0.08);padding:2.5rem 2rem;border-radius:1.5rem}h1{font-size:1.75rem;margin:0 0 .75rem;font-weight:700}p{color:#a8a29e;font-size:.95rem;line-height:1.5;margin:0}</style></head><body><div><h1>${title}</h1><p>${message}</p></div></body></html>`
  return new NextResponse(html, {
    status: 404,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  })
}

// Middleware de seguridad, multi-tenant por subdominios y control de acceso
export async function middleware(request: NextRequest) {
  const rawHost = request.headers.get('x-forwarded-host') || request.headers.get('host') || ''
  const parsedHost = parseHost(rawHost)
  const path = request.nextUrl.pathname.toLowerCase()

  // 1. Aislamiento por hostname: Host administrativo (admin.infinite-smells.com o admin.localhost)
  if (parsedHost.isAdminHost) {
    // Redirección de la raíz del admin hacia el panel
    if (path === '/' || path === '') {
      const adminUrl = request.nextUrl.clone()
      adminUrl.pathname = '/admin'
      return applySecurityHeaders(NextResponse.redirect(adminUrl))
    }

    // Bloquear rutas del storefront de venta en el subdominio admin
    const isStorefrontPath =
      path.startsWith('/catalogo') ||
      path.startsWith('/producto') ||
      path.startsWith('/carrito') ||
      path.startsWith('/checkout') ||
      path.startsWith('/nosotros') ||
      path.startsWith('/contacto')

    if (isStorefrontPath) {
      return applySecurityHeaders(
        notFoundResponse('No disponible en panel administrativo', 'Las páginas de la tienda no están disponibles en el subdominio admin.')
      )
    }
  }

  // 2. Aislamiento por hostname: Host de catálogo (infinite-smells.com o subdominios de clientes)
  // Bloquear rutas administrativas (/admin y /super-admin) fuera del host administrativo
  if (!parsedHost.isTransitionHost && !parsedHost.isAdminHost) {
    if (path.startsWith('/admin') || path.startsWith('/super-admin')) {
      return applySecurityHeaders(
        notFoundResponse('Página no encontrada', 'El panel administrativo no está disponible en este dominio.')
      )
    }
  }

  // Clonar headers para inyectar variables de contexto del tenant en la petición
  const requestHeaders = new Headers(request.headers)

  // 3. Inicialización del cliente Supabase con soporte de cookies y persistencia mínima de 30 días
  let response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  })

  const isProd = process.env.NODE_ENV === 'production'

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookieOptions: {
        maxAge: THIRTY_DAYS_SECONDS,
        // SEC-005: httpOnly explícito en todas las cookies de sesión.
        httpOnly: true,
        sameSite: 'lax',
        secure: isProd,
        path: '/',
      },
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(list: CookieToSet[]) {
          list.forEach(({ name, value }) => request.cookies.set(name, value))
          response = NextResponse.next({
            request: {
              headers: requestHeaders,
            },
          })
          list.forEach(({ name, value, options }) => {
            const isDeleting = !value || value === ''
            const maxAge = isDeleting
              ? 0
              : typeof options?.maxAge === 'number' && options.maxAge > THIRTY_DAYS_SECONDS
              ? options.maxAge
              : THIRTY_DAYS_SECONDS

            response.cookies.set(name, value, {
              ...options,
              maxAge,
              expires: isDeleting ? new Date(0) : new Date(Date.now() + maxAge * 1000),
              // SEC-005: httpOnly explícito (un XSS no debe leer tokens).
              httpOnly: true,
              secure: isProd,
              sameSite: 'lax',
              path: '/',
            } as never)
          })
        },
      },
    },
  )

  const isAdminRoute = path.startsWith('/admin') || path.startsWith('/super-admin')

  // 4. Resolución de tenant
  if (parsedHost.isAdminHost || isAdminRoute) {
    // En rutas /admin no bloqueamos con consulta a companies: el shell resuelve la empresa activa del usuario
    const cachedOwner = getCachedTenant('infinite-smells')
    const ownerId = cachedOwner?.id || getOwnerCompanyId()
    const ownerName = cachedOwner?.name || 'Infinite Smells'
    requestHeaders.set('x-company-id', ownerId)
    requestHeaders.set('x-company-slug', parsedHost.isAdminHost ? 'admin' : 'infinite-smells')
    requestHeaders.set('x-company-name', ownerName)
    requestHeaders.set('x-is-admin-host', parsedHost.isAdminHost ? '1' : '0')
    requestHeaders.set('x-tenant-subdomain', parsedHost.isAdminHost ? 'admin' : '')
  } else if (parsedHost.isClientSubdomain && parsedHost.subdomain) {
    // Subdominio de cliente (ej: cliente1.infinite-smells.com)
    const sub = parsedHost.subdomain
    let tenant = getCachedTenant(sub)

    if (tenant === undefined) {
      // SEC-023: resolución por RPC privilegiada (SECURITY DEFINER) que
      // devuelve SOLO id/slug/nombre/estado. Nunca SELECT anon sobre
      // companies (RLS lo devuelve vacío) ni abrir esa tabla a anon.
      const { data: rpcRow } = await supabase
        .rpc('resolve_company_by_slug', { p_slug: sub })
        .maybeSingle()
      const comp = rpcRow
        ? {
            id: (rpcRow as any).company_id,
            slug: (rpcRow as any).slug,
            name: (rpcRow as any).name,
            status: (rpcRow as any).status,
            settings: undefined,
          }
        : null

      if (!comp || comp.status === 'inactive' || comp.status === 'suspended') {
        setCachedTenant(sub, null)
        tenant = null
      } else {
        const cachedObj: CachedTenant = {
          id: comp.id,
          slug: comp.slug,
          name: comp.name,
          active: comp.status === 'active',
          settings: {},
          cachedAt: Date.now(),
        }
        setCachedTenant(sub, cachedObj)
        tenant = cachedObj
      }
    }

    if (!tenant) {
      return applySecurityHeaders(
        notFoundResponse('Tienda no encontrada', `El catálogo para "${sub}" no existe o no se encuentra activo.`)
      )
    }

    requestHeaders.set('x-company-id', tenant.id)
    requestHeaders.set('x-company-slug', tenant.slug)
    requestHeaders.set('x-company-name', tenant.name)
    requestHeaders.set('x-is-admin-host', '0')
    requestHeaders.set('x-tenant-subdomain', tenant.slug)

    // En subdominios de cliente, la raíz "/" atiende directamente su catálogo
    if (path === '/' || path === '') {
      const rewriteUrl = request.nextUrl.clone()
      rewriteUrl.pathname = '/catalogo'
      return applySecurityHeaders(
        NextResponse.rewrite(rewriteUrl, {
          request: { headers: requestHeaders },
        })
      )
    }
  } else {
    // Dominio raíz (infinite-smells.com) o modo de transición (infinite-smells-gmss.vercel.app / localhost)
    const catalogMatch = path.match(/^\/(?:catalogo|tienda)\/([^/?#]+)/)
    const urlTenantSlug = catalogMatch
      ? catalogMatch[1]
      : request.nextUrl.searchParams.get('empresa') || request.nextUrl.searchParams.get('c')

    let clientTenant: CachedTenant | null = null
    if (urlTenantSlug && urlTenantSlug !== 'infinite-smells') {
      const sub = urlTenantSlug.toLowerCase().trim()
      let cached = getCachedTenant(sub)
      if (cached === undefined) {
        // SEC-023: resolución por RPC privilegiada (SECURITY DEFINER) que
        // devuelve SOLO id/slug/nombre/estado. Nunca SELECT anon sobre
        // companies (RLS lo devuelve vacío) ni abrir esa tabla a anon.
        const { data: rpcRow } = await supabase
          .rpc('resolve_company_by_slug', { p_slug: sub })
          .maybeSingle()
        const comp = rpcRow
          ? {
              id: (rpcRow as any).company_id,
              slug: (rpcRow as any).slug,
              name: (rpcRow as any).name,
              status: (rpcRow as any).status,
              settings: undefined,
            }
          : null

        if (comp && comp.status !== 'inactive' && comp.status !== 'suspended') {
          cached = {
            id: comp.id,
            slug: comp.slug,
            name: comp.name,
            active: comp.status === 'active',
            settings: {},
            cachedAt: Date.now(),
          }
          setCachedTenant(sub, cached)
        } else {
          setCachedTenant(sub, null)
          cached = null
        }
      }
      clientTenant = cached || null
    }

    if (clientTenant) {
      requestHeaders.set('x-company-id', clientTenant.id)
      requestHeaders.set('x-company-slug', clientTenant.slug)
      requestHeaders.set('x-company-name', clientTenant.name)
      requestHeaders.set('x-is-admin-host', '0')
      requestHeaders.set('x-tenant-subdomain', clientTenant.slug)
    } else {
      let ownerTenant = getCachedTenant('infinite-smells')
      if (ownerTenant === undefined) {
        // SEC-023: igual que arriba, por RPC privilegiada.
        const { data: rpcRow } = await supabase
          .rpc('resolve_company_by_slug', { p_slug: 'infinite-smells' })
          .maybeSingle()
        const comp = rpcRow
          ? {
              id: (rpcRow as any).company_id,
              slug: (rpcRow as any).slug,
              name: (rpcRow as any).name,
              status: (rpcRow as any).status,
              settings: undefined,
            }
          : null

        if (comp) {
          ownerTenant = {
            id: comp.id,
            slug: comp.slug,
            name: comp.name,
            active: comp.status === 'active',
            settings: {},
            cachedAt: Date.now(),
          }
          setCachedTenant('infinite-smells', ownerTenant)
        } else {
          ownerTenant = null
        }
      }

      const ownerCompanyId = ownerTenant?.id || getOwnerCompanyId()
      const ownerCompanyName = ownerTenant?.name || 'Infinite Smells'

      requestHeaders.set('x-company-id', ownerCompanyId)
      requestHeaders.set('x-company-slug', 'infinite-smells')
      requestHeaders.set('x-company-name', ownerCompanyName)
      requestHeaders.set('x-is-admin-host', '0')
      requestHeaders.set('x-tenant-subdomain', '')
    }
  }

  // Sincronizar headers de tenant resueltos en la respuesta downstream
  const priorCookies = response.cookies.getAll()
  response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  })
  priorCookies.forEach((c) => response.cookies.set(c))

  // 5. Control de acceso administrativo con caché de sesión/perfil (TTL 90s en memoria + cookie firmada)
  const isProtectedAdmin = path.startsWith('/admin') && !path.startsWith('/admin/login') && !path.startsWith('/admin/registro')
  const isProtectedSuperAdmin = path.startsWith('/super-admin')

  if (isProtectedAdmin || isProtectedSuperAdmin) {
    const allCookies = request.cookies.getAll()
    const tfp = getTokenFingerprint(allCookies)
    const hasAuthCookie = Boolean(tfp)

    // Si ni siquiera hay cookies de sesión, redirigir de inmediato (0 ms, sin consulta a BD)
    if (!hasAuthCookie) {
      const loginUrl = request.nextUrl.clone()
      loginUrl.pathname = '/admin/login'
      loginUrl.search = isProtectedSuperAdmin ? '?redirect=/super-admin' : ''
      const redirectRes = NextResponse.redirect(loginUrl)
      redirectRes.cookies.delete(MW_AUTH_COOKIE)
      return applySecurityHeaders(redirectRes, true)
    }

    // 5a. Intentar resolver desde caché en memoria o cookie firmada HMAC (0 llamadas a BD)
    let authEntry: CachedMiddlewareAuth | null = null
    const memCached = mwAuthCache.get(tfp)
    if (memCached && Date.now() < memCached.exp) {
      authEntry = memCached
    } else {
      const rawSigned = request.cookies.get(MW_AUTH_COOKIE)?.value
      const cookieCached = await decodeSignedAuthCookie(rawSigned, tfp)
      if (cookieCached) {
        authEntry = cookieCached
        mwAuthCache.set(tfp, cookieCached)
      }
    }

    let freshlyResolved = false

    // 5b. Si no está en caché, consultar Supabase Auth + perfil y guardar en caché por 90s
    if (!authEntry) {
      let user = null
      let isDefinitiveMissing = false

      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          const { data, error } = await supabase.auth.getUser()
          if (data?.user) {
            user = data.user
            break
          }
          if (error) {
            const errMsg = error.message?.toLowerCase() || ''
            const errName = error.name || ''
            const status = (error as any)?.status
            if (
              errName === 'AuthSessionMissingError' ||
              status === 400 ||
              status === 401 ||
              errMsg.includes('missing') ||
              errMsg.includes('invalid refresh token')
            ) {
              isDefinitiveMissing = true
              break
            }
          }
        } catch {
          // Fallo de red transitorio
        }
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 80))
        }
      }

      if (!user) {
        if (isDefinitiveMissing) {
          const loginUrl = request.nextUrl.clone()
          loginUrl.pathname = '/admin/login'
          loginUrl.search = isProtectedSuperAdmin ? '?redirect=/super-admin' : ''
          const redirectRes = NextResponse.redirect(loginUrl)
          response.cookies.getAll().forEach((c) => redirectRes.cookies.set(c))
          redirectRes.cookies.delete(MW_AUTH_COOKIE)
          return applySecurityHeaders(redirectRes, true)
        }
        // Hotfix dic-2026 (fail-closed): getUser() no devolvió usuario y el
        // error NO es definitivo (p. ej. fallo de red transitorio). No se
        // deja pasar sin sesión: se redirige a /admin/login en vez de caer
        // en el camino fail-open. El camino de error definitivo de arriba
        // y la lógica de caché no cambian.
        const loginUrl = request.nextUrl.clone()
        loginUrl.pathname = '/admin/login'
        loginUrl.search = isProtectedSuperAdmin ? '?redirect=/super-admin' : ''
        const redirectRes = NextResponse.redirect(loginUrl)
        response.cookies.getAll().forEach((c) => redirectRes.cookies.set(c))
        redirectRes.cookies.delete(MW_AUTH_COOKIE)
        return applySecurityHeaders(redirectRes, true)
      } else {
        const { data: profile } = await supabase
          .from('profiles')
          .select('role, active, is_super_admin')
          .eq('id', user.id)
          .maybeSingle()

        const updatedTfp = getTokenFingerprint(request.cookies.getAll()) || tfp
        authEntry = {
          uid: user.id,
          email: user.email || '',
          role: profile?.role || 'employee',
          active: Boolean(profile?.active),
          isSuperAdmin: Boolean(profile?.is_super_admin),
          tfp: updatedTfp,
          exp: Date.now() + MW_AUTH_TTL_MS,
        }
        mwAuthCache.set(updatedTfp, authEntry)
        freshlyResolved = true
      }
    }

    if (authEntry) {
      // SEC-007: super-admin por lista de entorno (mismo respaldo que serverAuth).
      const superAdminEmails = (process.env.SUPER_ADMIN_EMAILS || 'admin@infinitesmells.com,jordanyjames623@gmail.com')
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
      const isOwnerUser = superAdminEmails.includes((authEntry.email || '').trim().toLowerCase())

      // Validación super-admin
      if (isProtectedSuperAdmin) {
        const isPlatformAdmin = Boolean(isOwnerUser || (authEntry.active && authEntry.isSuperAdmin))
        if (!isPlatformAdmin) {
          const adminUrl = request.nextUrl.clone()
          adminUrl.pathname = '/admin'
          adminUrl.search = '?error=superadmin_unauthorized'
          const redirectRes = NextResponse.redirect(adminUrl)
          response.cookies.getAll().forEach((c) => redirectRes.cookies.set(c))
          return applySecurityHeaders(redirectRes, true)
        }
      }

      // Validación admin empresarial
      if (isProtectedAdmin) {
        const isAuthorized =
          isOwnerUser ||
          (authEntry.active &&
            (['admin', 'manager', 'employee', 'staff'].includes(authEntry.role) || authEntry.isSuperAdmin))

        if (!isAuthorized) {
          const loginUrl = request.nextUrl.clone()
          loginUrl.pathname = '/admin/login'
          loginUrl.search = '?error=unauthorized'
          const redirectRes = NextResponse.redirect(loginUrl)
          response.cookies.getAll().forEach((c) => redirectRes.cookies.set(c))
          redirectRes.cookies.delete(MW_AUTH_COOKIE)
          return applySecurityHeaders(redirectRes, true)
        }
      }

      // SEC-028: timeout por inactividad. Si la última actividad supera
      // 8 h, se cierra la sesión de verdad: se borran la cookie MW, la de
      // actividad y las cookies de sesión de Supabase (si no, el login
      // reautenticaría solo con la sesión persistente de 30 días).
      const lastActiveRaw = request.cookies.get(LAST_ACTIVE_COOKIE)?.value
      const lastActiveMs = lastActiveRaw ? Number(lastActiveRaw) : NaN
      if (lastActiveMs && Date.now() - lastActiveMs > INACTIVITY_TIMEOUT_MS) {
        const loginUrl = request.nextUrl.clone()
        loginUrl.pathname = '/admin/login'
        loginUrl.search = '?error=sesion_inactiva'
        const redirectRes = NextResponse.redirect(loginUrl)
        response.cookies.getAll().forEach((c) => redirectRes.cookies.set(c))
        redirectRes.cookies.delete(MW_AUTH_COOKIE)
        redirectRes.cookies.delete(LAST_ACTIVE_COOKIE)
        request.cookies.getAll()
          .filter((c) => c.name.startsWith('sb-') && c.name.includes('auth-token'))
          .forEach((c) => redirectRes.cookies.delete(c.name))
        return applySecurityHeaders(redirectRes, true)
      }
      // Actividad: sellar el momento actual en la respuesta.
      response.cookies.set(LAST_ACTIVE_COOKIE, String(Date.now()), {
        httpOnly: true,
        secure: isProd,
        sameSite: 'lax',
        path: '/',
        maxAge: THIRTY_DAYS_SECONDS,
      })

      // Adjuntar cookie firmada de corta duración (90s) si se acaba de resolver
      if (freshlyResolved) {
        const signedVal = await encodeSignedAuthCookie(authEntry)
        if (signedVal) {
          response.cookies.set(MW_AUTH_COOKIE, signedVal, {
            httpOnly: true,
            secure: isProd,
            sameSite: 'lax',
            path: '/',
            maxAge: 90,
          })
        }
      }
    }
  }

  const isPrivateArea = isProtectedAdmin || isProtectedSuperAdmin
  return applySecurityHeaders(response, isPrivateArea)
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
}
