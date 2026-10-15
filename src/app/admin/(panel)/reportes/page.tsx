'use client'

import { useState, useMemo } from 'react'
import { useAdmin } from '@/components/admin/AdminContext'
import { Badge, LiquidCard, Loading, PageTitle, Stat, td, th } from '@/components/admin/ui'
import { useLoad } from '@/components/admin/hooks'
import { fmtDate, money, daysAgoStr, todayStr } from '@/lib/format'
import {
  Calendar,
  Download,
  Search,
  TrendingDown,
  TrendingUp,
  Zap,
  Filter,
  X,
} from 'lucide-react'
import { fetchFinancialOverviewAction } from '@/actions/sales'

type PeriodPreset = 'all' | 'today' | 'yesterday' | '7d' | '30d' | 'month' | 'year' | 'custom_day' | 'custom_range'

export default function ReportesPage() {
  const { companyId, storeId, canViewFinancials, company, toast } = useAdmin()
  const [tab, setTab] = useState<'financials' | 'sales' | 'expenses'>('financials')

  const activeCompanyId = companyId || company?.id

  // Filtros reactivos de búsqueda y fecha
  const [searchQuery, setSearchQuery] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [periodPreset, setPeriodPreset] = useState<PeriodPreset>('all')
  const [periodModalOpen, setPeriodModalOpen] = useState(false)
  const [modalTab, setModalTab] = useState<'presets' | 'specific_day' | 'date_range'>('presets')

  // Estados para selección manual en modal
  const [customDay, setCustomDay] = useState(() => todayStr())
  const [rangeStart, setRangeStart] = useState(() => daysAgoStr(7))
  const [rangeEnd, setRangeEnd] = useState(() => todayStr())
  const [customLabel, setCustomLabel] = useState('')

  const data = useLoad(async () => {
    const res = await fetchFinancialOverviewAction({
      companyId: activeCompanyId,
      storeId: storeId || undefined,
    })

    return {
      orders: (res.orders || []) as any[],
      expenses: (res.expenses || []) as any[],
      collabSales: (res.collabSales || []) as any[],
    }
  }, [activeCompanyId, storeId])

  const applyPreset = (preset: PeriodPreset) => {
    setPeriodPreset(preset)
    const today = todayStr()
    setCustomLabel('')

    if (preset === 'today') {
      setFrom(today)
      setTo(today)
    } else if (preset === 'yesterday') {
      const y = daysAgoStr(1)
      setFrom(y)
      setTo(y)
      setCustomLabel('Ayer')
    } else if (preset === '7d') {
      setFrom(daysAgoStr(7))
      setTo(today)
    } else if (preset === '30d') {
      setFrom(daysAgoStr(30))
      setTo(today)
    } else if (preset === 'month') {
      const now = new Date()
      const firstDay = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`
      setFrom(firstDay)
      setTo(today)
    } else if (preset === 'year') {
      const now = new Date()
      setFrom(`${now.getFullYear()}-01-01`)
      setTo(today)
    } else if (preset === 'all') {
      setFrom('')
      setTo('')
    }
  }

  const applySpecificDay = () => {
    if (!customDay) return
    const [y, m, d] = customDay.split('-').map(Number)
    const s = new Date(y, m - 1, d)
    setFrom(customDay)
    setTo(customDay)
    setPeriodPreset('custom_day')
    const monthShort = s.toLocaleString('es-DO', { month: 'short' }).replace('.', '')
    setCustomLabel(`${d} ${monthShort} ${y}`)
    setPeriodModalOpen(false)
  }

  const applyDateRange = () => {
    if (!rangeStart || !rangeEnd) return
    const [y1, m1, d1] = rangeStart.split('-').map(Number)
    const [y2, m2, d2] = rangeEnd.split('-').map(Number)
    const s = new Date(y1, m1 - 1, d1)
    const e = new Date(y2, m2 - 1, d2)
    if (s.getTime() > e.getTime()) {
      alert('La fecha inicial debe ser anterior o igual a la fecha final')
      return
    }
    setFrom(rangeStart)
    setTo(rangeEnd)
    setPeriodPreset('custom_range')
    const m1Short = s.toLocaleString('es-DO', { month: 'short' }).replace('.', '')
    const m2Short = e.toLocaleString('es-DO', { month: 'short' }).replace('.', '')
    setCustomLabel(`${d1} ${m1Short} - ${d2} ${m2Short}`)
    setPeriodModalOpen(false)
  }

  const { filteredOrders, filteredExpenses, filteredCollabs } = useMemo(() => {
    const rawOrders = data.data?.orders ?? []
    const rawExpenses = data.data?.expenses ?? []
    const rawCollabs = data.data?.collabSales ?? []

    const q = searchQuery.trim().toLowerCase()
    const fromTime = from ? new Date(`${from}T00:00:00`).getTime() : null
    const toTime = to ? new Date(`${to}T23:59:59.999`).getTime() : null

    const fOrders = rawOrders.filter((o) => {
      const oTime = new Date(o.created_at).getTime()
      if (fromTime && oTime < fromTime) return false
      if (toTime && oTime > toTime) return false

      if (q) {
        const text = [
          o.customer_name ?? '',
          o.order_number ? `#${o.order_number}` : '',
          o.payment_method ?? '',
          o.notes ?? '',
          o.source ?? '',
        ].join(' ').toLowerCase()
        if (!text.includes(q)) return false
      }
      return true
    })

    const fExpenses = rawExpenses.filter((e) => {
      const eTime = new Date(e.created_at).getTime()
      if (fromTime && eTime < fromTime) return false
      if (toTime && eTime > toTime) return false

      if (q) {
        const text = [
          e.concept ?? '',
          e.category ?? '',
          e.beneficiary ?? '',
          e.reference ?? '',
          e.payment_method ?? '',
          e.notes ?? '',
        ].join(' ').toLowerCase()
        if (!text.includes(q)) return false
      }
      return true
    })

    const fCollabs = rawCollabs.filter((c) => {
      if (!c.created_at) return true
      const cTime = new Date(c.created_at).getTime()
      if (fromTime && cTime < fromTime) return false
      if (toTime && cTime > toTime) return false
      return true
    })

    return { filteredOrders: fOrders, filteredExpenses: fExpenses, filteredCollabs: fCollabs }
  }, [data.data, searchQuery, from, to])

  // En Venta Flash SOLO se toma la ganancia neta como ingreso
  let regularSalesTotal = 0
  let flashProfitsTotal = 0
  let flashCount = 0

  filteredOrders.forEach((o) => {
    const isFlash = o.notes?.includes('[VENTA_FLASH:')
    const match = o.notes?.match(/\[VENTA_FLASH:inv=([\d.]+):sale=([\d.]+):profit=([\d.]+)/)

    if (isFlash && match) {
      const inv = Number(match[1]) || 0
      const sale = Number(match[2]) || Number(o.total || 0)
      const profit = Number(match[3]) || (sale - inv)
      flashProfitsTotal += profit
      flashCount += 1
    } else {
      regularSalesTotal += Number(o.total || 0)
    }
  })

  const totalEffectiveIncome = regularSalesTotal + flashProfitsTotal
  const totalExpenses = filteredExpenses.reduce((s, e) => s + Number(e.amount || 0), 0)
  const totalCommissions = filteredCollabs.reduce((s, c) => s + Number(c.total_commission || 0), 0)
  const netEarnings = totalEffectiveIncome - totalExpenses - totalCommissions
  const profitMargin = totalEffectiveIncome > 0 ? ((netEarnings / totalEffectiveIncome) * 100).toFixed(1) : '0'

  function exportarCSV() {
    let rows: string[][] = []

    if (tab === 'sales') {
      if (filteredOrders.length === 0) {
        return toast('No hay datos para exportar', 'err')
      }
      rows.push(['Fecha', 'Cliente / Concepto', 'Origen / Canal', 'Forma de Pago', 'Monto Computado (RD$)'])
      filteredOrders.forEach((o) => {
        const isFlash = o.notes?.includes('[VENTA_FLASH:')
        const match = o.notes?.match(/\[VENTA_FLASH:inv=([\d.]+):sale=([\d.]+):profit=([\d.]+)/)
        const flashProfit = match ? Number(match[3]) || 0 : Number(o.total || 0)
        const canal = isFlash ? 'Venta Flash' : o.source === 'pos' ? 'Punto de Venta (POS)' : 'Catálogo Web'
        const monto = isFlash ? flashProfit : Number(o.total || 0)
        rows.push([
          fmtDate(o.created_at),
          o.customer_name || 'Cliente general',
          canal,
          o.payment_method || 'efectivo',
          String(monto),
        ])
      })
    } else if (tab === 'expenses') {
      if (filteredExpenses.length === 0) {
        return toast('No hay datos para exportar', 'err')
      }
      rows.push(['Fecha', 'Concepto / Motivo', 'Categoría', 'Forma de Pago', 'Monto (RD$)'])
      filteredExpenses.forEach((e) => {
        rows.push([
          fmtDate(e.created_at),
          e.concept || '',
          e.category || '',
          e.payment_method || 'efectivo',
          String(e.amount || 0),
        ])
      })
    } else {
      if (filteredOrders.length === 0 && filteredExpenses.length === 0) {
        return toast('No hay datos para exportar', 'err')
      }
      rows.push(['Tipo', 'Concepto', 'Total (RD$)'])
      rows.push(['Ingreso', `Facturación Regular (${filteredOrders.length - flashCount} pedidos)`, String(regularSalesTotal)])
      rows.push(['Ingreso', `Ganancia Neta Venta Flash (${flashCount} ventas)`, String(flashProfitsTotal)])
      rows.push(['Ingreso Total', 'Ingresos Netos Reales', String(totalEffectiveIncome)])
      rows.push(['Egreso', `Gastos Operativos (${filteredExpenses.length} egresos)`, String(totalExpenses)])
      rows.push(['Egreso', 'Comisiones Liquidadas a Colaboradores', String(totalCommissions)])
      rows.push(['Balance', 'Utilidad Neta del Período', String(netEarnings)])
    }

    const escapeVal = (v: any) => {
      const str = String(v ?? '')
      if (str.includes(';') || str.includes('\n') || str.includes('"')) {
        return `"${str.replace(/"/g, '""')}"`
      }
      return str
    }

    const csv = rows.map((r) => r.map(escapeVal).join(';')).join('\r\n')
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'reporte-financiero.csv'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-6 pb-16 animate-fade-in">
      <PageTitle
        title="Reportes Empresariales & Finanzas"
        sub="Estados de resultados, rentabilidad neta real, flujo de caja y exportaciones ejecutivas"
        actions={
          <button
            type="button"
            onClick={exportarCSV}
            className="rounded-full border border-white/15 bg-white/[0.04] px-4 py-2 text-xs font-semibold text-sand-200 hover:bg-white/10 active:scale-95 transition flex items-center gap-1.5 cursor-pointer"
          >
            <Download size={14} /> Exportar CSV
          </button>
        }
      />

      {/* PANEL DE CONTROL: BUSCADOR Y FILTROS TEMPORALES */}
      <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-4 sm:p-5 backdrop-blur-xl shadow-lift space-y-3.5">
        <div className="flex items-center justify-between gap-2 overflow-x-auto pb-1 text-xs">
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-sand-200/50 mr-1 shrink-0 flex items-center gap-1">
              <Filter size={11} /> Período:
            </span>
            {[
              { id: 'all', label: 'Todo el Historial' },
              { id: 'today', label: 'Hoy' },
              { id: 'yesterday', label: 'Ayer' },
              { id: '7d', label: 'Últimos 7 días' },
              { id: '30d', label: 'Últimos 30 días' },
              { id: 'month', label: 'Este mes' },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p.id as any)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all duration-200 active:scale-95 cursor-pointer ${
                  periodPreset === p.id
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
                    : 'bg-white/[0.04] text-sand-200/70 hover:bg-white/[0.08] hover:text-white border border-white/10'
                }`}
              >
                {p.label}
              </button>
            ))}

            {(periodPreset === 'custom_day' || periodPreset === 'custom_range') && (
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
            className={`grid h-8 w-8 shrink-0 place-items-center rounded-full border transition-all duration-200 cursor-pointer ${
              periodPreset === 'custom_day' || periodPreset === 'custom_range'
                ? 'border-emerald-500/40 bg-emerald-500/20 text-emerald-300'
                : 'border-white/15 bg-white/[0.05] text-sand-100 hover:bg-white/10 active:scale-90'
            }`}
            title="Elegir período o fecha personalizada"
          >
            <Calendar size={14} />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
          <div className="sm:col-span-6 relative">
            <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sand-200/40" />
            <input
              type="text"
              className="field !pl-9.5 !py-2 text-xs sm:text-sm w-full"
              placeholder="Buscar por cliente, orden #, motivo de gasto, proveedor..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-sand-200/40 hover:text-white"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <div className="sm:col-span-3">
            <div className="flex items-center gap-1.5 bg-white/[0.03] border border-white/10 rounded-2xl px-3 py-1.5">
              <span className="text-[10px] uppercase font-bold text-sand-200/50">Desde</span>
              <input
                type="date"
                className="bg-transparent text-xs text-sand-100 font-medium focus:outline-none w-full cursor-pointer"
                value={from}
                onChange={(e) => {
                  setFrom(e.target.value)
                  setPeriodPreset('custom_range')
                  setCustomLabel(e.target.value && to ? `${e.target.value} - ${to}` : 'Personalizado')
                }}
              />
            </div>
          </div>

          <div className="sm:col-span-3 flex items-center gap-2">
            <div className="flex items-center gap-1.5 bg-white/[0.03] border border-white/10 rounded-2xl px-3 py-1.5 flex-1">
              <span className="text-[10px] uppercase font-bold text-sand-200/50">Hasta</span>
              <input
                type="date"
                className="bg-transparent text-xs text-sand-100 font-medium focus:outline-none w-full cursor-pointer"
                value={to}
                onChange={(e) => {
                  setTo(e.target.value)
                  setPeriodPreset('custom_range')
                  setCustomLabel(from && e.target.value ? `${from} - ${e.target.value}` : 'Personalizado')
                }}
              />
            </div>
            {(from || to) && (
              <button
                type="button"
                onClick={() => applyPreset('all')}
                className="grid h-8 w-8 place-items-center rounded-xl bg-white/[0.05] hover:bg-white/10 text-sand-200/70 hover:text-white transition shrink-0 cursor-pointer"
                title="Limpiar fechas y volver a Todo el Historial"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* KPI CARDS */}
      {canViewFinancials ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat
            label="Ingresos Reales por Ventas"
            value={money(totalEffectiveIncome)}
            sub={`${filteredOrders.length - flashCount} tienda · ${flashCount} flash (ganancia neta)`}
          />
          <Stat
            label="Gastos Operativos"
            value={money(totalExpenses)}
            sub={`${filteredExpenses.length} egresos asentados`}
          />
          <Stat
            label="Comisiones Pagadas"
            value={money(totalCommissions)}
            sub="red comercial y B2B"
          />
          <div className="relative isolate overflow-hidden rounded-3xl border border-emerald-500/35 bg-emerald-950/25 p-6 backdrop-blur-2xl shadow-lift">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-emerald-300">
              Utilidad Neta Real
            </p>
            <p className="mt-3 font-display text-3xl font-semibold tracking-tight text-emerald-100 sm:text-4xl tabular-nums">
              {money(netEarnings)}
            </p>
            <p className="mt-1.5 text-xs text-emerald-300/60 font-semibold">
              Margen de Utilidad: {profitMargin}%
            </p>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 text-xs text-sand-200/50">
          La visualización de métricas financieras globales está restringida para tu rol.
        </div>
      )}

      {/* PESTAÑAS */}
      <div className="flex border-b border-white/[0.08] gap-6 text-sm">
        <button
          type="button"
          onClick={() => setTab('financials')}
          className={`pb-3 font-semibold transition cursor-pointer ${
            tab === 'financials' ? 'border-b-2 border-army-400 text-sand-50' : 'text-sand-200/50 hover:text-sand-100'
          }`}
        >
          Estado de Resultados
        </button>

        <button
          type="button"
          onClick={() => setTab('sales')}
          className={`pb-3 font-semibold transition flex items-center gap-1.5 cursor-pointer ${
            tab === 'sales' ? 'border-b-2 border-emerald-400 text-emerald-300' : 'text-sand-200/50 hover:text-sand-100'
          }`}
        >
          <TrendingUp size={14} className={tab === 'sales' ? 'text-emerald-400' : ''} />
          Desglose de Ventas ({filteredOrders.length})
        </button>

        <button
          type="button"
          onClick={() => setTab('expenses')}
          className={`pb-3 font-semibold transition flex items-center gap-1.5 cursor-pointer ${
            tab === 'expenses' ? 'border-b-2 border-rose-400 text-rose-300' : 'text-sand-200/50 hover:text-sand-100'
          }`}
        >
          <TrendingDown size={14} className={tab === 'expenses' ? 'text-rose-400' : ''} />
          Desglose de Gastos ({filteredExpenses.length})
        </button>
      </div>

      {/* CONTENIDO SEGÚN PESTAÑA */}
      {data.loading && !data.data ? (
        <Loading error={data.error} />
      ) : tab === 'financials' ? (
        <LiquidCard className="space-y-6">
          <h3 className="font-display text-xl font-semibold text-sand-50 border-b border-white/[0.08] pb-3">
            Desglose Financiero Consolidado
          </h3>

          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between py-2 border-b border-white/[0.04]">
              <span className="text-sand-200/70">
                Facturación Tienda Física & Web ({filteredOrders.length - flashCount} pedidos regulares)
              </span>
              <span className="font-mono font-bold text-sand-50">{money(regularSalesTotal)}</span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-white/[0.04]">
              <span className="text-emerald-300/80">
                (+) Ganancia Neta Real de Ventas Flash ({flashCount} ventas rápidas)
              </span>
              <span className="font-mono font-bold text-emerald-300">+{money(flashProfitsTotal)}</span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-white/[0.04]">
              <span className="text-rose-300/80">
                (-) Gastos Operativos & Egresos ({filteredExpenses.length} gastos)
              </span>
              <span className="font-mono font-bold text-rose-300">-{money(totalExpenses)}</span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-white/[0.04]">
              <span className="text-rose-300/80">(-) Comisiones Liquidadas a Colaboradores</span>
              <span className="font-mono font-bold text-rose-300">-{money(totalCommissions)}</span>
            </div>
            <div className="flex items-center justify-between py-4 border-t border-white/10 text-base">
              <span className="font-display font-semibold text-sand-50">Balance Neto Final / Utilidad Real</span>
              <span
                className={`font-mono font-bold text-xl tabular-nums ${
                  netEarnings >= 0 ? 'text-emerald-300' : 'text-rose-300'
                }`}
              >
                {money(netEarnings)}
              </span>
            </div>
          </div>
        </LiquidCard>
      ) : tab === 'sales' ? (
        <LiquidCard>
          <div className="flex items-center justify-between mb-4 border-b border-white/[0.08] pb-3">
            <div>
              <h3 className="font-display text-xl font-semibold text-sand-50 flex items-center gap-2">
                <TrendingUp size={20} className="text-emerald-400" />
                Ventas Facturadas Asentadas
              </h3>
              <p className="text-xs text-sand-200/50 mt-0.5">
                Las ventas flash reflejan su ganancia neta real para no inflar las finanzas
              </p>
            </div>
            <span className="font-mono font-bold text-emerald-300 text-lg">
              Total Ingresos: +{money(totalEffectiveIncome)}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-sand-100">
              <thead>
                <tr className="border-b border-white/[0.08]">
                  <th className={th}>Fecha</th>
                  <th className={th}>Cliente / Concepto</th>
                  <th className={th}>Origen / Canal</th>
                  <th className={th}>Forma de Pago</th>
                  <th className={`${th} text-right`}>Monto Computado (RD$)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {filteredOrders.map((o) => {
                  const isFlash = o.notes?.includes('[VENTA_FLASH:')
                  const match = o.notes?.match(/\[VENTA_FLASH:inv=([\d.]+):sale=([\d.]+):profit=([\d.]+)/)
                  const flashInv = match ? Number(match[1]) || 0 : 0
                  const flashSale = match ? Number(match[2]) || Number(o.total || 0) : Number(o.total || 0)
                  const flashProfit = match ? Number(match[3]) || (flashSale - flashInv) : (flashSale - flashInv)

                  return (
                    <tr key={o.id} className="hover:bg-white/[0.02]">
                      <td className={`${td} text-sand-200/60 text-xs`}>{fmtDate(o.created_at)}</td>
                      <td className={`${td} font-medium text-sand-50`}>
                        {o.order_number ? `#${o.order_number} · ` : ''}{o.customer_name || 'Cliente general'}
                        {isFlash && (
                          <span className="block text-[11px] text-amber-300/80">
                            ⚡ Venta: {money(flashSale)} · Inversión: -{money(flashInv)}
                          </span>
                        )}
                      </td>
                      <td className={td}>
                        {isFlash ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 text-xs text-amber-300 font-medium">
                            <Zap size={11} className="fill-amber-400" /> Venta Flash
                          </span>
                        ) : o.source === 'pos' ? (
                          <span className="inline-block rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-xs text-emerald-300 font-medium">
                            Punto de Venta (POS)
                          </span>
                        ) : (
                          <span className="inline-block rounded-full bg-blue-500/15 border border-blue-500/30 px-2.5 py-0.5 text-xs text-blue-300 font-medium">
                            Catálogo Web
                          </span>
                        )}
                      </td>
                      <td className={`${td} capitalize text-sand-200/70 text-xs`}>{o.payment_method || 'efectivo'}</td>
                      <td className={`${td} text-right font-mono font-bold tabular-nums`}>
                        {isFlash ? (
                          <div>
                            <span className="text-emerald-300 font-bold block">+{money(flashProfit)}</span>
                            <span className="text-[10px] text-emerald-400/70 font-semibold block uppercase">
                              Ganancia Neta
                            </span>
                          </div>
                        ) : (
                          <span className="text-emerald-300">+{money(o.total)}</span>
                        )}
                      </td>
                    </tr>
                  )
                })}
                {filteredOrders.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-sm text-sand-200/40">
                      No hay ventas facturadas que coincidan con la búsqueda o fecha
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Resumen al pie */}
          <div className="mt-6 pt-4 border-t border-white/[0.08]">
            <h4 className="text-xs font-bold uppercase tracking-wider text-sand-200/50 mb-3">
              Resumen Consolidado por Canal
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-3">
                <span className="text-[11px] text-sand-200/60 block">Punto de Venta (POS)</span>
                <span className="font-mono font-bold text-emerald-300 text-sm">
                  {money(filteredOrders.filter((o) => o.source === 'pos' && !o.notes?.includes('[VENTA_FLASH:')).reduce((s, o) => s + Number(o.total || 0), 0))}
                </span>
                <span className="text-[10px] text-sand-200/40 block mt-0.5">
                  {filteredOrders.filter((o) => o.source === 'pos' && !o.notes?.includes('[VENTA_FLASH:')).length} pedidos
                </span>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-3">
                <span className="text-[11px] text-sand-200/60 block">Catálogo Web</span>
                <span className="font-mono font-bold text-blue-300 text-sm">
                  {money(filteredOrders.filter((o) => o.source === 'catalog').reduce((s, o) => s + Number(o.total || 0), 0))}
                </span>
                <span className="text-[10px] text-sand-200/40 block mt-0.5">
                  {filteredOrders.filter((o) => o.source === 'catalog').length} pedidos
                </span>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-3">
                <span className="text-[11px] text-sand-200/60 block flex items-center gap-1">
                  <Zap size={11} className="text-amber-400" /> Ganancia Venta Flash
                </span>
                <span className="font-mono font-bold text-amber-300 text-sm">
                  {money(flashProfitsTotal)}
                </span>
                <span className="text-[10px] text-sand-200/40 block mt-0.5">
                  {flashCount} ventas flash (neta)
                </span>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-3">
                <span className="text-[11px] text-sand-200/60 block">Vendedores Externos B2B</span>
                <span className="font-mono font-bold text-sand-100 text-sm">
                  {money(filteredCollabs.reduce((s, c) => s + Number(c.total_amount || 0), 0))}
                </span>
                <span className="text-[10px] text-sand-200/40 block mt-0.5">
                  {filteredCollabs.length} transacciones
                </span>
              </div>
            </div>
          </div>
        </LiquidCard>
      ) : (
        <LiquidCard>
          <div className="flex items-center justify-between mb-4 border-b border-white/[0.08] pb-3">
            <h3 className="font-display text-xl font-semibold text-sand-50 flex items-center gap-2">
              <TrendingDown size={20} className="text-rose-400" />
              Gastos Operativos Asentados
            </h3>
            <span className="font-mono font-bold text-rose-300 text-lg">
              Total: -{money(totalExpenses)}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-sand-100">
              <thead>
                <tr className="border-b border-white/[0.08]">
                  <th className={th}>Fecha</th>
                  <th className={th}>Concepto / Motivo</th>
                  <th className={th}>Categoría</th>
                  <th className={th}>Forma de Pago</th>
                  <th className={`${th} text-right`}>Monto (RD$)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {filteredExpenses.map((e) => (
                  <tr key={e.id} className="hover:bg-white/[0.02]">
                    <td className={`${td} text-sand-200/60 text-xs`}>{fmtDate(e.created_at)}</td>
                    <td className={`${td} font-medium text-sand-50`}>
                      {e.concept}
                      {e.beneficiary && <span className="block text-[11px] text-sand-200/50">Prov: {e.beneficiary}</span>}
                      {e.reference && <span className="block text-[10px] text-sand-200/40 font-mono">Ref: {e.reference}</span>}
                    </td>
                    <td className={td}>
                      <span className="inline-block rounded-full bg-rose-500/15 border border-rose-500/30 px-2.5 py-0.5 text-xs text-rose-300 font-medium">
                        {e.category}
                      </span>
                    </td>
                    <td className={`${td} capitalize text-sand-200/70 text-xs`}>{e.payment_method || 'efectivo'}</td>
                    <td className={`${td} text-right font-mono font-bold text-rose-300`}>
                      -{money(e.amount)}
                    </td>
                  </tr>
                ))}
                {filteredExpenses.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-sm text-sand-200/40">
                      No hay gastos operativos que coincidan con la búsqueda o fecha
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </LiquidCard>
      )}

      {/* MODAL DE PERÍODO CON OPCIONES PERSONALIZADAS */}
      {periodModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 animate-fade-in">
          <div className="absolute inset-0 bg-black/80 backdrop-blur-sm" onClick={() => setPeriodModalOpen(false)} />
          <div className="relative w-full max-w-md rounded-3xl border border-white/15 bg-[#0e1711] p-6 shadow-lift text-sand-50 z-10 animate-sheet-in space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <h3 className="font-display font-bold text-base text-sand-50">Filtrar período del reporte</h3>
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
                  onClick={() => {
                    applyPreset('all')
                    setPeriodModalOpen(false)
                  }}
                  className={`flex w-full py-3 hover:text-emerald-300 active:translate-x-1 transition text-left font-semibold ${
                    periodPreset === 'all' ? 'text-emerald-400' : 'text-sand-100'
                  }`}
                >
                  Todo el Historial
                </button>
                <button
                  type="button"
                  onClick={() => {
                    applyPreset('today')
                    setPeriodModalOpen(false)
                  }}
                  className="flex w-full py-3 hover:text-emerald-300 active:translate-x-1 transition text-left text-sand-100"
                >
                  Hoy
                </button>
                <button
                  type="button"
                  onClick={() => {
                    applyPreset('yesterday')
                    setPeriodModalOpen(false)
                  }}
                  className="flex w-full py-3 hover:text-emerald-300 active:translate-x-1 transition text-left text-sand-100"
                >
                  Ayer
                </button>
                <button
                  type="button"
                  onClick={() => {
                    applyPreset('7d')
                    setPeriodModalOpen(false)
                  }}
                  className="flex w-full py-3 hover:text-emerald-300 active:translate-x-1 transition text-left text-sand-100"
                >
                  Últimos 7 días
                </button>
                <button
                  type="button"
                  onClick={() => {
                    applyPreset('30d')
                    setPeriodModalOpen(false)
                  }}
                  className="flex w-full py-3 hover:text-emerald-300 active:translate-x-1 transition text-left text-sand-100"
                >
                  Últimos 30 días
                </button>
                <button
                  type="button"
                  onClick={() => {
                    applyPreset('month')
                    setPeriodModalOpen(false)
                  }}
                  className="flex w-full py-3 hover:text-emerald-300 active:translate-x-1 transition text-left text-sand-100"
                >
                  Este mes
                </button>
                <button
                  type="button"
                  onClick={() => {
                    applyPreset('year')
                    setPeriodModalOpen(false)
                  }}
                  className="flex w-full py-3 hover:text-emerald-300 active:translate-x-1 transition text-left text-sand-100"
                >
                  Este año
                </button>
              </div>
            )}

            {/* 2. MODO DÍA EN ESPECÍFICO */}
            {modalTab === 'specific_day' && (
              <div className="space-y-4 pt-1 animate-fade-in text-xs">
                <p className="text-sand-200/70 leading-relaxed">
                  Selecciona una fecha exacta pasada o presente para auditar los reportes financieros de ese día:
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
                  Filtra un rango manual entre fechas para comparar el flujo financiero de cualquier período:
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
