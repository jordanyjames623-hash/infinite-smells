import Link from 'next/link'
import { Instagram, Facebook, MessageCircle } from 'lucide-react'

interface FooterProps {
  name?: string
  whatsapp?: string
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

export function Footer({ name = 'Infinite Smells', whatsapp }: FooterProps) {
  const socialLinks = [
    {
      name: 'Instagram',
      href: 'https://www.instagram.com/infinitesmells_jc?stkn=MWsyazFuaWo3MDNwcg%3D%3D&utm_source=qr',
      icon: Instagram,
    },
    {
      name: 'TikTok',
      href: 'https://www.tiktok.com/@infinite.smells?_r=1&_t=ZT-99xYwq5OHsb',
      icon: TikTokIcon,
    },
    {
      name: 'Facebook',
      href: 'https://www.facebook.com/share/1d2icEcQhn/?mibextid=wwXIfr',
      icon: Facebook,
    },
    {
      name: 'WhatsApp',
      href: whatsapp ? `https://wa.me/${whatsapp.replace(/\D/g, '')}` : 'https://wa.me/18090000000',
      icon: MessageCircle,
    },
  ]

  return (
    <footer id="contacto" className="border-t border-black/10 bg-sand-100 text-army-950">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:py-16">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-3">
          {/* Marca */}
          <div>
            <span className="font-display text-2xl font-bold uppercase tracking-wider text-army-900">
              {name}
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
              <li>
                <Link href="/" className="text-black/75 transition hover:text-army-900">
                  Inicio
                </Link>
              </li>
              <li>
                <Link href="/catalogo" className="text-black/75 transition hover:text-army-900">
                  Catálogo
                </Link>
              </li>
              <li>
                <Link href="/#nosotros" className="text-black/75 transition hover:text-army-900">
                  Nosotros
                </Link>
              </li>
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
          <p>© {new Date().getFullYear()} {name}. Todos los derechos reservados.</p>
          <p className="mt-2 sm:mt-0">República Dominicana</p>
        </div>
      </div>
    </footer>
  )
}
