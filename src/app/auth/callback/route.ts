import { NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/server'
import { getAdminClient } from '@/lib/supabase/admin'

/**
 * A-02: auto-reactivación solo para registro fresco.
 * Un enlace de recuperación de contraseña (type=recovery) de un empleado
 * despedido/suspendido NO debe reactivar su perfil ni su acceso. Solo un
 * signup recién creado (≤24 h) y cuya empresa no esté suspendida/inactiva
 * puede auto-activarse, igual que el resguardo SEC-009 de
 * confirmTenantEmailAction en src/actions/saas.ts.
 */
async function activateOnlyFreshSignup(
  user: { id: string; created_at?: string; email?: string | null },
  type?: string | null,
) {
  if (type === 'recovery') return
  const createdMs = user.created_at ? new Date(user.created_at).getTime() : 0
  const isFresh = createdMs > 0 && Date.now() - createdMs <= 24 * 60 * 60 * 1000
  if (!isFresh) return
  const admin = getAdminClient()
  const { data: comp } = await admin
    .from('companies')
    .select('status')
    .eq('email', user.email || '')
    .maybeSingle()
  if (comp?.status === 'suspended' || comp?.status === 'inactive') return
  await admin.from('profiles').update({ active: true }).eq('id', user.id).eq('active', false)
  await admin.from('user_company_access').update({ active: true }).eq('user_id', user.id).eq('is_owner', true)
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  const token_hash = searchParams.get('token_hash')
  const type = searchParams.get('type') as any

  const supabase = createSupabaseServer()

  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code)
    if (!error && data.user) {
      // Activar perfil de la empresa si estaba pendiente
      try {
        await activateOnlyFreshSignup(data.user, type)
      } catch {}
      return NextResponse.redirect(`${origin}/admin`)
    }
  }

  if (token_hash && type) {
    const { data, error } = await supabase.auth.verifyOtp({ token_hash, type })
    if (!error && data.user) {
      try {
        await activateOnlyFreshSignup(data.user, type)
      } catch {}
      return NextResponse.redirect(`${origin}/admin`)
    }
  }

  return NextResponse.redirect(`${origin}/admin/login?error=auth`)
}
