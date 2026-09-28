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
} from 'lucide-react'
import { useAdmin } from '@/components/admin/AdminContext'
import { useLoad, rows } from '@/components/admin/hooks'
import { money } from '@/lib/format'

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
  const [markupInput, setMarkupInput] = useState<string>('45') // Margen objetivo en texto para permitir edición fluida
  const [filterHealth, setFilterHealth] = useState<'all' | 'critical' | 'regular' | 'healthy'>('all')

  const targetMarkup = useMemo(() => {
    const parsed = Number(markupInput)
    return isNaN(parsed) ? 45 : parsed
  }, [markupInput])

  // Cargar productos con su inventario/costo
  const productsLoad = useLoad(async () => {
    let q = supabase.from('products').select('id, sku, name, brand, price').eq('active', true).order('name')
    const prods = await rows<ProductPriceRow>(q)

    let invQ = supabase.from('inventory').select('product_id, unit_cost')
    if (storeId) invQ = invQ.eq('store_id', storeId)
    const invData = await rows<{ product_id: string; unit_cost: number }>(invQ).catch(() => [])

    const costMap = new Map(invData.map((i) => [i.product_id, Number(i.unit_cost || 0)]))

    return prods.map((p) => {
      const cost = costMap.get(p.id) || (p.price ? Math.round(p.price * 0.65) : 0)
      return {
        ...p,
        unit_cost: cost,
      }
    })
  }, [storeId])

  const products = productsLoad.data ?? []

  // Cálculos de salud
  const enrichedProducts = useMemo(() => {
    return products.map((p) => {
      const cost = p.unit_cost || 1
      const price = p.price || 0
      const marginAmount = price - cost
      const marginPct = price > 0 ? (marginAmount / price) * 100 : 0

      // Precio sugerido según el markup objetivo (Costo * (1 + targetMarkup/100))
      // Redondeado a los RD$ 50 más cercanos
      const rawSuggested = cost * (1 + targetMarkup / 100)
      const suggestedPrice = Math.max(50, Math.round(rawSuggested / 50) * 50)

      let health: 'critical' | 'regular' | 'healthy' = 'healthy'
      if (marginPct < 20) health = 'critical'
      else if (marginPct < 35) health = 'regular'

      return {
        ...p,
        marginAmount,
        marginPct,
        suggestedPrice,
        health,
      }
    })
  }, [products, targetMarkup])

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

  const handleUpdatePrice = async (productId: string, newPrice: number) => {
    try {
      const { error } = await supabase.from('products').update({ price: newPrice }).eq('id', productId)
      if (error) throw error
      toast(`Precio actualizado a ${money(newPrice)}`)
      productsLoad.reload()
    } catch (e: any) {
      toast(e.message || 'Error al actualizar precio', 'err')
    }
  }

  const handleApplyAllSuggested = async () => {
    const toUpdate = enrichedProducts.filter((p) => p.health === 'critical')
    if (toUpdate.length === 0) return toast('No hay productos críticos para actualizar', 'err')

    try {
      for (const p of toUpdate) {
        await supabase.from('products').update({ price: p.suggestedPrice }).eq('id', p.id)
      }
      toast(`¡Éxito! Precios actualizados en ${toUpdate.length} productos críticos.`)
      productsLoad.reload()
    } catch (e: any) {
      toast(e.message || 'Error al actualizar precios', 'err')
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
            Monitorea el margen de ganancia de cada fragancia y aplica reglas de markup automáticas para evitar pérdidas.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleApplyAllSuggested}
            className="flex items-center gap-2 rounded-2xl bg-amber-500 hover:bg-amber-400 text-black font-bold px-4 py-2.5 text-xs shadow transition active:scale-95"
          >
            <Sparkles size={15} />
            <span>Corregir Críticos ({criticalCount})</span>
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
              ? 'border-rose-500 bg-rose-950/40 shadow-lift'
              : 'border-rose-500/30 bg-rose-950/15 hover:border-rose-500/50'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-rose-300 flex items-center gap-1">
              <AlertTriangle size={13} /> Margen Crítico (&lt; 20%)
            </span>
            <span className="rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-mono font-bold text-rose-300">
              Alerta
            </span>
          </div>
          <p className="font-display text-2xl font-bold text-rose-200 mt-2 tabular-nums">
            {criticalCount} <span className="text-xs font-normal text-rose-300/60">referencias</span>
          </p>
          <span className="text-[11px] text-rose-300/70 mt-1 block">
            Riesgo de venta por debajo de la rentabilidad mínima
          </span>
        </button>

        <button
          type="button"
          onClick={() => setFilterHealth(filterHealth === 'regular' ? 'all' : 'regular')}
          className={`rounded-3xl border p-4 text-left backdrop-blur-xl transition ${
            filterHealth === 'regular'
              ? 'border-amber-500 bg-amber-950/40 shadow-lift'
              : 'border-amber-500/30 bg-amber-950/15 hover:border-amber-500/50'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1">
              <Sliders size={13} /> Margen Regular (20% - 35%)
            </span>
            <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-mono font-bold text-amber-300">
              Revisar
            </span>
          </div>
          <p className="font-display text-2xl font-bold text-amber-200 mt-2 tabular-nums">
            {regularCount} <span className="text-xs font-normal text-amber-300/60">referencias</span>
          </p>
          <span className="text-[11px] text-amber-300/70 mt-1 block">
            Margen operativo medio, apto para promociones
          </span>
        </button>

        <button
          type="button"
          onClick={() => setFilterHealth(filterHealth === 'healthy' ? 'all' : 'healthy')}
          className={`rounded-3xl border p-4 text-left backdrop-blur-xl transition ${
            filterHealth === 'healthy'
              ? 'border-emerald-500 bg-emerald-950/40 shadow-lift'
              : 'border-emerald-500/30 bg-emerald-950/15 hover:border-emerald-500/50'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1">
              <CheckCircle2 size={13} /> Margen Óptimo (&gt; 35%)
            </span>
            <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-mono font-bold text-emerald-300">
              Saludable
            </span>
          </div>
          <p className="font-display text-2xl font-bold text-emerald-200 mt-2 tabular-nums">
            {healthyCount} <span className="text-xs font-normal text-emerald-300/60">referencias</span>
          </p>
          <span className="text-[11px] text-emerald-300/70 mt-1 block">
            Alta rentabilidad y cobertura de costos operativos
          </span>
        </button>
      </div>

      {/* CONFIGURADOR DE PRECIOS AUTOMÁTICOS: ENTRADA FLUIDA Y BOTONES RÁPIDOS */}
      <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-xl flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-2xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shrink-0">
            <Sliders size={20} />
          </div>
          <div>
            <h3 className="font-display text-sm font-bold text-sand-50">Regla de Markup Objetivo</h3>
            <p className="text-xs text-sand-200/60">
              Calcula precios automáticamente sobre el costo de adquisición (redondeado a RD$ 50).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1">
            {[30, 45, 55, 65, 75, 100].map((pct) => (
              <button
                key={pct}
                type="button"
                onClick={() => setMarkupInput(String(pct))}
                className={`rounded-xl px-2.5 py-1 text-xs font-mono font-bold transition ${
                  targetMarkup === pct
                    ? 'bg-emerald-500 !text-black shadow'
                    : 'bg-white/[0.04] text-sand-200/70 hover:text-white border border-white/10'
                }`}
              >
                +{pct}%
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-black/60 px-3 py-1.5 font-mono text-xs font-bold text-emerald-300 shadow-inner">
            <span className="text-sand-200/50 text-[11px]">Markup:</span>
            <input
              type="text"
              inputMode="numeric"
              value={markupInput}
              onChange={(e) => {
                const val = e.target.value.replace(/[^\d]/g, '')
                setMarkupInput(val)
              }}
              placeholder="45"
              className="w-12 bg-transparent text-center font-bold text-emerald-300 text-sm outline-none"
            />
            <span className="text-emerald-400">%</span>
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

        <div className="overflow-x-auto rounded-3xl border border-white/10 bg-white/[0.02]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/10 bg-white/[0.03] text-sand-200/60">
              <tr>
                <th className="p-3.5">Perfume & Marca</th>
                <th className="p-3.5">Costo Unit.</th>
                <th className="p-3.5">PVP Actual</th>
                <th className="p-3.5">Margen %</th>
                <th className="p-3.5">Precio Sugerido (+{targetMarkup}%)</th>
                <th className="p-3.5 text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {filtered.map((p) => (
                <tr key={p.id} className="hover:bg-white/[0.02] transition">
                  <td className="p-3.5">
                    <span className="font-bold text-sand-50 block">{p.name}</span>
                    <span className="text-[10px] text-sand-200/50 uppercase">{p.brand} · {p.sku}</span>
                  </td>
                  <td className="p-3.5 font-mono text-sand-200/80">{money(p.unit_cost || 0)}</td>
                  <td className="p-3.5 font-mono font-bold text-sand-100">{money(p.price)}</td>
                  <td className="p-3.5">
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
                  </td>
                  <td className="p-3.5 font-mono font-extrabold text-emerald-300">
                    {money(p.suggestedPrice)}
                  </td>
                  <td className="p-3.5 text-right">
                    {p.price !== p.suggestedPrice && (
                      <button
                        type="button"
                        onClick={() => handleUpdatePrice(p.id, p.suggestedPrice)}
                        className="rounded-xl bg-white/[0.08] hover:bg-emerald-600 hover:text-white px-3 py-1.5 font-bold text-[11px] text-sand-100 transition active:scale-95"
                      >
                        Aplicar sugerido
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
