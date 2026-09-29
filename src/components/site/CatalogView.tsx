import { CatalogSettingsModal } from './CatalogSettingsModal'
'use client'

import { useMemo, useState } from 'react'
import { Search, X, LayoutGrid, List, Rows3 } from 'lucide-react'
import type { CatalogProduct, Category } from '@/lib/types'
import { ProductCard } from './ProductCard'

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
  const [q, setQ] = useState(initialQ)
  const [cat, setCat] = useState(initialCat)
  const [onlyStock, setOnlyStock] = useState(false)
  const [showSales, setShowSales] = useState(false)
  const [showOnlySales, setShowOnlySales] = useState(false)
  const [viewMode, setViewMode] = useState<'grid2' | 'list' | 'single'>('grid2')

  const list = useMemo(() => {
    const term = q.trim().toLowerCase()
    return products.filter((p) => {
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
      // 4. Filtro por buscador
      if (!term) return true
      const name = (p.name || '').toLowerCase()
      const brand = (p.brand || '').toLowerCase()
      const desc = (p.description || '').toLowerCase()
      const sku = (p.sku || '').toLowerCase()
      return name.includes(term) || brand.includes(term) || desc.includes(term) || sku.includes(term)
    })
  }, [products, q, cat, onlyStock, showSales])

  const chip = (active: boolean) =>
    `whitespace-nowrap rounded-full px-5 py-2.5 text-sm transition active:scale-95 ${
      active ? 'bg-army-800 text-sand-50 shadow-md' : 'glass-soft text-army-900 hover:bg-white'
    }`

  return (
    <div>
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

      <div className="-mx-6 mt-5 flex items-center gap-2 overflow-x-auto px-6 pb-2 sm:mx-0 sm:px-0">
        <button type="button" onClick={() => { setCat(''); setShowSales(false); }} className={chip(cat === '' && !showSales)}>
          Todo
        </button>

        {categories
          .filter((c) => c.slug !== 'decants' && c.slug !== 'decant')
          .map((c) => (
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

        {/* BOTÓN ESPECIAL DECANTS (Ubicado en el medio de Mujer y Ofertas) */}
        <button
          type="button"
          onClick={() => {
            setShowSales(false)
            setCat(cat === 'decants' || cat === 'decant' ? '' : 'decants')
          }}
          className={`${chip((cat === 'decants' || cat === 'decant') && !showSales)} inline-flex items-center gap-1.5 ${
            cat === 'decants' || cat === 'decant'
              ? '!bg-emerald-600 !text-white !border-emerald-500 shadow-sm'
              : '!border-emerald-500/30 !bg-emerald-500/10 !text-emerald-800 dark:!text-emerald-300 hover:!bg-emerald-500/20'
          }`}
        >
          <span>🧪</span> Decants
        </button>
          <button
            type="button"
            onClick={() => {
              setShowSales(!showSales)
              if (!showSales) setCat("")
            }}
            className={`${chip(showSales)} inline-flex items-center gap-1.5 ${
              showSales
                ? "!bg-amber-500 !text-white !border-amber-600 shadow-sm"
                : "!border-amber-300 !bg-amber-50/80 !text-amber-900 hover:!bg-amber-100"
            }`}
          >
            <span>🔥</span> Ofertas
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
          {list.length} {list.length === 1 ? "producto" : "productos"}
        </p>

        {/* Selector de vistas en la esquina */}
        <div className="flex items-center gap-1 rounded-xl bg-black/5 p-1 border border-black/5">
          <button
            type="button"
            title="Cuadros (2 por fila)"
            onClick={() => setViewMode("grid2")}
            className={`flex items-center justify-center p-1.5 rounded-lg transition-all ${
              viewMode === "grid2"
                ? "bg-white text-army-950 shadow-sm"
                : "text-black/40 hover:text-black/70"
            }`}
          >
            <LayoutGrid size={17} />
          </button>
          <button
            type="button"
            title="En fila (Lista)"
            onClick={() => setViewMode("list")}
            className={`flex items-center justify-center p-1.5 rounded-lg transition-all ${
              viewMode === "list"
                ? "bg-white text-army-950 shadow-sm"
                : "text-black/40 hover:text-black/70"
            }`}
          >
            <List size={17} />
          </button>
          <button
            type="button"
            title="En columna (1 por fila)"
            onClick={() => setViewMode("single")}
            className={`flex items-center justify-center p-1.5 rounded-lg transition-all ${
              viewMode === "single"
                ? "bg-white text-army-950 shadow-sm"
                : "text-black/40 hover:text-black/70"
            }`}
          >
            <Rows3 size={17} />
          </button>
        </div>
      </div>

      {list.length === 0 ? (
        <div className="glass-soft rounded-3xl px-6 py-16 text-center">
          <p className="font-display text-3xl text-army-900">No encontramos resultados</p>
          <p className="mt-2 text-sm text-black/50">Prueba con otra búsqueda o cambia de categoría.</p>
        </div>
      ) : (
        <div
        className={
          viewMode === "grid2"
            ? "grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 lg:grid-cols-4"
            : viewMode === "single"
            ? "grid grid-cols-1 gap-5 max-w-md mx-auto"
            : "flex flex-col gap-3 sm:gap-4"
        }
      >
          {list.map((p, i) => (
            <ProductCard key={p.id} p={p} index={i} viewMode={viewMode} />
          ))}
        </div>
      )}
    </div>
  )
}
