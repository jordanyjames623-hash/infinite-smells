'use client'

import { useState, useMemo } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { usePathname, useSearchParams } from 'next/navigation'
import { ImageOff, Sparkles, X, Flame, Pipette, Layers } from 'lucide-react'
import { money } from '@/lib/format'
import type { CatalogProduct } from '@/lib/types'
import { formatProductSize } from '@/lib/types'
import { AddToCartButton } from './AddToCart'
import { optimizeImage } from '@/lib/image'
import { useCart } from './CartProvider'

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
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const tenantMatch = pathname.match(/^\/(?:catalogo|tienda)\/([^/?#]+)/)
  const tenantFromPath = tenantMatch && tenantMatch[1] !== 'infinite-smells' ? tenantMatch[1] : null
  const tenantFromQuery = searchParams ? searchParams.get('empresa') || searchParams.get('c') : null
  const activeTenant = tenantFromPath || (tenantFromQuery && tenantFromQuery !== 'infinite-smells' ? tenantFromQuery : null)

  const productHref = activeTenant ? `/producto/${p.slug}?empresa=${activeTenant}` : `/producto/${p.slug}`

  const sizeLabel = formatProductSize(p.size_type, p.size_value)
  const { isWholesale, wholesaleCustomer } = useCart()
  const [showNotes, setShowNotes] = useState(false)
  const isList = viewMode === 'list'

  // Precio mayorista efectivo según el nivel (tier) del cliente activo
  const effectiveWholesalePrice = useMemo(() => {
    if (!isWholesale) return null
    if (wholesaleCustomer?.tier === 2) {
      if (p.wholesale_price_2 && Number(p.wholesale_price_2) > 0) {
        return Number(p.wholesale_price_2)
      }
    }
    if (p.wholesale_price && Number(p.wholesale_price) > 0) {
      return Number(p.wholesale_price)
    }
    return null
  }, [isWholesale, wholesaleCustomer?.tier, p.wholesale_price, p.wholesale_price_2])

  const wholesaleTierLabel = wholesaleCustomer?.tier === 2 ? 'Mayorista' : 'Al Mayor'

  // Si tiene decants y el frasco de 100ml está agotado, selecciona automáticamente 5ml
  const [selectedVariant, setSelectedVariant] = useState<'5ml' | '10ml' | 'bottle'>(() => {
    if (p.has_decants) {
      if (p.availability === 'out') return '5ml'
      return '5ml'
    }
    return 'bottle'
  })

  // Precio dinámico según la presentación elegida
  const currentPrice = useMemo(() => {
    if (selectedVariant === '5ml' && p.decants?.size5ml) {
      return p.decants.size5ml.price
    }
    if (selectedVariant === '10ml' && p.decants?.size10ml) {
      return p.decants.size10ml.price
    }
    return p.price
  }, [selectedVariant, p])

  // ID del producto a agregar al carrito (si es decant de 5ml o 10ml, su producto propio registrado)
  const activeProductId = useMemo(() => {
    if (selectedVariant === '5ml' && p.decants?.size5ml?.productId) {
      return p.decants.size5ml.productId
    }
    if (selectedVariant === '10ml' && p.decants?.size10ml?.productId) {
      return p.decants.size10ml.productId
    }
    return p.id
  }, [selectedVariant, p])

  // Verificación de existencia según presentación seleccionada
  const isSelectedOutOfStock = useMemo(() => {
    if (selectedVariant === '5ml') {
      return (p.decants?.size5ml?.availableQty ?? 0) <= 0
    }
    if (selectedVariant === '10ml') {
      return (p.decants?.size10ml?.availableQty ?? 0) <= 0
    }
    return p.availability === 'out'
  }, [selectedVariant, p])

  // Etiqueta del botón de agregar al carrito
  const buttonLabel = useMemo(() => {
    if (!p.has_decants) return undefined
    if (selectedVariant === '5ml') return 'Agregar Decant 5ml'
    if (selectedVariant === '10ml') return 'Agregar Decant 10ml'
    return 'Agregar Frasco'
  }, [p.has_decants, selectedVariant])

  return (
    <article
      className={`group relative overflow-hidden rounded-3xl transition-all duration-300 hover:-translate-y-1.5 ${
        isList
          ? 'flex flex-row items-center p-3 sm:p-4 gap-4'
          : 'flex flex-col p-3.5'
      } bg-[#19221d] border border-white/10 shadow-[0_15px_35px_rgba(0,0,0,0.35)] hover:shadow-[0_20px_45px_rgba(0,0,0,0.5)]`}
    >
      {/* Contenedor de la Imagen con relieve 3D */}
      <div
        className={`relative overflow-hidden rounded-2xl bg-white shadow-inner shrink-0 ${
          isList ? 'w-28 h-28 sm:w-36 sm:h-36' : 'aspect-[4/5] w-full'
        }`}
      >
        <Link href={productHref} className="block h-full w-full">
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
            <div className="flex flex-col items-end gap-1.5">
              {sizeLabel && (
                <span className="inline-flex items-center rounded-full bg-white/10 border border-white/20 px-2 py-0.5 text-[10px] font-bold text-sand-200">
                  {sizeLabel}
                </span>
              )}
              {Boolean(p.variant_count && p.variant_count > 0) && (
                <span className="inline-flex items-center gap-1 rounded-full bg-purple-500/20 border border-purple-500/35 px-2 py-0.5 text-[10px] font-bold text-purple-300">
                  <Layers size={10} /> {(p.variant_count ?? 0) + 1} variantes
                </span>
              )}
              {p.notes && (
                <button
                  type="button"
                  onClick={() => setShowNotes(!showNotes)}
                  className="inline-flex items-center gap-1 rounded-full bg-army-950/5 px-2 py-0.5 text-[10px] font-medium text-army-950/70 hover:bg-army-950/10 dark:bg-white/10 dark:text-sand-200"
                >
                  <Sparkles size={11} /> Notas
                </button>
              )}
              {p.has_decants && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[10px] font-bold text-emerald-400">
                  <Pipette size={11} /> Decants
                </span>
              )}
              {!p.has_decants && p.availability && <AvailabilityBadge a={p.availability} />}
            </div>
          </div>

          <h3 className="mt-1 font-display text-base font-bold text-army-950 dark:text-sand-50 line-clamp-1">
            <Link href={productHref} className="hover:underline">
              {p.name}
            </Link>
          </h3>

          {/* SELECTOR INTERACTIVO DE PRESENTACIÓN / DECANT */}
          {p.has_decants && (
            <div className="mt-2.5 flex items-center gap-1 p-1 rounded-2xl bg-black/40 border border-white/10 text-[10px] backdrop-blur-md">
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  setSelectedVariant('5ml')
                }}
                className={`flex-1 py-1 rounded-xl font-bold transition text-center ${
                  selectedVariant === '5ml'
                    ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-500/40 shadow-sm'
                    : 'text-sand-200/50 hover:text-sand-50'
                }`}
                title="Decant vial de 5ml"
              >
                🧪 5ml
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  setSelectedVariant('10ml')
                }}
                className={`flex-1 py-1 rounded-xl font-bold transition text-center ${
                  selectedVariant === '10ml'
                    ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-500/40 shadow-sm'
                    : 'text-sand-200/50 hover:text-sand-50'
                }`}
                title="Decant vial de 10ml"
              >
                🧪 10ml
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  setSelectedVariant('bottle')
                }}
                className={`flex-1 py-1 rounded-xl font-bold transition text-center ${
                  selectedVariant === 'bottle'
                    ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-500/40 shadow-sm'
                    : 'text-sand-200/50 hover:text-sand-50'
                }`}
                title="Frasco completo original"
              >
                🍾 Frasco
              </button>
            </div>
          )}

          {/* Precio y Rebajas */}
          {isWholesale && effectiveWholesalePrice ? (
            <div className="mt-2.5 space-y-0.5">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-white/50 line-through font-mono">
                  PVP: {money(p.price)}
                </span>
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="font-display text-lg font-extrabold text-purple-300 tabular-nums">
                  👑 {money(effectiveWholesalePrice)}
                </span>
                <span className="text-[10px] font-bold uppercase tracking-wider text-purple-400">
                  {wholesaleTierLabel}
                </span>
              </div>
            </div>
          ) : (
            <div className="mt-2.5 flex flex-col gap-1">
              {selectedVariant === 'bottle' && p.discount_percent && p.discount_percent > 0 && p.original_price && p.original_price > p.price ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-black/40 line-through dark:text-white/40 tabular-nums">
                    {money(p.original_price)}
                  </span>
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-black bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                    <Flame size={10} className="mr-0.5 inline" /> -{p.discount_percent}%
                  </span>
                </div>
              ) : null}
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="product-price font-display text-lg font-bold text-army-950 dark:text-emerald-400 tabular-nums">
                  {money(currentPrice)}
                </span>
                {p.has_decants && (
                  <span className="text-[10px] text-sand-200/50 font-mono">
                    {selectedVariant === '5ml' ? '· 5ml' : selectedVariant === '10ml' ? '· 10ml' : '· Frasco'}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Botón de Acción / Agotado */}
        <div className="mt-3.5">
          {isSelectedOutOfStock ? (
            <div className="flex w-full items-center justify-center rounded-xl bg-red-500/10 border border-red-500/20 py-2.5 text-xs font-bold text-red-600 dark:text-red-400 shadow-xs cursor-not-allowed">
              {selectedVariant === 'bottle' && p.has_decants ? 'Frasco Agotado (Decant disponible)' : 'Agotado'}
            </div>
          ) : (
            <AddToCartButton id={activeProductId} label={buttonLabel} />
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
