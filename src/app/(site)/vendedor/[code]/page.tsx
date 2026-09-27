'use client'

import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import { getSupabase } from '@/lib/supabase/client'
import { LogoMark } from '@/components/site/Logo'
import { ArrowRight, CheckCircle2, Sparkles, Tag } from 'lucide-react'

export default function VendedorPublicPage() {
  const params = useParams()
  const router = useRouter()
  const code = (params?.code as string)?.toUpperCase() ?? ''
  const [collabName, setCollabName] = useState<string | null>(null)
  const [discount, setDiscount] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!code) return

    // Guardar el código en localStorage para aplicarlo automáticamente en el checkout
    try {
      localStorage.setItem('infinite_collab_code', code)
      localStorage.setItem('infinite_discount_code', code)
    } catch {
      // sin almacenamiento
    }

    const supabase = getSupabase()
    supabase
      .from('collaborators')
      .select('name, discount_percent')
      .eq('code', code)
      .eq('active', true)
      .maybeSingle()
      .then(({ data }) => {
        if (data) {
          setCollabName(data.name)
          setDiscount(data.discount_percent)
        }
        setLoading(false)
      })
  }, [code])

  return (
    <div className="min-h-[80vh] grid place-items-center px-4 py-16">
      <div className="card max-w-lg p-8 sm:p-12 text-center space-y-6">
        <LogoMark className="mx-auto h-12 w-12 text-army-800" />

        <div className="space-y-2">
          <span className="eyebrow">Enlace de Venta Autorizado</span>
          <h1 className="font-display text-3xl font-semibold sm:text-4xl text-army-950">
            {loading ? 'Identificando vendedor…' : collabName ? `Atendido por ${collabName}` : `Código: ${code}`}
          </h1>
          <p className="text-sm text-black/60 max-w-sm mx-auto">
            {discount && discount > 0 ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 font-semibold text-emerald-900 text-xs mt-2">
                <Tag size={12} /> {discount}% de descuento aplicado a tu pedido
              </span>
            ) : (
              'Has ingresado a través del enlace de un asesor autorizado de Infinite Smells.'
            )}
          </p>
        </div>

        <div className="rounded-2xl border border-black/5 bg-sand-100/70 p-4 text-xs text-black/60 flex items-center justify-center gap-2">
          <CheckCircle2 size={16} className="text-army-700" />
          <span>Tu asesor recibirá la atribución de tu compra automáticamente.</span>
        </div>

        <div className="pt-2 flex flex-col sm:flex-row justify-center gap-3">
          <Link href="/catalogo" className="btn-primary flex items-center justify-center gap-2">
            Explorar Catálogo <ArrowRight size={15} />
          </Link>
          <Link href="/" className="btn-ghost">
            Ir al Inicio
          </Link>
        </div>
      </div>
    </div>
  )
}
