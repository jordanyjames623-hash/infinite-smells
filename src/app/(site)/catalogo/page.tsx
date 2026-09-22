import type { Metadata } from 'next'
import { getCatalog, getCategories } from '@/lib/data'
import { CatalogView } from '@/components/site/CatalogView'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Catálogo' }

export default async function CatalogPage({ searchParams }: { searchParams: { q?: string; categoria?: string } }) {
  const [products, categories] = await Promise.all([getCatalog(), getCategories()])
  const q = searchParams.q ?? ''
  const cat = searchParams.categoria ?? ''

  return (
    <div className="mx-auto max-w-6xl px-6 pb-24 pt-32 sm:pt-36">
      <p className="eyebrow">Colección</p>
      <h1 className="mb-8 mt-3 font-display text-5xl font-semibold text-army-950 sm:text-6xl">Catálogo</h1>
      <CatalogView key={`${q}|${cat}`} products={products} categories={categories} initialQ={q} initialCat={cat} />
    </div>
  )
}
