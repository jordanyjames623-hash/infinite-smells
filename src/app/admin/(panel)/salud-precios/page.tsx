'use client'

import { useState, useMemo } from 'react'
import Link from 'next/link'
import {
  Percent,
  TrendingUp,
  AlertTriangle,
  CheckCircle2,
  Sliders,
  DollarSign,
  ArrowRight,
  Sparkles,
  RefreshCw,
  Search,
  Filter,
  Edit2,
  X,
  Check,
} from 'lucide-react'
import { useAdmin } from '@/components/admin/AdminContext'
import { useLoad, rows } from '@/components/admin/hooks'
import { money } from '@/lib/format'
import { fetchPriceHealthAction, updateProductPriceAndCostAction } from '@/actions/sales'

interface ProductPriceRow {
  id: string
  sku: string
  name: string
  brand: string
  price: number
  unit_cost?: number
}

export default function SaludPreciosPage() {
  const { supabase, storeId, toast } = useAdmin()
  const [searchTerm, setSearchTerm] = useState('')
  const [markupInput, setMarkupInput] = useState<string>('45') // Margen global objetivo
  const [filterHealth, setFilterHealth] = useState<'all' | 'critical' | 'regular' | 'healthy'>('all')

  // Margen / Markup personalizado por producto específico (en %)
  const [productMarkups, setProductMarkups] = useState<Record<string, string>>({})
  const [savingId, setSavingId] = useState<string | null>(null)

  // Modal para editar costo unitario base
  const [editCostModal, setEditCostModal] = useState<{ id: string; name: string; cost: number; price: number } | null>(null)
  const [customCostVal, setCustomCostVal] = useState<string>('')

  const targetMarkup = useMemo(() => {
    const parsed = Number(markupInput)
    return isNaN(parsed) ? 45 : parsed
  }, [markupInput])

  // Cargar productos con su costo unitario real vinculado firmemente a product_costs
  const productsLoad = useLoad(async () => {
    const res = await fetchPriceHealthAction()
    if (res.success && res.products && res.products.length > 0) {
      return res.products
    }

    // Fallback directo a Supabase
    let q = supabase.from('products').select('id, sku, name, brand, price').eq('active', true).order('name')
    const prods = await rows<ProductPriceRow>(q)

    const costRows = await rows<{ product_id: string; unit_cost: number }>(
      supabase.from('product_costs').select('product_id, unit_cost'),
    ).catch(() => [])
    const costMap = new Map((costRows || []).map((c) => [c.product_id, Number(c.unit_cost || 0)]))

    return prods.map((p) => {
      const realCost = costMap.get(p.id)
      const cost = realCost !== undefined && realCost > 0 ? realCost : (p.price ? Math.round(Number(p.price) * 0.65) : 0)
      return {
        ...p,
        unit_cost: cost,
      }
    })
  }, [storeId])

  const products = productsLoad.data ?? []

  // Cálculos de salud con margen personalizable por cada producto individual
  const enrichedProducts = useMemo(() => {
    return products.map((p) => {
      const cost = Number(p.unit_cost) || 1
      const price = Number(p.price) || 0
      const marginAmount = price - cost
      // Margen sobre precio de venta: (PVP - Costo) / PVP * 100
      const marginPct = price > 0 ? (marginAmount / price) * 100 : 0
      // Ganancia sobre costo (markup actual): (PVP - Costo) / Costo * 100
      const currentMarkupPct = cost > 0 ? (marginAmount / cost) * 100 : 0

      // Margen específico para este producto (si el usuario lo cambió individualmente, tiene prioridad sobre la regla global)
      const specificMarkupStr = productMarkups[p.id] !== undefined ? productMarkups[p.id] : markupInput
      const specificMarkup = Number(specificMarkupStr) || 0

      // Precio sugerido según el markup específico de este perfume (redondeado a RD$ 50 para precios comerciales limpios)
      const rawSuggested = cost * (1 + specificMarkup / 100)
      const suggestedPrice = Math.max(50, Math.round(rawSuggested / 50) * 50)
      const projectedProfit = suggestedPrice - cost
      const projectedMarginPct = suggestedPrice > 0 ? (projectedProfit / suggestedPrice) * 100 : 0

      let health: 'critical' | 'regular' | 'healthy' = 'healthy'
      if (marginPct < 20) health = 'critical'
      else if (marginPct < 35) health = 'regular'

      return {
        ...p,
        cost,
        price,
        marginAmount,
        marginPct,
        currentMarkupPct,
        specificMarkupStr,
        specificMarkup,
        suggestedPrice,
        projectedProfit,
        projectedMarginPct,
        health,
      }
    })
  }, [products, markupInput, productMarkups])

  // Filtrado
  const filtered = useMemo(() => {
    return enrichedProducts.filter((p) => {
      const matchesSearch =
        p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        p.brand?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        p.sku?.toLowerCase().includes(searchTerm.toLowerCase())

      if (!matchesSearch) return false
      if (filterHealth !== 'all' && p.health !== filterHealth) return false
      return true
    })
  }, [enrichedProducts, searchTerm, filterHealth])

  const criticalCount = enrichedProducts.filter((p) => p.health === 'critical').length
  const regularCount = enrichedProducts.filter((p) => p.health === 'regular').length
  const healthyCount = enrichedProducts.filter((p) => p.health === 'healthy').length

  // Actualizar precio de un producto específico
  const handleUpdatePrice = async (productId: string, newPrice: number, productName?: string, newMargin?: number) => {
    setSavingId(productId)
    try {
      const res = await updateProductPriceAndCostAction({ productId, price: newPrice })
      if (!res.success) throw new Error(res.error)

      toast(`¡Precio de ${productName || 'producto'} actualizado a ${money(newPrice)}! Margen: ${(newMargin ?? 0).toFixed(1)}%`)
      productsLoad.reload()
    } catch (e: any) {
      toast(e.message || 'Error al actualizar precio', 'err')
    } finally {
      setSavingId(null)
    }
  }

  // Guardar costo base personalizado de un producto
  const handleSaveCost = async () => {
    if (!editCostModal) return
    const costNum = Number(customCostVal)
    if (isNaN(costNum) || costNum <= 0) return toast('Escribe un costo válido', 'err')

    try {
      const res = await updateProductPriceAndCostAction({
        productId: editCostModal.id,
        cost: costNum,
      })
      if (!res.success) throw new Error(res.error)

      toast(`Costo de ${editCostModal.name} actualizado a ${money(costNum)}`)
      setEditCostModal(null)
      productsLoad.reload()
    } catch (e: any) {
      toast(e.message || 'Error al actualizar costo', 'err')
    }
  }

  // Aplicar sugeridos masivos a todos los que tienen cambios
  const handleApplyAllSuggested = async () => {
    const toUpdate = filtered.filter((p) => p.price !== p.suggestedPrice)
    if (toUpdate.length === 0) return toast('Todos los productos filtrados ya tienen su precio sugerido aplicado', 'err')

    try {
      let count = 0
      for (const p of toUpdate) {
        await updateProductPriceAndCostAction({ productId: p.id, price: p.suggestedPrice })
        count++
      }
      toast(`¡Éxito! Precios y márgenes actualizados en ${count} productos.`)
      productsLoad.reload()
    } catch (e: any) {
      toast(e.message || 'Error al actualizar precios masivos', 'err')
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-20 animate-fade-in">
      {/* CABECERA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <span className="text-xs font-mono font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
            <Percent size={14} /> Estrategia de Margen & Rentabilidad
          </span>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-sand-50 mt-1">
            Salud de Precios & Precios Automáticos
          </h1>
          <p className="text-xs sm:text-sm text-sand-200/60 mt-1">
            Monitorea el margen de ganancia real de cada fragancia. Cambia el porcentaje de ganancia de forma global o individual por producto.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleApplyAllSuggested}
            className="flex items-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-4 py-2.5 text-xs shadow-lift transition active:scale-95"
          >
            <Sparkles size={15} />
            <span>Aplicar Todos los Sugeridos</span>
          </button>
        </div>
      </div>

      {/* SEMÁFORO DE SALUD DE PRECIOS */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => setFilterHealth(filterHealth === 'critical' ? 'all' : 'critical')}
          className={`rounded-3xl border p-4 text-left backdrop-blur-xl transition ${
            filterHealth === 'critical'
              ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/40 shadow-lift ring-2 ring-rose-500/20'
              : 'border-rose-200 bg-white hover:border-rose-300 dark:border-rose-500/30 dark:bg-rose-950/15 dark:hover:border-rose-500/50 shadow-sm dark:shadow-none'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300 flex items-center gap-1">
              <AlertTriangle size={13} className="text-rose-600 dark:text-rose-400" /> Margen Crítico (&lt; 20%)
            </span>
            <span className="rounded-full bg-rose-100 text-rose-800 border border-rose-200/60 dark:bg-rose-500/20 dark:text-rose-300 dark:border-transparent px-2 py-0.5 text-[10px] font-mono font-bold">
              Alerta
            </span>
          </div>
          <p className="font-display text-2xl font-bold text-stone-900 dark:text-rose-200 mt-2 tabular-nums">
            {criticalCount} <span className="text-xs font-normal text-rose-700/60 dark:text-rose-300/60">referencias</span>
          </p>
          <span className="text-[11px] text-stone-500 dark:text-rose-300/70 mt-1 block">
            Riesgo de venta por debajo de la rentabilidad mínima
          </span>
        </button>

        <button
          type="button"
          onClick={() => setFilterHealth(filterHealth === 'regular' ? 'all' : 'regular')}
          className={`rounded-3xl border p-4 text-left backdrop-blur-xl transition ${
            filterHealth === 'regular'
              ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/40 shadow-lift ring-2 ring-amber-500/20'
              : 'border-amber-200 bg-white hover:border-amber-300 dark:border-amber-500/30 dark:bg-amber-950/15 dark:hover:border-amber-500/50 shadow-sm dark:shadow-none'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300 flex items-center gap-1">
              <Sliders size={13} className="text-amber-600 dark:text-amber-400" /> Margen Regular (20% - 35%)
            </span>
            <span className="rounded-full bg-amber-100 text-amber-800 border border-amber-200/60 dark:bg-amber-500/20 dark:text-amber-300 dark:border-transparent px-2 py-0.5 text-[10px] font-mono font-bold">
              Revisar
            </span>
          </div>
          <p className="font-display text-2xl font-bold text-stone-900 dark:text-amber-200 mt-2 tabular-nums">
            {regularCount} <span className="text-xs font-normal text-amber-700/60 dark:text-amber-300/60">referencias</span>
          </p>
          <span className="text-[11px] text-stone-500 dark:text-amber-300/70 mt-1 block">
            Margen operativo medio, apto para promociones
          </span>
        </button>

        <button
          type="button"
          onClick={() => setFilterHealth(filterHealth === 'healthy' ? 'all' : 'healthy')}
          className={`rounded-3xl border p-4 text-left backdrop-blur-xl transition ${
            filterHealth === 'healthy'
              ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 shadow-lift ring-2 ring-emerald-500/20'
              : 'border-emerald-200 bg-white hover:border-emerald-300 dark:border-emerald-500/30 dark:bg-emerald-950/15 dark:hover:border-emerald-500/50 shadow-sm dark:shadow-none'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300 flex items-center gap-1">
              <CheckCircle2 size={13} className="text-emerald-600 dark:text-emerald-400" /> Margen Óptimo (&gt; 35%)
            </span>
            <span className="rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200/60 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-transparent px-2 py-0.5 text-[10px] font-mono font-bold">
              Saludable
            </span>
          </div>
          <p className="font-display text-2xl font-bold text-stone-900 dark:text-emerald-200 mt-2 tabular-nums">
            {healthyCount} <span className="text-xs font-normal text-emerald-700/60 dark:text-emerald-300/60">referencias</span>
          </p>
          <span className="text-[11px] text-stone-500 dark:text-emerald-300/70 mt-1 block">
            Alta rentabilidad y cobertura de costos operativos
          </span>
        </button>
      </div>

      {/* CONFIGURADOR GLOBAL DE MARKUP */}
      <div className="rounded-3xl border border-black/10 bg-white dark:border-white/10 dark:bg-white/[0.03] p-5 backdrop-blur-xl flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-sm dark:shadow-none">
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 shrink-0">
            <Sliders size={20} />
          </div>
          <div>
            <h3 className="font-display text-sm font-bold text-stone-900 dark:text-sand-50">Regla de Ganancia / Markup General</h3>
            <p className="text-xs text-stone-500 dark:text-sand-200/60">
              Aplica un porcentaje base sobre el costo. También puedes cambiar el margen de cualquier perfume individualmente en la tabla.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1">
            {[30, 45, 50, 55, 65, 75, 100].map((pct) => (
              <button
                key={pct}
                type="button"
                onClick={() => setMarkupInput(String(pct))}
                className={`rounded-xl px-2.5 py-1 text-xs font-mono font-bold transition ${
                  targetMarkup === pct
                    ? 'bg-emerald-600 text-white shadow-sm font-extrabold'
                    : 'border border-stone-200 bg-stone-100/90 text-stone-700 hover:bg-stone-200 dark:border-white/10 dark:bg-white/[0.04] dark:text-sand-200/70 dark:hover:text-white'
                }`}
              >
                +{pct}%
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 rounded-xl border border-emerald-600/30 bg-emerald-50/90 px-3 py-1.5 font-mono text-xs font-bold text-emerald-950 dark:border-white/15 dark:bg-black/60 dark:text-emerald-300 shadow-sm dark:shadow-inner">
            <span className="text-emerald-900/80 dark:text-sand-200/50 text-[11px] font-semibold">Markup general:</span>
            <input
              type="text"
              inputMode="numeric"
              value={markupInput}
              onChange={(e) => {
                const val = e.target.value.replace(/[^\d]/g, '')
                setMarkupInput(val)
              }}
              placeholder="45"
              className="w-12 bg-transparent text-center font-extrabold text-emerald-950 dark:text-emerald-300 text-sm outline-none"
            />
            <span className="text-emerald-700 dark:text-emerald-400 font-bold">%</span>
          </div>
        </div>
      </div>

      {/* BUSCADOR Y TABLA */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sand-200/40" />
            <input
              type="text"
              placeholder="Buscar por perfume, marca o SKU..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full rounded-2xl border border-white/10 bg-white/[0.03] pl-10 pr-4 py-2.5 text-xs text-sand-50 outline-none focus:border-white/20"
            />
          </div>

          {filterHealth !== 'all' && (
            <button
              type="button"
              onClick={() => setFilterHealth('all')}
              className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-sand-200 hover:text-white"
            >
              Limpiar filtro
            </button>
          )}
        </div>

        <div className="overflow-x-auto rounded-3xl border border-black/10 bg-white dark:border-white/10 dark:bg-white/[0.02] shadow-sm dark:shadow-lift">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-black/10 bg-stone-50/80 text-stone-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-sand-200/60 font-bold">
              <tr>
                <th className="p-3.5">Perfume & Marca</th>
                <th className="p-3.5">Costo Base</th>
                <th className="p-3.5">PVP Actual</th>
                <th className="p-3.5">Margen Actual</th>
                <th className="p-3.5">Margen Deseado para este Perfume</th>
                <th className="p-3.5">Nuevo Precio</th>
                <th className="p-3.5 text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {filtered.map((p) => {
                const isSaving = savingId === p.id
                const isUpToDate = p.price === p.suggestedPrice

                return (
                  <tr key={p.id} className="hover:bg-white/[0.02] transition">
                    {/* 1. Perfume */}
                    <td className="p-3.5">
                      <span className="font-bold text-sand-50 block">{p.name}</span>
                      <span className="text-[10px] text-sand-200/50 uppercase">
                        {p.brand} · {p.sku}
                      </span>
                    </td>

                    {/* 2. Costo Unitario */}
                    <td className="p-3.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditCostModal({ id: p.id, name: p.name, cost: p.cost, price: p.price })
                          setCustomCostVal(String(p.cost))
                        }}
                        className="group flex items-center gap-1.5 font-mono text-sand-200/80 hover:text-emerald-300 transition text-left"
                        title="Toca para editar costo de adquisición"
                      >
                        <span className="font-semibold underline decoration-white/20 underline-offset-4 group-hover:decoration-emerald-400">
                          {money(p.cost)}
                        </span>
                        <Edit2 size={11} className="opacity-0 group-hover:opacity-100 transition text-emerald-400" />
                      </button>
                    </td>

                    {/* 3. PVP Actual */}
                    <td className="p-3.5 font-mono font-bold text-sand-100">
                      {money(p.price)}
                    </td>

                    {/* 4. Margen Real Actual */}
                    <td className="p-3.5">
                      <div className="space-y-0.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono font-bold text-[10px] ${
                            p.health === 'critical'
                              ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                              : p.health === 'regular'
                              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                              : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                          }`}
                        >
                          {p.marginPct.toFixed(1)}%
                        </span>
                        <span className="text-[10px] text-sand-200/40 block font-mono">
                          +{money(p.marginAmount)} netos
                        </span>
                      </div>
                    </td>

                    {/* 5. Margen Deseado para este producto (Interactivo por fila) */}
                    <td className="p-3.5">
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-1.5">
                          <div className="flex items-center gap-1 rounded-lg border border-stone-300 bg-stone-50/90 dark:border-white/15 dark:bg-black/40 px-2 py-1 font-mono text-xs shadow-inner">
                            <span className="text-[10px] text-stone-500 dark:text-sand-200/50 font-bold">+</span>
                            <input
                              type="number"
                              min="0"
                              max="1000"
                              value={p.specificMarkupStr}
                              onChange={(e) => {
                                const val = e.target.value
                                setProductMarkups((prev) => ({ ...prev, [p.id]: val }))
                              }}
                              className="w-10 bg-transparent text-center font-bold text-emerald-800 dark:text-emerald-300 outline-none text-xs"
                            />
                            <span className="text-emerald-700 dark:text-emerald-400 font-bold">%</span>
                          </div>

                          {/* Presets rápidos por fila */}
                          <div className="hidden sm:flex items-center gap-1">
                            {[30, 45, 55, 75, 100].map((quickPct) => (
                              <button
                                key={quickPct}
                                type="button"
                                onClick={() =>
                                  setProductMarkups((prev) => ({ ...prev, [p.id]: String(quickPct) }))
                                }
                                className={`px-1.5 py-0.5 rounded text-[10px] font-mono transition border ${
                                  p.specificMarkup === quickPct
                                    ? 'bg-emerald-600 text-white border-emerald-600 font-bold shadow-sm'
                                    : 'border-stone-200 bg-stone-100/80 text-stone-700 hover:bg-stone-200 dark:border-white/10 dark:bg-white/[0.02] dark:text-sand-200/50 dark:hover:text-white'
                                }`}
                              >
                                {quickPct}%
                              </button>
                            ))}
                          </div>
                        </div>

                        <span className="text-[10px] text-stone-500 dark:text-sand-200/50 block font-mono">
                          Margen proyectado: <strong className="text-emerald-700 dark:text-emerald-300 font-bold">{p.projectedMarginPct.toFixed(1)}%</strong> (+{money(p.projectedProfit)})
                        </span>
                      </div>
                    </td>

                    {/* 6. Nuevo Precio Sugerido */}
                    <td className="p-3.5 font-mono font-extrabold text-emerald-300 text-sm">
                      {money(p.suggestedPrice)}
                    </td>

                    {/* 7. Botón de Acción individual */}
                    <td className="p-3.5 text-right">
                      {isUpToDate ? (
                        <span className="inline-flex items-center gap-1 rounded-xl bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-sand-200/50 border border-white/5">
                          <Check size={12} className="text-emerald-400" /> Al día
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => handleUpdatePrice(p.id, p.suggestedPrice, p.name, p.projectedMarginPct)}
                          className="rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 font-bold text-[11px] shadow transition active:scale-95 disabled:opacity-50"
                        >
                          {isSaving ? 'Guardando…' : `Aplicar (+${p.specificMarkup}%)`}
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL PARA EDITAR COSTO BASE DEL PERFUME */}
      {editCostModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-sm rounded-3xl border border-white/15 bg-[#0e1711] p-6 shadow-2xl text-sand-50 space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <span className="text-[10px] font-mono font-bold text-emerald-400 uppercase">
                  Costo de Adquisición
                </span>
                <h3 className="font-display text-base font-bold">{editCostModal.name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setEditCostModal(null)}
                className="grid h-7 w-7 place-items-center rounded-full text-sand-200 hover:bg-white/10"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="text-sand-200/70 block mb-1">Costo Unitario de Compra (RD$)</label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={customCostVal}
                  onChange={(e) => setCustomCostVal(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2.5 font-mono text-sm font-bold text-emerald-300 outline-none"
                  placeholder="Ej. 1850"
                  autoFocus
                />
              </div>

              <p className="text-[11px] text-sand-200/60 leading-relaxed">
                Este costo queda registrado de forma permanente en la tabla de costos de producto para que el margen responda fielmente a tus aumentos de precio.
              </p>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditCostModal(null)}
                  className="w-1/2 rounded-xl py-2 font-semibold text-sand-200 hover:bg-white/10"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleSaveCost}
                  className="w-1/2 rounded-xl bg-emerald-600 hover:bg-emerald-500 py-2 font-bold text-white shadow active:scale-95"
                >
                  Guardar Costo
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
