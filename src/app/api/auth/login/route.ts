import { NextResponse, type NextRequest } from 'next/server'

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
