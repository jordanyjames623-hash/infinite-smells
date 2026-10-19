import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getProductBySlug } from '@/lib/data'
import { ProductDetailView } from '@/components/site/ProductDetailView'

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

  return <ProductDetailView product={p} backLink={backLink} />
}
