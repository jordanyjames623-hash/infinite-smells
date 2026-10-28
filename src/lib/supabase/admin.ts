import { createClient, type SupabaseClient } from '@supabase/supabase-js'

export function getAdminClient(): SupabaseClient {
  const adminUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  // SEC-032: sin fallback a la llave anon. Si falta service_role, se falla
  // ruidosamente en vez de operar degradado y silencioso.
  const rawKey = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!adminUrl || !rawKey) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY no configurado en variables de entorno.')
  }

  const adminKey = String(rawKey).replace(/['"\s]/g, '').trim()

  return createClient(adminUrl.trim(), adminKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}
