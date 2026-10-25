'use client'

import dynamic from 'next/dynamic'
import { useMemo, useState } from 'react'
import Link from 'next/link'

// Carga diferida (lazy) en segundo plano para bloques secundarios no críticos en el primer pintado
const FirstStepsCard = dynamic(
  () => import('@/components/admin/FirstStepsCard').then((m) => m.FirstStepsCard),
  { ssr: false }
)
const SubscriptionPromoCard = dynamic(
  () => import('@/components/admin/SubscriptionPromoCard').then((m) => m.SubscriptionPromoCard),
  { ssr: false }
)
import {
  ArrowDownRight,
  ArrowUpRight,
  Camera,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  CreditCard,
  Globe,
  HelpCircle,
  Landmark,
  Package,
  PlusCircle,
  ScanBarcode,
  ShoppingCart,
  Smartphone,
  Sparkles,
  TrendingDown,
  TrendingUp,
  User,
  Wallet,
  Zap,
} from 'lucide-react'
import { useAdmin } from '@/components/admin/AdminContext'
import { Badge, Loading, statusTone, td, th } from '@/components/admin/ui'
import { rows, useLoad } from '@/components/admin/hooks'
import { daysAgoStr, fmtDate, money, todayStr } from '@/lib/format'
import { STATUS_LABEL, STATUS_ORDER } from '@/lib/types'

