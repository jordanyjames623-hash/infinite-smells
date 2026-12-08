import { CatalogSettingsModal } from '@/components/site/CatalogSettingsModal'
import type { ReactNode } from 'react'
import { CartProvider } from '@/components/site/CartProvider'
import { Header } from '@/components/site/Header'
import { ChristmasDecor } from '@/components/site/ChristmasDecor'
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
              ${tmpl.fontFamily ? `@import url('https://fonts.googleapis.com/css2?family=${encodeURIComponent(tmpl.fontFamily).replace(/%20/g, '+')}:wght@300;400;500;600;700;800&display=swap');` : ''}

              :root {
                --template-primary: ${tmpl.primaryColor};
                --template-secondary: ${tmpl.secondaryColor || tmpl.primaryColor};
                --template-accent: ${tmpl.accentColor || '#d4af37'};
                ${tmpl.fontFamily ? `--font-display: '${tmpl.fontFamily}', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;` : ''}
              }

              /* Tipografía global del catálogo */
              ${tmpl.fontFamily ? `
              h1, h2, h3, h4, .font-display {
                font-family: var(--font-display) !important;
              }
              ` : ''}

              /* 1. Botones de compra y botones primarios */
              .btn-primary,
              .btn-cart-action,
              .btn-light,
              button.btn-primary,
              button.btn-cart-action,
              a.btn-primary,
              a.btn-light {
                background-color: var(--template-primary) !important;
                border-color: var(--template-accent, var(--template-primary)) !important;
                color: #ffffff !important;
              }
              .btn-primary:hover,
              .btn-cart-action:hover,
              .btn-light:hover {
                filter: brightness(1.1);
              }

              /* 2. Precios en tarjetas, detalle de producto y carrito */
              .product-price,
              [data-template-price],
              article .dark\\:text-emerald-400,
              article .text-army-950.tabular-nums,
              .text-emerald-800,
              .text-army-800 {
                color: var(--template-primary) !important;
              }

              /* 3. Badges, insignias y selectores de decants/presentaciones */
              article .bg-emerald-500\\/15,
              article .border-emerald-500\\/30 {
                background-color: color-mix(in srgb, var(--template-primary) 15%, transparent) !important;
                border-color: color-mix(in srgb, var(--template-primary) 35%, transparent) !important;
                color: var(--template-primary) !important;
              }
              article .text-emerald-400 {
                color: var(--template-primary) !important;
              }
              article .bg-emerald-500\\/25 {
                background-color: color-mix(in srgb, var(--template-primary) 28%, transparent) !important;
                border-color: color-mix(in srgb, var(--template-primary) 50%, transparent) !important;
                color: #ffffff !important;
              }
              /* Insignias de oferta y descuento (Acento) */
              article .bg-amber-500\\/20,
              article .border-amber-500\\/30,
              article .text-amber-700,
              article .dark\\:text-amber-300 {
                background-color: color-mix(in srgb, var(--template-accent) 20%, transparent) !important;
                border-color: color-mix(in srgb, var(--template-accent) 40%, transparent) !important;
                color: var(--template-accent) !important;
              }

              /* 4. Tarjetas de producto (hover border & glow) */
              article.group:hover {
                border-color: color-mix(in srgb, var(--template-primary) 45%, rgba(255,255,255,0.15)) !important;
              }

              /* 5. Hero y secciones destacadas */
              .text-army-300,
              .hero-eyebrow,
              section .text-army-300 {
                color: var(--template-accent, var(--template-primary)) !important;
              }
              section .text-army-700 {
                color: var(--template-primary) !important;
              }

              /* 6. Luces ambientales Liquid Glass adaptadas a la plantilla */
              .site-ambient-blob-1 {
                background: radial-gradient(circle, color-mix(in srgb, var(--template-primary) 40%, transparent) 0%, transparent 70%) !important;
              }
              .site-ambient-blob-2 {
                background: radial-gradient(circle, color-mix(in srgb, var(--template-accent) 30%, transparent) 0%, transparent 70%) !important;
              }

              /* 7. Pie de página (Footer) */
              footer .text-army-900,
              footer h4 {
                color: var(--template-primary) !important;
              }
              footer a:hover {
                color: var(--template-primary) !important;
              }

              /* 8. Ficha individual de producto y variantes */
              .variant-pill-active {
                background-color: var(--template-primary) !important;
                border-color: var(--template-accent) !important;
                color: #ffffff !important;
              }
            `,
          }}
        />
      )}
      <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" style={{ transform: 'translate3d(0,0,0)' }}>
        <div 
          className="site-ambient-blob-1 absolute -right-32 top-1/4 h-[440px] w-[440px] rounded-full opacity-30" 
          style={{ background: 'radial-gradient(circle, rgba(110,125,98,0.4) 0%, transparent 70%)' }} 
        />
        <div 
          className="site-ambient-blob-2 absolute -left-40 bottom-0 h-[420px] w-[420px] rounded-full opacity-35" 
          style={{ background: 'radial-gradient(circle, rgba(230,225,215,0.5) 0%, transparent 70%)' }} 
        />
      </div>
      <Header />
      <ChristmasDecor />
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
