'use client'

import { useEffect, useState, useMemo } from 'react'
import { useAdmin } from '@/components/admin/AdminContext'
import { PageTitle, th, td } from '@/components/admin/ui'
import { money } from '@/lib/format'
import { Search } from 'lucide-react'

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
  const { supabase } = useAdmin()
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
        o.id.toLowerCase().includes(q)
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
      hour12: true
    })
  }

  // Registrar Abono
  async function handleAbono(e: React.FormEvent) {
    e.preventDefault()
    if (!selectedOrder || !abonoMonto || Number(abonoMonto) <= 0) return

    setSubmittingAbono(true)
    const monto = Number(abonoMonto)
    const saldoActual = selectedOrder.pending_amount ?? selectedOrder.total
    const nuevoPendiente = Math.max(0, saldoActual - monto)

    await supabase.from('order_payments').insert({
      order_id: selectedOrder.id,
      amount: monto,
      notes: abonoNota || 'Abono a crédito'
    })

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

  // Actualizar Plazo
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
      <PageTitle
        title="Créditos"
        description="Seguimiento a facturas de crédito, vencimientos y registro de abonos"
      />

      {/* Barra de Filtros con el mismo diseño que Pedidos */}
      <div className="rounded-2xl bg-white p-4 shadow-sm border border-stone-200/60 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400" />
          <input
            type="text"
            placeholder="Buscar por cliente o factura..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2 text-sm bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-stone-400 text-stone-800 placeholder-stone-400"
          />
        </div>

        {/* Pestañas Activos / Vencidos estilo Pill */}
        <div className="inline-flex rounded-xl bg-stone-100 p-1 border border-stone-200/80 self-start md:self-auto">
          <button
            onClick={() => setTab('activos')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-lg transition-all ${
              tab === 'activos'
                ? 'bg-white text-stone-900 shadow-sm'
                : 'text-stone-500 hover:text-stone-900'
            }`}
          >
            Activos ({activos.length})
          </button>
          <button
            onClick={() => setTab('vencidos')}
            className={`px-4 py-1.5 text-xs font-semibold rounded-lg transition-all ${
              tab === 'vencidos'
                ? 'bg-rose-50 text-rose-700 shadow-sm border border-rose-200/50'
                : 'text-stone-500 hover:text-stone-900'
            }`}
          >
            Vencidos ({vencidos.length})
          </button>
        </div>
      </div>

      {/* Tabla con el mismo estilo de Pedidos */}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm text-stone-700">
          <thead>
            <tr className="border-b border-stone-300/80 text-[11px] font-semibold uppercase tracking-wider text-stone-500">
              <th className="py-3 px-4">#</th>
              <th className="py-3 px-4">CLIENTE</th>
              <th className="py-3 px-4">TOTAL</th>
              <th className="py-3 px-4">SALDO ADEUDADO</th>
              <th className="py-3 px-4">VENCIMIENTO</th>
              <th className="py-3 px-4 text-right">ACCIONES</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-200/60">
            {loading ? (
              <tr>
                <td colSpan={6} className="py-12 text-center text-stone-400">
                  Cargando créditos...
                </td>
              </tr>
            ) : filteredList.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-12 text-center text-stone-400">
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
                  <tr key={order.id} className="hover:bg-stone-100/40 transition">
                    <td className="py-4 px-4 font-semibold text-stone-900">
                      #{order.order_number || order.id.slice(0, 6)}
                    </td>
                    <td className="py-4 px-4 text-stone-800">
                      <span className="font-medium text-stone-900">
                        {order.customer_name || 'Cliente general'}
                      </span>
                      {order.customer_code && (
                        <span className="ml-1 text-xs text-stone-400">({order.customer_code})</span>
                      )}
                    </td>
                    <td className="py-4 px-4 text-stone-600">{money(order.total)}</td>
                    <td className="py-4 px-4 font-bold text-amber-700">
                      {money(order.pending_amount ?? order.total)}
                    </td>
                    <td className="py-4 px-4">
                      <span
                        className={`inline-block px-3 py-1 text-xs font-semibold rounded-full ${
                          isOverdue
                            ? 'bg-[#fbeae8] text-[#c93b2b]'
                            : 'bg-[#e4ede4] text-[#336b3f]'
                        }`}
                      >
                        {formatFechaLocal(dueDateObj.toISOString())}
                      </span>
                    </td>
                    <td className="py-4 px-4 text-right space-x-2">
                      <button
                        onClick={() => {
                          setSelectedOrder(order)
                          setAbonoMonto(order.pending_amount ?? order.total)
                        }}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#2e5939] hover:bg-[#25492e] text-white transition shadow-sm"
                      >
                        Abonar
                      </button>
                      <button
                        onClick={() => {
                          setDateOrder(order)
                          setNewDueDate(dueDateObj.toISOString().split('T')[0])
                        }}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-stone-200 hover:bg-stone-300 text-stone-800 transition"
                      >
                        Editar Plazo
                      </button>
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Modal Abonar */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl border border-stone-200">
            <h3 className="text-lg font-bold text-stone-900 mb-1">Registrar Abono</h3>
            <p className="text-xs text-stone-500 mb-4">
              Factura #{selectedOrder.order_number || selectedOrder.id.slice(0, 6)} · Saldo actual:{' '}
              {money(selectedOrder.pending_amount ?? selectedOrder.total)}
            </p>
            <form onSubmit={handleAbono} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  Monto a Abonar (RD$)
                </label>
                <input
                  type="number"
                  step="any"
                  max={selectedOrder.pending_amount ?? selectedOrder.total}
                  required
                  value={abonoMonto}
                  onChange={(e) => setAbonoMonto(e.target.value === '' ? '' : Number(e.target.value))}
                  className="w-full rounded-xl border border-stone-300 bg-stone-50 px-3 py-2 text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  Nota / Método
                </label>
                <input
                  type="text"
                  placeholder="Ej: Transferencia Popular"
                  value={abonoNota}
                  onChange={(e) => setAbonoNota(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 bg-stone-50 px-3 py-2 text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-500"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedOrder(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-stone-100 text-stone-700 hover:bg-stone-200"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submittingAbono}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#2e5939] hover:bg-[#25492e] text-white shadow-sm"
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl border border-stone-200">
            <h3 className="text-lg font-bold text-stone-900 mb-1">Editar Fecha de Vencimiento</h3>
            <p className="text-xs text-stone-500 mb-4">
              Ajustar plazo para la factura #{dateOrder.order_number || dateOrder.id.slice(0, 6)}
            </p>
            <form onSubmit={handleUpdateDate} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  Nueva Fecha de Vencimiento
                </label>
                <input
                  type="date"
                  required
                  value={newDueDate}
                  onChange={(e) => setNewDueDate(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 bg-stone-50 px-3 py-2 text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-500"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDateOrder(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-stone-100 text-stone-700 hover:bg-stone-200"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={updatingDate}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#2e5939] hover:bg-[#25492e] text-white shadow-sm"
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
