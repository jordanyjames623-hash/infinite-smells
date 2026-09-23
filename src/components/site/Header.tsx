'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useState, type FormEvent } from 'react'
import { Menu, Search, ShoppingBag, X } from 'lucide-react'
import { Logo } from './Logo'
import { useCart } from './CartProvider'

const links = [
  { href: '/', label: 'Inicio' },
  { href: '/catalogo', label: 'Catálogo' },
  { href: '/#nosotros', label: 'Nosotros' },
  { href: '/#contacto', label: 'Contacto' },
]

export function Header() {
  const pathname = usePathname()
  const router = useRouter()
  const { count } = useCart()
  const [open, setOpen] = useState(false)
  const [searching, setSearching] = useState(false)
  const [q, setQ] = useState('')
  const [dark, setDark] = useState(false)

  useEffect(() => {
    setOpen(false)
    setSearching(false)
  }, [pathname])

  // Sobre el hero oscuro del inicio el header usa vidrio oscuro; al bajar cambia a vidrio claro
  useEffect(() => {
    let ticking = false
    const on = () => {
      if (!ticking) {
        window.requestAnimationFrame(() => {
          const next = pathname === '/' && window.scrollY < window.innerHeight * 0.6
          setDark(prev => (prev !== next ? next : prev))
          ticking = false
        })
        ticking = true
      }
    }
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [pathname])

  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : ''
    return () => {
      document.body.style.overflow = ''
    }
  }, [open])

  function submit(e: FormEvent) {
    e.preventDefault()
    const t = q.trim()
    router.push(t ? `/catalogo?q=${encodeURIComponent(t)}` : '/catalogo')
    setSearching(false)
    setOpen(false)
  }

  return (
    <>
      <header className="fixed inset-x-0 top-0 z-50 px-3 pt-3 sm:px-6 sm:pt-4">
        <div
          className={`mx-auto flex max-w-6xl items-center justify-between rounded-full px-4 py-2.5 transition-all duration-500 sm:px-5 ${
            dark ? 'glass-dark text-sand-50' : 'glass text-army-900'
          }`}
        >
          <Link href="/" aria-label="Infinite Smells, inicio" className="transition hover:opacity-80">
            <Logo light={dark} />
          </Link>

          <nav className="hidden items-center gap-1 md:flex" aria-label="Principal">
            {links.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className="fixed top-4 left-1/2 -translate-x-1/2 z-40 w-[95%] max-w-5xl rounded-full bg-[#121614]/90 backdrop-blur-md border border-white/10 shadow-2xl px-4 py-2.5 text-sand-50 transition-all duration-300"
              >
                {l.label}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setSearching((s) => !s)}
              aria-label="Buscar"
              className="fixed top-4 left-1/2 -translate-x-1/2 z-40 w-[95%] max-w-5xl rounded-full bg-[#121614]/90 backdrop-blur-md border border-white/10 shadow-2xl px-4 py-2.5 text-sand-50 transition-all duration-300"
            >
              <Search size={19} />
            </button>
            <Link
              href="/carrito"
              aria-label={`Carrito, ${count} artículos`}
              className="fixed top-4 left-1/2 -translate-x-1/2 z-40 w-[95%] max-w-5xl rounded-full bg-[#121614]/90 backdrop-blur-md border border-white/10 shadow-2xl px-4 py-2.5 text-sand-50 transition-all duration-300"
            >
              <ShoppingBag size={19} />
              {count > 0 && (
                <span className="absolute -right-0.5 -top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-army-800 px-1 text-[10px] font-semibold text-white animate-fade-in">
                  {count}
                </span>
              )}
            </Link>
            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-label="Abrir menú"
              className="fixed top-4 left-1/2 -translate-x-1/2 z-40 w-[95%] max-w-5xl rounded-full bg-[#121614]/90 backdrop-blur-md border border-white/10 shadow-2xl px-4 py-2.5 text-sand-50 transition-all duration-300"
            >
              <Menu size={20} />
            </button>
          </div>
        </div>

        {searching && (
          <form
            onSubmit={submit}
            className="glass mx-auto mt-2 flex max-w-6xl animate-sheet-in items-center gap-2 rounded-full py-2 pl-5 pr-2"
          >
            <Search size={18} className="text-army-700" />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar perfumes, marcas…"
              className="min-w-0 flex-1 bg-transparent py-2 text-sm outline-none placeholder:text-army-900/40"
            />
            <button type="submit" className="btn-primary btn-sm">
              Buscar
            </button>
          </form>
        )}
      </header>

      {open && (
        <div className="fixed inset-0 z-[60] animate-fade-in bg-army-950/85 backdrop-blur-2xl md:hidden">
          <div className="flex items-center justify-between px-6 pt-6">
            <Logo light />
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Cerrar menú"
              className="grid h-11 w-11 place-items-center rounded-full border border-white/15 text-sand-50 active:scale-95"
            >
              <X size={20} />
            </button>
          </div>
          <nav className="mt-14 flex flex-col px-8" aria-label="Móvil">
            {links.map((l, i) => (
              <Link
                key={l.href}
                href={l.href}
                onClick={() => setOpen(false)}
                style={{ animationDelay: `${i * 70}ms` }}
                className="animate-fade-up border-b border-white/10 py-5 font-display text-4xl font-medium text-sand-50"
              >
                {l.label}
              </Link>
            ))}
            <Link
              href="/carrito"
              onClick={() => setOpen(false)}
              style={{ animationDelay: '300ms' }}
              className="animate-fade-up py-5 font-display text-4xl font-medium text-sand-200"
            >
              Carrito{count > 0 ? ` (${count})` : ''}
            </Link>
          </nav>
        </div>
      )}
    </>
  )
}
