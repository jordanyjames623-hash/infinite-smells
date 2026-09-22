import Link from 'next/link'
import { Logo } from './Logo'
import { waLink } from '@/lib/format'

export function Footer({ name, whatsapp }: { name: string; whatsapp: string }) {
  return (
    <footer className="bg-army-950 text-sand-200">
      <div className="mx-auto grid max-w-6xl gap-10 px-6 py-14 md:grid-cols-3">
        <div>
          <Logo light />
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-sand-200/70">
            Fragancias que dejan huella. Más que un aroma, es una esencia.
          </p>
        </div>
        <div>
          <p className="eyebrow !text-army-300">Explorar</p>
          <ul className="mt-4 space-y-2.5 text-sm">
            <li>
              <Link href="/catalogo" className="transition hover:text-white">
                Catálogo
              </Link>
            </li>
            <li>
              <Link href="/#nosotros" className="transition hover:text-white">
                Nosotros
              </Link>
            </li>
            <li>
              <Link href="/#contacto" className="transition hover:text-white">
                Contacto
              </Link>
            </li>
            <li>
              <Link href="/carrito" className="transition hover:text-white">
                Carrito
              </Link>
            </li>
          </ul>
        </div>
        <div>
          <p className="eyebrow !text-army-300">Pedidos</p>
          <p className="mt-4 text-sm text-sand-200/70">Haz tu pedido y te atendemos directamente por WhatsApp.</p>
          {whatsapp && (
            <a
              href={waLink(whatsapp, `Hola ${name}, quisiera más información.`)}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-glass mt-4 !text-sand-50 !border-white/15 !bg-white/10 hover:!bg-white/20"
            >
              Escribir por WhatsApp
            </a>
          )}
        </div>
      </div>
      <div className="border-t border-white/10 px-6 py-5 text-center text-xs text-sand-200/50">
        © {new Date().getFullYear()} {name}. Todos los derechos reservados.
      </div>
    </footer>
  )
}
