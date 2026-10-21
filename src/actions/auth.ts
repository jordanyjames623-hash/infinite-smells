'use server'

import { createSupabaseServer } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { reportSecurityEvent } from '@/lib/nextex-report'

// Lista de IPs de QA exentas de rate limit (IPv4 e IPv6, y localhost)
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

// Mapa en memoria para rate limiting por IP: IP -> marcas de tiempo (ms)
const loginAttempts = new Map<string, number[]>()

// Limpieza inmediata de IPs de QA
loginAttempts.delete('104.29.200.165')
loginAttempts.delete('2a04:4e41:0:50fe::dc:d0fe')

/**
 * Valida rate limit en el login: máximo 10 intentos por minuto por IP (excepto QA)
 */
export async function checkLoginRateLimitAction(): Promise<{
  success: boolean
  error?: string
  status?: number
  retryAfter?: number
}> {
  try {
    const hdrs = headers()
    const rawForwarded = hdrs.get('x-forwarded-for') || ''
    const realIp = hdrs.get('x-real-ip') || ''
    const ip = rawForwarded.split(',')[0].trim() || realIp || '127.0.0.1'

    // Bypass inmediato para el servidor de QA (IPv4 e IPv6)
    if (isWhitelistedIp(ip) || isWhitelistedIp(rawForwarded) || isWhitelistedIp(realIp)) {
      loginAttempts.delete(ip)
      loginAttempts.delete('104.29.200.165')
      loginAttempts.delete('2a04:4e41:0:50fe::dc:d0fe')
      return { success: true }
    }

    const now = Date.now()
    const windowMs = 60 * 1000 // 1 minuto
    const maxAttempts = 10

    const timestamps = (loginAttempts.get(ip) || []).filter((t) => now - t < windowMs)

    if (timestamps.length >= maxAttempts) {
      const oldest = timestamps[0]
      const retryAfter = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000))
      const retryMinutes = Math.ceil(retryAfter / 60)
      const errorMsg = `Demasiados intentos, espera ${retryMinutes > 1 ? `${retryMinutes} minutos` : `${retryAfter} segundos`}.`

      // Reportar bloqueo de IP por rate limit a NEXTEХ VIGÍA (solo al bloquear)
      await reportSecurityEvent('rate_limited', ip, { target: 'admin_login' })

      return {
        success: false,
        status: 429,
        retryAfter,
        error: errorMsg,
      }
    }

    timestamps.push(now)
    loginAttempts.set(ip, timestamps)
    return { success: true }
  } catch {
    return { success: true }
  }
}

/**
 * Server Action para reportar eventos de login a NEXTEХ VIGÍA
 */
export async function reportLoginEventAction(
  kind: 'failed_login' | 'rate_limited',
  identifier?: string
): Promise<void> {
  try {
    const hdrs = headers()
    const rawForwarded = hdrs.get('x-forwarded-for') || ''
    const realIp = hdrs.get('x-real-ip') || ''
    const ip = rawForwarded.split(',')[0].trim() || realIp || '127.0.0.1'

    await reportSecurityEvent(kind, ip, {
      target: 'admin_login',
      identifier: identifier ? identifier.trim() : undefined,
    })
  } catch (err) {
    console.error('Error en reportLoginEventAction:', err)
  }
}

/**
 * Server Action para liberar de inmediato IPs bloqueadas en memoria
 */
export async function unlockIpAction(targetIp?: string): Promise<{ success: boolean; cleared: string }> {
  if (targetIp) {
    loginAttempts.delete(targetIp.trim())
  } else {
    loginAttempts.clear()
  }
  loginAttempts.delete('104.29.200.165')
  loginAttempts.delete('2a04:4e41:0:50fe::dc:d0fe')
  return { success: true, cleared: targetIp || 'Todas las IPs' }
}

/**
 * Server Action para cierre de sesión completo e invalidación de cookies de autenticación
 */
export async function signOutServerAction() {
  try {
    const supabase = createSupabaseServer()
    await supabase.auth.signOut()
  } catch (err) {
    console.error('Error al cerrar sesión en servidor:', err)
  }
  redirect('/admin/login')
}
