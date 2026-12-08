'use client'

import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useState, type FormEvent } from 'react'
import { Menu, Search, ShoppingBag, X } from 'lucide-react'
import { Logo } from './Logo'
import { useCart } from './CartProvider'
import { getTenantBrandingAction, type TenantBranding } from '@/actions/settings'

// Gorro de Santa en SVG (temporal, Navidad): rojo con borde blanco y pompón,
// ligeramente inclinado, sentado encima del logo. Solo en la tienda principal
// (sin activeTenant); no va en tiendas de otros negocios.
// El gorro va ENTERO dentro de la píldora: la píldora está a 12 px del borde
// superior del viewport (pt-3) y el logo a 22 px, así que un gorro que asome
// por encima del borde se lee cortado en móvil (pasó con -top-4 y -top-5).
// Con -top-0.5/w-9 el pico queda ~11 px por debajo del borde superior de la
// píldora y el pompón cae sobre el círculo oscuro del logo. NO subirlo:
// con -top-2 el pompón quedaba ~90% sobre la píldora clara (blanco sobre
// blanco = invisible) y la punta se leía cortada aunque el pico estaba entero.
// El stroke gris y el drop-shadow hacen legibles la banda y el pompón también
// sobre fondo claro.
function SantaHat({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 56"
      aria-hidden="true"
      className={`pointer-events-none absolute ${className}`}
      style={{ filter: 'drop-shadow(0 1px 1px rgba(0, 0, 0, 0.35))' }}
    >
      <path
        d="M4 42 C 6 20, 22 6, 40 6 C 50 6, 56 12, 55 20 C 54 27, 48 29, 43 26 C 36 21, 28 25, 24 33 C 21 38, 20 40, 20 42 Z"
        fill="#dc2626"
      />
      <rect x="2" y="40" width="52" height="10" rx="5" fill="#ffffff" stroke="#64748b" strokeWidth="1.5" />
      <circle cx="53" cy="22" r="7" fill="#ffffff" stroke="#64748b" strokeWidth="1.5" />
    </svg>
  )
}

