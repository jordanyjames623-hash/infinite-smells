import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

interface CookieToSet {
  name: string
  value: string
  options?: Record<string, unknown>
}

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request })
  const path = request.nextUrl.pathname

  const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://fmfcepxbpkrbpyivguni.supabase.co').trim()
  const supabaseKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZtZmNlcHhicGtyYnB5aXZndW5pIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODk4Njc1MDMsImV4cCI6MjEwNTQ0MzUwM30._OMupu-jXcACJT-D6YJBtO0JHyhXglomLZwnGo4XrkU').trim()

  if (!supabaseUrl || !supabaseKey) {
    if (path.startsWith('/admin') && !path.startsWith('/admin/login')) {
      const url = request.nextUrl.clone()
      url.pathname = '/admin/login'
      return NextResponse.redirect(url)
    }
    return response
  }

  try {
    const supabase = createServerClient(supabaseUrl, supabaseKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(list: CookieToSet[]) {
          list.forEach(({ name, value }) => request.cookies.set(name, value))
          response = NextResponse.next({ request })
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options as never))
        },
      },
    })

    const { data: { user } } = await supabase.auth.getUser()

    if (path.startsWith('/admin') && !path.startsWith('/admin/login')) {
      if (!user) {
        const url = request.nextUrl.clone()
        url.pathname = '/admin/login'
        return NextResponse.redirect(url)
      }
    }

    if (path === '/admin/login' && user) {
      const url = request.nextUrl.clone()
      url.pathname = '/admin'
      return NextResponse.redirect(url)
    }
  } catch {
    if (path.startsWith('/admin') && !path.startsWith('/admin/login')) {
      const url = request.nextUrl.clone()
      url.pathname = '/admin/login'
      return NextResponse.redirect(url)
    }
  }

  return response
}

export const config = {
  matcher: ['/admin/:path*'],
}
