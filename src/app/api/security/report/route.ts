import { NextRequest, NextResponse } from 'next/server'
import { reportSecurityEvent } from '@/lib/nextex-report'

export const dynamic = 'force-dynamic'

/**
 * POST /api/security/report
 * Endpoint interno dedicado para que el frontend reporte eventos de seguridad a NEXTEХ VIGÍA.
 * Espera a que la llamada al motor de VIGÍA termine completamente antes de responder.
 */
export async function POST(req: NextRequest) {
  try {
    const forwarded = req.headers.get('x-forwarded-for') || ''
    const realIp = req.headers.get('x-real-ip') || ''
    const ip = forwarded.split(',')[0].trim() || realIp || '127.0.0.1'

    const body = await req.json().catch(() => null)
    if (!body || typeof body !== 'object') {
      return new NextResponse(null, { status: 400 })
    }

    const { kind, identifier } = body
    if (!kind || typeof kind !== 'string') {
      return new NextResponse(null, { status: 400 })
    }

    const cleanIdentifier =
      typeof identifier === 'string' && identifier.trim().length > 0
        ? identifier.trim()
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
