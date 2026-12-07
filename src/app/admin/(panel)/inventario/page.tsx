'use client'

import { Clock, Crown, Settings, AlertTriangle, Check, Copy, DollarSign, ExternalLink, MessageCircle, Package, Percent, Share2, TrendingUp, Wand2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { BRAND, SITE_URL } from '@/lib/config'
import { useAdmin } from '@/components/admin/AdminContext'
import { Badge, Field, Loading, Modal, PageTitle, Stat, th, td } from '@/components/admin/ui'
import { errMsg, rows, run, useLoad } from '@/components/admin/hooks'
import { fmtDate, money } from '@/lib/format'
import { generateProspectCodeAction, getWholesaleSettingsAction, revokeProspectCodeAction, type WholesaleSettings } from '@/actions/wholesale'
import { createCustomerAction } from '@/actions/customers'
import Link from 'next/link'

interface Row {
  id: string
  name: string
  sku: string
  price: number
  active: boolean
}
interface Move {
  id: number
  product_id: string | null
  delta: number
  reason: string
  note: string | null
  created_at: string
}

interface TempClient {
  id: string
  name: string
  phone: string | null
  wholesale_tier?: number | string | null
  customer_codes?: { id?: string; code: string; active: boolean; expires_at: string | null; wholesale_tier?: number | string | null }[]
}

const REASON: Record<string, string> = {
  sale: 'Venta',
  restock: 'Reposición',
  adjustment: 'Ajuste',
  order_cancel: 'Pedido cancelado',
}

export default function InventarioPage() {
  const { supabase, isManager, storeId, myStores, toast, companyId, company } = useAdmin()
  const [share, setShare] = useState(false)
  const [shareTab, setShareTab] = useState<'retail' | 'wholesale'>('retail')
  const [copied, setCopied] = useState(false)
  const [copiedWholesale, setCopiedWholesale] = useState(false)

  // Código temporal (reemplaza al botón suelto «Catálogo Al Por Mayor»):
  // mismo flujo que la sección ámbar de Clientes, pero desde Inventario.
  const [tempOpen, setTempOpen] = useState(false)
  const [tempSearch, setTempSearch] = useState('')
  const [tempClients, setTempClients] = useState<TempClient[] | null>(null)
  const [tempLoadingClients, setTempLoadingClients] = useState(false)
  const [tempClient, setTempClient] = useState<TempClient | null>(null)
  const [tempCreating, setTempCreating] = useState(false)
  const [tempNewName, setTempNewName] = useState('')
  const [tempNewPhone, setTempNewPhone] = useState('')
  const [tempDays, setTempDays] = useState<1 | 3 | 7 | 30>(7)
  const [tempTier, setTempTier] = useState<1 | 2>(1)
  const [tempCode, setTempCode] = useState<{ id: string; code: string; expires_at: string } | null>(null)
  const [tempHadPrevious, setTempHadPrevious] = useState(false)
  const [tempCopied, setTempCopied] = useState(false)

  const companySlug = company?.slug && company.slug !== 'infinite-smells' ? company.slug : ''
  const catalogPath = companySlug ? `/catalogo/${companySlug}` : '/catalogo'
  const catalogUrl = typeof window !== "undefined" ? `${window.location.origin}${catalogPath}` : (SITE_URL ? `${SITE_URL}${catalogPath}` : catalogPath)
  const wholesaleCatalogUrl = `${catalogUrl}?modo=mayorista`
  const activeBrandName = company?.name || (typeof BRAND === "string" ? BRAND : "Infinite Smells")
  const shareText = `¡Descubre nuestro catálogo de perfumes! ${activeBrandName}: ${catalogUrl}`
  const shareWholesaleText = `¡Accede a nuestro catálogo de perfumes al por mayor en ${activeBrandName}! Usa tu código de mayorista para ver precios netos: ${wholesaleCatalogUrl}`

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(catalogUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
      if (typeof toast === "function") toast("Enlace copiado al portapapeles", "ok")
      else alert("Enlace copiado al portapapeles")
    } catch {
      if (typeof toast === "function") toast("No se pudo copiar el enlace", "err")
      else alert("No se pudo copiar el enlace")
    }
  }

  const copyWholesaleLink = async () => {
    try {
      await navigator.clipboard.writeText(wholesaleCatalogUrl)
      setCopiedWholesale(true)
      setTimeout(() => setCopiedWholesale(false), 2000)
      if (typeof toast === "function") toast("Enlace mayorista copiado", "ok")
      else alert("Enlace mayorista copiado")
    } catch {
      if (typeof toast === "function") toast("No se pudo copiar el enlace", "err")
      else alert("No se pudo copiar el enlace")
    }
  }

  const tempCodeOf = (c: TempClient) =>
    (c.customer_codes ?? []).find((k) => k.code.startsWith('MAY-') && k.active && k.expires_at) ?? null

  const tempFiltered = useMemo(() => {
    const t = tempSearch.trim().toLowerCase()
    return (tempClients ?? [])
      .filter(
        (c) =>
          !t ||
          c.name.toLowerCase().includes(t) ||
          (c.phone ?? '').includes(t) ||
          (c.customer_codes ?? []).some((k) => k.code.toLowerCase().includes(t)),
      )
      .slice(0, 8)
  }, [tempClients, tempSearch])

  async function openTempCode() {
    setTempSearch('')
    setTempClient(null)
    setTempCreating(false)
    setTempNewName('')
    setTempNewPhone('')
    setTempDays(7)
    setTempTier(1)
    setTempCode(null)
    setTempHadPrevious(false)
    setTempOpen(true)
    setTempLoadingClients(true)
    try {
      let q = supabase.from('customers').select('id,name,phone,wholesale_tier,customer_codes(*)').order('name')
      if (companyId) {
        // Mismo criterio que Clientes: NULL legacy = empresa principal.
        if (companyId === 'c0000000-0000-0000-0000-000000000001') q = q.or(`company_id.eq.${companyId},company_id.is.null`)
        else q = q.eq('company_id', companyId)
      }
      setTempClients(await rows<TempClient>(q))
    } catch (e) {
      toast(errMsg(e), 'err')
    } finally {
      setTempLoadingClients(false)
    }
  }

  function selectTempClient(c: TempClient) {
    const existing = tempCodeOf(c)
    const tier2 =
      c.wholesale_tier === 2 ||
      (c as any).wholesale_tier === '2' ||
      (c.customer_codes ?? []).some((k) => (k as any).wholesale_tier === 2 || (k as any).wholesale_tier === '2')
    setTempClient(c)
    setTempCode(existing ? { id: existing.id ?? '', code: existing.code, expires_at: existing.expires_at! } : null)
    setTempTier(tier2 ? 2 : 1)
    setTempHadPrevious(false)
  }

  async function handleCreateTempProspect() {
    if (!tempNewName.trim()) return toast('Escribe el nombre del prospecto', 'err')
    setBusy(true)
    try {
      let createRes = await createCustomerAction({
        companyId,
        name: tempNewName.trim(),
        phone: tempNewPhone.trim() || null,
        notes: null,
        active: true,
        customer_type: 'final',
        wholesale_tier: null,
        discount_percent: 0,
        credit_enabled: false,
        credit_limit: null,
      })
      if (!createRes.ok && /column/i.test(createRes.error || '')) {
        // La base de datos no tiene las columnas nuevas: reintento mínimo.
        createRes = await createCustomerAction({
          companyId,
          name: tempNewName.trim(),
          phone: tempNewPhone.trim() || null,
          notes: null,
          active: true,
        })
      }
      if (!createRes.ok) throw new Error(createRes.error || 'Error al crear cliente')
      const created: TempClient = {
        id: createRes.id,
        name: tempNewName.trim(),
        phone: tempNewPhone.trim() || null,
        wholesale_tier: null,
        customer_codes: [],
      }
      setTempClients((prev) => (prev ? [...prev, created] : [created]))
      setTempClient(created)
      setTempCode(null)
      setTempTier(1)
      setTempCreating(false)
      setTempNewName('')
      setTempNewPhone('')
      toast('Prospecto creado')
    } catch (e: any) {
      toast(e?.message || 'Error al crear prospecto', 'err')
    } finally {
      setBusy(false)
    }
  }

  async function handleGenerateTempCode() {
    if (!tempClient) return
    const hadPrevious = Boolean(tempCode)
    setBusy(true)
    try {
      const res = await generateProspectCodeAction(tempClient.id, tempTier, tempDays)
      if (res.success && res.code && res.expiresAt) {
        setTempCode({ id: res.codeId || '', code: res.code, expires_at: res.expiresAt })
        setTempHadPrevious(hadPrevious)
        toast(`Código temporal ${res.code} generado`)
      } else {
        toast(res.error || 'Error al generar código temporal', 'err')
      }
    } catch (e: any) {
      toast(e?.message || 'Error al generar código temporal', 'err')
    } finally {
      setBusy(false)
    }
  }

  async function handleRevokeTempCode() {
    if (!tempClient || !tempCode?.id) return
    setBusy(true)
    try {
      const res = await revokeProspectCodeAction(tempCode.id, tempClient.id)
      if (res.success) {
        setTempCode(null)
        setTempHadPrevious(false)
        toast('Código temporal revocado')
      } else {
        toast(res.error || 'Error al revocar código temporal', 'err')
      }
    } catch (e: any) {
      toast(e?.message || 'Error al revocar código temporal', 'err')
    } finally {
      setBusy(false)
    }
  }

  async function copyTempLink() {
    if (!tempCode) return
    const link = `${window.location.origin}${catalogPath}?mayorista=${tempCode.code}`
    try {
      await navigator.clipboard.writeText(link)
      setTempCopied(true)
      setTimeout(() => setTempCopied(false), 2000)
      toast('Enlace copiado al portapapeles')
    } catch {
      toast('No se pudo copiar el enlace', 'err')
    }
  }

  const [q, setQ] = useState('')
  const [filterType, setFilterType] = useState<'all' | 'bottles' | 'decants'>('all')
  const [dlg, setDlg] = useState<{ product: Row; mode: 'restock' | 'adjustment' } | null>(null)
  const [qty, setQty] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  const data = useLoad(async () => {
    if (!storeId) return { products: [], inv: [], costs: [], moves: [] }
    let prodsQ = supabase.from('products').select('id,name,sku,price,active').order('name')
    if (companyId) {
      if (companyId === 'c0000000-0000-0000-0000-000000000001') {
        prodsQ = prodsQ.or(`company_id.eq.${companyId},company_id.is.null`)
      } else {
        prodsQ = prodsQ.eq('company_id', companyId)
      }
    }

    const [products, inv, costs, moves, wholesaleSettings] = await Promise.all([
      rows<Row>(prodsQ),
      rows<{ product_id: string; quantity: number }>(supabase.from('inventory').select('product_id,quantity').eq('store_id', storeId)),
      isManager ? rows<{ product_id: string; unit_cost: number }>(supabase.from('product_costs').select('*')) : Promise.resolve([]),
      isManager
        ? rows<Move>(supabase.from('inventory_movements').select('*').eq('store_id', storeId).order('created_at', { ascending: false }).limit(25))
        : Promise.resolve([]),
      getWholesaleSettingsAction(),
    ])
    return { products, inv, costs, moves, wholesaleSettings }
  }, [storeId, isManager, companyId])

  const stock = useMemo(() => new Map((data.data?.inv ?? []).map((i) => [i.product_id, i.quantity])), [data.data])
  const cost = useMemo(() => new Map((data.data?.costs ?? []).map((c) => [c.product_id, Number(c.unit_cost)])), [data.data])
  const names = useMemo(() => new Map((data.data?.products ?? []).map((p) => [p.id, p.name])), [data.data])

  const prods = useMemo(() => data.data?.products ?? [], [data.data?.products])

  const isDecant = (p: Row) =>
    Boolean(p.sku?.toUpperCase().startsWith('DEC') || p.name.toLowerCase().includes('decant'))

  const { bottleProds, decantProds } = useMemo(() => {
    const bottles: Row[] = []
    const decants: Row[] = []
    prods.forEach((p) => {
      if (p.sku?.toUpperCase().startsWith('DEC') || p.name.toLowerCase().includes('decant')) {
        decants.push(p)
      } else {
        bottles.push(p)
      }
    })
    return { bottleProds: bottles, decantProds: decants }
  }, [prods])

  const list = useMemo(() => {
    const t = q.trim().toLowerCase()
    return prods.filter((p) => {
      const isDec = p.sku?.toUpperCase().startsWith('DEC') || p.name.toLowerCase().includes('decant')
      if (filterType === 'bottles' && isDec) return false
      if (filterType === 'decants' && !isDec) return false
      return !t || p.name.toLowerCase().includes(t) || p.sku.toLowerCase().includes(t)
    })
  }, [prods, filterType, q])

  const { units, activeProductsCount, decantUnits, totalCost, totalValue, totalProfit, lowStockCount, avgMargin } = useMemo(() => {
    const u = bottleProds.reduce((n, p) => n + (stock.get(p.id) ?? 0), 0)
    const activeCount = bottleProds.filter((p) => (stock.get(p.id) ?? 0) > 0).length
    const dUnits = decantProds.reduce((n, p) => n + (stock.get(p.id) ?? 0), 0)
    const tCost = prods.reduce((n, p) => n + (stock.get(p.id) ?? 0) * (cost.get(p.id) ?? 0), 0)
    const tValue = prods.reduce((n, p) => n + (stock.get(p.id) ?? 0) * Number(p.price), 0)
    const tProfit = tValue - tCost
    const lowCount = bottleProds.filter((p) => (stock.get(p.id) ?? 0) <= 3).length

    const activeWithCost = prods.filter((p) => Number(p.price) > 0 && (cost.get(p.id) ?? 0) > 0)
    const margin = activeWithCost.length > 0
      ? activeWithCost.reduce((acc, p) => {
          const c = cost.get(p.id) ?? 0
          const pr = Number(p.price)
          return acc + (((pr - c) / pr) * 100)
        }, 0) / activeWithCost.length
      : 0

    return {
      units: u,
      activeProductsCount: activeCount,
      decantUnits: dUnits,
      totalCost: tCost,
      totalValue: tValue,
      totalProfit: tProfit,
      lowStockCount: lowCount,
      avgMargin: margin,
    }
  }, [bottleProds, decantProds, prods, stock, cost])

  async function save() {
    if (!dlg) return
    let delta = Math.round(Number(qty))
    if (qty.trim() === '' || Number.isNaN(delta)) return toast('Escribe una cantidad', 'err')
    if (dlg.mode === 'restock') delta = Math.abs(delta)
    setBusy(true)
    try {
      await run(
        supabase.rpc('adjust_inventory', {
          p_product: dlg.product.id,
          p_store: storeId,
          p_delta: delta,
          p_reason: dlg.mode,
          p_note: note.trim() || null,
        }),
      )
      toast('Inventario actualizado')
      setDlg(null)
      setQty('')
      setNote('')
      data.reload()
    } catch (e) {
      toast(errMsg(e), 'err')
    } finally {
      setBusy(false)
    }
  }

  const storeName = myStores.find((s) => s.id === storeId)?.name ?? ''

  return (
    <>
      <PageTitle
        title="Inventario"
        sub={storeName ? `Existencias en ${storeName}` : "Selecciona un punto de venta"}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {isManager && (
              <button
                type="button"
                onClick={() => void openTempCode()}
                className="rounded-2xl border border-amber-700 bg-amber-600 hover:bg-amber-700 text-white dark:border-amber-500/40 dark:bg-amber-950/40 dark:hover:bg-amber-900/50 dark:text-amber-200 px-3.5 py-2 text-xs font-bold transition flex items-center gap-2 shadow-sm cursor-pointer active:scale-95"
              >
                <Clock size={14} className="text-amber-100 dark:text-amber-300 shrink-0" />
                <span className="font-bold tracking-tight">Código temporal</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setShareTab('retail')
                setShare(true)
              }}
              className="btn-ghost btn-sm inline-flex items-center gap-2"
            >
              <Share2 size={15} />
              <span>Compartir catálogo</span>
            </button>
          </div>
        }
      />

      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {/* 1. Valor del Inventario */}
        <div className="rounded-3xl border border-emerald-500/20 bg-white dark:border-emerald-500/25 dark:bg-emerald-950/20 p-5 backdrop-blur-xl shadow-sm dark:shadow-none">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300/80 flex items-center gap-1.5">
              <DollarSign size={14} className="text-emerald-600 dark:text-emerald-400" />
              Valor Inventario
            </span>
            <span className="rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200/60 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-transparent px-2 py-0.5 text-[10px] font-mono font-bold">
              Costo
            </span>
          </div>
          <p className="font-display text-3xl font-extrabold tracking-tight text-stone-900 dark:text-emerald-100 mt-2 tabular-nums">
            {money(totalCost)}
          </p>
          <span className="text-xs text-stone-500 dark:text-emerald-300/60 mt-1 block">
            PVP est. {money(totalValue)}
          </span>
        </div>

        {/* 2. Unidades Disponibles */}
        <div className="rounded-3xl border border-black/10 bg-white dark:border-white/10 dark:bg-white/[0.03] p-5 backdrop-blur-xl shadow-sm dark:shadow-none">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-stone-600 dark:text-sand-200/60 flex items-center gap-1.5">
              <Package size={14} className="text-stone-500 dark:text-sand-200/70" />
              Unidades Disponibles
            </span>
            <span className="rounded-full bg-stone-100 text-stone-700 border border-stone-200/70 dark:bg-white/10 dark:text-sand-200 dark:border-transparent px-2 py-0.5 text-[10px] font-mono font-bold">
              Frascos
            </span>
          </div>
          <p className="font-display text-3xl font-extrabold tracking-tight text-stone-900 dark:text-sand-50 mt-2 tabular-nums">
            {units.toLocaleString()} <span className="text-base font-normal text-stone-500 dark:text-sand-200/50">uds</span>
          </p>
          <div className="flex items-center justify-between text-xs text-stone-500 dark:text-sand-200/60 mt-1">
            <span>En {activeProductsCount} referencias de frascos</span>
            {decantUnits > 0 && (
              <span className="text-[10px] text-emerald-700 dark:text-emerald-400/80 font-mono font-bold" title="Unidades de decants preparadas">
                +{decantUnits} decants
              </span>
            )}
          </div>
        </div>

        {/* 3. Nivel Bajo */}
        <div className="rounded-3xl border border-amber-500/20 bg-white dark:border-amber-500/25 dark:bg-amber-950/15 p-5 backdrop-blur-xl shadow-sm dark:shadow-none">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300/80 flex items-center gap-1.5">
              <AlertTriangle size={14} className="text-amber-600 dark:text-amber-400" />
              Nivel Bajo
            </span>
            <span className="rounded-full bg-amber-100 text-amber-800 border border-amber-200/60 dark:bg-amber-500/20 dark:text-amber-300 dark:border-transparent px-2 py-0.5 text-[10px] font-mono font-bold">
              Reorden
            </span>
          </div>
          <p className="font-display text-3xl font-extrabold tracking-tight text-amber-950 dark:text-amber-100 mt-2 tabular-nums">
            {lowStockCount} <span className="text-base font-normal text-amber-700/60 dark:text-amber-200/50">ref.</span>
          </p>
          <span className="text-xs text-amber-800/80 dark:text-amber-300/60 mt-1 block">
            Stock crítico (≤ 3 unidades)
          </span>
        </div>

        {/* 4. Ganancia en Mercancía */}
        <div className="rounded-3xl border border-emerald-500/20 bg-white dark:border-emerald-500/20 dark:bg-emerald-950/15 p-5 backdrop-blur-xl shadow-sm dark:shadow-none">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300/80 flex items-center gap-1.5">
              <TrendingUp size={14} className="text-emerald-600 dark:text-emerald-400" />
              Ganancia en Mercancía
            </span>
            <span className="rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200/60 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-transparent px-2 py-0.5 text-[10px] font-mono font-bold">
              {avgMargin.toFixed(1)}% margen
            </span>
          </div>
          <p className="font-display text-3xl font-extrabold tracking-tight text-emerald-950 dark:text-emerald-200 mt-2 tabular-nums">
            {money(totalProfit)}
          </p>
          <div className="text-xs text-emerald-900/70 dark:text-emerald-300/70 mt-1 flex flex-wrap items-center gap-x-2">
            <span>Total costo: <strong className="text-stone-900 dark:text-sand-100 font-mono">{money(totalCost)}</strong></span>
            <span>•</span>
            <span>Ganancia: <strong className="text-emerald-700 dark:text-emerald-300 font-mono">+{money(totalProfit)}</strong></span>
          </div>
        </div>
      </div>

      <div className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <input
          className="field max-w-md"
          placeholder="Buscar producto o SKU…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <div className="flex items-center gap-1.5 self-start sm:self-auto bg-black/5 dark:bg-white/[0.04] p-1 rounded-2xl border border-black/10 dark:border-white/10 text-xs">
          <button
            type="button"
            onClick={() => setFilterType('all')}
            className={`px-3 py-1.5 rounded-xl font-bold transition cursor-pointer ${
              filterType === 'all'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-stone-600 hover:text-stone-900 dark:text-sand-200/60 dark:hover:text-sand-50'
            }`}
          >
            Todos ({prods.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterType('bottles')}
            className={`px-3 py-1.5 rounded-xl font-bold transition cursor-pointer ${
              filterType === 'bottles'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-stone-600 hover:text-stone-900 dark:text-sand-200/60 dark:hover:text-sand-50'
            }`}
          >
            Frascos ({bottleProds.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterType('decants')}
            className={`px-3 py-1.5 rounded-xl font-bold transition cursor-pointer ${
              filterType === 'decants'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-stone-600 hover:text-stone-900 dark:text-sand-200/60 dark:hover:text-sand-50'
            }`}
          >
            Decants ({decantProds.length})
          </button>
        </div>
      </div>

      {data.loading && !data.data ? (
        <Loading error={data.error} />
      ) : (
        <>
          {/* VISTA MÓVIL: TARJETAS RESPONSIVAS (Sin scroll horizontal) */}
          <div className="space-y-2.5 md:hidden">
            {list.map((p) => {
              const n = stock.get(p.id) ?? 0
              const unitCost = cost.get(p.id) ?? 0
              const prodCostTotal = n * unitCost
              const prodPriceTotal = n * Number(p.price)
              const prodProfit = prodPriceTotal - prodCostTotal
              const marginPct =
                Number(p.price) > 0 && unitCost > 0
                  ? ((Number(p.price) - unitCost) / Number(p.price)) * 100
                  : 0

              return (
                <div key={p.id} className="card p-3.5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="font-semibold text-sand-50 text-sm leading-snug">{p.name}</p>
                        {isDecant(p) && (
                          <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30">
                            Decant
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-sand-200/50 font-mono mt-0.5">{p.sku}</p>
                    </div>
                    <Badge tone={n === 0 ? 'red' : n <= 3 ? 'amber' : 'green'}>
                      {n === 0 ? 'Agotado (0)' : `${n} uds`}
                    </Badge>
                  </div>

                  {isManager && (
                    <div className="grid grid-cols-2 gap-2 rounded-xl bg-white/[0.02] border border-white/5 p-2 text-xs">
                      <div>
                        <span className="text-[10px] text-sand-200/50 block">Costo total</span>
                        <span className="font-mono text-sand-100 font-semibold">
                          {cost.has(p.id) ? money(prodCostTotal) : '—'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-sand-200/50 block">Ganancia est.</span>
                        {cost.has(p.id) ? (
                          n > 0 ? (
                            <span className="font-mono text-emerald-300 font-semibold">
                              +{money(prodProfit)}{' '}
                              {marginPct > 0 && (
                                <span className="text-[10px] text-emerald-400/60 font-sans">
                                  ({marginPct.toFixed(0)}%)
                                </span>
                              )}
                            </span>
                          ) : (
                            <span className="text-sand-200/40">RD$0</span>
                          )
                        ) : (
                          '—'
                        )}
                      </div>
                    </div>
                  )}

                  {isManager && (
                    <div className="flex items-center justify-end gap-2 pt-1 border-t border-white/5">
                      <button
                        type="button"
                        className="btn-primary btn-sm !py-1.5 text-xs flex-1 justify-center"
                        onClick={() => setDlg({ product: p, mode: 'restock' })}
                      >
                        Reponer
                      </button>
                      <button
                        type="button"
                        className="btn-ghost btn-sm !py-1.5 text-xs flex-1 justify-center"
                        onClick={() => setDlg({ product: p, mode: 'adjustment' })}
                      >
                        Ajustar
                      </button>
                    </div>
                  )}
                </div>
              )
            })}
            {list.length === 0 && (
              <div className="card p-12 text-center text-sm text-sand-200/40">
                No hay productos
              </div>
            )}
          </div>

          {/* VISTA ESCRITORIO: TABLA COMPLETA */}
          <div className="hidden md:block card overflow-x-auto">
            <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-white/10 bg-white/[0.02]">
                <th className={`${th} text-left`}>Producto</th>
                <th className={`${th} text-center w-32`}>Existencia</th>
                {isManager && <th className={`${th} text-center w-36`}>Costo Total</th>}
                {isManager && <th className={`${th} text-center w-36`}>Ganancia Est.</th>}
                {isManager && <th className={`${th} text-center w-44`}>Acciones</th>}
              </tr>
            </thead>
            <tbody>
              {list.map((p) => {
                const n = stock.get(p.id) ?? 0
                const unitCost = cost.get(p.id) ?? 0
                const prodCostTotal = n * unitCost
                const prodPriceTotal = n * Number(p.price)
                const prodProfit = prodPriceTotal - prodCostTotal
                const marginPct = Number(p.price) > 0 && unitCost > 0
                  ? (((Number(p.price) - unitCost) / Number(p.price)) * 100)
                  : 0

                return (
                  <tr key={p.id} className="border-b border-white/5 last:border-0 hover:bg-white/[0.02] transition">
                    <td className={td}>
                      <div className="flex items-center gap-2">
                        <p className="font-medium text-sand-50">{p.name}</p>
                        {isDecant(p) && (
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30">
                            Decant
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-sand-200/50 font-mono mt-0.5">{p.sku}</p>
                    </td>
                    <td className={`${td} text-center`}>
                      <div className="flex justify-center">
                        <Badge tone={n === 0 ? 'red' : n <= 3 ? 'amber' : 'green'}>{n === 0 ? 'Agotado (0)' : `${n} uds`}</Badge>
                      </div>
                    </td>
                    {isManager && (
                      <td className={`${td} text-center tabular-nums font-mono text-sand-100 text-xs`}>
                        {cost.has(p.id) ? money(prodCostTotal) : '—'}
                      </td>
                    )}
                    {isManager && (
                      <td className={`${td} text-center tabular-nums font-mono text-xs`}>
                        {cost.has(p.id) ? (
                          n > 0 ? (
                            <div>
                              <span className="text-emerald-300 font-semibold">+{money(prodProfit)}</span>
                              {marginPct > 0 && (
                                <span className="block text-[10px] text-emerald-400/60 font-sans">
                                  {marginPct.toFixed(0)}% mg.
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-sand-200/40">RD$0</span>
                          )
                        ) : (
                          '—'
                        )}
                      </td>
                    )}
                    {isManager && (
                      <td className={`${td} text-center`}>
                        <div className="flex justify-center items-center gap-2">
                          <button type="button" className="btn-primary btn-sm !py-1 text-xs" onClick={() => setDlg({ product: p, mode: 'restock' })}>
                            Reponer
                          </button>
                          <button type="button" className="btn-ghost btn-sm !py-1 text-xs" onClick={() => setDlg({ product: p, mode: 'adjustment' })}>
                            Ajustar
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                )
              })}
              {list.length === 0 && (
                <tr>
                  <td colSpan={isManager ? 5 : 2} className="px-4 py-12 text-center text-sand-200/40">
                    No hay productos
                  </td>
                </tr>
              )}
            </tbody>
            {isManager && list.length > 0 && (
              <tfoot>
                <tr className="border-t-2 border-white/10 bg-white/[0.04] font-bold text-xs">
                  <td className={`${td} text-sand-50 font-display`}>
                    Total ({list.length} productos)
                  </td>
                  <td className={`${td} text-center font-mono text-sand-200`}>
                    {list.reduce((acc, p) => acc + (stock.get(p.id) ?? 0), 0)} uds
                  </td>
                  <td className={`${td} text-center font-mono text-sand-100`}>
                    {money(list.reduce((acc, p) => acc + (stock.get(p.id) ?? 0) * (cost.get(p.id) ?? 0), 0))}
                  </td>
                  <td className={`${td} text-center font-mono text-emerald-300`}>
                    +{money(list.reduce((acc, p) => {
                      const n = stock.get(p.id) ?? 0
                      const c = cost.get(p.id) ?? 0
                      return acc + (n * Number(p.price) - n * c)
                    }, 0))}
                  </td>
                  <td className={`${td} text-center text-sand-200/40 font-normal`}>—</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </>
      )}

      {isManager && (data.data?.moves.length ?? 0) > 0 && (
        <>
          <h3 className="mb-3 mt-10 font-display text-2xl font-semibold text-sand-50">Movimientos recientes</h3>
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-white/10 bg-white/[0.02]">
                  <th className={`${th} text-center w-40 whitespace-nowrap`}>Fecha</th>
                  <th className={`${th} text-left`}>Producto</th>
                  <th className={`${th} text-center w-36`}>Tipo</th>
                  <th className={`${th} text-left`}>Nota</th>
                  <th className={`${th} text-center w-28`}>Cambio</th>
                </tr>
              </thead>
              <tbody>
                {data.data?.moves.map((m) => (
                  <tr key={m.id} className="border-b border-white/5 last:border-0 hover:bg-white/[0.02]">
                    <td className={`${td} text-center text-sand-200/70 font-mono text-xs whitespace-nowrap`}>{fmtDate(m.created_at)}</td>
                    <td className={`${td} font-medium text-sand-50`}>{m.product_id ? names.get(m.product_id) ?? '—' : '—'}</td>
                    <td className={`${td} text-center`}>
                      <div className="flex justify-center">
                        <Badge tone={m.reason === 'sale' ? 'amber' : m.reason === 'restock' ? 'green' : 'blue'}>
                          {REASON[m.reason] ?? m.reason}
                        </Badge>
                      </div>
                    </td>
                    <td className={`${td} text-sand-200/70 text-xs`}>{m.note ?? '—'}</td>
                    <td className={`${td} text-center`}>
                      <span className={`inline-block font-mono font-bold px-2 py-0.5 rounded-lg border text-xs tabular-nums ${m.delta < 0 ? 'text-rose-400 bg-rose-500/10 border-rose-500/20' : 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20'}`}>
                        {m.delta > 0 ? `+${m.delta}` : m.delta}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {dlg && (
        <Modal
          title={dlg.mode === 'restock' ? `Reponer · ${dlg.product.name}` : `Ajustar · ${dlg.product.name}`}
          onClose={() => setDlg(null)}
          footer={
            <>
              <button type="button" className="btn-ghost btn-sm" onClick={() => setDlg(null)}>
                Cancelar
              </button>
              <button type="button" className="btn-primary btn-sm" disabled={busy} onClick={save}>
                Guardar
              </button>
            </>
          }
        >
          <div className="space-y-4">
            <Field
              label={dlg.mode === 'restock' ? 'Unidades que entran' : 'Cambio (usa negativo para restar)'}
              hint={`Existencia actual: ${stock.get(dlg.product.id) ?? 0}${qty.trim() !== '' && !Number.isNaN(Number(qty)) ? ` → quedaría en ${(stock.get(dlg.product.id) ?? 0) + (dlg.mode === 'restock' ? Math.abs(Math.round(Number(qty))) : Math.round(Number(qty)))}` : ''}`}
            >
              <div className="flex gap-2">
                <input className="field flex-1" type="number" step="1" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} autoFocus />
                {dlg.mode === 'adjustment' && (
                  <div className="flex gap-1">
                    <button type="button" className="btn-ghost btn-sm" title="Restar" onClick={() => setQty((v) => String(-Math.abs(Math.round(Number(v) || 0))))}>−</button>
                    <button type="button" className="btn-ghost btn-sm" title="Sumar" onClick={() => setQty((v) => String(Math.abs(Math.round(Number(v) || 0))))}>+</button>
                  </div>
                )}
              </div>
            </Field>
            <Field label="Nota (opcional)">
              <input className="field" value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
          </div>
        </Modal>
      )}
      {share && (
        <Modal
          title="Compartir Catálogos en Línea"
          onClose={() => setShare(false)}
          wide
          footer={
            <div className="flex items-center justify-between w-full">
              <Link
                href="/admin/configuracion"
                className="text-xs text-purple-300 hover:text-purple-200 flex items-center gap-1"
              >
                <Settings size={13} />
                <span>Editar mínimo de compra ({data.data?.wholesaleSettings?.minUnits ?? 3} uds) en Configuración</span>
              </Link>
              <div className="flex items-center gap-2">
                <a
                  href={shareTab === 'wholesale' ? wholesaleCatalogUrl : catalogUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-ghost btn-sm inline-flex items-center gap-1.5 text-xs"
                >
                  <ExternalLink size={14} /> Abrir tienda
                </a>
                <button type="button" className="btn-ghost btn-sm text-xs" onClick={() => setShare(false)}>
                  Cerrar
                </button>
              </div>
            </div>
          }
        >
          <div className="space-y-5">
            {/* PESTAÑAS DETALLE VS MAYORISTA */}
            <div className="flex items-center gap-2 border-b border-black/10 dark:border-white/10 pb-3">
              <button
                type="button"
                onClick={() => setShareTab('retail')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
                  shareTab === 'retail'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'bg-black/5 text-stone-700 hover:bg-black/10 dark:bg-white/[0.04] dark:text-sand-200/60 dark:hover:text-sand-100'
                }`}
              >
                <span>🛍️ Catálogo Normal (Público al Detalle)</span>
              </button>
              <button
                type="button"
                onClick={() => setShareTab('wholesale')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
                  shareTab === 'wholesale'
                    ? 'bg-purple-700 text-white shadow-sm'
                    : 'bg-black/5 text-stone-700 hover:bg-black/10 dark:bg-white/[0.04] dark:text-sand-200/60 dark:hover:text-sand-100'
                }`}
              >
                <Crown size={14} className={shareTab === 'wholesale' ? 'text-amber-300' : ''} />
                <span>👑 Catálogo Al Por Mayor (B2B)</span>
              </button>
            </div>

            {shareTab === 'retail' ? (
              <div className="space-y-4">
                <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 text-xs text-sand-200/80 leading-relaxed">
                  Comparte este enlace con tus clientes para que vean las existencias y los precios oficiales de venta al público (PVP) en tiempo real.
                </div>
                <div className="flex gap-2">
                  <input
                    readOnly
                    value={catalogUrl}
                    onFocus={(e) => e.target.select()}
                    className="field !py-2.5 text-sm flex-1 font-mono"
                  />
                  <button type="button" onClick={copyLink} className="btn-ghost btn-sm shrink-0">
                    {copied ? (
                      <span className="inline-flex items-center gap-1 text-emerald-400">
                        <Check size={14} /> Copiado
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        <Copy size={14} /> Copiar
                      </span>
                    )}
                  </button>
                </div>
                <a
                  className="btn-primary w-full inline-flex items-center justify-center gap-2 text-center py-2.5"
                  href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <MessageCircle size={16} /> Compartir por WhatsApp
                </a>
              </div>
            ) : (
              <div className="space-y-4">
                {/* TARJETA EXPLICATIVA AL POR MAYOR */}
                <div className="rounded-2xl border border-purple-200 bg-purple-50 text-purple-950 dark:border-purple-500/30 dark:bg-purple-950/20 dark:text-purple-200/90 p-4 space-y-2 text-xs leading-relaxed">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sm text-purple-950 dark:text-sand-50 flex items-center gap-1.5">
                      <Crown size={15} className="text-purple-700 dark:text-purple-400" /> Reglas del Catálogo al Por Mayor
                    </span>
                    <span className="rounded-full bg-purple-200 text-purple-900 border border-purple-300 dark:bg-purple-500/25 dark:text-purple-200 dark:border-purple-500/40 px-2.5 py-0.5 font-mono text-[11px] font-bold">
                      Mínimo: {data.data?.wholesaleSettings?.minUnits ?? 3} uds
                    </span>
                  </div>
                  <p>
                    • <strong>Exclusividad de Mercancía:</strong> Solo los productos con <em>Precio al por Mayor</em> asignado son visibles para los mayoristas. Si un producto no tiene precio mayorista, queda oculto.
                  </p>
                  <p>
                    • <strong>Acceso con Código:</strong> El mayorista debe ingresar su código asignado en <em>Admin → Clientes</em> para ver los precios mayoristas.
                  </p>
                </div>

                <div className="flex gap-2">
                  <input
                    readOnly
                    value={wholesaleCatalogUrl}
                    onFocus={(e) => e.target.select()}
                    className="field !py-2.5 text-sm flex-1 font-mono text-purple-200 !border-purple-500/40 bg-purple-950/20"
                  />
                  <button type="button" onClick={copyWholesaleLink} className="btn-ghost btn-sm shrink-0">
                    {copiedWholesale ? (
                      <span className="inline-flex items-center gap-1 text-emerald-400">
                        <Check size={14} /> Copiado
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        <Copy size={14} /> Copiar
                      </span>
                    )}
                  </button>
                </div>

                <a
                  className="w-full rounded-full bg-purple-600 hover:bg-purple-500 text-white font-bold py-2.5 text-xs shadow-lift transition flex items-center justify-center gap-2"
                  href={`https://wa.me/?text=${encodeURIComponent(shareWholesaleText)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <MessageCircle size={16} /> Compartir Catálogo Mayorista por WhatsApp
                </a>
              </div>
            )}
          </div>
        </Modal>
      )}
      {tempOpen && (
        <Modal
          title="Código temporal — Catálogo al por mayor"
          onClose={() => setTempOpen(false)}
          wide
          footer={
            <button type="button" className="btn-ghost btn-sm" onClick={() => setTempOpen(false)}>
              Cerrar
            </button>
          }
        >
          <div className="space-y-4">
            <div className="rounded-2xl border border-amber-200 dark:border-amber-500/25 bg-amber-50/90 dark:bg-amber-950/20 p-4 space-y-3.5">
              <div>
                <span className="text-xs font-extrabold uppercase tracking-wider text-amber-900 dark:text-amber-300 flex items-center gap-1.5">
                  <Clock size={14} className="text-amber-700 dark:text-amber-400" /> Código temporal para prospecto
                </span>
                <p className="text-[11px] text-amber-800/85 dark:text-amber-200/70 mt-0.5 font-medium">
                  Comparte el catálogo al por mayor con alguien que aún no es cliente. El código vence solo en la fecha elegida.
                </p>
              </div>

              {!tempClient ? (
                <>
                  <input
                    className="field"
                    placeholder="Buscar cliente por nombre o teléfono…"
                    value={tempSearch}
                    onChange={(e) => setTempSearch(e.target.value)}
                    autoFocus
                  />
                  {tempLoadingClients ? (
                    <p className="text-xs text-amber-900 dark:text-amber-200/70 text-center py-2">Cargando clientes…</p>
                  ) : tempFiltered.length === 0 ? (
                    <p className="text-xs text-amber-900 dark:text-amber-200/70 text-center py-2">
                      {tempSearch.trim() ? 'Sin coincidencias. Puedes crear el prospecto abajo.' : 'Sin clientes.'}
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-56 overflow-y-auto">
                      {tempFiltered.map((c) => {
                        const hasTemp = Boolean(tempCodeOf(c))
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => selectTempClient(c)}
                            className="w-full text-left rounded-xl border border-amber-200 dark:border-white/10 bg-white dark:bg-white/5 hover:bg-amber-100/50 dark:hover:bg-white/10 px-3 py-2 transition flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <span>
                              <span className="block text-sm font-semibold text-amber-950 dark:text-sand-100">{c.name}</span>
                              <span className="block text-[11px] text-amber-900/70 dark:text-amber-200/60">{c.phone ?? 'Sin teléfono'}</span>
                            </span>
                            {hasTemp && (
                              <span className="shrink-0 rounded-full bg-amber-600 text-white px-2 py-0.5 text-[10px] font-bold">Temporal</span>
                            )}
                          </button>
                        )
                      })}
                    </div>
                  )}

                  {!tempCreating ? (
                    <button
                      type="button"
                      onClick={() => setTempCreating(true)}
                      className="text-xs font-bold text-amber-900 dark:text-amber-300 hover:underline cursor-pointer"
                    >
                      + Crear prospecto nuevo
                    </button>
                  ) : (
                    <div className="space-y-2.5 pt-1 border-t border-amber-200 dark:border-amber-500/15">
                      <Field label="Nombre del prospecto *">
                        <input
                          className="field"
                          value={tempNewName}
                          onChange={(e) => setTempNewName(e.target.value)}
                          placeholder="Ej: Laura Martínez"
                        />
                      </Field>
                      <Field label="Teléfono (opcional)">
                        <input
                          className="field"
                          inputMode="tel"
                          value={tempNewPhone}
                          onChange={(e) => setTempNewPhone(e.target.value)}
                          placeholder="Ej: 809-555-0102"
                        />
                      </Field>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleCreateTempProspect()}
                          className="btn-primary btn-sm disabled:opacity-50"
                        >
                          Guardar prospecto y continuar
                        </button>
                        <button
                          type="button"
                          onClick={() => setTempCreating(false)}
                          className="btn-ghost btn-sm"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-amber-600 text-white px-3 py-1 text-xs font-bold">
                      Para: {tempClient.name}{tempClient.phone ? ` · ${tempClient.phone}` : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setTempClient(null)
                        setTempCode(null)
                        setTempHadPrevious(false)
                      }}
                      className="text-xs font-bold text-amber-900 dark:text-amber-300 hover:underline cursor-pointer"
                    >
                      Cambiar
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-amber-950 dark:text-amber-300">Vigencia</span>
                    {([1, 3, 7, 30] as const).map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setTempDays(d)}
                        className={`rounded-full border px-3 py-1 text-xs font-bold transition cursor-pointer ${
                          tempDays === d
                            ? 'border-amber-700 bg-amber-600 text-white shadow-sm'
                            : 'border-amber-200 dark:border-white/10 bg-white dark:bg-white/5 text-amber-950 dark:text-sand-100 hover:bg-amber-100/50'
                        }`}
                      >
                        {d === 1 ? '24 horas' : `${d} días`}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setTempTier(1)}
                      className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                        tempTier === 1
                          ? 'border-amber-700 bg-amber-600 text-white shadow-sm font-bold'
                          : 'border-amber-200 dark:border-white/10 bg-white dark:bg-white/5 text-amber-950 dark:text-sand-100 hover:bg-amber-100/50'
                      }`}
                    >
                      <span className="text-xs font-extrabold">Nivel 1: Al Mayor</span>
                      <p className="text-[10px] mt-0.5 opacity-80 leading-snug">El prospecto ve el <strong>Precio Al Mayor</strong> estándar.</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTempTier(2)}
                      className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                        tempTier === 2
                          ? 'border-amber-700 bg-amber-600 text-white shadow-sm font-bold'
                          : 'border-amber-200 dark:border-white/10 bg-white dark:bg-white/5 text-amber-950 dark:text-sand-100 hover:bg-amber-100/50'
                      }`}
                    >
                      <span className="text-xs font-extrabold">Nivel 2: Mayorista</span>
                      <p className="text-[10px] mt-0.5 opacity-80 leading-snug">El prospecto ve el segundo <strong>Precio Mayorista</strong>.</p>
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleGenerateTempCode()}
                    className="rounded-xl border border-amber-700 dark:border-amber-500/40 bg-amber-600 hover:bg-amber-700 text-white font-bold px-3.5 py-2 text-xs shadow-sm transition flex items-center gap-1.5 cursor-pointer active:scale-95 disabled:opacity-50"
                  >
                    <Wand2 size={13} className="text-amber-100 shrink-0" />
                    <span className="text-white font-bold">{tempCode ? 'Generar uno nuevo' : 'Generar código temporal'}</span>
                  </button>

                  {tempCode ? (
                    <div className="space-y-2.5 pt-1 border-t border-amber-200 dark:border-amber-500/15">
                      {tempHadPrevious && (
                        <p className="text-[11px] font-semibold text-amber-900 dark:text-amber-200">
                          El código anterior de este cliente quedó revocado.
                        </p>
                      )}
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="rounded-xl border border-amber-300 dark:border-amber-500/40 bg-white dark:bg-black/50 px-3.5 py-1.5 font-mono font-extrabold text-sm text-amber-950 dark:text-amber-300 tracking-wider shadow-sm">
                          {tempCode.code}
                        </div>
                        <span className="text-xs font-bold text-amber-900 dark:text-amber-200">
                          {new Date(tempCode.expires_at).getTime() < Date.now()
                            ? `Venció el ${fmtDate(tempCode.expires_at)}`
                            : `Vence: ${fmtDate(tempCode.expires_at)}`}
                        </span>
                        <button
                          type="button"
                          onClick={() => void copyTempLink()}
                          className="rounded-xl border border-amber-200 bg-white hover:bg-amber-100/70 text-amber-900 dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10 dark:text-sand-100 px-3 py-1.5 text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer shadow-sm"
                        >
                          <Copy size={13} /> {tempCopied ? 'Copiado' : 'Copiar link de catálogo'}
                        </button>
                        {tempClient.phone && (() => {
                          const link = `${window.location.origin}${catalogPath}?mayorista=${tempCode.code}`
                          const businessName = company?.name || 'Infinite Smells'
                          return (
                            <a
                              target="_blank"
                              rel="noopener noreferrer"
                              href={`https://wa.me/${tempClient.phone.replace(/\D/g, '')}?text=${encodeURIComponent(`Hola ${tempClient.name}, te comparto el catálogo al por mayor de ${businessName} con tu código temporal ${tempCode.code} (válido hasta ${fmtDate(tempCode.expires_at)}): ${link}`)}`}
                              className="rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 py-1.5 text-xs font-semibold transition flex items-center gap-1.5 shadow-sm"
                            >
                              <MessageCircle size={13} /> Enviar por WhatsApp
                            </a>
                          )
                        })()}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleRevokeTempCode()}
                          className="rounded-xl border border-red-200 bg-white hover:bg-red-50 text-red-700 dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10 dark:text-red-300 px-3 py-1.5 text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer shadow-sm disabled:opacity-50"
                        >
                          Revocar
                        </button>
                      </div>
                      <p className="text-[11px] font-mono text-amber-900/80 dark:text-amber-300/80 truncate font-semibold">
                        Link directo: {window.location.origin}{catalogPath}?mayorista={tempCode.code}
                      </p>
                      <p className="text-[11px] text-amber-800/85 dark:text-amber-200/70 font-medium">
                        Puedes verlo o revocarlo cuando quieras en Clientes → {tempClient.name}. Si generas uno nuevo, este deja de funcionar.
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-dashed border-amber-300 dark:border-amber-500/30 bg-white/70 dark:bg-transparent p-3 text-center text-xs text-amber-900 dark:text-amber-200/70 font-medium">
                      Sin código temporal activo. Elige la vigencia y el nivel y genera uno.
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </Modal>
      )}

    </>
  )
}
