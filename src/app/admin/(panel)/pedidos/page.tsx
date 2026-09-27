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
              <tr className="border-b border-black/5">
                <th className={th}>#</th>
                <th className={th}>Cliente</th>
                <th className={th}>Origen</th>
                <th className={th}>Fecha</th>
                <th className={th}>Estado</th>
                <th className={`${th} text-right`}>Total</th>
              </tr>
            </thead>
            <tbody>
              {list.map((o) => (
                <tr key={o.id} onClick={() => openOrder(o)} className="cursor-pointer border-b border-white/[0.05] last:border-0 hover:bg-white/[0.02] transition">
                  <td className={`${td} font-medium`}>#{o.order_number}</td>
                  <td className={td}>
                    {o.customer_name}
                    {o.code_used && <span className="ml-2 text-xs text-army-700">({o.code_used})</span>}
                  </td>
                  <td className={td}>{o.source === 'catalog' ? 'Catálogo' : `POS · ${storeName(o.store_id)}`}</td>
                  <td className={`${td} text-black/50`}>{fmtDate(o.created_at)}</td>
                  <td className={td}>
                    <Badge tone={statusTone(o.status)}>{STATUS_LABEL[o.status]}</Badge>
                  </td>
                  <td className={`${td} text-right tabular-nums`}>{money(o.total)}</td>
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
            <>
              {open.customer_phone && (
                <a
                  className="btn-ghost btn-sm mr-auto"
                  target="_blank"
                  rel="noopener noreferrer"
                  href={waLink(open.customer_phone, `Hola ${open.customer_name}, te escribimos de Infinite Smells sobre tu pedido #${open.order_number}.`)}
                >
                  <MessageCircle size={14} /> WhatsApp al cliente
                </a>
              )}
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
                      className={n === 'cancelled' ? 'btn-danger btn-sm' : 'btn-primary btn-sm'}
                    >
                      {label}
                    </button>
                  )
                })}
            </>
          }
        >
          <div className="grid gap-6 sm:grid-cols-2">
            <div className="space-y-1.5 text-sm">
              <p>
                <Badge tone={statusTone(open.status)}>{STATUS_LABEL[open.status]}</Badge>{' '}
                <span className="text-black/45">{fmtDate(open.created_at)}</span>
              </p>
              <p className="pt-2 font-medium">{open.customer_name}</p>
              <p className="text-black/60">{open.customer_phone ?? 'Sin teléfono'}</p>
              <p className="text-black/60">{open.delivery_method === 'delivery' ? `Envío: ${open.address ?? ''}` : 'Retiro en tienda'}</p>
              {open.payment_method && (
                <p className="text-black/75">
                  <span className="font-medium text-army-900">Método de pago:</span> {open.payment_method}
                </p>
              )}
              {open.payment_reference && (
                <p className="text-black/75">
                  <span className="font-medium text-army-900">Referencia:</span>{' '}
                  <span className="font-mono text-xs bg-black/5 px-2 py-0.5 rounded">{open.payment_reference}</span>
                </p>
              )}
              {open.code_used && <p className="text-army-700 font-medium">Código / Colaborador: {open.code_used}</p>}
              {open.notes && <p className="rounded-xl bg-white/70 p-3 text-black/60 text-xs">{open.notes}</p>}

              {(() => {
                const rawUrl = open.receipt_url || open.notes?.match(/Comprobante:\s*(https?:\/\/[^\s\]·]+)/i)?.[1]
                const receiptUrl = rawUrl && rawUrl.startsWith('https://') ? rawUrl : null
                if (!receiptUrl) return null
                return (
                  <div className="mt-3 rounded-2xl border border-army-800/15 bg-sand-50/80 p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-army-900">
                        <Eye size={13} className="text-army-700" /> Comprobante Bancario
                      </span>
                      <a
                        href={receiptUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-army-700 hover:text-army-900 hover:underline"
                      >
                        Abrir completo <ExternalLink size={12} />
                      </a>
                    </div>
                    <a
                      href={receiptUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group relative block overflow-hidden rounded-xl border border-black/10 bg-white"
                      title="Clic para ver en tamaño completo"
                    >
                      <img
                        src={receiptUrl}
                        alt={`Comprobante pedido #${open.order_number}`}
                        className="max-h-56 w-full object-contain p-1 transition group-hover:scale-[1.02]"
                      />
                      <div className="absolute inset-0 flex items-center justify-center bg-black/25 opacity-0 transition group-hover:opacity-100">
                        <span className="rounded-full bg-white/95 px-3 py-1 text-xs font-semibold text-army-950 shadow">
                          Ver imagen original ↗
                        </span>
                      </div>
                    </a>
                  </div>
                )
              })()}

              <p className="text-xs text-black/40">
                {open.source === 'catalog' ? 'Pedido del catálogo' : 'Venta en punto de venta'} · {storeName(open.store_id)}
              </p>
            </div>
            <div>
              <ul className="space-y-2 text-sm">
                {(open.order_items ?? []).map((i) => (
                  <li key={i.id} className="flex justify-between gap-3">
                    <span>
                      {i.quantity} × {i.product_name}
                    </span>
                    <span className="tabular-nums">{money(i.quantity * Number(i.unit_price))}</span>
                  </li>
                ))}
              </ul>
              <dl className="mt-4 space-y-1.5 border-t border-black/10 pt-3 text-sm">
                <div className="flex justify-between">
                  <dt className="text-black/50">Subtotal</dt>
                  <dd className="tabular-nums">{money(open.subtotal)}</dd>
                </div>
                {Number(open.discount_amount) > 0 && (
                  <div className="flex justify-between text-army-700">
                    <dt>
                      Descuento{Number(open.discount_percent) > 0 ? ` (${open.discount_percent}%)` : ''}
                    </dt>
                    <dd className="tabular-nums">−{money(open.discount_amount)}</dd>
                  </div>
                )}
                {Number(open.shipping) > 0 && (
                  <div className="flex justify-between">
                    <dt className="text-black/50">Envío</dt>
                    <dd className="tabular-nums">{money(open.shipping)}</dd>
                  </div>
                )}
                <div className="flex justify-between pt-1 font-display text-2xl font-semibold">
                  <dt>Total</dt>
                  <dd className="tabular-nums">{money(open.total)}</dd>
                </div>
              </dl>
            </div>
          </div>

          {open.status === 'pending' && open.source === 'catalog' && (
            <div className="mt-6 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">
              <p>Al confirmar el pedido se descuenta el inventario del punto de venta elegido.</p>
              <label className="mt-2 flex items-center gap-2">
                Despachar desde
                <select className="field !w-auto !py-1.5" value={fulfill} onChange={(e) => setFulfill(e.target.value)}>
                  {myStores.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}

          {(hist.data ?? []).length > 0 && (
            <div className="mt-6">
              <p className="mb-2 text-xs font-medium uppercase tracking-wider text-black/45">Historial</p>
              <ul className="space-y-1 text-sm text-black/60">
                {(hist.data ?? []).map((h) => (
                  <li key={h.id}>
                    {STATUS_LABEL[h.status]} · {fmtDate(h.created_at)}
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
