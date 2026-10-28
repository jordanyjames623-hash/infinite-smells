import { NextResponse, type NextRequest } from 'next/server'
import { reportSecurityEvent } from '@/lib/nextex-report'
import { createClient } from '@supabase/supabase-js'
import { resolveLoginIdentifierAction } from '@/actions/employees'
import { checkRateLimit, clearRateLimit, getClientIp } from '@/lib/rateLimit'
import { createSupabaseServer } from '@/lib/supabase/server'
import { getAdminClient } from '@/lib/supabase/admin'

// SEC-002: exención QA solo con QA_IP_BYPASS=true y solo contra la IP
// real del edge (exacta, sin prefijos ni escaneo de la cadena entrante).
const QA_BYPASS_ENABLED = process.env.QA_IP_BYPASS === 'true'
const QA_ALLOWLIST: ReadonlySet<string> = new Set(
  (process.env.QA_IP_ALLOWLIST || '104.29.200.165,2a04:4e41:0:50fe::dc:d0fe')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
)

export async function POST(req: NextRequest) {
  // SEC-001: IP del edge (último elemento de x-forwarded-for), nunca el
  // primero; el contador vive en la tabla `rate_limits` (entre instancias).
  const ip = getClientIp()

  const maxAttempts = 10
  let remaining = maxAttempts
  if (!QA_BYPASS_ENABLED || !QA_ALLOWLIST.has(ip)) {
    const limit = await checkRateLimit('login', ip, 10, 60 * 1000)
    remaining = limit.remaining
    if (!limit.allowed) {
      const retryAfter = limit.retryAfterSeconds
      const retryMinutes = Math.ceil(retryAfter / 60)
      const errorMsg = `Demasiados intentos, espera ${retryMinutes > 1 ? `${retryMinutes} minutos` : `${retryAfter} segundos`}.`

      // Reportar bloqueo de IP por rate limit a NEXTEХ VIGÍA
      await reportSecurityEvent('rate_limited', ip, { target: 'admin_login' })

      return new NextResponse(
        JSON.stringify({ error: errorMsg, retryAfter }),
        {
          status: 429,
          headers: {
            'Content-Type': 'application/json',
            'Retry-After': String(retryAfter),
          },
        },
      )
    }
  }

  // Procesar credenciales de inicio de sesión si se enviaron en el cuerpo JSON
  try {
    const body = await req.json().catch(() => null)
    if (body && typeof body === 'object') {
      const rawIdentifier = (body.identifier || body.email || body.username || '').toString().trim()
      const password = typeof body.password === 'string' ? body.password : ''

      if (rawIdentifier || password) {
        let loginEmail = rawIdentifier

        // Resolver identificador si es código de empleado (ej: IS-101)
        if (loginEmail && !loginEmail.includes('@')) {
          try {
            const res = await resolveLoginIdentifierAction(loginEmail)
            if (res.success && res.email) {
              loginEmail = res.email
            }
          } catch {
            // Continuar con el identificador original si falla la resolución
          }
        }

        const supabase = createClient(
          process.env.NEXT_PUBLIC_SUPABASE_URL!,
          process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
          { auth: { persistSession: false } }
        )

        const { data, error } = await supabase.auth.signInWithPassword({
          email: loginEmail,
          password,
        })

        if (error || !data?.user) {
          // Reportar fallo de autenticación a NEXTEХ VIGÍA (NUNCA incluir la contraseña)
          await reportSecurityEvent('failed_login', ip, {
            target: 'admin_login',
            identifier: rawIdentifier || 'desconocido',
          })

          return NextResponse.json(
            { error: 'Credenciales inválidas' },
            { status: 401 }
          )
        }

        return NextResponse.json({
          success: true,
          user: { id: data.user.id, email: data.user.email },
        })
      }
    }
  } catch (err: any) {
    console.error('Error procesando login en API:', err?.message || err)
  }

  return NextResponse.json({ success: true, remaining })
}

// SEC-003: estado y desbloqueo SOLO con sesión de super-admin. Nunca se
// devuelve la lista blanca ni contadores a no autenticados.
export async function GET(req: NextRequest) {
  const userClient = createSupabaseServer()
  const {
    data: { user },
  } = await userClient.auth.getUser()
  if (!user) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 403 })
  }
  const admin = getAdminClient()
  const { data: profile } = await admin
    .from('profiles')
    .select('active, is_super_admin')
    .eq('id', user.id)
    .maybeSingle()
  if (!(profile?.active && profile?.is_super_admin)) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 403 })
  }

  const url = new URL(req.url)
  const unlock = url.searchParams.get('unlock')
  if (unlock) {
    await clearRateLimit('login', unlock.trim())
    return NextResponse.json({ unlocked: true })
  }
  return NextResponse.json({ ok: true })
}
