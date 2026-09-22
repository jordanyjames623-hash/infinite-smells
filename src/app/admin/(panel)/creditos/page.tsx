'use client'

import { useEffect, useState, useMemo } from 'react'
import { useAdmin } from '@/components/admin/AdminContext'
import { money, fmtDate } from '@/lib/format'

interface OrderCredit {
  id: string
  created_at: string
  customer_name?: string
  customer_phone?: string
  total: number
  pending_amount: number | null
  due_date: string | null
  payment_method: string
  credit_status?: string
}

export default function CreditosPage() {
  const { supabase } = useAdmin()
  const [orders, setOrders] = useState<OrderCredit[]>([])
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<'activos' | 'vencidos'>('activos')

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
  }, [])

  async function fetchCreditos() {
    setLoading(true)
    const { data, error } = await supabase
      .from('orders')
      .select('*')
      .in('payment_method', ['credit', 'credito'])
      .gt('pending_amount', 0)
      .order('due_date', { ascending: true })

    if (!error && data) {
      setOrders(data as OrderCredit[])
    }
    setLoading(false)
  }

  const now = new Date()

  const { activos, vencidos } = useMemo(() => {
    const act: OrderCredit[] = []
    const ven: OrderCredit[] = []

    orders.forEach((o) => {
      const due = o.due_date ? new Date(o.due_date) : new Date(new Date(o.created_at).getTime() + 30 * 24 * 60 * 60 * 1000)
      if (due < now) {
        ven.push(o)
      } else {
        act.push(o)
      }
    })

    return { activos: act, vencidos: ven }
  }, [orders, now])

  const currentList = tab === 'activos' ? activos : vencidos

  // Registrar Abono
  async function handleAbono(e: React.FormEvent) {
    e.preventDefault()
    if (!selectedOrder || !abonoMonto || Number(abonoMonto) <= 0) return

    setSubmittingAbono(true)
    const monto = Number(abonoMonto)
    const saldoActual = selectedOrder.pending_amount ?? selectedOrder.total
    const nuevoPendiente = Math.max(0, saldoActual - monto)

    // 1. Registrar abono en historial
    await supabase.from('order_payments').insert({
      order_id: selectedOrder.id,
      amount: monto,
      notes: abonoNota || 'Abono a crédito'
    })

    // 2. Actualizar balance pendiente en la factura
    await supabase
      .from('orders')
      .update({
        pending_amount: nuevoPendiente,
        credit_status: nuevoPendiente === 0 ? 'paid' : 'pending'
      })
      .eq('id', selectedOrder.id)

    setSelectedOrder(null)
    setAbonoMonto('')
    setAbonoNota('')
    setSubmittingAbono(false)
    fetchCreditos()
  }

  // Editar Plazo de Vencimiento
  async function handleUpdateDate(e: React.FormEvent) {
    e.preventDefault()
    if (!dateOrder || !newDueDate) return

    setUpdatingDate(true)
    await supabase
      .from('orders')
      .update({
        due_date: new Date(newDueDate).toISOString()
      })
      .eq('id', dateOrder.id)

    setDateOrder(null)
    setUpdatingDate(false)
    fetchCreditos()
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-sand-50">Seguimiento de Créditos</h1>
          <p className="text-sm text-sand-200/70">
            Control de facturas pendientes de cobro, plazos y registro de abonos.
          </p>
        </div>

        {/* Selector Activos / Vencidos */}
        <div className="inline-flex rounded-lg bg-sand-900/60 p-1 border border-sand-800">
          <button
            onClick={() => setTab('activos')}
            className={`px-4 py-2 text-sm font-medium rounded-md transition ${
              tab === 'activos'
                ? 'bg-army-600 text-white shadow'
                : 'text-sand-300 hover:text-white'
            }`}
          >
            Activos ({activos.length})
          </button>
          <button
            onClick={() => setTab('vencidos')}
            className={`px-4 py-2 text-sm font-medium rounded-md transition ${
              tab === 'vencidos'
                ? 'bg-rose-700 text-white shadow'
                : 'text-sand-300 hover:text-white'
            }`}
          >
            Vencidos ({vencidos.length})
          </button>
        </div>
      </div>

      {loading ? (
        <div className="text-center py-12 text-sand-400">Cargando créditos...</div>
      ) : currentList.length === 0 ? (
        <div className="text-center py-12 rounded-xl border border-dashed border-sand-800 bg-sand-950/20 text-sand-400">
          No hay facturas {tab === 'activos' ? 'activas pendientes' : 'vencidas'}.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-sand-800 bg-sand-950/40">
          <table className="w-full text-left text-sm text-sand-200">
            <thead className="bg-sand-900/60 text-xs uppercase tracking-wider text-sand-400">
              <tr>
                <th className="px-6 py-4">Factura / Creación</th>
                <th className="px-6 py-4">Cliente</th>
                <th className="px-6 py-4">Total</th>
                <th className="px-6 py-4">Saldo Adeudado</th>
                <th className="px-6 py-4">Vencimiento</th>
                <th className="px-6 py-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sand-850">
              {currentList.map((order) => {
                const dueDateObj = order.due_date
                  ? new Date(order.due_date)
                  : new Date(new Date(order.created_at).getTime() + 30 * 24 * 60 * 60 * 1000)
                const isOverdue = dueDateObj < now

                return (
                  <tr key={order.id} className="hover:bg-sand-900/30 transition">
                    <td className="px-6 py-4 font-mono text-xs text-sand-100">
                      #{order.id.slice(0, 8)}
                      <span className="block text-[11px] text-sand-400 font-sans">
                        {fmtDate(order.created_at)}
                      </span>
                    </td>
                    <td className="px-6 py-4 font-medium text-sand-100">
                      {order.customer_name || 'Cliente general'}
                    </td>
                    <td className="px-6 py-4">{money(order.total)}</td>
                    <td className="px-6 py-4 font-bold text-amber-400">
                      {money(order.pending_amount ?? order.total)}
                    </td>
                    <td className="px-6 py-4">
                      <span
                        className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium border ${
                          isOverdue
                            ? 'bg-rose-950/80 text-rose-300 border-rose-800/40'
                            : 'bg-emerald-950/80 text-emerald-300 border-emerald-800/40'
                        }`}
                      >
                        {fmtDate(dueDateObj.toISOString())}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right space-x-2">
                      <button
                        onClick={() => {
                          setSelectedOrder(order)
                          setAbonoMonto(order.pending_amount ?? order.total)
                        }}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition"
                      >
                        Abonar
                      </button>
                      <button
                        onClick={() => {
                          setDateOrder(order)
                          setNewDueDate(dueDateObj.toISOString().split('T')[0])
                        }}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-sand-800 hover:bg-sand-700 text-sand-200 transition"
                      >
                        Editar Plazo
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal Abonar */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-sand-800 bg-[#161814] p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-sand-50 mb-1">Registrar Abono</h3>
            <p className="text-xs text-sand-400 mb-4">
              Factura #{selectedOrder.id.slice(0, 8)} · Restante: {money(selectedOrder.pending_amount ?? selectedOrder.total)}
            </p>
            <form onSubmit={handleAbono} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-sand-300 mb-1">
                  Monto a Abonar (RD$)
                </label>
                <input
                  type="number"
                  step="any"
                  max={selectedOrder.pending_amount ?? selectedOrder.total}
                  required
                  value={abonoMonto}
                  onChange={(e) => setAbonoMonto(e.target.value === '' ? '' : Number(e.target.value))}
                  className="w-full rounded-lg border border-sand-700 bg-sand-900/80 px-3 py-2 text-sand-50 focus:outline-none focus:border-army-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-sand-300 mb-1">Nota / Detalle</label>
                <input
                  type="text"
                  placeholder="Ej: Transferencia Banco Popular"
                  value={abonoNota}
                  onChange={(e) => setAbonoNota(e.target.value)}
                  className="w-full rounded-lg border border-sand-700 bg-sand-900/80 px-3 py-2 text-sand-50 focus:outline-none focus:border-army-500"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedOrder(null)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-sand-800 text-sand-300 hover:text-white"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submittingAbono}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white"
                >
                  {submittingAbono ? 'Guardando...' : 'Aplicar Abono'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Editar Plazo */}
      {dateOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-sand-800 bg-[#161814] p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-sand-50 mb-1">Editar Fecha de Vencimiento</h3>
            <p className="text-xs text-sand-400 mb-4">
              Ajustar el plazo para la factura #{dateOrder.id.slice(0, 8)}
            </p>
            <form onSubmit={handleUpdateDate} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-sand-300 mb-1">
                  Nueva Fecha de Vencimiento
                </label>
                <input
                  type="date"
                  required
                  value={newDueDate}
                  onChange={(e) => setNewDueDate(e.target.value)}
                  className="w-full rounded-lg border border-sand-700 bg-sand-900/80 px-3 py-2 text-sand-50 focus:outline-none focus:border-army-500"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setDateOrder(null)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-sand-800 text-sand-300 hover:text-white"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={updatingDate}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-army-600 hover:bg-army-500 text-white"
                >
                  {updatingDate ? 'Guardando...' : 'Actualizar Fecha'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
