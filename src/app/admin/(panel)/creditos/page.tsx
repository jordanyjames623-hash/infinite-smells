'use client'

import { useEffect, useState, useMemo } from 'react'
import { useAdmin } from '@/components/admin/AdminContext'
import { Badge, Field, LiquidCard, Loading, Modal, PageTitle, td, th } from '@/components/admin/ui'
import { money } from '@/lib/format'
import { Calendar, CreditCard, DollarSign, Search } from 'lucide-react'
import { applyAbonoAction, updateDueDateAction } from '@/actions/credits'

interface OrderCredit {
  id: string
  order_number?: number
  created_at: string
  customer_name?: string
  customer_code?: string
  customer_phone?: string
  total: number
  pending_amount: number | null
  due_date: string | null
  payment_method: string
  credit_status?: string
}

export default function CreditosPage() {
  const { supabase, companyId, toast } = useAdmin()
  const [orders, setOrders] = useState<OrderCredit[]>([])
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<'activos' | 'vencidos'>('activos')
  const [search, setSearch] = useState('')

  // Modales
  const [selectedOrder, setSelectedOrder] = useState<OrderCredit | null>(null)
  const [abonoMonto, setAbonoMonto] = useState<number | ''>('')
  const [abonoNota, setAbonoNota] = useState('')
  const [submittingAbono, setSubmittingAbono] = useState(false)

  const [dateOrder, setDateOrder] = useState<OrderCredit | null>(null)
  const [newDueDate, setNewDueDate] = useState('')
  const [updatingDate, setUpdatingDate] = useState(false)

  useEffect(() => {
    fetchCreditos()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companyId])

  async function fetchCreditos() {
    setLoading(true)
    let query = supabase
      .from('orders')
      .select('*')
      .in('payment_method', ['credit', 'credito'])
      .neq('status', 'cancelled')
      .order('created_at', { ascending: false })

    if (companyId) {
      query = query.eq('company_id', companyId)
    }

    const { data, error } = await query

    if (!error && data) {
      const activeCredits = (data as OrderCredit[]).filter((o) => {
        // Ignorar si ya está saldado / pagado
        if (o.credit_status === 'paid') return false
        // Si tiene pending_amount explícito en 0 o menor, ignorar
        if (o.pending_amount !== null && o.pending_amount !== undefined && Number(o.pending_amount) <= 0) {
          return false
        }
        return true
      })
      setOrders(activeCredits)
    }
    setLoading(false)
  }

  const now = useMemo(() => new Date(), [])

  const { activos, vencidos } = useMemo(() => {
    const act: OrderCredit[] = []
    const ven: OrderCredit[] = []

    orders.forEach((o) => {
      const due = o.due_date
        ? new Date(o.due_date)
        : new Date(new Date(o.created_at).getTime() + 30 * 24 * 60 * 60 * 1000)
      if (due < now) {
        ven.push(o)
      } else {
        act.push(o)
      }
    })

    return { activos: act, vencidos: ven }
  }, [orders, now])

  const filteredList = useMemo(() => {
    const base = tab === 'activos' ? activos : vencidos
    if (!search.trim()) return base
    const q = search.toLowerCase()
    return base.filter(
      (o) =>
        (o.customer_name && o.customer_name.toLowerCase().includes(q)) ||
        (o.order_number && String(o.order_number).includes(q)) ||
        o.id.toLowerCase().includes(q),
    )
  }, [tab, activos, vencidos, search])

  // Formato de fecha
  function formatFechaLocal(iso: string) {
    const d = new Date(iso)
    return d.toLocaleDateString('es-DO', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    })
  }

  // Registrar Abono
  async function handleAbono(e: React.FormEvent) {
    e.preventDefault()
    if (!selectedOrder || !abonoMonto || Number(abonoMonto) <= 0) return

    setSubmittingAbono(true)
    const monto = Number(abonoMonto)

    const res = await applyAbonoAction({
      orderId: selectedOrder.id,
      amount: monto,
      notes: abonoNota || 'Abono a crédito',
    })

    setSubmittingAbono(false)

    if (!res.success) {
      return toast(res.error || 'Error al aplicar abono', 'err')
    }

    toast(`Abono de ${money(monto)} aplicado a la factura #${res.orderNumber || selectedOrder.id.slice(0, 6)}`)
    setSelectedOrder(null)
    setAbonoMonto('')
    setAbonoNota('')
    fetchCreditos()
  }

  // Actualizar Plazo
  async function handleUpdateDate(e: React.FormEvent) {
    e.preventDefault()
    if (!dateOrder || !newDueDate) return

    setUpdatingDate(true)
    const res = await updateDueDateAction(dateOrder.id, newDueDate)
    setUpdatingDate(false)

    if (!res.success) {
      return toast(res.error || 'Error al actualizar fecha', 'err')
    }

    toast('Fecha de vencimiento actualizada')
    setDateOrder(null)
    fetchCreditos()
  }

  return (
    <div className="space-y-8">
      <PageTitle
        title="Cuentas por Cobrar & Créditos"
        sub="Seguimiento a facturas pendientes, vencimientos y registro de abonos"
      />

      {/* Barra de Filtros Liquid Glass */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.02] p-3 backdrop-blur-xl">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-sand-200/40" />
          <input
            type="text"
            placeholder="Buscar por cliente o número de factura..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-xl border border-white/10 bg-white/[0.03] pl-9 pr-3 py-2 text-xs text-sand-100 placeholder:text-sand-200/30 outline-none focus:border-white/20"
          />
        </div>

        {/* Pestañas Activos / Vencidos estilo Pill */}
        <div className="inline-flex rounded-xl bg-black/30 p-1 border border-white/10 self-start sm:self-auto text-xs">
          <button
            type="button"
            onClick={() => setTab('activos')}
            className={`px-4 py-1.5 font-semibold rounded-lg transition-all ${
              tab === 'activos'
                ? 'bg-army-700 text-sand-50 shadow-sm border border-white/10'
                : 'text-sand-200/50 hover:text-sand-100'
            }`}
          >
            Activos ({activos.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('vencidos')}
            className={`px-4 py-1.5 font-semibold rounded-lg transition-all ${
              tab === 'vencidos'
                ? 'bg-rose-900/60 text-rose-200 shadow-sm border border-rose-500/30'
                : 'text-sand-200/50 hover:text-sand-100'
            }`}
          >
            Vencidos ({vencidos.length})
          </button>
        </div>
      </div>

      {/* Tabla Liquid Glass */}
      <LiquidCard>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-sand-100">
            <thead>
              <tr className="border-b border-white/[0.08]">
                <th className={th}># FACTURA</th>
                <th className={th}>CLIENTE</th>
                <th className={`${th} text-right`}>TOTAL</th>
                <th className={`${th} text-right`}>SALDO ADEUDADO</th>
                <th className={th}>VENCIMIENTO</th>
                <th className={`${th} text-right`}>ACCIONES</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-sm text-sand-200/40">
                    Cargando créditos…
                  </td>
                </tr>
              ) : filteredList.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-sm text-sand-200/40">
                    No hay facturas {tab === 'activos' ? 'activas pendientes' : 'vencidas'}.
                  </td>
                </tr>
              ) : (
                filteredList.map((order) => {
                  const dueDateObj = order.due_date
                    ? new Date(order.due_date)
                    : new Date(new Date(order.created_at).getTime() + 30 * 24 * 60 * 60 * 1000)
                  const isOverdue = dueDateObj < now

                  return (
                    <tr key={order.id} className="hover:bg-white/[0.02] transition">
                      <td className={`${td} font-medium font-mono text-sand-50`}>
                        #{order.order_number || order.id.slice(0, 6)}
                      </td>
                      <td className={td}>
                        <span className="font-semibold text-sand-50 block">
                          {order.customer_name || 'Cliente general'}
                        </span>
                        {order.customer_code && (
                          <span className="text-[11px] font-mono text-sand-200/40 block mt-0.5">
                            Código: {order.customer_code}
                          </span>
                        )}
                      </td>
                      <td className={`${td} text-right font-mono text-sand-200/70`}>
                        {money(order.total)}
                      </td>
                      <td className={`${td} text-right font-mono font-bold text-amber-300`}>
                        {money(order.pending_amount ?? order.total)}
                      </td>
                      <td className={td}>
                        <div className="flex items-center gap-2">
                          <Badge tone={isOverdue ? 'red' : 'green'}>
                            {isOverdue ? 'Vencido' : 'Al día'}
                          </Badge>
                          <span className="text-xs text-sand-200/50">
                            {formatFechaLocal(dueDateObj.toISOString())}
                          </span>
                        </div>
                      </td>
                      <td className={`${td} text-right space-x-2`}>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedOrder(order)
                            setAbonoMonto(order.pending_amount ?? order.total)
                          }}
                          className="inline-flex items-center gap-1 rounded-xl border border-emerald-500/30 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 transition shadow-sm"
                        >
                          <DollarSign size={13} /> Abonar
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDateOrder(order)
                            setNewDueDate(dueDateObj.toISOString().split('T')[0])
                          }}
                          className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-sand-200 hover:bg-white/10 transition"
                        >
                          <Calendar size={13} /> Plazo
                        </button>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </LiquidCard>

      {/* Modal Abonar Liquid Glass */}
      {selectedOrder && (
        <Modal
          title="Registrar Abono a Factura"
          onClose={() => setSelectedOrder(null)}
          footer={
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="rounded-full border border-white/10 px-4 py-2 text-xs font-semibold text-sand-200 hover:bg-white/10"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleAbono}
                disabled={submittingAbono}
                className="btn-primary !px-5 !py-2 text-xs"
              >
                {submittingAbono ? 'Guardando…' : 'Aplicar Abono'}
              </button>
            </div>
          }
        >
          <form onSubmit={handleAbono} className="space-y-4">
            <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 text-xs space-y-1">
              <p className="text-sand-200/50 uppercase tracking-wider font-semibold">
                Factura #{selectedOrder.order_number || selectedOrder.id.slice(0, 6)}
              </p>
              <p className="text-sand-100">
                Saldo pendiente:{' '}
                <span className="font-bold text-amber-300 font-mono text-sm">
                  {money(selectedOrder.pending_amount ?? selectedOrder.total)}
                </span>
              </p>
            </div>

            <Field label="Monto a Abonar (RD$) *">
              <input
                type="number"
                step="any"
                max={selectedOrder.pending_amount ?? selectedOrder.total}
                required
                value={abonoMonto}
                onChange={(e) => setAbonoMonto(e.target.value === '' ? '' : Number(e.target.value))}
                className="field !border-white/10 !bg-white/5 !text-sand-50 font-mono text-lg"
              />
            </Field>

            <Field label="Nota / Método de pago">
              <input
                type="text"
                placeholder="Ej: Transferencia Banco Popular, Efectivo en tienda..."
                value={abonoNota}
                onChange={(e) => setAbonoNota(e.target.value)}
                className="field !border-white/10 !bg-white/5 !text-sand-50"
              />
            </Field>
          </form>
        </Modal>
      )}

      {/* Modal Editar Plazo Liquid Glass */}
      {dateOrder && (
        <Modal
          title="Modificar Fecha de Vencimiento"
          onClose={() => setDateOrder(null)}
          footer={
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setDateOrder(null)}
                className="rounded-full border border-white/10 px-4 py-2 text-xs font-semibold text-sand-200 hover:bg-white/10"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleUpdateDate}
                disabled={updatingDate}
                className="btn-primary !px-5 !py-2 text-xs"
              >
                {updatingDate ? 'Guardando…' : 'Guardar Nueva Fecha'}
              </button>
            </div>
          }
        >
          <form onSubmit={handleUpdateDate} className="space-y-4">
            <Field label="Nueva Fecha de Vencimiento *">
              <input
                type="date"
                required
                value={newDueDate}
                onChange={(e) => setNewDueDate(e.target.value)}
                className="field !border-white/10 !bg-white/5 !text-sand-50 font-mono"
              />
            </Field>
          </form>
        </Modal>
      )}
    </div>
  )
}
