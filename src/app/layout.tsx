import { RefreshHandler } from '@/components/common/RefreshHandler'
import { PwaRegister } from '@/components/common/PwaRegister'
import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import { Cormorant_Garamond, Inter, Sora } from 'next/font/google'
import { headers } from 'next/headers'
import './globals.css'

const display = Cormorant_Garamond({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-display',
  display: 'swap',
})
const sans = Inter({ subsets: ['latin'], variable: '--font-sans', display: 'swap' })
const sora = Sora({
  subsets: ['latin'],
  weight: ['500', '600', '700', '800'],
  variable: '--font-sora',
  display: 'swap',
})

export async function generateMetadata(): Promise<Metadata> {
  let tenantName = 'Infinite Smells'
  let isAdmin = false

  try {
    const h = headers()
    isAdmin = h.get('x-is-admin-host') === '1'
    if (isAdmin) {
      tenantName = 'Infinite Smells Admin'
    } else {
      const headerName = h.get('x-company-name')
      if (headerName) {
        tenantName = headerName
      }
    }
  } catch {}

  return {
    title: { default: tenantName, template: `%s · ${tenantName}` },
    description: isAdmin
      ? 'Panel de administración y gestión empresarial'
      : 'Fragancias que dejan huella. Más que un aroma, es una esencia.',
    metadataBase: new URL('https://infinite-smells.com'),
    manifest: '/manifest.json',
    appleWebApp: {
      capable: true,
      statusBarStyle: 'black-translucent',
      title: tenantName,
    },
    icons: {
      icon: '/logo.png',
      apple: '/logo.png',
    },
  }
}

export const viewport: Viewport = {
  themeColor: '#07130b',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  viewportFit: 'cover',
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es" className={`${display.variable} ${sans.variable} ${sora.variable}`}>
      <body className="font-sans antialiased">
        <PwaRegister />
        <RefreshHandler />
        {children}
      </body>
    </html>
  )
}
