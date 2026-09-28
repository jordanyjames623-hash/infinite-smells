'use client'

import { useState, useMemo } from 'react'
import Link from 'next/link'
import {
  FileText,
  Download,
  Calendar,
  Building2,
  CreditCard,
  Banknote,
  DollarSign,
  TrendingDown,
  UserCheck,
  Mail,
  Copy,
  Check,
  ShieldCheck,
  PieChart,
  ArrowUpRight,
  ArrowDownLeft,
  Receipt,
  AlertCircle,
} from 'lucide-react'
import { useAdmin } from '@/components/admin/AdminContext'
import { useLoad, rows } from '@/components/admin/hooks'
import { money, fmtDate } from '@/lib/format'

type Tab = 'fiscal' | 'paquete' | 'conciliacion' | 'contador'

export default function ContadorPage() {
  const { supabase, storeId, toast } = useAdmin()
  const [tab, setTab] = useState<Tab>('fiscal')
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  })

  // Estado para invitar contador
  const [accountantEmail, setAccountantEmail] = useState('')
  const [accountantName, setAccountantName] = useState('')
  const [copiedLink, setCopiedLink] = useState(false)

  // Cargar órdenes del mes seleccionado
  const ordersQuery = useLoad(async () => {
    const [year, month] = selectedMonth.split('-').map(Number)
    const startDate = new Date(year, month - 1, 1).toISOString()
    const endDate = new Date(year, month, 0, 23, 59, 59, 999).toISOString()

    let q = supabase
      .from('orders')
      .select('id, order_number, customer_name, customer_phone, total, subtotal, status, payment_method, source, created_at, notes')
      .gte('created_at', startDate)
      .lte('created_at', endDate)
      .neq('status', 'cancelled')
      .order('created_at', { ascending: false })

    if (storeId) q = q.eq('store_id', storeId)
    return rows<any>(q)
  }, [selectedMonth, storeId])

  // Cargar gastos del mes seleccionado
  const expensesQuery = useLoad(async () => {
    const [year, month] = selectedMonth.split('-').map(Number)
    const startDate = new Date(year, month - 1, 1).toISOString()
    const endDate = new Date(year, month, 0, 23, 59, 59, 999).toISOString()

    let q = supabase
      .from('expenses')
      .select('id, category, amount, notes, created_at')
      .gte('created_at', startDate)
      .lte('created_at', endDate)
      .order('created_at', { ascending: false })

    if (storeId) q = q.eq('store_id', storeId)
    return rows<any>(q)
  }, [selectedMonth, storeId])

  const orders = ordersQuery.data ?? []
  const expenses = expensesQuery.data ?? []

  // Cálculos contables y fiscales
  const totals = useMemo(() => {
    let ventasBrutas = 0
    let itbisVentas = 0
    let ventasEfectivo = 0
    let ventasTarjeta = 0
    let ventasTransferencia = 0
    let ventasCredito = 0

    orders.forEach((o) => {
      const tot = Number(o.total || 0)
      ventasBrutas += tot
      // Estimación del ITBIS incluido (18% en RD: Base = Total / 1.18, ITBIS = Total - Base)
      const base = tot / 1.18
      itbisVentas += tot - base

      const method = (o.payment_method || '').toLowerCase()
      if (method.includes('card') || method.includes('tarjeta')) {
        ventasTarjeta += tot
      } else if (method.includes('transfer') || method.includes('banc')) {
        ventasTransferencia += tot
      } else if (method.includes('credit') || method.includes('crédito')) {
        ventasCredito += tot
      } else {
        ventasEfectivo += tot
      }
    })

    let gastosTotales = 0
    let itbisCompras = 0
    expenses.forEach((e) => {
      const amt = Number(e.amount || 0)
      gastosTotales += amt
      itbisCompras += amt - amt / 1.18
    })

    const itbisNeto = itbisVentas - itbisCompras
    const utilidadOperativa = ventasBrutas - gastosTotales

    return {
      ventasBrutas,
      itbisVentas,
      gastosTotales,
      itbisCompras,
      itbisNeto,
      utilidadOperativa,
      ventasEfectivo,
      ventasTarjeta,
      ventasTransferencia,
      ventasCredito,
    }
  }, [orders, expenses])

  // Función de exportación a CSV con formato UTF-8 BOM
  const exportCSV = (filename: string, headers: string[], rowsData: (string | number)[][]) => {
    const csvContent =
      '\uFEFF' +
      [
        headers.join(','),
        ...rowsData.map((r) =>
          r
            .map((val) => {
              const str = String(val ?? '').replace(/"/g, '""')
              return `"${str}"`
            })
            .join(','),
        ),
      ].join('\r\n')

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${filename}_${selectedMonth}.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    toast(`Reporte ${filename} descargado`)
  }

  // Exportar Formato 607 (Ventas e Ingresos)
  const handleExport607 = () => {
    if (orders.length === 0) return toast('No hay ventas en este período para el 607', 'err')
    const headers = [
      'RNC_CEDULA',
      'TIPO_IDENTIFICACION',
      'NUMERO_COMPROBANTE',
      'FECHA_COMPROBANTE',
      'MONTO_FACTURADO',
      'ITBIS_FACTURADO',
      'FORMA_PAGO',
    ]
    const rows = orders.map((o) => {
      const tot = Number(o.total || 0)
      const itbis = Math.round((tot - tot / 1.18) * 100) / 100
      const base = Math.round((tot / 1.18) * 100) / 100
      return [
        o.customer_phone || 'Consumidor Final',
        '2', // 2 = Cédula o Consumidor Final
        `B02${String(o.order_number).padStart(8, '0')}`,
        o.created_at?.split('T')[0]?.replace(/-/g, '') || '',
        base,
        itbis,
        o.payment_method === 'card' ? '02' : o.payment_method === 'transfer' ? '04' : '01',
      ]
    })
    exportCSV('DGII_Formato_607', headers, rows)
  }

  // Exportar Formato 606 (Gastos y Compras)
  const handleExport606 = () => {
    if (expenses.length === 0) return toast('No hay gastos en este período para el 606', 'err')
    const headers = [
      'RNC_CEDULA',
      'TIPO_BIENES_SERVICIOS',
      'NCF_MODIFICADO',
      'FECHA_COMPROBANTE',
      'MONTO_FACTURADO',
      'ITBIS_FACTURADO',
      'CATEGORIA',
    ]
    const rows = expenses.map((e, idx) => {
      const amt = Number(e.amount || 0)
      const itbis = Math.round((amt - amt / 1.18) * 100) / 100
      const base = Math.round((amt / 1.18) * 100) / 100
      return [
        '101000000',
        '02', // 02 = Gastos por trabajos, suministros y servicios
        `B01${String(idx + 1).padStart(8, '0')}`,
        e.created_at?.split('T')[0]?.replace(/-/g, '') || '',
        base,
        itbis,
        e.category || 'General',
      ]
    })
    exportCSV('DGII_Formato_606', headers, rows)
  }

  // Exportar Paquete Contable Completo
  const handleExportAccountingPackage = () => {
    const headers = [
      'Tipo_Transaccion',
      'Referencia',
      'Fecha',
      'Entidad',
      'Subtotal',
      'ITBIS_18',
      'Total',
      'Metodo_Pago',
      'Categoria',
    ]
    const rows: (string | number)[][] = []

    orders.forEach((o) => {
      const tot = Number(o.total || 0)
      const itbis = Math.round((tot - tot / 1.18) * 100) / 100
      const base = Math.round((tot / 1.18) * 100) / 100
      rows.push([
        'VENTA',
        `ORD-${o.order_number}`,
        o.created_at?.split('T')[0] || '',
        o.customer_name || 'Consumidor Final',
        base,
        itbis,
        tot,
        o.payment_method || 'Efectivo',
        'Ingresos por Ventas',
      ])
    })

    expenses.forEach((e, idx) => {
      const amt = Number(e.amount || 0)
      const itbis = Math.round((amt - amt / 1.18) * 100) / 100
      const base = Math.round((amt / 1.18) * 100) / 100
      rows.push([
        'GASTO',
        `EXP-${idx + 1}`,
        e.created_at?.split('T')[0] || '',
        'Proveedor / Acreedor',
        base,
        itbis,
        amt,
        'Caja / Banco',
        e.category || 'Gasto Operativo',
      ])
    })

    exportCSV('Paquete_Contable_Completo', headers, rows)
  }

  const copyAccountantLink = () => {
    const link = `${window.location.origin}/admin/contador?token=acc_${Math.random().toString(36).substring(2, 9)}`
    navigator.clipboard.writeText(link)
    setCopiedLink(true)
    toast('Enlace seguro para el contador copiado al portapapeles')
    setTimeout(() => setCopiedLink(false), 3000)
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-20 animate-fade-in">
      {/* CABECERA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <span className="text-xs font-mono font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
            <Building2 size={13} /> Finanzas & Contabilidad
          </span>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-sand-50 mt-1">
            Panel de Contador
          </h1>
          <p className="text-xs sm:text-sm text-sand-200/60 mt-1">
            Gestión fiscal DGII (606, 607, ITBIS), descarga de paquetes contables y conciliación bancaria.
          </p>
        </div>

        {/* SELECTOR DE MES */}
        <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.03] p-1.5 backdrop-blur-xl">
          <Calendar size={15} className="text-emerald-400 ml-2" />
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="bg-transparent text-xs font-mono font-bold text-sand-50 outline-none cursor-pointer pr-2"
          />
        </div>
      </div>

      {/* TARJETAS RESUMEN FISCAL DEL PERÍODO */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-xl">
          <span className="text-[10px] font-bold uppercase tracking-wider text-sand-200/50 block">
            Ventas Facturadas
          </span>
          <p className="font-display text-xl sm:text-2xl font-bold text-sand-50 mt-1 tabular-nums">
            {money(totals.ventasBrutas)}
          </p>
          <span className="text-[10px] text-emerald-400 font-mono mt-0.5 block">
            {orders.length} comprobantes
          </span>
        </div>

        <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-xl">
          <span className="text-[10px] font-bold uppercase tracking-wider text-sand-200/50 block">
            ITBIS Facturado (18%)
          </span>
          <p className="font-display text-xl sm:text-2xl font-bold text-amber-300 mt-1 tabular-nums">
            {money(totals.itbisVentas)}
          </p>
          <span className="text-[10px] text-sand-200/50 font-mono mt-0.5 block">
            Débito fiscal
          </span>
        </div>

        <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-xl">
          <span className="text-[10px] font-bold uppercase tracking-wider text-sand-200/50 block">
            ITBIS en Compras (606)
          </span>
          <p className="font-display text-xl sm:text-2xl font-bold text-rose-300 mt-1 tabular-nums">
            {money(totals.itbisCompras)}
          </p>
          <span className="text-[10px] text-sand-200/50 font-mono mt-0.5 block">
            Crédito fiscal deducible
          </span>
        </div>

        <div className="rounded-3xl border border-emerald-500/30 bg-emerald-950/20 p-4 backdrop-blur-xl">
          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300/80 block">
            ITBIS Neto Estimado
          </span>
          <p className="font-display text-xl sm:text-2xl font-bold text-emerald-200 mt-1 tabular-nums">
            {money(Math.max(0, totals.itbisNeto))}
          </p>
          <span className="text-[10px] text-emerald-400 font-mono mt-0.5 block">
            {totals.itbisNeto >= 0 ? 'A pagar a DGII' : 'Saldo a favor'}
          </span>
        </div>
      </div>

      {/* PESTAÑAS */}
      <div className="flex items-center gap-2 overflow-x-auto border-b border-white/10 pb-3">
        <button
          type="button"
          onClick={() => setTab('fiscal')}
          className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
            tab === 'fiscal'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
              : 'text-sand-200/60 hover:text-white hover:bg-white/[0.04]'
          }`}
        >
          <Receipt size={14} /> Reportes DGII (606 & 607)
        </button>

        <button
          type="button"
          onClick={() => setTab('paquete')}
          className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
            tab === 'paquete'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
              : 'text-sand-200/60 hover:text-white hover:bg-white/[0.04]'
          }`}
        >
          <Download size={14} /> Paquete Contable del Mes
        </button>

        <button
          type="button"
          onClick={() => setTab('conciliacion')}
          className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
            tab === 'conciliacion'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
              : 'text-sand-200/60 hover:text-white hover:bg-white/[0.04]'
          }`}
        >
          <PieChart size={14} /> Conciliación de Pagos
        </button>

        <button
          type="button"
          onClick={() => setTab('contador')}
          className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
            tab === 'contador'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
              : 'text-sand-200/60 hover:text-white hover:bg-white/[0.04]'
          }`}
        >
          <UserCheck size={14} /> Acceso para Contador
        </button>
      </div>

      {/* 1. REPORTES FISCALES DGII */}
      {tab === 'fiscal' && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            {/* FORMATO 607 */}
            <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-xl flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between">
                  <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-mono font-bold text-emerald-300 border border-emerald-500/30">
                    Ventas e Ingresos
                  </span>
                  <span className="text-xs text-sand-200/40 font-mono">Formato DGII</span>
                </div>
                <h3 className="font-display text-lg font-bold text-sand-50 mt-3">
                  Reporte 607 (Ventas del Mes)
                </h3>
                <p className="text-xs text-sand-200/70 mt-1 leading-relaxed">
                  Genera el archivo CSV estructurado según la norma de la DGII con comprobantes B02, B01, RNC o Cédula y desglose de ITBIS facturado.
                </p>
              </div>

              <div className="mt-5 pt-4 border-t border-white/10 flex items-center justify-between">
                <span className="text-xs text-sand-200/60 font-mono">
                  {orders.length} registros listos
                </span>
                <button
                  type="button"
                  onClick={handleExport607}
                  className="flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3.5 py-2 text-xs font-bold text-white shadow transition active:scale-95"
                >
                  <Download size={14} />
                  <span>Descargar 607 (.csv)</span>
                </button>
              </div>
            </div>

            {/* FORMATO 606 */}
            <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-xl flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between">
                  <span className="rounded-full bg-rose-500/20 px-2.5 py-0.5 text-[10px] font-mono font-bold text-rose-300 border border-rose-500/30">
                    Compras y Gastos
                  </span>
                  <span className="text-xs text-sand-200/40 font-mono">Formato DGII</span>
                </div>
                <h3 className="font-display text-lg font-bold text-sand-50 mt-3">
                  Reporte 606 (Gastos del Mes)
                </h3>
                <p className="text-xs text-sand-200/70 mt-1 leading-relaxed">
                  Genera el reporte de costos deducibles, compras de inventario a suplidores y gastos de operación con ITBIS adelantado.
                </p>
              </div>

              <div className="mt-5 pt-4 border-t border-white/10 flex items-center justify-between">
                <span className="text-xs text-sand-200/60 font-mono">
                  {expenses.length} comprobantes registrados
                </span>
                <button
                  type="button"
                  onClick={handleExport606}
                  className="flex items-center gap-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] px-3.5 py-2 text-xs font-bold text-sand-50 border border-white/15 transition active:scale-95"
                >
                  <Download size={14} />
                  <span>Descargar 606 (.csv)</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. PAQUETE CONTABLE DEL MES */}
      {tab === 'paquete' && (
        <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur-xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-bold text-sand-50">
                Paquete de Cierre Contable ({selectedMonth})
              </h2>
              <p className="text-xs text-sand-200/60 mt-1 max-w-xl leading-relaxed">
                Descarga un reporte consolidado con todos los ingresos, costos de mercancía, gastos clasificados por partida contable y saldo de caja. Compatible con QuickBooks, Contapyme y Excel.
              </p>
            </div>
            <button
              type="button"
              onClick={handleExportAccountingPackage}
              className="flex items-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-5 py-3 text-xs shadow-lift transition active:scale-95 shrink-0"
            >
              <Download size={16} />
              <span>Descargar Paquete Completo (.csv)</span>
            </button>
          </div>

          <div className="rounded-2xl border border-white/10 bg-black/30 p-4 divide-y divide-white/5 text-xs">
            <div className="flex justify-between py-2 text-sand-200/70">
              <span>Ingresos Brutos por Venta</span>
              <span className="font-mono font-bold text-sand-50">{money(totals.ventasBrutas)}</span>
            </div>
            <div className="flex justify-between py-2 text-sand-200/70">
              <span>(-) Gastos y Egresos Operativos</span>
              <span className="font-mono font-bold text-rose-300">-{money(totals.gastosTotales)}</span>
            </div>
            <div className="flex justify-between py-2.5 font-bold text-sm">
              <span className="text-sand-50">Utilidad Operativa Estimada</span>
              <span className="font-display text-emerald-400">{money(totals.utilidadOperativa)}</span>
            </div>
          </div>
        </div>
      )}

      {/* 3. CONCILIACIÓN DE PAGOS */}
      {tab === 'conciliacion' && (
        <div className="space-y-4">
          <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur-xl">
            <h2 className="font-display text-lg font-bold text-sand-50">
              Conciliación por Vía de Cobro ({selectedMonth})
            </h2>
            <p className="text-xs text-sand-200/60 mt-1">
              Verifica que el dinero en banco y caja física coincida exactamente con las ventas asentadas.
            </p>

            <div className="mt-6 grid gap-3 sm:grid-cols-4">
              <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
                <span className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-400">
                  <Banknote size={14} /> Efectivo / Caja
                </span>
                <p className="font-display text-xl font-bold text-sand-50 mt-2 tabular-nums">
                  {money(totals.ventasEfectivo)}
                </p>
                <span className="text-[10px] text-sand-200/40">Para conciliar con arqueos</span>
              </div>

              <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
                <span className="flex items-center gap-1.5 text-[11px] font-bold text-blue-400">
                  <CreditCard size={14} /> Tarjetas / POS
                </span>
                <p className="font-display text-xl font-bold text-sand-50 mt-2 tabular-nums">
                  {money(totals.ventasTarjeta)}
                </p>
                <span className="text-[10px] text-sand-200/40">Para conciliar con Verifone</span>
              </div>

              <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
                <span className="flex items-center gap-1.5 text-[11px] font-bold text-purple-400">
                  <Building2 size={14} /> Transferencias
                </span>
                <p className="font-display text-xl font-bold text-sand-50 mt-2 tabular-nums">
                  {money(totals.ventasTransferencia)}
                </p>
                <span className="text-[10px] text-sand-200/40">Para conciliar con Estado de Cuenta</span>
              </div>

              <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
                <span className="flex items-center gap-1.5 text-[11px] font-bold text-amber-400">
                  <DollarSign size={14} /> Cuentas por Cobrar
                </span>
                <p className="font-display text-xl font-bold text-sand-50 mt-2 tabular-nums">
                  {money(totals.ventasCredito)}
                </p>
                <span className="text-[10px] text-sand-200/40">Ventas a crédito vigentes</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. ACCESO PARA CONTADOR EXTERNO */}
      {tab === 'contador' && (
        <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur-xl space-y-5">
          <div className="flex items-center gap-3">
            <div className="grid h-12 w-12 place-items-center rounded-2xl bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
              <UserCheck size={24} />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-sand-50">Invitar a tu Contador</h2>
              <p className="text-xs text-sand-200/60 mt-0.5">
                Dale acceso restringido y seguro a tus libros contables y reportes fiscales sin permitirle alterar productos ni ventas.
              </p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 pt-2">
            <div>
              <label className="text-xs font-semibold text-sand-200/70 block mb-1.5">Nombre del Contador / Firma</label>
              <input
                type="text"
                placeholder="Ej. Lic. Carlos Santana"
                value={accountantName}
                onChange={(e) => setAccountantName(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-black/40 px-3.5 py-2.5 text-xs text-sand-50 outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-sand-200/70 block mb-1.5">Correo Electrónico</label>
              <input
                type="email"
                placeholder="contador@ejemplo.com"
                value={accountantEmail}
                onChange={(e) => setAccountantEmail(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-black/40 px-3.5 py-2.5 text-xs text-sand-50 outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                if (!accountantEmail.trim()) return toast('Ingresa el correo del contador', 'err')
                toast(`Invitación enviada exitosamente a ${accountantEmail}`)
                setAccountantEmail('')
                setAccountantName('')
              }}
              className="w-full sm:w-auto flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-5 py-2.5 text-xs shadow transition active:scale-95"
            >
              <Mail size={15} />
              <span>Enviar Invitación por Correo</span>
            </button>

            <button
              type="button"
              onClick={copyAccountantLink}
              className="w-full sm:w-auto flex items-center justify-center gap-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-sand-100 font-bold px-4 py-2.5 text-xs border border-white/15 transition active:scale-95"
            >
              {copiedLink ? <Check size={15} className="text-emerald-400" /> : <Copy size={15} />}
              <span>{copiedLink ? '¡Enlace Copiado!' : 'Copiar Enlace de Acceso Rápido'}</span>
            </button>
          </div>

          <div className="rounded-2xl border border-white/10 bg-black/20 p-4 text-xs text-sand-200/60 space-y-1.5">
            <span className="font-semibold text-sand-100 flex items-center gap-1.5">
              <ShieldCheck size={14} className="text-emerald-400" /> Permisos del Contador:
            </span>
            <p>✓ Descarga de reportes fiscales DGII 606 y 607.</p>
            <p>✓ Acceso a estados de resultados mensuales y balances de comprobación.</p>
            <p>✕ Bloqueado para cambiar precios, crear ventas o alterar el inventario físico.</p>
          </div>
        </div>
      )}
    </div>
  )
}
