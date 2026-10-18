import { NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { resolveCompany } from '@/lib/data'

export const dynamic = 'force-dynamic'

export async function GET() {
  const h = headers()
  const isAdmin = h.get('x-is-admin-host') === '1'
  const host = (h.get('x-forwarded-host') || h.get('host') || '').toLowerCase().split(':')[0]

  // 1. Manifiesto para el panel administrativo (admin.infinite-smells.com o admin.localhost)
  if (isAdmin || host.startsWith('admin.')) {
    return NextResponse.json(
      {
        name: 'Infinite Smells Admin',
        short_name: 'Admin',
        description: 'Panel de administración y gestión empresarial Infinite Smells',
        start_url: '/admin',
        id: '/admin',
        scope: '/admin',
        display: 'standalone',
        background_color: '#07130b',
        theme_color: '#07130b',
        orientation: 'portrait-primary',
        lang: 'es-DO',
        categories: ['business', 'productivity'],
        icons: [
          {
            src: '/logo.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any maskable',
          },
          {
            src: '/logo.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
      {
        headers: {
          'Content-Type': 'application/manifest+json; charset=utf-8',
          'Cache-Control': 'public, max-age=60, s-maxage=60',
        },
      }
    )
  }

  // 2. Manifiesto dinámico por subdominio para la tienda / catálogo de cada cliente
  const { company } = await resolveCompany()
  const tenantName = company?.name || 'Infinite Smells'
  const logoUrl = company?.logo_url || '/logo.png'

  return NextResponse.json(
    {
      name: tenantName,
      short_name: tenantName,
      description: `Catálogo oficial de fragancias de ${tenantName}`,
      start_url: '/',
      id: '/',
      scope: '/',
      display: 'standalone',
      background_color: '#07130b',
      theme_color: '#07130b',
      orientation: 'portrait-primary',
      lang: 'es-DO',
      categories: ['shopping', 'business'],
      icons: [
        {
          src: logoUrl,
          sizes: '192x192',
          type: 'image/png',
          purpose: 'any maskable',
        },
        {
          src: logoUrl,
          sizes: '512x512',
          type: 'image/png',
          purpose: 'any maskable',
        },
      ],
    },
    {
      headers: {
        'Content-Type': 'application/manifest+json; charset=utf-8',
        'Cache-Control': 'public, max-age=60, s-maxage=60',
      },
    }
  )
}
