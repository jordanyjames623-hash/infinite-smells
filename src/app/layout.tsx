import { RefreshHandler } from '@/components/common/RefreshHandler'
import { PwaRegister } from '@/components/common/PwaRegister'
import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import { Cormorant_Garamond, Inter } from 'next/font/google'
import './globals.css'

const display = Cormorant_Garamond({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-display',
  display: 'swap',
})
const sans = Inter({ subsets: ['latin'], variable: '--font-sans', display: 'swap' })

export const metadata: Metadata = {
  title: { default: 'Infinite Smells', template: '%s · Infinite Smells' },
  description: 'Fragancias que dejan huella. Más que un aroma, es una esencia.',
  metadataBase: new URL('https://infinite-smells.vercel.app'),
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Infinite Smells',
  },
  icons: {
    icon: '/logo.png',
    apple: '/logo.png',
  },
}

export const viewport: Viewport = {
  themeColor: '#07130b',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  viewportFit: 'cover',
}

export default function RootLayout({ children }: { children: ReactNode }) {
  const nextexWidgetKey = process.env.NEXT_PUBLIC_NEXTEX_WIDGET_KEY

  return (
    <html lang="es" className={`${display.variable} ${sans.variable}`}>
      <body className="font-sans antialiased">
        <PwaRegister />
        <RefreshHandler />
        {children}
        {nextexWidgetKey ? (
          <script
            src="https://nextex-seven.vercel.app/widget/nextex-chat.js"
            data-key={nextexWidgetKey}
            defer
          />
        ) : null}
      </body>
    </html>
  )
}
