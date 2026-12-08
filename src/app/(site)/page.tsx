export const dynamic = 'force-dynamic';
export const revalidate = 0;
import Link from 'next/link'
import Image from 'next/image'
import { ArrowRight, Sparkles, ShieldCheck, Truck, RefreshCw } from 'lucide-react'
import { getCatalog, getCategories, getPublicSettings, getPublicMotherBottles } from '@/lib/data'
import { ProductCard } from '@/components/site/ProductCard'
import { optimizeImage } from '@/lib/image'
import { LivePerfumeDemo } from '@/components/site/LivePerfumeDemo'


export default async function HomePage() {
  const [products, categories, settings, motherBottles] = await Promise.all([
    getCatalog(),
    getCategories(),
    getPublicSettings(),
    getPublicMotherBottles(),
  ])

  const featuredAll = products.filter((p) => p.featured)
  const featured = (featuredAll.length ? featuredAll : products).slice(0, 8)
  const hero = featured.filter((p) => p.image_url).slice(0, 2)
  const daysToChristmas = Math.max(
    0,
    Math.ceil((new Date('2026-12-25T00:00:00-04:00').getTime() - Date.now()) / 86400000),
  )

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
            className="absolute -left-20 top-0 h-[300px] w-[300px] sm:h-[420px] sm:w-[420px] rounded-full opacity-35" 
            style={{ background: 'radial-gradient(circle, rgba(74,86,66,0.6) 0%, transparent 70%)' }} 
          />
          <div 
            className="absolute -right-16 top-1/4 h-[260px] w-[260px] sm:h-[380px] sm:w-[380px] rounded-full opacity-20" 
            style={{ background: 'radial-gradient(circle, rgba(230,225,215,0.4) 0%, transparent 70%)' }} 
          />
        </div>

        <div className="mx-auto grid max-w-6xl items-center gap-8 px-4 pb-14 pt-24 sm:px-6 sm:pb-20 sm:pt-32 lg:grid-cols-[1.15fr_0.85fr]">
          <div className="text-left">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-army-300">
              Feliz Navidad
            </p>
            <h1 className="mt-3 font-display text-4xl font-medium uppercase leading-[1.05] tracking-tight sm:text-6xl lg:text-[5.2rem]">
              Regala una fragancia que deje huella
            </h1>
            <p className="mt-4 max-w-md text-base text-sand-200/80 sm:text-lg">
              Más que un aroma, es una esencia. Esta temporada elige el perfume perfecto para esa persona especial — o para ti.
            </p>
            <p className="mt-5 inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.2em] text-sand-100">
              Faltan para Navidad: {daysToChristmas} {daysToChristmas === 1 ? 'día' : 'días'}
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/catalogo" className="btn-light px-6 py-3.5 text-sm font-medium sm:px-8 sm:py-4">
                Explorar colección <ArrowRight size={16} />
              </Link>
              <Link href="/catalogo?categoria=decants" className="btn glass-dark px-6 py-3.5 text-sm text-sand-50 hover:!bg-white/10 sm:px-8 sm:py-4">
                Ver decants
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
      <section className="border-y border-black/5 bg-sand-100/60 py-6 sm:py-10">
        <div className="mx-auto grid max-w-6xl grid-cols-2 gap-4 px-4 sm:grid-cols-4 sm:gap-6 sm:px-6">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <Sparkles className="shrink-0 text-army-700" size={20} />
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-army-950 sm:text-xs">Originales</p>
              <p className="text-[11px] text-black/60 sm:text-xs">100% garantizados</p>
            </div>
          </div>
          <div className="flex items-center gap-2.5 sm:gap-3">
            <Truck className="shrink-0 text-army-700" size={20} />
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-army-950 sm:text-xs">Envíos rápidos</p>
              <p className="text-[11px] text-black/60 sm:text-xs">A todo el país</p>
            </div>
          </div>
          <div className="flex items-center gap-2.5 sm:gap-3">
            <ShieldCheck className="shrink-0 text-army-700" size={20} />
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-army-950 sm:text-xs">Compra segura</p>
              <p className="text-[11px] text-black/60 sm:text-xs">Atención directa</p>
            </div>
          </div>
          <div className="flex items-center gap-2.5 sm:gap-3">
            <RefreshCw className="shrink-0 text-army-700" size={20} />
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-army-950 sm:text-xs">Variedad</p>
              <p className="text-[11px] text-black/60 sm:text-xs">Nuevos ingresos</p>
            </div>
          </div>
        </div>
      </section>

      {/* DESTACADOS */}
      {featured.length > 0 && (
        <section className="mx-auto max-w-6xl px-3.5 py-12 sm:px-6 sm:py-20">
          <div className="flex items-end justify-between gap-4 px-1 sm:px-0">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-army-700">Selección</p>
              <h2 className="mt-1.5 font-display text-3xl font-semibold text-army-950 sm:text-4xl">Destacados</h2>
            </div>
            <Link href="/catalogo" className="text-xs font-medium text-army-700 underline-offset-4 hover:underline sm:text-sm">
              Ver todo &rarr;
            </Link>
          </div>
          <div className="mt-6 grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">
            {featured.map((p, i) => (
              <ProductCard key={p.id} p={p} index={i} />
            ))}
          </div>
        </section>
      )}

      {/* SECCIÓN INTERACTIVA: LIVE PERFUME DEMO */}
      <section className="relative overflow-hidden bg-gradient-to-b from-[#09120c] via-ink to-[#060c07] py-16 text-sand-50 sm:py-24 border-t border-white/10">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="grid items-center gap-10 lg:grid-cols-2">
            <div className="space-y-4 text-center lg:text-left">
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-1 text-xs font-mono font-bold uppercase tracking-wider text-emerald-300">
                <Sparkles size={14} className="text-emerald-400" />
                Experiencia en vivo
              </div>
              <h2 className="font-display text-3xl font-bold tracking-tight text-sand-50 sm:text-4xl lg:text-5xl">
                Prueba cómo comprar tus decants favoritos
              </h2>
              <p className="max-w-lg text-sm sm:text-base text-sand-200/75 leading-relaxed mx-auto lg:mx-0">
                Descubre nuestra experiencia de compra interactiva. Elige fragancias exclusivas, selecciona la medida que prefieras (5ml, 10ml o frasco completo de 100ml) y simula tu pedido en tiempo real.
              </p>
              <div className="pt-2 flex flex-wrap justify-center lg:justify-start gap-3">
                <Link
                  href="/catalogo?categoria=decants"
                  className="btn-light inline-flex items-center gap-2 px-6 py-3.5 text-sm font-medium"
                >
                  Ir al catálogo de decants <ArrowRight size={16} />
                </Link>
              </div>
            </div>

            <div className="flex justify-center">
              <LivePerfumeDemo realBottles={motherBottles} />
            </div>
          </div>
        </div>
      </section>

      {/* NOSOTROS */}
      <section id="nosotros" className="scroll-mt-20 bg-army-900 py-14 text-sand-100 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-army-300">Nosotros</p>
          <h2 className="mt-2.5 max-w-2xl font-display text-2xl font-semibold sm:text-4xl">
            Una marca hecha para quienes valoran los detalles
          </h2>
          <p className="mt-4 max-w-xl text-sm leading-relaxed text-sand-200/80 sm:text-base">
            En {settings.name || 'Infinite Smells'} ofrecemos fragancias exclusivas y de alta durabilidad, seleccionadas cuidadosamente para resaltar tu personalidad en cualquier ocasión.
          </p>
        </div>
      </section>
    </>
  )
}
