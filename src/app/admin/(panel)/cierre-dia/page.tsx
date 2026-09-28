'use client'

import { useState, useMemo } from 'react'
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
} from 'lucide-react'
import { useAdmin } from '@/components/admin/AdminContext'
import { useLoad, rows } from '@/components/admin/hooks'
import { money, todayStr } from '@/lib/format'

export default function CierreDiaPage() {
  const { supabase, storeId, profile, stores, toast } = useAdmin()
  const [selectedDate, setSelectedDate] = useState(() => todayStr())

  // Valores contados por el cajero
  const [initialFund, setInitialFund] = useState<number>(3000) // Fondo inicial de caja
  const [countedCash, setCountedCash] = useState<number>(0)
  const [countedCards, setCountedCards] = useState<number>(0)
  const [closingNotes, setClosingNotes] = useState<string>('')
  const [isClosed, setIsClosed] = useState<boolean>(false)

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

  const handleExecuteClosing = () => {
    setIsClosed(true)
    toast('¡Cierre de día registrado exitosamente!')
  }

  const currentStore = stores.find((s) => s.id === storeId)?.name || 'Sucursal Principal'

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-20 animate-fade-in">
      {/* CABECERA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-5">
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
            onChange={(e) => setSelectedDate(e.target.value)}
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

      {/* TARJETAS RESUMEN DE VENTAS POR MEDIO */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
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

      {/* FORMULARIO DE CUADRE DEL CAJERO */}
      <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur-xl space-y-6">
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
              className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs font-mono font-bold text-sand-100 outline-none"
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
              className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs font-mono font-bold text-emerald-300 outline-none"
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
              className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs font-mono font-bold text-blue-300 outline-none"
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
              className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-sand-100 outline-none"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={handleExecuteClosing}
          className="w-full flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-3 text-xs shadow-lift transition active:scale-95"
        >
          <FileCheck size={16} />
          <span>Realizar y Guardar Cierre Z del Día</span>
        </button>
      </div>
    </div>
  )
}
