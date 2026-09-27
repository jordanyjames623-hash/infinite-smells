'use client'

import { useState } from 'react'
import { useAdmin } from '@/components/admin/AdminContext'
import { Badge, LiquidCard, Loading, PageTitle, Stat, td, th } from '@/components/admin/ui'
import { rows, useLoad } from '@/components/admin/hooks'
import { money } from '@/lib/format'
import {
  BarChart3,
  Calendar,
  Download,
  FileSpreadsheet,
  LineChart,
  PieChart,
  TrendingUp,
  Wallet,
} from 'lucide-react'

export default function ReportesPage() {
  const { supabase, companyId, storeId, canViewProfit, canViewFinancials } = useAdmin()
  const [tab, setTab] = useState<'sales' | 'financials' | 'inventory'>('financials')
  const [timeRange, setTimeRange] = useState<'today' | 'month' | 'year' | 'all'>('month')

  // Carga de datos para análisis financiero y de ventas
  const data = useLoad(async () => {
    // 1. Órdenes del período
    const orders = await rows<{
      id: string
      total: number
      subtotal: number
      created_at: string
      source: string
      status: string
      notes: string | null
      payment_method: string
    }>(
      supabase
        .from('orders')
        .select('id, total, subtotal, created_at, source, status, notes, payment_method')
        .eq('company_id', companyId)
        .neq('status', 'cancelled'),
    )

    // 2. Gastos registrados
    const expenses = await rows<{
      id: string
      amount: number
      category: string
      concept: string
      created_at: string
    }>(supabase.from('expenses').select('*').eq('company_id', companyId))

    // 3. Comisiones de colaboradores
    const collabSales = await rows<{
      id: string
      total_amount: number
      total_commission: number
    }>(supabase.from('collaborator_sales').select('id, total_amount, total_commission'))

    return { orders, expenses, collabSales }
  }, [companyId, storeId, timeRange])

  const orders = data.data?.orders ?? []
  const expenses = data.data?.expenses ?? []
  const collabSales = data.data?.collabSales ?? []

  // Cálculos financieros
  let totalGrossSales = 0
  let flashProfits = 0

  orders.forEach((o) => {
    totalGrossSales += Number(o.total || 0)
    const match = o.notes?.match(/\[VENTA_FLASH:inv=([\d.]+):sale=([\d.]+):profit=([\d.]+)\]/)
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
    <div className="space-y-8">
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
        <button
          type="button"
          onClick={() => setTab('sales')}
          className={`pb-3 font-semibold transition ${
            tab === 'sales'
              ? 'border-b-2 border-army-400 text-sand-50'
              : 'text-sand-200/50 hover:text-sand-100'
          }`}
        >
          Ventas por Canal
        </button>
      </div>

      {/* Contenido */}
      {data.loading && !data.data ? (
        <Loading error={data.error} />
      ) : tab === 'financials' ? (
        <LiquidCard className="space-y-6">
          <h3 className="font-display text-xl font-semibold text-sand-50 border-b border-white/[0.08] pb-3">
            Desglose Financiero Consolidado
          </h3>

          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between py-2 border-b border-white/[0.04]">
              <span className="text-sand-200/70">Facturación Tienda Física & Web</span>
              <span className="font-mono font-bold text-sand-50">{money(totalGrossSales)}</span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-white/[0.04]">
              <span className="text-emerald-300/80">(+) Margen Neto de Ventas Flash</span>
              <span className="font-mono font-bold text-emerald-300">+{money(flashProfits)}</span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-white/[0.04]">
              <span className="text-rose-300/80">(-) Gastos Operativos & Egresos de Caja</span>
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
      ) : (
        <LiquidCard>
          <h3 className="font-display text-xl font-semibold text-sand-50 mb-4 border-b border-white/[0.08] pb-3">
            Ventas Registradas por Canal de Origen
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-sand-100">
              <thead>
                <tr className="border-b border-white/[0.08]">
                  <th className={th}>CANAL</th>
                  <th className={`${th} text-center`}>TRANSACCIONES</th>
                  <th className={`${th} text-right`}>TOTAL FACTURADO</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                <tr className="hover:bg-white/[0.02]">
                  <td className={`${td} font-medium text-sand-50`}>Punto de Venta Mostrador (POS)</td>
                  <td className={`${td} text-center font-mono`}>
                    {orders.filter((o) => o.source === 'pos').length}
                  </td>
                  <td className={`${td} text-right font-mono font-bold text-sand-50`}>
                    {money(
                      orders
                        .filter((o) => o.source === 'pos')
                        .reduce((sum, o) => sum + Number(o.total || 0), 0),
                    )}
                  </td>
                </tr>
                <tr className="hover:bg-white/[0.02]">
                  <td className={`${td} font-medium text-sand-50`}>Tienda Virtual / Catálogo Web</td>
                  <td className={`${td} text-center font-mono`}>
                    {orders.filter((o) => o.source === 'catalog').length}
                  </td>
                  <td className={`${td} text-right font-mono font-bold text-sand-50`}>
                    {money(
                      orders
                        .filter((o) => o.source === 'catalog')
                        .reduce((sum, o) => sum + Number(o.total || 0), 0),
                    )}
                  </td>
                </tr>
                <tr className="hover:bg-white/[0.02]">
                  <td className={`${td} font-medium text-sand-50`}>Vendedores Externos & B2B</td>
                  <td className={`${td} text-center font-mono`}>{collabSales.length}</td>
                  <td className={`${td} text-right font-mono font-bold text-sand-50`}>
                    {money(collabSales.reduce((sum, c) => sum + Number(c.total_amount || 0), 0))}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </LiquidCard>
      )}
    </div>
  )
}
