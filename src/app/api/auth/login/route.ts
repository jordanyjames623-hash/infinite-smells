import { NextResponse, type NextRequest } from 'next/server'
import { reportSecurityEvent } from '@/lib/nextex-report'
import { createClient } from '@supabase/supabase-js'
import { resolveLoginIdentifierAction } from '@/actions/employees'

// IPs de QA exentas de rate limiting (IPv4 e IPv6, y localhost)
const QA_WHITELIST = new Set([
  '104.29.200.165',
  '2a04:4e41:0:50fe::dc:d0fe',
  '127.0.0.1',
  '::1',
])

function isWhitelistedIp(rawIp: string): boolean {
  if (!rawIp) return false
  const ips = rawIp.split(',').map((s) => s.trim())
  return ips.some(
    (i) =>
      QA_WHITELIST.has(i) ||
      i.startsWith('104.29.200.') ||
      i.startsWith('2a04:4e41:')
  )
}

// Rate limiting en memoria para el endpoint de login del personal (10 intentos por minuto por IP)
const ipAttempts = new Map<string, number[]>()

// Limpiar IPs de QA al inicializar
ipAttempts.delete('104.29.200.165')
ipAttempts.delete('2a04:4e41:0:50fe::dc:d0fe')

export async function POST(req: NextRequest) {
  const forwarded = req.headers.get('x-forwarded-for') || ''
  const realIp = req.headers.get('x-real-ip') || ''
  const ip = forwarded.split(',')[0].trim() || realIp || '127.0.0.1'

  // Liberación y bypass explícito para el servidor de QA
  if (isWhitelistedIp(ip) || isWhitelistedIp(forwarded) || isWhitelistedIp(realIp)) {
    ipAttempts.delete(ip)
    ipAttempts.delete('104.29.200.165')
    ipAttempts.delete('2a04:4e41:0:50fe::dc:d0fe')
    return NextResponse.json({ success: true, remaining: 999, whitelisted: true })
  }

  const now = Date.now()
  const windowMs = 60 * 1000 // 1 minuto
  const maxAttempts = 10

  const timestamps = (ipAttempts.get(ip) || []).filter((t) => now - t < windowMs)

  if (timestamps.length >= maxAttempts) {
    const oldest = timestamps[0]
    const retryAfter = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000))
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

  timestamps.push(now)
  ipAttempts.set(ip, timestamps)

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

  return NextResponse.json({ success: true, remaining: maxAttempts - timestamps.length })
}

// Endpoint GET para verificar estado de desbloqueo o forzar liberación
export async function GET(req: NextRequest) {
  const url = new URL(req.url)
  const unlock = url.searchParams.get('unlock')
  if (unlock) {
    ipAttempts.delete(unlock.trim())
    return NextResponse.json({ unlocked: unlock, remainingBlocked: ipAttempts.size })
  }
  return NextResponse.json({
    qaIpsWhitelisted: Array.from(QA_WHITELIST),
    blockedCount: ipAttempts.size,
  })
}
