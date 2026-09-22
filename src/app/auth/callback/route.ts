import { NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/server'

// Destino de Google / Apple para el PERSONAL. Los clientes nunca pasan por aquí.
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')

  if (code) {
    const supabase = createSupabaseServer()
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    if (!error) return NextResponse.redirect(`${origin}/admin`)
  }
  return NextResponse.redirect(`${origin}/admin/login?error=auth`)
}
