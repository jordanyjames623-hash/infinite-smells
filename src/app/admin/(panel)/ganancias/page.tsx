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
} from 'lucide-react'
import { useAdmin } from '@/components/admin/AdminContext'
import { money } from '@/lib/format'

type PeriodPreset = 'daily' | 'weekly' | 'monthly' | 'yearly'

interface BreakdownItem {
  key: string
  label: string
  icon: any
  amount: number
  cost: number
  count: number
}

export default function GananciaPage() {
  const { supabase, storeId } = useAdmin()
  const [loading, setLoading] = useState(true)
  const [period, setPeriod] = useState<PeriodPreset>('daily')
  const [periodModalOpen, setPeriodModalOpen] = useState(false)

  const [startDate, setStartDate] = useState(() => {
    const d = new Date()
    d.setHours(0, 0, 0, 0)
    return d.toISOString()
  })
  const [endDate, setEndDate] = useState(() => {
    const d = new Date()
    d.setHours(23, 59, 59, 999)
    return d.toISOString()
  })

  const recentDays = useMemo(() => {
    const list = []
    for (let i = 3; i >= 0; i--) {
      const d = new Date()
      d.setDate(d.getDate() - i)
      const dayNum = d.getDate()
      const monthShort = d.toLocaleString('es-DO', { month: 'short' }).replace('.', '')
      list.push({
        label: i === 0 ? `${dayNum} ${monthShort} (Hoy)` : `${dayNum} ${monthShort}`,
        date: new Date(d.setHours(0, 0, 0, 0)).toISOString(),
        endDate: new Date(d.setHours(23, 59, 59, 999)).toISOString(),
      })
    }
    return list
  }, [])

  const [gananciaOpen, setGananciaOpen] = useState(true)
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
      let q = supabase
        .from('orders')
        .select('id, total, subtotal, payment_method, is_flash_sale, collaborator_id, created_at, order_items(quantity, unit_cost)')
        .gte('created_at', startDate)
        .lte('created_at', endDate)
        .neq('status', 'cancelled')
        .neq('status', 'quote')

      if (storeId) {
        q = q.eq('store_id', storeId)
      }

      let eqQuery = supabase
        .from('expenses')
        .select('amount')
        .gte('date', startDate.split('T')[0])
        .lte('date', endDate.split('T')[0])

      if (storeId) {
        eqQuery = eqQuery.eq('store_id', storeId)
      }

      const [{ data: orders }, { data: expenses }] = await Promise.all([q, eqQuery])

      let vTotal = 0
      let cTotal = 0
      const bMap = {
        cash: { amount: 0, cost: 0, count: 0 },
        card: { amount: 0, cost: 0, count: 0 },
        transfer: { amount: 0, cost: 0, count: 0 },
        flash: { amount: 0, cost: 0, count: 0 },
        collaborators: { amount: 0, cost: 0, count: 0 },
      }

      ;(orders || []).forEach((ord: any) => {
        const orderTotal = Number(ord.total || 0)
        vTotal += orderTotal

        let orderCost = 0
        ;(ord.order_items || []).forEach((it: any) => {
          orderCost += Number(it.quantity || 1) * Number(it.unit_cost || 0)
        })
        cTotal += orderCost

        if (ord.is_flash_sale) {
          bMap.flash.amount += orderTotal
          bMap.flash.cost += orderCost
          bMap.flash.count += 1
        } else if (ord.collaborator_id) {
          bMap.collaborators.amount += orderTotal
          bMap.collaborators.cost += orderCost
          bMap.collaborators.count += 1
        } else if (ord.payment_method === 'card') {
          bMap.card.amount += orderTotal
          bMap.card.cost += orderCost
          bMap.card.count += 1
        } else if (ord.payment_method === 'transfer') {
          bMap.transfer.amount += orderTotal
          bMap.transfer.cost += orderCost
          bMap.transfer.count += 1
        } else {
          bMap.cash.amount += orderTotal
          bMap.cash.cost += orderCost
          bMap.cash.count += 1
        }
      })

      const eTotal = (expenses || []).reduce((acc: number, curr: any) => acc + Number(curr.amount || 0), 0)

      setVentasTotal(vTotal)
      setCostoTotal(cTotal)
      setEgresosTotal(eTotal)
      setBreakdown(bMap)
    } finally {
      setTimeout(() => setLoading(false), 200)
    }
  }, [supabase, storeId, startDate, endDate])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  const selectPreset = (type: PeriodPreset) => {
    setPeriod(type)
    setPeriodModalOpen(false)
    const now = new Date()

    if (type === 'daily') {
      const s = new Date(now)
      s.setHours(0, 0, 0, 0)
      const e = new Date(now)
      e.setHours(23, 59, 59, 999)
      setStartDate(s.toISOString())
      setEndDate(e.toISOString())
    } else if (type === 'weekly') {
      const s = new Date(now)
      s.setDate(s.getDate() - 7)
      s.setHours(0, 0, 0, 0)
      setStartDate(s.toISOString())
      setEndDate(now.toISOString())
    } else if (type === 'monthly') {
      const s = new Date(now.getFullYear(), now.getMonth(), 1)
      setStartDate(s.toISOString())
      setEndDate(now.toISOString())
    } else if (type === 'yearly') {
      const s = new Date(now.getFullYear(), 0, 1)
      setStartDate(s.toISOString())
      setEndDate(now.toISOString())
    }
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
          {.map((i) => (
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

        <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-xl space-y-3">
          <div className="flex justify-between items-center">
            <div className="h-5 w-24 rounded-md bg-white/[0.08] animate-pulse" />
            <div className="h-4 w-4 rounded-full bg-white/[0.06] animate-pulse" />
          </div>
          <div className="h-3 w-full rounded bg-white/[0.04] animate-pulse" />
          <div className="h-3 w-3/4 rounded bg-white/[0.04] animate-pulse" />
          <div className="space-y-2 pt-2 border-t border-white/[0.06]">
            <div className="flex justify-between">
              <div className="h-3 w-16 rounded bg-white/[0.05] animate-pulse" />
              <div className="h-3 w-20 rounded bg-white/[0.05] animate-pulse" />
            </div>
            <div className="flex justify-between">
              <div className="h-3 w-36 rounded bg-white/[0.05] animate-pulse" />
              <div className="h-3 w-20 rounded bg-white/[0.05] animate-pulse" />
            </div>
          </div>
        </div>

        <div className="space-y-2.5">
          {.map((i) => (
            <div
              key={i}
              className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-xl"
              style={{ animationDelay: `${i * 100}ms` }}
            >
              <div className="flex items-center gap-3">
                <div className="h-8 w-8 rounded-xl bg-white/[0.06] animate-pulse" />
                <div className="space-y-1.5">
                  <div className="h-3.5 w-28 rounded bg-white/[0.08] animate-pulse" />
                  <div className="h-2.5 w-16 rounded bg-white/[0.04] animate-pulse" />
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="h-5 w-20 rounded bg-white/[0.08] animate-pulse" />
                <div className="h-4 w-4 rounded bg-white/[0.04] animate-pulse" />
              </div>
            </div>
          ))}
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

      <div className="flex items-center justify-between gap-2 overflow-x-auto pb-1 animate-fade-in">
        <div className="flex items-center gap-1.5">
          {recentDays.map((d) => {
            const isSelected = startDate.split('T')[0] === d.date.split('T')[0]
            return (
              <button
                key={d.label}
                type="button"
                onClick={() => {
                  setStartDate(d.date)
                  setEndDate(d.endDate)
                  setPeriod('daily')
                }}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap active:scale-95 transition-all duration-200 ${
                  isSelected
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
                    : 'bg-white/[0.04] text-sand-200/70 hover:bg-white/[0.08] hover:text-white border border-white/10'
                }`}
              >
                {d.label}
              </button>
            )
          })}
        </div>

        <button
          type="button"
          onClick={() => setPeriodModalOpen(true)}
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/15 bg-white/[0.05] text-sand-100 hover:bg-white/10 active:scale-90 transition-all duration-200"
          title="Elegir período"
        >
          <Calendar size={15} />
        </button>
      </div>

      {/* 1. Tarjeta Balance */}
      <div className="animate-fade-up rounded-3xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-xl shadow-lift transition-all duration-300 hover:border-white/15">
        <div className="grid grid-cols-2 divide-x divide-white/10 pb-4">
          <div className="pr-4">
            <span className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-sand-200/50">
              <ArrowUpRight size={14} className="text-emerald-400" /> Ingresos
            </span>
            <p className="font-display text-2xl font-bold tracking-tight text-sand-50 mt-1 tabular-nums">
              {money(ventasTotal)}
            </p>
          </div>
          <div className="pl-4">
            <span className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-sand-200/50">
              <ArrowDownLeft size={14} className="text-rose-400" /> Egresos
            </span>
            <p className="font-display text-2xl font-bold tracking-tight text-rose-300 mt-1 tabular-nums">
              -{money(egresosTotal)}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-white/10 pt-4">
          <span className="font-medium text-sm text-sand-200/80">Balance</span>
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
          <span className="font-display text-lg font-bold text-sand-50">Ganancia</span>
          <div className="grid h-7 w-7 place-items-center rounded-full bg-white/[0.04]">
            {gananciaOpen ? (
              <ChevronUp size={16} className="text-sand-200/70" />
            ) : (
              <ChevronDown size={16} className="text-sand-200/70" />
            )}
          </div>
        </button>

        {gananciaOpen && (
          <div className="mt-4 space-y-3 pt-2 text-xs border-t border-white/[0.08] animate-fade-in">
            <p className="text-sand-200/60 leading-relaxed">
              Se calcula restando de tus ventas el costo que tienes registrado en los productos.
            </p>

            <div className="flex items-center justify-between pt-2">
              <span className="text-sand-200/80">Ventas</span>
              <span className="font-semibold text-sand-50 tabular-nums">{money(ventasTotal)}</span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-sand-200/80">Costo de productos que vendiste</span>
              <span className="font-semibold text-rose-400 tabular-nums">-{money(costoTotal)}</span>
            </div>

            <div className="flex items-center justify-between border-t border-white/10 pt-3 text-sm">
              <span className="font-bold text-sand-50">Ganancia estimada</span>
              <span className="font-display font-extrabold text-base text-emerald-300 tabular-nums">
                {money(gananciaEstimada)}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* 3. Desglose con Venta Flash y Colaboradores */}
      <div className="animate-fade-up [animation-delay:200ms] space-y-2.5">
        {channels.map(({ key, label, icon: Icon, amount, cost, count }) => {
          const isOpen = Boolean(openSections[key])
          const profit = amount - cost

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
                    <span className="text-[11px] text-sand-200/40">{count} transacciones</span>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <span className="font-display font-bold text-sand-50 text-sm tabular-nums">
                    {money(amount)}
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
                    <span>Venta bruta</span>
                    <span className="text-sand-100 font-medium tabular-nums">{money(amount)}</span>
                  </div>
                  <div className="flex justify-between text-sand-200/70">
                    <span>Costo asignado</span>
                    <span className="text-rose-300 font-medium tabular-nums">-{money(cost)}</span>
                  </div>
                  <div className="flex justify-between border-t border-white/10 pt-2 font-bold">
                    <span className="text-sand-50">Margen neto de canal</span>
                    <span className="text-emerald-400 tabular-nums">{money(profit)}</span>
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {periodModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 animate-fade-in">
          <div className="absolute inset-0 bg-black/80 backdrop-blur-sm" onClick={() => setPeriodModalOpen(false)} />
          <div className="relative w-full max-w-sm rounded-3xl border border-white/15 bg-[#0e1711] p-6 shadow-lift text-sand-50 z-10 animate-sheet-in">
            <div className="flex items-center justify-between pb-4 border-b border-white/10">
              <h3 className="font-display font-bold text-base">Elige el periodo que quieres ver:</h3>
              <button
                type="button"
                onClick={() => setPeriodModalOpen(false)}
                className="grid h-7 w-7 place-items-center rounded-full text-sand-200/60 hover:bg-white/10 active:scale-90 transition"
              >
                <X size={16} />
              </button>
            </div>

            <div className="divide-y divide-white/[0.06] text-sm">
              <button
                type="button"
                onClick={() => selectPreset('daily')}
                className="flex w-full py-3.5 hover:text-emerald-300 active:translate-x-1 transition text-left"
              >
                Diario
              </button>
              <button
                type="button"
                onClick={() => selectPreset('weekly')}
                className="flex w-full py-3.5 hover:text-emerald-300 active:translate-x-1 transition text-left"
              >
                Semanal
              </button>
              <button
                type="button"
                onClick={() => selectPreset('monthly')}
                className="flex w-full py-3.5 hover:text-emerald-300 active:translate-x-1 transition text-left"
              >
                Mensual
              </button>
              <button
                type="button"
                onClick={() => selectPreset('yearly')}
                className="flex w-full py-3.5 hover:text-emerald-300 active:translate-x-1 transition text-left"
              >
                Anual
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
