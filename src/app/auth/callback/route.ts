import { NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/server'
import { getAdminClient } from '@/lib/supabase/admin'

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
        const admin = getAdminClient()
        await admin.from('profiles').update({ active: true }).eq('id', data.user.id)
        await admin.from('user_company_access').update({ active: true }).eq('user_id', data.user.id)
      } catch {}
      return NextResponse.redirect(`${origin}/admin`)
    }
  }

  if (token_hash && type) {
    const { data, error } = await supabase.auth.verifyOtp({ token_hash, type })
    if (!error && data.user) {
      try {
        const admin = getAdminClient()
        await admin.from('profiles').update({ active: true }).eq('id', data.user.id)
        await admin.from('user_company_access').update({ active: true }).eq('user_id', data.user.id)
      } catch {}
      return NextResponse.redirect(`${origin}/admin`)
    }
  }

  return NextResponse.redirect(`${origin}/admin/login?error=auth`)
}
