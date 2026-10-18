import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

interface CookieToSet {
  name: string
  value: string
  options?: Record<string, unknown>
}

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
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set({
              name,
              value,
              ...options,
              secure: isProd,
              sameSite: 'lax',
              path: '/',
            } as any)
          )
        } catch {
          // Server Component
        }
      },
    },
  })
}

export const createSupabaseServer = createClient
