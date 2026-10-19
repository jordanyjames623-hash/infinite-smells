import { createBrowserClient } from '@supabase/ssr'
import type { SupabaseClient } from '@supabase/supabase-js'

let client: SupabaseClient | undefined

// 30 días de persistencia garantizada para cookies de sesión (2,592,000 segundos)
const THIRTY_DAYS_SECONDS = 60 * 60 * 24 * 30

export function getSupabase(): SupabaseClient {
  if (!client) {
    const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim()
    const key = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim()

    client = createBrowserClient(url, key, {
      cookieOptions: {
        maxAge: THIRTY_DAYS_SECONDS,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
      },
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  }
  return client
}
