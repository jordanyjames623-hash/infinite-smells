import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

interface CookieToSet {
  name: string
  value: string
  options?: Record<string, unknown>
}

// 30 días de persistencia garantizada para tokens de sesión (2,592,000 segundos)
const THIRTY_DAYS_SECONDS = 60 * 60 * 24 * 30

export function createClient() {
  const cookieStore = cookies()

  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim()
  const key = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim()

  if (!url || !key) {
    throw new Error('Configuración de Supabase no encontrada en variables de entorno.')
  }

  const isProd = process.env.NODE_ENV === 'production'

  return createServerClient(url, key, {
    cookieOptions: {
      maxAge: THIRTY_DAYS_SECONDS,
      // SEC-005: httpOnly explícito en todas las cookies de sesión.
      httpOnly: true,
      sameSite: 'lax',
      secure: isProd,
      path: '/',
    },
    cookies: {
      getAll() {
        return cookieStore.getAll()
      },
      setAll(cookiesToSet: CookieToSet[]) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            const isDeleting = !value || value === ''
            const maxAge = isDeleting
              ? 0
              : typeof options?.maxAge === 'number' && options.maxAge > THIRTY_DAYS_SECONDS
              ? options.maxAge
              : THIRTY_DAYS_SECONDS

            cookieStore.set({
              name,
              value,
              ...options,
              maxAge,
              expires: isDeleting ? new Date(0) : new Date(Date.now() + maxAge * 1000),
              // SEC-005: httpOnly explícito (un XSS no debe leer tokens).
              httpOnly: true,
              secure: isProd,
              sameSite: 'lax',
              path: '/',
            } as any)
          })
        } catch {
          // Server Component
        }
      },
    },
  })
}

export const createSupabaseServer = createClient
