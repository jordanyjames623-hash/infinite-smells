'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  Clock,
  Package,
  Truck,
  CheckCircle2,
  XCircle,
  ExternalLink,
  Eye,
  MessageCircle,
  Loader2,
  Copy,
  Check,
} from 'lucide-react'
import { useAdmin } from '@/components/admin/AdminContext'
import { Badge, Loading, Modal, PageTitle, statusTone, th, td } from '@/components/admin/ui'
import { errMsg, rows, useLoad } from '@/components/admin/hooks'
import { fmtDate, money, waLink } from '@/lib/format'
import { STATUS_LABEL, STATUS_ORDER, type Order, type OrderStatus } from '@/lib/types'
import { updateOrderStatusAction } from '@/actions/orders'
import { buildOrderStatusUpdateMessage } from '@/lib/whatsapp'

interface Hist {
  id: number
  status: OrderStatus
  created_at: string
}

// Configuración de las 5 opciones de estado del pedido
const FIVE_STATUS_CONFIG = [
  {
    key: 'pending' as OrderStatus,
    label: 'Pendiente',
    desc: 'Recibido del catálogo',
    icon: Clock,
    activeCls: 'bg-amber-500/20 text-amber-300 border-amber-500/50 shadow-[0_0_15px_rgba(245,158,11,0.25)] ring-1 ring-amber-400/40',
    hoverCls: 'hover:bg-amber-500/10 hover:border-amber-500/30 text-sand-200/80',
    badgeCls: 'bg-amber-400 text-black',
  },
  {
    key: 'preparing' as OrderStatus,
    label: 'Preparando',
    desc: 'Empacando en tienda',
    icon: Package,
    activeCls: 'bg-purple-500/20 text-purple-300 border-purple-500/50 shadow-[0_0_15px_rgba(168,85,247,0.25)] ring-1 ring-purple-400/40',
    hoverCls: 'hover:bg-purple-500/10 hover:border-purple-500/30 text-sand-200/80',
    badgeCls: 'bg-purple-400 text-black',
  },
  {
    key: 'shipped' as OrderStatus,
    label: 'Enviado',
    desc: 'En ruta con delivery',
    icon: Truck,
    activeCls: 'bg-sky-500/20 text-sky-300 border-sky-500/50 shadow-[0_0_15px_rgba(14,165,233,0.25)] ring-1 ring-sky-400/40',
    hoverCls: 'hover:bg-sky-500/10 hover:border-sky-500/30 text-sand-200/80',
    badgeCls: 'bg-sky-400 text-black',
  },
  {
    key: 'delivered' as OrderStatus,
    label: 'Entregado',
    desc: 'Entregado al cliente',
    icon: CheckCircle2,
    activeCls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50 shadow-[0_0_15px_rgba(16,185,129,0.25)] ring-1 ring-emerald-400/40',
    hoverCls: 'hover:bg-emerald-500/10 hover:border-emerald-500/30 text-sand-200/80',
    badgeCls: 'bg-emerald-400 text-black',
  },
  {
    key: 'cancelled' as OrderStatus,
    label: 'Cancelado',
    desc: 'Venta anulada',
    icon: XCircle,
    activeCls: 'bg-rose-500/20 text-rose-300 border-rose-500/50 shadow-[0_0_15px_rgba(244,63,94,0.25)] ring-1 ring-rose-400/40',
    hoverCls: 'hover:bg-rose-500/10 hover:border-rose-500/30 text-sand-200/80',
    badgeCls: 'bg-rose-400 text-black',
  },
]

