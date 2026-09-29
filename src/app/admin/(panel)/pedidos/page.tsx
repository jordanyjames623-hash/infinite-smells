'use client'

import { useEffect, useMemo, useState } from 'react'
import { ExternalLink, Eye, MessageCircle } from 'lucide-react'
import { useAdmin } from '@/components/admin/AdminContext'
import { Badge, Loading, Modal, PageTitle, statusTone, th, td } from '@/components/admin/ui'
import { errMsg, rows, useLoad } from '@/components/admin/hooks'
import { fmtDate, money, waLink } from '@/lib/format'
import { NEXT_STATUS, STATUS_LABEL, STATUS_ORDER, type Order, type OrderStatus } from '@/lib/types'

interface Hist {
  id: number
  status: OrderStatus
  created_at: string
}

export default function PedidosPage() {
  const { supabase, isManager, stores, myStores, toast } = useAdmin()
  const [status, setStatus] = useState('')
  const [source, setSource] = useState('')
  const [store, setStore] = useState('')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<Order | null>(null)
  const [fulfill, setFulfill] = useState('')
  const [busy, setBusy] = useState(false)

  const data = useLoad(
    () => rows<Order>(supabase.from('orders').select('*, order_items(*)').order('created_at', { ascending: false }).limit(300)),
    [],
  )
  const hist = useLoad(
    async () => (open ? rows<Hist>(supabase.from('order_status_history').select('id,status,created_at').eq('order_id', open.id).order('created_at')) : []),
    [open?.id],
  )

  // Sincronización en vivo: cualquier cambio en pedidos desde otro dispositivo recarga la lista
  useEffect(() => {
    const ch = supabase
      .channel('orders-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => data.reload())
      .subscribe()
    return () => {
      supabase.removeChannel(ch)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Mantener el detalle abierto al día
  useEffect(() => {
    if (open && data.data) {
      const fresh = data.data.find((o) => o.id === open.id)
      if (fresh && fresh.status !== open.status) setOpen(fresh)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.data])

  const list = useMemo(() => {
    const t = q.trim().toLowerCase()
    return (data.data ?? []).filter((o) => {
      // Pedidos es para el catálogo y ventas de productos, no para gastos ni cotizaciones
      if (o.notes?.includes('[GASTO:')) return false
      if (o.notes?.includes('[COTIZACION:')) return false
      if (status && o.status !== status) return false
      if (source && o.source !== source) return false
      if (store && o.store_id !== store) return false
      if (!t) return true
      return [String(o.order_number), o.customer_name, o.customer_phone ?? '', o.code_used ?? ''].some((s) => s.toLowerCase().includes(t))
    })
  }, [data.data, status, source, store, q])

  const storeName = (id: string) => stores.find((s) => s.id === id)?.name ?? '—'

  function openOrder(o: Order) {
    setOpen(o)
    setFulfill(o.store_id)
  }

  async function change(o: Order, next: OrderStatus) {
    setBusy(true)

    // Si se confirma un pedido con colaborador, registrar comisión y sanar descuento en Supabase
    if (next === 'confirmed') {
      const { data: collabRes, error: collabErr } = await supabase.rpc('confirm_collaborator_order', {
        p_order_id: o.id,
      })
      if (collabErr) {
        setBusy(false)
        return toast('Error al procesar comisión: ' + collabErr.message, 'err')
      }
      if (collabRes && !collabRes.ok) {
        setBusy(false)
        return toast('Aviso colaborador: ' + collabRes.error, 'err')
      }
    }

    const { error } = await supabase.rpc('set_order_status', {
      p_order: o.id,
      p_status: next,
      p_fulfill_store: next === 'confirmed' && fulfill && fulfill !== o.store_id ? fulfill : null,
    })
    setBusy(false)
    if (error) return toast(errMsg(error), 'err')
    toast(`Pedido #${o.order_number}: ${STATUS_LABEL[next]}`)
    data.reload()
    hist.reload()
    setOpen({ ...o, status: next })
  }

  return (
    <>
      <PageTitle title="Pedidos" sub="Catálogo público y puntos de venta, sincronizados en vivo" />

      <div className="card mb-5 grid gap-3 p-4 sm:grid-cols-4">
        <input className="field !py-2" placeholder="Buscar #, cliente, teléfono, código…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="field !py-2" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Todos los estados</option>
          {STATUS_ORDER.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        <select className="field !py-2" value={source} onChange={(e) => setSource(e.target.value)}>
          <option value="">Catálogo y punto de venta</option>
          <option value="catalog">Solo catálogo</option>
          <option value="pos">Solo punto de venta</option>
        </select>
        <select className="field !py-2" value={store} onChange={(e) => setStore(e.target.value)}>
          <option value="">Todos los puntos de venta</option>
          {stores.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>

      {data.loading && !data.data ? (
        <Loading error={data.error} />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-white/10 bg-white/[0.02]">
                <th className={`${th} text-center w-20`}>#</th>
                <th className={`${th} text-left`}>Cliente</th>
                <th className={`${th} text-center w-36`}>Origen</th>
                <th className={`${th} text-center whitespace-nowrap px-4`}>Fecha</th>
                <th className={`${th} text-center w-32`}>Estado</th>
                <th className={`${th} text-right w-36`}>Total</th>
              </tr>
            </thead>
            <tbody>
              {list.map((o) => (
                <tr key={o.id} onClick={() => openOrder(o)} className="cursor-pointer border-b border-white/5 last:border-0 hover:bg-white/[0.02] transition">
                  <td className={`${td} text-center`}>
                    <span className="font-mono text-xs font-semibold text-sand-100 bg-white/[0.04] px-2 py-0.5 rounded-lg border border-white/5 inline-block">
                      #{o.order_number}
                    </span>
                  </td>
                  <td className={td}>
                    <span className="font-semibold text-sand-50">{o.customer_name}</span>
                    {o.code_used && <span className="ml-2 text-xs text-emerald-400 font-mono">({o.code_used})</span>}
                  </td>
                  <td className={`${td} text-center`}>
                    <span className="inline-flex items-center justify-center rounded-full bg-white/[0.04] border border-white/10 px-2.5 py-0.5 text-[11px] font-medium text-sand-100">
                      {o.source === 'catalog' ? 'Catálogo' : `POS · ${storeName(o.store_id)}`}
                    </span>
                  </td>
                  <td className={`${td} text-center text-xs text-sand-200/70 font-mono whitespace-nowrap`}>
                    {fmtDate(o.created_at)}
                  </td>
                  <td className={`${td} text-center`}>
                    <div className="flex justify-center">
                      <Badge tone={statusTone(o.status)}>{STATUS_LABEL[o.status]}</Badge>
                    </div>
                  </td>
                  <td className={`${td} text-right tabular-nums font-mono font-bold text-emerald-400 text-sm`}>
                    {money(o.total)}
                  </td>
                </tr>
              ))}
              {list.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-black/40">
                    No hay pedidos con estos filtros
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {open && (
        <Modal
          title={`Pedido #${open.order_number}`}
          onClose={() => setOpen(null)}
          wide
          footer={
            <div className="flex flex-wrap items-center justify-between w-full gap-2.5">
              {open.customer_phone ? (
                <a
                  className="rounded-full border border-white/15 bg-white/5 hover:bg-white/10 text-sand-100 px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 transition"
                  target="_blank"
                  rel="noopener noreferrer"
                  href={waLink(open.customer_phone, `Hola ${open.customer_name}, te escribimos de Infinite Smells sobre tu pedido #${open.order_number}.`)}
                >
                  <MessageCircle size={14} className="text-emerald-400" /> <span>WhatsApp al cliente</span>
                </a>
              ) : <div />}

              <div className="flex flex-wrap items-center gap-2">
                {NEXT_STATUS[open.status]
                  .filter((n) => n !== 'cancelled' || open.status === 'pending' || isManager)
                  .map((n) => {
                    const isCollab = open.notes?.includes('[Colaborador:') || false
                    let label = `Marcar ${STATUS_LABEL[n].toLowerCase()}`
                    if (n === 'cancelled') label = 'Cancelar pedido'
                    else if (n === 'confirmed' && isCollab) label = 'Confirmar venta de colaborador'
                    else if (n === 'confirmed') label = 'Confirmar pedido'

                    return (
                      <button
                        key={n}
                        type="button"
                        disabled={busy}
                        onClick={() => change(open, n)}
                        className={
                          n === 'cancelled'
                            ? 'rounded-full border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 transition cursor-pointer'
                            : 'btn-primary btn-sm inline-flex items-center gap-1.5 shadow-lift'
                        }
                      >
                        {label}
                      </button>
                    )
                  })}
              </div>
            </div>
          }
        >
          <div className="grid gap-6 sm:grid-cols-2 text-sand-100">
            <div className="space-y-2 text-xs">
              <div className="flex items-center gap-2">
                <Badge tone={statusTone(open.status)}>{STATUS_LABEL[open.status]}</Badge>
                <span className="text-sand-200/50 font-mono text-[11px]">{fmtDate(open.created_at)}</span>
              </div>
              <p className="pt-2 font-display text-lg font-bold text-sand-50">{open.customer_name}</p>
              <p className="text-sand-200/80 font-mono">{open.customer_phone ?? 'Sin teléfono'}</p>
              <p className="text-sand-200/80">{open.delivery_method === 'delivery' ? `Envío: ${open.address ?? ''}` : 'Retiro en tienda'}</p>
              {open.payment_method && (
                <p className="text-sand-100">
                  <span className="font-semibold text-sand-50">Método de pago:</span> {open.payment_method}
                </p>
              )}
              {open.payment_reference && (
                <p className="text-sand-100">
                  <span className="font-semibold text-sand-50">Referencia:</span>{' '}
                  <span className="font-mono text-xs bg-white/10 px-2 py-0.5 rounded text-emerald-300 font-bold">{open.payment_reference}</span>
                </p>
              )}
              {open.code_used && <p className="text-emerald-400 font-mono font-semibold">Código / Colaborador: {open.code_used}</p>}
              {open.notes && (
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-sand-200/80 text-xs font-mono">
                  {open.notes}
                </div>
              )}

              {(() => {
                const rawUrl = open.receipt_url || open.notes?.match(/Comprobante:\s*(https?:\/\/[^\s\]·]+)/i)?.[1]
                const receiptUrl = rawUrl && rawUrl.startsWith('https://') ? rawUrl : null
                if (!receiptUrl) return null
                return (
                  <div className="mt-3 rounded-2xl border border-white/10 bg-white/[0.02] p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-sand-50">
                        <Eye size={13} className="text-emerald-400" /> Comprobante Bancario
                      </span>
                      <a
                        href={receiptUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400 hover:text-emerald-300 hover:underline"
                      >
                        Abrir completo <ExternalLink size={12} />
                      </a>
                    </div>
                    <a
                      href={receiptUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group relative block overflow-hidden rounded-xl border border-white/10 bg-black/40"
                      title="Clic para ver en tamaño completo"
                    >
                      <img
                        src={receiptUrl}
                        alt={`Comprobante pedido #${open.order_number}`}
                        className="max-h-56 w-full object-contain p-1 transition group-hover:scale-[1.02]"
                      />
                      <div className="absolute inset-0 flex items-center justify-center bg-black/35 opacity-0 transition group-hover:opacity-100">
                        <span className="rounded-full bg-white/95 px-3 py-1 text-xs font-semibold text-army-950 shadow">
                          Ver imagen original ↗
                        </span>
                      </div>
                    </a>
                  </div>
                )
              })()}

              <p className="text-xs text-sand-200/40 pt-1">
                {open.source === 'catalog' ? 'Pedido del catálogo' : 'Venta en punto de venta'} · {storeName(open.store_id)}
              </p>
            </div>

            <div>
              <ul className="space-y-2 text-xs rounded-2xl border border-white/10 bg-black/30 p-3">
                {(open.order_items ?? []).map((i) => (
                  <li key={i.id} className="flex justify-between items-center gap-3 py-1 border-b border-white/5 last:border-0">
                    <span className="font-medium text-sand-50">
                      {i.quantity} × {i.product_name}
                    </span>
                    <span className="tabular-nums font-mono font-bold text-sand-100">{money(i.quantity * Number(i.unit_price))}</span>
                  </li>
                ))}
              </ul>
              <dl className="mt-4 space-y-1.5 border-t border-white/10 pt-3 text-xs">
                <div className="flex justify-between text-sand-200/70">
                  <dt>Subtotal</dt>
                  <dd className="tabular-nums font-mono text-sand-100">{money(open.subtotal)}</dd>
                </div>
                {Number(open.discount_amount) > 0 && (
                  <div className="flex justify-between text-amber-300 font-semibold">
                    <dt>
                      Descuento{Number(open.discount_percent) > 0 ? ` (${open.discount_percent}%)` : ''}
                    </dt>
                    <dd className="tabular-nums font-mono">−{money(open.discount_amount)}</dd>
                  </div>
                )}
                {Number(open.shipping) > 0 && (
                  <div className="flex justify-between text-sand-200/70">
                    <dt>Envío</dt>
                    <dd className="tabular-nums font-mono text-sand-100">{money(open.shipping)}</dd>
                  </div>
                )}
                <div className="flex justify-between items-center pt-2 border-t border-white/10 font-bold text-sand-50">
                  <dt className="text-sm">TOTAL</dt>
                  <dd className="tabular-nums font-mono font-extrabold text-xl text-emerald-400">{money(open.total)}</dd>
                </div>
              </dl>
            </div>
          </div>

          {open.status === 'pending' && open.source === 'catalog' && (
            <div className="mt-6 rounded-2xl border border-amber-500/30 bg-amber-950/25 p-4 text-xs text-amber-200 backdrop-blur-xl">
              <p className="font-medium text-amber-300/90 leading-relaxed">
                Al confirmar el pedido se descuenta el inventario del punto de venta elegido.
              </p>
              <label className="mt-2.5 flex flex-wrap items-center gap-2.5 text-xs text-sand-200/80">
                <span className="font-semibold text-sand-50">Despachar desde:</span>
                <select
                  className="rounded-xl border border-white/15 bg-white/[0.06] text-sand-50 px-3 py-1.5 text-xs outline-none focus:border-amber-500/50 cursor-pointer"
                  value={fulfill}
                  onChange={(e) => setFulfill(e.target.value)}
                >
                  {myStores.map((s) => (
                    <option key={s.id} value={s.id} className="bg-[#07130b] text-sand-50">
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}

          {(hist.data ?? []).length > 0 && (
            <div className="mt-6 rounded-2xl border border-white/10 bg-white/[0.02] p-3.5">
              <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-sand-200/50">Historial del Pedido</p>
              <ul className="space-y-1.5 text-xs text-sand-200/70">
                {(hist.data ?? []).map((h) => (
                  <li key={h.id} className="flex items-center justify-between border-b border-white/5 pb-1 last:border-0">
                    <span className="font-medium text-sand-100">{STATUS_LABEL[h.status]}</span>
                    <span className="font-mono text-[11px] text-sand-200/50">{fmtDate(h.created_at)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Modal>
      )}
    </>
  )
}
