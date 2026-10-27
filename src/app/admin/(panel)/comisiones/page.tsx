'use client'

import { useState, useMemo, useEffect } from 'react'
import Link from 'next/link'
import {
  Award,
  Users,
  Calendar,
  CheckCircle2,
  DollarSign,
  TrendingUp,
  Sliders,
  FileCheck,
  Search,
  Percent,
} from 'lucide-react'
import { useAdmin } from '@/components/admin/AdminContext'
import { useLoad, rows } from '@/components/admin/hooks'
import { money, todayStr } from '@/lib/format'
import { createExpenseRecord, deleteExpenseRecord } from '@/actions/sales'
import { getCompanyCommissionRatesAction, saveCompanyCommissionRatesAction } from '@/actions/employees'

interface EmployeeCommission {
  userId: string
  name: string
  role: string
  commissionPct: number
  totalSales: number
  salesCount: number
  paid: boolean
  expenseId?: string | null
}

export default function ComisionesPage() {
  const { supabase, storeId, stores, companyId, toast } = useAdmin()
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  })

  // Tasas de comisión personalizadas por vendedor (persisten de forma segura en Supabase DB)
  const [commissionRates, setCommissionRates] = useState<Record<string, number>>({})
  const [submittingId, setSubmittingId] = useState<string | null>(null)

  // Cargar porcentajes guardados en Supabase
  useEffect(() => {
    let cancel = false
    async function loadRates() {
      // 1. Migrar residuo local si existía
      if (typeof window !== 'undefined') {
        try {
          const legacy = localStorage.getItem('ip_employee_commission_rates')
          if (legacy) {
            const parsed = JSON.parse(legacy)
            if (parsed && typeof parsed === 'object') {
              await saveCompanyCommissionRatesAction(parsed, companyId)
            }
            localStorage.removeItem('ip_employee_commission_rates')
          }
        } catch {}
      }

      // 2. Obtener desde Supabase
      const res = await getCompanyCommissionRatesAction(companyId)
      if (!cancel && res.success && res.rates) {
        setCommissionRates(res.rates)
      }
    }
    loadRates()
    return () => {
      cancel = true
    }
  }, [companyId])

  const handleRateChange = (userId: string, val: number) => {
    setCommissionRates((prev) => {
      const updated = { ...prev, [userId]: val }
      // Guardar en Supabase en segundo plano
      saveCompanyCommissionRatesAction(updated, companyId).catch(() => {})
      return updated
    })
  }

  // Cargar perfiles de empleados de la empresa activa
  const profilesLoad = useLoad(async () => {
    let q = supabase.from('profiles').select('id, full_name, email, role, default_company_id').eq('active', true)
    if (companyId) {
      if (companyId === 'c0000000-0000-0000-0000-000000000001') {
        q = q.or(`default_company_id.eq.${companyId},default_company_id.is.null`)
      } else {
        q = q.eq('default_company_id', companyId)
      }
    }
    return rows<{ id: string; full_name: string | null; email: string; role: string }>(q)
  }, [companyId])

  // Cargar órdenes del mes
  const ordersLoad = useLoad(async () => {
    const [year, month] = selectedMonth.split('-').map(Number)
    const startDate = new Date(year, month - 1, 1).toISOString()
    const endDate = new Date(year, month, 0, 23, 59, 59, 999).toISOString()

    let q = supabase
      .from('orders')
      .select('id, total, created_by, status, created_at')
      .gte('created_at', startDate)
      .lte('created_at', endDate)
      .neq('status', 'cancelled')

    if (companyId) {
      if (companyId === 'c0000000-0000-0000-0000-000000000001') {
        q = q.or(`company_id.eq.${companyId},company_id.is.null`)
      } else {
        q = q.eq('company_id', companyId)
      }
    }
    if (storeId) q = q.eq('store_id', storeId)
    return rows<{ id: string; total: number; created_by: string | null; status: string }>(q)
  }, [selectedMonth, storeId, companyId])

  // Cargar pagos de comisiones asentados en gastos de la empresa para este mes
  const expensesLoad = useLoad(async () => {
    let q = supabase
      .from('expenses')
      .select('id, concept, amount, beneficiary, notes, created_at')
      .eq('category', 'Sueldos / Comisiones')
      .ilike('concept', `%[COMISION_EMPLEADO%${selectedMonth}%`)

    if (companyId) {
      if (companyId === 'c0000000-0000-0000-0000-000000000001') {
        q = q.or(`company_id.eq.${companyId},company_id.is.null`)
      } else {
        q = q.eq('company_id', companyId)
      }
    }
    return rows<{ id: string; concept: string; amount: number; beneficiary: string | null }>(q)
  }, [selectedMonth, companyId])

  const profiles = profilesLoad.data ?? []
  const orders = ordersLoad.data ?? []
  const paidExpenses = expensesLoad.data ?? []

  // Mapa de gastos de comisiones por usuario para el mes seleccionado
  const paidExpensesMap = useMemo(() => {
    const map = new Map<string, string>() // userId -> expenseId
    for (const exp of paidExpenses) {
      const match = exp.concept.match(/\[COMISION_EMPLEADO:userId=([^:]+):month=[^\]]+\]/)
      if (match && match[1]) {
        map.set(match[1], exp.id)
      }
    }
    return map
  }, [paidExpenses])

  // Calcular comisiones agrupadas por empleado
  const employeesData = useMemo(() => {
    const map = new Map<string, { total: number; count: number }>()

    orders.forEach((o) => {
      const sellerId = o.created_by || 'store-generic'
      const cur = map.get(sellerId) || { total: 0, count: 0 }
      cur.total += Number(o.total || 0)
      cur.count += 1
      map.set(sellerId, cur)
    })

    const list: EmployeeCommission[] = profiles.map((p) => {
      const sales = map.get(p.id) || { total: 0, count: 0 }
      const defaultRate = p.role === 'admin' ? 2 : p.role === 'manager' ? 3 : 5
      const pct = commissionRates[p.id] ?? defaultRate
      const expenseId = paidExpensesMap.get(p.id) || null
      const isPaid = Boolean(expenseId)

      return {
        userId: p.id,
        name: p.full_name || p.email.split('@')[0],
        role: p.role,
        commissionPct: pct,
        totalSales: sales.total,
        salesCount: sales.count,
        paid: isPaid,
        expenseId,
      }
    })

    return list
  }, [profiles, orders, commissionRates, paidExpensesMap])

  const totalCommissionsPool = employeesData.reduce(
    (acc, emp) => acc + (emp.totalSales * emp.commissionPct) / 100,
    0,
  )
  const totalSalesPool = employeesData.reduce((acc, emp) => acc + emp.totalSales, 0)

  const handleTogglePaid = async (emp: EmployeeCommission) => {
    const targetStore = storeId || stores[0]?.id
    if (!targetStore) return toast('Selecciona una sucursal para la operación', 'err')

    setSubmittingId(emp.userId)
    try {
      if (!emp.paid) {
        // Liquidar y asentar gasto en expenses
        const commissionAmount = Math.round((emp.totalSales * emp.commissionPct) / 100)
        if (commissionAmount <= 0) {
          toast('El monto de comisión calculada es 0', 'err')
          return
        }

        const res = await createExpenseRecord({
          storeId: targetStore,
          companyId,
          concept: `[COMISION_EMPLEADO:userId=${emp.userId}:month=${selectedMonth}] Comisión ${emp.name}`,
          category: 'Sueldos / Comisiones',
          amount: commissionAmount,
          paymentMethod: 'efectivo',
          beneficiary: emp.name,
          notes: `Liquidación mensual de comisiones ${selectedMonth} (${emp.commissionPct}% sobre ${money(emp.totalSales)})`,
        })

        if (!res.success) {
          return toast(res.error || 'Error al asentar egreso', 'err')
        }

        toast(`Comisión de ${money(commissionAmount)} liquidada y guardada en Gastos`)
      } else if (emp.expenseId) {
        // Desmarcar y eliminar el egreso
        const res = await deleteExpenseRecord(emp.expenseId)
        if (!res.success) {
          return toast(res.error || 'Error al desmarcar pago', 'err')
        }
        toast('Liquidación revertida; comisión marcada como pendiente')
      }

      expensesLoad.reload()
    } catch (e: any) {
      toast(e?.message || 'Error al procesar comisión', 'err')
    } finally {
      setSubmittingId(null)
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-20 animate-fade-in">
      {/* CABECERA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <span className="text-xs font-mono font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
            <Award size={14} /> Equipo & Compensación
          </span>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-sand-50 mt-1">
            Comisiones de Empleados
          </h1>
          <p className="text-xs sm:text-sm text-sand-200/60 mt-1">
            Cálculo automático sobre ventas en mostrador y catálogo. Al liquidar, se genera automáticamente el egreso contable en la caja.
          </p>
        </div>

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

      {/* TARJETAS RESUMEN DE COMISIONES */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-xl">
          <span className="text-[10px] font-bold uppercase tracking-wider text-sand-200/50 block">
            Ventas Totales del Personal
          </span>
          <p className="font-display text-2xl font-bold text-sand-50 mt-1 tabular-nums">
            {money(totalSalesPool)}
          </p>
          <span className="text-[10px] text-sand-200/40">{orders.length} tickets cerrados</span>
        </div>

        <div className="rounded-3xl border border-emerald-500/30 bg-emerald-950/20 p-4 backdrop-blur-xl">
          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300 block">
            Fondo Total de Comisiones
          </span>
          <p className="font-display text-2xl font-bold text-emerald-200 mt-1 tabular-nums">
            {money(totalCommissionsPool)}
          </p>
          <span className="text-[10px] text-emerald-400/80 font-mono">Liquidación calculada del mes</span>
        </div>

        <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-xl">
          <span className="text-[10px] font-bold uppercase tracking-wider text-sand-200/50 block">
            Vendedores Activos
          </span>
          <p className="font-display text-2xl font-bold text-sand-50 mt-1 tabular-nums">
            {employeesData.length}
          </p>
          <span className="text-[10px] text-sand-200/40">En plantilla comercial</span>
        </div>
      </div>

      {/* TABLA DE VENDEDORES */}
      <div className="overflow-x-auto rounded-3xl border border-white/10 bg-white/[0.02]">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-white/10 bg-white/[0.03] text-sand-200/60">
            <tr>
              <th className="p-3.5">Colaborador / Vendedor</th>
              <th className="p-3.5">Rol</th>
              <th className="p-3.5">Ventas Cerradas</th>
              <th className="p-3.5">% Comisión</th>
              <th className="p-3.5">Total a Cobrar</th>
              <th className="p-3.5">Estado</th>
              <th className="p-3.5 text-right">Acción</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {employeesData.map((emp) => {
              const commissionAmount = (emp.totalSales * emp.commissionPct) / 100
              const isSubmitting = submittingId === emp.userId

              return (
                <tr key={emp.userId} className="hover:bg-white/[0.02] transition">
                  <td className="p-3.5 font-bold text-sand-50">{emp.name}</td>
                  <td className="p-3.5 capitalize text-sand-200/60">{emp.role}</td>
                  <td className="p-3.5">
                    <span className="font-mono font-bold text-sand-100">{money(emp.totalSales)}</span>
                    <span className="text-[10px] text-sand-200/40 block">({emp.salesCount} pedidos)</span>
                  </td>
                  <td className="p-3.5">
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min="0"
                        max="50"
                        value={emp.commissionPct}
                        onChange={(e) => handleRateChange(emp.userId, Number(e.target.value) || 0)}
                        className="w-12 rounded-lg border border-white/10 bg-black/40 px-1.5 py-1 text-center font-mono font-bold text-emerald-300 text-xs outline-none focus:border-emerald-500/50"
                      />
                      <span className="text-sand-200/50">%</span>
                    </div>
                  </td>
                  <td className="p-3.5 font-mono font-extrabold text-emerald-300 text-sm">
                    {money(commissionAmount)}
                  </td>
                  <td className="p-3.5">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        emp.paid
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                          : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                      }`}
                    >
                      {emp.paid ? '✓ Liquidado (Gasto asentado)' : 'Pendiente'}
                    </span>
                  </td>
                  <td className="p-3.5 text-right">
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => handleTogglePaid(emp)}
                      className={`rounded-xl px-3 py-1.5 text-[11px] font-bold transition active:scale-95 disabled:opacity-50 ${
                        emp.paid
                          ? 'bg-white/[0.04] text-sand-200/60 hover:text-white border border-white/10'
                          : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow'
                      }`}
                    >
                      {isSubmitting ? 'Procesando…' : emp.paid ? 'Revertir / Desmarcar' : 'Liquidar pago'}
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
