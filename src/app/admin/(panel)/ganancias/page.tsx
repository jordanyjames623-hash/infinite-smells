'use client'

import { useState, useMemo, useEffect, useCallback } from 'react'
import Link from 'next/link'
import {
  ArrowLeft,
  ArrowUpRight,
  ArrowDownLeft,
  Calendar,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Banknote,
  Building2,
  Zap,
  Handshake,
  X,
  TrendingDown,
} from 'lucide-react'
import { useAdmin } from '@/components/admin/AdminContext'
import { money, todayStr, daysAgoStr } from '@/lib/format'
import { fetchFinancialOverviewAction } from '@/actions/sales'

type PeriodPreset = 'daily' | 'yesterday' | 'weekly' | 'monthly' | 'yearly' | 'all' | 'custom_day' | 'custom_range'

interface BreakdownItem {
  key: string
  label: string
  icon: any
  amount: number
  cost: number
  count: number
}

export default function GananciaPage() {
  const { supabase, storeId, companyId, company } = useAdmin()
  const [loading, setLoading] = useState(true)
  const [period, setPeriod] = useState<PeriodPreset>('all')
  const [periodModalOpen, setPeriodModalOpen] = useState(false)
  const [modalTab, setModalTab] = useState<'presets' | 'specific_day' | 'date_range'>('presets')

  // Estados para selección manual de fechas
  const [customDay, setCustomDay] = useState(() => todayStr())
  const [rangeStart, setRangeStart] = useState(() => daysAgoStr(7))
  const [rangeEnd, setRangeEnd] = useState(() => todayStr())
  const [customLabel, setCustomLabel] = useState('')

  const activeCompanyId = companyId || company?.id

  const [startDate, setStartDate] = useState('2020-01-01T00:00:00.000Z')
  const [endDate, setEndDate] = useState('2035-01-01T23:59:59.999Z')

  const recentDays = useMemo(() => {
    const list = []
    list.push({
      label: 'Todo el Historial',
      date: '2020-01-01T00:00:00.000Z',
      endDate: '2035-01-01T23:59:59.999Z',
    })
    for (let i = 3; i >= 0; i--) {
      const d = new Date()
      d.setDate(d.getDate() - i)
      const dayNum = d.getDate()
      const monthShort = d.toLocaleString('es-DO', { month: 'short' }).replace('.', '')
      list.push({
        label: i === 0 ? `${dayNum} ${monthShort} (Hoy)` : `${dayNum} ${monthShort}`,
        date: new Date(new Date(d).setHours(0, 0, 0, 0)).toISOString(),
        endDate: new Date(new Date(d).setHours(23, 59, 59, 999)).toISOString(),
      })
    }
    return list
  }, [])

  const [gananciaOpen, setGananciaOpen] = useState(false)
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    cash: false,
    card: false,
    transfer: false,
    flash: false,
    collaborators: false,
  })

  const toggleSection = (key: string) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  const [ventasRegulares, setVentasRegulares] = useState(0)
  const [flashGananciaTotal, setFlashGananciaTotal] = useState(0)
  const [flashVentaBruta, setFlashVentaBruta] = useState(0)
  const [flashInversionTotal, setFlashInversionTotal] = useState(0)
  const [flashCount, setFlashCount] = useState(0)
  const [ventasTotal, setVentasTotal] = useState(0)
  const [costoTotal, setCostoTotal] = useState(0)
  const [egresosTotal, setEgresosTotal] = useState(0)
  const [breakdown, setBreakdown] = useState<Record<string, { amount: number; cost: number; count: number }>>({
    cash: { amount: 0, cost: 0, count: 0 },
    card: { amount: 0, cost: 0, count: 0 },
    transfer: { amount: 0, cost: 0, count: 0 },
    flash: { amount: 0, cost: 0, count: 0 },
    collaborators: { amount: 0, cost: 0, count: 0 },
  })

  const fetchData = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetchFinancialOverviewAction({
        companyId: activeCompanyId,
        storeId: storeId || undefined,
        startDate: period !== 'all' ? startDate : undefined,
        endDate: period !== 'all' ? endDate : undefined,
      })

      const orders = res.orders || []
      const expenses = res.expenses || []

      let regSales = 0
      let fProfit = 0
      let fGross = 0
      let fInv = 0
      let fCount = 0
      let cTotal = 0
      let legacyExpensesTotal = 0
      const bMap = {
        cash: { amount: 0, cost: 0, count: 0 },
        card: { amount: 0, cost: 0, count: 0 },
        transfer: { amount: 0, cost: 0, count: 0 },
        flash: { amount: 0, cost: 0, count: 0 },
        collaborators: { amount: 0, cost: 0, count: 0 },
      }

      ;(orders || []).forEach((ord: any) => {
        // Detectar si fue un gasto registrado en notas
        const expMatch = ord.notes?.match(/\[GASTO:amount=([\d.]+):category=([^\]]+)\]/)
        if (expMatch) {
          legacyExpensesTotal += Number(expMatch[1]) || 0
          return
        }

        if (ord.notes?.includes('[COTIZACION:')) return

        const orderTotal = Number(ord.total || 0)

        // Si fue venta flash, extraer costo de inversión y ganancia
        const isFlash = ord.notes?.includes('[VENTA_FLASH:')
        const flashMatch = ord.notes?.match(/\[VENTA_FLASH:inv=([\d.]+):sale=([\d.]+):profit=([\d.]+)/)

        if (isFlash) {
          const inv = flashMatch ? Number(flashMatch[1]) || 0 : 0
          const sale = flashMatch ? Number(flashMatch[2]) || orderTotal : orderTotal
          const profit = flashMatch ? Number(flashMatch[3]) || (sale - inv) : (sale - inv)

          // REGLA CLAVE: En Venta Flash SOLO entra a ingresos/balance la GANANCIA NETA
          fProfit += profit
          fGross += sale
          fInv += inv
          fCount += 1

          bMap.flash.amount += profit
          bMap.flash.cost += inv
          bMap.flash.count += 1
          return
        }

        // Venta regular de catálogo o POS
        regSales += orderTotal

        const pm = (ord.payment_method || '').toLowerCase()

        if (ord.notes?.includes('[COLABORADOR:') || ord.notes?.includes('B2B')) {
          bMap.collaborators.amount += orderTotal
          bMap.collaborators.cost += 0
          bMap.collaborators.count += 1
        } else if (pm === 'card' || pm === 'tarjeta') {
          bMap.card.amount += orderTotal
          bMap.card.cost += 0
          bMap.card.count += 1
        } else if (pm === 'transfer' || pm === 'transferencia') {
          bMap.transfer.amount += orderTotal
          bMap.transfer.cost += 0
          bMap.transfer.count += 1
        } else {
          bMap.cash.amount += orderTotal
          bMap.cash.cost += 0
          bMap.cash.count += 1
        }
      })

      const formalExpenses = (expenses || []).reduce((acc: number, curr: any) => acc + Number(curr.amount || 0), 0)
      const eTotal = formalExpenses + legacyExpensesTotal

      setVentasRegulares(regSales)
      setFlashGananciaTotal(fProfit)
      setFlashVentaBruta(fGross)
      setFlashInversionTotal(fInv)
      setFlashCount(fCount)
      setVentasTotal(regSales + fProfit)
      setCostoTotal(Number(res.totalProductCost ?? cTotal))
      setEgresosTotal(eTotal)
      setBreakdown(bMap)
    } finally {
      setTimeout(() => setLoading(false), 200)
    }
  }, [supabase, activeCompanyId, startDate, endDate, period])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  const selectPreset = (type: 'all' | 'daily' | 'yesterday' | 'weekly' | 'monthly' | 'yearly') => {
    setPeriod(type === 'yesterday' ? 'daily' : type)
    setPeriodModalOpen(false)
    setCustomLabel('')
    const now = new Date()

    if (type === 'daily') {
      const s = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0)
      const e = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999)
      setStartDate(s.toISOString())
      setEndDate(e.toISOString())
    } else if (type === 'yesterday') {
      const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 0, 0, 0, 0)
      const e = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 23, 59, 59, 999)
      setStartDate(y.toISOString())
      setEndDate(e.toISOString())
      setPeriod('custom_day')
      setCustomLabel('Ayer')
    } else if (type === 'weekly') {
      const s = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7, 0, 0, 0, 0)
      setStartDate(s.toISOString())
      setEndDate(now.toISOString())
    } else if (type === 'monthly') {
      const s = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0)
      setStartDate(s.toISOString())
      setEndDate(now.toISOString())
    } else if (type === 'yearly') {
      const s = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0)
      setStartDate(s.toISOString())
      setEndDate(now.toISOString())
    } else if (type === 'all') {
      setStartDate('2020-01-01T00:00:00.000Z')
      setEndDate('2035-01-01T23:59:59.999Z')
    }
  }

  const applySpecificDay = () => {
    if (!customDay) return
    const [y, m, d] = customDay.split('-').map(Number)
    const s = new Date(y, m - 1, d, 0, 0, 0, 0)
    const e = new Date(y, m - 1, d, 23, 59, 59, 999)
    setStartDate(s.toISOString())
    setEndDate(e.toISOString())
    setPeriod('custom_day')
    const monthShort = s.toLocaleString('es-DO', { month: 'short' }).replace('.', '')
    setCustomLabel(`${d} ${monthShort} ${y}`)
    setPeriodModalOpen(false)
  }

  const applyDateRange = () => {
    if (!rangeStart || !rangeEnd) return
    const [y1, m1, d1] = rangeStart.split('-').map(Number)
    const [y2, m2, d2] = rangeEnd.split('-').map(Number)
    const s = new Date(y1, m1 - 1, d1, 0, 0, 0, 0)
    const e = new Date(y2, m2 - 1, d2, 23, 59, 59, 999)
    if (s.getTime() > e.getTime()) {
      alert('La fecha inicial debe ser anterior o igual a la fecha final')
      return
    }
    setStartDate(s.toISOString())
    setEndDate(e.toISOString())
    setPeriod('custom_range')
    const m1Short = s.toLocaleString('es-DO', { month: 'short' }).replace('.', '')
    const m2Short = e.toLocaleString('es-DO', { month: 'short' }).replace('.', '')
    setCustomLabel(`${d1} ${m1Short} - ${d2} ${m2Short}`)
    setPeriodModalOpen(false)
  }

  const gananciaEstimada = ventasTotal - costoTotal
  const balance = ventasTotal - egresosTotal

  const channels: BreakdownItem[] = [
    { key: 'cash', label: 'Efectivo', icon: Banknote, ...breakdown.cash },
    { key: 'card', label: 'Tarjeta', icon: CreditCard, ...breakdown.card },
    { key: 'transfer', label: 'Transferencia bancaria', icon: Building2, ...breakdown.transfer },
    { key: 'flash', label: 'Venta Flash', icon: Zap, ...breakdown.flash },
    { key: 'collaborators', label: 'Colaboradores', icon: Handshake, ...breakdown.collaborators },
  ]

  if (loading) {
    return (
      <div className="mx-auto max-w-xl space-y-6 pb-20 animate-fade-in">
        <div className="flex items-center gap-3 border-b border-white/[0.08] pb-4">
          <div className="h-10 w-10 rounded-2xl bg-white/[0.06] animate-pulse" />
          <div className="space-y-2">
            <div className="h-6 w-44 rounded-lg bg-white/[0.08] animate-pulse" />
            <div className="h-3 w-56 rounded-md bg-white/[0.04] animate-pulse" />
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-hidden">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-8 w-24 rounded-full bg-white/[0.05] animate-pulse shrink-0"
              style={{ animationDelay: `${i * 100}ms` }}
            />
          ))}
          <div className="h-9 w-9 rounded-full bg-white/[0.05] animate-pulse shrink-0 ml-auto" />
        </div>

        <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-xl">
          <div className="grid grid-cols-2 divide-x divide-white/10 pb-4">
            <div className="space-y-2 pr-4">
              <div className="h-3 w-20 rounded bg-white/[0.06] animate-pulse" />
              <div className="h-8 w-28 rounded-lg bg-white/[0.08] animate-pulse" />
            </div>
            <div className="space-y-2 pl-4">
              <div className="h-3 w-20 rounded bg-white/[0.06] animate-pulse" />
              <div className="h-8 w-28 rounded-lg bg-white/[0.08] animate-pulse" />
            </div>
          </div>
          <div className="flex items-center justify-between border-t border-white/10 pt-4">
            <div className="h-4 w-16 rounded bg-white/[0.06] animate-pulse" />
            <div className="h-7 w-32 rounded-lg bg-white/[0.08] animate-pulse" />
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-xl space-y-6 pb-20">
      <div className="flex items-center gap-3 border-b border-white/[0.08] pb-4 animate-fade-in">
        <Link
          href="/admin"
          className="grid h-10 w-10 place-items-center rounded-2xl border border-white/10 bg-white/[0.03] text-sand-200 hover:bg-white/10 active:scale-95 transition-all"
        >
          <ArrowLeft size={18} />
        </Link>
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-sand-50">
            Detalle del balance
          </h1>
          <p className="text-xs text-sand-200/60">Flujo de caja, costos y rentabilidad neta</p>
        </div>
      </div>

      {/* SELECTOR RÁPIDO DE FECHAS */}
      <div className="flex items-center justify-between gap-2 overflow-x-auto pb-1 animate-fade-in">
        <div className="flex items-center gap-1.5">
          {recentDays.map((d) => {
            const isSelected =
              period === 'all'
                ? d.label.includes('Historial')
                : period === 'daily' && startDate.split('T')[0] === d.date.split('T')[0]
            return (
              <button
                key={d.label}
                type="button"
                onClick={() => {
                  setStartDate(d.date)
                  setEndDate(d.endDate)
                  setPeriod(d.label.includes('Historial') ? 'all' : 'daily')
                  setCustomLabel('')
                }}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap active:scale-95 transition-all duration-200 ${
                  isSelected && (period === 'all' || period === 'daily')
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
                    : 'bg-white/[0.04] text-sand-200/70 hover:bg-white/[0.08] hover:text-white border border-white/10'
                }`}
              >
                {d.label}
              </button>
            )
          })}

          {/* Píldora activa de día específico o rango personalizado */}
          {(period === 'custom_day' || period === 'custom_range') && (
            <button
              type="button"
              onClick={() => setPeriodModalOpen(true)}
              className="rounded-full px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm active:scale-95 transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <span>📅 {customLabel || 'Personalizado'}</span>
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setPeriodModalOpen(true)}
          className={`grid h-9 w-9 shrink-0 place-items-center rounded-full border transition-all duration-200 cursor-pointer ${
            period === 'custom_day' || period === 'custom_range'
              ? 'border-emerald-500/40 bg-emerald-500/20 text-emerald-300'
              : 'border-white/15 bg-white/[0.05] text-sand-100 hover:bg-white/10 active:scale-90'
          }`}
          title="Elegir período o fecha manual"
        >
          <Calendar size={15} />
        </button>
      </div>

      {/* 1. Tarjeta Balance */}
      <div className="animate-fade-up rounded-3xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-xl shadow-lift transition-all duration-300 hover:border-white/15 space-y-3.5">
        <div className="grid grid-cols-2 divide-x divide-white/10 pb-3">
          <div className="pr-4">
            <span className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-sand-200/50">
              <ArrowUpRight size={14} className="text-emerald-400" /> Ingresos Reales
            </span>
            <p className="font-display text-2xl font-bold tracking-tight text-sand-50 mt-1 tabular-nums">
              {money(ventasTotal)}
            </p>
            <span className="text-[10px] text-sand-200/50 block mt-0.5">
              {flashCount > 0 ? `Ventas regulares + ganancia flash` : 'Ventas facturadas'}
            </span>
          </div>
          <div className="pl-4">
            <span className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-sand-200/50">
              <ArrowDownLeft size={14} className="text-rose-400" /> Egresos
            </span>
            <p className="font-display text-2xl font-bold tracking-tight text-rose-300 mt-1 tabular-nums">
              -{money(egresosTotal)}
            </p>
            <span className="text-[10px] text-sand-200/50 block mt-0.5">
              Gastos y caja chica
            </span>
          </div>
        </div>

        {/* APARTADO DESTACADO DE VENTA FLASH EN EL BALANCE */}
        {flashCount > 0 && (
          <div className="rounded-2xl border border-amber-500/30 bg-amber-950/25 p-3.5 space-y-1.5 text-xs animate-fade-in">
            <div className="flex items-center justify-between">
              <span className="font-bold text-amber-300 flex items-center gap-1.5">
                <Zap size={13} className="fill-amber-400 text-amber-400" /> Apartado Venta Flash ({flashCount} venta{flashCount > 1 ? 's' : ''})
              </span>
              <span className="font-mono font-bold text-emerald-300 tabular-nums">
                +{money(flashGananciaTotal)} <span className="text-[9px] uppercase font-semibold text-emerald-400/80">Ganancia Real</span>
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px] text-sand-200/60 border-t border-amber-500/15 pt-1.5">
              <span>Venta pactada con cliente: <strong className="text-sand-100 font-mono">{money(flashVentaBruta)}</strong></span>
              <span>Inversión externa: <strong className="text-rose-300 font-mono">-{money(flashInversionTotal)}</strong></span>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between border-t border-white/10 pt-3">
          <span className="font-medium text-sm text-sand-200/80">Balance Disponible</span>
          <span
            className={`font-display text-xl font-extrabold tabular-nums ${
              balance >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {money(balance)}
          </span>
        </div>
      </div>

      {/* 2. Tarjeta Ganancia */}
      <div className="animate-fade-up [animation-delay:100ms] rounded-3xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-xl shadow-lift transition-all duration-300 hover:border-white/15">
        <button
          type="button"
          onClick={() => setGananciaOpen((prev) => !prev)}
          className="flex w-full items-center justify-between text-left cursor-pointer active:scale-[0.99] transition-transform"
        >
          <span className="font-display text-lg font-bold text-sand-50">
            {gananciaOpen ? 'Ocultar desglose' : 'Desglose de Ganancia'}
          </span>
          <div className="grid h-7 w-7 place-items-center rounded-full bg-white/[0.04]">
            {gananciaOpen ? (
              <ChevronUp size={16} className="text-sand-200/70" />
            ) : (
              <ChevronDown size={16} className="text-sand-200/70" />
            )}
          </div>
        </button>

        {gananciaOpen && (
          <div className="mt-4 space-y-3 pt-3 text-xs border-t border-white/[0.08] animate-fade-in">
            <p className="text-sand-200/60 leading-relaxed">
              Desglose contable detallado del período seleccionado:
            </p>

            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between py-1.5 border-b border-white/[0.04]">
                <span className="text-sand-200/80">Ingresos totales</span>
                <span className="font-semibold text-emerald-400 tabular-nums">+{money(ventasTotal)}</span>
              </div>

              <div className="flex items-center justify-between py-1.5 border-b border-white/[0.04]">
                <span className="text-sand-200/80">Costo de productos vendidos</span>
                <span className="font-semibold text-rose-400 tabular-nums">-{money(costoTotal)}</span>
              </div>

              <div className="flex items-center justify-between py-1.5 border-b border-white/[0.04]">
                <span className="text-sand-100 font-bold">Ganancia bruta</span>
                <span className="font-bold text-sand-50 tabular-nums">{money(ventasTotal - costoTotal)}</span>
              </div>

              <div className="flex items-center justify-between py-1.5 border-b border-white/[0.04]">
                <span className="text-sand-200/80">Gastos operativos</span>
                <span className="font-semibold text-rose-400 tabular-nums">-{money(egresosTotal)}</span>
              </div>

              <div className="flex items-center justify-between pt-3 text-sm border-t border-white/10 font-bold">
                <span className="text-sand-50">Ganancia neta</span>
                <span className={`font-display font-extrabold text-base tabular-nums ${(ventasTotal - costoTotal - egresosTotal) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {money(ventasTotal - costoTotal - egresosTotal)}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 3. Desglose por Formas de Pago */}
      <div className="animate-fade-up [animation-delay:200ms] space-y-2.5">
        {channels.map(({ key, label, icon: Icon, amount, cost, count }) => {
          const isOpen = Boolean(openSections[key])

          return (
            <div
              key={key}
              className="rounded-2xl border border-white/10 bg-white/[0.03] backdrop-blur-xl overflow-hidden transition-all duration-300 hover:border-white/15"
            >
              <button
                type="button"
                onClick={() => toggleSection(key)}
                className="flex w-full items-center justify-between p-4 text-left cursor-pointer hover:bg-white/[0.02] active:scale-[0.99] transition-all"
              >
                <div className="flex items-center gap-3">
                  <div className="grid h-9 w-9 place-items-center rounded-xl bg-white/[0.05] text-emerald-400 border border-white/10 shadow-sm">
                    <Icon size={16} />
                  </div>
                  <div>
                    <span className="font-semibold text-sm text-sand-100 block">{label}</span>
                    <span className="text-[11px] text-sand-200/40">
                      {key === 'flash' ? `${count} transacciones (ganancia neta)` : `${count} transacciones`}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <span className={`font-display font-bold text-sm tabular-nums ${key === 'flash' ? 'text-emerald-300' : 'text-sand-50'}`}>
                    {key === 'flash' ? `+${money(amount)}` : money(amount)}
                  </span>
                  <div className="grid h-6 w-6 place-items-center rounded-full bg-white/[0.03]">
                    <ChevronDown
                      size={14}
                      className={`text-sand-200/50 transition-transform duration-200 ${
                        isOpen ? 'rotate-180' : 'rotate-0'
                      }`}
                    />
                  </div>
                </div>
              </button>

              {isOpen && (
                <div className="border-t border-white/[0.08] bg-black/20 p-4 space-y-2 text-xs animate-fade-in">
                  <div className="flex justify-between text-sand-200/70">
                    <span>{key === 'flash' ? 'Venta pactada con cliente' : 'Venta bruta'}</span>
                    <span className="text-sand-100 font-medium tabular-nums">{money(key === 'flash' ? (amount + cost) : amount)}</span>
                  </div>
                  <div className="flex justify-between text-sand-200/70">
                    <span>{key === 'flash' ? 'Inversión en mercancía externa' : 'Costo asignado'}</span>
                    <span className="text-rose-300 font-medium tabular-nums">-{money(cost)}</span>
                  </div>
                  <div className="flex justify-between border-t border-white/10 pt-2 font-bold">
                    <span className="text-sand-50">{key === 'flash' ? 'Ganancia neta (ingreso real)' : 'Margen neto de canal'}</span>
                    <span className="text-emerald-400 tabular-nums">{money(amount)}</span>
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* MODAL DE PERÍODO CON OPCIONES MANUALES: DÍA EN ESPECÍFICO Y RANGO ENTRE FECHAS */}
      {periodModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 animate-fade-in">
          <div className="absolute inset-0 bg-black/80 backdrop-blur-sm" onClick={() => setPeriodModalOpen(false)} />
          <div className="relative w-full max-w-md rounded-3xl border border-white/15 bg-[#0e1711] p-6 shadow-lift text-sand-50 z-10 animate-sheet-in space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <h3 className="font-display font-bold text-base text-sand-50">Elige el periodo que quieres ver:</h3>
              <button
                type="button"
                onClick={() => setPeriodModalOpen(false)}
                className="grid h-7 w-7 place-items-center rounded-full text-sand-200/60 hover:bg-white/10 active:scale-90 transition cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {/* Pestañas de modo de filtro */}
            <div className="grid grid-cols-3 gap-1 rounded-2xl bg-black/40 p-1 border border-white/10 text-xs">
              <button
                type="button"
                onClick={() => setModalTab('presets')}
                className={`py-2 px-2 rounded-xl font-bold transition text-center cursor-pointer ${
                  modalTab === 'presets'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-sand-200/60 hover:text-sand-50'
                }`}
              >
                Preajustes
              </button>
              <button
                type="button"
                onClick={() => setModalTab('specific_day')}
                className={`py-2 px-2 rounded-xl font-bold transition text-center cursor-pointer ${
                  modalTab === 'specific_day'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-sand-200/60 hover:text-sand-50'
                }`}
              >
                Día Específico
              </button>
              <button
                type="button"
                onClick={() => setModalTab('date_range')}
                className={`py-2 px-2 rounded-xl font-bold transition text-center cursor-pointer ${
                  modalTab === 'date_range'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-sand-200/60 hover:text-sand-50'
                }`}
              >
                Entre Fechas
              </button>
            </div>

            {/* 1. MODO PREAJUSTES */}
            {modalTab === 'presets' && (
              <div className="divide-y divide-white/[0.06] text-sm pt-1">
                <button
                  type="button"
                  onClick={() => selectPreset('all')}
                  className={`flex w-full py-3 hover:text-emerald-300 active:translate-x-1 transition text-left font-semibold ${
                    period === 'all' ? 'text-emerald-400' : 'text-sand-100'
                  }`}
                >
                  Todo el Historial
                </button>
                <button
                  type="button"
                  onClick={() => selectPreset('daily')}
                  className="flex w-full py-3 hover:text-emerald-300 active:translate-x-1 transition text-left text-sand-100"
                >
                  Diario (Hoy)
                </button>
                <button
                  type="button"
                  onClick={() => selectPreset('yesterday')}
                  className="flex w-full py-3 hover:text-emerald-300 active:translate-x-1 transition text-left text-sand-100"
                >
                  Ayer
                </button>
                <button
                  type="button"
                  onClick={() => selectPreset('weekly')}
                  className="flex w-full py-3 hover:text-emerald-300 active:translate-x-1 transition text-left text-sand-100"
                >
                  Semanal (Últimos 7 días)
                </button>
                <button
                  type="button"
                  onClick={() => selectPreset('monthly')}
                  className="flex w-full py-3 hover:text-emerald-300 active:translate-x-1 transition text-left text-sand-100"
                >
                  Mensual (Este mes)
                </button>
                <button
                  type="button"
                  onClick={() => selectPreset('yearly')}
                  className="flex w-full py-3 hover:text-emerald-300 active:translate-x-1 transition text-left text-sand-100"
                >
                  Anual
                </button>
              </div>
            )}

            {/* 2. MODO DÍA EN ESPECÍFICO */}
            {modalTab === 'specific_day' && (
              <div className="space-y-4 pt-1 animate-fade-in text-xs">
                <p className="text-sand-200/70 leading-relaxed">
                  Selecciona una fecha exacta pasada o presente para ver las ventas, gastos y balance neto de ese día:
                </p>
                <div>
                  <label className="text-sand-200/60 block mb-1.5 font-medium">Fecha a auditar</label>
                  <input
                    type="date"
                    value={customDay}
                    max={todayStr()}
                    onChange={(e) => setCustomDay(e.target.value)}
                    className="w-full rounded-2xl border border-white/15 bg-black/40 px-4 py-3 text-sand-50 font-mono text-sm outline-none focus:border-emerald-500 cursor-pointer"
                  />
                </div>
                <button
                  type="button"
                  onClick={applySpecificDay}
                  className="w-full rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-3 text-sm shadow-lift transition active:scale-95 cursor-pointer flex items-center justify-center gap-2"
                >
                  <Calendar size={16} />
                  <span>Filtrar este día</span>
                </button>
              </div>
            )}

            {/* 3. MODO ENTRE FECHAS (RANGO PERSONALIZADO) */}
            {modalTab === 'date_range' && (
              <div className="space-y-4 pt-1 animate-fade-in text-xs">
                <p className="text-sand-200/70 leading-relaxed">
                  Filtra un rango manual entre fechas pasadas para comparar el flujo financiero de cualquier período:
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-sand-200/60 block mb-1.5 font-medium">Desde (Inicio)</label>
                    <input
                      type="date"
                      value={rangeStart}
                      max={rangeEnd || todayStr()}
                      onChange={(e) => setRangeStart(e.target.value)}
                      className="w-full rounded-2xl border border-white/15 bg-black/40 px-3 py-2.5 text-sand-50 font-mono text-xs outline-none focus:border-emerald-500 cursor-pointer"
                    />
                  </div>
                  <div>
                    <label className="text-sand-200/60 block mb-1.5 font-medium">Hasta (Fin)</label>
                    <input
                      type="date"
                      value={rangeEnd}
                      min={rangeStart}
                      max={todayStr()}
                      onChange={(e) => setRangeEnd(e.target.value)}
                      className="w-full rounded-2xl border border-white/15 bg-black/40 px-3 py-2.5 text-sand-50 font-mono text-xs outline-none focus:border-emerald-500 cursor-pointer"
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={applyDateRange}
                  className="w-full rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-3 text-sm shadow-lift transition active:scale-95 cursor-pointer flex items-center justify-center gap-2"
                >
                  <Calendar size={16} />
                  <span>Aplicar Rango entre Fechas</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
