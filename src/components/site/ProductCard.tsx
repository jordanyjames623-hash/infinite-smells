'use client'

import { useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { ImageOff, Sparkles, X, Flame } from 'lucide-react'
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

export function ProductCard({ p, index = 0, viewMode = 'grid2' }: { p: CatalogProduct; index?: number; viewMode?: 'grid2' | 'list' | 'single' }) {
  const [showNotes, setShowNotes] = useState(false)
  const isList = viewMode === 'list'

  return (
    <article
      className={`group relative overflow-hidden rounded-2xl border border-black/5 bg-white/80 shadow-sm transition duration-300 hover:-translate-y-0.5 hover:shadow-md ${isList ? 'flex flex-row items-center p-2.5 sm:p-3 gap-3 sm:gap-4' : 'flex flex-col'}`}
    >
      <div className="relative">
        <Link href={`/producto/${p.slug}`} className="block p-1.5 sm:p-2.5">
          <div className={`relative overflow-hidden rounded-xl bg-sand-100 shrink-0 ${isList ? 'w-24 h-28 sm:w-32 sm:h-36 aspect-square' : 'aspect-[4/5] w-full'}`}>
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

        {/* Modal / Popover sobre la imagen para ver las notas olfativas */}
        {showNotes && p.notes && (
          <div className="absolute inset-1.5 sm:inset-2.5 z-20 flex flex-col justify-between rounded-xl sm:rounded-[18px] bg-army-950/95 p-3 sm:p-4 text-sand-50 backdrop-blur-md animate-fade-up">
            <div>
              <div className="flex items-center justify-between border-b border-white/10 pb-2">
                <div className="flex items-center gap-1.5 text-army-300 text-xs font-semibold uppercase tracking-wider">
                  <Sparkles size={14} />
                  <span>Notas Olfativas</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowNotes(false)}
                  className="rounded-full p-1 text-sand-300 hover:bg-white/10"
                  aria-label="Cerrar notas"
                >
                  <X size={15} />
                </button>
              </div>
              <p className="mt-3 text-xs sm:text-sm leading-relaxed text-sand-100 whitespace-pre-line">
                {p.notes}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowNotes(false)}
              className="mt-2 w-full rounded-lg bg-white/10 py-1.5 text-center text-xs font-medium text-sand-100 hover:bg-white/20"
            >
              Cerrar
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col p-3 sm:px-4 sm:pb-4 sm:pt-1">
        <div className="flex items-center justify-between gap-1">
          {p.brand ? (
            <p className="text-[10px] sm:text-xs uppercase tracking-wider text-army-600 font-medium truncate">
              {p.brand}
            </p>
          ) : <span />}

          {/* Botón interactivo para ver notas si están disponibles */}
          {p.notes && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault()
                setShowNotes(!showNotes)
              }}
              className="inline-flex items-center gap-1 rounded-full border border-army-600/30 bg-army-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-army-800 transition hover:bg-army-100"
            >
              <Sparkles size={11} className="text-army-600" />
              <span>Notas</span>
            </button>
          )}
        </div>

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
