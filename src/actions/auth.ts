'use server'

import { createSupabaseServer } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'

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
