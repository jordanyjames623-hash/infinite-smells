'use client'

import { useEffect, useMemo, useState } from 'react'
import { Search, X, LayoutGrid, List, Rows3, KeyRound, Sparkles, Loader2, CheckCircle2, AlertCircle } from 'lucide-react'
import type { CatalogProduct, Category } from '@/lib/types'
import { ProductCard } from './ProductCard'
import { useCart } from './CartProvider'
import { verifyWholesaleCodeAction } from '@/actions/wholesale'

export function CatalogView({
  products,
  categories,
  initialQ,
  initialCat,
}: {
  products: CatalogProduct[]
  categories: Category[]
  initialQ: string
  initialCat: string
}) {
  const {
    isWholesale,
    wholesaleCustomer,
    wholesaleSettings,
    activateWholesale,
    deactivateWholesale,
  } = useCart()

  const [q, setQ] = useState(initialQ)
  const [cat, setCat] = useState(initialCat)
  const [sizeFilter, setSizeFilter] = useState<'all' | 'liquid' | 'superior' | 'inferior'>('all')
  const [onlyStock, setOnlyStock] = useState(false)
  const [showSales, setShowSales] = useState(false)
  const [viewMode, setViewMode] = useState<'grid2' | 'list' | 'single'>('grid2')

  // Modal para código de cliente mayorista
  const [showWholesaleModal, setShowWholesaleModal] = useState(false)
  const [wholesaleCodeInput, setWholesaleCodeInput] = useState('')
  const [verifying, setVerifying] = useState(false)
  const [wholesaleError, setWholesaleError] = useState('')
  const [wholesaleSuccess, setWholesaleSuccess] = useState('')

  // Detección automática en URL: ?mayorista=MAY-XXXX o ?codigo=MAY-XXXX
  useEffect(() => {
    if (typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    const codeFromUrl = params.get('mayorista') || params.get('codigo')
    if (!codeFromUrl) return
    if (!isWholesale) {
      verifyWholesaleCodeAction(codeFromUrl).then((res) => {
        if (res.success && res.customer) {
          activateWholesale(res.customer, res.settings)
        }
      }).catch(() => {})
    } else if (
      wholesaleCustomer?.code &&
      codeFromUrl.toUpperCase() === wholesaleCustomer.code.toUpperCase()
    ) {
      // La URL trae el mismo código de la sesión activa: re-validarlo.
      // Si el servidor lo rechaza de forma definitiva (revocado o vencido),
      // la sesión ya no es válida y se cierra. No se cierra por bloqueo de
      // rate limit ni por fallo de transporte.
      verifyWholesaleCodeAction(codeFromUrl).then((res) => {
        if (res.success === false && !('blocked' in res && res.blocked)) deactivateWholesale()
      }).catch(() => {})
    }
  }, [isWholesale, wholesaleCustomer?.code, activateWholesale, deactivateWholesale])

  // REGLA CRÍTICA SOLICITADA POR EL USUARIO:
  // "SI UN PRODUCTO NO TIENE PRECIO AL POR MAYOR NO SERA VISIBLE EN EL CATALOGO (EN MODO MAYORISTA)"
  // Y si es catálogo normal, se muestran los productos activos como siempre.
  const baseProducts = useMemo(() => {
    if (isWholesale) {
      return products.filter((p) => {
        const has1 = p.wholesale_price !== null && Number(p.wholesale_price) > 0
        const has2 = p.wholesale_price_2 !== null && Number(p.wholesale_price_2) > 0
        return has1 || has2
      })
    }
    return products
  }, [products, isWholesale])

  const list = useMemo(() => {
    const term = q.trim().toLowerCase()
    const filtered = baseProducts.filter((p) => {
      // 1. Filtro de Ofertas
      if (showSales && !(Number(p.discount_percent) > 0)) {
        return false
      }
      // 2. Filtro de Categoría
      if (cat) {
        if (cat === 'decants' || cat === 'decant') {
          if (!p.has_decants && p.category_slug !== 'decants' && p.category_slug !== 'decant') {
            return false
          }
        } else if (p.category_slug !== cat) {
          return false
        }
      }
      // 3. Filtro Solo Disponibles
      if (onlyStock) {
        const isAvailable = p.in_stock || (p.has_decants && (p.remaining_ml ?? 0) >= 5)
        if (!isAvailable) return false
      }
      // 3b. Filtro por tipo de size
      if (sizeFilter !== 'all') {
        if (p.size_type !== sizeFilter) return false
      }
      // 4. Filtro por buscador
      if (!term) return true
      const name = (p.name || '').toLowerCase()
      const brand = (p.brand || '').toLowerCase()
      const desc = (p.description || '').toLowerCase()
      const sku = (p.sku || '').toLowerCase()
      return name.includes(term) || brand.includes(term) || desc.includes(term) || sku.includes(term)
    })
    // Disponibles arriba y agotados abajo, sin tocar el orden relativo dentro de cada grupo.
    // Misma definición de "disponible" que el filtro "Solo disponibles" de arriba:
    // frasco con stock o decants con al menos 5 ml restantes.
    const isAvailable = (p: CatalogProduct) =>
      p.in_stock || (p.has_decants && (p.remaining_ml ?? 0) >= 5)
    return [...filtered.filter(isAvailable), ...filtered.filter((p) => !isAvailable(p))]
  }, [baseProducts, q, cat, onlyStock, showSales, sizeFilter])

  const regularCategories = useMemo(() => {
    const seen = new Set<string>()
    const activeSlugsWithProducts = new Set(
      baseProducts.map((p) => (p.category_slug || '').toLowerCase()).filter(Boolean)
    )
    return (categories || []).filter((c) => {
      const slug = (c.slug || '').toLowerCase()
      const name = (c.name || '').toLowerCase()
      if (slug.includes('decant') || name.includes('decant')) return false
      if (
        slug.includes('oferta') ||
        name.includes('oferta') ||
        slug.includes('promocion') ||
        name.includes('promocion') ||
        slug.includes('sale')
      ) {
        return false
      }
      // Ocultar en la tienda categorías vacías (0 productos activos)
      if (baseProducts.length > 0 && !activeSlugsWithProducts.has(slug)) return false
      if (seen.has(slug) || seen.has(name)) return false
      seen.add(slug)
      seen.add(name)
      return true
    })
  }, [categories, baseProducts])

  async function handleVerifyCode(e: React.FormEvent) {
    e.preventDefault()
    const clean = wholesaleCodeInput.trim().toUpperCase()
    if (!clean) {
      setWholesaleError('Por favor ingresa tu código de mayorista')
      return
    }
    setVerifying(true)
    setWholesaleError('')
    setWholesaleSuccess('')

    try {
      const res = await verifyWholesaleCodeAction(clean)
      if (!res.success || !res.customer) {
        setWholesaleError(res.error || 'Código incorrecto o no autorizado')
      } else {
        activateWholesale(res.customer, res.settings)
        setWholesaleSuccess(`¡Bienvenido ${res.customer.name}! Precios mayoristas desbloqueados.`)
        setTimeout(() => {
          setShowWholesaleModal(false)
          setWholesaleCodeInput('')
          setWholesaleSuccess('')
        }, 1200)
      }
    } catch {
      setWholesaleError('Error de conexión al verificar el código')
    } finally {
      setVerifying(false)
    }
  }

  const chip = (active: boolean) =>
    `whitespace-nowrap rounded-full px-5 py-2.5 text-sm transition active:scale-95 ${
      active ? 'bg-army-800 text-sand-50 shadow-md' : 'glass-soft text-army-900 hover:bg-white'
    }`

  return (
    <div>
      {/* BANNER SUPERIOR CUANDO EL MODO MAYORISTA ESTÁ ACTIVO */}
      {isWholesale && wholesaleCustomer && (
        <div className="wholesale-banner-card mb-6 rounded-3xl border border-purple-300 p-4 sm:p-5 shadow-sm animate-fade-in text-purple-950">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-3.5">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-purple-700 text-white font-bold text-lg shadow-sm border border-purple-800">
                👑
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="font-display text-base sm:text-lg font-extrabold text-purple-950 tracking-wide">
                    Modo Mayorista Activo
                  </h2>
                  <span className="rounded-full bg-purple-700 text-white border border-purple-800 px-3 py-0.5 text-xs font-mono font-extrabold shadow-sm">
                    {wholesaleCustomer.code}
                  </span>
                  <span className="rounded-full bg-purple-100 text-purple-900 border border-purple-300 px-2.5 py-0.5 text-[11px] font-extrabold shadow-xs">
                    {wholesaleCustomer.tier === 2 ? 'Nivel 2: Mayorista' : 'Nivel 1: Al Mayor'}
                  </span>
                  {wholesaleCustomer.expiresAt && (
                    <span className="rounded-full bg-amber-100 text-amber-900 border border-amber-300 px-2.5 py-0.5 text-[11px] font-extrabold shadow-xs">
                      Válido hasta {new Date(wholesaleCustomer.expiresAt).toLocaleDateString('es-DO', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </span>
                  )}
                </div>
                <p className="text-xs text-purple-950 mt-1 font-medium">
                  Precios al por mayor para:{' '}
                  <strong className="text-purple-950 font-bold">{wholesaleCustomer.name}</strong>
                  {' · '}
                  Mínimo de compra:{' '}
                  <strong className="text-purple-950 font-bold">
                    {wholesaleSettings?.minUnits || 3} unidades surtidas
                  </strong>
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={deactivateWholesale}
              className="self-end sm:self-auto rounded-full border border-purple-300 bg-white hover:bg-purple-100 text-purple-950 px-4 py-1.5 text-xs font-bold transition shadow-sm cursor-pointer active:scale-95"
            >
              Salir del Modo Mayorista ✕
            </button>
          </div>
        </div>
      )}

      {/* BARRA DE BÚSQUEDA */}
      <div className="glass-soft flex items-center gap-3 rounded-full py-1.5 pl-5 pr-2">
        <Search size={18} className="text-army-700" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar por nombre, marca o descripción…"
          className="min-w-0 flex-1 bg-transparent py-2.5 text-sm outline-none placeholder:text-black/35"
        />
        {q && (
          <button
            type="button"
            onClick={() => setQ('')}
            aria-label="Limpiar búsqueda"
            className="grid h-9 w-9 place-items-center rounded-full transition hover:bg-black/5"
          >
            <X size={16} />
          </button>
        )}
      </div>

      {/* PÍLDORAS DE CATEGORÍAS Y ACCESO MAYORISTA */}
      <div className="-mx-6 mt-5 flex items-center gap-2 overflow-x-auto px-6 pb-2 sm:mx-0 sm:px-0">
        <button
          type="button"
          onClick={() => {
            setCat('')
            setShowSales(false)
          }}
          className={chip(cat === '' && !showSales)}
        >
          Todo
        </button>

        {regularCategories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setShowSales(false)
                setCat(c.slug)
              }}
              className={chip(cat === c.slug && !showSales)}
            >
              {c.name}
            </button>
          ))}

        {/* BOTÓN ESPECIAL DECANTS */}
        <button
          type="button"
          onClick={() => {
            setShowSales(false)
            setCat(cat === 'decants' || cat === 'decant' ? '' : 'decants')
          }}
          className={`whitespace-nowrap rounded-full px-5 py-2.5 text-sm font-bold transition active:scale-95 border inline-flex items-center gap-1.5 shadow-sm ${
            cat === 'decants' || cat === 'decant'
              ? 'bg-emerald-700 text-white border-emerald-700 shadow-md'
              : 'border-emerald-300 bg-emerald-50 text-emerald-950 hover:bg-emerald-100 hover:border-emerald-400'
          }`}
        >
          <span>🧪</span> <span>Decants</span>
        </button>

        {/* OFERTAS */}
        <button
          type="button"
          onClick={() => {
            setShowSales(!showSales)
            if (!showSales) setCat('')
          }}
          className={`${chip(showSales)} inline-flex items-center gap-1.5 ${
            showSales
              ? '!bg-amber-500 !text-white !border-amber-600 shadow-sm'
              : '!border-amber-300 !bg-amber-50/80 !text-amber-900 hover:!bg-amber-100'
          }`}
        >
          <span>🔥</span> Ofertas
        </button>

        {/* BOTÓN / APARTADO ACCESO MAYORISTA */}
        <button
          type="button"
          onClick={() => setShowWholesaleModal(true)}
          className={`whitespace-nowrap rounded-full px-5 py-2.5 text-sm font-bold transition active:scale-95 border inline-flex items-center gap-1.5 cursor-pointer shadow-sm ${
            isWholesale
              ? 'bg-purple-700 text-white border-purple-800 shadow-md hover:bg-purple-800 ring-2 ring-purple-400/40'
              : 'border-purple-300 bg-purple-50 text-purple-950 hover:bg-purple-100 hover:border-purple-400'
          }`}
        >
          {isWholesale ? (
            <>
              <span className="text-base">👑</span>
              <span className="font-extrabold">Mayorista Activo</span>
            </>
          ) : (
            <>
              <KeyRound size={15} className="text-purple-700" />
              <span>¿Eres mayorista?</span>
            </>
          )}
        </button>

        <label className="ml-auto flex shrink-0 cursor-pointer items-center gap-2 pl-4 text-sm text-black/60">
          <input
            type="checkbox"
            checked={onlyStock}
            onChange={(e) => setOnlyStock(e.target.checked)}
            className="h-4 w-4 accent-army-700"
          />
          Solo disponibles
        </label>
      </div>

      <div className="mb-5 mt-4 flex items-center justify-between gap-3 border-b border-black/5 pb-3">
        <p className="text-sm text-black/50 font-medium">
          {list.length} {list.length === 1 ? 'producto' : 'productos'}
          {isWholesale && <span className="ml-2 font-bold text-purple-800">· Precios al por mayor</span>}
        </p>

        {/* Selector de vistas */}
        <div className="flex items-center gap-1 rounded-xl bg-black/5 p-1 border border-black/5">
          <button
            type="button"
            title="Cuadros (2 por fila)"
            onClick={() => setViewMode('grid2')}
            className={`flex items-center justify-center p-1.5 rounded-lg transition-all ${
              viewMode === 'grid2'
                ? 'bg-white text-army-950 shadow-sm'
                : 'text-black/40 hover:text-black/70'
            }`}
          >
            <LayoutGrid size={17} />
          </button>
          <button
            type="button"
            title="En fila (Lista)"
            onClick={() => setViewMode('list')}
            className={`flex items-center justify-center p-1.5 rounded-lg transition-all ${
              viewMode === 'list'
                ? 'bg-white text-army-950 shadow-sm'
                : 'text-black/40 hover:text-black/70'
            }`}
          >
            <List size={17} />
          </button>
          <button
            type="button"
            title="En columna (1 por fila)"
            onClick={() => setViewMode('single')}
            className={`flex items-center justify-center p-1.5 rounded-lg transition-all ${
              viewMode === 'single'
                ? 'bg-white text-army-950 shadow-sm'
                : 'text-black/40 hover:text-black/70'
            }`}
          >
            <Rows3 size={17} />
          </button>
        </div>
      </div>

      {list.length === 0 ? (
        <div className="glass-soft rounded-3xl px-6 py-16 text-center">
          <p className="font-display text-3xl text-army-900">
            {isWholesale ? 'No hay productos mayoristas disponibles con este filtro' : 'No encontramos resultados'}
          </p>
          <p className="mt-2 text-sm text-black/50">
            {isWholesale
              ? 'Prueba con otra búsqueda o cambia de categoría.'
              : 'Prueba con otra búsqueda o cambia de categoría.'}
          </p>
        </div>
      ) : (
        <div
          className={
            viewMode === 'grid2'
              ? 'grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 lg:grid-cols-4'
              : viewMode === 'single'
              ? 'grid grid-cols-1 gap-5 max-w-md mx-auto'
              : 'flex flex-col gap-3 sm:gap-4'
          }
        >
          {list.map((p, i) => (
            <ProductCard key={p.id} p={p} index={i} viewMode={viewMode} />
          ))}
        </div>
      )}

      {/* MODAL PARA INGRESAR CÓDIGO DE CLIENTE MAYORISTA */}
      {showWholesaleModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md animate-fade-in"
          onMouseDown={(e) => e.target === e.currentTarget && setShowWholesaleModal(false)}
        >
          <div className="w-full max-w-md overflow-hidden rounded-3xl border border-white/15 bg-army-950/95 text-sand-50 p-6 sm:p-7 shadow-lift animate-sheet-in">
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <div className="flex items-center gap-2.5">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-purple-600 text-white font-bold text-sm">
                  👑
                </span>
                <div>
                  <h3 className="font-display text-lg font-bold text-sand-50">Acceso a Precios Mayoristas</h3>
                  <p className="text-[11px] text-sand-200/60">Portal B2B & Distribuidores</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowWholesaleModal(false)}
                className="grid h-8 w-8 place-items-center rounded-full text-sand-200/60 hover:bg-white/10 hover:text-white transition"
              >
                <X size={17} />
              </button>
            </div>

            <form onSubmit={handleVerifyCode} className="mt-5 space-y-4">
              <p className="text-xs text-sand-200/70 leading-relaxed">
                Ingresa tu código único de cliente mayorista asignado por <strong>Infinite Smells</strong> para desbloquear los precios de venta al por mayor.
              </p>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-sand-200/80 mb-1.5">
                  Código de Cliente Mayorista
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={wholesaleCodeInput}
                    onChange={(e) => {
                      setWholesaleCodeInput(e.target.value.toUpperCase())
                      setWholesaleError('')
                    }}
                    placeholder="Ej. MAY-8492"
                    className="w-full rounded-2xl border border-white/15 bg-white/5 px-4 py-3 font-mono font-bold text-sm text-sand-50 placeholder:text-sand-200/30 uppercase tracking-widest outline-none focus:border-purple-400 focus:ring-1 focus:ring-purple-400"
                    autoFocus
                  />
                </div>
              </div>

              {wholesaleError && (
                <div className="flex items-center gap-2 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
                  <AlertCircle size={15} className="shrink-0" />
                  <span>{wholesaleError}</span>
                </div>
              )}

              {wholesaleSuccess && (
                <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300 font-medium">
                  <CheckCircle2 size={15} className="shrink-0" />
                  <span>{wholesaleSuccess}</span>
                </div>
              )}

              <div className="pt-2 flex flex-col gap-2.5">
                <button
                  type="submit"
                  disabled={verifying}
                  className="w-full rounded-full bg-purple-600 hover:bg-purple-500 py-3 text-xs font-bold text-white shadow-lift transition flex items-center justify-center gap-2 active:scale-95 disabled:opacity-50 cursor-pointer"
                >
                  {verifying ? (
                    <>
                      <Loader2 size={15} className="animate-spin" />
                      <span>Verificando código…</span>
                    </>
                  ) : (
                    <>
                      <KeyRound size={15} />
                      <span>Desbloquear Precios Mayoristas</span>
                    </>
                  )}
                </button>

                <p className="text-[11px] text-center text-sand-200/40 pt-1">
                  ¿Aún no tienes código mayorista? Contáctanos para solicitar tu alta como distribuidor.
                </p>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