export function Header() {
  const pathname = usePathname()
  const router = useRouter()
  const searchParams = useSearchParams()
  const { count } = useCart()
  const [open, setOpen] = useState(false)
  const [searching, setSearching] = useState(false)
  const [q, setQ] = useState('')
  const [dark, setDark] = useState(false)

  // Identificar el tenant activo a partir de la ruta o query params
  const tenantMatch = pathname.match(/^\/(?:catalogo|tienda)\/([^/?#]+)/)
  const tenantFromPath = tenantMatch && tenantMatch[1] !== 'infinite-smells' ? tenantMatch[1] : null
  const tenantFromQuery = searchParams ? searchParams.get('empresa') || searchParams.get('c') : null
  const currentTenantSlug = tenantFromPath || (tenantFromQuery && tenantFromQuery !== 'infinite-smells' ? tenantFromQuery : null)

  const [activeTenant, setActiveTenant] = useState<string | null>(currentTenantSlug)
  const [branding, setBranding] = useState<TenantBranding | null>(null)

  useEffect(() => {
    if (currentTenantSlug) {
      setActiveTenant(currentTenantSlug)
      try {
        sessionStorage.setItem('infinite_active_store_slug', currentTenantSlug)
      } catch {}
    } else if (pathname === '/carrito' || pathname.startsWith('/producto')) {
      try {
        const saved = sessionStorage.getItem('infinite_active_store_slug')
        if (saved) setActiveTenant(saved)
      } catch {}
    } else {
      setActiveTenant(null)
    }
  }, [currentTenantSlug, pathname])

  // Cargar el branding (logo y nombre) específico del negocio activo (o matriz)
  useEffect(() => {
    let cancel = false
    ;(async () => {
      const res = await getTenantBrandingAction(activeTenant || undefined)
      if (!cancel && res.success && res.data) {
        setBranding(res.data)
      }
    })()
    return () => {
      cancel = true
    }
  }, [activeTenant])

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
          setDark((prev) => (prev !== next ? next : prev))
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

  const homeHref = activeTenant ? `/catalogo/${activeTenant}` : '/'
  const cartHref = activeTenant ? `/carrito?empresa=${activeTenant}` : '/carrito'

  // Para tiendas externas (demás negocios), solo debe mostrarse "Catálogo", sin "Inicio" ni "Contacto"
  const links = activeTenant
    ? [
        { href: `/catalogo/${activeTenant}`, label: 'Catálogo' },
      ]
    : [
        { href: '/', label: 'Inicio' },
        { href: '/catalogo', label: 'Catálogo' },
        { href: '/colaborador', label: 'Ser colaborador' },
        { href: '/#nosotros', label: 'Nosotros' },
        { href: '/#contacto', label: 'Contacto' },
      ]

  function submit(e: FormEvent) {
    e.preventDefault()
    const t = q.trim()
    const targetBase = activeTenant ? `/catalogo/${activeTenant}` : '/catalogo'
    router.push(t ? `${targetBase}?q=${encodeURIComponent(t)}` : targetBase)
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
          <Link href={homeHref} aria-label="Inicio" className="transition hover:opacity-80">
            {activeTenant ? (
              <div className="flex items-center gap-2.5">
                {branding?.logoUrl ? (
                  <img
                    src={branding.logoUrl}
                    alt={branding.name || activeTenant}
                    className="h-8 w-8 sm:h-9 sm:w-9 rounded-full object-cover border border-emerald-400/40 shadow-sm shrink-0"
                    onError={(e) => {
                      ;(e.target as HTMLElement).style.display = 'none'
                    }}
                  />
                ) : (
                  <span className="grid h-8 w-8 place-items-center rounded-xl bg-gradient-to-tr from-emerald-600 to-army-800 text-white font-extrabold text-xs shadow-sm ring-1 ring-emerald-400/40">
                    {activeTenant.slice(0, 2).toUpperCase()}
                  </span>
                )}
                <span className="font-display text-sm sm:text-base font-bold tracking-wider capitalize text-inherit truncate max-w-[160px] sm:max-w-xs">
                  {branding?.name || activeTenant.replace(/-/g, ' ')}
                </span>
              </div>
            ) : (
              <span className="relative inline-block">
                <Logo light={dark} logoUrl={branding?.logoUrl} name={branding?.name} />
                <SantaHat className="-left-1 -top-0.5 w-9 -rotate-12" />
              </span>
            )}
          </Link>

          <nav className="hidden items-center gap-1 md:flex" aria-label="Principal">
            {links.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className={`rounded-full px-4 py-2 text-sm transition ${
                  dark ? 'hover:bg-white/10' : 'hover:bg-white/50'
                } ${pathname === l.href ? (dark ? 'bg-white/10 font-medium' : 'bg-white/50 font-medium') : 'opacity-80'}`}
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
              className={`grid h-10 w-10 place-items-center rounded-full transition active:scale-95 ${
                dark ? 'hover:bg-white/10' : 'hover:bg-white/50'
              }`}
            >
              <Search size={19} />
            </button>
            <Link
              href="/carrito"
              aria-label={`Carrito, ${count} artículos`}
              className={`relative grid h-10 w-10 place-items-center rounded-full transition active:scale-95 cursor-pointer ${
                dark ? 'hover:bg-white/10' : 'hover:bg-white/50'
              }`}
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
              className={`grid h-10 w-10 place-items-center rounded-full transition active:scale-95 md:hidden ${
                dark ? 'hover:bg-white/10' : 'hover:bg-white/50'
              }`}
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
            <Link href={homeHref} onClick={() => setOpen(false)}>
              {activeTenant ? (
                <div className="flex items-center gap-3">
                  {branding?.logoUrl ? (
                    <img
                      src={branding.logoUrl}
                      alt={branding.name || activeTenant}
                      className="h-10 w-10 rounded-full object-cover border border-white/20 shadow-sm shrink-0"
                    />
                  ) : (
                    <span className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-tr from-emerald-600 to-army-800 text-white font-extrabold text-sm shadow-sm">
                      {activeTenant.slice(0, 2).toUpperCase()}
                    </span>
                  )}
                  <span className="font-display text-2xl font-bold text-sand-50 capitalize truncate max-w-[200px]">
                    {branding?.name || activeTenant.replace(/-/g, ' ')}
                  </span>
                </div>
              ) : (
                <span className="relative inline-block">
                  <Logo light logoUrl={branding?.logoUrl} name={branding?.name} />
                  <SantaHat className="-left-1 -top-0.5 w-9 -rotate-12" />
                </span>
              )}
            </Link>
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
              className="animate-fade-up py-5 font-display text-4xl font-medium text-sand-200 cursor-pointer"
            >
              Carrito{count > 0 ? ` (${count})` : ''}
            </Link>
          </nav>
        </div>
      )}
    </>
  )
}
