'use client'

import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { Instagram, Facebook } from 'lucide-react'

interface FooterProps {
  name?: string
  whatsapp?: string
  instagram?: string
  tiktok?: string
  facebook?: string
}

function TikTokIcon({ size = 18, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64c.29 0 .58.04.85.12V9.41a6.33 6.33 0 0 0-.85-.06 6.34 6.34 0 0 0-6.34 6.34 6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.34-6.34V8.75a8.18 8.18 0 0 0 4.77 1.52V6.84a4.85 4.85 0 0 1-1.05-.15z" />
    </svg>
  )
}

function WhatsAppIcon({ size = 18, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2zm.01 1.67c2.2 0 4.26.86 5.82 2.42a8.23 8.23 0 0 1 2.41 5.83c0 4.54-3.7 8.24-8.24 8.24-1.42 0-2.82-.37-4.06-1.07l-.29-.17-3.12.82.83-3.04-.19-.3a8.21 8.21 0 0 1-1.26-4.48c0-4.54 3.7-8.24 8.24-8.24zm4.52 11.66c-.25-.12-1.47-.72-1.7-.81-.23-.08-.39-.12-.56.12-.17.25-.64.81-.79.97-.14.17-.29.19-.54.06-.25-.12-1.05-.39-2-1.23-.74-.66-1.24-1.47-1.39-1.72-.14-.25-.02-.38.11-.5.11-.11.25-.29.37-.43.12-.14.17-.25.25-.41.08-.17.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.4-.42-.56-.43h-.47c-.17 0-.44.06-.67.31-.23.25-.88.86-.88 2.1 0 1.24.9 2.44 1.03 2.61.12.17 1.77 2.7 4.29 3.79.6.26 1.07.41 1.43.53.6.19 1.15.16 1.58.1.48-.07 1.47-.6 1.68-1.18.21-.58.21-1.07.15-1.18-.06-.11-.23-.17-.48-.3z" />
    </svg>
  )
}

export function Footer({ name = 'Infinite Smells', whatsapp, instagram, tiktok, facebook }: FooterProps) {
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const tenantMatch = pathname.match(/^\/(?:catalogo|tienda)\/([^/?#]+)/)
  const tenantFromPath = tenantMatch && tenantMatch[1] !== 'infinite-smells' ? tenantMatch[1] : null
  const tenantFromQuery = searchParams ? searchParams.get('empresa') || searchParams.get('c') : null
  const activeTenant = tenantFromPath || (tenantFromQuery && tenantFromQuery !== 'infinite-smells' ? tenantFromQuery : null)

  const displayName = activeTenant ? activeTenant.replace(/-/g, ' ') : name
  const homeHref = activeTenant ? `/catalogo/${activeTenant}` : '/'
  const catalogHref = activeTenant ? `/catalogo/${activeTenant}` : '/catalogo'

  const socialLinks = [
    {
      name: 'Instagram',
      href: instagram || 'https://www.instagram.com/infinitesmells_jc?stkn=MWsyazFuaWo3MDNwcg%3D%3D&utm_source=qr',
      icon: Instagram,
    },
    {
      name: 'TikTok',
      href: tiktok || 'https://www.tiktok.com/@infinite.smells?_r=1&_t=ZT-99xYwq5OHsb',
      icon: TikTokIcon,
    },
    {
      name: 'Facebook',
      href: facebook || 'https://www.facebook.com/share/1d2icEcQhn/?mibextid=wwXIfr',
      icon: Facebook,
    },
    {
      name: 'WhatsApp',
      href: whatsapp ? `https://wa.me/${whatsapp.replace(/\D/g, '')}` : 'https://wa.me/18092498196',
      icon: WhatsAppIcon,
    },
  ]

  return (
    <footer id="contacto" className="border-t border-black/10 bg-sand-100 text-army-950">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:py-16">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-3">
          {/* Marca */}
          <div>
            <span className="font-display text-2xl font-bold uppercase tracking-wider text-army-900 capitalize">
              {displayName}
            </span>
            <p className="mt-3 max-w-xs text-sm text-black/70">
              Fragancias y perfumes exclusivos que definen tu presencia en cada momento.
            </p>
          </div>

          {/* Navegación rápida */}
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-[0.2em] text-army-700">
              Navegación
            </h4>
            <ul className="mt-4 space-y-2.5 text-sm">
              {!activeTenant && (
                <li>
                  <Link href={homeHref} className="text-black/75 transition hover:text-army-900">
                    Inicio
                  </Link>
                </li>
              )}
              <li>
                <Link href={catalogHref} className="text-black/75 transition hover:text-army-900">
                  Catálogo
                </Link>
              </li>
              {!activeTenant && (
                <li>
                  <Link href="/#nosotros" className="text-black/75 transition hover:text-army-900">
                    Nosotros
                  </Link>
                </li>
              )}
            </ul>
          </div>

          {/* Contacto y Redes */}
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-[0.2em] text-army-700">
              Contacto y Redes
            </h4>
            <p className="mt-4 text-sm text-black/70">
              Síguenos en nuestras plataformas o escríbenos directamente para asesoría:
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              {socialLinks.map((item) => {
                const Icon = item.icon
                return (
                  <a
                    key={item.name}
                    href={item.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={item.name}
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-black/10 bg-white/90 text-army-900 shadow-sm transition hover:-translate-y-0.5 hover:border-army-800 hover:bg-army-900 hover:text-sand-50"
                  >
                    <Icon size={18} />
                  </a>
                )
              })}
            </div>
          </div>
        </div>

        {/* Créditos finales */}
        <div className="mt-12 flex flex-col items-center justify-between border-t border-black/5 pt-6 text-xs text-black/50 sm:flex-row">
          <p className="capitalize">© {new Date().getFullYear()} {displayName}. Todos los derechos reservados.</p>
          <p className="mt-2 sm:mt-0">República Dominicana</p>
        </div>
      </div>
    </footer>
  )
}
