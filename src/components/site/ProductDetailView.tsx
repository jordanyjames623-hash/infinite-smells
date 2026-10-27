'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { ImageOff, Layers, Sparkles } from 'lucide-react'
import { money } from '@/lib/format'
import { AddWithQuantity } from '@/components/site/AddToCart'
import { AvailabilityBadge } from '@/components/site/ProductCard'
import { useCart } from '@/components/site/CartProvider'
import type { CatalogProduct } from '@/lib/types'
import { formatProductSize } from '@/lib/types'

export function ProductDetailView({
  product,
  backLink,
}: {
  product: CatalogProduct
  backLink: string
}) {
  const { isWholesale, wholesaleCustomer } = useCart()
  const variants = product.variants && product.variants.length > 0 ? product.variants : []
  const hasVariants = variants.length > 1

  const defaultSelected = useMemo(() => {
    if (variants.length > 1) {
      const inStockVar = variants.find((v) => v.in_stock)
      return inStockVar || variants[0]
    }
    return product
  }, [product, variants])

  const [selectedProduct, setSelectedProduct] = useState<CatalogProduct>(defaultSelected)

  const currentSizeLabel = formatProductSize(selectedProduct.size_type, selectedProduct.size_value)

  // Precio mayorista efectivo según el nivel asignado
  const effectiveWholesalePrice = useMemo(() => {
    if (!isWholesale) return null
    if (wholesaleCustomer?.tier === 2) {
      if (selectedProduct.wholesale_price_2 && Number(selectedProduct.wholesale_price_2) > 0) {
        return Number(selectedProduct.wholesale_price_2)
      }
    }
    if (selectedProduct.wholesale_price && Number(selectedProduct.wholesale_price) > 0) {
      return Number(selectedProduct.wholesale_price)
    }
    return null
  }, [isWholesale, wholesaleCustomer?.tier, selectedProduct.wholesale_price, selectedProduct.wholesale_price_2])

  const wholesaleTierLabel = wholesaleCustomer?.tier === 2 ? 'Mayorista (Nivel 2)' : 'Al Mayor (Nivel 1)'

  return (
    <div className="mx-auto max-w-6xl px-6 pb-24 pt-32 sm:pt-36">
      <Link href={backLink} className="text-sm text-army-700 underline-offset-4 hover:underline">
        ← Volver al catálogo
      </Link>
      <div className="mt-6 grid gap-10 lg:grid-cols-2 lg:gap-16">
        {/* Imagen del producto */}
        <div className="glass-soft animate-fade-in rounded-[36px] p-3">
          <div className="aspect-[4/5] overflow-hidden rounded-[28px] bg-sand-100 flex items-center justify-center p-2">
            {selectedProduct.image_url ? (
              <img
                src={selectedProduct.image_url}
                alt={selectedProduct.name}
                className="h-full w-full object-contain transition-all duration-300"
              />
            ) : (
              <div className="grid h-full w-full place-items-center text-army-700/40">
                <ImageOff size={48} />
              </div>
            )}
          </div>
        </div>

        {/* Ficha descriptiva y opciones */}
        <div className="animate-fade-up self-center space-y-6">
          <div>
            {selectedProduct.brand && <p className="eyebrow">{selectedProduct.brand}</p>}
            <h1 className="mt-2 font-display text-4xl font-semibold leading-tight text-army-950 sm:text-5xl">
              {selectedProduct.name}
            </h1>

            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <AvailabilityBadge a={selectedProduct.availability} />

              {/* Talla / Size del producto */}
              {currentSizeLabel && (
                <span className="inline-flex items-center gap-1 rounded-full bg-army-100 text-army-900 border border-army-300/40 px-3 py-0.5 text-xs font-bold shadow-xs">
                  {currentSizeLabel}
                </span>
              )}

              {selectedProduct.category_name && (
                <span className="text-sm text-black/45">{selectedProduct.category_name}</span>
              )}
            </div>
          </div>

          {/* SELECTOR DE VARIANTES */}
          {hasVariants && (
            <div className="rounded-3xl border border-black/10 bg-white/60 p-4 backdrop-blur-md space-y-2.5">
              <span className="text-xs font-bold uppercase tracking-wider text-black/60 flex items-center gap-1.5 font-mono">
                <Layers size={14} className="text-emerald-700" /> Variantes Disponibles ({variants.length})
              </span>

              <div className="flex flex-wrap gap-2">
                {variants.map((v) => {
                  const isSelected = selectedProduct.id === v.id
                  const variantSize = formatProductSize(v.size_type, v.size_value)
                  const label = variantSize || v.name

                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setSelectedProduct(v)}
                      className={`px-3.5 py-2 rounded-2xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
                        isSelected
                          ? 'variant-pill-active bg-army-800 text-white shadow-lift ring-2 ring-emerald-500/30'
                          : 'bg-white/80 text-army-900 border border-black/10 hover:bg-white hover:border-black/20'
                      }`}
                    >
                      <span>{label}</span>
                      <span className={`text-[11px] font-mono ${isSelected ? 'text-emerald-300' : 'text-army-700'}`}>
                        {money(v.price)}
                      </span>
                      {!v.in_stock && (
                        <span className="text-[10px] text-rose-500 font-medium">(Agotado)</span>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* Precio y Oferta */}
          <div>
            {isWholesale && effectiveWholesalePrice ? (
              <div className="space-y-1">
                <span className="text-sm text-black/40 line-through font-mono">
                  PVP: {money(selectedProduct.price)}
                </span>
                <div className="flex flex-wrap items-baseline gap-3">
                  <span className="product-price font-display text-4xl sm:text-5xl font-extrabold text-purple-700">
                    👑 {money(effectiveWholesalePrice)}
                  </span>
                  <span className="rounded-full bg-purple-100 text-purple-900 border border-purple-300 px-3 py-1 text-xs font-bold uppercase tracking-wider">
                    {wholesaleTierLabel}
                  </span>
                </div>
              </div>
            ) : selectedProduct.discount_percent &&
            Number(selectedProduct.discount_percent) > 0 &&
            selectedProduct.original_price &&
            Number(selectedProduct.original_price) > Number(selectedProduct.price) ? (
              <div className="flex flex-wrap items-baseline gap-3">
                <span className="product-price font-display text-4xl sm:text-5xl font-semibold text-emerald-800">
                  {money(selectedProduct.price)}
                </span>
                <span className="text-2xl text-black/40 line-through tabular-nums">
                  {money(selectedProduct.original_price)}
                </span>
                <span
                  className="rounded-full bg-gradient-to-r from-amber-600 to-red-600 px-3 py-1 text-xs font-bold text-white shadow-sm"
                  style={{ background: 'linear-gradient(135deg, var(--template-primary, #d97706), var(--template-accent, #dc2626))' }}
                >
                  -{selectedProduct.discount_percent}% OFERTA
                </span>
              </div>
            ) : (
              <p className="product-price font-display text-4xl sm:text-5xl font-semibold text-army-800">
                {money(selectedProduct.price)}
              </p>
            )}
          </div>

          {/* Botón de Agregar al Carrito */}
          <div className="max-w-md pt-2">
            <AddWithQuantity id={selectedProduct.id} disabled={!selectedProduct.in_stock} />
            <p className="mt-3 text-xs text-black/45">Finaliza tu pedido por WhatsApp desde el carrito.</p>
          </div>

          {/* Descripción */}
          {(() => {
            const desc = (
              selectedProduct.description ||
              (selectedProduct as any).descripcion ||
              (selectedProduct as any).descripción ||
              (selectedProduct as any).notes ||
              ''
            ).trim()
            if (!desc) return null
            return (
              <div className="border-t border-black/10 pt-5">
                <h2 className="font-display text-xl font-semibold text-army-950">Descripción</h2>
                <div className="mt-2 max-w-lg leading-relaxed text-black/75 whitespace-pre-line text-sm sm:text-base">
                  {desc}
                </div>
              </div>
            )
          })()}
        </div>
      </div>
    </div>
  )
}
