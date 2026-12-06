'use client'

import { useEffect, useState, useMemo, useCallback } from 'react'
import Link from 'next/link'
import { useAdmin } from '@/components/admin/AdminContext'
import { Badge, Field, LiquidCard, Loading, Modal, PageTitle, Stat, td, th } from '@/components/admin/ui'
import { money } from '@/lib/format'
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  DollarSign,
  Edit2,
  Landmark,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Truck,
  Zap,
} from 'lucide-react'
import { applyAbonoAction, updateDueDateAction, fetchCreditsAction } from '@/actions/credits'
import {
  createPayableAction,
  applyPayablePaymentAction,
  updatePayableAction,
  deletePayableAction,
  fetchPayablesAction,
  type PayableCategory,
  type PayableItem,
} from '@/actions/payables'
import { rows, useLoad } from '@/components/admin/hooks'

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
  const { supabase, companyId, storeId, toast } = useAdmin()

  // Selector principal: 'cobrar' (Por cobrar / Clientes) vs 'pagar' (Por pagar / Suplidores, Préstamos, etc.)
  const [mainSection, setMainSection] = useState<'cobrar' | 'pagar'>('cobrar')

  // ================= SECCIÓN: CUENTAS POR COBRAR =================
  const [orders, setOrders] = useState<OrderCredit[]>([])
  const [loadingCredits, setLoadingCredits] = useState(true)
  const [tabCobrar, setTabCobrar] = useState<'activos' | 'vencidos'>('activos')
  const [searchCobrar, setSearchCobrar] = useState('')

  // Modales Cuentas por Cobrar
  const [selectedOrder, setSelectedOrder] = useState<OrderCredit | null>(null)
  const [abonoMonto, setAbonoMonto] = useState<number | ''>('')
  const [abonoNota, setAbonoNota] = useState('')
  const [abonoMetodo, setAbonoMetodo] = useState('efectivo')
  const [submittingAbono, setSubmittingAbono] = useState(false)

  const [dateOrder, setDateOrder] = useState<OrderCredit | null>(null)
  const [newDueDate, setNewDueDate] = useState('')
  const [updatingDate, setUpdatingDate] = useState(false)

  // ================= SECCIÓN: CUENTAS POR PAGAR =================
  const [payables, setPayables] = useState<PayableItem[]>([])
  const [loadingPayables, setLoadingPayables] = useState(true)
  const [tabPagar, setTabPagar] = useState<'pendientes' | 'vencidos' | 'pagados' | 'todos'>('pendientes')
  const [categoryPagar, setCategoryPagar] = useState<string>('todos')
  const [searchPagar, setSearchPagar] = useState('')

  // Modales Cuentas por Pagar
  const [modalNewPayable, setModalNewPayable] = useState(false)
  const [modalPayPayable, setModalPayPayable] = useState<PayableItem | null>(null)
  const [modalEditPayable, setModalEditPayable] = useState<PayableItem | null>(null)
  const [confirmDeletePayable, setConfirmDeletePayable] = useState<PayableItem | null>(null)
  const [submittingPayable, setSubmittingPayable] = useState(false)

  // Formulario Nuevo Pasivo / Cuenta por Pagar
  const [newPayCategory, setNewPayCategory] = useState<PayableCategory>('supplier')
  const [newPayCreditor, setNewPayCreditor] = useState('')
  const [newPayConcept, setNewPayConcept] = useState('')
  const [newPayTotal, setNewPayTotal] = useState('')
  const [newPayPending, setNewPayPending] = useState('')
  const [newPayDueDate, setNewPayDueDate] = useState('')
  const [newPayRef, setNewPayRef] = useState('')
  const [newPayMethod, setNewPayMethod] = useState('transferencia')
  const [newPayNotes, setNewPayNotes] = useState('')
  const [newPaySupplierId, setNewPaySupplierId] = useState('')

  // Formulario Abono Cuenta por Pagar
  const [payAmount, setPayAmount] = useState<number | ''>('')
  const [payMethod, setPayMethod] = useState('transferencia')
  const [payRef, setPayRef] = useState('')
  const [payNotes, setPayNotes] = useState('')
  const [payRegisterExpense, setPayRegisterExpense] = useState(true)

  // Formulario Edición Cuenta por Pagar
  const [editPayCreditor, setEditPayCreditor] = useState('')
  const [editPayConcept, setEditPayConcept] = useState('')
  const [editPayCategory, setEditPayCategory] = useState<PayableCategory>('supplier')
  const [editPayTotal, setEditPayTotal] = useState('')
  const [editPayPending, setEditPayPending] = useState('')
  const [editPayDueDate, setEditPayDueDate] = useState('')
  const [editPayRef, setEditPayRef] = useState('')
  const [editPayNotes, setEditPayNotes] = useState('')

  // Cargar suplidores para autocompletar si se desea
  const suppliers = useLoad(
    () => rows<{ id: string; name: string }>(supabase.from('suppliers').select('id,name').eq('active', true).order('name')),
    [],
  )

  // Cargar cuentas por cobrar
  // Cargar cuentas por cobrar con auto-reconciliación y bypass de RLS
  const fetchCreditos = useCallback(async () => {
    setLoadingCredits(true)
    try {
      const res = await fetchCreditsAction(companyId || undefined)
      if (res.success && res.credits) {
        setOrders(res.credits as OrderCredit[])
      } else {
        setOrders([])
      }
    } catch (e) {
      console.error('Error fetching credits:', e)
    } finally {
      setLoadingCredits(false)
    }
  }, [companyId])

  // Cargar cuentas por pagar
  const fetchPayables = useCallback(async () => {
    setLoadingPayables(true)
    try {
      const res = await fetchPayablesAction(companyId || undefined)
      if (res.success && res.payables) {
        setPayables(res.payables)
      }
    } catch (e) {
      console.error('Error fetching payables:', e)
    } finally {
      setLoadingPayables(false)
    }
  }, [companyId])

  useEffect(() => {
    fetchCreditos()
    fetchPayables()
  }, [fetchCreditos, fetchPayables])

  const now = useMemo(() => new Date(), [])

  // ================= CÁLCULOS POR COBRAR =================
  const { activos, vencidos, totalPorCobrar } = useMemo(() => {
    const act: OrderCredit[] = []
    const ven: OrderCredit[] = []
    let total = 0

    orders.forEach((o) => {
      const pending = o.pending_amount !== null && o.pending_amount !== undefined ? Number(o.pending_amount) : Number(o.total)
      total += pending

      const due = o.due_date
        ? new Date(o.due_date)
        : new Date(new Date(o.created_at).getTime() + 30 * 24 * 60 * 60 * 1000)
      if (due < now) {
        ven.push(o)
      } else {
        act.push(o)
      }
    })

    return { activos: act, vencidos: ven, totalPorCobrar: total }
  }, [orders, now])

  const filteredCobrarList = useMemo(() => {
    const base = tabCobrar === 'activos' ? activos : vencidos
    if (!searchCobrar.trim()) return base
    const q = searchCobrar.toLowerCase()
    return base.filter(
      (o) =>
        (o.customer_name && o.customer_name.toLowerCase().includes(q)) ||
        (o.order_number && String(o.order_number).includes(q)) ||
        o.id.toLowerCase().includes(q),
    )
  }, [tabCobrar, activos, vencidos, searchCobrar])

  // ================= CÁLCULOS POR PAGAR =================
  const { totalPorPagar, payablesPendientes, payablesVencidos, payablesPagados } = useMemo(() => {
    let tot = 0
    const pend: PayableItem[] = []
    const venc: PayableItem[] = []
    const pag: PayableItem[] = []

    payables.forEach((p) => {
      const pending = Number(p.pending_amount) || 0
      if (p.status !== 'cancelled') {
        tot += pending
      }

      if (p.status === 'paid' || pending <= 0) {
        pag.push(p)
      } else {
        const isOverdue = p.due_date ? new Date(p.due_date) < now : false
        if (isOverdue) {
          venc.push(p)
        } else {
          pend.push(p)
        }
      }
    })

    return {
      totalPorPagar: tot,
      payablesPendientes: pend,
      payablesVencidos: venc,
      payablesPagados: pag,
    }
  }, [payables, now])

  const filteredPagarList = useMemo(() => {
    let base: PayableItem[] = []
    if (tabPagar === 'pendientes') base = payablesPendientes
    else if (tabPagar === 'vencidos') base = payablesVencidos
    else if (tabPagar === 'pagados') base = payablesPagados
    else base = payables.filter((p) => p.status !== 'cancelled')

    // Filtro por categoría
    if (categoryPagar !== 'todos') {
      base = base.filter((p) => p.category === categoryPagar)
    }

    // Filtro por búsqueda
    if (!searchPagar.trim()) return base
    const q = searchPagar.toLowerCase()
    return base.filter(
      (p) =>
        p.creditor_name.toLowerCase().includes(q) ||
        p.concept.toLowerCase().includes(q) ||
        (p.reference_number && p.reference_number.toLowerCase().includes(q)) ||
        (p.notes && p.notes.toLowerCase().includes(q)),
    )
  }, [tabPagar, categoryPagar, searchPagar, payables, payablesPendientes, payablesVencidos, payablesPagados])

  // Formato de fecha
  function formatFechaLocal(iso: string) {
    const d = new Date(iso)
    return d.toLocaleDateString('es-DO', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })
  }

  // ================= ACCIONES POR COBRAR =================
  async function handleAbono(e: React.FormEvent) {
    e.preventDefault()
    if (!selectedOrder || !abonoMonto || Number(abonoMonto) <= 0) return

    setSubmittingAbono(true)
    const monto = Number(abonoMonto)

    const res = await applyAbonoAction({
      orderId: selectedOrder.id,
      amount: monto,
      notes: abonoNota || 'Abono a crédito',
      paymentMethod: abonoMetodo,
      storeId,
      companyId,
    })

    setSubmittingAbono(false)

    if (!res.success) {
      return toast(res.error || 'Error al aplicar abono', 'err')
    }

    toast(`Abono de ${money(monto)} aplicado a la factura #${res.orderNumber || selectedOrder.id.slice(0, 6)}`)
    setSelectedOrder(null)
    setAbonoMonto('')
    setAbonoNota('')
    setAbonoMetodo('efectivo')
    fetchCreditos()
  }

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

  // ================= ACCIONES POR PAGAR =================
  async function handleCreatePayable(e: React.FormEvent) {
    e.preventDefault()
    const tot = Number(newPayTotal) || 0
    if (tot <= 0) return toast('El monto total debe ser mayor a 0', 'err')
    if (!newPayCreditor.trim()) return toast('Indica el nombre del acreedor o suplidor', 'err')
    if (!newPayConcept.trim()) return toast('Indica el concepto o motivo de la deuda', 'err')

    setSubmittingPayable(true)
    try {
      const res = await createPayableAction({
        companyId,
        storeId,
        supplierId: newPaySupplierId || null,
        category: newPayCategory,
        creditorName: newPayCreditor.trim(),
        concept: newPayConcept.trim(),
        totalAmount: tot,
        pendingAmount: newPayPending ? Number(newPayPending) : tot,
        dueDate: newPayDueDate || null,
        referenceNumber: newPayRef.trim() || null,
        paymentMethod: newPayMethod,
        notes: newPayNotes.trim() || null,
      })

      if (!res.success) {
        return toast(res.error || 'Error al crear cuenta por pagar', 'err')
      }

      toast('Cuenta por pagar registrada exitosamente')
      setModalNewPayable(false)
      // Limpiar formulario
      setNewPayCreditor('')
      setNewPayConcept('')
      setNewPayTotal('')
      setNewPayPending('')
      setNewPayDueDate('')
      setNewPayRef('')
      setNewPayNotes('')
      setNewPaySupplierId('')
      fetchPayables()
    } catch (e: any) {
      toast(e?.message || 'Error inesperado', 'err')
    } finally {
      setSubmittingPayable(false)
    }
  }

  async function handlePayPayable(e: React.FormEvent) {
    e.preventDefault()
    if (!modalPayPayable) return
    const amt = Number(payAmount) || 0
    if (amt <= 0) return toast('El monto a pagar debe ser mayor a 0', 'err')

    setSubmittingPayable(true)
    try {
      const res = await applyPayablePaymentAction({
        payableId: modalPayPayable.id,
        amount: amt,
        paymentMethod: payMethod,
        reference: payRef.trim() || null,
        notes: payNotes.trim() || null,
        registerExpense: payRegisterExpense,
        storeId,
        companyId,
      })

      if (!res.success) {
        return toast(res.error || 'Error al procesar pago', 'err')
      }

      toast(`Pago de ${money(amt)} asentado a ${modalPayPayable.creditor_name}`)
      setModalPayPayable(null)
      setPayAmount('')
      setPayRef('')
      setPayNotes('')
      fetchPayables()
    } catch (e: any) {
      toast(e?.message || 'Error inesperado', 'err')
    } finally {
      setSubmittingPayable(false)
    }
  }

  async function handleSaveEditPayable(e: React.FormEvent) {
    e.preventDefault()
    if (!modalEditPayable) return
    const tot = Number(editPayTotal) || 0
    const pend = Number(editPayPending) || 0
    if (tot <= 0) return toast('El monto total debe ser mayor a 0', 'err')

    setSubmittingPayable(true)
    try {
      const res = await updatePayableAction({
        id: modalEditPayable.id,
        creditorName: editPayCreditor.trim(),
        concept: editPayConcept.trim(),
        category: editPayCategory,
        totalAmount: tot,
        pendingAmount: pend,
        dueDate: editPayDueDate || null,
        referenceNumber: editPayRef.trim() || null,
        notes: editPayNotes.trim() || null,
      })

      if (!res.success) {
        return toast(res.error || 'Error al actualizar', 'err')
      }

      toast('Cuenta por pagar actualizada')
      setModalEditPayable(null)
      fetchPayables()
    } catch (e: any) {
      toast(e?.message || 'Error al actualizar', 'err')
    } finally {
      setSubmittingPayable(false)
    }
  }

  async function handleDeletePayable(id: string) {
    setSubmittingPayable(true)
    try {
      const res = await deletePayableAction(id)
      if (!res.success) return toast(res.error || 'Error al eliminar', 'err')
      toast('Cuenta por pagar eliminada')
      setConfirmDeletePayable(null)
      setModalEditPayable(null)
      fetchPayables()
    } catch (e: any) {
      toast(e?.message || 'Error inesperado', 'err')
    } finally {
      setSubmittingPayable(false)
    }
  }

  function openEditPayableModal(p: PayableItem) {
    setModalEditPayable(p)
    setEditPayCreditor(p.creditor_name)
    setEditPayConcept(p.concept)
    setEditPayCategory(p.category)
    setEditPayTotal(String(p.total_amount))
    setEditPayPending(String(p.pending_amount))
    setEditPayDueDate(p.due_date ? p.due_date.split('T')[0] : '')
    setEditPayRef(p.reference_number || '')
    setEditPayNotes(p.notes || '')
  }

  const categoryBadge = (cat: PayableCategory) => {
    switch (cat) {
      case 'supplier':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 text-blue-800 border border-blue-200/60 dark:bg-blue-500/20 dark:text-blue-300 dark:border-blue-500/30 px-2 py-0.5 text-[11px] font-semibold">
            <Truck size={11} /> Suplidor
          </span>
        )
      case 'loan':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-800 border border-amber-200/60 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/30 px-2 py-0.5 text-[11px] font-semibold">
            <Landmark size={11} /> Préstamo
          </span>
        )
      case 'credit_card':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-purple-100 text-purple-800 border border-purple-200/60 dark:bg-purple-500/20 dark:text-purple-300 dark:border-purple-500/30 px-2 py-0.5 text-[11px] font-semibold">
            <CreditCard size={11} /> Tarjeta
          </span>
        )
      case 'service':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-cyan-100 text-cyan-800 border border-cyan-200/60 dark:bg-cyan-500/20 dark:text-cyan-300 dark:border-cyan-500/30 px-2 py-0.5 text-[11px] font-semibold">
            <Zap size={11} /> Servicio
          </span>
        )
      default:
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-stone-100 text-stone-700 border border-stone-200/80 dark:bg-sand-200/10 dark:text-sand-200 dark:border-white/10 px-2 py-0.5 text-[11px] font-semibold">
            Otro Pasivo
          </span>
        )
    }
  }

  return (
    <div className="space-y-8 pb-16">
      <PageTitle
        title="Cuentas por Cobrar & Pagar"
        sub="Control financiero de créditos otorgados a clientes y compromisos de pago con suplidores, préstamos, tarjetas y servicios"
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/admin/venta"
              className="btn-primary btn-sm inline-flex items-center gap-1.5"
            >
              <Plus size={15} /> Nueva venta
            </Link>
            <button
              type="button"
              onClick={() => setModalNewPayable(true)}
              className="btn-primary btn-sm !bg-rose-700 hover:!bg-rose-600 !border-rose-700 inline-flex items-center gap-1.5 text-white font-bold shadow-sm"
            >
              <Plus size={15} /> Registrar cuenta por pagar
            </button>
          </div>
        }
      />

      {/* ================= TARJETAS KPI DE RESUMEN GLOBAL ================= */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {/* Total por cobrar */}
        <div className="rounded-3xl border border-emerald-200 bg-white dark:border-emerald-500/25 dark:bg-emerald-950/20 p-5 backdrop-blur-xl shadow-sm dark:shadow-none">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300/80 flex items-center gap-1.5">
              <ArrowDownLeft size={14} className="text-emerald-600 dark:text-emerald-400" />
              Por Cobrar (Clientes)
            </span>
            <span className="rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200/60 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-transparent px-2 py-0.5 text-[10px] font-mono font-bold">
              {orders.length} facturas
            </span>
          </div>
          <p className="font-display text-3xl font-extrabold tracking-tight text-stone-900 dark:text-emerald-100 mt-2 tabular-nums">
            {money(totalPorCobrar)}
          </p>
          <span className="text-xs text-stone-500 dark:text-emerald-300/60 mt-1 block font-medium">
            {vencidos.length > 0 ? `${vencidos.length} facturas vencidas` : 'Todas al día'}
          </span>
        </div>

        {/* Total por pagar */}
        <div className="rounded-3xl border border-rose-200 bg-white dark:border-rose-500/25 dark:bg-rose-950/20 p-5 backdrop-blur-xl shadow-sm dark:shadow-none">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300/80 flex items-center gap-1.5">
              <ArrowUpRight size={14} className="text-rose-600 dark:text-rose-400" />
              Por Pagar (Deudas & Suplidores)
            </span>
            <span className="rounded-full bg-rose-100 text-rose-800 border border-rose-200/60 dark:bg-rose-500/20 dark:text-rose-300 dark:border-transparent px-2 py-0.5 text-[10px] font-mono font-bold">
              {payablesPendientes.length + payablesVencidos.length} pendientes
            </span>
          </div>
          <p className="font-display text-3xl font-extrabold tracking-tight text-stone-900 dark:text-rose-100 mt-2 tabular-nums">
            {money(totalPorPagar)}
          </p>
          <span className="text-xs text-stone-500 dark:text-rose-300/60 mt-1 block font-medium">
            {payablesVencidos.length > 0 ? `${payablesVencidos.length} deudas vencidas` : 'Compromisos al día'}
          </span>
        </div>

        {/* Balance de Posición Neta */}
        <div className="rounded-3xl border border-black/10 bg-white dark:border-white/10 dark:bg-white/[0.03] p-5 backdrop-blur-xl shadow-sm dark:shadow-none">
          <span className="text-[11px] font-bold uppercase tracking-wider text-stone-500 dark:text-sand-200/50 block">
            Posición Neta (Cobros − Deudas)
          </span>
          <p
            className={`font-display text-3xl font-extrabold tracking-tight mt-2 tabular-nums ${
              totalPorCobrar - totalPorPagar >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {money(totalPorCobrar - totalPorPagar)}
          </p>
          <span className="text-xs text-stone-500 dark:text-sand-200/60 mt-1 block font-medium">
            Liquidez resultante al saldar cuentas
          </span>
        </div>
      </div>

      {/* ================= SELECTOR DE APARTADO: POR COBRAR VS POR PAGAR ================= */}
      <div className="flex border-b border-stone-200 dark:border-white/10">
        <button
          type="button"
          onClick={() => setMainSection('cobrar')}
          className={`flex-1 sm:flex-initial pb-3.5 px-6 font-display text-base sm:text-lg font-bold transition-all relative flex items-center justify-center gap-2 ${
            mainSection === 'cobrar'
              ? 'text-emerald-700 border-b-2 border-emerald-600 dark:text-emerald-300 dark:border-emerald-400'
              : 'text-stone-500 hover:text-stone-900 dark:text-sand-200/50 dark:hover:text-sand-100'
          }`}
        >
          <ArrowDownLeft size={18} className={mainSection === 'cobrar' ? 'text-emerald-600 dark:text-emerald-400' : 'text-stone-400 dark:text-sand-200/40'} />
          <span>Por cobrar</span>
          <span className="ml-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200/60 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-transparent px-2 py-0.5 text-xs font-mono font-bold">
            {orders.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setMainSection('pagar')}
          className={`flex-1 sm:flex-initial pb-3.5 px-6 font-display text-base sm:text-lg font-bold transition-all relative flex items-center justify-center gap-2 ${
            mainSection === 'pagar'
              ? 'text-rose-700 border-b-2 border-rose-600 dark:text-rose-300 dark:border-rose-400'
              : 'text-stone-500 hover:text-stone-900 dark:text-sand-200/50 dark:hover:text-sand-100'
          }`}
        >
          <ArrowUpRight size={18} className={mainSection === 'pagar' ? 'text-rose-600 dark:text-rose-400' : 'text-stone-400 dark:text-sand-200/40'} />
          <span>Por pagar</span>
          <span className="ml-1 rounded-full bg-rose-100 text-rose-800 border border-rose-200/60 dark:bg-rose-500/20 dark:text-rose-300 dark:border-transparent px-2 py-0.5 text-xs font-mono font-bold">
            {payablesPendientes.length + payablesVencidos.length}
          </span>
        </button>
      </div>

      {/* ================= CONTENIDO: APARTADO POR COBRAR ================= */}
      {mainSection === 'cobrar' && (
        <div className="space-y-6 animate-fade-in">
          {/* Barra de Filtros Liquid Glass */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 rounded-2xl border border-black/10 bg-white dark:border-white/10 dark:bg-white/[0.02] p-3 backdrop-blur-xl shadow-sm dark:shadow-none">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-stone-400 dark:text-sand-200/40" />
              <input
                type="text"
                placeholder="Buscar por cliente o número de factura..."
                value={searchCobrar}
                onChange={(e) => setSearchCobrar(e.target.value)}
                className="w-full rounded-xl border border-stone-200 bg-stone-50/80 pl-9 pr-3 py-2 text-xs text-stone-900 placeholder:text-stone-400 outline-none focus:border-army-500 focus:bg-white dark:border-white/10 dark:bg-white/[0.03] dark:text-sand-100 dark:placeholder:text-sand-200/30 dark:focus:border-white/20"
              />
            </div>

            {/* Pestañas Activos / Vencidos estilo Pill */}
            <div className="inline-flex rounded-xl bg-stone-100/90 border border-stone-200/80 p-1 dark:bg-black/30 dark:border-white/10 self-start sm:self-auto text-xs shadow-inner dark:shadow-none">
              <button
                type="button"
                onClick={() => setTabCobrar('activos')}
                className={`px-4 py-1.5 font-bold rounded-lg transition-all ${
                  tabCobrar === 'activos'
                    ? 'bg-white text-emerald-800 border border-emerald-600/30 shadow-sm dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/40'
                    : 'text-stone-600 hover:text-stone-900 hover:bg-white/60 dark:text-sand-200/50 dark:hover:text-sand-100 dark:hover:bg-transparent font-semibold'
                }`}
              >
                Al día ({activos.length})
              </button>
              <button
                type="button"
                onClick={() => setTabCobrar('vencidos')}
                className={`px-4 py-1.5 font-bold rounded-lg transition-all ${
                  tabCobrar === 'vencidos'
                    ? 'bg-white text-rose-700 border border-rose-500/30 shadow-sm dark:bg-rose-900/60 dark:text-rose-200 dark:border-rose-500/30'
                    : 'text-stone-600 hover:text-stone-900 hover:bg-white/60 dark:text-sand-200/50 dark:hover:text-sand-100 dark:hover:bg-transparent font-semibold'
                }`}
              >
                Vencidos ({vencidos.length})
              </button>
            </div>
          </div>

          {/* Tabla Liquid Glass de Cobros */}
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
                  {loadingCredits ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-sm text-sand-200/40">
                        Cargando créditos por cobrar…
                      </td>
                    </tr>
                  ) : filteredCobrarList.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-16 text-center">
                        <div className="max-w-xs mx-auto space-y-3">
                          <div className="grid h-16 w-16 place-items-center rounded-3xl bg-emerald-50 border border-emerald-200 text-emerald-600 dark:bg-emerald-500/10 dark:border-emerald-500/20 dark:text-emerald-400 mx-auto shadow-sm dark:shadow-none">
                            <CheckCircle2 size={32} />
                          </div>
                          <p className="font-display text-lg font-bold text-stone-900 dark:text-sand-50">
                            No tienes deudas por cobrar
                          </p>
                          <p className="text-xs text-stone-500 dark:text-sand-200/60">
                            Cuando vendas a crédito a tus clientes desde el Punto de Venta, aparecerán aquí para control de abonos.
                          </p>
                          <Link
                            href="/admin/venta"
                            className="btn-primary inline-flex items-center gap-2 !px-5 !py-2.5 text-xs font-bold shadow-lift"
                          >
                            <Plus size={15} /> Nueva venta
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filteredCobrarList.map((order) => {
                      const dueDateObj = order.due_date
                        ? new Date(order.due_date)
                        : new Date(new Date(order.created_at).getTime() + 30 * 24 * 60 * 60 * 1000)
                      const isOverdue = dueDateObj < now

                      return (
                        <tr key={order.id} className="hover:bg-white/[0.02] transition">
                          <td className={`${td} font-medium font-mono text-stone-900 dark:text-sand-50`}>
                            #{order.order_number || order.id.slice(0, 6)}
                          </td>
                          <td className={td}>
                            <span className="font-semibold text-stone-900 dark:text-sand-50 block">
                              {order.customer_name || 'Cliente general'}
                            </span>
                            {order.customer_phone && (
                              <span className="text-[11px] text-stone-500 dark:text-sand-200/50 block">
                                Tel: {order.customer_phone}
                              </span>
                            )}
                          </td>
                          <td className={`${td} text-right font-mono text-stone-600 dark:text-sand-200/70`}>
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
                              className="inline-flex items-center gap-1 rounded-xl border border-emerald-600/30 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200 dark:hover:bg-emerald-500/25 transition shadow-sm"
                            >
                              <DollarSign size={13} /> Abonar
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setDateOrder(order)
                                setNewDueDate(dueDateObj.toISOString().split('T')[0])
                              }}
                              className="inline-flex items-center gap-1 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-sand-200 dark:hover:bg-white/10 transition shadow-sm dark:shadow-none"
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
        </div>
      )}

      {/* ================= CONTENIDO: APARTADO POR PAGAR ================= */}
      {mainSection === 'pagar' && (
        <div className="space-y-6 animate-fade-in">
          {/* Barra Superior con Botón de Creación y Filtros */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="font-display text-xl font-bold tracking-wide text-stone-900 dark:text-sand-50">
                Compromisos & Cuentas por Pagar
              </h3>
              <p className="text-xs text-stone-500 dark:text-sand-200/60 mt-0.5">
                Lleva un control estricto de deudas con suplidores de fragancias, cuotas de préstamos, saldos de tarjetas y facturas de servicios.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setModalNewPayable(true)}
              className="self-start sm:self-auto inline-flex items-center gap-2 rounded-2xl bg-rose-700 hover:bg-rose-600 text-white font-bold px-4 py-2.5 shadow-md border border-rose-700 transition active:scale-95 text-xs sm:text-sm"
            >
              <Plus size={16} />
              <span>Registrar Cuenta por Pagar</span>
            </button>
          </div>

          {/* Filtros: Categorías, Estados y Buscador */}
          <div className="card p-3.5 space-y-3">
            {/* Píldoras de Categoría */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
              <span className="text-[10px] font-bold uppercase tracking-wider text-stone-500 dark:text-sand-200/50 mr-1 shrink-0">
                Filtrar por:
              </span>
              {[
                { key: 'todos', label: 'Todas' },
                { key: 'supplier', label: '🏭 Suplidores' },
                { key: 'loan', label: '🏦 Préstamos' },
                { key: 'credit_card', label: '💳 Tarjetas' },
                { key: 'service', label: '⚡ Servicios' },
                { key: 'other', label: '📦 Otros' },
              ].map((c) => (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setCategoryPagar(c.key)}
                  className={`px-3 py-1 rounded-xl text-xs font-semibold whitespace-nowrap transition border ${
                    categoryPagar === c.key
                      ? 'bg-rose-50 text-rose-800 border-rose-300 shadow-sm font-bold dark:bg-rose-500/20 dark:text-rose-300 dark:border-rose-500/40'
                      : 'border-stone-200 bg-stone-100/80 text-stone-700 hover:bg-stone-200/80 hover:text-stone-900 dark:border-white/5 dark:bg-white/[0.03] dark:text-sand-200/60 dark:hover:bg-white/[0.08] dark:hover:text-white'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2 border-t border-stone-200 dark:border-white/5">
              {/* Buscador */}
              <div className="relative flex-1">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-stone-400 dark:text-sand-200/40" />
                <input
                  type="text"
                  placeholder="Buscar por acreedor, suplidor, concepto o referencia..."
                  value={searchPagar}
                  onChange={(e) => setSearchPagar(e.target.value)}
                  className="w-full rounded-xl border border-stone-200 bg-stone-50/80 pl-9 pr-3 py-2 text-xs text-stone-900 placeholder:text-stone-400 outline-none focus:border-army-500 focus:bg-white dark:border-white/10 dark:bg-white/[0.03] dark:text-sand-100 dark:placeholder:text-sand-200/30 dark:focus:border-white/20"
                />
              </div>

              {/* Pestañas de Estado */}
              <div className="inline-flex rounded-xl bg-stone-100/90 border border-stone-200/80 p-1 dark:bg-black/30 dark:border-white/10 self-start sm:self-auto text-xs shadow-inner dark:shadow-none">
                <button
                  type="button"
                  onClick={() => setTabPagar('pendientes')}
                  className={`px-3.5 py-1.5 font-bold rounded-lg transition ${
                    tabPagar === 'pendientes'
                      ? 'bg-white text-emerald-800 border border-emerald-600/30 shadow-sm dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/40'
                      : 'text-stone-600 hover:text-stone-900 hover:bg-white/60 dark:text-sand-200/50 dark:hover:text-sand-100 dark:hover:bg-transparent font-semibold'
                  }`}
                >
                  Al día ({payablesPendientes.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTabPagar('vencidos')}
                  className={`px-3.5 py-1.5 font-bold rounded-lg transition ${
                    tabPagar === 'vencidos'
                      ? 'bg-white text-rose-700 border border-rose-500/30 shadow-sm dark:bg-rose-900/60 dark:text-rose-200 dark:border-rose-500/30'
                      : 'text-stone-600 hover:text-stone-900 hover:bg-white/60 dark:text-sand-200/50 dark:hover:text-sand-100 dark:hover:bg-transparent font-semibold'
                  }`}
                >
                  Vencidas ({payablesVencidos.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTabPagar('pagados')}
                  className={`px-3.5 py-1.5 font-bold rounded-lg transition ${
                    tabPagar === 'pagados'
                      ? 'bg-white text-emerald-800 border border-emerald-600/30 shadow-sm dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/40'
                      : 'text-stone-600 hover:text-stone-900 hover:bg-white/60 dark:text-sand-200/50 dark:hover:text-sand-100 dark:hover:bg-transparent font-semibold'
                  }`}
                >
                  Saldadas ({payablesPagados.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTabPagar('todos')}
                  className={`px-3.5 py-1.5 font-bold rounded-lg transition ${
                    tabPagar === 'todos'
                      ? 'bg-white text-stone-900 border border-stone-300 shadow-sm dark:bg-white/[0.12] dark:text-sand-50 dark:border-white/20'
                      : 'text-stone-600 hover:text-stone-900 hover:bg-white/60 dark:text-sand-200/50 dark:hover:text-sand-100 dark:hover:bg-transparent font-semibold'
                  }`}
                >
                  Todas ({payables.length})
                </button>
              </div>
            </div>
          </div>

          {/* Tabla Liquid Glass de Cuentas por Pagar */}
          <LiquidCard>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm text-sand-100">
                <thead>
                  <tr className="border-b border-white/[0.08]">
                    <th className={th}>ACREEDOR / ENTIDAD</th>
                    <th className={th}>CATEGORÍA</th>
                    <th className={th}>CONCEPTO / MOTIVO</th>
                    <th className={`${th} text-right`}>TOTAL</th>
                    <th className={`${th} text-right`}>SALDO PENDIENTE</th>
                    <th className={th}>VENCIMIENTO</th>
                    <th className={`${th} text-right`}>ACCIONES</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04]">
                  {loadingPayables ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-sm text-sand-200/40">
                        Cargando cuentas por pagar…
                      </td>
                    </tr>
                  ) : filteredPagarList.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-16 text-center">
                        <div className="max-w-xs mx-auto space-y-3">
                          <div className="grid h-16 w-16 place-items-center rounded-3xl bg-rose-50 border border-rose-200 text-rose-600 dark:bg-rose-500/10 dark:border-rose-500/20 dark:text-rose-400 mx-auto shadow-sm dark:shadow-none">
                            <Banknote size={32} />
                          </div>
                          <p className="font-display text-lg font-bold text-stone-900 dark:text-sand-50">
                            No hay cuentas por pagar aquí
                          </p>
                          <p className="text-xs text-stone-500 dark:text-sand-200/60">
                            Presiona el botón para asentar facturas pendientes de suplidores, cuotas de préstamos, saldos de tarjetas o servicios.
                          </p>
                          <button
                            type="button"
                            onClick={() => setModalNewPayable(true)}
                            className="inline-flex items-center gap-1.5 rounded-full bg-rose-700 hover:bg-rose-600 px-4 py-2 text-xs font-bold text-white transition shadow active:scale-95"
                          >
                            <Plus size={14} /> Registrar Cuenta por Pagar
                          </button>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filteredPagarList.map((p) => {
                      const isPaid = p.status === 'paid' || p.pending_amount <= 0
                      const isOverdue = !isPaid && p.due_date ? new Date(p.due_date) < now : false

                      return (
                        <tr key={p.id} className="hover:bg-white/[0.02] transition">
                          <td className={td}>
                            <span className="font-semibold text-stone-900 dark:text-sand-50 block">{p.creditor_name}</span>
                            {p.reference_number && (
                              <span className="text-[11px] font-mono text-sand-200/50 block">
                                Ref: {p.reference_number}
                              </span>
                            )}
                          </td>
                          <td className={td}>{categoryBadge(p.category)}</td>
                          <td className={`${td} max-w-xs`}>
                            <p className="text-xs text-sand-100 truncate">{p.concept}</p>
                            {p.notes && <p className="text-[11px] text-sand-200/40 truncate">{p.notes}</p>}
                          </td>
                          <td className={`${td} text-right font-mono text-stone-600 dark:text-sand-200/70`}>
                            {money(p.total_amount)}
                          </td>
                          <td
                            className={`td text-right font-mono font-bold ${
                              isPaid ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {money(p.pending_amount)}
                          </td>
                          <td className={td}>
                            <div className="flex items-center gap-2">
                              {isPaid ? (
                                <Badge tone="green">Saldado</Badge>
                              ) : (
                                <Badge tone={isOverdue ? 'red' : 'amber'}>
                                  {isOverdue ? 'Vencido' : 'Pendiente'}
                                </Badge>
                              )}
                              <span className="text-xs text-sand-200/50 whitespace-nowrap">
                                {p.due_date ? formatFechaLocal(p.due_date) : 'Sin plazo fijado'}
                              </span>
                            </div>
                          </td>
                          <td className={`${td} text-right space-x-1.5 whitespace-nowrap`}>
                            {!isPaid && (
                              <button
                                type="button"
                                onClick={() => {
                                  setModalPayPayable(p)
                                  setPayAmount(p.pending_amount)
                                }}
                                className="inline-flex items-center gap-1 rounded-xl border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-800 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200 dark:hover:bg-rose-500/25 transition shadow-sm"
                              >
                                <DollarSign size={13} /> Pagar / Abonar
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditPayableModal(p)}
                              className="inline-flex items-center gap-1 rounded-xl border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-sand-200 dark:hover:bg-white/10 transition shadow-sm dark:shadow-none"
                            >
                              <Edit2 size={12} /> Editar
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
        </div>
      )}

      {/* ================= MODAL: REGISTRAR CUENTA POR PAGAR ================= */}
      {modalNewPayable && (
        <Modal
          title="Registrar Cuenta por Pagar"
          onClose={() => setModalNewPayable(false)}
          footer={
            <div className="flex items-center justify-center gap-3 w-full">
              <button
                type="button"
                onClick={() => setModalNewPayable(false)}
                className="rounded-full border border-white/10 px-4 py-2 text-xs font-semibold text-sand-200 hover:bg-white/10"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleCreatePayable}
                disabled={submittingPayable}
                className="btn-primary !bg-rose-700 hover:!bg-rose-600 text-white !px-5 !py-2 text-xs"
              >
                {submittingPayable ? 'Guardando…' : 'Crear Cuenta por Pagar'}
              </button>
            </div>
          }
        >
          <form onSubmit={handleCreatePayable} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Tipo / Categoría *">
                <select
                  className="field !py-2 text-sm"
                  value={newPayCategory}
                  onChange={(e) => {
                    const c = e.target.value as PayableCategory
                    setNewPayCategory(c)
                  }}
                >
                  <option value="supplier">🏭 Suplidor / Proveedor</option>
                  <option value="loan">🏦 Préstamo Bancario / Personal</option>
                  <option value="credit_card">💳 Tarjeta de Crédito</option>
                  <option value="service">⚡ Servicio (Luz, Internet, Alquiler...)</option>
                  <option value="other">📦 Otro Pasivo / Deuda</option>
                </select>
              </Field>

              {newPayCategory === 'supplier' && (suppliers.data ?? []).length > 0 ? (
                <Field label="Elegir Suplidor existente (opcional)">
                  <select
                    className="field !py-2 text-sm"
                    value={newPaySupplierId}
                    onChange={(e) => {
                      const sid = e.target.value
                      setNewPaySupplierId(sid)
                      const sup = (suppliers.data ?? []).find((s) => s.id === sid)
                      if (sup) setNewPayCreditor(sup.name)
                    }}
                  >
                    <option value="">Seleccionar suplidor…</option>
                    {(suppliers.data ?? []).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </Field>
              ) : (
                <Field label="Acreedor / Entidad *">
                  <input
                    type="text"
                    required
                    placeholder="Ej. Banco BHD, Distribuidora XYZ, Edeeste..."
                    value={newPayCreditor}
                    onChange={(e) => setNewPayCreditor(e.target.value)}
                    className="field !py-2 text-sm"
                  />
                </Field>
              )}
            </div>

            {newPayCategory === 'supplier' && (suppliers.data ?? []).length > 0 && (
              <Field label="Nombre del Suplidor / Acreedor *">
                <input
                  type="text"
                  required
                  placeholder="Ej. Suplidora Central SRL"
                  value={newPayCreditor}
                  onChange={(e) => setNewPayCreditor(e.target.value)}
                  className="field !py-2 text-sm"
                />
              </Field>
            )}

            <Field label="Concepto / Detalle de la Deuda *">
              <input
                type="text"
                required
                placeholder="Ej. Factura compra lote fragancias árabes, Cuota 4/12 préstamo..."
                value={newPayConcept}
                onChange={(e) => setNewPayConcept(e.target.value)}
                className="field !py-2 text-sm"
              />
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Monto Total (RD$) *">
                <input
                  type="number"
                  min="1"
                  step="any"
                  required
                  placeholder="Ej. 25000"
                  value={newPayTotal}
                  onChange={(e) => {
                    setNewPayTotal(e.target.value)
                    if (!newPayPending) setNewPayPending(e.target.value)
                  }}
                  className="field font-mono font-bold text-base !py-2 text-rose-300"
                />
              </Field>

              <Field label="Saldo Pendiente Inicial (RD$)">
                <input
                  type="number"
                  min="0"
                  step="any"
                  placeholder="Por defecto igual al total"
                  value={newPayPending}
                  onChange={(e) => setNewPayPending(e.target.value)}
                  className="field font-mono text-sm !py-2"
                />
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Fecha Límite / Vencimiento">
                <input
                  type="date"
                  value={newPayDueDate}
                  onChange={(e) => setNewPayDueDate(e.target.value)}
                  className="field !py-2 text-sm font-mono"
                />
              </Field>

              <Field label="No. Factura / Referencia / Contrato">
                <input
                  type="text"
                  placeholder="Ej. B010004521 / Ref: 98124"
                  value={newPayRef}
                  onChange={(e) => setNewPayRef(e.target.value)}
                  className="field !py-2 text-xs font-mono"
                />
              </Field>
            </div>

            <Field label="Notas adicionales">
              <input
                type="text"
                placeholder="Condiciones de pago, cuenta bancaria para transferir, etc."
                value={newPayNotes}
                onChange={(e) => setNewPayNotes(e.target.value)}
                className="field !py-2 text-xs"
              />
            </Field>
          </form>
        </Modal>
      )}

      {/* ================= MODAL: PAGAR / ABONAR A CUENTA POR PAGAR ================= */}
      {modalPayPayable && (
        <Modal
          title={`Abonar / Pagar a ${modalPayPayable.creditor_name}`}
          onClose={() => setModalPayPayable(null)}
          footer={
            <div className="flex items-center justify-center gap-3 w-full">
              <button
                type="button"
                onClick={() => setModalPayPayable(null)}
                className="rounded-full border border-white/10 px-4 py-2 text-xs font-semibold text-sand-200 hover:bg-white/10"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handlePayPayable}
                disabled={submittingPayable}
                className="btn-primary !bg-rose-700 hover:!bg-rose-600 text-white !px-5 !py-2 text-xs"
              >
                {submittingPayable ? 'Procesando…' : 'Registrar Pago'}
              </button>
            </div>
          }
        >
          <form onSubmit={handlePayPayable} className="space-y-4">
            <div className="rounded-2xl border border-rose-200 bg-rose-50/80 dark:border-rose-500/20 dark:bg-rose-950/20 p-4 text-xs space-y-1.5 shadow-sm dark:shadow-none">
              <p className="text-rose-700 dark:text-rose-300 font-bold uppercase tracking-wider text-[11px]">
                {modalPayPayable.creditor_name}
              </p>
              <p className="text-stone-800 dark:text-sand-100 font-medium">{modalPayPayable.concept}</p>
              <div className="flex justify-between items-baseline pt-2 border-t border-rose-200 dark:border-rose-500/20 text-sm">
                <span className="text-stone-500 dark:text-sand-200/60 font-medium">Saldo pendiente actual:</span>
                <span className="font-mono font-bold text-rose-700 dark:text-rose-300 text-base">
                  {money(modalPayPayable.pending_amount)}
                </span>
              </div>
            </div>

            <Field label="Monto a Pagar / Abonar (RD$) *">
              <input
                type="number"
                min="1"
                max={modalPayPayable.pending_amount}
                step="any"
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value === '' ? '' : Number(e.target.value))}
                className="field font-mono font-bold text-lg text-rose-300 !py-2.5"
              />
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Forma de pago de salida">
                <select
                  className="field !py-2 text-sm"
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value)}
                >
                  <option value="transferencia">Transferencia bancaria</option>
                  <option value="efectivo">Efectivo de caja chica</option>
                  <option value="tarjeta">Tarjeta de débito/crédito</option>
                </select>
              </Field>

              <Field label="No. Comprobante / Ref bancaria">
                <input
                  type="text"
                  placeholder="Ej. Transferencia #981240"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  className="field !py-2 text-xs font-mono"
                />
              </Field>
            </div>

            <Field label="Notas del abono">
              <input
                type="text"
                placeholder="Detalle o comprobante de pago..."
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                className="field !py-2 text-xs"
              />
            </Field>

            {/* Checkbox para asentar en gastos operativos */}
            <label className="flex items-center gap-2.5 p-3 rounded-xl border border-white/10 bg-white/[0.02] cursor-pointer hover:bg-white/[0.04] transition">
              <input
                type="checkbox"
                checked={payRegisterExpense}
                onChange={(e) => setPayRegisterExpense(e.target.checked)}
                className="h-4 w-4 rounded accent-rose-500"
              />
              <span className="text-xs text-sand-200">
                Asentar automáticamente como <strong>egreso / gasto operativo</strong> en el sistema
              </span>
            </label>
          </form>
        </Modal>
      )}

      {/* ================= MODAL: EDITAR CUENTA POR PAGAR ================= */}
      {modalEditPayable && (
        <Modal
          title="Editar Cuenta por Pagar"
          onClose={() => setModalEditPayable(null)}
          footer={
            <div className="flex items-center justify-between w-full">
              <button
                type="button"
                disabled={submittingPayable}
                onClick={() => { setConfirmDeletePayable(modalEditPayable); setModalEditPayable(null) }}
                className="btn-danger btn-sm flex items-center gap-1.5"
              >
                <Trash2 size={13} /> Eliminar Cuenta
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setModalEditPayable(null)}
                  className="btn-ghost btn-sm"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleSaveEditPayable}
                  disabled={submittingPayable}
                  className="btn-primary btn-sm !bg-rose-700 hover:!bg-rose-600 text-white"
                >
                  {submittingPayable ? 'Guardando…' : 'Guardar Cambios'}
                </button>
              </div>
            </div>
          }
        >
          <form onSubmit={handleSaveEditPayable} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Acreedor / Suplidor *">
                <input
                  type="text"
                  required
                  value={editPayCreditor}
                  onChange={(e) => setEditPayCreditor(e.target.value)}
                  className="field !py-2 text-sm"
                />
              </Field>

              <Field label="Categoría">
                <select
                  className="field !py-2 text-sm"
                  value={editPayCategory}
                  onChange={(e) => setEditPayCategory(e.target.value as PayableCategory)}
                >
                  <option value="supplier">🏭 Suplidor / Proveedor</option>
                  <option value="loan">🏦 Préstamo</option>
                  <option value="credit_card">💳 Tarjeta de Crédito</option>
                  <option value="service">⚡ Servicio</option>
                  <option value="other">📦 Otro Pasivo</option>
                </select>
              </Field>
            </div>

            <Field label="Concepto / Detalle *">
              <input
                type="text"
                required
                value={editPayConcept}
                onChange={(e) => setEditPayConcept(e.target.value)}
                className="field !py-2 text-sm"
              />
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Monto Total (RD$)">
                <input
                  type="number"
                  min="1"
                  required
                  value={editPayTotal}
                  onChange={(e) => setEditPayTotal(e.target.value)}
                  className="field font-mono text-sm !py-2"
                />
              </Field>

              <Field label="Saldo Pendiente (RD$)">
                <input
                  type="number"
                  min="0"
                  required
                  value={editPayPending}
                  onChange={(e) => setEditPayPending(e.target.value)}
                  className="field font-mono font-bold text-sm text-rose-300 !py-2"
                />
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Fecha de Vencimiento">
                <input
                  type="date"
                  value={editPayDueDate}
                  onChange={(e) => setEditPayDueDate(e.target.value)}
                  className="field !py-2 text-sm font-mono"
                />
              </Field>

              <Field label="No. Factura / Referencia">
                <input
                  type="text"
                  value={editPayRef}
                  onChange={(e) => setEditPayRef(e.target.value)}
                  className="field !py-2 text-xs font-mono"
                />
              </Field>
            </div>

            <Field label="Notas">
              <input
                type="text"
                value={editPayNotes}
                onChange={(e) => setEditPayNotes(e.target.value)}
                className="field !py-2 text-xs"
              />
            </Field>
          </form>
        </Modal>
      )}

      {/* ================= MODAL: ABONAR A CUENTA POR COBRAR (CLIENTES) ================= */}
      {selectedOrder && (
        <Modal
          title="Registrar Abono a Factura de Cliente"
          onClose={() => setSelectedOrder(null)}
          footer={
            <div className="flex items-center justify-center gap-3 w-full">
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
                Saldo pendiente:{' ' }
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
                className="field font-mono text-lg"
              />
            </Field>

            <Field label="Forma de Pago del Abono">
              <select
                value={abonoMetodo}
                onChange={(e) => setAbonoMetodo(e.target.value)}
                className="field"
              >
                <option value="efectivo" className="bg-army-950 text-white">
                  Efectivo en caja (Ingresa a la gaveta del turno)
                </option>
                <option value="transferencia" className="bg-army-950 text-white">
                  Transferencia bancaria
                </option>
                <option value="tarjeta" className="bg-army-950 text-white">
                  Tarjeta de débito / crédito (POS)
                </option>
              </select>
            </Field>

            <Field label="Nota / Referencia de Comprobante">
              <input
                type="text"
                placeholder="Ej: Transferencia Banco Popular, No. Aprobación 1234..."
                value={abonoNota}
                onChange={(e) => setAbonoNota(e.target.value)}
                className="field"
              />
            </Field>
          </form>
        </Modal>
      )}

      {/* ================= MODAL: EDITAR PLAZO DE CLIENTE ================= */}
      {dateOrder && (
        <Modal
          title="Modificar Fecha de Vencimiento de Cliente"
          onClose={() => setDateOrder(null)}
          footer={
            <div className="flex items-center justify-center gap-3 w-full">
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
                className="field font-mono"
              />
            </Field>
          </form>
        </Modal>
      )}

      {/* ================= MODAL CONFIRMAR ELIMINAR CUENTA POR PAGAR ================= */}
      {confirmDeletePayable && (
        <Modal
          title="Eliminar cuenta por pagar"
          onClose={() => setConfirmDeletePayable(null)}
          footer={
            <div className="flex gap-2 justify-end w-full">
              <button
                type="button"
                onClick={() => setConfirmDeletePayable(null)}
                className="btn-ghost btn-sm"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={submittingPayable}
                onClick={() => handleDeletePayable(confirmDeletePayable.id)}
                className="btn-danger btn-sm"
              >
                {submittingPayable ? 'Eliminando…' : 'Eliminar definitivamente'}
              </button>
            </div>
          }
        >
          <p className="text-sm text-sand-200/80">
            ¿Seguro que deseas eliminar la cuenta por pagar de <strong className="text-sand-50">{confirmDeletePayable.creditor_name}</strong> ({confirmDeletePayable.concept}) por {money(confirmDeletePayable.total_amount)}? Esta acción no se puede deshacer.
          </p>
        </Modal>
      )}
    </div>
  )
}
