'use client'

import { useMemo, useState } from 'react'
import { Flame, Percent, RefreshCw, Search, Sparkles, Tag, Check, X } from 'lucide-react'
import { useAdmin } from '@/components/admin/AdminContext'
import { Badge, Field, Loading, PageTitle, Modal } from '@/components/admin/ui'
import { errMsg, rows, run, useLoad } from '@/components/admin/hooks'
import { money } from '@/lib/format'
import type { Product } from '@/lib/types'
import { registrarAuditoria } from '@/lib/audit'

export default function OfertasPage() {
  const { supabase, toast, companyId } = useAdmin()
  const [q, setQ] = useState('')
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null)
  const [percent, setPercent] = useState<number | ''>(15)
  const [busy, setBusy] = useState(false)

  const products = useLoad(async () => {
    let prodsQ = supabase
      .from('products')
      .select('*')
      .order('name')
    if (companyId) {
      if (companyId === 'c0000000-0000-0000-0000-000000000001') {
        prodsQ = prodsQ.or(`company_id.eq.${companyId},company_id.is.null`)
      } else {
        prodsQ = prodsQ.eq('company_id', companyId)
      }
    }
    const list = await rows<Product>(prodsQ)
    return list
      .filter((p) => p.active !== false)
      .map((p) => {
        const hasValidSale = Number(p.discount_percent) > 0 && Number(p.original_price) > Number(p.price)
        const regularPrice = hasValidSale ? Number(p.original_price) : Number(p.price)
        return {
          ...p,
          price: Number(p.price),
          original_price: regularPrice,
          discount_percent: hasValidSale ? Number(p.discount_percent) : 0,
        }
      })
  }, [companyId])

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase()
    return (products.data || []).filter(
      (p) =>
        !term ||
        p.name.toLowerCase().includes(term) ||
        (p.brand && p.brand.toLowerCase().includes(term)) ||
        p.sku.toLowerCase().includes(term)
    )
  }, [products.data, q])

  const stats = useMemo(() => {
    const all = products.data || []
    const onSale = all.filter((p) => (p.discount_percent || 0) > 0)
    return {
      total: all.length,
      onSale: onSale.length,
    }
  }, [products.data])

  // Cálculos para la oferta en edición (el precio base se lee del PVP actual del producto)
  const basePrice = selectedProduct?.original_price || selectedProduct?.price || 0
  const validPercent = typeof percent === 'number' && percent > 0 && percent < 100 ? percent : 0
  const discountAmount = Math.round((basePrice * validPercent) / 100)
  const finalPrice = Math.max(0, basePrice - discountAmount)

  async function applyDiscount() {
    if (!selectedProduct) return
    if (!validPercent) {
      toast('Ingresa un porcentaje de descuento válido', 'err')
      return
    }

    setBusy(true)
    try {
      await run(
        supabase
          .from('products')
          .update({
            original_price: basePrice,
            price: finalPrice,
            discount_percent: validPercent,
          })
          .eq('id', selectedProduct.id)
      )
      await registrarAuditoria({
        companyId,
        modulo: 'ofertas',
        accion: 'UPDATE',
        registro_id: selectedProduct.id,
        detalle: { id: selectedProduct.id, nombre: selectedProduct.name, descuento_porcentaje: validPercent, precio_final: finalPrice },
      })
      toast(`Oferta de ${validPercent}% aplicada a ${selectedProduct.name}`)
      setSelectedProduct(null)
      products.reload()
    } catch (e: any) {
      toast(errMsg(e), 'err')
    } finally {
      setBusy(false)
    }
  }

  async function removeDiscount(prod: Product) {
    const orig = (prod.discount_percent && prod.discount_percent > 0 && prod.original_price && prod.original_price > prod.price)
      ? Number(prod.original_price)
      : Number(prod.price)
    setBusy(true)
    try {
      await run(
        supabase
          .from('products')
          .update({
            price: orig,
            original_price: null,
            discount_percent: 0,
          })
          .eq('id', prod.id)
      )
      await registrarAuditoria({
        companyId,
        modulo: 'ofertas',
        accion: 'DELETE',
        registro_id: prod.id,
        detalle: { id: prod.id, nombre: prod.name, precio_restaurado: orig },
      })
      toast(`Oferta removida de ${prod.name}`)
      if (selectedProduct?.id === prod.id) setSelectedProduct(null)
      products.reload()
    } catch (e: any) {
      toast(errMsg(e), 'err')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageTitle
        title="Gestión de Ofertas"
        sub="Aplica rebajas por porcentaje a tus perfumes y muéstralos en el catálogo de clientes."
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
        <div className="card flex items-center gap-4 p-4">
          <div className="rounded-xl bg-amber-500/20 border border-amber-500/30 p-3 text-amber-300">
            <Flame size={24} />
          </div>
          <div>
            <div className="text-2xl font-bold font-display text-sand-50">{stats.onSale}</div>
            <div className="text-xs text-sand-200/75 font-medium">Perfumes en oferta activa</div>
          </div>
        </div>
        <div className="card flex items-center gap-4 p-4">
          <div className="rounded-xl bg-white/10 border border-white/15 p-3 text-sand-200">
            <Tag size={24} />
          </div>
          <div>
            <div className="text-2xl font-bold font-display text-sand-50">{stats.total}</div>
            <div className="text-xs text-sand-200/75 font-medium">Total de productos en tienda</div>
          </div>
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="p-4 border-b border-black/5 flex flex-col sm:flex-row gap-3 items-center justify-between">
          <div className="relative w-full sm:w-80">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-sand-200/50 pointer-events-none" />
            <input
              type="text"
              placeholder="Buscar por nombre, marca o SKU…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              className="field !pl-9 !py-2 text-sm w-full"
            />
          </div>
          <button
            type="button"
            onClick={() => products.reload()}
            className="btn-ghost btn-sm inline-flex items-center gap-1.5 self-end sm:self-auto"
          >
            <RefreshCw size={14} /> Actualizar lista
          </button>
        </div>

        {products.loading ? (
          <div className="p-8"><Loading /></div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-black/45">No se encontraron productos.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-black/[0.02] border-b border-black/5 text-xs text-black/50 uppercase tracking-wider">
                <tr>
                  <th className="py-3 px-4">Producto</th>
                  <th className="py-3 px-4">Precio Regular</th>
                  <th className="py-3 px-4">Descuento</th>
                  <th className="py-3 px-4">Precio Oferta</th>
                  <th className="py-3 px-4 text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/5">
                {filtered.map((p) => {
                  const hasDiscount = (p.discount_percent || 0) > 0
                  return (
                    <tr key={p.id} className="hover:bg-black/[0.015] transition">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-black/90">{p.name}</div>
                        <div className="text-xs text-black/45">
                          {p.brand ? `${p.brand} · ` : ''}SKU: {p.sku}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono">
                        {money(p.original_price)}
                      </td>
                      <td className="py-3 px-4">
                        {hasDiscount ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                            <Flame size={12} /> -{p.discount_percent}%
                          </span>
                        ) : (
                          <span className="text-xs text-sand-200/60 font-medium">Sin oferta</span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono font-semibold">
                        {hasDiscount ? (
                          <span className="text-emerald-400">{money(p.price)}</span>
                        ) : (
                          <span className="text-sand-200/60">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          {hasDiscount && (
                            <button
                              type="button"
                              onClick={() => removeDiscount(p)}
                              disabled={busy}
                              className="btn-ghost btn-sm !text-red-600 hover:!bg-red-50 text-xs inline-flex items-center gap-1"
                              title="Restaurar precio original"
                            >
                              <X size={13} /> Quitar
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedProduct(p)
                              setPercent(p.discount_percent && p.discount_percent > 0 ? p.discount_percent : 15)
                            }}
                            className="btn-primary btn-sm text-xs inline-flex items-center gap-1.5"
                          >
                            <Percent size={13} /> {hasDiscount ? 'Editar %' : 'Poner en oferta'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal para aplicar porcentaje de oferta */}
      {selectedProduct && (
        <Modal
          title={`Oferta para: ${selectedProduct.name}`}
          onClose={() => setSelectedProduct(null)}
          footer={
            <div className="flex items-center justify-end gap-2 w-full">
              <button
                type="button"
                className="btn-ghost btn-sm"
                onClick={() => setSelectedProduct(null)}
                disabled={busy}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn-primary btn-sm inline-flex items-center gap-1.5"
                onClick={applyDiscount}
                disabled={busy || !validPercent}
              >
                <Check size={15} /> {busy ? 'Guardando…' : 'Aplicar oferta al catálogo'}
              </button>
            </div>
          }
        >
          <div className="space-y-4 py-1">
            <div className="rounded-xl bg-black/40 p-3.5 border border-white/10 space-y-1">
              <div className="flex justify-between text-sm">
                <span className="text-sand-200/70">Precio de lista actual:</span>
                <span className="font-semibold font-mono">{money(basePrice)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-sand-200/70">Ahorro para el cliente:</span>
                <span className="font-semibold font-mono text-amber-300">−{money(discountAmount)} ({validPercent}%)</span>
              </div>
              <div className="flex justify-between text-base pt-2 border-t border-white/10">
                <span className="font-bold">Nuevo precio en catálogo:</span>
                <span className="font-bold font-mono text-emerald-300 text-lg">{money(finalPrice)}</span>
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold uppercase tracking-wider text-black/60 mb-1.5 block">
                Porcentaje de descuento (%)
              </label>
              <div className="flex gap-2 mb-3">
                {[10, 15, 20, 25, 30].map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setPercent(val)}
                    className={`flex-1 py-1.5 text-xs font-semibold rounded-lg border transition ${
                      percent === val
                        ? 'bg-army-900 text-white border-army-900 shadow-sm'
                        : 'bg-white hover:bg-black/5 border-black/10 text-black/75'
                    }`}
                  >
                    {val}%
                  </button>
                ))}
              </div>
              <div className="relative">
                <input
                  type="number"
                  min="1"
                  max="99"
                  value={percent}
                  onChange={(e) => setPercent(e.target.value === '' ? '' : Number(e.target.value))}
                  placeholder="Ej: 20"
                  className="field !py-2.5 !pr-10 w-full font-mono text-base"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sand-200/50 font-bold">%</span>
              </div>
            </div>

            <p className="text-xs text-black/50">
              Al guardar, el catálogo mostrará el precio original tachado ({money(basePrice)}), la etiqueta de <strong>-{validPercent}%</strong> y el nuevo precio a pagar de <strong>{money(finalPrice)}</strong>.
            </p>
          </div>
        </Modal>
      )}
    </>
  )
}
