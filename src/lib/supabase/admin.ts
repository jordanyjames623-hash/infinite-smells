import { createClient, type SupabaseClient } from '@supabase/supabase-js'

export function getAdminClient(): SupabaseClient {
  const adminUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const rawKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  if (!adminUrl || !rawKey) {
    throw new Error('Configuración de Supabase incompleta en variables de entorno.')
  }

  const adminKey = String(rawKey).replace(/['"\s]/g, '').trim()

  return createClient(adminUrl.trim(), adminKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}
