'use client'

import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, MessageCircle, Tag } from 'lucide-react'
import { useAdmin } from '@/components/admin/AdminContext'
import { Badge, Loading, Modal, PageTitle, statusTone, th, td } from '@/components/admin/ui'
import { errMsg, rows, run, useLoad } from '@/components/admin/hooks'
import { fmtDate, money, waLink } from '@/lib/format'
import { NEXT_STATUS, STATUS_LABEL, STATUS_ORDER, type Order, type OrderStatus } from '@/lib/types'

interface Hist {
  id: number
  status: OrderStatus
  created_at: string
}

interface CollabRecord {
  id: string
  name: string
  code: string | null
  discount_percent: number | null
  commission_percent: number | null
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
  const collabs = useLoad(
    () => rows<CollabRecord>(supabase.from('collaborators').select('id,name,code,discount_percent,commission_percent')),
    [],
  )

  useEffect(() => {
    const ch = supabase
      .channel('orders-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => data.reload())
      .subscribe()
    return () => {
      supabase.removeChannel(ch)
    }
  }, [])

  useEffect(() => {
    if (open && data.data) {
      const fresh = data.data.find((o) => o.id === open.id)
      if (fresh && fresh.status !== open.status) setOpen(fresh)
    }
  }, [data.data])

  const list = useMemo(() => {
    const t = q.trim().toLowerCase()
    return (data.data ?? []).filter((o) => {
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

  // Detectar si el pedido actual pertenece a un colaborador
  const collabOrder = useMemo(() => {
    if (!open) return null
    const listCollabs = collabs.data ?? []
    if (open.code_used) {
      const byCode = listCollabs.find((c) => c.code && c.code.toUpperCase() === open.code_used?.toUpperCase())
      if (byCode) return byCode
    }
    if (open.notes && open.notes.includes('ID:')) {
      const match = open.notes.match(/ID:([a-f0-9-]+)/i)
      if (match?.[1]) {
        const byId = listCollabs.find((c) => c.id === match[1])
        if (byId) return byId
      }
    }
    return null
  }, [open, collabs.data])

  async function change(o: Order, next: OrderStatus) {
    setBusy(true)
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

  // Confirmar Venta de Colaborador y Acreditar Comisión
  async function confirmCollaboratorOrder(o: Order, c: CollabRecord) {
    if (!confirm(`¿Confirmar venta y acreditar comisión al colaborador ${c.name}?`)) return
    setBusy(true)
    try {
      const commPct = Number(c.commission_percent ?? c.discount_percent ?? 10)
      const itemsList = o.order_items ?? []
      let totalCommCalculated = 0

      if (itemsList.length > 0) {
        for (const item of itemsList) {
          const qty = item.quantity || 1
          const unitPrice = Number(item.unit_price) || 0
          const totalAmt = qty * unitPrice
          const commPerUnit = Math.round((unitPrice * commPct) / 100)
          const totalComm = qty * commPerUnit
          totalCommCalculated += totalComm

          await run(
            supabase.from('collaborator_sales').insert({
              collaborator_id: c.id,
              product_id: item.product_id,
              quantity: qty,
              unit_price: unitPrice,
              total_amount: totalAmt,
              commission_per_unit: commPerUnit,
              total_commission: totalComm,
              notes: `Pedido web #${o.order_number} (Código: ${c.code || 'Colab'})`,
            })
          )
        }
      } else {
        const totalAmt = Number(o.subtotal || o.total || 0)
        totalCommCalculated = Math.round((totalAmt * commPct) / 100)
        await run(
          supabase.from('collaborator_sales').insert({
            collaborator_id: c.id,
            product_id: null,
            quantity: 1,
            unit_price: totalAmt,
            total_amount: totalAmt,
            commission_per_unit: totalCommCalculated,
            total_commission: totalCommCalculated,
            notes: `Pedido web #${o.order_number} (Código: ${c.code || 'Colab'})`,
          })
        )
      }

      // Marcar el pedido como confirmado
      const { error } = await supabase.rpc('set_order_status', {
        p_order: o.id,
        p_status: 'confirmed',
        p_fulfill_store: fulfill && fulfill !== o.store_id ? fulfill : null,
      })
      if (error) throw error

      toast(`¡Venta confirmada! ${money(totalCommCalculated)} acreditados a ${c.name}`)
      data.reload()
      hist.reload()
      setOpen({ ...o, status: 'confirmed' })
    } catch (e: unknown) {
      toast(errMsg(e), 'err')
    } finally {
      setBusy(false)
    }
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
                <tr key={o.id} onClick={() => openOrder(o)} className="cursor-pointer border-b border-black/5 last:border-0 hover:bg-white/70">
                  <td className={`${td} font-medium`}>#{o.order_number}</td>
                  <td className={td}>
                    {o.customer_name}
                    {o.code_used && (
                      <span className="ml-2 inline-flex items-center gap-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                        <Tag size={10} /> {o.code_used}
                      </span>
                    )}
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
                .map((n) => (
                  <button
                    key={n}
                    type="button"
                    disabled={busy}
                    onClick={() => change(open, n)}
                    className={n === 'cancelled' ? 'btn-danger btn-sm' : 'btn-primary btn-sm'}
                  >
                    {n === 'cancelled' ? 'Cancelar pedido' : `Marcar ${STATUS_LABEL[n].toLowerCase()}`}
                  </button>
                ))}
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
              {open.payment_method && <p className="text-black/60">Pago: {open.payment_method}</p>}
              {open.code_used && <p className="text-emerald-800 font-medium">Código aplicado: {open.code_used}</p>}
              {open.notes && <p className="rounded-xl bg-white/70 p-3 text-black/60">{open.notes}</p>}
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

          {/* BANNER Y BOTÓN DE CONFIRMACIÓN DE COLABORADOR */}
          {collabOrder && (
            <div className="mt-6 rounded-2xl border border-emerald-300 bg-emerald-50/70 p-4 text-emerald-950">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                    Venta Asignada a Colaborador
                  </span>
                  <p className="font-display text-xl font-bold text-emerald-950">
                    {collabOrder.name}{' '}
                    <span className="text-sm font-mono font-medium text-emerald-800">
                      ({collabOrder.code || 'Sin código'})
                    </span>
                  </p>
                  <p className="text-xs text-emerald-900/70 mt-0.5">
                    Comisión fijada:{' '}
                    <strong>
                      {collabOrder.commission_percent ?? collabOrder.discount_percent ?? 10}%
                    </strong>{' '}
                    · Comisión estimada:{' '}
                    <strong className="text-emerald-950 font-mono text-sm">
                      {money(
                        Math.round(
                          (Number(open.subtotal || open.total || 0) *
                            Number(collabOrder.commission_percent ?? collabOrder.discount_percent ?? 10)) /
                            100
                        )
                      )}
                    </strong>
                  </p>
                </div>
                {open.status === 'pending' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => confirmCollaboratorOrder(open, collabOrder)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-emerald-800 transition active:scale-95 shrink-0"
                  >
                    <CheckCircle2 size={16} /> Confirmar venta de colaborador
                  </button>
                )}
              </div>
            </div>
          )}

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
