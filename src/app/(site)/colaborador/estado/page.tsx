'use client'

import { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { getRegistrationStatusAction } from '@/actions/collaboratorRegistration'
import { LogoMark } from '@/components/site/Logo'
import { ArrowRight, CheckCircle2, Clock, ShoppingBag, Tag } from 'lucide-react'

type RegistrationStatus = {
  id: string
  name: string
  phone: string
  status: string
  order_number: number | null
  code: string | null
  created_at: string
  activated_at: string | null
  discount_percent: number | null
  linkedOrder: { order_number: number; status: string } | null
}

const STATUS_LABEL: Record<string, string> = {
  pending: 'Pendiente',
  confirmed: 'Confirmado',
  preparing: 'Preparando',
  shipped: 'Enviado',
  delivered: 'Entregado',
  cancelled: 'Cancelado',
}

function EstadoContent() {
  const params = useSearchParams()
  const router = useRouter()
  const token = params.get('token') || ''
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reg, setReg] = useState<RegistrationStatus | null>(null)

  useEffect(() => {
    if (!token) {
      setError('Este enlace no trae el código de seguimiento. Ábrelo desde el enlace que te dimos al registrarte.')
      setLoading(false)
      return
    }
    getRegistrationStatusAction(token)
      .then((res) => {
        if (!res.success) {
          setError(res.error || 'No encontramos esa solicitud.')
          return
        }
        if (!res.registration) {
          setError('No encontramos esa solicitud.')
          return
        }
        setReg(res.registration as RegistrationStatus)
      })
      .catch(() => setError('No se pudo consultar el estado. Inténtalo de nuevo.'))
      .finally(() => setLoading(false))
  }, [token])

  function goToOrder() {
    if (!reg) return
    try {
      sessionStorage.setItem('infinite_collab_registration_id', reg.id)
    } catch {
      // Sin almacenamiento: el pedido igual se puede vincular por teléfono + nombre.
    }
    router.push('/catalogo')
  }

  return (
    <div className="min-h-[80vh] grid place-items-center px-4 py-16">
      <div className="card max-w-lg w-full p-8 sm:p-12 text-center space-y-6">
        <LogoMark className="mx-auto h-12 w-12 text-army-800" />

        <div className="space-y-2">
          <span className="eyebrow">Ser colaborador · Seguimiento</span>
          <h1 className="font-display text-3xl font-semibold sm:text-4xl text-army-950">
            Estado de tu solicitud
          </h1>
        </div>

        {loading ? (
          <p className="text-sm text-black/60">Consultando tu solicitud…</p>
        ) : error || !reg ? (
          <div className="space-y-4">
            <p className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2.5 text-sm text-rose-900">
              {error || 'No encontramos esa solicitud.'}
            </p>
            <Link href="/colaborador" className="btn-primary inline-flex items-center gap-2">
              Registrarme como colaborador <ArrowRight size={15} />
            </Link>
          </div>
        ) : reg.status === 'active' && reg.code ? (
          <div className="space-y-5">
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-50 p-5">
              <CheckCircle2 size={28} className="mx-auto text-emerald-700" />
              <p className="font-display text-2xl font-semibold text-emerald-900 mt-2">
                ¡Tu código está activo!
              </p>
              <p className="font-mono text-3xl font-bold tracking-wider text-army-950 mt-3">{reg.code}</p>
              <p className="text-sm text-emerald-900/70 mt-2">
                {reg.discount_percent != null && reg.discount_percent > 0
                  ? `${reg.discount_percent}% de descuento en tus pedidos, incluso de 1 unidad.`
                  : 'Tu código ya funciona en el carrito.'}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row justify-center gap-3">
              <Link href={`/vendedor/${reg.code}`} className="btn-primary flex items-center justify-center gap-2">
                <Tag size={15} /> Ver mi enlace de vendedor
              </Link>
              <Link href="/catalogo" className="btn-ghost flex items-center justify-center gap-2">
                Ir al catálogo <ArrowRight size={15} />
              </Link>
            </div>
          </div>
        ) : reg.status === 'rejected' ? (
          <div className="space-y-4">
            <p className="text-sm text-black/60">
              Esta solicitud ya no está activa. Si crees que es un error, escribe a la tienda.
            </p>
            <Link href="/colaborador" className="btn-primary inline-flex items-center gap-2">
              Registrarme de nuevo <ArrowRight size={15} />
            </Link>
          </div>
        ) : (
          <div className="space-y-5 text-left">
            <div className="rounded-2xl border border-amber-500/30 bg-amber-50 p-4 flex items-start gap-3">
              <Clock size={20} className="text-amber-700 shrink-0 mt-0.5" />
              <div className="text-sm">
                <p className="font-semibold text-amber-900">
                  {reg.linkedOrder
                    ? `Pedido #${reg.linkedOrder.order_number} en curso (${STATUS_LABEL[reg.linkedOrder.status] || reg.linkedOrder.status})`
                    : 'Solicitud pendiente'}
                </p>
                <p className="text-amber-900/70 mt-1">
                  {reg.linkedOrder
                    ? 'Cuando tu pedido se marque como entregado, tu código se activa solo y aparecerá aquí.'
                    : 'Haz tu pedido de mínimo 2 piezas con tu mismo nombre y teléfono para activar tu código.'}
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-black/5 bg-sand-100/70 p-4 text-xs text-black/60 space-y-1">
              <p>
                <strong>{reg.name}</strong> · {reg.phone}
              </p>
              <p>Registrado el {new Date(reg.created_at).toLocaleDateString('es-DO')}</p>
            </div>

            <button
              type="button"
              onClick={goToOrder}
              className="btn-primary w-full flex items-center justify-center gap-2"
            >
              <ShoppingBag size={16} /> Hacer mi pedido de 2 piezas <ArrowRight size={15} />
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

export default function ColaboradorEstadoPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[80vh] grid place-items-center px-4 py-16">
          <p className="text-sm text-black/60">Consultando tu solicitud…</p>
        </div>
      }
    >
      <EstadoContent />
    </Suspense>
  )
}
