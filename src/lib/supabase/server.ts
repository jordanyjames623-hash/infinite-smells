import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

interface CookieToSet {
  name: string
  value: string
  options?: Record<string, unknown>
}

// 1 año de persistencia para tokens de sesión móvil y PWA
const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365

export function createClient() {
  const cookieStore = cookies()

  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim()
  const key = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim()

  if (!url || !key) {
    throw new Error('Configuración de Supabase no encontrada en variables de entorno.')
  }

  const isProd = process.env.NODE_ENV === 'production'

  return createServerClient(url, key, {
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
              : typeof options?.maxAge === 'number' && options.maxAge > 0
              ? options.maxAge
              : ONE_YEAR_SECONDS

            cookieStore.set({
              name,
              value,
              ...options,
              maxAge,
              expires: isDeleting ? new Date(0) : new Date(Date.now() + maxAge * 1000),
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
