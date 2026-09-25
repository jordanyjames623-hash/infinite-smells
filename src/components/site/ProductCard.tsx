import Link from 'next/link'
import { ImageOff } from 'lucide-react'
import { money } from '@/lib/format'
import type { CatalogProduct } from '@/lib/types'
import { AddToCartButton } from './AddToCart'

export function AvailabilityBadge({ a }: { a: CatalogProduct['availability'] }) {
  const map = {
    in: { t: 'Disponible', c: 'bg-army-100 text-army-800' },
    low: { t: 'Últimas unidades', c: 'bg-amber-100 text-amber-900' },
    out: { t: 'Agotado', c: 'bg-black/10 text-black/60' },
  } as const
  return <span className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${map[a].c}`}>{map[a].t}</span>
}

export function ProductCard({ p, index = 0 }: { p: CatalogProduct; index?: number }) {
  const hasOffer =
    (p.discount_percent && Number(p.discount_percent) > 0) ||
    (p.original_price && Number(p.original_price) > Number(p.price))
  const discount = p.discount_percent
    ? Number(p.discount_percent)
    : p.original_price
      ? Math.round(((Number(p.original_price) - Number(p.price)) / Number(p.original_price)) * 100)
      : 0

  return (
    <article
      style={{ animationDelay: `${Math.min(index, 8) * 60}ms` }}
      className="group flex animate-fade-up flex-col overflow-hidden rounded-[28px] border border-black/5 bg-white/70 shadow-sm backdrop-blur transition duration-500 hover:-translate-y-1.5 hover:shadow-lift"
    >
      <Link href={`/producto/${p.slug}`} className="block p-2.5">
        <div className="relative aspect-[4/5] overflow-hidden rounded-[22px] bg-sand-100">
          {p.image_url ? (
            <img
              src={p.image_url}
              alt={p.name}
              loading="lazy"
              className="h-full w-full object-cover transition duration-700 group-hover:scale-105"
            />
          ) : (
            <div className="grid h-full w-full place-items-center text-army-700/40">
              <ImageOff size={34} />
            </div>
          )}
          <div className="absolute left-3 top-3">
            <AvailabilityBadge a={p.availability} />
          </div>
          {hasOffer && discount > 0 && (
            <div className="absolute right-3 top-3">
              <span className="rounded-full bg-gradient-to-r from-amber-600 to-red-600 px-2.5 py-1 text-[11px] font-bold text-white shadow-md">
                -{discount}%
              </span>
            </div>
          )}
        </div>
      </Link>
      <div className="flex flex-1 flex-col px-5 pb-5 pt-2">
        {p.brand && <p className="eyebrow !tracking-[0.22em]">{p.brand}</p>}
        <Link href={`/producto/${p.slug}`}>
          <h3 className="mt-1 font-display text-2xl font-semibold leading-tight text-army-950">{p.name}</h3>
        </Link>
        {p.description && <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-black/55">{p.description}</p>}
        <div className="mt-auto pt-4">
          {hasOffer && p.original_price && Number(p.original_price) > Number(p.price) ? (
            <div className="mb-3">
              <div className="flex items-baseline gap-2">
                <span className="font-display text-2xl font-semibold text-emerald-800">{money(p.price)}</span>
                <span className="text-xs text-black/40 line-through tabular-nums">{money(p.original_price)}</span>
              </div>
            </div>
          ) : (
            <p className="mb-3 font-display text-2xl font-semibold text-army-800">{money(p.price)}</p>
          )}
          <AddToCartButton id={p.id} disabled={!p.in_stock} compact />
        </div>
      </div>
    </article>
  )
}
