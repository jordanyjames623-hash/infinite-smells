import { optimizeImage } from "@/lib/image"
import Link from 'next/link'
import { ArrowRight, Gem, MessageCircle, ShieldCheck, Sparkles } from 'lucide-react'
import { getCatalog, getCategories, getPublicSettings } from '@/lib/data'
import { waLink } from '@/lib/format'
import { ProductCard } from '@/components/site/ProductCard'
import { LogoMark } from '@/components/site/Logo'

export const revalidate = 60

const blurbs: Record<string, string> = {
  perfumes: 'Fragancias con carácter',
  'cuidado-personal': 'Rituales de cuidado diario',
  lifestyle: 'Detalles que completan tu estilo',
}

export default async function HomePage() {
  const [products, categories, settings] = await Promise.all([getCatalog(), getCategories(), getPublicSettings()])
  const featuredAll = products.filter((p) => p.featured)
  const featured = (featuredAll.length ? featuredAll : products).slice(0, 4)
  const hero = featured.filter((p) => p.image_url).slice(0, 2)

  return (
    <>
      {/* HERO */}
      <section className="relative isolate overflow-hidden bg-ink text-sand-50">
        <div aria-hidden className="absolute inset-0 -z-10">
          <div className="absolute -left-32 top-10 h-[420px] w-[420px] animate-drift rounded-full bg-army-700/50 blur-[110px]" />
          <div className="absolute right-[-120px] top-1/3 h-[380px] w-[380px] animate-drift rounded-full bg-sand-300/15 blur-[110px] [animation-delay:-6s]" />
          <div className="absolute bottom-[-160px] left-1/3 h-[340px] w-[340px] rounded-full bg-army-500/25 blur-[120px]" />
        </div>
        <div className="mx-auto grid min-h-[100svh] max-w-6xl items-center gap-12 px-6 pb-20 pt-32 lg:grid-cols-[1.15fr_0.85fr]">
          <div>
            <p className="eyebrow !text-army-300 animate-fade-up">Infinite Smells</p>
            <h1
              style={{ animationDelay: '80ms' }}
              className="mt-5 animate-fade-up font-display text-[3.4rem] font-medium uppercase leading-[0.95] tracking-tight sm:text-7xl lg:text-[5.5rem]"
            >
              Fragancias que dejan huella
            </h1>
            <p style={{ animationDelay: '180ms' }} className="mt-6 max-w-md animate-fade-up text-lg text-sand-200/80">
              Más que un aroma, es una esencia.
            </p>
            <div style={{ animationDelay: '280ms' }} className="mt-10 flex animate-fade-up flex-wrap gap-3">
              <Link href="/catalogo" className="btn-light !px-8 !py-4">
                Explorar colección <ArrowRight size={16} />
              </Link>
              <Link
                href="/#nosotros"
                className="btn glass-dark !px-8 !py-4 text-sand-50 hover:!bg-white/10"
              >
                Conócenos
              </Link>
            </div>
          </div>

          <div className="relative hidden h-[520px] lg:block" aria-hidden>
            {hero.length > 0 ? (
              hero.map((p, i) => (
                <div
                  key={p.id}
                  className={`glass-dark absolute w-[250px] animate-drift rounded-[36px] p-2.5 ${
                    i === 0 ? 'left-4 top-0 rotate-[-4deg]' : 'bottom-0 right-2 rotate-[5deg] [animation-delay:-5s]'
                  }`}
                >
                  <img src={optimizeImage(p.image_url as string, 500, 80)} alt="" className="aspect-[4/5] w-full rounded-[28px] object-cover" />
                  <div className="px-3 pb-2 pt-3">
                    <p className="font-display text-xl font-semibold">{p.name}</p>
                    {p.brand && <p className="text-xs uppercase tracking-widest text-sand-200/60">{p.brand}</p>}
                  </div>
                </div>
              ))
            ) : (
              <div className="glass-dark absolute inset-x-8 inset-y-16 grid place-items-center rounded-[44px]">
                <LogoMark className="h-24 w-40 text-sand-200/70" />
              </div>
            )}
          </div>
        </div>
      </section>

      {/* COLECCIONES */}
      {categories.length > 0 && (
        <section className="mx-auto max-w-6xl px-6 py-24">
          <p className="eyebrow">Colecciones</p>
          <h2 className="mt-3 font-display text-4xl font-semibold text-army-950 sm:text-5xl">Encuentra tu esencia</h2>
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {categories.map((c) => (
              <Link
                key={c.id}
                href={`/catalogo?categoria=${c.slug}`}
                className="glass-soft group relative overflow-hidden rounded-[30px] p-7 transition duration-500 hover:-translate-y-1 hover:bg-white hover:shadow-lift"
              >
                <p className="text-sm text-black/45">{blurbs[c.slug] ?? 'Descubre la colección'}</p>
                <p className="mt-10 font-display text-4xl font-semibold text-army-900">{c.name}</p>
                <span className="mt-6 inline-flex items-center gap-2 text-sm text-army-700">
                  Ver colección{' '}
                  <ArrowRight size={15} className="transition duration-300 group-hover:translate-x-1" />
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* DESTACADOS */}
      {featured.length > 0 && (
        <section className="mx-auto max-w-6xl px-6 pb-24">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="eyebrow">Selección</p>
              <h2 className="mt-3 font-display text-4xl font-semibold text-army-950 sm:text-5xl">Destacados</h2>
            </div>
            <Link href="/catalogo" className="hidden text-sm text-army-700 underline-offset-4 hover:underline sm:block">
              Ver todo el catálogo →
            </Link>
          </div>
          <div className="mt-10 grid grid-cols-1 gap-5 min-[520px]:grid-cols-2 lg:grid-cols-4">
            {featured.slice(0, 8).map((p, i) => (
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
          <p className="mt-6 max-w-2xl leading-relaxed text-sand-200/75">
            En Infinite Smells seleccionamos perfumes y productos de cuidado personal que transmiten elegancia, carácter y
            confianza. Cada pedido se atiende de forma personal, directamente por WhatsApp.
          </p>
          <div className="mt-12 grid gap-4 md:grid-cols-3">
            {[
              { icon: Gem, t: 'Calidad', d: 'Fragancias y productos cuidadosamente seleccionados.' },
              { icon: Sparkles, t: 'Elegancia', d: 'Una experiencia pensada hasta el último detalle.' },
              { icon: ShieldCheck, t: 'Confianza', d: 'Atención cercana antes, durante y después de tu compra.' },
            ].map(({ icon: Icon, t, d }) => (
              <div key={t} className="glass-dark rounded-[28px] p-7">
                <Icon size={22} className="text-army-300" />
                <p className="mt-6 font-display text-3xl font-semibold">{t}</p>
                <p className="mt-2 text-sm leading-relaxed text-sand-200/70">{d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CONTACTO */}
      <section id="contacto" className="scroll-mt-24 mx-auto max-w-6xl px-6 py-24">
        <div className="glass-soft rounded-[36px] px-6 py-14 text-center sm:px-16">
          <p className="eyebrow">Contacto</p>
          <h2 className="mt-3 font-display text-4xl font-semibold text-army-950 sm:text-5xl">¿Hablamos?</h2>
          <p className="mx-auto mt-4 max-w-md text-black/55">
            Escríbenos para resolver dudas, recibir recomendaciones o hacer tu pedido.
          </p>
          {settings.whatsapp ? (
            <a
              href={waLink(settings.whatsapp, `Hola ${settings.name}, quisiera más información.`)}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-primary mt-8 !px-8 !py-4"
            >
              <MessageCircle size={17} /> Escribir por WhatsApp
            </a>
          ) : (
            <Link href="/catalogo" className="btn-primary mt-8 !px-8 !py-4">
              Ver catálogo
            </Link>
          )}
        </div>
      </section>
    </>
  )
}
