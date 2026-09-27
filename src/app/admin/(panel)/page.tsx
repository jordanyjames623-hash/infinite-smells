'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Zap } from 'lucide-react'
import { useAdmin } from '@/components/admin/AdminContext'
import { Loading, PageTitle, Stat, Badge, statusTone, th, td } from '@/components/admin/ui'
import { rows, useLoad } from '@/components/admin/hooks'
import { daysAgoStr, fmtDate, money, todayStr } from '@/lib/format'
import { STATUS_LABEL, STATUS_ORDER } from '@/lib/types'

interface Summary {
  orders: number
  pending: number
  sales: number
  discounts: number
  by_status: Record<string, number>
  by_store: { store_id: string; orders: number; sales: number }[]
  by_user: { user_id: string; orders: number; sales: number }[]
  active_customers: number
  active_products: number
  low_stock: number
}

interface RecentOrder {
  id: string
  order_number: number
  customer_name: string
  total: number
  status: (typeof STATUS_ORDER)[number]
  created_at: string
  source: 'catalog' | 'pos'
  store_id: string
  notes?: string | null
}

export default function DashboardPage() {
  const { supabase, stores, isManager } = useAdmin()
  const [from, setFrom] = useState(daysAgoStr(30))
  const [to, setTo] = useState(todayStr())
  const [store, setStore] = useState('')
  const [status, setStatus] = useState('')
  const [user, setUser] = useState('')
  const [customer, setCustomer] = useState('')

  const people = useLoad(
    () => rows<{ id: string; full_name: string | null; email: string | null }>(supabase.from('profiles').select('id,full_name,email').order('full_name')),
    [isManager],
  )
  const customers = useLoad(() => rows<{ id: string; name: string }>(supabase.from('customers').select('id,name').order('name')), [])

  const summary = useLoad(async () => {
    const { data, error } = await supabase.rpc('dashboard_summary', {
      p_from: from ? new Date(`${from}T00:00:00`).toISOString() : null,
      p_to: to ? new Date(new Date(`${to}T00:00:00`).getTime() + 86400000).toISOString() : null,
      p_store: store || null,
      p_user: user || null,
      p_status: status || null,
      p_customer: customer || null,
    })
    if (error) throw new Error(error.message)
    return data as Summary
  }, [from, to, store, user, status, customer])

  // Cargar ventas flash para extraer ganancia neta y no sumar capital en ventas regulares
  const flashData = useLoad(async () => {
    try {
      let q = supabase
        .from('orders')
        .select('id, total, notes, status, created_at')
        .ilike('notes', '%[VENTA_FLASH%')
        .neq('status', 'cancelled')

      if (from) q = q.gte('created_at', new Date(`${from}T00:00:00`).toISOString())
      if (to) q = q.lte('created_at', new Date(new Date(`${to}T00:00:00`).getTime() + 86400000).toISOString())
      if (store) q = q.eq('store_id', store)

      const orders = await rows<{ id: string; total: number; notes: string | null }>(q)

      let totalProfit = 0
      let totalSale = 0
      let totalInvestment = 0

      orders.forEach((o) => {
        totalSale += Number(o.total || 0)
        const machineMatch = o.notes?.match(/\[VENTA_FLASH:inv=([\d.]+):sale=([\d.]+):profit=([\d.]+)\]/)
        if (machineMatch) {
          totalProfit += Number(machineMatch[3]) || 0
          totalInvestment += Number(machineMatch[1]) || 0
        } else {
          const profitMatch = o.notes?.match(/Ganancia:\s*RD\$?\s*([\d,.]+)/i)
          const invMatch = o.notes?.match(/Inversión:\s*RD\$?\s*([\d,.]+)/i)
          if (profitMatch) {
            totalProfit += Number(profitMatch[1].replace(/,/g, '')) || 0
          }
          if (invMatch) {
            totalInvestment += Number(invMatch[1].replace(/,/g, '')) || 0
          }
        }
      })

      return {
        count: orders.length,
        totalProfit,
        totalSale,
        totalInvestment,
      }
    } catch {
      return { count: 0, totalProfit: 0, totalSale: 0, totalInvestment: 0 }
    }
  }, [from, to, store])

  // Cargar ventas de colaboradores
  const collabData = useLoad(async () => {
    try {
      let q = supabase.from('collaborator_sales').select('id, total_amount, total_commission, created_at')
      if (from) q = q.gte('created_at', new Date(`${from}T00:00:00`).toISOString())
      if (to) q = q.lte('created_at', new Date(new Date(`${to}T00:00:00`).getTime() + 86400000).toISOString())
      const list = await rows<{ total_amount: number; total_commission: number }>(q)
      const sales = list.reduce((acc, c) => acc + Number(c.total_amount || 0), 0)
      const comms = list.reduce((acc, c) => acc + Number(c.total_commission || 0), 0)
      return { count: list.length, sales, comms }
    } catch {
      return { count: 0, sales: 0, comms: 0 }
    }
  }, [from, to])

  const recent = useLoad(async () => {
    let q = supabase
      .from('orders')
      .select('id,order_number,customer_name,total,status,created_at,source,store_id,notes')
      .order('created_at', { ascending: false })
      .limit(8)
    if (store) q = q.eq('store_id', store)
    if (status) q = q.eq('status', status)
    return rows<RecentOrder>(q)
  }, [store, status])

  const storeName = (id: string) => stores.find((s) => s.id === id)?.name ?? '—'
  const personName = (id: string) => {
    const p = (people.data ?? []).find((x) => x.id === id)
    return p?.full_name || p?.email || '—'
  }
  const s = summary.data

  return (
    <>
      <PageTitle title="Dashboard" sub="Resumen global de ventas, pedidos y colaboradores" />

      <div className="card mb-6 grid gap-3 p-4 sm:grid-cols-3 lg:grid-cols-6">
        <label className="text-xs text-black/45">
          Desde
          <input type="date" className="field mt-1 !py-2" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="text-xs text-black/45">
          Hasta
          <input type="date" className="field mt-1 !py-2" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
        <label className="text-xs text-black/45">
          Punto de venta
          <select className="field mt-1 !py-2" value={store} onChange={(e) => setStore(e.target.value)}>
            <option value="">Todos</option>
            {stores.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-black/45">
          Estado
          <select className="field mt-1 !py-2" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Todos</option>
            {STATUS_ORDER.map((x) => (
              <option key={x} value={x}>
                {STATUS_LABEL[x]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-black/45">
          Empleado
          <select className="field mt-1 !py-2" value={user} onChange={(e) => setUser(e.target.value)} disabled={!isManager}>
            <option value="">Todos</option>
            {(people.data ?? []).map((x) => (
              <option key={x.id} value={x.id}>
                {x.full_name || x.email}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-black/45">
          Cliente
          <select className="field mt-1 !py-2" value={customer} onChange={(e) => setCustomer(e.target.value)}>
            <option value="">Todos</option>
            {(customers.data ?? []).map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {summary.loading && !s ? (
        <Loading error={summary.error} />
      ) : s ? (
        <>
          {/* CUADRÍCULA DE 8 MÉTRICAS (2 FILAS DE 4 TARJETAS) */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {/* 1. VENTAS TOTALES TIENDA (SIN INFLAR CON CAPITAL FLASH) */}
            <Stat
              label="Ventas Totales"
              value={money(Math.max(0, (s.sales ?? 0) - (flashData.data?.totalSale ?? 0)))}
              sub="sin contar cancelados ni capital flash"
            />

            {/* 2. VENTAS COLABORADORES */}
            <Stat
              label="Ventas Colaboradores (Neto)"
              value={money(collabData.data?.sales ?? 0)}
              sub={`${collabData.data?.count ?? 0} uds (Comisiones: ${money(collabData.data?.comms ?? 0)})`}
            />

            {/* 3. PEDIDOS */}
            <Stat label="Pedidos" value={s.orders} sub={`${s.pending} pendientes`} />

            {/* 4. DESCUENTOS OTORGADOS */}
            <Stat label="Descuentos otorgados" value={money(s.discounts)} />

            {/* 5. STOCK BAJO */}
            <Stat label="Stock bajo" value={s.low_stock} sub="productos con 3 o menos" />

            {/* 6. CLIENTES ACTIVOS */}
            <Stat label="Clientes activos" value={s.active_customers} />

            {/* 7. PRODUCTOS ACTIVOS */}
            <Stat label="Productos activos" value={s.active_products} />

            {/* 8. GANANCIA VENTA FLASH (OCUPANDO EL ESPACIO VACÍO) */}
            <div className="relative isolate overflow-hidden rounded-3xl border border-emerald-500/30 bg-emerald-950/20 p-6 backdrop-blur-2xl shadow-lift">
              <p className="text-[11px] uppercase tracking-widest text-emerald-300 font-semibold flex items-center gap-1.5">
                <Zap size={14} className="text-amber-400 fill-amber-400" /> Ganancia Venta Flash
              </p>
              <p className="mt-3 font-display text-3xl font-semibold tracking-tight text-emerald-100 sm:text-4xl tabular-nums">
                {money(flashData.data?.totalProfit ?? 0)}
              </p>
              <p className="mt-1.5 text-xs text-emerald-300/60 font-medium">
                {flashData.data?.count ?? 0} ventas rápidas (ganancia neta)
              </p>
            </div>
          </div>

          <div className="mt-6 grid gap-4 lg:grid-cols-3">
            <div className="card p-5">
              <h3 className="font-display text-2xl font-semibold">Por estado</h3>
              <ul className="mt-3 space-y-2 text-sm">
                {STATUS_ORDER.map((k) => (
                  <li key={k} className="flex items-center justify-between">
                    <Badge tone={statusTone(k)}>{STATUS_LABEL[k]}</Badge>
                    <span className="tabular-nums">{s.by_status[k] ?? 0}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="card p-5">
              <h3 className="font-display text-2xl font-semibold">Por punto de venta</h3>
              <ul className="mt-3 space-y-2 text-sm">
                {s.by_store.length === 0 && <li className="text-black/40">Sin datos</li>}
                {s.by_store.map((x) => (
                  <li key={x.store_id} className="flex justify-between">
                    <span>{storeName(x.store_id)}</span>
                    <span className="tabular-nums text-black/60">
                      {x.orders} · {money(x.sales)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="card p-5">
              <h3 className="font-display text-2xl font-semibold">Por empleado</h3>
              <ul className="mt-3 space-y-2 text-sm">
                {s.by_user.length === 0 && <li className="text-black/40">Sin ventas en punto de venta</li>}
                {s.by_user.map((x) => (
                  <li key={x.user_id} className="flex justify-between">
                    <span className="truncate pr-3">{personName(x.user_id)}</span>
                    <span className="shrink-0 tabular-nums text-black/60">
                      {x.orders} · {money(x.sales)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </>
      ) : (
        <Loading error={summary.error} />
      )}

      <div className="mt-8 flex items-center justify-between">
        <h3 className="font-display text-2xl font-semibold">Pedidos recientes</h3>
        <Link href="/admin/pedidos" className="text-sm text-army-700 hover:underline">
          Ver todos →
        </Link>
      </div>
      <div className="card mt-3 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-black/5">
              <th className={th}>#</th>
              <th className={th}>Cliente</th>
              <th className={th}>Origen</th>
              <th className={th}>Fecha</th>
              <th className={th}>Estado</th>
              <th className={`${th} text-right`}>Total</th>
            </tr>
          </thead>
          <tbody>
            {(recent.data ?? []).map((o) => (
              <tr key={o.id} className="border-b border-black/5 last:border-0">
                <td className={td}>#{o.order_number}</td>
                <td className={td}>{o.customer_name}</td>
                <td className={td}>
                  {o.notes?.includes('[VENTA_FLASH') ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
                      <Zap size={11} className="fill-amber-600 text-amber-600" /> Venta Flash
                    </span>
                  ) : (
                    o.source === 'catalog' ? 'Catálogo' : 'Punto de venta'
                  )}
                </td>
                <td className={`${td} text-black/50`}>{fmtDate(o.created_at)}</td>
                <td className={td}>
                  <Badge tone={statusTone(o.status)}>{STATUS_LABEL[o.status]}</Badge>
                </td>
                <td className={`${td} text-right tabular-nums`}>{money(o.total)}</td>
              </tr>
            ))}
            {(recent.data ?? []).length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-black/40">
                  Todavía no hay pedidos
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  )
}
