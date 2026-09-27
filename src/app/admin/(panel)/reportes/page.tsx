'use client'

import { useState } from 'react'
import { useAdmin } from '@/components/admin/AdminContext'
import { Badge, LiquidCard, Loading, PageTitle, Stat, td, th } from '@/components/admin/ui'
import { rows, useLoad } from '@/components/admin/hooks'
import { fmtDate, money } from '@/lib/format'
import {
  BarChart3,
  Calendar,
  Download,
  FileSpreadsheet,
  LineChart,
  PieChart,
  ShoppingCart,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react'

export default function ReportesPage() {
  const { supabase, companyId, storeId, canViewProfit, canViewFinancials } = useAdmin()
  const [tab, setTab] = useState<'sales' | 'financials' | 'expenses'>('financials')

  // Carga de datos para análisis financiero y de ventas
  const data = useLoad(async () => {
    // 1. Órdenes del período
    const rawOrders = await rows<{
      id: string
      order_number?: number
      total: number
      subtotal: number
      created_at: string
      source: string
      status: string
      notes: string | null
      payment_method: string
      customer_name?: string | null
    }>(
      supabase
        .from('orders')
        .select('id, order_number, total, subtotal, created_at, source, status, notes, payment_method, customer_name')
        .eq('company_id', companyId)
        .neq('status', 'cancelled')
        .order('created_at', { ascending: false }),
    )

    // Filtrar cotizaciones y notas de gastos simuladas
    const orders = rawOrders.filter((o) => !o.notes?.includes('[GASTO:') && !o.notes?.includes('[COTIZACION:'))

    // 2. Gastos registrados en la tabla formal expenses
    let qExp = supabase.from('expenses').select('*')
    if (companyId) qExp = qExp.eq('company_id', companyId)
    const expensesDb = await rows<{
      id: string
      amount: number
      category: string
      concept: string
      created_at: string
      payment_method?: string
      beneficiary?: string | null
    }>(qExp)

    // Rescatar gastos legados que estuvieran asentados en orders
    const legacyExpenses: typeof expensesDb = []
    rawOrders.forEach((o) => {
      const match = o.notes?.match(/\[GASTO:amount=([\d.]+):category=([^\]]+)\]/)
      if (match) {
        const amt = Number(match[1]) || 0
        const cat = match[2] || 'General'
        legacyExpenses.push({
          id: o.id,
          amount: amt,
          category: cat,
          concept: o.customer_name || 'Gasto General',
          created_at: o.created_at,
          payment_method: o.payment_method,
          beneficiary: null,
        })
      }
    })

    const expenses = [...expensesDb, ...legacyExpenses]

    // 3. Comisiones de colaboradores
    const collabSales = await rows<{
      id: string
      total_amount: number
      total_commission: number
    }>(supabase.from('collaborator_sales').select('id, total_amount, total_commission'))

    return { orders, expenses, collabSales }
  }, [companyId, storeId])

  const orders = data.data?.orders ?? []
  const expenses = data.data?.expenses ?? []
  const collabSales = data.data?.collabSales ?? []

  // Cálculos financieros
  let totalGrossSales = 0
  let flashProfits = 0

  orders.forEach((o) => {
    totalGrossSales += Number(o.total || 0)
    const match = o.notes?.match(/\[VENTA_FLASH:inv=([\d.]+):sale=([\d.]+):profit=([\d.]+)\\]/)
    if (match) {
      flashProfits += Number(match[3]) || 0
    }
  })

  const totalExpenses = expenses.reduce((s, e) => s + Number(e.amount || 0), 0)
  const totalCommissions = collabSales.reduce((s, c) => s + Number(c.total_commission || 0), 0)
  const netEarnings = totalGrossSales + flashProfits - totalExpenses - totalCommissions
  const profitMargin = totalGrossSales > 0 ? ((netEarnings / totalGrossSales) * 100).toFixed(1) : '0'

  function exportCSV() {
    const csvContent = [
      ['Tipo', 'Concepto', 'Total (RD$)'].join(','),
      ['Ingreso', 'Ventas Totales Brutas', totalGrossSales],
      ['Ingreso', 'Ganancia Neta Venta Flash', flashProfits],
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
    <div className="space-y-8 pb-12">
      <PageTitle
        title="Reportes Empresariales & Finanzas"
        sub="Estados de resultados, rentabilidad neta real, flujo de caja y exportaciones ejecutivas"
        actions={
          <button
            type="button"
            onClick={exportCSV}
            className="rounded-full border border-white/15 bg-white/[0.04] px-4 py-2 text-xs font-semibold text-sand-200 hover:bg-white/10 transition flex items-center gap-1.5"
          >
            <Download size={14} /> Exportar CSV
          </button>
        }
      />

      {/* Tarjetas KPI de Estado de Resultados */}
      {canViewFinancials ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat
            label="Ingresos por Ventas"
            value={money(totalGrossSales)}
            sub={`${orders.length} pedidos facturados`}
          />
          <Stat
            label="Gastos Operativos"
            value={money(totalExpenses)}
            sub={`${expenses.length} egresos asentados`}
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
          La visualización de métricas financieras globales está restringida para tu rol según la matriz de permisos.
        </div>
      )}

      {/* Pestañas de Análisis */}
      <div className="flex border-b border-white/[0.08] gap-6 text-sm">
        <button
          type="button"
          onClick={() => setTab('financials')}
          className={`pb-3 font-semibold transition ${
            tab === 'financials'
              ? 'border-b-2 border-army-400 text-sand-50'
              : 'text-sand-200/50 hover:text-sand-100'
          }`}
        >
          Estado de Resultados
        </button>

        {/* Desglose de Ventas (Verde) */}
        <button
          type="button"
          onClick={() => setTab('sales')}
          className={`pb-3 font-semibold transition flex items-center gap-1.5 ${
            tab === 'sales'
              ? 'border-b-2 border-emerald-400 text-emerald-300'
              : 'text-sand-200/50 hover:text-sand-100'
          }`}
        >
          <TrendingUp size={14} className={tab === 'sales' ? 'text-emerald-400' : ''} />
          Desglose de Ventas ({orders.length})
        </button>

        {/* Desglose de Gastos (Rosa) */}
        <button
          type="button"
          onClick={() => setTab('expenses')}
          className={`pb-3 font-semibold transition flex items-center gap-1.5 ${
            tab === 'expenses'
              ? 'border-b-2 border-rose-400 text-rose-300'
              : 'text-sand-200/50 hover:text-sand-100'
          }`}
        >
          <TrendingDown size={14} className={tab === 'expenses' ? 'text-rose-400' : ''} />
          Desglose de Gastos ({expenses.length})
        </button>
      </div>

      {/* Contenido según pestaña activa */}
      {data.loading && !data.data ? (
        <Loading error={data.error} />
      ) : tab === 'financials' ? (
        <LiquidCard className="space-y-6">
          <h3 className="font-display text-xl font-semibold text-sand-50 border-b border-white/[0.08] pb-3">
            Desglose Financiero Consolidado
          </h3>

          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between py-2 border-b border-white/[0.04]">
              <span className="text-sand-200/70">Facturación Tienda Física & Web ({orders.length} pedidos)</span>
              <span className="font-mono font-bold text-sand-50">{money(totalGrossSales)}</span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-white/[0.04]">
              <span className="text-emerald-300/80">(+) Margen Neto de Ventas Flash</span>
              <span className="font-mono font-bold text-emerald-300">+{money(flashProfits)}</span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-white/[0.04]">
              <span className="text-rose-300/80">(-) Gastos Operativos & Egresos de Caja ({expenses.length} gastos)</span>
              <span className="font-mono font-bold text-rose-300">-{money(totalExpenses)}</span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-white/[0.04]">
              <span className="text-rose-300/80">(-) Comisiones Liquidadas a Colaboradores</span>
              <span className="font-mono font-bold text-rose-300">-{money(totalCommissions)}</span>
            </div>
            <div className="flex items-center justify-between py-4 border-t border-white/10 text-base">
              <span className="font-display font-semibold text-sand-50">Balance Neto Final</span>
              <span className="font-mono font-bold text-xl text-emerald-200">{money(netEarnings)}</span>
            </div>
          </div>
        </LiquidCard>
      ) : tab === 'sales' ? (
        /* ================= DESGLOSE DE VENTAS (ASPECTO VERDE EXACTO AL DE GASTOS) ================= */
        <LiquidCard>
          <div className="flex items-center justify-between mb-4 border-b border-white/[0.08] pb-3">
            <h3 className="font-display text-xl font-semibold text-sand-50 flex items-center gap-2">
              <TrendingUp size={20} className="text-emerald-400" />
              Ventas Facturadas Asentadas
            </h3>
            <span className="font-mono font-bold text-emerald-300 text-lg">
              Total: +{money(totalGrossSales)}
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
                  <th className={`${th} text-right`}>Monto (RD$)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {orders.map((o) => (
                  <tr key={o.id} className="hover:bg-white/[0.02]">
                    <td className={`${td} text-sand-200/60 text-xs`}>{fmtDate(o.created_at)}</td>
                    <td className={`${td} font-medium text-sand-50`}>
                      {o.order_number ? `#${o.order_number} · ` : ''}{o.customer_name || 'Cliente general'}
                      {o.notes?.includes('[VENTA_FLASH:') && (
                        <span className="block text-[11px] text-amber-300/80">⚡ Venta Flash directa</span>
                      )}
                    </td>
                    <td className={td}>
                      {o.notes?.includes('[VENTA_FLASH:') ? (
                        <span className="inline-block rounded-full bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-xs text-amber-300 font-medium">
                          ⚡ Venta Flash
                        </span>
                      ) : o.source === 'pos' ? (
                        <span className="inline-block rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-xs text-emerald-300 font-medium">
                          Punto de Venta (POS)
                        </span>
                      ) : (
                        <span className="inline-block rounded-full bg-blue-500/15 border border-blue-500/30 px-2 py-0.5 text-xs text-blue-300 font-medium">
                          Catálogo Web
                        </span>
                      )}
                    </td>
                    <td className={`${td} capitalize text-sand-200/70 text-xs`}>{o.payment_method || 'efectivo'}</td>
                    <td className={`${td} text-right font-mono font-bold text-emerald-300`}>
                      +{money(o.total)}
                    </td>
                  </tr>
                ))}
                {orders.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-sm text-sand-200/40">
                      No hay ventas facturadas registradas en este período
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Resumen Consolidado por Canal al pie */}
          <div className="mt-6 pt-4 border-t border-white/[0.08]">
            <h4 className="text-xs font-bold uppercase tracking-wider text-sand-200/50 mb-3">
              Resumen Consolidado por Canal
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-3">
                <span className="text-[11px] text-sand-200/60 block">Punto de Venta (POS)</span>
                <span className="font-mono font-bold text-emerald-300 text-sm">
                  {money(orders.filter((o) => o.source === 'pos').reduce((s, o) => s + Number(o.total || 0), 0))}
                </span>
                <span className="text-[10px] text-sand-200/40 block mt-0.5">
                  {orders.filter((o) => o.source === 'pos').length} pedidos
                </span>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-3">
                <span className="text-[11px] text-sand-200/60 block">Catálogo Web</span>
                <span className="font-mono font-bold text-blue-300 text-sm">
                  {money(orders.filter((o) => o.source === 'catalog').reduce((s, o) => s + Number(o.total || 0), 0))}
                </span>
                <span className="text-[10px] text-sand-200/40 block mt-0.5">
                  {orders.filter((o) => o.source === 'catalog').length} pedidos
                </span>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-3">
                <span className="text-[11px] text-sand-200/60 block">Vendedores Externos B2B</span>
                <span className="font-mono font-bold text-amber-300 text-sm">
                  {money(collabSales.reduce((s, c) => s + Number(c.total_amount || 0), 0))}
                </span>
                <span className="text-[10px] text-sand-200/40 block mt-0.5">
                  {collabSales.length} transacciones
                </span>
              </div>
            </div>
          </div>
        </LiquidCard>
      ) : (
        /* ================= DESGLOSE DE GASTOS (ASPECTO ROSA) ================= */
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
                {expenses.map((e) => (
                  <tr key={e.id} className="hover:bg-white/[0.02]">
                    <td className={`${td} text-sand-200/60 text-xs`}>{fmtDate(e.created_at)}</td>
                    <td className={`${td} font-medium text-sand-50`}>
                      {e.concept}
                      {e.beneficiary && <span className="block text-[11px] text-sand-200/50">Prov: {e.beneficiary}</span>}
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
                {expenses.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-sm text-sand-200/40">
                      No hay gastos operativos registrados en este período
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
