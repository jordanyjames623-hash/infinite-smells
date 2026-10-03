import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getCatalog, getCategories, getCompanyBySlugOrId, getPublicSettings } from '@/lib/data'
import { CatalogView } from '@/components/site/CatalogView'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const company = await getCompanyBySlugOrId(params.slug)
  return {
    title: company ? `Catálogo | ${company.name}` : 'Catálogo de Fragancias',
    description: company
      ? `Catálogo oficial de perfumes y fragancias de ${company.name}. Pide directo por WhatsApp.`
      : 'Catálogo de perfumes exclusivos.',
  }
}

export default async function TenantCatalogPage({
  params,
  searchParams,
}: {
  params: { slug: string }
  searchParams: { q?: string; categoria?: string; mayorista?: string; modo?: string }
}) {
  const companySlug = params.slug
  const company = await getCompanyBySlugOrId(companySlug)

  if (!company) {
    notFound()
  }

  const [products, categories, settings] = await Promise.all([
    getCatalog(companySlug),
    getCategories(companySlug),
    getPublicSettings(companySlug),
  ])

  const q = searchParams.q ?? ''
  const cat = searchParams.categoria ?? ''

  return (
    <div className="mx-auto max-w-6xl px-6 pb-24 pt-32 sm:pt-36">
      <div className="mb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-black/5 pb-6">
        <div>
          <p className="eyebrow">{settings.slogan || company.name}</p>
          <h1 className="mt-2 font-display text-4xl font-semibold text-army-950 sm:text-5xl">
            {company.name}
          </h1>
          <p className="mt-1 text-sm text-black/60">
            Catálogo oficial de productos y fragancias disponibles. Haz tus pedidos directamente por WhatsApp.
          </p>
        </div>
      </div>

      {products.length === 0 ? (
        <div className="glass-soft rounded-3xl p-10 sm:p-16 text-center max-w-lg mx-auto my-8 border border-black/5 shadow-sm">
          <div className="grid h-16 w-16 place-items-center rounded-2xl bg-emerald-100 text-emerald-800 mx-auto mb-4 text-2xl font-bold">
            📦
          </div>
          <h3 className="font-display text-2xl font-bold text-army-950">Catálogo en preparación</h3>
          <p className="mt-2 text-sm text-black/60 leading-relaxed">
            <strong>{company.name}</strong> está configurando su catálogo y existencias de productos. ¡Pronto estarán disponibles todas sus fragancias!
          </p>
        </div>
      ) : (
        <CatalogView
          key={`${q}|${cat}|${companySlug}`}
          products={products}
          categories={categories}
          initialQ={q}
          initialCat={cat}
        />
      )}
    </div>
  )
}
