'use client'

import { useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { registerCollaboratorAction } from '@/actions/collaboratorRegistration'
import { LogoMark } from '@/components/site/Logo'
import { ArrowRight, CheckCircle2, Copy, ShoppingBag, Tag } from 'lucide-react'

export default function ColaboradorRegistroPage() {
  const router = useRouter()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [done, setDone] = useState<{ registrationId: string; token: string } | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setSending(true)
    const res = await registerCollaboratorAction({ name, phone })
    setSending(false)
    if (!res.success) {
      setError(res.error || 'No se pudo registrar tu solicitud.')
      return
    }
    if (!res.registrationId || !res.token) {
      setError('No se pudo registrar tu solicitud.')
      return
    }
    setDone({ registrationId: res.registrationId, token: res.token })
  }

  function goToOrder() {
    if (!done) return
    try {
      sessionStorage.setItem('infinite_collab_registration_id', done.registrationId)
    } catch {
      // Sin almacenamiento: el pedido igual se puede vincular por teléfono + nombre.
    }
    router.push('/catalogo')
  }

  function copyLink() {
    if (!done) return
    const url = `${window.location.origin}/colaborador/estado?token=${done.token}`
    navigator.clipboard
      ?.writeText(url)
      .then(() => {
        setCopied(true)
        setTimeout(() => setCopied(false), 2500)
      })
      .catch(() => {})
  }

  return (
    <div className="min-h-[80vh] grid place-items-center px-4 py-16">
      <div className="card max-w-lg w-full p-8 sm:p-12 text-center space-y-6">
        <LogoMark className="mx-auto h-12 w-12 text-army-800" />

        <div className="space-y-2">
          <span className="eyebrow">Ser colaborador</span>
          <h1 className="font-display text-3xl font-semibold sm:text-4xl text-army-950">
            Vende con nosotros
          </h1>
          <p className="text-sm text-black/60 max-w-sm mx-auto">
            Tu propio código con <strong>10% de descuento</strong> en tus pedidos y{' '}
            <strong>10% de comisión</strong> cuando vendes con él. Sin pago, sin papeleo.
          </p>
        </div>

        {done ? (
          <div className="space-y-5 text-left">
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-50 p-4 flex items-start gap-3">
              <CheckCircle2 size={20} className="text-emerald-700 shrink-0 mt-0.5" />
              <div className="text-sm">
                <p className="font-semibold text-emerald-900">Solicitud registrada, {name.trim()}.</p>
                <p className="text-emerald-900/70 mt-1">
                  Ahora haz tu pedido de mínimo <strong>2 piezas</strong> con este mismo nombre y
                  teléfono. Cuando tu pedido se marque como entregado, tu código se activa solo y lo
                  verás en tu enlace de seguimiento.
                </p>
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-black/40 mb-1.5">
                Tu enlace de seguimiento
              </p>
              <div className="flex items-center gap-2">
                <Link
                  href={`/colaborador/estado?token=${done.token}`}
                  className="flex-1 min-w-0 truncate rounded-xl border border-black/10 bg-sand-100/70 px-3 py-2.5 text-xs font-mono text-army-900"
                >
                  /colaborador/estado?token={done.token.slice(0, 12)}…
                </Link>
                <button type="button" onClick={copyLink} className="btn-ghost btn-sm shrink-0">
                  <Copy size={14} /> {copied ? 'Copiado' : 'Copiar'}
                </button>
              </div>
              <p className="text-xs text-black/50 mt-1.5">
                Guárdalo: ahí verás tu código cuando se active. Sin pedido entregado, no hay código.
              </p>
            </div>

            <button
              type="button"
              onClick={goToOrder}
              className="btn-primary w-full flex items-center justify-center gap-2"
            >
              <ShoppingBag size={16} /> Hacer mi pedido de 2 piezas <ArrowRight size={15} />
            </button>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4 text-left">
            <div className="rounded-2xl border border-black/5 bg-sand-100/70 p-4 text-xs text-black/60 space-y-1.5">
              <p className="flex items-center gap-2">
                <Tag size={13} className="text-army-700 shrink-0" />
                <span>
                  <strong>1.</strong> Regístrate con tu nombre y tu WhatsApp.
                </span>
              </p>
              <p className="flex items-center gap-2">
                <ShoppingBag size={13} className="text-army-700 shrink-0" />
                <span>
                  <strong>2.</strong> Haz un pedido de mínimo <strong>2 piezas</strong> con ese mismo
                  nombre y teléfono.
                </span>
              </p>
              <p className="flex items-center gap-2">
                <CheckCircle2 size={13} className="text-army-700 shrink-0" />
                <span>
                  <strong>3.</strong> Cuando tu pedido se entregue, tu código <strong>COL-######</strong>{' '}
                  se activa solo. Después sirve hasta para pedidos de 1 unidad.
                </span>
              </p>
            </div>

            <div>
              <label className="text-xs font-semibold uppercase tracking-wider text-black/40">
                Nombre completo
              </label>
              <input
                className="field mt-1.5"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Tu nombre"
                autoComplete="name"
                required
              />
            </div>

            <div>
              <label className="text-xs font-semibold uppercase tracking-wider text-black/40">
                WhatsApp
              </label>
              <input
                className="field mt-1.5"
                type="tel"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="809 555 1234"
                autoComplete="tel"
                required
              />
              <p className="text-xs text-black/50 mt-1.5">
                Es tu identidad: el pedido tiene que llevar este mismo número para activar tu código.
              </p>
            </div>

            {error && (
              <p className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2.5 text-sm text-rose-900">
                {error}
              </p>
            )}

            <button type="submit" className="btn-primary w-full" disabled={sending}>
              {sending ? 'Registrando…' : 'Registrarme como colaborador'}
            </button>

            <p className="text-center text-xs text-black/45">
              ¿Ya te registraste?{' '}
              <Link href="/colaborador/estado" className="font-semibold text-army-800 underline">
                Consulta tu estado
              </Link>
            </p>
          </form>
        )}
      </div>
    </div>
  )
}
