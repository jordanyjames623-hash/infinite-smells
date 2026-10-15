import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ImageOff } from 'lucide-react'
import { getProductBySlug } from '@/lib/data'
import { money } from '@/lib/format'
import { AddWithQuantity } from '@/components/site/AddToCart'
import { AvailabilityBadge } from '@/components/site/ProductCard'

export const dynamic = 'force-dynamic'

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: { slug: string }
  searchParams?: { empresa?: string; c?: string }
}): Promise<Metadata> {
  const p = await getProductBySlug(params.slug, searchParams?.empresa || searchParams?.c)
  return { title: p ? p.name : 'Producto' }
}

export default async function ProductPage({
  params,
  searchParams,
}: {
  params: { slug: string }
  searchParams?: { empresa?: string; c?: string }
}) {
  const companySlug = searchParams?.empresa || searchParams?.c
  const p = await getProductBySlug(params.slug, companySlug)
  if (!p) notFound()

  const backLink = companySlug ? `/catalogo/${companySlug}` : '/catalogo'

  return (
    <div className="mx-auto max-w-6xl px-6 pb-24 pt-32 sm:pt-36">
      <Link href={backLink} className="text-sm text-army-700 underline-offset-4 hover:underline">
        ← Volver al catálogo
      </Link>
      <div className="mt-6 grid gap-10 lg:grid-cols-2 lg:gap-16">
        <div className="glass-soft animate-fade-in rounded-[36px] p-3">
          <div className="aspect-[4/5] overflow-hidden rounded-[28px] bg-sand-100">
            {p.image_url ? (
              <img src={p.image_url} alt={p.name} className="h-full w-full object-cover" />
            ) : (
              <div className="grid h-full w-full place-items-center text-army-700/40">
                <ImageOff size={48} />
              </div>
            )}
          </div>
        </div>
        <div className="animate-fade-up self-center">
          {p.brand && <p className="eyebrow">{p.brand}</p>}
          <h1 className="mt-3 font-display text-5xl font-semibold leading-none text-army-950 sm:text-6xl">{p.name}</h1>
          <div className="mt-5 flex items-center gap-3">
            <AvailabilityBadge a={p.availability} />
            {p.category_name && <span className="text-sm text-black/45">{p.category_name}</span>}
          </div>
          {p.discount_percent && Number(p.discount_percent) > 0 && p.original_price && Number(p.original_price) > Number(p.price) ? (
            <div className="mt-6 flex flex-wrap items-baseline gap-3">
              <span className="font-display text-5xl font-semibold text-emerald-800">{money(p.price)}</span>
              <span className="text-2xl text-black/40 line-through tabular-nums">{money(p.original_price)}</span>
              <span className="rounded-full bg-gradient-to-r from-amber-600 to-red-600 px-3 py-1 text-xs font-bold text-white shadow-sm">
                -{p.discount_percent}% OFERTA
              </span>
            </div>
          ) : (
            <p className="mt-6 font-display text-5xl font-semibold text-army-800">{money(p.price)}</p>
          )}
          <div className="mt-9 max-w-md">
            <AddWithQuantity id={p.id} disabled={!p.in_stock} />
          </div>
          <p className="mt-5 text-sm text-black/40">Finaliza tu pedido por WhatsApp desde el carrito.</p>

          {(() => {
            const desc = (
              p.description ||
              (p as any).descripcion ||
              (p as any).descripción ||
              (p as any).notes ||
              ''
            ).trim()
            if (!desc) return null
            return (
              <div className="mt-8 border-t border-black/10 pt-6">
                <h2 className="font-display text-xl font-semibold text-army-950">Descripción</h2>
                <div className="mt-3 max-w-lg leading-relaxed text-black/75 whitespace-pre-line text-sm sm:text-base">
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
