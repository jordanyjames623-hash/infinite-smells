export const dynamic = 'force-dynamic';
export const revalidate = 0;

import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ImageOff } from 'lucide-react'
import { getProductBySlug } from '@/lib/data'
import { money } from '@/lib/format'
import { AddWithQuantity } from '@/components/site/AddToCart'
import { AvailabilityBadge } from '@/components/site/ProductCard'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const p = await getProductBySlug(params.slug)
  return { title: p ? p.name : 'Producto' }
}

export default async function ProductPage({ params }: { params: { slug: string } }) {
  const p = await getProductBySlug(params.slug)
  if (!p) notFound()

  return (
    <div className="mx-auto max-w-6xl px-6 pb-24 pt-32 sm:pt-36">
      <Link href="/catalogo" className="text-sm text-army-700 underline-offset-4 hover:underline">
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
          <p className="mt-6 font-display text-5xl font-semibold text-army-800">{money(p.price)}</p>
          {p.description && <p className="mt-6 max-w-lg leading-relaxed text-black/65">{p.description}</p>}
          <div className="mt-9 max-w-md">
            <AddWithQuantity id={p.id} disabled={!p.in_stock} />

            {p.notes && (
              <div className="mt-8 rounded-2xl border border-army-950/10 bg-army-50/50 p-5 backdrop-blur-sm">
                <div className="flex items-center gap-2 mb-2 text-army-950 font-medium text-xs tracking-wider uppercase">
                  <span>✨</span>
                  <span>Notas Olfativas</span>
                </div>
                <p className="text-sm leading-relaxed text-army-900/80 whitespace-pre-line">
                  {p.notes}
                </p>
              </div>
            )}
          </div>
          <p className="mt-5 text-sm text-black/40">Finaliza tu pedido por WhatsApp desde el carrito.</p>
        </div>
      </div>
    </div>
  )
}
