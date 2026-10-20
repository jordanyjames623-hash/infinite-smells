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

// 30 días de persistencia garantizada para tokens de sesión (2,592,000 segundos)
const THIRTY_DAYS_SECONDS = 60 * 60 * 24 * 30

const CSP_POLICY = "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https:; style-src 'self' 'unsafe-inline' https:; img-src 'self' data: https: blob:; font-src 'self' https: data:; connect-src 'self' https://*.supabase.co wss://*.supabase.co https://fmfcepxbpkrbpyivguni.supabase.co wss://fmfcepxbpkrbpyivguni.supabase.co wss: ws: https://api.telegram.org https://nextex-seven.vercel.app wss://nextex-seven.vercel.app; frame-src 'self' https://nextex-seven.vercel.app; frame-ancestors 'none';"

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
              secure: isProd,
              sameSite: 'lax',
              path: '/',
            } as never)
          })
        },
      },
    },
  )

  // 4. Resolución de tenant
  if (parsedHost.isAdminHost) {
    const ownerId = getOwnerCompanyId()
    requestHeaders.set('x-company-id', ownerId)
    requestHeaders.set('x-company-slug', 'admin')
    requestHeaders.set('x-company-name', 'Infinite Smells Admin')
    requestHeaders.set('x-is-admin-host', '1')
    requestHeaders.set('x-tenant-subdomain', 'admin')
  } else if (parsedHost.isClientSubdomain && parsedHost.subdomain) {
    // Subdominio de cliente (ej: cliente1.infinite-smells.com)
    const sub = parsedHost.subdomain
    let tenant = getCachedTenant(sub)

    if (tenant === undefined) {
      const { data: comp } = await supabase
        .from('companies')
        .select('id, slug, name, status, settings')
        .eq('slug', sub)
        .maybeSingle()

      if (!comp || comp.status === 'inactive' || comp.status === 'suspended') {
        setCachedTenant(sub, null)
        tenant = null
      } else {
        const cachedObj: CachedTenant = {
          id: comp.id,
          slug: comp.slug,
          name: comp.name,
          active: comp.status === 'active',
          settings: (comp.settings as Record<string, unknown>) || {},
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
        const { data: comp } = await supabase
          .from('companies')
          .select('id, slug, name, status, settings')
          .eq('slug', sub)
          .maybeSingle()

        if (comp && comp.status !== 'inactive' && comp.status !== 'suspended') {
          cached = {
            id: comp.id,
            slug: comp.slug,
            name: comp.name,
            active: comp.status === 'active',
            settings: (comp.settings as Record<string, unknown>) || {},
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
        const { data: comp } = await supabase
          .from('companies')
          .select('id, slug, name, status, settings')
          .eq('slug', 'infinite-smells')
          .maybeSingle()

        if (comp) {
          ownerTenant = {
            id: comp.id,
            slug: comp.slug,
            name: comp.name,
            active: comp.status === 'active',
            settings: (comp.settings as Record<string, unknown>) || {},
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

  // 5. Control de acceso administrativo (OPTIMIZACIÓN: getUser solo se ejecuta en rutas admin)
  const isProtectedAdmin = path.startsWith('/admin') && !path.startsWith('/admin/login') && !path.startsWith('/admin/registro')
  const isProtectedSuperAdmin = path.startsWith('/super-admin')

  if (isProtectedAdmin || isProtectedSuperAdmin) {
    let user = null
    let isDefinitiveMissing = false

    // Intentos con tolerancia a fallos transitorios de red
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
        await new Promise((r) => setTimeout(r, 200))
      }
    }

    if (!user) {
      const hasAuthCookie = request.cookies.getAll().some((c) => c.name.startsWith('sb-') && c.name.includes('auth-token'))
      // Solo expulsar si definitivamente no hay sesión o no existen cookies de autenticación
      if (!hasAuthCookie || isDefinitiveMissing) {
        const loginUrl = request.nextUrl.clone()
        loginUrl.pathname = '/admin/login'
        loginUrl.search = isProtectedSuperAdmin ? '?redirect=/super-admin' : ''
        const redirectRes = NextResponse.redirect(loginUrl)
        response.cookies.getAll().forEach((c) => redirectRes.cookies.set(c))
        return applySecurityHeaders(redirectRes)
      }
      // Si hay cookies pero fue un fallo transitorio de red (502, timeout, etc.), no cerramos sesión
    }

    if (user) {
      // Consulta de perfil del usuario
      const { data: profile } = await supabase
        .from('profiles')
        .select('role, active, is_super_admin')
        .eq('id', user.id)
        .maybeSingle()

      // Regla de oro: El dueño jordanyjames623@gmail.com nunca es rebotado por el guard
      const isOwnerUser = user.email === 'jordanyjames623@gmail.com' || user.email === 'admin@infinitesmells.com'

      // Validación super-admin
      if (isProtectedSuperAdmin) {
        const isPlatformAdmin = Boolean(
          isOwnerUser || (profile && profile.active && profile.is_super_admin)
        )
        if (!isPlatformAdmin) {
          const adminUrl = request.nextUrl.clone()
          adminUrl.pathname = '/admin'
          adminUrl.search = '?error=superadmin_unauthorized'
          const redirectRes = NextResponse.redirect(adminUrl)
          response.cookies.getAll().forEach((c) => redirectRes.cookies.set(c))
          return applySecurityHeaders(redirectRes)
        }
      }

      // Validación admin empresarial
      if (isProtectedAdmin) {
        const isAuthorized =
          isOwnerUser ||
          (profile &&
            profile.active &&
            (['admin', 'manager', 'employee', 'staff'].includes(profile.role) || profile.is_super_admin))

        if (!isAuthorized) {
          const loginUrl = request.nextUrl.clone()
          loginUrl.pathname = '/admin/login'
          loginUrl.search = '?error=unauthorized'
          const redirectRes = NextResponse.redirect(loginUrl)
          response.cookies.getAll().forEach((c) => redirectRes.cookies.set(c))
          return applySecurityHeaders(redirectRes, true)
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