interface TodayOrder {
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

export default function DashboardHome() {
  const {
    supabase,
    company,
    stores,
    storeId,
    isManager,
    isAdmin,
    isSuperAdmin,
    isOwner,
    profile,
    permissions,
    can,
    canViewProfit,
  } = useAdmin()
  const [showHelp, setShowHelp] = useState(false)

  // Rol legible
  const roleLabel = useMemo(() => {
    if (isSuperAdmin || isAdmin) return 'Propietario'
    if (isManager) return 'Gerente'
    return 'Personal'
  }, [isSuperAdmin, isAdmin, isManager])

  const compId = company?.id

  // 1. PRIMER PINTADO LIGERO (100% PARALELO, CERO WATERFALLS, COLUMNAS RECORTADAS)
  // Solo consulta hoy, ayer y últimos 6 movimientos para pintar métricas principales al instante
  const todayData = useLoad(async () => {
    const today = todayStr()
    const yesterday = daysAgoStr(1)

    const todayStart = new Date(`${today}T00:00:00`).toISOString()
    const todayEnd = new Date(new Date(`${today}T00:00:00`).getTime() + 86400000).toISOString()

    const yesterdayStart = new Date(`${yesterday}T00:00:00`).toISOString()
    const yesterdayEnd = todayStart

    // Control de privacidad: ¿puede ver ventas de otros vendedores?
    const canViewOtherEmployees =
      isOwner || isManager || Boolean(permissions['financials']?.view_other_employees)

    // 1. Pedidos de hoy (columnas estrictamente necesarias para las tarjetas y tabla de hoy)
    let qToday = supabase
      .from('orders')
      .select('id, order_number, customer_name, total, status, created_at, source, store_id, notes')
      .gte('created_at', todayStart)
      .lt('created_at', todayEnd)
      .neq('status', 'cancelled')
      .order('created_at', { ascending: false })

    if (compId) {
      if (compId === 'c0000000-0000-0000-0000-000000000001') {
        qToday = qToday.or(`company_id.eq.${compId},company_id.is.null`)
      } else {
        qToday = qToday.eq('company_id', compId)
      }
    }
    if (storeId) qToday = qToday.eq('store_id', storeId)

    if (!canViewOtherEmployees && profile?.id) {
      qToday = qToday.eq('created_by', profile.id)
    }

    // 2. Pedidos de ayer (solo total y notes para el % comparativo)
    let qYesterday = supabase
      .from('orders')
      .select('total, notes')
      .gte('created_at', yesterdayStart)
      .lt('created_at', yesterdayEnd)
      .neq('status', 'cancelled')

    if (compId) {
      if (compId === 'c0000000-0000-0000-0000-000000000001') {
        qYesterday = qYesterday.or(`company_id.eq.${compId},company_id.is.null`)
      } else {
        qYesterday = qYesterday.eq('company_id', compId)
      }
    }
    if (storeId) qYesterday = qYesterday.eq('store_id', storeId)

    if (!canViewOtherEmployees && profile?.id) {
      qYesterday = qYesterday.eq('created_by', profile.id)
    }

    // 3. Gastos de hoy (solo columna amount)
    const canSeeExpenses = can('expenses', 'view') || canViewProfit
    let qExpenses = canSeeExpenses
      ? supabase
          .from('expenses')
          .select('amount')
          .gte('created_at', todayStart)
          .lt('created_at', todayEnd)
      : null

    if (qExpenses) {
      if (compId) {
        if (compId === 'c0000000-0000-0000-0000-000000000001') {
          qExpenses = qExpenses.or(`company_id.eq.${compId},company_id.is.null`)
        } else {
          qExpenses = qExpenses.eq('company_id', compId)
        }
      }
      if (storeId) qExpenses = qExpenses.eq('store_id', storeId)
    }

    // 4. Últimos 6 pedidos recientes lanzados EN EL MISMO Promise.all (elimina waterfall secuencial)
    let qRecent = supabase
      .from('orders')
      .select('id, order_number, customer_name, total, status, created_at, source, store_id, notes')
      .order('created_at', { ascending: false })
      .limit(6)
    if (compId) {
      if (compId === 'c0000000-0000-0000-0000-000000000001') {
        qRecent = qRecent.or(`company_id.eq.${compId},company_id.is.null`)
      } else {
        qRecent = qRecent.eq('company_id', compId)
      }
    }
    if (storeId) qRecent = qRecent.eq('store_id', storeId)
    if (!canViewOtherEmployees && profile?.id) {
      qRecent = qRecent.eq('created_by', profile.id)
    }

    // CONSULTAS 100% PARALELAS: Un solo viaje de ida y vuelta a la red
    const [todayOrders, yesterdayOrders, expensesResult, recentFallback] = await Promise.all([
      rows<TodayOrder>(qToday),
      rows<{ total: number; notes: string | null }>(qYesterday),
      qExpenses ? rows<{ amount: number }>(qExpenses).catch(() => []) : Promise.resolve([]),
      rows<TodayOrder>(qRecent).catch(() => []),
    ])

    // Calcular ventas de hoy y gastos de hoy
    let salesToday = 0
    let expensesToday = (expensesResult || []).reduce((acc, e) => acc + Number(e.amount || 0), 0)

    todayOrders.forEach((o) => {
      const expenseMatch = o.notes?.match(/\[GASTO:amount=([\d.]+):category=([^\]]+)\]/)
      if (expenseMatch) {
        expensesToday += Number(expenseMatch[1]) || 0
      } else if (!o.notes?.includes('[COTIZACION:')) {
        const isFlash = o.notes?.includes('[VENTA_FLASH:')
        const flashMatch = o.notes?.match(/\[VENTA_FLASH:inv=([\d.]+):sale=([\d.]+):profit=([\d.]+)/)
        if (isFlash) {
          const inv = flashMatch ? Number(flashMatch[1]) || 0 : 0
          const sale = flashMatch ? Number(flashMatch[2]) || Number(o.total || 0) : Number(o.total || 0)
          salesToday += flashMatch ? Number(flashMatch[3]) || (sale - inv) : (sale - inv)
        } else {
          salesToday += Number(o.total || 0)
        }
      }
    })

    // Calcular ventas de ayer
    let salesYesterday = 0
    yesterdayOrders.forEach((o) => {
      const expenseMatch = o.notes?.match(/\[GASTO:amount=([\d.]+):category=([^\]]+)\]/)
      if (!expenseMatch && !o.notes?.includes('[COTIZACION:')) {
        const isFlash = o.notes?.includes('[VENTA_FLASH:')
        const flashMatch = o.notes?.match(/\[VENTA_FLASH:inv=([\d.]+):sale=([\d.]+):profit=([\d.]+)/)
        if (isFlash) {
          const inv = flashMatch ? Number(flashMatch[1]) || 0 : 0
          const sale = flashMatch ? Number(flashMatch[2]) || Number(o.total || 0) : Number(o.total || 0)
          salesYesterday += flashMatch ? Number(flashMatch[3]) || (sale - inv) : (sale - inv)
        } else {
          salesYesterday += Number(o.total || 0)
        }
      }
    })

    // Variación porcentual vs ayer
    let pctVsYesterday = 0
    if (salesYesterday > 0) {
      pctVsYesterday = ((salesToday - salesYesterday) / salesYesterday) * 100
    } else if (salesToday > 0) {
      pctVsYesterday = 100
    }

    return {
      salesToday,
      salesYesterday,
      pctVsYesterday,
      expensesToday,
      ordersToday: todayOrders.length > 0 ? todayOrders : recentFallback,
      ordersCount: todayOrders.filter((o) => !o.notes?.includes('[GASTO:') && !o.notes?.includes('[COTIZACION:')).length,
    }
  }, [storeId, compId, canViewProfit, permissions, profile?.id])

  // 2. CARGA DIFERIDA EN SEGUNDO PLANO (LAZY): Balance acumulado histórico y conteo para Onboarding
  // Se ejecuta después del primer pintado para no bloquear la entrada al panel
  const cumulativeData = useLoad(async () => {
    if (todayData.loading) return null
    if (!canViewProfit && !isOwner && !isManager) {
      return { cumulativeBalance: 0, totalOrdersAllTime: 0, totalSalesAllTime: 0 }
    }

    let qAllOrders = supabase.from('orders').select('total, notes').neq('status', 'cancelled')
    let qAllExpenses = supabase.from('expenses').select('amount')

    if (compId) {
      if (compId === 'c0000000-0000-0000-0000-000000000001') {
        qAllOrders = qAllOrders.or(`company_id.eq.${compId},company_id.is.null`)
        qAllExpenses = qAllExpenses.or(`company_id.eq.${compId},company_id.is.null`)
      } else {
        qAllOrders = qAllOrders.eq('company_id', compId)
        qAllExpenses = qAllExpenses.eq('company_id', compId)
      }
    }

    const [allOrdersRes, allExpensesRes] = await Promise.all([
      rows<{ total: number; notes: string | null }>(qAllOrders).catch(() => []),
      rows<{ amount: number }>(qAllExpenses).catch(() => []),
    ])

    let totalAllSales = 0
    let totalAllExpenses = (allExpensesRes || []).reduce((acc, e) => acc + Number(e.amount || 0), 0)

    ;(allOrdersRes || []).forEach((o) => {
      const expenseMatch = o.notes?.match(/\[GASTO:amount=([\d.]+):category=([^\]]+)\]/)
      if (expenseMatch) {
        totalAllExpenses += Number(expenseMatch[1]) || 0
      } else if (!o.notes?.includes('[COTIZACION:')) {
        const isFlash = o.notes?.includes('[VENTA_FLASH:')
        const flashMatch = o.notes?.match(/\[VENTA_FLASH:inv=([\d.]+):sale=([\d.]+):profit=([\d.]+)/)
        if (isFlash) {
          const inv = flashMatch ? Number(flashMatch[1]) || 0 : 0
          const sale = flashMatch ? Number(flashMatch[2]) || Number(o.total || 0) : Number(o.total || 0)
          totalAllSales += flashMatch ? Number(flashMatch[3]) || (sale - inv) : (sale - inv)
        } else {
          totalAllSales += Number(o.total || 0)
        }
      }
    })

    return {
      cumulativeBalance: totalAllSales - totalAllExpenses,
      totalOrdersAllTime: allOrdersRes?.length ?? 0,
      totalSalesAllTime: totalAllSales,
    }
  }, [todayData.loading, compId, canViewProfit, isOwner, isManager])

  const tData = todayData.data
  const cData = cumulativeData.data
  const salesToday = tData?.salesToday ?? 0
  const expensesToday = tData?.expensesToday ?? 0
  const cumulativeBalance = cData?.cumulativeBalance ?? 0
  const balanceDisplay = cumulativeBalance !== 0 ? cumulativeBalance : salesToday - expensesToday
  const pctVsYesterday = tData?.pctVsYesterday ?? 0
  const isUp = pctVsYesterday >= 0

  const activeOrders = tData?.ordersToday ?? []

  const currentStoreName = stores.find((s) => s.id === storeId)?.name

  return (
    <div className="mx-auto max-w-4xl space-y-6 animate-fade-in pb-12">
      {/* 1. HEADER PRINCIPAL: AVATAR + NEGOCIO + ROL + AYUDA */}
      <div className="flex items-center justify-between pt-1">
        <div className="flex items-center gap-3">
          <div className="relative grid h-12 w-12 place-items-center rounded-full border-2 border-white/20 bg-white/[0.06] text-sand-100 shadow-md backdrop-blur-xl">
            <User size={22} className="text-sand-200" />
            <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full bg-emerald-400 ring-2 ring-[#07130b]" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <h1 className="font-display text-xl font-bold tracking-wide text-sand-50 sm:text-2xl">
                {company?.name || 'Infinite Smells'}
              </h1>
              <ChevronDown size={16} className="text-sand-200/50" />
            </div>
            <p className="text-xs font-semibold text-sand-200/60 flex items-center gap-2">
              <span className="capitalize">{roleLabel}</span>
              {currentStoreName && (
                <>
                  <span className="text-white/20">·</span>
                  <span className="text-emerald-400/90">{currentStoreName}</span>
                </>
              )}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowHelp(true)}
          title="Ayuda y accesos rápidos"
          className="grid h-10 w-10 place-items-center rounded-full border border-white/10 bg-white/[0.04] text-sand-200/70 hover:bg-white/10 hover:text-sand-50 transition active:scale-95"
        >
          <HelpCircle size={19} />
        </button>
      </div>

      {/* BLOQUE DE PRIMEROS PASOS (Cargado en segundo plano para Propietarios y Gerentes) */}
      {(isOwner || isManager) && !todayData.loading && (
        <FirstStepsCard
          hasProducts={(cData?.totalOrdersAllTime ?? 0) > 0 || activeOrders.length > 0}
          hasSales={(cData?.totalSalesAllTime ?? 0) > 0 || salesToday > 0}
          companyId={company?.id}
        />
      )}

      {/* PROMOCIÓN DE SUSCRIPCIÓN (Solo para planes Free y Pro - Business no) */}
      <SubscriptionPromoCard company={company} userEmail={profile?.email} />

      {/* 2. TARJETA PRINCIPAL: "TU NEGOCIO HOY" */}
      <div className="relative isolate overflow-hidden rounded-[32px] border border-white/15 bg-gradient-to-b from-white/[0.09] via-white/[0.04] to-black/40 p-6 sm:p-8 backdrop-blur-2xl shadow-lift">
        <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-emerald-500/10 blur-[80px]" />
        <div aria-hidden className="pointer-events-none absolute -left-16 -bottom-16 h-56 w-56 rounded-full bg-army-600/15 blur-[80px]" />

        <div className="relative z-10">
          <div className="flex items-center justify-between">
            <span className="font-display text-base font-semibold tracking-wide text-sand-100 sm:text-lg">
              {isOwner || isManager ? 'Tu negocio hoy' : 'Mis ventas de hoy'}
            </span>
            <div
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold transition border ${
                isUp
                  ? 'border-emerald-500/40 bg-emerald-500/20 text-emerald-300'
                  : 'border-rose-500/40 bg-rose-500/20 text-rose-300'
              }`}
            >
              <span className="text-[10px] text-sand-200/60 font-medium mr-0.5">vs ayer</span>
              {isUp ? <ArrowUpRight size={13} className="shrink-0" /> : <ArrowDownRight size={13} className="shrink-0" />}
              <span>{Math.abs(pctVsYesterday).toFixed(1)}%</span>
            </div>
          </div>

          {/* Gran cifra principal: Ventas hoy */}
          <div className="mt-4">
            <p className="font-display text-4xl font-extrabold tracking-tight text-sand-50 sm:text-5xl tabular-nums">
              {todayData.loading ? '…' : money(salesToday)}
            </p>
            <p className="mt-1 text-xs font-semibold uppercase tracking-wider text-sand-200/50">
              Ventas hoy
            </p>
          </div>

          {/* Fila de sub-métricas protegida: Solo si tiene permiso financiero */}
          {(canViewProfit || can('expenses', 'view')) && (
            <div className={`mt-6 grid gap-4 border-t border-white/10 pt-5 ${canViewProfit && can('expenses', 'view') ? 'grid-cols-2' : 'grid-cols-1'}`}>
              {canViewProfit && (
                <div>
                  <p className="font-display text-2xl font-bold tracking-tight text-emerald-400 sm:text-3xl tabular-nums">
                    {todayData.loading ? '…' : money(balanceDisplay)}
                  </p>
                  <p className="mt-1 text-xs font-semibold text-sand-200/60">
                    Balance Disponible
                  </p>
                </div>
              )}
              {can('expenses', 'view') && (
                <div>
                  <p className="font-display text-2xl font-bold tracking-tight text-rose-400 sm:text-3xl tabular-nums">
                    {todayData.loading ? '…' : money(expensesToday)}
                  </p>
                  <p className="mt-1 text-xs font-semibold text-sand-200/60">
                    Gastos hoy
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Botón de Acción Principal: Registrar Venta */}
          <Link
            href="/admin/venta"
            className="mt-6 flex w-full items-center justify-center gap-2.5 rounded-2xl bg-army-700 hover:bg-army-600 text-sand-50 font-bold py-3.5 px-4 shadow-lg border border-white/10 transition-all active:scale-[0.99] text-sm sm:text-base group"
          >
            <ScanBarcode size={19} className="text-emerald-300 group-hover:scale-110 transition-transform" />
            <span>Registrar venta</span>
          </Link>
        </div>
      </div>

      {/* 3. SECCIÓN: "DESCUBRE TODO LO QUE PUEDES HACER" (Filtrada por permisos del rol) */}
      <div className="space-y-3.5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold tracking-wide text-stone-900 dark:text-sand-50 sm:text-xl">
            Accesos Rápidos
          </h2>
          {can('reports', 'view') && (
            <Link href="/admin/cartera" className="text-xs font-bold text-emerald-700 hover:text-emerald-800 dark:text-emerald-400 dark:hover:underline">
              Ver Cartera →
            </Link>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {/* 1. Catálogo Virtual */}
          <Link
            href={company?.slug && company.slug !== 'infinite-smells' ? `/catalogo/${company.slug}` : '/catalogo'}
            target="_blank"
            className="quick-access-card group relative flex flex-col items-center justify-center rounded-3xl border border-black/10 bg-white p-4 text-center backdrop-blur-xl transition-all duration-300 hover:-translate-y-1 hover:border-black/20 hover:shadow-lg dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-white/20 dark:hover:bg-white/[0.07] dark:hover:shadow-lift active:scale-95 shadow-sm"
          >
            <div className="relative mb-2.5 grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-blue-500 via-blue-600 to-indigo-600 shadow-md shadow-blue-500/30 ring-1 ring-white/25 group-hover:scale-110 group-hover:shadow-blue-500/50 transition-all duration-300">
              <Globe size={26} className="text-white drop-shadow stroke-[2.2]" />
              <span className="absolute -top-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-cyan-400 text-[10px] text-blue-950 font-black shadow-md ring-2 ring-[#07130b]">
                ★
              </span>
            </div>
            <span className="quick-access-title font-bold text-xs sm:text-sm text-stone-900 dark:text-sand-50 group-hover:text-emerald-400 transition-colors">
              Catálogo Virtual
            </span>
            <span className="quick-access-desc text-[10px] text-stone-500 dark:text-sand-200/60 mt-0.5 font-medium">
              Tienda web activa
            </span>
          </Link>

          {/* 2. Cobrar / Pagar */}
          {can('credits', 'view') && (
            <Link
              href="/admin/creditos"
              className="quick-access-card group relative flex flex-col items-center justify-center rounded-3xl border border-black/10 bg-white p-4 text-center backdrop-blur-xl transition-all duration-300 hover:-translate-y-1 hover:border-black/20 hover:shadow-lg dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-white/20 dark:hover:bg-white/[0.07] dark:hover:shadow-lift active:scale-95 shadow-sm"
            >
              <div className="mb-2.5 grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-emerald-500 via-emerald-600 to-teal-600 shadow-md shadow-emerald-500/30 ring-1 ring-white/25 group-hover:scale-110 group-hover:shadow-emerald-500/50 transition-all duration-300">
                <CreditCard size={26} className="text-white drop-shadow stroke-[2.2]" />
              </div>
              <span className="quick-access-title font-bold text-xs sm:text-sm text-stone-900 dark:text-sand-50 group-hover:text-emerald-400 transition-colors">
                Cobrar / Pagar
              </span>
              <span className="quick-access-desc text-[10px] text-stone-500 dark:text-sand-200/60 mt-0.5 font-medium">
                Créditos y deudas
              </span>
            </Link>
          )}

          {/* 3. Cotizaciones */}
          {can('orders', 'view') && (
            <Link
              href="/admin/cotizaciones"
              className="quick-access-card group relative flex flex-col items-center justify-center rounded-3xl border border-black/10 bg-white p-4 text-center backdrop-blur-xl transition-all duration-300 hover:-translate-y-1 hover:border-black/20 hover:shadow-lg dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-white/20 dark:hover:bg-white/[0.07] dark:hover:shadow-lift active:scale-95 shadow-sm"
            >
              <div className="relative mb-2.5 grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-amber-400 via-amber-500 to-orange-500 shadow-md shadow-amber-500/30 ring-1 ring-white/25 group-hover:scale-110 group-hover:shadow-amber-500/50 transition-all duration-300">
                <ClipboardList size={26} className="text-white drop-shadow stroke-[2.2]" />
                <span className="absolute -top-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-white text-[10px] text-amber-800 font-black shadow-md ring-2 ring-[#07130b]">
                  ✓
                </span>
              </div>
              <span className="quick-access-title font-bold text-xs sm:text-sm text-stone-900 dark:text-sand-50 group-hover:text-emerald-400 transition-colors">
                Cotizaciones
              </span>
              <span className="quick-access-desc text-[10px] text-stone-500 dark:text-sand-200/60 mt-0.5 font-medium">
                Presupuestos sin stock
              </span>
            </Link>
          )}

          {/* 4. Cartera */}
          {can('reports', 'view') && (
            <Link
              href="/admin/cartera"
              className="quick-access-card group relative flex flex-col items-center justify-center rounded-3xl border border-black/10 bg-white p-4 text-center backdrop-blur-xl transition-all duration-300 hover:-translate-y-1 hover:border-black/20 hover:shadow-lg dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-white/20 dark:hover:bg-white/[0.07] dark:hover:shadow-lift active:scale-95 shadow-sm"
            >
              <div className="mb-2.5 grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-purple-500 via-purple-600 to-pink-600 shadow-md shadow-purple-500/30 ring-1 ring-white/25 group-hover:scale-110 group-hover:shadow-purple-500/50 transition-all duration-300">
                <Wallet size={26} className="text-white drop-shadow stroke-[2.2]" />
              </div>
              <span className="quick-access-title font-bold text-xs sm:text-sm text-stone-900 dark:text-sand-50 group-hover:text-emerald-400 transition-colors">
                Cartera
              </span>
              <span className="quick-access-desc text-[10px] text-stone-500 dark:text-sand-200/60 mt-0.5 font-medium">
                Métricas & Filtros
              </span>
            </Link>
          )}

          {/* 5. Inventario */}
          {can('inventory', 'view') && (
            <Link
              href="/admin/inventario"
              className="quick-access-card group relative flex flex-col items-center justify-center rounded-3xl border border-black/10 bg-white p-4 text-center backdrop-blur-xl transition-all duration-300 hover:-translate-y-1 hover:border-black/20 hover:shadow-lg dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-white/20 dark:hover:bg-white/[0.07] dark:hover:shadow-lift active:scale-95 shadow-sm"
            >
              <div className="mb-2.5 grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-indigo-500 via-indigo-600 to-sky-500 shadow-md shadow-indigo-500/30 ring-1 ring-white/25 group-hover:scale-110 group-hover:shadow-indigo-500/50 transition-all duration-300">
                <Package size={26} className="text-white drop-shadow stroke-[2.2]" />
              </div>
              <span className="quick-access-title font-bold text-xs sm:text-sm text-stone-900 dark:text-sand-50 group-hover:text-emerald-400 transition-colors">
                Inventario
              </span>
              <span className="quick-access-desc text-[10px] text-stone-500 dark:text-sand-200/60 mt-0.5 font-medium">
                Stock de fragancias
              </span>
            </Link>
          )}

          {/* 6. Caja */}
          {can('cash', 'view') && (
            <Link
              href="/admin/caja"
              className="quick-access-card group relative flex flex-col items-center justify-center rounded-3xl border border-black/10 bg-white p-4 text-center backdrop-blur-xl transition-all duration-300 hover:-translate-y-1 hover:border-black/20 hover:shadow-lg dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-white/20 dark:hover:bg-white/[0.07] dark:hover:shadow-lift active:scale-95 shadow-sm"
            >
              <div className="mb-2.5 grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-teal-500 via-teal-600 to-emerald-600 shadow-md shadow-teal-500/30 ring-1 ring-white/25 group-hover:scale-110 group-hover:shadow-teal-500/50 transition-all duration-300">
                <Landmark size={26} className="text-white drop-shadow stroke-[2.2]" />
              </div>
              <span className="quick-access-title font-bold text-xs sm:text-sm text-stone-900 dark:text-sand-50 group-hover:text-emerald-400 transition-colors">
                Caja
              </span>
              <span className="quick-access-desc text-[10px] text-stone-500 dark:text-sand-200/60 mt-0.5 font-medium">
                Arqueo y turnos
              </span>
            </Link>
          )}
        </div>
      </div>

      {/* 4. BANNER PROMO: PUNTO DE VENTA INTEGRADO */}
      <div className="relative isolate overflow-hidden rounded-[32px] border border-emerald-500/30 bg-gradient-to-r from-emerald-950/70 via-army-900/60 to-black/60 p-6 sm:p-7 backdrop-blur-2xl shadow-lift">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="space-y-2 max-w-md">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300 border border-emerald-500/30">
              <Sparkles size={11} /> Punto de Venta Integrado
            </span>
            <h3 className="font-display text-xl sm:text-2xl font-bold text-sand-50">
              ¡Agiliza tus ventas!
            </h3>
            <p className="text-xs sm:text-sm text-sand-200/75 leading-relaxed">
              Genera tickets de venta, despacha pedidos en mostrador y comparte comprobantes por WhatsApp en segundos.
            </p>
            <div className="pt-1">
              <Link
                href="/admin/venta"
                className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-bold text-army-950 shadow transition hover:bg-sand-100 active:scale-95"
              >
                <span>Ir al Punto de Venta</span>
                <span>→</span>
              </Link>
            </div>
          </div>

          <div className="flex justify-center sm:justify-end">
            <div className="relative flex h-28 w-28 items-center justify-center rounded-3xl bg-emerald-900/30 border border-emerald-500/40 p-4 shadow-lift">
              <Smartphone size={56} className="text-emerald-300" />
              <div className="absolute -bottom-1 -right-1 grid h-8 w-8 place-items-center rounded-full bg-emerald-500 text-black shadow-lg">
                <CheckCircle2 size={18} className="text-army-950 stroke-[3] text-black" />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 5. MOVIMIENTOS RECIENTES */}
      <div className="space-y-3 pt-2">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-lg font-bold tracking-wide text-sand-50 sm:text-xl">
            Movimientos recientes de hoy
          </h3>
          <Link href="/admin/pedidos" className="text-xs font-semibold text-emerald-400 hover:underline">
            Ver todas las órdenes →
          </Link>
        </div>

        <div className="card overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-white/10 bg-white/[0.02]">
                <th className={th}>#</th>
                <th className={th}>Cliente</th>
                <th className={th}>Tipo</th>
                <th className={th}>Hora</th>
                <th className={th}>Estado</th>
                <th className={`${th} text-right`}>Monto</th>
              </tr>
            </thead>
            <tbody>
              {activeOrders.map((o) => (
                <tr key={o.id} className="border-b border-white/5 last:border-0 hover:bg-white/[0.02] transition">
                  <td className={td}>#{o.order_number}</td>
                  <td className={`${td} font-medium text-sand-50`}>{o.customer_name}</td>
                  <td className={td}>
                    {o.notes?.includes('[VENTA_FLASH') ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[11px] font-semibold text-amber-300 border border-amber-500/30">
                        <Zap size={11} className="fill-amber-400 text-amber-400" /> Flash
                      </span>
                    ) : o.notes?.includes('[GASTO:') ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2 py-0.5 text-[11px] font-semibold text-rose-300 border border-rose-500/30">
                        <TrendingDown size={11} /> Gasto
                      </span>
                    ) : (
                      <span className="text-xs text-sand-200/60">
                        {o.source === 'catalog' ? 'Catálogo' : 'Punto de venta'}
                      </span>
                    )}
                  </td>
                  <td className={`${td} text-sand-200/50 text-xs`}>{fmtDate(o.created_at)}</td>
                  <td className={td}>
                    <Badge tone={statusTone(o.status)}>{STATUS_LABEL[o.status]}</Badge>
                  </td>
                  <td className={`${td} text-right tabular-nums font-semibold ${o.notes?.includes('[GASTO:') ? 'text-rose-400' : 'text-sand-50'}`}>
                    {(() => {
                      const expMatch = o.notes?.match(/\[GASTO:amount=([\d.]+):category=([^\]]+)\]/)
                      if (expMatch) {
                        return `-${money(Number(expMatch[1]) || 0)}`
                      }
                      return money(o.total)
                    })()}
                  </td>
                </tr>
              ))}
              {activeOrders.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-sm text-sand-200/40">
                    Aún no hay movimientos registrados hoy. Presiona &quot;Registrar venta&quot; para comenzar.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL DE AYUDA Y ACCESOS */}
      {showHelp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-md rounded-3xl border border-white/10 bg-[#07130b] p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="font-display text-lg font-bold text-sand-50">Centro de Operaciones</h3>
              <button
                type="button"
                onClick={() => setShowHelp(false)}
                className="text-sand-200/50 hover:text-white"
              >
                ✕
              </button>
            </div>
            <p className="text-xs text-sand-200/70 leading-relaxed">
              Bienvenido al panel principal de <strong>Infinite Smells</strong>. Tu dashboard analítico completo con filtros por fecha, estado y empleado se encuentra en la sección <strong className="text-sand-50">Cartera</strong>.
            </p>
            <div className="space-y-2 pt-2">
              <Link
                href="/admin/cartera"
                onClick={() => setShowHelp(false)}
                className="flex items-center justify-between rounded-xl bg-white/[0.04] p-3 text-xs font-semibold text-sand-100 hover:bg-white/[0.08] transition"
              >
                <span>Ir al Dashboard analítico (Cartera)</span>
                <span>→</span>
              </Link>
              <Link
                href="/admin/venta"
                onClick={() => setShowHelp(false)}
                className="flex items-center justify-between rounded-xl bg-emerald-500/20 p-3 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30 transition border border-emerald-500/30"
              >
                <span>Abrir Punto de Venta (POS)</span>
                <span>→</span>
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
