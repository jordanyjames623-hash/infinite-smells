import { CatalogSettingsModal } from '@/components/site/CatalogSettingsModal'
import type { ReactNode } from 'react'
import { CartProvider } from '@/components/site/CartProvider'
import { Header } from '@/components/site/Header'
import { Footer } from '@/components/site/Footer'
import { NextexChatWidget } from '@/components/common/NextexChatWidget'
import { getPublicSettings } from '@/lib/data'

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function SiteLayout({ children }: { children: ReactNode }) {
  const settings = await getPublicSettings()
  const tmpl = settings.template

  return (
    <CartProvider>
      {tmpl && (
        <style
          dangerouslySetInnerHTML={{
            __html: `
              :root {
                --template-primary: ${tmpl.primaryColor};
                --template-secondary: ${tmpl.secondaryColor || tmpl.primaryColor};
                --template-accent: ${tmpl.accentColor || '#d4af37'};
                ${tmpl.fontFamily ? `--font-display: '${tmpl.fontFamily}', serif;` : ''}
              }
              .btn-primary {
                background-color: ${tmpl.primaryColor} !important;
                border-color: ${tmpl.accentColor || tmpl.primaryColor} !important;
              }
            `,
          }}
        />
      )}
      <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" style={{ transform: 'translate3d(0,0,0)' }}>
        <div 
          className="absolute -right-32 top-1/4 h-[440px] w-[440px] rounded-full opacity-30" 
          style={{ background: 'radial-gradient(circle, rgba(110,125,98,0.4) 0%, transparent 70%)' }} 
        />
        <div 
          className="absolute -left-40 bottom-0 h-[420px] w-[420px] rounded-full opacity-35" 
          style={{ background: 'radial-gradient(circle, rgba(230,225,215,0.5) 0%, transparent 70%)' }} 
        />
      </div>
      <Header />
      <main>
        {children}
        <CatalogSettingsModal />
      </main>
      <Footer
        name={settings.name}
        whatsapp={settings.whatsapp}
        instagram={settings.instagramUrl}
        tiktok={settings.tiktokUrl}
        facebook={settings.facebookUrl}
      />
      <NextexChatWidget />
    </CartProvider>
  )
}
