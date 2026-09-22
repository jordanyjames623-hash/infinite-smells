'use client'

import Link from 'next/link'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ImageOff, Minus, Plus, Tag, Trash2, X } from 'lucide-react'
import { getSupabase } from '@/lib/supabase/client'
import { useCart } from './CartProvider'
import { money, waLink } from '@/lib/format'
import { buildOrderMessage } from '@/lib/whatsapp'
import type { CatalogProduct, Priced, PricedLine } from '@/lib/types'

type Delivery = 'pickup' | 'delivery'

interface Done {
  number: number
  link: string
  text: string
}

export function CartView({ whatsapp, business }: { whatsapp: string; business: string }) {
  const supabase = getSupabase()
  const { lines, ready, code, setQty, remove, clear, setCode } = useCart()

  const [products, setProducts] = useState<Record<string, CatalogProduct>>({})
  const [priced, setPriced] = useState<Priced | null>(null)
  const [pricing, setPricing] = useState(false)
  const [err, setErr] = useState('')
  const [codeInput, setCodeInput] = useState('')
  const [codeMsg, setCodeMsg] = useState('')
  const [appliedCode, setAppliedCode] = useState('')
  const [delivery, setDelivery] = useState<Delivery>('pickup')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [address, setAddress] = useState('')
  const [notes, setNotes] = useState('')
  const [sending, setSending] = useState(false)
  const [done, setDone] = useState<Done | null>(null)
  const seq = useRef(0)

  const idsKey = lines
    .map((l) => l.id)
    .sort()
    .join(',')
  const linesKey = JSON.stringify(lines)

  useEffect(() => {
    if (ready) setCodeInput(code)
    // solo al cargar el carrito guardado
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready])

  // Datos de presentación (foto, nombre) de los productos del carrito
  useEffect(() => {
    if (!ready) return
    const ids = idsKey ? idsKey.split(',') : []
    if (ids.length === 0) {
      setProducts({})
      return
    }
    let cancel = false
    supabase
      .from('catalog_products')
      .select('*')
      .in('id', ids)
      .then(({ data }) => {
        if (cancel || !data) return
        const map: Record<string, CatalogProduct> = {}
        ;(data as CatalogProduct[]).forEach((p) => {
          map[p.id] = { ...p, price: Number(p.price) }
        })
        setProducts(map)
        ids.filter((id) => !map[id]).forEach((id) => remove(id)) // productos que ya no existen
      })
    return () => {
      cancel = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey, ready])

  // Totales calculados por el SERVIDOR (precios, descuento del código, envío y total)
  useEffect(() => {
    if (!ready) return
    if (lines.length === 0) {
      setPriced(null)
      setErr('')
      return
    }
    const mine = ++seq.current
    setPricing(true)
    const t = setTimeout(async () => {
      const { data, error } = await supabase.rpc('price_cart', {
        p_items: lines.map((l) => ({ product_id: l.id, quantity: l.qty })),
        p_code: code || null,
        p_delivery: delivery,
      })
      if (mine !== seq.current) return
      setPricing(false)
      if (error) {
        if (code) {
          setCodeMsg(error.message)
          setCode('')
        } else setErr(error.message)
        return
      }
      const d = data as Priced
      if (!d.ok) {
        setCodeMsg('Ese código no es válido o ya no está activo.')
        setCode('') // se recalcula sin código
        return
      }
      setErr('')
      setCodeMsg('')
      setAppliedCode(code)
      setPriced(d)
    }, 250)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linesKey, code, delivery, ready])

  const byId = useMemo(() => {
    const m: Record<string, PricedLine> = {}
    priced?.lines.forEach((l) => {
      m[l.product_id] = l
    })
    return m
  }, [priced])
  const issueIds = useMemo(() => new Set((priced?.issues ?? []).map((i) => i.product_id)), [priced])
  const applied = !!code && appliedCode === code

  function applyCode() {
    const c = codeInput.trim()
    if (!c) return
    setCodeMsg('')
    setCode(c)
  }

  function removeCode() {
    setCode('')
    setCodeInput('')
    setCodeMsg('')
    setAppliedCode('')
  }

  async function send() {
    setErr('')
    if (name.trim().length < 2) return setErr('Escribe tu nombre.')
    if (phone.trim().length < 7) return setErr('Escribe un teléfono válido.')
    if (delivery === 'delivery' && address.trim().length < 5) return setErr('Escribe la dirección de entrega.')

    setSending(true)
    const { data, error } = await supabase.rpc('place_catalog_order', {
      p_items: lines.map((l) => ({ product_id: l.id, quantity: l.qty })),
      p_code: code || null,
      p_customer_name: name.trim(),
      p_customer_phone: phone.trim(),
      p_delivery: delivery,
      p_address: address.trim() || null,
      p_notes: notes.trim() || null,
    })
    setSending(false)
    if (error) return setErr(error.message)

    const res = data as Priced & { order_number: number; whatsapp_number: string | null }
    if (!res.ok) {
      setCodeMsg('Ese código no es válido o ya no está activo.')
      setCode('')
      return
    }

    const text = buildOrderMessage({
      business,
      orderNumber: res.order_number,
      lines: res.lines,
      subtotal: Number(res.subtotal),
      code: code || undefined,
      discountPercent: Number(res.discount_percent),
      discountFixed: Number(res.discount_fixed),
      discountAmount: Number(res.discount_amount),
      shipping: Number(res.shipping),
      total: Number(res.total),
      name: name.trim(),
      phone: phone.trim(),
      address: address.trim(),
      delivery,
      notes,
    })
    const number = (res.whatsapp_number || whatsapp || '').trim()
    const link = number ? waLink(number, text) : ''
    clear()
    setDone({ number: res.order_number, link, text })
    if (link) window.location.assign(link)
  }

  if (done) {
    return (
      <div className="glass-soft mx-auto max-w-xl animate-sheet-in rounded-[32px] p-8 text-center sm:p-12">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-army-800 text-sand-50">
          <Check size={26} />
        </div>
        <h1 className="mt-6 font-display text-4xl font-semibold text-army-950">Pedido #{done.number} registrado</h1>
        {done.link ? (
          <>
            <p className="mt-3 text-sm text-black/60">
              Se abrirá WhatsApp con tu pedido listo para enviar. Si no se abrió, toca el botón.
            </p>
            <a href={done.link} target="_blank" rel="noopener noreferrer" className="btn-primary mt-7">
              Abrir WhatsApp
            </a>
          </>
        ) : (
          <>
            <p className="mt-3 text-sm text-black/60">
              Guardamos tu pedido. Copia este mensaje y envíalo a Infinite Smells para confirmarlo.
            </p>
            <textarea readOnly value={done.text} rows={10} className="field mt-5 text-left" />
          </>
        )}
        <div className="mt-4">
          <Link href="/catalogo" className="text-sm text-army-700 underline-offset-4 hover:underline">
            Seguir comprando
          </Link>
        </div>
      </div>
    )
  }

  if (ready && lines.length === 0) {
    return (
      <div className="glass-soft mx-auto max-w-xl rounded-[32px] px-8 py-16 text-center">
        <p className="font-display text-4xl text-army-950">Tu carrito está vacío</p>
        <p className="mt-2 text-sm text-black/55">Explora la colección y agrega tus fragancias favoritas.</p>
        <Link href="/catalogo" className="btn-primary mt-7">
          Explorar colección
        </Link>
      </div>
    )
  }

  const hasIssues = (priced?.issues.length ?? 0) > 0

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_400px] lg:items-start">
      <div className="space-y-8">
        <section className="space-y-3">
          {lines.map((l) => {
            const p = products[l.id]
            const pl = byId[l.id]
            const bad = issueIds.has(l.id)
            return (
              <div
                key={l.id}
                className={`glass-soft flex items-center gap-4 rounded-[26px] p-3 pr-4 transition ${bad ? 'ring-2 ring-amber-400' : ''}`}
              >
                <div className="h-24 w-20 shrink-0 overflow-hidden rounded-2xl bg-sand-100">
                  {p?.image_url ? (
                    <img src={p.image_url} alt={p.name} className="h-full w-full object-cover" />
                  ) : (
                    <div className="grid h-full w-full place-items-center text-army-700/40">
                      <ImageOff size={22} />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  {p?.brand && <p className="eyebrow !text-[10px]">{p.brand}</p>}
                  <p className="truncate font-display text-xl font-semibold text-army-950">{p?.name ?? pl?.name ?? '…'}</p>
                  <p className="text-sm text-black/50">{pl ? money(pl.unit_price) : ''}</p>
                  {bad && <p className="mt-1 text-xs text-amber-800">No hay suficientes unidades disponibles.</p>}
                  <div className="mt-2 inline-flex items-center rounded-full bg-white/70 p-0.5">
                    <button
                      type="button"
                      onClick={() => setQty(l.id, l.qty - 1)}
                      aria-label="Disminuir cantidad"
                      className="grid h-8 w-8 place-items-center rounded-full transition hover:bg-black/5 active:scale-90"
                    >
                      <Minus size={14} />
                    </button>
                    <span className="w-8 text-center text-sm font-medium tabular-nums">{l.qty}</span>
                    <button
                      type="button"
                      onClick={() => setQty(l.id, l.qty + 1)}
                      aria-label="Aumentar cantidad"
                      className="grid h-8 w-8 place-items-center rounded-full transition hover:bg-black/5 active:scale-90"
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <p className="font-display text-xl font-semibold text-army-800">{pl ? money(pl.line_total) : ''}</p>
                  <button
                    type="button"
                    onClick={() => remove(l.id)}
                    aria-label="Eliminar producto"
                    className="grid h-9 w-9 place-items-center rounded-full text-black/40 transition hover:bg-red-50 hover:text-red-700 active:scale-90"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            )
          })}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-sm">
            <Link href="/catalogo" className="text-army-700 underline-offset-4 hover:underline">
              ← Continuar comprando
            </Link>
            <button type="button" onClick={clear} className="text-black/45 underline-offset-4 hover:text-red-700 hover:underline">
              Vaciar carrito
            </button>
          </div>
        </section>

        <section className="glass-soft space-y-4 rounded-[28px] p-6">
          <h2 className="font-display text-3xl font-semibold text-army-950">Tus datos</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-army-700">Nombre</span>
              <input className="field" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-army-700">Teléfono</span>
              <input
                className="field"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                inputMode="tel"
                autoComplete="tel"
                placeholder="809 555 1234"
              />
            </label>
          </div>
          <div>
            <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-army-700">Forma de entrega</span>
            <div className="grid grid-cols-2 gap-2 rounded-full bg-black/5 p-1">
              {(
                [
                  ['pickup', 'Retiro en tienda'],
                  ['delivery', 'Envío a domicilio'],
                ] as const
              ).map(([v, label]) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setDelivery(v)}
                  className={`rounded-full py-2.5 text-sm transition ${
                    delivery === v ? 'bg-white font-medium text-army-900 shadow' : 'text-black/55'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {delivery === 'delivery' && (
            <label className="block animate-fade-in">
              <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-army-700">Dirección</span>
              <input
                className="field"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                autoComplete="street-address"
              />
            </label>
          )}
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-army-700">Notas (opcional)</span>
            <input className="field" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </label>
        </section>
      </div>

      <aside className="glass-soft space-y-5 rounded-[32px] p-6 lg:sticky lg:top-28">
        <h2 className="font-display text-3xl font-semibold text-army-950">Resumen</h2>

        <div>
          <p className="mb-2 flex items-center gap-2 text-sm font-medium text-army-900">
            <Tag size={15} /> ¿Tienes un código de cliente?
          </p>
          {applied ? (
            <div className="flex animate-fade-in items-center justify-between gap-3 rounded-2xl bg-army-100 px-4 py-3 text-sm text-army-900">
              <span>
                Descuento de cliente aplicado:{' '}
                <b>
                  {priced && priced.discount_percent > 0 ? `${priced.discount_percent}%` : ''}
                  {priced && priced.discount_percent > 0 && priced.discount_fixed > 0 ? ' + ' : ''}
                  {priced && priced.discount_fixed > 0 ? money(priced.discount_fixed) : ''}
                  {priced && priced.discount_percent <= 0 && priced.discount_fixed <= 0 ? 'código verificado' : ''}
                </b>
              </span>
              <button type="button" onClick={removeCode} aria-label="Quitar código" className="text-army-700 hover:text-red-700">
                <X size={16} />
              </button>
            </div>
          ) : (
            <div className="flex gap-2">
              <input
                className="field !py-2.5 uppercase tracking-wider"
                placeholder="Introduce tu código"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && applyCode()}
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
              />
              <button type="button" onClick={applyCode} disabled={!codeInput.trim() || pricing} className="btn-primary btn-sm shrink-0">
                Aplicar
              </button>
            </div>
          )}
          {codeMsg && <p className="mt-2 text-xs text-red-700">{codeMsg}</p>}
        </div>

        <dl className="space-y-2.5 border-t border-black/10 pt-4 text-sm">
          <div className="flex justify-between">
            <dt className="text-black/55">Subtotal</dt>
            <dd className="tabular-nums">{priced ? money(priced.subtotal) : '—'}</dd>
          </div>
          {priced && priced.discount_amount > 0 && (
            <div className="flex justify-between text-army-700">
              <dt>Descuento</dt>
              <dd className="tabular-nums">−{money(priced.discount_amount)}</dd>
            </div>
          )}
          <div className="flex justify-between">
            <dt className="text-black/55">Envío</dt>
            <dd className="tabular-nums">
              {priced ? (priced.shipping > 0 ? money(priced.shipping) : delivery === 'delivery' ? 'Por coordinar' : 'Gratis') : '—'}
            </dd>
          </div>
          <div className="flex items-baseline justify-between border-t border-black/10 pt-4">
            <dt className="font-medium">Total</dt>
            <dd className="font-display text-4xl font-semibold text-army-900 tabular-nums">
              {priced ? money(priced.total) : '—'}
            </dd>
          </div>
        </dl>

        {err && <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-800">{err}</p>}
        {hasIssues && (
          <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Algunos productos no tienen suficientes unidades. Ajusta las cantidades para continuar.
          </p>
        )}

        <button type="button" onClick={send} disabled={sending || pricing || !priced || hasIssues} className="btn-primary w-full !py-4">
          {sending ? 'Guardando pedido…' : 'Finalizar pedido por WhatsApp'}
        </button>
        <p className="text-center text-xs text-black/40">
          Guardamos tu pedido y se abre WhatsApp con el mensaje listo para enviar.
        </p>
      </aside>
    </div>
  )
}
