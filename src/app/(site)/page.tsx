import Link from 'next/link'
import Image from 'next/image'
import { ArrowRight, Sparkles, ShieldCheck, Truck, RefreshCw } from 'lucide-react'
import { getCatalog, getCategories, getPublicSettings } from '@/lib/data'
import { ProductCard } from '@/components/site/ProductCard'
import { optimizeImage } from '@/lib/image'

export const revalidate = 60

export default async function HomePage() {
  const [products, categories, settings] = await Promise.all([
    getCatalog(),
    getCategories(),
    getPublicSettings()
  ])

  const featuredAll = products.filter((p) => p.featured)
  const featured = (featuredAll.length ? featuredAll : products).slice(0, 8)
  const hero = featured.filter((p) => p.image_url).slice(0, 2)

  return (
    <>
      {/* HERO */}
      <section className="relative isolate overflow-hidden bg-ink text-sand-50">
        <div 
          aria-hidden="true" 
          className="pointer-events-none absolute inset-0 -z-10 overflow-hidden" 
          style={{ transform: 'translate3d(0,0,0)' }}
        >
          <div 
            className="absolute -left-32 top-10 h-[420px] w-[420px] rounded-full opacity-35" 
            style={{ background: 'radial-gradient(circle, rgba(74,86,66,0.6) 0%, transparent 70%)' }} 
          />
          <div 
            className="absolute -right-24 top-1/3 h-[380px] w-[380px] rounded-full opacity-20" 
            style={{ background: 'radial-gradient(circle, rgba(230,225,215,0.4) 0%, transparent 70%)' }} 
          />
        </div>

        <div className="mx-auto grid min-h-[100svh] max-w-6xl items-center gap-12 px-6 pb-20 pt-32 lg:grid-cols-[1.15fr_0.85fr]">
          <div>
            <p className="eyebrow !text-army-300">Infinite Smells</p>
            <h1 className="mt-5 font-display text-[3.4rem] font-medium uppercase leading-[0.95] tracking-tight sm:text-7xl lg:text-[5.5rem]">
              Fragancias que dejan huella
            </h1>
            <p className="mt-6 max-w-md text-lg text-sand-200/80">
              Más que un aroma, es una esencia.
            </p>
            <div className="mt-10 flex flex-wrap gap-3">
              <Link href="/catalogo" className="btn-light px-8 py-4">
                Explorar colección <ArrowRight size={16} />
              </Link>
              <Link href="#nosotros" className="btn glass-dark px-8 py-4 text-sand-50 hover:!bg-white/10">
                Conócenos
              </Link>
            </div>
          </div>

          <div className="relative hidden h-[520px] lg:block" aria-hidden="true">
            {hero.length > 0 && hero.map((p, i) => (
              <div
                key={p.id}
                className={`glass-dark absolute w-[250px] rounded-[36px] p-2.5 ${
                  i === 0 ? 'left-4 top-0 rotate-[-4deg]' : 'bottom-0 right-2 rotate-[5deg]'
                }`}
              >
                <div className="relative aspect-[4/5] w-full overflow-hidden rounded-[28px] bg-sand-100">
                  <Image
                    src={optimizeImage(p.image_url)}
                    alt={p.name || 'Perfume'}
                    fill
                    sizes="250px"
                    className="object-cover"
                    priority={i === 0}
                  />
                </div>
                <div className="px-3 pb-2 pt-3">
                  <p className="font-display text-xl font-semibold">{p.name}</p>
                  {p.brand && <p className="text-xs uppercase tracking-widest text-sand-200/60">{p.brand}</p>}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* BENEFICIOS */}
      <section className="border-y border-black/5 bg-sand-100/60 py-10">
        <div className="mx-auto grid max-w-6xl grid-cols-2 gap-6 px-6 sm:grid-cols-4">
          <div className="flex items-center gap-3">
            <Sparkles className="text-army-700" size={24} />
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-army-950">Originales</p>
              <p className="text-xs text-black/60">100% garantizados</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Truck className="text-army-700" size={24} />
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-army-950">Envíos rápidos</p>
              <p className="text-xs text-black/60">A todo el país</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <ShieldCheck className="text-army-700" size={24} />
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-army-950">Compra segura</p>
              <p className="text-xs text-black/60">Atención directa</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <RefreshCw className="text-army-700" size={24} />
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-army-950">Variedad</p>
              <p className="text-xs text-black/60">Nuevos ingresos</p>
            </div>
          </div>
        </div>
      </section>

      {/* DESTACADOS */}
      {featured.length > 0 && (
        <section className="mx-auto max-w-6xl px-6 py-24">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="eyebrow">Selección</p>
              <h2 className="mt-3 font-display text-4xl font-semibold text-army-950 sm:text-5xl">Destacados</h2>
            </div>
            <Link href="/catalogo" className="hidden text-sm text-army-700 underline-offset-4 hover:underline sm:block">
              Ver todo el catálogo &rarr;
            </Link>
          </div>
          <div className="mt-10 grid grid-cols-1 gap-5 min-[520px]:grid-cols-2 lg:grid-cols-4">
            {featured.map((p, i) => (
              <ProductCard key={p.id} p={p} index={i} />
            ))}
          </div>
        </section>
      )}

      {/* NOSOTROS */}
      <section id="nosotros" className="scroll-mt-24 bg-army-900 py-24 text-sand-100">
        <div className="mx-auto max-w-6xl px-6">
          <p className="eyebrow !text-army-300">Nosotros</p>
          <h2 className="mt-3 max-w-2xl font-display text-4xl font-semibold sm:text-5xl">
            Una marca hecha para quienes valoran los detalles
          </h2>
          <p className="mt-6 max-w-xl text-sand-200/80 leading-relaxed">
            En {settings.name || 'Infinite Smells'} ofrecemos fragancias exclusivas y de alta durabilidad, seleccionadas cuidadosamente para resaltar tu personalidad en cualquier ocasión.
          </p>
        </div>
      </section>
    </>
  )
}
