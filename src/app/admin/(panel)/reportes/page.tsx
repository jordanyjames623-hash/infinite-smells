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

export default function ReportesPage() {
  const { companyId, storeId, canViewFinancials, company } = useAdmin()
  const [tab, setTab] = useState<'financials' | 'sales' | 'expenses'>('financials')

  const activeCompanyId = companyId || company?.id

  // Filtros reactivos de búsqueda y fecha
  const [searchQuery, setSearchQuery] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [periodPreset, setPeriodPreset] = useState<'all' | 'today' | '7d' | '30d' | 'month'>('all')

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

  const applyPreset = (preset: 'all' | 'today' | '7d' | '30d' | 'month') => {
    setPeriodPreset(preset)
    const today = todayStr()
    if (preset === 'today') {
      setFrom(today)
      setTo(today)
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
    } else if (preset === 'all') {
      setFrom('')
      setTo('')
    }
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

  function exportCSV() {
    const csvContent = [
      ['Tipo', 'Concepto', 'Total (RD$)'].join(','),
      ['Ingreso', 'Ventas Regulares Facturadas', regularSalesTotal],
      ['Ingreso', 'Ganancia Neta Venta Flash', flashProfitsTotal],
      ['Ingreso Total', 'Ingresos Netos Reales', totalEffectiveIncome],
      ['Egreso', 'Gastos Operativos', totalExpenses],
      ['Egreso', 'Comisiones Colaboradores', totalCommissions],
      ['Balance', 'Utilidad Neta del Período', netEarnings],
    ].join('\n')

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `reporte-financiero-${new Date().toISOString().split('T')[0]}.csv`
    a.click()
  }

  return (
    <div className="space-y-6 pb-16 animate-fade-in">
      <PageTitle
        title="Reportes Empresariales & Finanzas"
        sub="Estados de resultados, rentabilidad neta real, flujo de caja y exportaciones ejecutivas"
        actions={
          <button
            type="button"
            onClick={exportCSV}
            className="rounded-full border border-white/15 bg-white/[0.04] px-4 py-2 text-xs font-semibold text-sand-200 hover:bg-white/10 active:scale-95 transition flex items-center gap-1.5"
          >
            <Download size={14} /> Exportar CSV
          </button>
        }
      />

      {/* PANEL DE CONTROL: BUSCADOR Y FILTROS TEMPORALES */}
      <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-4 sm:p-5 backdrop-blur-xl shadow-lift space-y-3.5">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-sand-200/50 mr-1 shrink-0 flex items-center gap-1">
            <Filter size={11} /> Período:
          </span>
          {[
            { id: 'all', label: 'Todo el Historial' },
            { id: 'today', label: 'Hoy' },
            { id: '7d', label: 'Últimos 7 días' },
            { id: '30d', label: 'Últimos 30 días' },
            { id: 'month', label: 'Este mes' },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p.id as any)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all duration-200 active:scale-95 ${
                periodPreset === p.id
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
                  : 'bg-white/[0.04] text-sand-200/70 hover:bg-white/[0.08] hover:text-white border border-white/10'
              }`}
            >
              {p.label}
            </button>
          ))}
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
                className="bg-transparent text-xs text-sand-100 font-medium focus:outline-none w-full"
                value={from}
                onChange={(e) => {
                  setFrom(e.target.value)
                  setPeriodPreset('all')
                }}
              />
            </div>
          </div>

          <div className="sm:col-span-3">
            <div className="flex items-center gap-1.5 bg-white/[0.03] border border-white/10 rounded-2xl px-3 py-1.5">
              <span className="text-[10px] uppercase font-bold text-sand-200/50">Hasta</span>
              <input
                type="date"
                className="bg-transparent text-xs text-sand-100 font-medium focus:outline-none w-full"
                value={to}
                onChange={(e) => {
                  setTo(e.target.value)
                  setPeriodPreset('all')
                }}
              />
            </div>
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
          className={`pb-3 font-semibold transition ${
            tab === 'financials' ? 'border-b-2 border-army-400 text-sand-50' : 'text-sand-200/50 hover:text-sand-100'
          }`}
        >
          Estado de Resultados
        </button>

        <button
          type="button"
          onClick={() => setTab('sales')}
          className={`pb-3 font-semibold transition flex items-center gap-1.5 ${
            tab === 'sales' ? 'border-b-2 border-emerald-400 text-emerald-300' : 'text-sand-200/50 hover:text-sand-100'
          }`}
        >
          <TrendingUp size={14} className={tab === 'sales' ? 'text-emerald-400' : ''} />
          Desglose de Ventas ({filteredOrders.length})
        </button>

        <button
          type="button"
          onClick={() => setTab('expenses')}
          className={`pb-3 font-semibold transition flex items-center gap-1.5 ${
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
                      <span className="inline-block rounded-full bg-rose-500/15 border border-rose-500/30 px-2 py-0.5 text-xs text-rose-300 font-medium">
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
    </div>
  )
}