export default function PedidosPage() {
  const { supabase, stores, myStores, toast, companyId, company } = useAdmin()
  const [status, setStatus] = useState('')
  const [source, setSource] = useState('')
  const [store, setStore] = useState('')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<Order | null>(null)
  const [fulfill, setFulfill] = useState('')
  const [busy, setBusy] = useState(false)
  const [targetLoadingStatus, setTargetLoadingStatus] = useState<OrderStatus | null>(null)
  const [notifyModal, setNotifyModal] = useState<{
    order: Order
    nextStatus: OrderStatus
    message: string
    waUrl: string
  } | null>(null)
  const [copied, setCopied] = useState(false)

  const data = useLoad(
    () => {
      let q = supabase.from('orders').select('*, order_items(*)').order('created_at', { ascending: false }).limit(300)
      if (companyId) {
        if (companyId === 'c0000000-0000-0000-0000-000000000001') {
          q = q.or(`company_id.eq.${companyId},company_id.is.null`)
        } else {
          q = q.eq('company_id', companyId)
        }
      }
      return rows<Order>(q)
    },
    [companyId],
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
    if (o.status === next) return
    setBusy(true)
    setTargetLoadingStatus(next)

    // Si se pasa de pendiente a preparando, enviado o entregado y tiene colaborador, acreditar comisión
    if (next !== 'pending' && next !== 'cancelled' && o.status === 'pending') {
      try {
        await supabase.rpc('confirm_collaborator_order', {
          p_order_id: o.id,
        })
      } catch (err) {
        console.warn('Aviso confirm_collaborator_order:', err)
      }
    }

    const effectiveFulfill = fulfill && fulfill !== o.store_id ? fulfill : o.store_id

    const res = await updateOrderStatusAction({
      orderId: o.id,
      nextStatus: next,
      fulfillStoreId: effectiveFulfill,
    })

    if (!res.success) {
      // Fallback directo a supabase.rpc del cliente
      const { error: rpcErr } = await supabase.rpc('set_order_status', {
        p_order: o.id,
        p_status: next,
        p_fulfill_store: effectiveFulfill !== o.store_id ? effectiveFulfill : null,
      })
      if (rpcErr) {
        setBusy(false)
        setTargetLoadingStatus(null)
        return toast(res.error || errMsg(rpcErr), 'err')
      }
      // La acción del servidor no corrió (fallback directo): si se canceló un pedido
      // que tenía stock descontado, devolverlo aquí (la RPC directa no lo devuelve).
      if (next === 'cancelled' && o.status !== 'pending' && o.status !== 'cancelled') {
        for (const item of o.order_items || []) {
          if (!item.product_id) continue
          try {
            await supabase.rpc('adjust_inventory', {
              p_product: item.product_id,
              p_store: o.store_id,
              p_delta: Math.abs(Number(item.quantity) || 1),
              p_reason: 'return',
              p_note: `Cancelación/Devolución Pedido #${o.order_number}`,
            })
          } catch (err) {
            console.warn('Aviso restaurando inventario en cliente:', err)
          }
        }
      }
    }

    setBusy(false)
    setTargetLoadingStatus(null)
    toast(`Pedido #${o.order_number} cambiado a: ${STATUS_LABEL[next]}`)
    data.reload()
    hist.reload()
    const updatedOrder: Order = { ...o, status: next }
    setOpen(updatedOrder)

    // Si el pedido tiene teléfono del cliente, generar y desplegar notificación de WhatsApp
    const phone = o.customer_phone || o.whatsapp_number
    if (phone) {
      const msg = buildOrderStatusUpdateMessage({
        business: company?.name || 'Infinite Smells',
        orderNumber: o.order_number,
        customerName: o.customer_name,
        status: next,
        deliveryMethod: o.delivery_method,
        deliveryAddress: o.address,
        total: Number(o.total),
        items: (o.order_items || []).map((i) => ({
          product_name: i.product_name,
          quantity: i.quantity,
        })),
      })
      const url = waLink(phone, msg)

      // Intentar abrir WhatsApp automáticamente
      try {
        window.open(url, '_blank')
      } catch (e) {
        console.warn('Aviso al abrir WhatsApp:', e)
      }

      setNotifyModal({
        order: updatedOrder,
        nextStatus: next,
        message: msg,
        waUrl: url,
      })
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
                <button
                  type="button"
                  onClick={() => {
                    const msg = buildOrderStatusUpdateMessage({
                      business: company?.name || 'Infinite Smells',
                      orderNumber: open.order_number,
                      customerName: open.customer_name,
                      status: open.status,
                      deliveryMethod: open.delivery_method,
                      deliveryAddress: open.address,
                      total: Number(open.total),
                      items: (open.order_items || []).map((i) => ({
                        product_name: i.product_name,
                        quantity: i.quantity,
                      })),
                    })
                    const url = waLink(open.customer_phone!, msg)
                    window.open(url, '_blank')
                    setNotifyModal({
                      order: open,
                      nextStatus: open.status,
                      message: msg,
                      waUrl: url,
                    })
                  }}
                  className="rounded-full border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer shadow-sm"
                >
                  <MessageCircle size={14} className="text-emerald-400" />
                  <span>Notificar estado por WhatsApp</span>
                </button>
              ) : <div />}

              <div className="flex flex-wrap items-center gap-2">
                {/* Botón rápido secuencial */}
                {(open.status === 'pending' || open.status === 'confirmed') && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => change(open, 'preparing')}
                    className="btn-primary btn-sm inline-flex items-center gap-1.5 shadow-lift"
                  >
                    {busy && targetLoadingStatus === 'preparing' ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <Package size={14} />
                    )}
                    <span>Pasar a Preparando</span>
                  </button>
                )}

                {open.status === 'preparing' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => change(open, 'shipped')}
                    className="btn-primary btn-sm inline-flex items-center gap-1.5 shadow-lift"
                  >
                    {busy && targetLoadingStatus === 'shipped' ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <Truck size={14} />
                    )}
                    <span>Marcar como Enviado</span>
                  </button>
                )}

                {open.status === 'shipped' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => change(open, 'delivered')}
                    className="btn-primary btn-sm inline-flex items-center gap-1.5 shadow-lift"
                  >
                    {busy && targetLoadingStatus === 'delivered' ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <CheckCircle2 size={14} />
                    )}
                    <span>Marcar como Entregado</span>
                  </button>
                )}

                {open.status !== 'cancelled' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => change(open, 'cancelled')}
                    className="rounded-full border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 transition cursor-pointer inline-flex items-center gap-1.5"
                  >
                    {busy && targetLoadingStatus === 'cancelled' ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <XCircle size={13} />
                    )}
                    <span>Cancelar pedido</span>
                  </button>
                )}

                {open.status === 'cancelled' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => change(open, 'pending')}
                    className="rounded-full border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-500/20 transition cursor-pointer inline-flex items-center gap-1.5"
                  >
                    {busy && targetLoadingStatus === 'pending' ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Clock size={13} />
                    )}
                    <span>Reactivar a Pendiente</span>
                  </button>
                )}
              </div>
            </div>
          }
        >
          {/* BARRA DE LAS 5 OPCIONES DE ESTADO DEL PEDIDO */}
          <div className="mb-6 rounded-2xl border border-white/10 bg-white/[0.02] p-3.5 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-sand-200/70">
                  Estado del Pedido (5 opciones)
                </span>
                <span className="text-sand-200/40 text-xs">·</span>
                <span className="text-xs text-sand-200/60">
                  Haz clic en cualquier opción para cambiar el estado
                </span>
              </div>
              <span className="font-mono text-xs text-sand-200/50">
                {fmtDate(open.created_at)}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 sm:gap-2.5">
              {FIVE_STATUS_CONFIG.map((item) => {
                const Icon = item.icon
                const isCurrent =
                  open.status === item.key || (item.key === 'preparing' && open.status === 'confirmed')
                const isItemLoading = busy && targetLoadingStatus === item.key

                return (
                  <button
                    key={item.key}
                    type="button"
                    disabled={busy || isCurrent}
                    onClick={() => change(open, item.key)}
                    className={`relative flex flex-col items-center justify-center p-3 rounded-xl border transition-all text-center ${
                      isCurrent
                        ? `${item.activeCls} font-bold scale-[1.02] cursor-default`
                        : `border-white/10 bg-white/[0.03] ${item.hoverCls} hover:scale-[1.02] cursor-pointer`
                    }`}
                  >
                    {isCurrent && (
                      <span className={`absolute -top-2 px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase tracking-wider ${item.badgeCls} shadow-sm`}>
                        Actual
                      </span>
                    )}
                    {isItemLoading ? (
                      <Loader2 size={18} className="animate-spin mb-1.5 text-sand-100" />
                    ) : (
                      <Icon size={18} className={isCurrent ? 'mb-1.5' : 'mb-1.5 text-sand-200/50'} />
                    )}
                    <span className="text-xs font-semibold">{item.label}</span>
                    <span className="text-[10px] text-sand-200/50 mt-0.5 hidden sm:block">{item.desc}</span>
                  </button>
                )
              })}
            </div>
          </div>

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
                Al pasar el pedido a <strong>Preparando</strong> (o Enviado / Entregado) se descuenta automáticamente el inventario del punto de venta elegido.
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

      {notifyModal && (
        <Modal
          title={`Notificar Cliente · Pedido #${notifyModal.order.order_number}`}
          onClose={() => setNotifyModal(null)}
          footer={
            <div className="flex flex-wrap items-center justify-between w-full gap-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(notifyModal.message)
                  setCopied(true)
                  setTimeout(() => setCopied(false), 2000)
                }}
                className="rounded-full border border-white/15 bg-white/5 hover:bg-white/10 px-4 py-2 text-xs font-medium text-sand-200 transition inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copied ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                <span>{copied ? '¡Copiado al portapapeles!' : 'Copiar mensaje'}</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setNotifyModal(null)}
                  className="rounded-full border border-white/10 px-4 py-2 text-xs font-medium text-sand-200/60 hover:text-white transition cursor-pointer"
                >
                  Cerrar
                </button>
                <a
                  href={notifyModal.waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-primary btn-sm inline-flex items-center gap-1.5 shadow-lift cursor-pointer"
                >
                  <MessageCircle size={15} />
                  <span>Abrir WhatsApp Web</span>
                </a>
              </div>
            </div>
          }
        >
          <div className="space-y-4">
            <div className="flex items-center gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-950/30 p-3.5 text-xs text-emerald-200">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-500/20 text-emerald-400">
                <CheckCircle2 size={20} />
              </div>
              <div>
                <p className="font-semibold text-emerald-300">
                  Pedido #{notifyModal.order.order_number} actualizado a: {STATUS_LABEL[notifyModal.nextStatus]}
                </p>
                <p className="text-sand-200/70 mt-0.5">
                  Notificación lista para <strong>{notifyModal.order.customer_name}</strong> ({notifyModal.order.customer_phone}).
                </p>
              </div>
            </div>

            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-sand-200/60 block mb-2">
                Mensaje de WhatsApp para el cliente:
              </label>
              <div className="rounded-2xl border border-white/10 bg-black/50 p-4 text-xs font-mono text-sand-100 whitespace-pre-wrap leading-relaxed shadow-inner max-h-60 overflow-y-auto">
                {notifyModal.message}
              </div>
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}
