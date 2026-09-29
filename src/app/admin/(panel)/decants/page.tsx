'use client'

import { useState, useMemo, useEffect } from 'react'
import Link from 'next/link'
import {
  Pipette,
  Package,
  Plus,
  ArrowRight,
  TrendingUp,
  Percent,
  Sparkles,
  Droplet,
  AlertTriangle,
  CheckCircle2,
  Sliders,
  DollarSign,
  Calculator,
  Search,
  X,
  Trash2,
  PackageMinus,
} from 'lucide-react'
import { useAdmin } from '@/components/admin/AdminContext'
import { useLoad, rows } from '@/components/admin/hooks'
import { money } from '@/lib/format'
import { fetchDecantsCatalogAction, openMotherBottleAction } from '@/actions/sales'
import {
  fetchMotherBottlesAction,
  saveMotherBottleAction,
  updateBottleRemainingMlAction,
  deleteMotherBottleAction,
  type MotherBottle,
} from '@/actions/decants'

export default function DecantsPage() {
  const { supabase, storeId, stores, toast } = useAdmin()

  // Frascos madre persistidos en Supabase (compartidos en tiempo real con el catálogo público)
  const [bottles, setBottles] = useState<MotherBottle[]>([])
  const [loadingBottles, setLoadingBottles] = useState(true)

  const reloadBottles = async () => {
    const res = await fetchMotherBottlesAction()
    if (res.success && res.bottles) {
      setBottles(res.bottles)
    }
    setLoadingBottles(false)
  }

  useEffect(() => {
    reloadBottles()
  }, [])

  // Cargar catálogo de productos activos con su inventario real vinculado
  const productsLoad = useLoad(async () => {
    const res = await fetchDecantsCatalogAction({ storeId })
    if (res.success && res.products && res.products.length > 0) {
      return res.products
    }

    // Fallback de contingencia directo a Supabase (usando columna quantity y product_costs)
    let q = supabase.from('products').select('id, sku, name, brand, price').eq('active', true).order('name')
    const prods = await rows<{ id: string; sku: string; name: string; brand: string; price: number }>(q)

    let invQ = supabase.from('inventory').select('product_id, quantity')
    if (storeId) invQ = invQ.eq('store_id', storeId)
    const inv = await rows<{ product_id: string; quantity: number }>(invQ).catch(() => [])

    const invMap = new Map(inv.map((i) => [i.product_id, Number(i.quantity || 0)]))
    const costs = await rows<{ product_id: string; unit_cost: number }>(
      supabase.from('product_costs').select('product_id, unit_cost'),
    ).catch(() => [])
    const costMap = new Map(costs.map((c) => [c.product_id, Number(c.unit_cost || 0)]))

    return prods.map((p) => {
      const stock = invMap.get(p.id) ?? 0
      const cost = costMap.get(p.id) || Math.round(Number(p.price || 0) * 0.65)
      return {
        ...p,
        stock,
        globalStock: stock,
        cost,
      }
    })
  }, [storeId])

  const products = productsLoad.data ?? []

  // Modal para abrir nuevo frasco madre
  const [showAddModal, setShowAddModal] = useState(false)
  const [selectedProductId, setSelectedProductId] = useState('')
  const selectedProduct = products.find((x) => x.id === selectedProductId)
  const [bottleVolume, setBottleVolume] = useState<number>(100)
  const [price5ml, setPrice5ml] = useState<string>('')
  const [price10ml, setPrice10ml] = useState<string>('')
  const [customCost, setCustomCost] = useState<string>('')

  // Modal para decantar mililitros
  const [decantingBottle, setDecantingBottle] = useState<MotherBottle | null>(null)
  const [mlToDecant, setMlToDecant] = useState<number>(10)

  // Calculadora interactiva
  const [calcSelectedId, setCalcSelectedId] = useState<string>('')
  const [calcDecantSize, setCalcDecantSize] = useState<number>(5)
  const [vialAtomizerCost, setVialAtomizerCost] = useState<number>(45) // Frasco de vidrio + atomizador

  // Al seleccionar producto en el modal de agregar
  const handleSelectProductForBottle = (prodId: string) => {
    setSelectedProductId(prodId)
    const p = products.find((x) => x.id === prodId)
    if (p) {
      setCustomCost(String(p.cost || Math.round(p.price * 0.65)))
      // Sugerir precios de decants proporcionales
      const est5ml = Math.round((p.price * 0.12) / 25) * 25
      const est10ml = Math.round((p.price * 0.22) / 25) * 25
      setPrice5ml(String(Math.max(350, est5ml)))
      setPrice10ml(String(Math.max(650, est10ml)))
    }
  }

  // Abrir frasco madre y DESCONTAR 1 UNIDAD DEL STOCK EN INVENTARIO
  const handleOpenBottleFromCatalog = async (e: React.FormEvent) => {
    e.preventDefault()
    const product = products.find((p) => p.id === selectedProductId)
    if (!product) return toast('Selecciona un perfume del catálogo', 'err')

    const cost = Number(customCost) || product.cost || 2000
    const p5 = Number(price5ml) || 450
    const p10 = Number(price10ml) || 850

    try {
      // 1. Abrir frasco madre, descontar 1 unidad en servidor y registrar decants en el catálogo
      const res = await saveMotherBottleAction({
        storeId: storeId || undefined,
        productId: product.id,
        name: product.name,
        brand: product.brand,
        bottleVolumeMl: bottleVolume,
        bottleCost: cost,
        price5ml: p5,
        price10ml: p10,
      })

      if (!res.success) {
        throw new Error(res.error || 'No se pudo abrir el frasco de decants')
      }

      // 2. Descontar 1 unidad física del inventario mediante RPC del cliente autenticado
      const effectiveStoreId = res.storeId || storeId || (stores && stores.length > 0 ? stores[0].id : '')
      if (effectiveStoreId) {
        try {
          await supabase.rpc('adjust_inventory', {
            p_product: product.id,
            p_store: effectiveStoreId,
            p_delta: -1,
            p_reason: 'adjustment',
            p_note: `Apertura Frasco Matriz Decants (${bottleVolume}ml): ${product.name}`,
          })
        } catch (clientRpcErr) {
          console.warn('Aviso: RPC cliente en apertura:', clientRpcErr)
        }
      }

      if (res.bottles) setBottles(res.bottles)
      setShowAddModal(false)
      setSelectedProductId('')
      toast(res.message || `¡Frasco de ${product.name} abierto! Se descontó 1 unidad de stock y los decants están listos en el catálogo.`)
      productsLoad.reload()
    } catch (err: any) {
      toast(err.message || 'Error al abrir frasco', 'err')
    }
  }

  // Descontar manualmente 1 frasco de inventario para frascos ya abiertos
  const handleDiscountExistingBottle = async (b: MotherBottle) => {
    try {
      if (!window.confirm(`¿Confirmas descontar 1 unidad física de "${b.name}" del inventario físico para este frasco de decants?`)) {
        return
      }

      let discounted = false

      // 1. Resolver el ID real del producto matriz desde el catálogo cargado o por nombre
      const matchedProd = products.find(
        (p) => p.id === b.productId || p.name.trim().toLowerCase() === b.name.trim().toLowerCase(),
      )
      const targetProductId = matchedProd?.id || b.productId

      // 2. Determinar la sucursal y la fila de inventario buscando en Supabase cliente
      let targetStore = storeId || (stores && stores.length > 0 ? stores[0].id : '')
      let targetInvId: string | null = null
      let curQty = 1

      try {
        const { data: localInv } = await supabase
          .from('inventory')
          .select('id, store_id, quantity')
          .eq('product_id', targetProductId)
          .gt('quantity', 0)
          .order('quantity', { ascending: false })
          .limit(1)

        if (localInv && localInv.length > 0) {
          targetStore = localInv[0].store_id
          targetInvId = localInv[0].id
          curQty = Number(localInv[0].quantity || 1)
        }
      } catch (err) {
        console.warn('Aviso buscando stock local:', err)
      }

      // 3. Intentar RPC oficial adjust_inventory con el cliente autenticado
      if (targetStore && targetProductId) {
        try {
          const { error: rpcErr } = await supabase.rpc('adjust_inventory', {
            p_product: targetProductId,
            p_store: targetStore,
            p_delta: -1,
            p_reason: 'adjustment',
            p_note: `Apertura Frasco Matriz Decants (${b.bottleVolumeMl}ml): ${b.name}`,
          })
          if (!rpcErr) {
            discounted = true
          } else {
            console.warn('adjust_inventory cliente arrojó:', rpcErr)
          }
        } catch (e) {
          console.warn('adjust_inventory exception:', e)
        }
      }

      // 4. Si el RPC falló pero encontramos la fila en inventory, actualizar directamente desde cliente
      if (!discounted && targetInvId) {
        try {
          const nextStock = Math.max(0, curQty - 1)
          const { error: updErr } = await supabase
            .from('inventory')
            .update({ quantity: nextStock })
            .eq('id', targetInvId)

          if (!updErr) {
            discounted = true
            try {
              await supabase.from('inventory_movements').insert({
                store_id: targetStore,
                product_id: targetProductId,
                delta: -1,
                reason: 'adjustment',
                note: `Apertura Frasco Matriz Decants (${b.bottleVolumeMl}ml): ${b.name}`,
              })
            } catch {}
          }
        } catch (updEx) {
          console.warn('Update directo cliente falló:', updEx)
        }
      }

      // 5. Refuerzo mediante Server Action si el cliente aún no pudo descontar
      if (!discounted) {
        const res = await openMotherBottleAction({
          storeId: targetStore || undefined,
          productId: targetProductId,
          productName: b.name,
          bottleVolume: b.bottleVolumeMl,
          cost: b.bottleCost,
          price5ml: b.price5ml,
          price10ml: b.price10ml,
        })
        if (res.success || res.discounted) {
          discounted = true
        } else if (res.error) {
          throw new Error(res.error)
        }
      }

      if (!discounted) {
        throw new Error(`No se pudo descontar la unidad de "${b.name}" del inventario.`)
      }

      toast(`¡Se descontó 1 frasco de "${b.name}" del inventario físico con éxito!`)
      productsLoad.reload()
      reloadBottles()
    } catch (e: any) {
      toast(e.message || 'Error al descontar del inventario', 'err')
    }
  }

  // Decantar mililitros del frasco
  const handleApplyDecant = async () => {
    if (!decantingBottle) return
    if (mlToDecant <= 0 || mlToDecant > decantingBottle.remainingMl) {
      return toast('La cantidad de ml supera el volumen disponible en el frasco', 'err')
    }

    const updatedRemaining = decantingBottle.remainingMl - mlToDecant
    // Actualización optimista
    setBottles((prev) =>
      prev.map((b) =>
        b.id === decantingBottle.id || b.productId === decantingBottle.productId
          ? { ...b, remainingMl: updatedRemaining }
          : b,
      ),
    )

    const res = await updateBottleRemainingMlAction(decantingBottle.id, updatedRemaining)
    if (!res.success) {
      // Fallback directo en cliente con supabase
      try {
        const nextList = bottles.map((b) =>
          b.id === decantingBottle.id || b.productId === decantingBottle.productId
            ? { ...b, remainingMl: updatedRemaining }
            : b,
        )
        await supabase.from('settings').upsert(
          {
            key: 'active_mother_bottles',
            value: nextList,
            is_public: true,
          },
          { onConflict: 'key' },
        )
      } catch {}
    }

    if (res.bottles) setBottles(res.bottles)
    toast(
      `¡Se extrajeron ${mlToDecant}ml de ${decantingBottle.name}! Quedan ${updatedRemaining}ml disponibles en tienda y catálogo.`,
    )
    setDecantingBottle(null)
    productsLoad.reload()
  }

  // Eliminar frasco madre y limpiar toda la rama vinculada
  const handleDeleteBottle = async (id: string, name: string) => {
    if (!window.confirm(`¿Retirar el frasco matriz de "${name}" del catálogo y del módulo?`)) return

    // Actualización optimista inmediata en la UI
    const targetId = id
    const prevBottles = [...bottles]
    const updated = bottles.filter((b) => b.id !== targetId && b.productId !== targetId)
    setBottles(updated)

    try {
      const res = await deleteMotherBottleAction(targetId)
      if (!res.success) {
        // Fallback directo en cliente con supabase
        try {
          await supabase.from('settings').upsert(
            {
              key: 'active_mother_bottles',
              value: updated,
              is_public: true,
            },
            { onConflict: 'key' },
          )
        } catch {}
      }

      if (res.bottles) {
        setBottles(res.bottles)
      }

      toast(`Frasco de "${name}" retirado del módulo y del catálogo con éxito`)
      productsLoad.reload()
      reloadBottles()
    } catch (e: any) {
      setBottles(prevBottles)
      toast(e.message || 'Error al retirar frasco', 'err')
    }
  }

  // Cálculos para la calculadora
  const activeBottleForCalc = bottles.find((b) => b.id === calcSelectedId) || bottles[0]
  const costPerMl = activeBottleForCalc ? activeBottleForCalc.bottleCost / activeBottleForCalc.bottleVolumeMl : 35
  const liquidCost = costPerMl * calcDecantSize
  const totalDecantCost = liquidCost + vialAtomizerCost
  const salePrice = activeBottleForCalc
    ? calcDecantSize === 5
      ? activeBottleForCalc.price5ml
      : activeBottleForCalc.price10ml
    : calcDecantSize === 5
    ? 450
    : 850
  const netProfit = salePrice - totalDecantCost
  const profitMarginPercent = salePrice > 0 ? ((netProfit / salePrice) * 100).toFixed(1) : '0'

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-20 animate-fade-in">
      {/* CABECERA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <span className="text-xs font-mono font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
            <Pipette size={14} /> Gestión Especializada de Perfumería
          </span>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-sand-50 mt-1">
            Módulo de Decants
          </h1>
          <p className="text-xs sm:text-sm text-sand-200/60 mt-1">
            Convierte frascos de tu inventario en frascos madre. Al abrirlos, se descuentan del stock para decantar viales de 5ml y 10ml.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="flex items-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-4 py-2.5 text-xs shadow-lift transition active:scale-95 shrink-0"
        >
          <Plus size={16} />
          <span>+ Abrir Frasco desde Catálogo</span>
        </button>
      </div>

      {/* CALCULADORA DE RENTABILIDAD */}
      {bottles.length > 0 && (
        <div className="rounded-3xl border border-emerald-500/30 bg-gradient-to-br from-emerald-950/20 via-white/[0.02] to-black/30 p-6 backdrop-blur-xl shadow-lift space-y-5">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div className="flex items-center gap-2">
              <Calculator size={18} className="text-emerald-400" />
              <h2 className="font-display text-base font-bold text-sand-50">
                Calculadora de Margen & Rendimiento por Decant
              </h2>
            </div>
            <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-mono font-bold text-emerald-300">
              Margen: {profitMarginPercent}%
            </span>
          </div>

          <div className="grid gap-4 sm:grid-cols-4">
            <div>
              <label className="text-[11px] font-semibold text-sand-200/60 block mb-1">Frasco matriz</label>
              <select
                value={calcSelectedId}
                onChange={(e) => setCalcSelectedId(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-sand-50 outline-none cursor-pointer"
              >
                {bottles.map((b) => (
                  <option key={b.id} value={b.id} className="bg-[#07130b]">
                    {b.name} ({b.brand})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-sand-200/60 block mb-1">Presentación decant</label>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setCalcDecantSize(5)}
                  className={`py-2 rounded-xl text-xs font-bold transition border ${
                    calcDecantSize === 5
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 shadow-sm'
                      : 'bg-white/[0.03] text-sand-200/60 border-white/10'
                  }`}
                >
                  5 ml
                </button>
                <button
                  type="button"
                  onClick={() => setCalcDecantSize(10)}
                  className={`py-2 rounded-xl text-xs font-bold transition border ${
                    calcDecantSize === 10
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 shadow-sm'
                      : 'bg-white/[0.03] text-sand-200/60 border-white/10'
                  }`}
                >
                  10 ml
                </button>
              </div>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-sand-200/60 block mb-1">Costo frasquito + atomizador</label>
              <input
                type="number"
                value={vialAtomizerCost}
                onChange={(e) => setVialAtomizerCost(Number(e.target.value) || 0)}
                className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs font-mono font-bold text-sand-100 outline-none"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-sand-200/60 block mb-1">Ganancia neta por vial</label>
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/30 px-3 py-1.5">
                <span className="font-display font-extrabold text-base text-emerald-300 tabular-nums block">
                  {money(netProfit)}
                </span>
                <span className="text-[10px] text-emerald-400/80 font-mono">
                  Costo total: {money(totalDecantCost)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* LISTA DE FRASCOS MADRE */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-sand-50">Frascos Matrices Abiertos en Tienda</h2>
          <span className="text-xs text-sand-200/50">{bottles.length} frascos activos</span>
        </div>

        {bottles.length === 0 ? (
          <div className="rounded-3xl border border-white/10 bg-white/[0.02] p-12 text-center space-y-3">
            <div className="grid h-12 w-12 place-items-center rounded-2xl bg-white/[0.04] text-emerald-400 mx-auto border border-white/10">
              <Pipette size={24} />
            </div>
            <h3 className="font-display text-base font-bold text-sand-50">No hay frascos madre en decantación</h3>
            <p className="text-xs text-sand-200/60 max-w-sm mx-auto">
              Presiona el botón &quot;+ Abrir Frasco desde Catálogo&quot; para seleccionar un perfume de tu stock disponible y comenzar a decantar.
            </p>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {bottles.map((b) => {
              const pctRemaining = (b.remainingMl / b.bottleVolumeMl) * 100
              const isLow = b.remainingMl <= 20
              const parentProd = products.find((x) => x.id === b.productId)
              const parentStock = parentProd ? (parentProd.stock > 0 ? parentProd.stock : (parentProd.globalStock ?? 0)) : null

              return (
                <div
                  key={b.id}
                  className="rounded-3xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-xl flex flex-col justify-between space-y-4 hover:border-white/20 transition-all shadow-lift"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-sand-200/40">
                          {b.brand}
                        </span>
                        <h3 className="font-display text-base font-bold text-sand-50">{b.name}</h3>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {parentStock !== null && parentStock > 0 ? (
                          <button
                            type="button"
                            onClick={() => handleDiscountExistingBottle(b)}
                            className="flex items-center gap-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 text-amber-300 px-2.5 py-1 text-[11px] font-mono font-bold transition border border-amber-500/40 shadow-sm cursor-pointer"
                            title={`Descontar 1 frasco de ${b.name} (${parentStock} uds restantes en catálogo/stock)`}
                          >
                            <PackageMinus size={13} className="text-amber-400" />
                            <span>-1 stock ({parentStock} disponible{parentStock > 1 ? 's' : ''})</span>
                          </button>
                        ) : (
                          <span
                            className="flex items-center gap-1 rounded-lg bg-white/[0.04] text-sand-200/60 px-2 py-0.5 text-[10px] font-mono border border-white/5"
                            title="Frasco descontado del inventario de la tienda (0 uds disponibles)"
                          >
                            <CheckCircle2 size={12} className="text-emerald-400" />
                            <span>Descontado</span>
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteBottle(b.id, b.name)}
                          className="text-sand-200/30 hover:text-rose-400 transition p-1 cursor-pointer"
                          title="Retirar frasco"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    {/* BARRA DE MILILITROS */}
                    <div className="mt-4 space-y-1.5">
                      <div className="flex justify-between text-xs font-mono">
                        <span className="text-sand-200/70">Volumen restante:</span>
                        <span className="font-bold text-emerald-300">
                          {b.remainingMl} / {b.bottleVolumeMl} ml
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            isLow ? 'bg-rose-500' : 'bg-emerald-400'
                          }`}
                          style={{ width: `${pctRemaining}%` }}
                        />
                      </div>
                    </div>

                    {/* PRECIOS DE DECANTS */}
                    <div className="mt-4 grid grid-cols-2 gap-2 rounded-2xl bg-black/20 p-2.5 text-center text-xs">
                      <div>
                        <span className="text-[10px] text-sand-200/50 block">Decant 5ml</span>
                        <span className="font-mono font-bold text-sand-100">{money(b.price5ml)}</span>
                      </div>
                      <div className="border-l border-white/10">
                        <span className="text-[10px] text-sand-200/50 block">Decant 10ml</span>
                        <span className="font-mono font-bold text-sand-100">{money(b.price10ml)}</span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setDecantingBottle(b)
                      setMlToDecant(10)
                    }}
                    className="w-full flex items-center justify-center gap-2 rounded-2xl bg-white/[0.06] hover:bg-emerald-600 hover:text-white py-2.5 text-xs font-bold text-sand-100 border border-white/10 transition active:scale-95"
                  >
                    <Droplet size={14} />
                    <span>Decantar frasco</span>
                  </button>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* MODAL PARA ABRIR FRASCO MADRE DESDE EL CATÁLOGO */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-md rounded-3xl border border-white/15 bg-[#0e1711] p-6 shadow-2xl text-sand-50 space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <span className="text-[10px] font-mono font-bold text-emerald-400 uppercase">
                  Inventario Activo
                </span>
                <h3 className="font-display text-lg font-bold">Abrir Frasco Madre</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="grid h-7 w-7 place-items-center rounded-full text-sand-200 hover:bg-white/10"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleOpenBottleFromCatalog} className="space-y-3.5 text-xs">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-sand-200/70 block">Selecciona el perfume del inventario</label>
                  <span className="text-[10px] text-emerald-400 font-mono">
                    {products.filter((p) => (p.stock || 0) > 0 || (p.globalStock || 0) > 0).length} disponibles con stock
                  </span>
                </div>
                <select
                  required
                  value={selectedProductId}
                  onChange={(e) => handleSelectProductForBottle(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sand-50 outline-none cursor-pointer"
                >
                  <option value="" className="bg-[#07130b]">-- Elegir perfume disponible --</option>
                  {products.map((p) => {
                    const hasStock = (p.stock || 0) > 0
                    const hasGlobal = (p.globalStock || 0) > 0
                    const stockLabel = hasStock
                      ? `Stock: ${p.stock} uds`
                      : hasGlobal
                      ? `${p.globalStock} uds en otra sucursal`
                      : 'Sin stock (0 uds) - Insuficiente'
                    return (
                      <option
                        key={p.id}
                        value={p.id}
                        className={!hasStock && !hasGlobal ? 'bg-[#180a0a] text-rose-300/60' : 'bg-[#07130b]'}
                      >
                        {hasStock ? '🟢' : hasGlobal ? '🟡' : '🔴'} {p.name} ({p.brand}) · {stockLabel}
                      </option>
                    )
                  })}
                </select>

                {selectedProduct && (() => {
                  const hasLocalStock = (selectedProduct.stock || 0) > 0
                  const hasGlobalStock = (selectedProduct.globalStock || 0) > 0
                  const canDiscount = hasLocalStock || hasGlobalStock

                  if (hasLocalStock) {
                    return (
                      <div className="mt-2 rounded-2xl border border-emerald-500/30 bg-emerald-950/25 p-3 text-[11px] leading-relaxed animate-fade-in text-emerald-200">
                        <div className="flex items-center gap-2">
                          <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                          <div>
                            <span className="font-bold text-emerald-300">
                              Inventario vinculado: {selectedProduct.stock} {selectedProduct.stock === 1 ? 'unidad disponible' : 'unidades disponibles'}
                            </span>
                            <p className="text-[10px] text-emerald-400/80 mt-0.5">
                              Al confirmar, se descontará automáticamente 1 unidad del stock de la tienda.
                            </p>
                          </div>
                        </div>
                      </div>
                    )
                  }

                  if (hasGlobalStock) {
                    return (
                      <div className="mt-2 rounded-2xl border border-amber-500/30 bg-amber-950/25 p-3 text-[11px] leading-relaxed animate-fade-in text-amber-200">
                        <div className="flex items-center gap-2">
                          <AlertTriangle size={16} className="text-amber-400 shrink-0" />
                          <div>
                            <span className="font-bold text-amber-300">
                              Stock en otra sucursal: {selectedProduct.globalStock} {selectedProduct.globalStock === 1 ? 'unidad disponible' : 'unidades disponibles'}
                            </span>
                            <p className="text-[10px] text-amber-300/80 mt-0.5">
                              Esta sucursal tiene 0 uds. Al confirmar, se descontará 1 unidad de la sucursal física con existencias.
                            </p>
                          </div>
                        </div>
                      </div>
                    )
                  }

                  return (
                    <div className="mt-2 rounded-2xl border border-amber-500/30 bg-amber-950/20 p-3 text-[11px] leading-relaxed animate-fade-in text-amber-200">
                      <div className="flex items-center gap-2">
                        <AlertTriangle size={16} className="text-amber-400 shrink-0" />
                        <div>
                          <span className="font-bold text-amber-300">
                            Sin existencias de frasco completo registradas
                          </span>
                          <p className="text-[10px] text-amber-300/80 mt-0.5">
                            Puedes abrir este frasco matriz para habilitar la venta de decants de 5ml y 10ml en el catálogo. No se descontará stock de tienda física adicional.
                          </p>
                        </div>
                      </div>
                    </div>
                  )
                })()}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-sand-200/70 block mb-1">Volumen del frasco</label>
                  <select
                    value={bottleVolume}
                    onChange={(e) => setBottleVolume(Number(e.target.value) || 100)}
                    className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sand-50 outline-none cursor-pointer"
                  >
                    <option value={100} className="bg-[#07130b]">100 ml (Estándar)</option>
                    <option value={200} className="bg-[#07130b]">200 ml</option>
                    <option value={50} className="bg-[#07130b]">50 ml</option>
                    <option value={125} className="bg-[#07130b]">125 ml</option>
                  </select>
                </div>

                <div>
                  <label className="text-sand-200/70 block mb-1">Costo frasco (RD$)</label>
                  <input
                    type="number"
                    value={customCost}
                    onChange={(e) => setCustomCost(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 font-mono text-sand-50 outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-sand-200/70 block mb-1">PVP Decant 5ml (RD$)</label>
                  <input
                    type="number"
                    required
                    value={price5ml}
                    onChange={(e) => setPrice5ml(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 font-mono text-emerald-300 font-bold outline-none"
                  />
                </div>

                <div>
                  <label className="text-sand-200/70 block mb-1">PVP Decant 10ml (RD$)</label>
                  <input
                    type="number"
                    required
                    value={price10ml}
                    onChange={(e) => setPrice10ml(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 font-mono text-emerald-300 font-bold outline-none"
                  />
                </div>
              </div>

              {(() => {
                const hasLocalStock = (selectedProduct?.stock || 0) > 0
                const hasGlobalStock = (selectedProduct?.globalStock || 0) > 0
                const canDiscount = Boolean(selectedProduct && (hasLocalStock || hasGlobalStock))

                return (
                  <div className="flex gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setShowAddModal(false)}
                      className="w-1/2 rounded-xl py-2.5 font-semibold text-sand-200 hover:bg-white/10"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={!selectedProduct}
                      className="w-1/2 rounded-xl py-2.5 font-bold text-xs shadow transition active:scale-95 bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50 cursor-pointer"
                    >
                      {!selectedProduct
                        ? 'Selecciona perfume'
                        : canDiscount
                        ? 'Abrir y Descontar (1 ud)'
                        : 'Abrir Frasco para Decants'}
                    </button>
                  </div>
                )
              })()}
            </form>
          </div>
        </div>
      )}

      {/* MODAL DECANTAR ML */}
      {decantingBottle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-sm rounded-3xl border border-white/15 bg-[#0e1711] p-6 shadow-2xl text-sand-50 space-y-4">
            <div className="border-b border-white/10 pb-3">
              <span className="text-[10px] font-mono font-bold text-emerald-400 uppercase">
                {decantingBottle.brand}
              </span>
              <h3 className="font-display text-lg font-bold">Decantar {decantingBottle.name}</h3>
              <p className="text-xs text-sand-200/60 mt-0.5">
                Disponible actualmente: <strong>{decantingBottle.remainingMl} ml</strong>
              </p>
            </div>

            <div>
              <label className="text-xs font-semibold text-sand-200/80 block mb-1">
                ¿Cuántos mililitros vas a extraer?
              </label>
              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                {[5, 10, 20].map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setMlToDecant(num)}
                    className={`py-2 rounded-xl border font-bold transition ${
                      mlToDecant === num
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500'
                        : 'bg-white/[0.03] border-white/10 text-sand-200/60'
                    }`}
                  >
                    {num} ml
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-2xl bg-black/40 p-3 text-xs text-sand-200/70 space-y-1">
              <div className="flex justify-between">
                <span>Resta en frasco:</span>
                <span className="font-bold text-sand-50">{decantingBottle.remainingMl - mlToDecant} ml</span>
              </div>
              <div className="flex justify-between">
                <span>Viales equivalentes:</span>
                <span className="font-bold text-emerald-400">{Math.floor(mlToDecant / 5)} de 5ml</span>
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDecantingBottle(null)}
                className="w-1/2 rounded-xl py-2.5 text-xs font-semibold text-sand-200 hover:bg-white/10"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleApplyDecant}
                className="w-1/2 rounded-xl bg-emerald-600 hover:bg-emerald-500 py-2.5 text-xs font-bold text-white shadow active:scale-95"
              >
                Confirmar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
