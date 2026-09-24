'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useAdmin } from '@/components/admin/AdminContext'
import { Badge, Field, Loading, PageTitle, Stat, statusTone, td, th } from '@/components/admin/ui'
import { rows, useLoad } from '@/components/admin/hooks'
import { daysAgoStr, fmtDate, money, todayStr } from '@/lib/format'
import { STATUS_ORDER, STATUS_LABEL, type OrderStatus } from '@/lib/types'

interface StoreStat {
  store_id: string
  orders: number
  sales: number
}

interface UserStat {
  user_id: string
  orders: number
  sales: number
}

interface DashboardSummary {
  sales: number
  orders: number
  pending: number
  discounts: number
  low_stock: number
  active_customers: number
  active_products: number
  by_status: Record<string, number>
  by_store: StoreStat[]
  by_user: UserStat[]
}

interface RecentOrder {
  id: string
  order_number: number
  customer_name: string
  total: number
  status: OrderStatus
  created_at: string
  source: string
  store_id: string
}

export default function DashboardPage() {
  const { supabase, stores, isManager } = useAdmin()
  const [from, setFrom] = useState(daysAgoStr(30))
  const [to, setTo] = useState(todayStr())
  const [store, setStore] = useState('')
  const [status, setStatus] = useState('')
  const [user, setUser] = useState('')
  const [customer, setCustomer] = useState('')

  const users = useLoad(
    () =>
      rows<{ id: string; full_name: string | null; email: string | null }>(
        supabase.from('profiles').select('id,full_name,email').order('full_name'),
      ),
    [isManager],
  )
  const customers = useLoad(
    () => rows<{ id: string; name: string }>(supabase.from('customers').select('id,name').order('name')),
    [],
  )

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
    return data as DashboardSummary
  }, [from, to, store, user, status, customer])

  // Cargar ventas de colaboradores en el rango de fechas seleccionado
  const collabSalesData = useLoad(async () => {
    let q = supabase
      .from('collaborator_sales')
      .select('id,collaborator_id,quantity,unit_price,total_amount,total_commission,created_at,collaborators(name)')
      .order('created_at', { ascending: false })

    if (from) q = q.gte('created_at', `${from}T00:00:00`)
    if (to) q = q.lte('created_at', `${to}T23:59:59`)
    return rows(q)
  }, [from, to])

  const recentOrders = useLoad(async () => {
    let q = supabase
      .from('orders')
      .select('id,order_number,customer_name,total,status,created_at,source,store_id')
      .order('created_at', { ascending: false })
      .limit(8)
    if (store) q = q.eq('store_id', store)
    if (status) q = q.eq('status', status)
    return rows<RecentOrder>(q)
  }, [store, status])

  const storeName = (id: string) => stores.find((s) => s.id === id)?.name ?? '—'
  const userName = (id: string) => {
    const u = (users.data ?? []).find((u) => u.id === id)
    return u?.full_name || u?.email || '—'
  }

  const S = summary.data

  // Cálculos de colaboradores con comisiones rebajadas
  const cSales = useMemo(() => {
    return (collabSalesData.data ?? []) as unknown as Array<{
      id: string
      collaborator_id: string
      quantity: number
      unit_price: number
      total_amount: number
      total_commission: number
      collaborators?: { name: string } | Array<{ name: string }> | null
    }>
  }, [collabSalesData.data])

  const collabNetTotal = useMemo(() => {
    return cSales.reduce((acc, s) => acc + (Number(s.total_amount || 0) - Number(s.total_commission || 0)), 0)
  }, [cSales])

  const collabTotalComm = useMemo(() => {
    return cSales.reduce((acc, s) => acc + Number(s.total_commission || 0), 0)
  }, [cSales])

  const collabUnits = useMemo(() => {
    return cSales.reduce((acc, s) => acc + Number(s.quantity || 0), 0)
  }, [cSales])

  const byCollab = useMemo(() => {
    const map = new Map<string, { name: string; units: number; net: number; comm: number }>()
    for (const s of cSales) {
      const cid = s.collaborator_id
      const rawCollab = s.collaborators
      const cName = (Array.isArray(rawCollab) ? rawCollab[0]?.name : rawCollab?.name) || 'Colaborador'
      const cur = map.get(cid) || { name: cName, units: 0, net: 0, comm: 0 }
      cur.units += Number(s.quantity || 0)
      cur.net += Number(s.total_amount || 0) - Number(s.total_commission || 0)
      cur.comm += Number(s.total_commission || 0)
      map.set(cid, cur)
    }
    return Array.from(map.entries())
      .map(([id, val]) => ({ id, ...val }))
      .sort((a, b) => b.net - a.net)
  }, [cSales])

  return (
    <>
      <PageTitle title="Dashboard" sub="Resumen global de ventas, pedidos y colaboradores" />

      {/* FILTROS */}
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
            {stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-black/45">
          Estado
          <select className="field mt-1 !py-2" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Todos</option>
            {STATUS_ORDER.map((st) => (
              <option key={st} value={st}>
                {STATUS_LABEL[st]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-black/45">
          Empleado
          <select
            className="field mt-1 !py-2"
            value={user}
            onChange={(e) => setUser(e.target.value)}
            disabled={!isManager}
          >
            <option value="">Todos</option>
            {(users.data ?? []).map((u) => (
              <option key={u.id} value={u.id}>
                {u.full_name || u.email}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-black/45">
          Cliente
          <select className="field mt-1 !py-2" value={customer} onChange={(e) => setCustomer(e.target.value)}>
            <option value="">Todos</option>
            {(customers.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {summary.loading && !S ? (
        <Loading error={summary.error} />
      ) : S ? (
        <>
          {/* TARJETAS DE MÉTRICAS */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat
              label="Ventas Totales"
              value={money((S.sales || 0) + collabNetTotal)}
              sub={collabNetTotal > 0 ? `Incluye ${money(collabNetTotal)} neto de colaboradores` : 'sin contar cancelados'}
            />
            <Stat
              label="Ventas Colaboradores (Neto)"
              value={money(collabNetTotal)}
              sub={`${collabUnits} uds (Comisiones: ${money(collabTotalComm)})`}
            />
            <Stat label="Pedidos" value={S.orders} sub={`${S.pending} pendientes`} />
            <Stat label="Descuentos otorgados" value={money(S.discounts)} />
            <Stat label="Stock bajo" value={S.low_stock} sub="productos con 3 o menos" />
            <Stat label="Clientes activos" value={S.active_customers} />
            <Stat label="Productos activos" value={S.active_products} />
          </div>

          {/* DESGLOSE POR CATEGORÍA Y COLABORADORES */}
          <div className="mt-6 grid gap-4 lg:grid-cols-4">
            <div className="card p-5">
              <h3 className="font-display text-xl font-semibold">Por estado</h3>
              <ul className="mt-3 space-y-2 text-sm">
                {STATUS_ORDER.map((st) => (
                  <li key={st} className="flex items-center justify-between">
                    <Badge tone={statusTone(st)}>{STATUS_LABEL[st]}</Badge>
                    <span className="tabular-nums">{S.by_status[st] ?? 0}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="card p-5">
              <h3 className="font-display text-xl font-semibold">Por punto de venta</h3>
              <ul className="mt-3 space-y-2 text-sm">
                {S.by_store.length === 0 && <li className="text-black/40">Sin datos</li>}
                {S.by_store.map((s: StoreStat) => (
                  <li key={s.store_id} className="flex justify-between">
                    <span>{storeName(s.store_id)}</span>
                    <span className="tabular-nums text-black/60">
                      {s.orders} · {money(s.sales)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="card p-5">
              <h3 className="font-display text-xl font-semibold">Por empleado</h3>
              <ul className="mt-3 space-y-2 text-sm">
                {S.by_user.length === 0 && <li className="text-black/40">Sin ventas en POS</li>}
                {S.by_user.map((u: UserStat) => (
                  <li key={u.user_id} className="flex justify-between">
                    <span className="truncate pr-3">{userName(u.user_id)}</span>
                    <span className="shrink-0 tabular-nums text-black/60">
                      {u.orders} · {money(u.sales)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            {/* SECCIÓN NUEVA: POR COLABORADOR */}
            <div className="card p-5 border border-army-800/10">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-xl font-semibold text-army-950">Por colaborador</h3>
                <Link href="/admin/colaboradores" className="text-xs text-army-700 hover:underline">
                  Ver todos →
                </Link>
              </div>
              <ul className="mt-3 space-y-2.5 text-sm">
                {byCollab.length === 0 && <li className="text-black/40">Sin ventas en este rango</li>}
                {byCollab.map((c) => (
                  <li key={c.id} className="flex items-center justify-between">
                    <span className="truncate pr-2 font-medium text-army-950">{c.name}</span>
                    <span className="shrink-0 text-right">
                      <span className="font-mono font-bold text-army-900 block">{money(c.net)}</span>
                      <span className="text-[10px] text-black/45 block">
                        {c.units} uds (Com. {money(c.comm)})
                      </span>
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

      {/* PEDIDOS RECIENTES */}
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
            {(recentOrders.data ?? []).map((o: RecentOrder) => (
              <tr key={o.id} className="border-b border-black/5 last:border-0">
                <td className={td}>#{o.order_number}</td>
                <td className={td}>{o.customer_name}</td>
                <td className={td}>{o.source === 'catalog' ? 'Catálogo' : 'Punto de venta'}</td>
                <td className={`${td} text-black/50`}>{fmtDate(o.created_at)}</td>
                <td className={td}>
                  <Badge tone={statusTone(o.status)}>{STATUS_LABEL[o.status] ?? o.status}</Badge>
                </td>
                <td className={`${td} text-right tabular-nums`}>{money(o.total)}</td>
              </tr>
            ))}
            {(recentOrders.data ?? []).length === 0 && (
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
