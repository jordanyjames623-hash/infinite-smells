'use client'

import { useMemo, useState } from 'react'
import { Search, X } from 'lucide-react'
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

  const list = useMemo(() => {
    const t = q.trim().toLowerCase()
    return products.filter((p) => {
      const isOfferCategory = cat.toLowerCase().includes('oferta')
      if (isOfferCategory) {
        const hasOffer =
          (p.discount_percent && Number(p.discount_percent) > 0) ||
          (p.original_price && Number(p.original_price) > Number(p.price))
        if (!hasOffer) return false
      } else if (cat && p.category_slug !== cat) {
        return false
      }

      if (onlyStock && !p.in_stock) return false
      if (!t) return true
      return [p.name, p.brand ?? '', p.description ?? '', p.sku].some((s) => s.toLowerCase().includes(t))
    })
  }, [products, q, cat, onlyStock])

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
        <button type="button" onClick={() => setCat('')} className={chip(cat === '')}>
          Todo
        </button>
        {categories.map((c) => (
          <button key={c.id} type="button" onClick={() => setCat(c.slug)} className={chip(cat === c.slug)}>
            {c.name}
          </button>
        ))}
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

      <p className="mb-5 mt-4 text-sm text-black/45">
        {list.length} {list.length === 1 ? 'producto' : 'productos'}
      </p>

      {list.length === 0 ? (
        <div className="glass-soft rounded-3xl px-6 py-16 text-center">
          <p className="font-display text-3xl text-army-900">No encontramos resultados</p>
          <p className="mt-2 text-sm text-black/50">Prueba con otra búsqueda o cambia de categoría.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 min-[520px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {list.map((p, i) => (
            <ProductCard key={p.id} p={p} index={i} />
          ))}
        </div>
      )}
    </div>
  )
}
