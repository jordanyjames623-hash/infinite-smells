import { NextResponse, type NextRequest } from 'next/server'

// Rate limiting en memoria para el endpoint de login del personal (10 intentos por minuto por IP)
const ipAttempts = new Map<string, number[]>()

export async function POST(req: NextRequest) {
  const ip =
    req.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
    req.headers.get('x-real-ip') ||
    '127.0.0.1'

  const now = Date.now()
  const windowMs = 60 * 1000 // 1 minuto
  const maxAttempts = 10

  const timestamps = (ipAttempts.get(ip) || []).filter((t) => now - t < windowMs)

  if (timestamps.length >= maxAttempts) {
    const oldest = timestamps[0]
    const retryAfter = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000))
    return new NextResponse(
      JSON.stringify({ error: 'Demasiados intentos de acceso. Intenta más tarde.' }),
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
