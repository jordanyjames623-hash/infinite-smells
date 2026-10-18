'use server'

import { createSupabaseServer } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { headers } from 'next/headers'

// Mapa en memoria para rate limiting por IP: IP -> marcas de tiempo (ms)
const loginAttempts = new Map<string, number[]>()

/**
 * Valida rate limit en el login: máximo 10 intentos por minuto por IP
 */
export async function checkLoginRateLimitAction(): Promise<{
  success: boolean
  error?: string
  status?: number
  retryAfter?: number
}> {
  try {
    const hdrs = headers()
    const ip =
      hdrs.get('x-forwarded-for')?.split(',')[0].trim() ||
      hdrs.get('x-real-ip') ||
      '127.0.0.1'

    const now = Date.now()
    const windowMs = 60 * 1000 // 1 minuto
    const maxAttempts = 10

    const timestamps = (loginAttempts.get(ip) || []).filter((t) => now - t < windowMs)

    if (timestamps.length >= maxAttempts) {
      const oldest = timestamps[0]
      const retryAfter = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000))
      const retryMinutes = Math.ceil(retryAfter / 60)
      const errorMsg = `Demasiados intentos, espera ${retryMinutes > 1 ? `${retryMinutes} minutos` : `${retryAfter} segundos`}.`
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
