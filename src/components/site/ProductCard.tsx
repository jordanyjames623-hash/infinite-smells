import Link from 'next/link'
import Image from 'next/image'
import { ImageOff } from 'lucide-react'
import { money } from '@/lib/format'
import type { CatalogProduct } from '@/lib/types'
import { AddToCartButton } from './AddToCart'
import { optimizeImage } from '@/lib/image'

export function AvailabilityBadge({ a }: { a: CatalogProduct['availability'] }) {
  const map = {
    in: { t: 'Disponible', c: 'bg-army-100 text-army-800' },
    low: { t: 'Últimas unidades', c: 'bg-amber-100 text-amber-900' },
    out: { t: 'Agotado', c: 'bg-black/10 text-black/60' },
  } as const
  return <span className={`rounded-full px-2 py-0.5 text-[10px] sm:text-[11px] font-medium ${map[a].c}`}>{map[a].t}</span>
}

export function ProductCard({ p, index = 0 }: { p: CatalogProduct; index?: number }) {
  return (
    <article
      className="group flex flex-col overflow-hidden rounded-2xl sm:rounded-[24px] border border-black/5 bg-white/80 shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-md"
    >
      <Link href={`/producto/${p.slug}`} className="block p-1.5 sm:p-2.5">
        <div className="relative aspect-[4/5] overflow-hidden rounded-xl sm:rounded-[18px] bg-sand-100">
          {p.image_url ? (
            <Image
              src={optimizeImage(p.image_url)}
              alt={p.name || 'Perfume'}
              fill
              sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
              className="object-cover transition duration-500 group-hover:scale-105"
            />
          ) : (
            <div className="grid h-full w-full place-items-center text-army-700/40">
              <ImageOff size={28} />
            </div>
          )}
          <div className="absolute left-2 top-2 sm:left-3 sm:top-3">
            <AvailabilityBadge a={p.availability} />
          </div>
        </div>
      </Link>

      <div className="flex flex-1 flex-col p-3 sm:px-4 sm:pb-4 sm:pt-1">
        {p.brand && (
          <p className="text-[10px] sm:text-xs uppercase tracking-wider text-army-600 font-medium truncate">
            {p.brand}
          </p>
        )}
        <Link href={`/producto/${p.slug}`}>
          <h3 className="mt-0.5 font-display text-sm sm:text-lg font-semibold leading-tight text-army-950 line-clamp-2">
            {p.name}
          </h3>
        </Link>
        <div className="mt-auto pt-2.5 sm:pt-3">
          <div className="flex items-center justify-between gap-1">
            <span className="font-semibold text-xs sm:text-base text-army-900">
              {money(p.price)}
            </span>
          </div>
          <div className="mt-2">
            <AddToCartButton id={p.id} disabled={p.availability === 'out'} compact />
          </div>
        </div>
      </div>
    </article>
  )
}
