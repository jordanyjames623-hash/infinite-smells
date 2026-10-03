import type { Metadata } from 'next'
import { getCatalog, getCategories, getCompanyBySlugOrId, getPublicSettings } from '@/lib/data'
import { CatalogView } from '@/components/site/CatalogView'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Catálogo de Fragancias' }

export default async function CatalogPage({
  searchParams,
}: {
  searchParams: { q?: string; categoria?: string; empresa?: string; c?: string; mayorista?: string; modo?: string }
}) {
  const companySlug = searchParams.empresa || searchParams.c
  const company = companySlug ? await getCompanyBySlugOrId(companySlug) : null

  const [products, categories, settings] = await Promise.all([
    getCatalog(companySlug),
    getCategories(companySlug),
    getPublicSettings(companySlug),
  ])

  const q = searchParams.q ?? ''
  const cat = searchParams.categoria ?? ''

  return (
    <div className="mx-auto max-w-6xl px-6 pb-24 pt-32 sm:pt-36">
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-6 border-b border-black/5 pb-6">
        <div className="flex items-center gap-4 sm:gap-6">
          {settings.logoUrl ? (
            <div className="relative h-20 w-20 sm:h-24 sm:w-24 shrink-0 overflow-hidden rounded-3xl border-2 border-army-800/15 bg-white shadow-md p-1">
              <img
                src={settings.logoUrl}
                alt={company ? company.name : settings.name}
                className="h-full w-full object-contain rounded-2xl"
              />
            </div>
          ) : null}
          <div>
            <p className="eyebrow">{settings.slogan || (company ? company.name : 'Colección Exclusiva')}</p>
            <h1 className="mt-1 font-display text-4xl font-semibold text-army-950 sm:text-5xl">
              {company ? company.name : 'Catálogo'}
            </h1>
            <p className="mt-1 text-sm text-black/60">
              {company
                ? `Catálogo oficial de ${company.name}. Pide directamente por WhatsApp.`
                : 'Explora nuestra colección exclusiva de fragancias 100% originales.'}
            </p>
          </div>
        </div>
      </div>

      {products.length === 0 ? (
        <div className="glass-soft rounded-3xl p-10 sm:p-16 text-center max-w-lg mx-auto my-8 border border-black/5 shadow-sm">
          <div className="grid h-16 w-16 place-items-center rounded-2xl bg-emerald-100 text-emerald-800 mx-auto mb-4 text-2xl font-bold">
            📦
          </div>
          <h3 className="font-display text-2xl font-bold text-army-950">Catálogo en preparación</h3>
          <p className="mt-2 text-sm text-black/60 leading-relaxed">
            <strong>{company?.name || 'Esta tienda'}</strong> está organizando sus existencias. ¡Muy pronto estarán disponibles sus mejores fragancias!
          </p>
        </div>
      ) : (
        <CatalogView
          key={`${q}|${cat}|${companySlug || 'default'}`}
          products={products}
          categories={categories}
          initialQ={q}
          initialCat={cat}
        />
      )}
    </div>
  )
}
