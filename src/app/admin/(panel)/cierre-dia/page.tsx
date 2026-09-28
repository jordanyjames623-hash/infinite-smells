'use client'

import { useState, useMemo, useEffect } from 'react'
import Link from 'next/link'
import {
  Landmark,
  Calendar,
  CheckCircle2,
  AlertTriangle,
  Printer,
  FileCheck,
  Banknote,
  CreditCard,
  Building2,
  TrendingDown,
  Clock,
  User,
  ShieldAlert,
  RotateCcw,
  Sparkles,
} from 'lucide-react'
import { useAdmin } from '@/components/admin/AdminContext'
import { useLoad, rows } from '@/components/admin/hooks'
import { money, todayStr } from '@/lib/format'
import { executeDailyClosingAction, fetchDailyClosingStatusAction } from '@/actions/cash'

export default function CierreDiaPage() {
  const { supabase, companyId, storeId, profile, stores, toast } = useAdmin()
  const [selectedDate, setSelectedDate] = useState(() => todayStr())

  // Valores contados por el cajero
  const [initialFund, setInitialFund] = useState<number>(3000) // Fondo inicial de caja
  const [countedCash, setCountedCash] = useState<number>(0)
  const [countedCards, setCountedCards] = useState<number>(0)
  const [closingNotes, setClosingNotes] = useState<string>('')
  const [isSavingClosing, setIsSavingClosing] = useState<boolean>(false)
  const [savedClosing, setSavedClosing] = useState<any>(null)
  const [forceEdit, setForceEdit] = useState<boolean>(false)

  // Cargar órdenes del día
  const ordersData = useLoad(async () => {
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
  }, [selectedDate, storeId])

  // Cargar gastos del día
  const expensesData = useLoad(async () => {
    const start = new Date(`${selectedDate}T00:00:00`).toISOString()
    const end = new Date(new Date(`${selectedDate}T00:00:00`).getTime() + 86400000).toISOString()

    let q = supabase
      .from('expenses')
      .select('id, amount, category, notes, created_at')
      .gte('created_at', start)
      .lt('created_at', end)

    if (storeId) q = q.eq('store_id', storeId)
    return rows<any>(q)
  }, [selectedDate, storeId])

  // Cargar si ya se cerró el día
  useEffect(() => {
    let active = true
    async function checkClosing() {
      if (!storeId) return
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
            // Extraer posibles observaciones del usuario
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
  }, [storeId, selectedDate])

  const orders = ordersData.data ?? []
  const expenses = expensesData.data ?? []

  const stats = useMemo(() => {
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

      // Si fue venta flash, en efectivo solo entra la ganancia neta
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
    const expectedCash = initialFund + cashSales - totalExpenses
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
  }, [orders, expenses, initialFund, countedCash, countedCards])

  const handlePrint = () => {
    window.print()
  }

  const handleExecuteClosing = async () => {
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
        expectedCash: stats.expectedCash,
        cashDiff: stats.cashDiff,
        cardSales: stats.cardSales,
        cardDiff: stats.cardDiff,
        cashSales: stats.cashSales,
        transferSales: stats.transferSales,
        totalExpenses: stats.totalExpenses,
        notes: closingNotes.trim() || null,
      })

      if (!res.success) {
        return toast(res.error || 'Error al guardar el cierre de caja', 'err')
      }

      setSavedClosing(res.shift)
      setForceEdit(false)
      const diffText = stats.cashDiff === 0 ? 'Cuadre exacto (RD$0.00)' : stats.cashDiff > 0 ? `Sobrante: +${money(stats.cashDiff)}` : `Faltante: ${money(stats.cashDiff)}`
      toast(`¡Cierre Z registrado exitosamente en sistema! (${diffText})`)
    } catch (err: any) {
      toast(err?.message || 'Error inesperado al guardar el cierre', 'err')
    } finally {
      setIsSavingClosing(false)
    }
  }

  const currentStore = stores.find((s) => s.id === storeId)?.name || 'Sucursal Principal'
  const isAlreadyClosed = Boolean(savedClosing && !forceEdit)

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-20 animate-fade-in print:p-0 print:max-w-none print:m-0">
      {/* CABECERA (NO IMPRIMIBLE EN PAPEL TICKET) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-5 print:hidden">
        <div>
          <span className="text-xs font-mono font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
            <Landmark size={14} /> Control de Caja & Terminal
          </span>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-sand-50 mt-1">
            Cierre de Día (Arqueo Z)
          </h1>
          <p className="text-xs sm:text-sm text-sand-200/60 mt-1">
            Cuadre diario de efectivo, comprobación de lotes de tarjetas y generación del comprobante de cierre.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => {
              setSelectedDate(e.target.value)
              setForceEdit(false)
            }}
            className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-mono font-bold text-sand-50 outline-none"
          />
          <button
            type="button"
            onClick={handlePrint}
            className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs font-bold text-sand-100 hover:bg-white/10 transition"
          >
            <Printer size={15} />
            <span>Imprimir</span>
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
                Sucursal: <span className="text-white font-semibold">{currentStore}</span> · Fecha: <span className="font-mono text-sand-100">{selectedDate}</span> · Cerrado a las {savedClosing.closed_at ? new Date(savedClosing.closed_at).toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit' }) : '—'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 text-xs font-bold transition shadow-sm"
            >
              <Printer size={14} /> Imprimir Comprobante Z
            </button>
            <button
              type="button"
              onClick={() => setForceEdit(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-sand-200 px-3 py-2 text-xs font-semibold transition"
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
            {money(stats.cashSales)}
          </p>
          <span className="text-[10px] text-sand-200/40">Fondo ini: {money(initialFund)}</span>
        </div>

        <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-xl">
          <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-blue-400">
            <CreditCard size={13} /> Tarjetas / POS
          </span>
          <p className="font-display text-xl sm:text-2xl font-bold text-sand-50 mt-1 tabular-nums">
            {money(stats.cardSales)}
          </p>
          <span className="text-[10px] text-sand-200/40">Lote Verifone</span>
        </div>

        <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-xl">
          <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-purple-400">
            <Building2 size={13} /> Transferencias
          </span>
          <p className="font-display text-xl sm:text-2xl font-bold text-sand-50 mt-1 tabular-nums">
            {money(stats.transferSales)}
          </p>
          <span className="text-[10px] text-sand-200/40">Bancos</span>
        </div>

        <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-xl">
          <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-rose-400">
            <TrendingDown size={13} /> Gastos / Salidas
          </span>
          <p className="font-display text-xl sm:text-2xl font-bold text-rose-300 mt-1 tabular-nums">
            -{money(stats.totalExpenses)}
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
              <span className="font-mono font-bold text-sand-50 text-sm">{money(stats.expectedCash)}</span>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-sand-200/80">Diferencia Efectivo:</span>
              <span
                className={`rounded-full px-3 py-1 text-xs font-mono font-extrabold ${
                  stats.cashDiff === 0
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                    : stats.cashDiff > 0
                    ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                    : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                }`}
              >
                {stats.cashDiff === 0 ? '✓ CUADRADO EXACTO' : stats.cashDiff > 0 ? `+${money(stats.cashDiff)} (Sobrante)` : `${money(stats.cashDiff)} (Faltante)`}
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
          onClick={handleExecuteClosing}
          className="w-full flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-3 text-xs shadow-lift transition active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <FileCheck size={16} />
          <span>{isSavingClosing ? 'Guardando y Asentando Cierre...' : isAlreadyClosed ? 'Actualizar y Guardar Cierre Z' : 'Realizar y Guardar Cierre Z del Día'}</span>
        </button>
      </div>

      {/* COMPROBANTE DE CIERRE Z FORMAL (VISIBLE EN PANTALLA Y PERFECTO PARA IMPRESIÓN) */}
      <div className="rounded-3xl border border-white/10 bg-black/50 p-6 backdrop-blur-2xl space-y-4 print:border-none print:bg-white print:text-black print:p-0">
        <div className="border-b border-white/10 pb-3 text-center print:border-black/20">
          <p className="text-[10px] font-mono uppercase tracking-[0.25em] text-sand-200/50 print:text-black/60">
            INFINITE PLATFORM · COMPROBANTE OFICIAL
          </p>
          <h2 className="font-display text-xl font-bold text-sand-50 print:text-black">
            Cierre Z & Balance Diario de Turno
          </h2>
          <p className="text-xs text-sand-200/70 print:text-black/70">
            Sucursal: <strong>{currentStore}</strong> · Fecha: <strong>{selectedDate}</strong> · Cajero: <strong>{profile?.full_name || 'Personal en Turno'}</strong>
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
              <span className="font-mono font-bold text-emerald-400 print:text-black">+{money(stats.cashSales)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-sand-200/70 print:text-black/70">Gastos / Retiros Caja:</span>
              <span className="font-mono font-bold text-rose-400 print:text-black">-{money(stats.totalExpenses)}</span>
            </div>
            <div className="flex justify-between pt-1 border-t border-white/10 print:border-black/20 font-bold">
              <span className="text-sand-50 print:text-black">Efectivo Teórico Esperado:</span>
              <span className="font-mono text-sand-50 print:text-black">{money(stats.expectedCash)}</span>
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
              <span className={`font-mono ${stats.cashDiff === 0 ? 'text-emerald-400 print:text-black' : stats.cashDiff > 0 ? 'text-blue-400 print:text-black' : 'text-rose-400 print:text-black'}`}>
                {stats.cashDiff === 0 ? 'RD$0.00 (Exacto)' : money(stats.cashDiff)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-sand-200/70 print:text-black/70">Tarjetas POS Registradas:</span>
              <span className="font-mono text-sand-50 print:text-black">{money(stats.cardSales)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-sand-200/70 print:text-black/70">Transferencias Bancarias:</span>
              <span className="font-mono text-sand-50 print:text-black">{money(stats.transferSales)}</span>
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
  )
}
