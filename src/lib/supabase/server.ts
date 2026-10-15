import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { cookies } from 'next/headers'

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
      httpOnly: true,
      secure: isProd,
      sameSite: 'lax',
      path: '/',
    },
    cookies: {
      get(name: string) {
        return cookieStore.get(name)?.value
      },
      set(name: string, value: string, options: CookieOptions) {
        try {
          cookieStore.set({
            name,
            value,
            ...options,
            httpOnly: true,
            secure: isProd,
            sameSite: 'lax',
            path: '/',
          })
        } catch {
          // Server Component
        }
      },
      remove(name: string, options: CookieOptions) {
        try {
          cookieStore.set({
            name,
            value: '',
            ...options,
            httpOnly: true,
            secure: isProd,
            sameSite: 'lax',
            path: '/',
          })
        } catch {
          // Server Component
        }
      },
    },
  })
}

export const createSupabaseServer = createClient
