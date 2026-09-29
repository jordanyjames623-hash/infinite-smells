'use client'

import { useState, useMemo, useEffect } from 'react'
import { useSearchParams } from 'next/navigation'
import { useAdmin } from '@/components/admin/AdminContext'
import { Badge, Field, LiquidCard, Loading, Modal, PageTitle, Stat, td, th } from '@/components/admin/ui'
import { useLoad, rows } from '@/components/admin/hooks'
import { money, todayStr } from '@/lib/format'
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  CreditCard,
  DollarSign,
  FileCheck,
  Landmark,
  Lock,
  Plus,
  Printer,
  RotateCcw,
  Sparkles,
  Trash2,
  TrendingDown,
  Unlock,
  User,
  Users,
  Wallet,
} from 'lucide-react'
import type { CashMovement, CashShift } from '@/lib/types'
import {
  openCashShiftAction,
  addCashMovementAction,
  closeCashShiftAction,
  fetchCashShiftDataAction,
  executeDailyClosingAction,
  fetchDailyClosingStatusAction,
  deleteCashMovementAction,
  clearShiftMovementsAction,
} from '@/actions/cash'

export default function CajaPage() {
  const searchParams = useSearchParams()
  const initialTab = searchParams.get('tab') === 'cierre_z' ? 'cierre_z' : 'turno'
  const [activeTab, setActiveTab] = useState<'turno' | 'cierre_z' | 'historial'>(initialTab)

  const { companyId, storeId, stores, profile, supabase, toast } = useAdmin()

  // Modales operativos
  const [modalOpenShift, setModalOpenShift] = useState(false)
  const [modalCloseShift, setModalCloseShift] = useState(false)
  const [modalMovement, setModalMovement] = useState(false)

  // Estados de Apertura con desglose de billetes y cajero asignado
  const [assignedCashierId, setAssignedCashierId] = useState('')
  const [b2000, setB2000] = useState<string>('')
  const [b1000, setB1000] = useState<string>('')
  const [b500, setB500] = useState<string>('')
  const [b200, setB200] = useState<string>('')
  const [b100, setB100] = useState<string>('')
  const [b50, setB50] = useState<string>('')
  const [coins, setCoins] = useState<string>('')
  const [openNotes, setOpenNotes] = useState('')

  // Estados de Movimiento manual
  const [moveType, setMoveType] = useState<'in' | 'out'>('out')
  const [moveAmount, setMoveAmount] = useState('')
  const [moveReason, setMoveReason] = useState('')

  // Estados de Cierre rápido de turno
  const [actualCash, setActualCash] = useState('')
  const [closeNotes, setCloseNotes] = useState('')

  // ================= ESTADOS DEL MÓDULO DE CIERRE Z INTEGRADO =================
  const [selectedDate, setSelectedDate] = useState(() => todayStr())
  const [initialFund, setInitialFund] = useState<number>(3000)
  const [countedCash, setCountedCash] = useState<number>(0)
  const [countedCards, setCountedCards] = useState<number>(0)
  const [closingNotes, setClosingNotes] = useState<string>('')
  const [isSavingClosing, setIsSavingClosing] = useState<boolean>(false)
  const [savedClosing, setSavedClosing] = useState<any>(null)
  const [forceEdit, setForceEdit] = useState<boolean>(false)

  // Carga de datos de turnos y movimientos
  const shiftData = useLoad(async () => {
    return fetchCashShiftDataAction({ storeId, companyId })
  }, [companyId, storeId])

  const activeShift = (shiftData.data?.activeShift as CashShift | null) ?? null
  const movements = (shiftData.data?.movements as CashMovement[]) ?? []
  const history = (shiftData.data?.history as any[]) ?? []
  const profiles = (shiftData.data?.profiles as any[]) ?? []

  // Sincronizar fondo inicial del turno activo hacia el cierre Z si está abierto
  useEffect(() => {
    if (activeShift?.initial_cash) {
      setInitialFund(Number(activeShift.initial_cash))
    }
  }, [activeShift])

  // Cargar órdenes del día seleccionado para el cuadre Z (solo cuando se consulta Cierre Z o Historial)
  const ordersData = useLoad(async () => {
    if (activeTab === 'turno') return []
    const start = new Date(`${selectedDate}T00:00:00`).toISOString()
    const end = new Date(new Date(`${selectedDate}T00:00:00`).getTime() + 86400000).toISOString()

    let q = supabase
      .from('orders')
      .select('id, total, payment_method, status, created_at, notes')
      .gte('created_at', start)
      .lt('created_at', end)
      .neq('status', 'cancelled')

    if (storeId) q = q.eq('store_id', storeId)
    return rows<any>(q)
  }, [selectedDate, storeId, activeTab])

  // Cargar gastos del día seleccionado (solo para Cierre Z o Historial)
  const expensesData = useLoad(async () => {
    if (activeTab === 'turno') return []
    const start = new Date(`${selectedDate}T00:00:00`).toISOString()
    const end = new Date(new Date(`${selectedDate}T00:00:00`).getTime() + 86400000).toISOString()

    let q = supabase
      .from('expenses')
      .select('id, amount, category, notes, created_at')
      .gte('created_at', start)
      .lt('created_at', end)

    if (storeId) q = q.eq('store_id', storeId)
    return rows<any>(q)
  }, [selectedDate, storeId, activeTab])

  // Cargar si ya se cerró el día seleccionado en la base de datos
  useEffect(() => {
    let active = true
    async function checkClosing() {
      if (!storeId || activeTab === 'turno') return
      try {
        const res = await fetchDailyClosingStatusAction(storeId, selectedDate)
        if (active && res.success && res.closing) {
          setSavedClosing(res.closing)
          if (res.closing.actual_cash !== null && res.closing.actual_cash !== undefined) {
            setCountedCash(Number(res.closing.actual_cash))
          }
          if (res.closing.initial_cash !== null && res.closing.initial_cash !== undefined) {
            setInitialFund(Number(res.closing.initial_cash))
          }
          if (res.closing.notes) {
            const userObs = res.closing.notes.replace(/\[CIERRE_Z:[^\]]+\]/g, '').replace(/Observaciones:\s*/, '').trim()
            if (userObs) setClosingNotes(userObs)
          }
        } else if (active) {
          setSavedClosing(null)
        }
      } catch (err) {
        console.warn('Error verificando cierre:', err)
      }
    }
    checkClosing()
    return () => {
      active = false
    }
  }, [storeId, selectedDate, activeTab])

  // Inicializar cajero por defecto con el usuario actual logueado
  useEffect(() => {
    if (!assignedCashierId && profile?.id) {
      setAssignedCashierId(profile.id)
    }
  }, [profile, assignedCashierId])

  // Cálculo en tiempo real del fondo inicial según billetes y menudos
  const calculatedTotalFund = useMemo(() => {
    const q2000 = Number(b2000) || 0
    const q1000 = Number(b1000) || 0
    const q500 = Number(b500) || 0
    const q200 = Number(b200) || 0
    const q100 = Number(b100) || 0
    const q50 = Number(b50) || 0
    const qCoins = Number(coins) || 0

    return (
      q2000 * 2000 +
      q1000 * 1000 +
      q500 * 500 +
      q200 * 200 +
      q100 * 100 +
      q50 * 50 +
      qCoins
    )
  }, [b2000, b1000, b500, b200, b100, b50, coins])

  // Cálculos de balance del turno activo
  const cashIn = movements.filter((m) => m.type === 'in').reduce((s, m) => s + Number(m.amount || 0), 0)
  const cashOut = movements.filter((m) => m.type === 'out').reduce((s, m) => s + Number(m.amount || 0), 0)
  const calculatedExpected = Number(activeShift?.initial_cash || 0) + cashIn - cashOut

  // Extraer nombre del cajero responsable del turno
  const currentCashierName = useMemo(() => {
    if (!activeShift) return ''
    if ((activeShift as any).cashier?.full_name) return (activeShift as any).cashier.full_name
    const match = activeShift.notes?.match(/Cajero:\s*([^·\n]+)/)
    if (match) return match[1].trim()
    const prof = profiles.find((p) => p.id === activeShift.user_id)
    return prof?.full_name || prof?.email || 'Personal en Turno'
  }, [activeShift, profiles])

  // Cómputo estadístico de órdenes y gastos para el Cierre Z
  const orders = ordersData.data ?? []
  const expenses = expensesData.data ?? []

  const statsZ = useMemo(() => {
    let cashSales = 0
    let cardSales = 0
    let transferSales = 0
    let legacyExpensesTotal = 0

    orders.forEach((o) => {
      const expMatch = o.notes?.match(/\[GASTO:amount=([\d.]+):category=([^\]]+)\]/)
      if (expMatch) {
        legacyExpensesTotal += Number(expMatch[1]) || 0
        return
      }
      if (o.notes?.includes('[COTIZACION:')) return

      const tot = Number(o.total || 0)

      if (o.notes?.includes('[VENTA_FLASH:')) {
        const flashMatch = o.notes?.match(/\[VENTA_FLASH:inv=([\d.]+):sale=([\d.]+):profit=([\d.]+)/)
        const profit = flashMatch ? Number(flashMatch[3]) || (tot - (Number(flashMatch[1]) || 0)) : tot
        cashSales += profit
        return
      }

      const m = (o.payment_method || '').toLowerCase()
      if (m.includes('card') || m.includes('tarjeta')) {
        cardSales += tot
      } else if (m.includes('transfer') || m.includes('banco')) {
        transferSales += tot
      } else {
        cashSales += tot
      }
    })

    const formalExpenses = expenses.reduce((acc: number, e: any) => acc + Number(e.amount || 0), 0)
    const totalExpenses = formalExpenses + legacyExpensesTotal
    const effectiveInitial = activeShift?.initial_cash ? Number(activeShift.initial_cash) : initialFund
    const expectedCash = effectiveInitial + cashSales - totalExpenses
    const cashDiff = countedCash - expectedCash
    const cardDiff = countedCards - cardSales

    return {
      cashSales,
      cardSales,
      transferSales,
      totalExpenses,
      expectedCash,
      cashDiff,
      cardDiff,
    }
  }, [orders, expenses, initialFund, activeShift, countedCash, countedCards])

  async function handleDeleteSingleMovement(id: string, reason: string) {
    if (!confirm(`¿Deseas eliminar el movimiento "${reason}"? Se recalculará el efectivo esperado.`)) return
    try {
      const res = await deleteCashMovementAction(id)
      if (!res.success) {
        return toast(res.error || 'Error al eliminar movimiento', 'err')
      }
      toast('Movimiento eliminado y saldo recalculado')
      shiftData.reload()
    } catch (e: any) {
      toast(e?.message || 'Error al eliminar', 'err')
    }
  }

  async function handleClearAllMovements() {
    if (!activeShift) return
    if (!confirm('¿Deseas vaciar TODOS los movimientos de este turno? El efectivo esperado volverá al fondo inicial.')) return
    try {
      const res = await clearShiftMovementsAction(activeShift.id)
      if (!res.success) {
        return toast(res.error || 'Error al vaciar movimientos', 'err')
      }
      toast('Movimientos de caja vaciados exitosamente')
      shiftData.reload()
    } catch (e: any) {
      toast(e?.message || 'Error al vaciar movimientos', 'err')
    }
  }

  const handlePrint = () => {
    window.print()
  }

  async function handleOpenShift(e: React.FormEvent) {
    e.preventDefault()
    if (!storeId) return toast('Selecciona una sucursal para abrir turno', 'err')
    if (calculatedTotalFund <= 0) return toast('Ingresa al menos una cantidad de billetes o menudos para el fondo inicial', 'err')

    const cashier = profiles.find((p) => p.id === assignedCashierId) || profile

    try {
      const res = await openCashShiftAction({
        companyId,
        storeId,
        initialCash: calculatedTotalFund,
        userId: assignedCashierId || profile.id,
        cashierName: cashier?.full_name || cashier?.email || 'Cajero',
        notes: openNotes.trim() || null,
        denominations: {
          b2000: Number(b2000) || 0,
          b1000: Number(b1000) || 0,
          b500: Number(b500) || 0,
          b200: Number(b200) || 0,
          b100: Number(b100) || 0,
          b50: Number(b50) || 0,
          coins: Number(coins) || 0,
        },
      })

      if (!res.success) {
        return toast(res.error || 'Error al abrir caja', 'err')
      }

      toast('Turno de caja abierto correctamente con su arqueo inicial')
      setModalOpenShift(false)
      setB2000('')
      setB1000('')
      setB500('')
      setB200('')
      setB100('')
      setB50('')
      setCoins('')
      setOpenNotes('')
      shiftData.reload()
    } catch (e: any) {
      toast(e?.message || 'Error al abrir caja', 'err')
    }
  }

  async function handleAddMovement(e: React.FormEvent) {
    e.preventDefault()
    if (!activeShift) return
    const amt = Number(moveAmount) || 0
    if (amt <= 0) return toast('El monto debe ser mayor a 0', 'err')
    if (!moveReason.trim()) return toast('Debes especificar el motivo del movimiento', 'err')

    try {
      const res = await addCashMovementAction({
        shiftId: activeShift.id,
        type: moveType,
        amount: amt,
        reason: moveReason.trim(),
      })
      if (!res.success) {
        return toast(res.error || 'Error al registrar movimiento', 'err')
      }
      toast('Movimiento de caja asentado')
      setModalMovement(false)
      setMoveAmount('')
      setMoveReason('')
      shiftData.reload()
    } catch (e: any) {
      toast(e?.message || 'Error al registrar movimiento', 'err')
    }
  }

  async function handleCloseShift(e: React.FormEvent) {
    e.preventDefault()
    if (!activeShift) return
    const actual = Number(actualCash) || 0

    try {
      const res = await closeCashShiftAction({
        shiftId: activeShift.id,
        actualCash: actual,
        calculatedExpected,
        notes: closeNotes.trim() || null,
      })
      if (!res.success) {
        return toast(res.error || 'Error al cerrar caja', 'err')
      }
      toast(`Turno cerrado con éxito. Diferencia: ${money(res.difference ?? 0)}`)
      setModalCloseShift(false)
      setActualCash('')
      setCloseNotes('')
      shiftData.reload()
    } catch (e: any) {
      toast(e?.message || 'Error al cerrar caja', 'err')
    }
  }

  const handleExecuteClosingZ = async () => {
    if (!storeId) {
      return toast('Debes seleccionar una sucursal activa para el cierre', 'err')
    }

    setIsSavingClosing(true)
    try {
      const res = await executeDailyClosingAction({
        companyId,
        storeId,
        date: selectedDate,
        initialFund,
        countedCash,
        countedCards,
        expectedCash: statsZ.expectedCash,
        cashDiff: statsZ.cashDiff,
        cardSales: statsZ.cardSales,
        cardDiff: statsZ.cardDiff,
        cashSales: statsZ.cashSales,
        transferSales: statsZ.transferSales,
        totalExpenses: statsZ.totalExpenses,
        notes: closingNotes.trim() || null,
      })

      if (!res.success) {
        return toast(res.error || 'Error al guardar el cierre de caja', 'err')
      }

      setSavedClosing(res.shift)
      setForceEdit(false)
      const diffText = statsZ.cashDiff === 0 ? 'Cuadre exacto (RD$0.00)' : statsZ.cashDiff > 0 ? `Sobrante: +${money(statsZ.cashDiff)}` : `Faltante: ${money(statsZ.cashDiff)}`
      toast(`¡Cierre Z registrado exitosamente en sistema! (${diffText})`)
      shiftData.reload()
    } catch (err: any) {
      toast(err?.message || 'Error inesperado al guardar el cierre', 'err')
    } finally {
      setIsSavingClosing(false)
    }
  }

  const currentStoreName = stores.find((s) => s.id === storeId)?.name ?? 'Sucursal actual'
  const isAlreadyClosed = Boolean(savedClosing && !forceEdit)

  return (
    <div className="space-y-6 animate-fade-in print:p-0 print:max-w-none print:m-0 pb-20">
      {/* CABECERA PRINCIPAL UNIFICADA (NO IMPRIMIBLE) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-5 print:hidden">
        <div>
          <span className="text-xs font-mono font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
            <Landmark size={14} /> Control Integral de Caja & Terminal
          </span>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-sand-50 mt-1">
            Turnos & Caja
          </h1>
          <p className="text-xs sm:text-sm text-sand-200/60 mt-1">
            Gestión completa de turnos en vivo, arqueo diario Z, desglose de billetes y comprobantes de cuadre en {currentStoreName}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeShift ? (
            <>
              <button
                type="button"
                onClick={() => setModalMovement(true)}
                className="flex items-center gap-1.5 rounded-2xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-sand-100 hover:bg-white/10 transition cursor-pointer"
              >
                <Plus size={14} className="text-emerald-400" />
                <span>+ Entrada / Retiro</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setCountedCash(calculatedExpected)
                  setActiveTab('cierre_z')
                }}
                className="flex items-center gap-1.5 rounded-2xl border border-rose-500/30 bg-rose-600/20 px-4 py-2 text-xs font-bold text-rose-200 hover:bg-rose-600/30 transition shadow-sm cursor-pointer"
              >
                <Lock size={14} />
                <span>Arqueo & Cierre Z</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setModalOpenShift(true)}
              className="flex items-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-4 py-2.5 text-xs shadow-lift transition active:scale-95 cursor-pointer"
            >
              <Unlock size={16} />
              <span>Abrir Turno de Caja</span>
            </button>
          )}

          <button
            type="button"
            onClick={handlePrint}
            className="flex items-center gap-1.5 rounded-2xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs font-bold text-sand-100 hover:bg-white/10 transition cursor-pointer"
            title="Imprimir comprobante o reporte de caja"
          >
            <Printer size={15} />
            <span className="hidden sm:inline">Imprimir</span>
          </button>
        </div>
      </div>

      {/* BARRA DE NAVEGACIÓN POR PESTAÑAS (NO IMPRIMIBLE) */}
      <div className="flex items-center gap-2 border-b border-white/10 pb-3 print:hidden">
        <button
          type="button"
          onClick={() => setActiveTab('turno')}
          className={`flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-bold transition cursor-pointer ${
            activeTab === 'turno'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
              : 'bg-white/[0.03] text-sand-200/60 hover:text-sand-100 border border-white/5'
          }`}
        >
          <Clock size={14} />
          <span>Turno en Vivo</span>
          {activeShift && (
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse ml-0.5" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('cierre_z')}
          className={`flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-bold transition cursor-pointer ${
            activeTab === 'cierre_z'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
              : 'bg-white/[0.03] text-sand-200/60 hover:text-sand-100 border border-white/5'
          }`}
        >
          <FileCheck size={14} />
          <span>Cierre de Día (Arqueo Z)</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('historial')}
          className={`flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-bold transition cursor-pointer ${
            activeTab === 'historial'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
              : 'bg-white/[0.03] text-sand-200/60 hover:text-sand-100 border border-white/5'
          }`}
        >
          <RotateCcw size={14} />
          <span>Historial de Cortes ({history.length})</span>
        </button>
      </div>

      {/* ================= CONTENIDO PESTAÑA 1: TURNO EN VIVO ================= */}
      {activeTab === 'turno' && (
        <div className="space-y-6">
          {shiftData.loading && !shiftData.data ? (
            <Loading error={shiftData.error} />
          ) : activeShift ? (
            <>
              {/* BANNER DEL TURNO ACTIVO */}
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-emerald-500/30 bg-emerald-950/25 p-5 backdrop-blur-xl shadow-lift">
                <div className="flex items-center gap-3.5">
                  <div className="grid h-12 w-12 place-items-center rounded-2xl border border-emerald-500/40 bg-emerald-500/20 text-emerald-300">
                    <Banknote size={24} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-display text-xl font-bold text-sand-50">Turno de Caja Abierto</h2>
                      <span className="flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" /> Operando
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-sand-200/70 mt-1">
                      <span className="flex items-center gap-1 font-semibold text-emerald-300">
                        <User size={13} /> Cajero: {currentCashierName}
                      </span>
                      <span>•</span>
                      <span>Sucursal: <strong>{currentStoreName}</strong></span>
                      <span>•</span>
                      <span>
                        Apertura:{' '}
                        {new Date(activeShift.opened_at).toLocaleTimeString('es-DO', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setModalMovement(true)}
                    className="rounded-2xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-sand-100 hover:bg-white/10 transition cursor-pointer"
                  >
                    <Plus size={14} className="inline mr-1 text-emerald-400" /> Registrar Movimiento
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCountedCash(calculatedExpected)
                      setActiveTab('cierre_z')
                    }}
                    className="rounded-2xl border border-rose-500/30 bg-rose-600/20 px-3.5 py-2 text-xs font-bold text-rose-200 hover:bg-rose-600/30 transition shadow-sm cursor-pointer"
                  >
                    <Lock size={14} className="inline mr-1" /> Ir a Cierre Z
                  </button>
                </div>
              </div>

              {/* MÉTRICAS DE CAJA EN VIVO */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Stat label="Fondo Inicial" value={money(activeShift.initial_cash)} sub="apertura de turno" />
                <Stat label="Ingresos Manuales" value={money(cashIn)} sub="aportes de cambio" />
                <Stat label="Retiros de Caja" value={money(cashOut)} sub="salidas / pagos" />
                <div className="relative isolate overflow-hidden rounded-3xl border border-emerald-500/30 bg-emerald-950/20 p-5 backdrop-blur-2xl shadow-lift">
                  <p className="text-[11px] font-semibold uppercase tracking-widest text-emerald-300">
                    Efectivo Esperado en Caja
                  </p>
                  <p className="mt-2 font-display text-2xl sm:text-3xl font-bold tracking-tight text-emerald-100 tabular-nums">
                    {money(calculatedExpected)}
                  </p>
                  <p className="mt-1 text-[11px] text-emerald-300/60">Balance calculado en tiempo real</p>
                </div>
              </div>

              {/* MOVIMIENTOS REGISTRADOS */}
              <LiquidCard>
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
                  <div>
                    <h3 className="font-display text-base font-bold text-sand-50">Movimientos del Turno</h3>
                    <span className="text-xs text-sand-200/50">
                      Turno aperturado a las{' '}
                      {new Date(activeShift.opened_at).toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  {movements.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearAllMovements}
                      className="text-xs font-semibold text-rose-400 hover:text-rose-300 flex items-center gap-1.5 px-3 py-1 rounded-xl border border-rose-500/20 bg-rose-500/10 hover:bg-rose-500/20 transition cursor-pointer"
                      title="Eliminar todos los movimientos de este turno"
                    >
                      <Trash2 size={13} />
                      <span>Vaciar movimientos</span>
                    </button>
                  )}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm text-sand-100">
                    <thead>
                      <tr className="border-b border-white/[0.08]">
                        <th className={th}>HORA</th>
                        <th className={th}>TIPO</th>
                        <th className={th}>MOTIVO</th>
                        <th className={`${th} text-right`}>MONTO</th>
                        <th className={`${th} text-right w-16`}>ACCIÓN</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.04]">
                      {movements.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-sm text-sand-200/40">
                            No hay movimientos manuales registrados en este turno.
                          </td>
                        </tr>
                      ) : (
                        movements.map((m) => (
                          <tr key={m.id} className="hover:bg-white/[0.02] transition">
                            <td className={`${td} text-xs text-sand-200/60 font-mono`}>
                              {new Date(m.created_at).toLocaleTimeString('es-DO', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </td>
                            <td className={td}>
                              {m.type === 'in' ? (
                                <span className="inline-flex items-center gap-1 text-emerald-300 text-xs font-semibold">
                                  <ArrowDownRight size={14} /> Entrada
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-rose-300 text-xs font-semibold">
                                  <ArrowUpRight size={14} /> Retiro
                                </span>
                              )}
                            </td>
                            <td className={`${td} text-sand-50 font-medium`}>{m.reason}</td>
                            <td
                              className={`${td} text-right font-mono font-bold ${
                                m.type === 'in' ? 'text-emerald-300' : 'text-rose-300'
                              }`}
                            >
                              {m.type === 'in' ? '+' : '-'} {money(m.amount)}
                            </td>
                            <td className={`${td} text-right`}>
                              <button
                                type="button"
                                onClick={() => handleDeleteSingleMovement(m.id, m.reason)}
                                className="p-1 rounded-lg text-rose-400/60 hover:text-rose-300 hover:bg-rose-500/10 transition cursor-pointer"
                                title="Eliminar este movimiento"
                              >
                                <Trash2 size={14} />
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </LiquidCard>
            </>
          ) : (
            <LiquidCard className="text-center py-12">
              <Wallet className="mx-auto h-12 w-12 text-sand-200/40 mb-3" />
              <h2 className="font-display text-2xl font-semibold text-sand-50">Caja cerrada en esta sucursal</h2>
              <p className="mt-2 text-sm text-sand-200/60 max-w-sm mx-auto">
                Abre el turno indicando el fondo inicial con el desglose de billetes y asigna el cajero responsable para comenzar a facturar en el POS.
              </p>
              <button
                type="button"
                onClick={() => setModalOpenShift(true)}
                className="btn-primary mt-6 inline-flex items-center gap-2 shadow-lift cursor-pointer"
              >
                <Unlock size={16} /> Abrir Turno de Caja
              </button>
            </LiquidCard>
          )}
        </div>
      )}

      {/* ================= CONTENIDO PESTAÑA 2: CIERRE DE DÍA (ARQUEO Z) ================= */}
      {activeTab === 'cierre_z' && (
        <div className="space-y-6">
          {/* BARRA DE FECHA Y ACCIONES DE CIERRE */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.02] p-4 print:hidden">
            <div className="flex items-center gap-2">
              <Calendar size={16} className="text-emerald-400" />
              <span className="text-xs font-bold text-sand-100">Fecha de cuadre:</span>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => {
                  setSelectedDate(e.target.value)
                  setForceEdit(false)
                }}
                className="rounded-xl border border-white/10 bg-black/40 px-3 py-1.5 text-xs font-mono font-bold text-sand-50 outline-none"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePrint}
                className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-xs font-bold text-sand-100 hover:bg-white/10 transition cursor-pointer"
              >
                <Printer size={14} /> Imprimir Comprobante Z
              </button>
            </div>
          </div>

          {/* BANNER DE ESTADO CUANDO YA ESTÁ CERRADO */}
          {isAlreadyClosed && (
            <div className="rounded-3xl border border-emerald-500/30 bg-emerald-950/20 p-5 backdrop-blur-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-lift print:hidden">
              <div className="flex items-center gap-3.5">
                <div className="grid h-12 w-12 place-items-center rounded-2xl bg-emerald-500/20 text-emerald-400 shrink-0">
                  <CheckCircle2 size={24} />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-display text-base font-bold text-emerald-200">
                      Cierre Z Asentado y Guardado en Base de Datos
                    </h3>
                    <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-mono font-extrabold text-emerald-300 border border-emerald-500/30">
                      CERRADO
                    </span>
                  </div>
                  <p className="text-xs text-sand-200/70 mt-0.5">
                    Sucursal: <span className="text-white font-semibold">{currentStoreName}</span> · Fecha: <span className="font-mono text-sand-100">{selectedDate}</span> · Cerrado a las {savedClosing.closed_at ? new Date(savedClosing.closed_at).toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit' }) : '—'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePrint}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 text-xs font-bold transition shadow-sm cursor-pointer"
                >
                  <Printer size={14} /> Imprimir Comprobante Z
                </button>
                <button
                  type="button"
                  onClick={() => setForceEdit(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-sand-200 px-3 py-2 text-xs font-semibold transition cursor-pointer"
                >
                  <RotateCcw size={13} /> Modificar Arqueo
                </button>
              </div>
            </div>
          )}

          {/* TARJETAS RESUMEN DE VENTAS POR MEDIO */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 print:hidden">
            <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-xl">
              <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                <Banknote size={13} /> Efectivo Cobrado
              </span>
              <p className="font-display text-xl sm:text-2xl font-bold text-sand-50 mt-1 tabular-nums">
                {money(statsZ.cashSales)}
              </p>
              <span className="text-[10px] text-sand-200/40">Fondo ini: {money(initialFund)}</span>
            </div>

            <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-xl">
              <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-blue-400">
                <CreditCard size={13} /> Tarjetas / POS
              </span>
              <p className="font-display text-xl sm:text-2xl font-bold text-sand-50 mt-1 tabular-nums">
                {money(statsZ.cardSales)}
              </p>
              <span className="text-[10px] text-sand-200/40">Lote Verifone</span>
            </div>

            <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-xl">
              <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-purple-400">
                <Building2 size={13} /> Transferencias
              </span>
              <p className="font-display text-xl sm:text-2xl font-bold text-sand-50 mt-1 tabular-nums">
                {money(statsZ.transferSales)}
              </p>
              <span className="text-[10px] text-sand-200/40">Bancos</span>
            </div>

            <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-xl">
              <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-rose-400">
                <TrendingDown size={13} /> Gastos / Salidas
              </span>
              <p className="font-display text-xl sm:text-2xl font-bold text-rose-300 mt-1 tabular-nums">
                -{money(statsZ.totalExpenses)}
              </p>
              <span className="text-[10px] text-sand-200/40">{expenses.length} egresos</span>
            </div>
          </div>

          {/* FORMULARIO DE CUADRE DEL CAJERO (OCULTO AL IMPRIMIR) */}
          <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur-xl space-y-6 print:hidden">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="font-display text-base font-bold text-sand-50">
                Arqueo Físico de Valores (Cajero)
              </h2>
              <span className="text-xs text-sand-200/60 flex items-center gap-1">
                <User size={13} /> {profile?.full_name || 'Cajero en turno'}
              </span>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="text-xs font-semibold text-sand-200/70 block mb-1">
                  Fondo inicial de apertura (RD$)
                </label>
                <input
                  type="number"
                  value={initialFund}
                  onChange={(e) => setInitialFund(Number(e.target.value) || 0)}
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs font-mono font-bold text-sand-100 outline-none focus:border-emerald-500/50"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-sand-200/70 block mb-1">
                  Efectivo real contado en gaveta (RD$)
                </label>
                <input
                  type="number"
                  value={countedCash || ''}
                  placeholder="0"
                  onChange={(e) => setCountedCash(Number(e.target.value) || 0)}
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs font-mono font-bold text-emerald-300 outline-none focus:border-emerald-500/50"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-sand-200/70 block mb-1">
                  Total cierre de lote Verifone (RD$)
                </label>
                <input
                  type="number"
                  value={countedCards || ''}
                  placeholder="0"
                  onChange={(e) => setCountedCards(Number(e.target.value) || 0)}
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs font-mono font-bold text-blue-300 outline-none focus:border-blue-500/50"
                />
              </div>
            </div>

            {/* COMPARATIVA DE CUADRE: DIFERENCIAS */}
            <div className="rounded-2xl border border-white/10 bg-black/30 p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/10 pb-3">
                <div>
                  <span className="text-xs text-sand-200/60 block">Efectivo Teórico Esperado en Caja:</span>
                  <span className="font-mono font-bold text-sand-50 text-sm">{money(statsZ.expectedCash)}</span>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-sand-200/80">Diferencia Efectivo:</span>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-mono font-extrabold ${
                      statsZ.cashDiff === 0
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                        : statsZ.cashDiff > 0
                        ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                        : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                    }`}
                  >
                    {statsZ.cashDiff === 0 ? '✓ CUADRADO EXACTO' : statsZ.cashDiff > 0 ? `+${money(statsZ.cashDiff)} (Sobrante)` : `${money(statsZ.cashDiff)} (Faltante)`}
                  </span>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-sand-200/60 block mb-1">
                  Observaciones o justificación de descuadre
                </label>
                <input
                  type="text"
                  placeholder="Ej. Se pagó RD$ 150 de delivery de caja chica..."
                  value={closingNotes}
                  onChange={(e) => setClosingNotes(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-sand-100 outline-none focus:border-white/20"
                />
              </div>
            </div>

            <button
              type="button"
              disabled={isSavingClosing}
              onClick={handleExecuteClosingZ}
              className="w-full flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-3 text-xs shadow-lift transition active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              <FileCheck size={16} />
              <span>{isSavingClosing ? 'Guardando y Asentando Cierre...' : isAlreadyClosed ? 'Actualizar y Guardar Cierre Z' : 'Realizar y Guardar Cierre Z del Día'}</span>
            </button>
          </div>

          {/* COMPROBANTE DE CIERRE Z FORMAL (VISIBLE Y LISTO PARA IMPRIMIR) */}
          <div className="rounded-3xl border border-white/10 bg-black/50 p-6 backdrop-blur-2xl space-y-4 print:border-none print:bg-white print:text-black print:p-0">
            <div className="border-b border-white/10 pb-3 text-center print:border-black/20">
              <p className="text-[10px] font-mono uppercase tracking-[0.25em] text-sand-200/50 print:text-black/60">
                INFINITE PLATFORM · COMPROBANTE OFICIAL
              </p>
              <h2 className="font-display text-xl font-bold text-sand-50 print:text-black">
                Cierre Z & Balance Diario de Turno
              </h2>
              <p className="text-xs text-sand-200/70 print:text-black/70">
                Sucursal: <strong>{currentStoreName}</strong> · Fecha: <strong>{selectedDate}</strong> · Cajero: <strong>{profile?.full_name || 'Personal en Turno'}</strong>
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs">
              <div className="space-y-1.5 border-r border-white/10 pr-4 print:border-black/20">
                <p className="font-bold text-sand-200/70 uppercase text-[10px] tracking-wider print:text-black/60">
                  Desglose de Ingresos
                </p>
                <div className="flex justify-between">
                  <span className="text-sand-200/70 print:text-black/70">Fondo Inicial Apertura:</span>
                  <span className="font-mono font-bold text-sand-50 print:text-black">{money(initialFund)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-sand-200/70 print:text-black/70">Ventas en Efectivo:</span>
                  <span className="font-mono font-bold text-emerald-400 print:text-black">+{money(statsZ.cashSales)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-sand-200/70 print:text-black/70">Gastos / Retiros Caja:</span>
                  <span className="font-mono font-bold text-rose-400 print:text-black">-{money(statsZ.totalExpenses)}</span>
                </div>
                <div className="flex justify-between pt-1 border-t border-white/10 print:border-black/20 font-bold">
                  <span className="text-sand-50 print:text-black">Efectivo Teórico Esperado:</span>
                  <span className="font-mono text-sand-50 print:text-black">{money(statsZ.expectedCash)}</span>
                </div>
              </div>

              <div className="space-y-1.5 pl-2">
                <p className="font-bold text-sand-200/70 uppercase text-[10px] tracking-wider print:text-black/60">
                  Cuadre Físico & POS
                </p>
                <div className="flex justify-between">
                  <span className="text-sand-200/70 print:text-black/70">Efectivo Contado en Gaveta:</span>
                  <span className="font-mono font-bold text-sand-50 print:text-black">{money(countedCash)}</span>
                </div>
                <div className="flex justify-between font-bold">
                  <span className="text-sand-200/80 print:text-black/80">Diferencia Efectivo:</span>
                  <span className={`font-mono ${statsZ.cashDiff === 0 ? 'text-emerald-400 print:text-black' : statsZ.cashDiff > 0 ? 'text-blue-400 print:text-black' : 'text-rose-400 print:text-black'}`}>
                    {statsZ.cashDiff === 0 ? 'RD$0.00 (Exacto)' : money(statsZ.cashDiff)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-sand-200/70 print:text-black/70">Tarjetas POS Registradas:</span>
                  <span className="font-mono text-sand-50 print:text-black">{money(statsZ.cardSales)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-sand-200/70 print:text-black/70">Transferencias Bancarias:</span>
                  <span className="font-mono text-sand-50 print:text-black">{money(statsZ.transferSales)}</span>
                </div>
              </div>
            </div>

            {closingNotes && (
              <div className="border-t border-white/10 pt-2 text-xs print:border-black/20">
                <span className="font-bold text-sand-200/60 print:text-black/60">Observaciones: </span>
                <span className="text-sand-100 italic print:text-black">{closingNotes}</span>
              </div>
            )}

            <div className="hidden print:grid grid-cols-2 gap-8 pt-8 mt-6 border-t border-black/20 text-center text-xs">
              <div>
                <div className="border-b border-black w-3/4 mx-auto mb-1"></div>
                <p className="font-bold">Firma del Cajero</p>
                <p className="text-[10px] text-black/60">{profile?.full_name || 'Cajero'}</p>
              </div>
              <div>
                <div className="border-b border-black w-3/4 mx-auto mb-1"></div>
                <p className="font-bold">Firma Supervisor / Admin</p>
                <p className="text-[10px] text-black/60">Verificado y Conforme</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= CONTENIDO PESTAÑA 3: HISTORIAL DE CORTES ================= */}
      {activeTab === 'historial' && (
        <LiquidCard>
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-3 mb-4">
            <div>
              <h3 className="font-display text-xl font-semibold text-sand-50">
                Historial de Arqueos & Cortes Anteriores
              </h3>
              <p className="text-xs text-sand-200/60 mt-0.5">
                Registro auditable de turnos cerrados con sus diferencias y cajeros asignados
              </p>
            </div>
            <span className="text-xs font-mono text-sand-200/50">
              {history.length} cortes registrados
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-sand-100">
              <thead>
                <tr className="border-b border-white/[0.08]">
                  <th className={th}>FECHA CIERRE</th>
                  <th className={th}>CAJERO</th>
                  <th className={`${th} text-right`}>FONDO INICIAL</th>
                  <th className={`${th} text-right`}>ESPERADO</th>
                  <th className={`${th} text-right`}>CONTADO REAL</th>
                  <th className={`${th} text-right`}>DIFERENCIA</th>
                  <th className={th}>ESTADO</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {history.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-sm text-sand-200/40">
                      No hay registros históricos de cortes en esta sucursal.
                    </td>
                  </tr>
                ) : (
                  history.map((h) => {
                    const diff = Number(h.difference || 0)
                    const isClean = diff === 0
                    const isPositive = diff > 0

                    const histCashier =
                      h.cashier?.full_name ||
                      profiles.find((p) => p.id === h.user_id)?.full_name ||
                      'Cajero'

                    return (
                      <tr key={h.id} className="hover:bg-white/[0.02] transition">
                        <td className={`${td} text-xs text-sand-200/60`}>
                          {h.closed_at
                            ? new Date(h.closed_at).toLocaleDateString('es-DO', {
                                day: '2-digit',
                                month: 'short',
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : '—'}
                        </td>
                        <td className={`${td} text-xs font-semibold text-sand-100`}>
                          {histCashier}
                        </td>
                        <td className={`${td} text-right font-mono text-sand-200/70`}>{money(h.initial_cash)}</td>
                        <td className={`${td} text-right font-mono text-sand-200/80`}>{money(h.expected_cash)}</td>
                        <td className={`${td} text-right font-mono font-bold text-sand-50`}>
                          {money(h.actual_cash ?? h.expected_cash)}
                        </td>
                        <td
                          className={`${td} text-right font-mono font-bold ${
                            isClean ? 'text-emerald-300' : isPositive ? 'text-sky-300' : 'text-rose-300'
                          }`}
                        >
                          {isClean ? 'RD$0.00' : isPositive ? `+${money(diff)}` : money(diff)}
                        </td>
                        <td className={td}>
                          {isClean ? (
                            <Badge tone="green">Cuadrada</Badge>
                          ) : (
                            <Badge tone={isPositive ? 'blue' : 'red'}>
                              {isPositive ? 'Sobrante' : 'Faltante'}
                            </Badge>
                          )}
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </LiquidCard>
      )}

      {/* ================= MODAL APERTURA DE TURNO ================= */}
      {modalOpenShift && (
        <Modal
          title="Abrir Turno de Caja"
          onClose={() => setModalOpenShift(false)}
          footer={
            <div className="flex items-center justify-center gap-3 w-full">
              <button
                type="button"
                onClick={() => setModalOpenShift(false)}
                className="rounded-full border border-white/10 px-5 py-2 text-xs font-semibold text-sand-200 hover:bg-white/10 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleOpenShift}
                disabled={calculatedTotalFund <= 0}
                className="btn-primary !px-6 !py-2 text-xs disabled:opacity-50 cursor-pointer"
              >
                Confirmar Apertura ({money(calculatedTotalFund)})
              </button>
            </div>
          }
        >
          <form onSubmit={handleOpenShift} className="space-y-5">
            <Field label="Empleado / Cajero Responsable *">
              <select
                value={assignedCashierId}
                onChange={(e) => setAssignedCashierId(e.target.value)}
                className="field !border-white/10 !bg-white/5 !text-sand-50 font-semibold cursor-pointer"
              >
                {profiles.map((p) => (
                  <option key={p.id} value={p.id} className="bg-army-950 text-white">
                    {p.full_name || p.email} ({p.role})
                  </option>
                ))}
              </select>
            </Field>

            <div className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.02] p-4">
              <div className="flex items-center justify-between border-b border-white/10 pb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-sand-200/70 flex items-center gap-1.5">
                  <Banknote size={15} className="text-emerald-400" /> Desglose de Billetes y Monedas
                </span>
                <span className="text-[10px] text-sand-200/50">Digita la cantidad de cada denominación</span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="rounded-xl border border-white/5 bg-black/30 p-2.5 space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-bold text-sand-50">RD$ 2,000</span>
                    <span className="font-mono text-emerald-400 text-[11px]">
                      {money((Number(b2000) || 0) * 2000)}
                    </span>
                  </div>
                  <input
                    type="number"
                    min="0"
                    placeholder="Cantidad"
                    value={b2000}
                    onChange={(e) => setB2000(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-center font-mono font-bold text-sand-50 text-xs outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="rounded-xl border border-white/5 bg-black/30 p-2.5 space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-bold text-sand-50">RD$ 1,000</span>
                    <span className="font-mono text-emerald-400 text-[11px]">
                      {money((Number(b1000) || 0) * 1000)}
                    </span>
                  </div>
                  <input
                    type="number"
                    min="0"
                    placeholder="Cantidad"
                    value={b1000}
                    onChange={(e) => setB1000(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-center font-mono font-bold text-sand-50 text-xs outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="rounded-xl border border-white/5 bg-black/30 p-2.5 space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-bold text-sand-50">RD$ 500</span>
                    <span className="font-mono text-emerald-400 text-[11px]">
                      {money((Number(b500) || 0) * 500)}
                    </span>
                  </div>
                  <input
                    type="number"
                    min="0"
                    placeholder="Cantidad"
                    value={b500}
                    onChange={(e) => setB500(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-center font-mono font-bold text-sand-50 text-xs outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="rounded-xl border border-white/5 bg-black/30 p-2.5 space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-bold text-sand-50">RD$ 200</span>
                    <span className="font-mono text-emerald-400 text-[11px]">
                      {money((Number(b200) || 0) * 200)}
                    </span>
                  </div>
                  <input
                    type="number"
                    min="0"
                    placeholder="Cantidad"
                    value={b200}
                    onChange={(e) => setB200(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-center font-mono font-bold text-sand-50 text-xs outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="rounded-xl border border-white/5 bg-black/30 p-2.5 space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-bold text-sand-50">RD$ 100</span>
                    <span className="font-mono text-emerald-400 text-[11px]">
                      {money((Number(b100) || 0) * 100)}
                    </span>
                  </div>
                  <input
                    type="number"
                    min="0"
                    placeholder="Cantidad"
                    value={b100}
                    onChange={(e) => setB100(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-center font-mono font-bold text-sand-50 text-xs outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="rounded-xl border border-white/5 bg-black/30 p-2.5 space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-bold text-sand-50">RD$ 50</span>
                    <span className="font-mono text-emerald-400 text-[11px]">
                      {money((Number(b50) || 0) * 50)}
                    </span>
                  </div>
                  <input
                    type="number"
                    min="0"
                    placeholder="Cantidad"
                    value={b50}
                    onChange={(e) => setB50(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-center font-mono font-bold text-sand-50 text-xs outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="pt-2">
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-semibold text-sand-100 flex items-center gap-1">
                    <Coins size={13} className="text-amber-400" /> Monedas / Menudos (Monto en RD$)
                  </span>
                  <span className="font-mono text-amber-300 font-bold">
                    {money(Number(coins) || 0)}
                  </span>
                </div>
                <input
                  type="number"
                  min="0"
                  step="any"
                  placeholder="Ej: 350 (monto total en monedas)"
                  value={coins}
                  onChange={(e) => setCoins(e.target.value)}
                  className="field !h-10 text-xs font-mono !border-white/10 !bg-white/5"
                />
              </div>
            </div>

            <div className="rounded-2xl border border-emerald-500/40 bg-emerald-950/30 p-4 flex items-center justify-between shadow-lg">
              <div>
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-300 block">
                  Total Fondo Inicial Calculado
                </span>
                <span className="text-xs text-sand-200/60">
                  Monto de cambio para arrancar la gaveta
                </span>
              </div>
              <span className="font-display text-3xl font-extrabold text-emerald-300 font-mono tabular-nums">
                {money(calculatedTotalFund)}
              </span>
            </div>

            <Field label="Observaciones de Apertura (opcional)">
              <input
                type="text"
                value={openNotes}
                onChange={(e) => setOpenNotes(e.target.value)}
                placeholder="Ej: Apertura turno matutino, fondo entregado por gerencia..."
                className="field !border-white/10 !bg-white/5 !text-sand-50 text-xs"
              />
            </Field>
          </form>
        </Modal>
      )}

      {/* ================= MODAL MOVIMIENTO MANUAL ================= */}
      {modalMovement && (
        <Modal
          title="Entrada / Retiro de Efectivo"
          onClose={() => setModalMovement(false)}
          footer={
            <div className="flex items-center justify-center gap-3 w-full">
              <button
                type="button"
                onClick={() => setModalMovement(false)}
                className="rounded-full border border-white/10 px-5 py-2 text-xs font-semibold text-sand-200 hover:bg-white/10 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleAddMovement}
                className="btn-primary !px-6 !py-2 text-xs cursor-pointer"
              >
                Asentar Movimiento
              </button>
            </div>
          }
        >
          <form onSubmit={handleAddMovement} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setMoveType('out')}
                className={`py-3 rounded-2xl text-xs font-bold border transition flex items-center justify-center gap-2 cursor-pointer ${
                  moveType === 'out'
                    ? 'border-rose-500/40 bg-rose-500/15 text-rose-200 shadow-sm'
                    : 'border-white/10 bg-white/[0.02] text-sand-200/60 hover:text-white'
                }`}
              >
                <ArrowUpRight size={15} /> Salida / Retiro
              </button>
              <button
                type="button"
                onClick={() => setMoveType('in')}
                className={`py-3 rounded-2xl text-xs font-bold border transition flex items-center justify-center gap-2 cursor-pointer ${
                  moveType === 'in'
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200 shadow-sm'
                    : 'border-white/10 bg-white/[0.02] text-sand-200/60 hover:text-white'
                }`}
              >
                <ArrowDownRight size={15} /> Entrada / Aporte
              </button>
            </div>

            <Field label="Monto (RD$) *">
              <input
                type="number"
                step="any"
                required
                value={moveAmount}
                onChange={(e) => setMoveAmount(e.target.value)}
                placeholder="0.00"
                className="field !border-white/10 !bg-white/5 !text-sand-50 font-mono text-lg font-bold"
              />
            </Field>

            <Field label="Motivo del movimiento *">
              <input
                type="text"
                required
                value={moveReason}
                onChange={(e) => setMoveReason(e.target.value)}
                placeholder="Ej: Pago de almuerzo personal, Cambio de monedas..."
                className="field !border-white/10 !bg-white/5 !text-sand-50"
              />
            </Field>
          </form>
        </Modal>
      )}

      {/* ================= MODAL ARQUEO Y CIERRE RÁPIDO ================= */}
      {modalCloseShift && (
        <Modal
          title="Arqueo y Cierre de Turno"
          onClose={() => setModalCloseShift(false)}
          footer={
            <div className="flex items-center justify-center gap-3 w-full">
              <button
                type="button"
                onClick={() => setModalCloseShift(false)}
                className="rounded-full border border-white/10 px-5 py-2 text-xs font-semibold text-sand-200 hover:bg-white/10 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleCloseShift}
                className="rounded-full bg-rose-600 hover:bg-rose-500 px-6 py-2 text-xs font-bold text-white shadow-md cursor-pointer"
              >
                Efectuar Cierre de Caja
              </button>
            </div>
          }
        >
          <form onSubmit={handleCloseShift} className="space-y-4">
            <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 text-xs space-y-1">
              <p className="text-sand-200/50 uppercase tracking-wider font-semibold">Cálculo de Sistema</p>
              <p className="text-sand-100">
                Efectivo esperado según movimientos: <span className="font-bold text-sand-50 font-mono">{money(calculatedExpected)}</span>
              </p>
            </div>

            <Field label="Efectivo Real Contado en Gaveta (RD$) *" hint="Monto exacto físico contado al cerrar">
              <input
                type="number"
                step="any"
                required
                value={actualCash}
                onChange={(e) => setActualCash(e.target.value)}
                className="field !border-white/10 !bg-white/5 !text-sand-50 font-mono text-xl font-bold"
              />
            </Field>

            {actualCash !== '' && (
              <div
                className={`rounded-2xl border p-3 text-xs font-semibold flex items-center justify-between ${
                  Number(actualCash) - calculatedExpected === 0
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                    : 'border-amber-500/30 bg-amber-500/10 text-amber-200'
                }`}
              >
                <span>Diferencia estimada:</span>
                <span className="font-mono text-sm font-bold">
                  {money(Number(actualCash) - calculatedExpected)}
                </span>
              </div>
            )}

            <Field label="Observaciones o Notas de Cierre">
              <textarea
                rows={2}
                value={closeNotes}
                onChange={(e) => setCloseNotes(e.target.value)}
                placeholder="Detalle sobre diferencias o justificantes..."
                className="field !border-white/10 !bg-white/5 !text-sand-50 text-xs"
              />
            </Field>
          </form>
        </Modal>
      )}
    </div>
  )
}
