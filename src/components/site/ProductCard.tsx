'use client'

import { useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { ImageOff, Sparkles, X, Flame } from 'lucide-react'
import { money } from '@/lib/format'
import type { CatalogProduct } from '@/lib/types'
import { AddToCartButton } from './AddToCart'
import { optimizeImage } from '@/lib/image'

export function AvailabilityBadge({ a }: { a: 'in' | 'low' | 'out' }) {
  if (a === 'out') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-red-500/15 border border-red-500/30 px-2.5 py-0.5 text-[11px] font-bold text-red-600 dark:text-red-400">
        ● Agotado
      </span>
    )
  }
  if (a === 'low') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 text-[11px] font-bold text-amber-700 dark:text-amber-400">
        Últimas unidades
      </span>
    )
  }
  return null
}

export function ProductCard({
  p,
  index = 0,
  viewMode = 'grid',
}: {
  p: CatalogProduct
  index?: number
  viewMode?: 'grid' | 'grid2' | 'list' | 'single' | string
}) {
  const [showNotes, setShowNotes] = useState(false)
  const isList = viewMode === 'list'

  return (
    <article
      className={`group relative overflow-hidden rounded-3xl transition-all duration-300 hover:-translate-y-1.5 ${
        isList
          ? 'flex flex-row items-center p-3 sm:p-4 gap-4'
          : 'flex flex-col p-3 sm:p-3.5'
      } bg-white/70 backdrop-blur-md border border-army-950/10 shadow-[0_8px_30px_rgb(0,0,0,0.06)] hover:shadow-[0_20px_40px_rgba(20,35,25,0.14)] dark:bg-[#121915]/80 dark:border-emerald-500/20 dark:shadow-[0_10px_35px_rgba(0,0,0,0.6)] dark:hover:border-emerald-400/40`}
    >
      {/* Insignia superior izquierda */}
      <div className="absolute left-4 top-4 z-10">
        <AvailabilityBadge a={p.availability} />
      </div>

      {/* Contenedor de la Imagen con relieve 3D */}
      <div
        className={`relative overflow-hidden rounded-2xl bg-white shadow-inner shrink-0 ${
          isList ? 'w-28 h-28 sm:w-36 sm:h-36' : 'aspect-[4/5] w-full'
        }`}
      >
        <Link href={`/producto/${p.slug}`} className="block h-full w-full">
          {p.image_url ? (
            <Image
              src={optimizeImage(p.image_url)}
              alt={p.name}
              fill
              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
              priority={index < 4}
              className="object-contain p-2.5 transition-transform duration-500 group-hover:scale-105"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-sand-100 text-black/30 dark:bg-zinc-800 dark:text-white/20">
              <ImageOff size={28} />
            </div>
          )}
        </Link>
      </div>

      {/* Información del producto */}
      <div className="flex flex-1 flex-col justify-between pt-3 px-1">
        <div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-black/45 dark:text-emerald-400/80">
              {p.brand || 'Infinite Smells'}
            </span>
            {p.notes && (
              <button
                type="button"
                onClick={() => setShowNotes(!showNotes)}
                className="inline-flex items-center gap-1 rounded-full bg-army-950/5 px-2 py-0.5 text-[10px] font-medium text-army-950/70 hover:bg-army-950/10 dark:bg-white/10 dark:text-sand-200"
              >
                <Sparkles size={11} /> Notas
              </button>
            )}
          </div>

          <h3 className="mt-1 font-display text-base font-bold text-army-950 dark:text-sand-50 line-clamp-1">
            <Link href={`/producto/${p.slug}`} className="hover:underline">
              {p.name}
            </Link>
          </h3>

          {/* Precio y Rebajas */}
          <div className="mt-2 flex items-baseline gap-2">
            {p.discount_percent && p.discount_percent > 0 && p.original_price && p.original_price > p.price ? (
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-black/40 line-through dark:text-white/40 tabular-nums">
                  {money(p.original_price)}
                </span>
                <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-black bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                  <Flame size={10} className="mr-0.5 inline" /> -{p.discount_percent}%
                </span>
              </div>
            ) : null}
            <span className="font-display text-lg font-bold text-army-950 dark:text-emerald-400 tabular-nums">
              {money(p.price)}
            </span>
          </div>
        </div>

        {/* Botón de Acción / Agotado en Rojo */}
        <div className="mt-3.5">
          {p.availability === 'out' ? (
            <div className="flex w-full items-center justify-center rounded-xl bg-red-500/10 border border-red-500/20 py-2.5 text-xs font-bold text-red-600 dark:text-red-400 shadow-xs cursor-not-allowed">
              Agotado
            </div>
          ) : (
            <AddToCartButton id={p.id} />
          )}
        </div>
      </div>

      {/* Modal de Notas Olfativas */}
      {showNotes && p.notes && (
        <div className="absolute inset-0 z-20 flex flex-col justify-between rounded-3xl bg-army-950/95 p-4 text-sand-50 backdrop-blur-md animate-in fade-in duration-200">
          <div>
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-amber-400">
                Notas Olfativas
              </span>
              <button
                type="button"
                onClick={() => setShowNotes(false)}
                className="rounded-full p-1 text-white/60 hover:bg-white/10 hover:text-white"
              >
                <X size={15} />
              </button>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-sand-100/90 whitespace-pre-line">
              {p.notes}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowNotes(false)}
            className="w-full rounded-xl bg-white/10 py-1.5 text-center text-xs font-semibold hover:bg-white/20"
          >
            Cerrar
          </button>
        </div>
      )}
    </article>
  )
}
