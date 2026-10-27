import { headers } from 'next/headers'
import { getAdminClient } from '@/lib/supabase/admin'

export interface RateLimitResult {
  allowed: boolean
  count: number
  remaining: number
  retryAfterSeconds: number
}

// Caché en memoria para respuesta instantánea (<1ms)
const inMemoryLimits = new Map<string, { count: number; resetAt: number }>()

/**
 * Obtiene la dirección IP real del cliente desde las cabeceras HTTP de la petición (Vercel, Cloudflare o proxy).
 */
export function getClientIp(): string {
  try {
    const h = headers()
    const cfIp = h.get('cf-connecting-ip')
    if (cfIp) return cfIp.trim()

    const realIp = h.get('x-real-ip')
    if (realIp) return realIp.trim()

    const forwarded = h.get('x-forwarded-for')
    if (forwarded) {
      return forwarded.split(',')[0].trim()
    }
  } catch {
    // Fuera de contexto de request
  }
  return '127.0.0.1'
}

/**
 * Valida y registra un intento de verificación bajo un esquema compartido de Rate Limiting.
 * Máximo 6 intentos por minuto por IP/identificador.
 * Persiste en la tabla `rate_limits` para ser efectivo entre múltiples instancias/servidores,
 * con fallback instantáneo a memoria local.
 */
export async function checkRateLimit(
  prefix: string,
  identifier: string,
  maxAttempts = 6,
  windowMs = 60 * 1000,
): Promise<RateLimitResult> {
  const key = `${prefix}:${identifier}`
  const now = Date.now()

  // 1. Chequeo rápido en memoria local
  const mem = inMemoryLimits.get(key)
  if (mem && now <= mem.resetAt) {
    if (mem.count >= maxAttempts) {
      const retryAfter = Math.max(1, Math.ceil((mem.resetAt - now) / 1000))
      return {
        allowed: false,
        count: mem.count,
        remaining: 0,
        retryAfterSeconds: retryAfter,
      }
    }
  }

  // 2. Persistencia compartida en base de datos (PostgreSQL rate_limits)
  let dbAllowed = true
  let dbCount = 1
  let dbResetAt = now + windowMs

  try {
    const admin = getAdminClient()
    const { data: row } = await admin
      .from('rate_limits')
      .select('key, count, reset_at')
      .eq('key', key)
      .maybeSingle()

    if (row && new Date(row.reset_at).getTime() > now) {
      dbResetAt = new Date(row.reset_at).getTime()
      if (row.count >= maxAttempts) {
        dbAllowed = false
        dbCount = Number(row.count) + 1
        void admin.from('rate_limits').update({ count: dbCount, updated_at: new Date().toISOString() }).eq('key', key)
      } else {
        dbCount = Number(row.count) + 1
        void admin.from('rate_limits').update({ count: dbCount, updated_at: new Date().toISOString() }).eq('key', key)
      }
    } else {
      dbCount = 1
      dbResetAt = now + windowMs
      void admin.from('rate_limits').upsert(
        {
          key,
          count: 1,
          reset_at: new Date(dbResetAt).toISOString(),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'key' },
      )
    }
  } catch {
    // Si la tabla aún no se ha creado en Supabase, el fallback en memoria maneja la protección
  }

  const effectiveCount = Math.max(mem && now <= mem.resetAt ? mem.count + 1 : 1, dbCount)
  const effectiveResetAt = mem && now <= mem.resetAt ? mem.resetAt : dbResetAt

  inMemoryLimits.set(key, { count: effectiveCount, resetAt: effectiveResetAt })

  if (!dbAllowed || effectiveCount > maxAttempts) {
    const retryAfter = Math.max(1, Math.ceil((effectiveResetAt - now) / 1000))
    return {
      allowed: false,
      count: effectiveCount,
      remaining: 0,
      retryAfterSeconds: retryAfter,
    }
  }

  return {
    allowed: true,
    count: effectiveCount,
    remaining: Math.max(0, maxAttempts - effectiveCount),
    retryAfterSeconds: 0,
  }
}
