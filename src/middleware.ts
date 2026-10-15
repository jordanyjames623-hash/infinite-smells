import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

interface CookieToSet {
  name: string
  value: string
  options?: Record<string, unknown>
}

const CSP_POLICY =
  "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https:; style-src 'self' 'unsafe-inline' https:; img-src 'self' data: https: blob:; font-src 'self' https: data:; connect-src 'self' https://*.supabase.co wss://*.supabase.co https://fmfcepxbpkrbpyivguni.supabase.co wss://fmfcepxbpkrbpyivguni.supabase.co wss: ws: https://api.telegram.org; frame-ancestors 'none';"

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

// Middleware de seguridad, multi-tenant y control de acceso
export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(list: CookieToSet[]) {
          list.forEach(({ name, value }) => request.cookies.set(name, value))
          response = NextResponse.next({ request })
          list.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, {
              ...options,
              httpOnly: true,
              secure: process.env.NODE_ENV === 'production',
              sameSite: 'lax',
              path: '/',
            } as never),
          )
        },
      },
    },
  )

  const {
    data: { user },
  } = await supabase.auth.getUser()

  const path = request.nextUrl.pathname.toLowerCase()

  // 1. Control estricto de acceso al Centro de Control SaaS (/super-admin)
  if (path.startsWith('/super-admin')) {
    if (!user) {
      const url = request.nextUrl.clone()
      url.pathname = '/admin/login'
      url.search = '?redirect=/super-admin'
      return applySecurityHeaders(NextResponse.redirect(url))
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('role, active, is_super_admin')
      .eq('id', user.id)
      .maybeSingle()

    const isPlatformAdmin = Boolean(
      profile && profile.active && (profile.is_super_admin || user.email === 'admin@infinitesmells.com'),
    )

    if (!isPlatformAdmin) {
      const url = request.nextUrl.clone()
      url.pathname = '/admin'
      url.search = '?error=superadmin_unauthorized'
      return applySecurityHeaders(NextResponse.redirect(url))
    }
  }

  // 2. Control estricto de acceso al panel empresarial (/admin)
  // Las rutas públicas (/admin/login y /admin/registro) no requieren autenticación previa
  const isPublicAdminRoute = path.startsWith('/admin/login') || path.startsWith('/admin/registro')

  if (path.startsWith('/admin') && !isPublicAdminRoute) {
    if (!user) {
      const url = request.nextUrl.clone()
      url.pathname = '/admin/login'
      url.search = ''
      return applySecurityHeaders(NextResponse.redirect(url))
    }

    // Verificación de perfil y activación en la tabla profiles
    const { data: profile } = await supabase
      .from('profiles')
      .select('role, active, is_super_admin')
      .eq('id', user.id)
      .maybeSingle()

    const isAuthorized =
      profile &&
      profile.active &&
      (['admin', 'manager', 'employee', 'staff'].includes(profile.role) || profile.is_super_admin)

    if (!isAuthorized) {
      const url = request.nextUrl.clone()
      url.pathname = '/admin/login'
      url.search = '?error=unauthorized'
      return applySecurityHeaders(NextResponse.redirect(url), true)
    }
  }

  const isPrivateArea = (path.startsWith('/admin') && !isPublicAdminRoute) || path.startsWith('/super-admin')
  return applySecurityHeaders(response, isPrivateArea)
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
}
