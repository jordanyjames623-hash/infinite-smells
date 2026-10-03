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
      {/* Banner Principal del Catálogo Centralizado */}
      <div className="mb-10 flex flex-col items-center text-center max-w-2xl mx-auto border-b border-black/5 pb-8 animate-fade-in">
        {settings.logoUrl ? (
          <div className="relative mb-4 h-24 w-24 sm:h-28 sm:w-28 shrink-0 overflow-hidden rounded-full border-2 border-army-800/20 shadow-lg ring-4 ring-army-800/5">
            <img
              src={settings.logoUrl}
              alt={company.name}
              className="h-full w-full object-cover object-center"
            />
          </div>
        ) : (
          <div className="mb-4 flex h-24 w-24 sm:h-28 sm:w-28 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-emerald-600 to-army-800 text-white font-extrabold text-3xl shadow-lg ring-4 ring-emerald-500/10">
            {company.name.slice(0, 2).toUpperCase()}
          </div>
        )}
        <p className="eyebrow uppercase tracking-widest text-army-700/80">{settings.slogan || company.name}</p>
        <h1 className="mt-1.5 font-display text-4xl sm:text-5xl font-semibold text-army-950">
          {company.name}
        </h1>
        <p className="mt-2 text-sm text-black/60 max-w-md mx-auto leading-relaxed">
          Catálogo oficial de productos y fragancias disponibles. Haz tus pedidos directamente por WhatsApp.
        </p>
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
