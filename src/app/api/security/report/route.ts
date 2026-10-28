import { NextRequest, NextResponse } from 'next/server'
import { reportSecurityEvent } from '@/lib/nextex-report'
import { checkRateLimit, getClientIp } from '@/lib/rateLimit'
import { createSupabaseServer } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

/**
 * POST /api/security/report
 * Endpoint interno dedicado para que el frontend reporte eventos de seguridad a NEXTEХ VIGÍA.
 * Espera a que la llamada al motor de VIGÍA termine completamente antes de responder.
 *
 * SEC-019: ya no es un buzón abierto. Exige sesión válida O llave compartida
 * (header x-security-key = SECURITY_REPORT_KEY), rate limit por IP real y
 * `kind` con formato cerrado. Sin eso, cualquiera contaminaba VIGÍA con
 * eventos falsos y fatigaba las alertas.
 */
export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp()

    // Rate limit: 10 reportes/min por IP real (los reportes legítimos son escasos).
    const limit = await checkRateLimit('security-report', ip, 10, 60_000)
    if (!limit.allowed) {
      return new NextResponse(null, { status: 429 })
    }

    // Autorización: sesión de personal O llave compartida de servidor.
    let authorized = false
    const sharedKey = (process.env.SECURITY_REPORT_KEY || '').trim()
    if (sharedKey && req.headers.get('x-security-key')?.trim() === sharedKey) {
      authorized = true
    } else {
      try {
        const userClient = createSupabaseServer()
        const {
          data: { user },
        } = await userClient.auth.getUser()
        authorized = Boolean(user)
      } catch {
        authorized = false
      }
    }
    if (!authorized) {
      return new NextResponse(null, { status: 401 })
    }

    const body = await req.json().catch(() => null)
    if (!body || typeof body !== 'object') {
      return new NextResponse(null, { status: 400 })
    }

    const { kind, identifier } = body
    // `kind` con formato cerrado (token corto): nada de texto libre inyectable.
    if (!kind || typeof kind !== 'string' || kind.length > 64 || !/^[a-z0-9_:-]+$/i.test(kind)) {
      return new NextResponse(null, { status: 400 })
    }

    const cleanIdentifier =
      typeof identifier === 'string' && identifier.trim().length > 0
        ? identifier.trim().slice(0, 200)
        : undefined

    // Await obligatorio para garantizar que el fetch a nextex termine antes de responder
    await reportSecurityEvent(kind, ip, {
      target: 'admin_login',
      identifier: cleanIdentifier,
    })

    return new NextResponse(null, { status: 204 })
  } catch (err: any) {
    console.error('[security-report-route] Error procesando reporte:', err?.message || err)
    return new NextResponse(null, { status: 500 })
  }
}
