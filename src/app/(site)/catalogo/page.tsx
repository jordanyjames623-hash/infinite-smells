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
      {/* Banner Principal del Catálogo Centralizado */}
      <div className="mb-10 flex flex-col items-center text-center max-w-2xl mx-auto border-b border-black/5 pb-8 animate-fade-in">
        {settings.logoUrl ? (
          <div className="relative mb-4 h-24 w-24 sm:h-28 sm:w-28 shrink-0 overflow-hidden rounded-full border-2 border-army-800/20 shadow-lg ring-4 ring-army-800/5">
            <img
              src={settings.logoUrl}
              alt={company ? company.name : settings.name}
              className="h-full w-full object-cover object-center"
            />
          </div>
        ) : null}
        <p className="eyebrow uppercase tracking-widest text-army-700/80">{settings.slogan || (company ? company.name : 'Colección Exclusiva')}</p>
        <h1 className="mt-1.5 font-display text-4xl sm:text-5xl font-semibold text-army-950">
          {company ? company.name : 'Catálogo'}
        </h1>
        <p className="mt-2 text-sm text-black/60 max-w-md mx-auto leading-relaxed">
          {company
            ? `Catálogo oficial de ${company.name}. Pide directamente por WhatsApp.`
            : 'Explora nuestra colección exclusiva de fragancias 100% originales.'}
        </p>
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
