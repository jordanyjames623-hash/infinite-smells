import type { ReactNode } from 'react'
import { CartProvider } from '@/components/site/CartProvider'
import { Header } from '@/components/site/Header'
import { Footer } from '@/components/site/Footer'
import { getPublicSettings } from '@/lib/data'

export const dynamic = 'force-dynamic'

export default async function SiteLayout({ children }: { children: ReactNode }) {
  const settings = await getPublicSettings()
  return (
    <CartProvider>
      <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute -right-32 top-1/4 h-[440px] w-[440px] rounded-full bg-army-300/25 blur-[120px]" />
        <div className="absolute -left-40 bottom-0 h-[420px] w-[420px] rounded-full bg-sand-300/40 blur-[120px]" />
      </div>
      <Header />
      <main>{children}</main>
      <Footer name={settings.name} whatsapp={settings.whatsapp} />
    </CartProvider>
  )
}
