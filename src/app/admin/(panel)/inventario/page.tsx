'use client'

import { AlertTriangle, Check, Copy, DollarSign, ExternalLink, MessageCircle, Package, Percent, Share2, TrendingUp } from 'lucide-react'
import { useMemo, useState } from 'react'
import { BRAND, SITE_URL } from '@/lib/config'
import { useAdmin } from '@/components/admin/AdminContext'
import { Badge, Field, Loading, Modal, PageTitle, Stat, th, td } from '@/components/admin/ui'
import { errMsg, rows, run, useLoad } from '@/components/admin/hooks'
import { fmtDate, money } from '@/lib/format'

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

const REASON: Record<string, string> = {
  sale: 'Venta',
  restock: 'Reposición',
  adjustment: 'Ajuste',
  order_cancel: 'Pedido cancelado',
}

export default function InventarioPage() {
  const [share, setShare] = useState(false)
  const [copied, setCopied] = useState(false)
  const catalogUrl = typeof window !== "undefined" ? `${window.location.origin}/catalogo` : (SITE_URL ? `${SITE_URL}/catalogo` : "/catalogo")
  const shareText = `¡Descubre nuestro catálogo de perfumes! ${typeof BRAND === "string" ? BRAND : "Infinite Smells"}: ${catalogUrl}`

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

  const { supabase, isManager, storeId, myStores, toast } = useAdmin()
  const [q, setQ] = useState('')
  const [filterType, setFilterType] = useState<'all' | 'bottles' | 'decants'>('all')
  const [dlg, setDlg] = useState<{ product: Row; mode: 'restock' | 'adjustment' } | null>(null)
  const [qty, setQty] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  const data = useLoad(async () => {
    if (!storeId) return { products: [], inv: [], costs: [], moves: [] }
    const [products, inv, costs, moves] = await Promise.all([
      rows<Row>(supabase.from('products').select('id,name,sku,price,active').order('name')),
      rows<{ product_id: string; quantity: number }>(supabase.from('inventory').select('product_id,quantity').eq('store_id', storeId)),
      isManager ? rows<{ product_id: string; unit_cost: number }>(supabase.from('product_costs').select('*')) : Promise.resolve([]),
      isManager
        ? rows<Move>(supabase.from('inventory_movements').select('*').eq('store_id', storeId).order('created_at', { ascending: false }).limit(25))
        : Promise.resolve([]),
    ])
    return { products, inv, costs, moves }
  }, [storeId, isManager])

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
    if (!delta) return toast('Escribe una cantidad', 'err')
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
          <button
            type="button"
            onClick={() => setShare(true)}
            className="btn-ghost btn-sm inline-flex items-center gap-2"
          >
            <Share2 size={15} />
            <span>Compartir catálogo</span>
          </button>
        }
      />

      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {/* 1. Valor del Inventario */}
        <div className="rounded-3xl border border-emerald-500/25 bg-emerald-950/20 p-5 backdrop-blur-xl">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300/80 flex items-center gap-1.5">
              <DollarSign size={14} className="text-emerald-400" />
              Valor Inventario
            </span>
            <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-mono font-bold text-emerald-300">
              Costo
            </span>
          </div>
          <p className="font-display text-3xl font-extrabold tracking-tight text-emerald-100 mt-2 tabular-nums">
            {money(totalCost)}
          </p>
          <span className="text-xs text-emerald-300/60 mt-1 block">
            PVP est. {money(totalValue)}
          </span>
        </div>

        {/* 2. Unidades Disponibles */}
        <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-xl">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-sand-200/60 flex items-center gap-1.5">
              <Package size={14} className="text-sand-200/70" />
              Unidades Disponibles
            </span>
            <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-mono font-bold text-sand-200">
              Frascos
            </span>
          </div>
          <p className="font-display text-3xl font-extrabold tracking-tight text-sand-50 mt-2 tabular-nums">
            {units.toLocaleString()} <span className="text-base font-normal text-sand-200/50">uds</span>
          </p>
          <div className="flex items-center justify-between text-xs text-sand-200/60 mt-1">
            <span>En {activeProductsCount} referencias de frascos</span>
            {decantUnits > 0 && (
              <span className="text-[10px] text-emerald-400/80 font-mono font-bold" title="Unidades de decants preparadas">
                +{decantUnits} decants
              </span>
            )}
          </div>
        </div>

        {/* 3. Nivel Bajo */}
        <div className="rounded-3xl border border-amber-500/25 bg-amber-950/15 p-5 backdrop-blur-xl">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300/80 flex items-center gap-1.5">
              <AlertTriangle size={14} className="text-amber-400" />
              Nivel Bajo
            </span>
            <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-mono font-bold text-amber-300">
              Reorden
            </span>
          </div>
          <p className="font-display text-3xl font-extrabold tracking-tight text-amber-100 mt-2 tabular-nums">
            {lowStockCount} <span className="text-base font-normal text-amber-200/50">ref.</span>
          </p>
          <span className="text-xs text-amber-300/60 mt-1 block">
            Stock crítico (≤ 3 unidades)
          </span>
        </div>

        {/* 4. Ganancia en Mercancía */}
        <div className="rounded-3xl border border-emerald-500/20 bg-emerald-950/15 p-5 backdrop-blur-xl">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300/80 flex items-center gap-1.5">
              <TrendingUp size={14} className="text-emerald-400" />
              Ganancia en Mercancía
            </span>
            <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-mono font-bold text-emerald-300">
              {avgMargin.toFixed(1)}% margen
            </span>
          </div>
          <p className="font-display text-3xl font-extrabold tracking-tight text-emerald-200 mt-2 tabular-nums">
            {money(totalProfit)}
          </p>
          <div className="text-xs text-emerald-300/70 mt-1 flex flex-wrap items-center gap-x-2">
            <span>Total costo: <strong className="text-sand-100 font-mono">{money(totalCost)}</strong></span>
            <span>•</span>
            <span>Ganancia: <strong className="text-emerald-300 font-mono">+{money(totalProfit)}</strong></span>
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
        <div className="flex items-center gap-1.5 self-start sm:self-auto bg-white/[0.04] p-1 rounded-2xl border border-white/10 text-xs">
          <button
            type="button"
            onClick={() => setFilterType('all')}
            className={`px-3 py-1.5 rounded-xl font-bold transition cursor-pointer ${
              filterType === 'all'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-sand-200/60 hover:text-sand-50'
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
                : 'text-sand-200/60 hover:text-sand-50'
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
                : 'text-sand-200/60 hover:text-sand-50'
            }`}
          >
            Decants ({decantProds.length})
          </button>
        </div>
      </div>

      {data.loading && !data.data ? (
        <Loading error={data.error} />
      ) : (
        <div className="card overflow-x-auto">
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
              hint={`Existencia actual: ${stock.get(dlg.product.id) ?? 0}`}
            >
              <input className="field" type="number" step="1" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} autoFocus />
            </Field>
            <Field label="Nota (opcional)">
              <input className="field" value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
          </div>
        </Modal>
      )}
      {share && (
        <Modal
          title="Compartir catálogo"
          onClose={() => setShare(false)}
          footer={
            <div className="flex items-center gap-2">
              <a
                href={catalogUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-ghost btn-sm inline-flex items-center gap-1.5"
              >
                <ExternalLink size={14} /> Abrir tienda
              </a>
              <button type="button" className="btn-ghost btn-sm" onClick={() => setShare(false)}>
                Cerrar
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            <p className="text-sm text-black/55">
              Comparte este enlace con tus clientes para que vean las existencias y precios actualizados en tiempo real.
            </p>
            <div className="flex gap-2">
              <input
                readOnly
                value={catalogUrl}
                onFocus={(e) => e.target.select()}
                className="field !py-2.5 text-sm flex-1"
              />
              <button type="button" onClick={copyLink} className="btn-ghost btn-sm shrink-0">
                {copied ? (
                  <span className="inline-flex items-center gap-1">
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
              className="btn-primary w-full inline-flex items-center justify-center gap-2 text-center"
              href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <MessageCircle size={16} /> Compartir por WhatsApp
            </a>
          </div>
        </Modal>
      )}

    </>
  )
}
