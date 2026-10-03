'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import {
  Ship,
  Truck,
  Plane,
  Plus,
  Package,
  Calendar,
  DollarSign,
  Calculator,
  CheckCircle2,
  Clock,
  ExternalLink,
  Search,
  Filter,
  Trash2,
  AlertTriangle,
  RotateCcw,
  Loader2,
} from 'lucide-react'
import { useAdmin } from '@/components/admin/AdminContext'
import { useLoad } from '@/components/admin/hooks'
import { money } from '@/lib/format'
import {
  listShipmentsAction,
  createShipmentAction,
  updateShipmentStatusAction,
  deleteShipmentAction,
  migrateLegacyLocalStorageShipmentsAction,
  type ServerShipment,
} from '@/actions/shipments'

interface Shipment {
  id: string
  tracking: string
  courier: string
  origin: string
  supplier: string
  weightLbs: number
  freightCostUsd: number
  customsTaxDop: number
  unitsCount: number
  status: 'in_transit' | 'customs' | 'received'
  estimatedArrival: string
}

export default function CargasPage() {
  const { toast, companyId, isOwner, isAdmin, isManager, can } = useAdmin()
  const canDelete = isOwner || isAdmin || isManager || can('shipments', 'delete')

  // Carga de datos directamente desde Supabase vía Server Action (Aislamiento de Tenant en DB)
  const data = useLoad(async () => {
    // 1. Verificar si existen datos legados en localStorage para migrarlos a Supabase
    if (typeof window !== 'undefined') {
      try {
        const legacyKey = `infinite_smells_shipments_${companyId || 'default'}`
        const legacyRaw = localStorage.getItem(legacyKey)
        if (legacyRaw) {
          const parsed = JSON.parse(legacyRaw)
          if (Array.isArray(parsed) && parsed.length > 0) {
            await migrateLegacyLocalStorageShipmentsAction(parsed, companyId)
          }
          // Limpiar residuo empresarial de localStorage una vez migrado
          localStorage.removeItem(legacyKey)
          localStorage.removeItem('infinite_smells_shipments_default')
        }
      } catch (e) {
        console.warn('Aviso al revisar cargas legadas:', e)
      }
    }

    // 2. Consultar fuente de verdad en Supabase
    const res = await listShipmentsAction(companyId)
    if (!res.success) {
      toast(res.error || 'Error al cargar cargas desde Supabase', 'err')
      return []
    }

    const list: Shipment[] = (res.shipments || []).map((s) => ({
      id: s.id,
      tracking: s.tracking,
      courier: s.courier,
      origin: s.origin,
      supplier: s.supplier,
      weightLbs: s.weight_lbs,
      freightCostUsd: s.freight_cost_usd,
      customsTaxDop: s.customs_tax_dop,
      unitsCount: s.units_count,
      status: s.status,
      estimatedArrival: s.estimated_arrival,
    }))

    return list
  }, [companyId])

  const shipments = data.data ?? []

  // Modales
  const [showModal, setShowModal] = useState(false)
  const [shipmentToDelete, setShipmentToDelete] = useState<Shipment | null>(null)
  const [busyAction, setBusyAction] = useState(false)

  // Formulario nueva carga
  const [tracking, setTracking] = useState('')
  const [courier, setCourier] = useState('EPS Courier (Aéreo)')
  const [supplier, setSupplier] = useState('')
  const [weightLbs, setWeightLbs] = useState<number>(20)
  const [freightCostUsd, setFreightCostUsd] = useState<number>(90)
  const [customsTaxDop, setCustomsTaxDop] = useState<number>(3500)
  const [unitsCount, setUnitsCount] = useState<number>(20)
  const [status, setStatus] = useState<'in_transit' | 'customs' | 'received'>('in_transit')
  const [estimatedArrival, setEstimatedArrival] = useState<string>(() => {
    const d = new Date(Date.now() + 5 * 86400000)
    return d.toISOString().split('T')[0]
  })

  // Prorrateo unitario de la carga activa en formulario:
  // Tasa referencial USD/DOP = 60.50
  const usdRate = 60.5
  const freightDop = freightCostUsd * usdRate
  const totalImportExpenseDop = freightDop + customsTaxDop
  const costPerUnitDop = unitsCount > 0 ? totalImportExpenseDop / unitsCount : 0

  // Métricas dinámicas calculadas de todas las cargas registradas en Supabase
  const inTransitCount = shipments.filter((s) => s.status === 'in_transit').length
  const inTransitUnits = shipments.reduce(
    (acc, s) => acc + (s.status === 'in_transit' ? s.unitsCount : 0),
    0,
  )

  const avgProratePerUnit = useMemo(() => {
    const totalUnits = shipments.reduce((acc, s) => acc + s.unitsCount, 0)
    if (totalUnits === 0) return 0
    const totalExpense = shipments.reduce(
      (acc, s) => acc + (s.freightCostUsd * 60.5 + s.customsTaxDop),
      0,
    )
    return Math.round(totalExpense / totalUnits)
  }, [shipments])

  // Crear carga en Supabase
  const handleCreateShipment = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!tracking.trim() || !supplier.trim()) {
      return toast('Ingresa el número de guía y el suplidor', 'err')
    }

    setBusyAction(true)
    try {
      const res = await createShipmentAction({
        companyId,
        tracking: tracking.trim(),
        courier,
        origin: courier.includes('Miami') || courier.includes('Aéreo') ? 'Miami, USA' : 'Panamá',
        supplier: supplier.trim(),
        weightLbs: Number(weightLbs) || 1,
        freightCostUsd: Number(freightCostUsd) || 0,
        customsTaxDop: Number(customsTaxDop) || 0,
        unitsCount: Number(unitsCount) || 1,
        status,
        estimatedArrival: estimatedArrival || new Date(Date.now() + 5 * 86400000).toISOString().split('T')[0],
      })

      if (!res.success) {
        toast(res.error || 'No se pudo guardar la carga', 'err')
        return
      }

      toast(`Carga ${tracking.trim()} registrada exitosamente en Supabase.`)
      setShowModal(false)
      setTracking('')
      setSupplier('')
      setWeightLbs(20)
      setFreightCostUsd(90)
      setCustomsTaxDop(3500)
      setUnitsCount(20)
      setStatus('in_transit')
      data.reload()
    } catch (err: any) {
      toast(err.message || 'Error al registrar carga', 'err')
    } finally {
      setBusyAction(false)
    }
  }

  // Eliminar carga en Supabase
  const handleDeleteShipment = async (id: string) => {
    const target = shipments.find((s) => s.id === id)
    setBusyAction(true)
    try {
      const res = await deleteShipmentAction(id, companyId)
      if (!res.success) {
        toast(res.error || 'Error al eliminar carga', 'err')
        return
      }
      toast(`Carga ${target?.tracking || ''} eliminada correctamente.`)
      setShipmentToDelete(null)
      data.reload()
    } catch (err: any) {
      toast(err.message || 'Error al eliminar', 'err')
    } finally {
      setBusyAction(false)
    }
  }

  // Cambiar estado en Supabase
  const handleToggleStatus = async (s: Shipment) => {
    const nextStatus = s.status === 'in_transit' ? 'received' : 'in_transit'
    try {
      const res = await updateShipmentStatusAction(s.id, nextStatus as any, companyId)
      if (!res.success) {
        toast(res.error || 'Error al cambiar estado', 'err')
        return
      }
      toast(`Estado de carga actualizado a ${nextStatus === 'received' ? 'Recibido' : 'En tránsito'}`)
      data.reload()
    } catch (err: any) {
      toast(err.message || 'Error al cambiar estado', 'err')
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-20 animate-fade-in">
      {/* CABECERA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <span className="text-xs font-mono font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
            <Truck size={14} /> Importaciones & Cadena de Suministro
          </span>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-sand-50 mt-1">
            Cargas & Contenedores
          </h1>
          <p className="text-xs sm:text-sm text-sand-200/60 mt-1">
            Seguimiento de compras internacionales y costos de importación guardados de forma segura en Supabase.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="flex items-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-4 py-2.5 text-xs shadow-lift transition active:scale-95 shrink-0 cursor-pointer"
        >
          <Plus size={15} />
          <span>Registrar Nueva Carga</span>
        </button>
      </div>

      {/* TARJETAS RESUMEN */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-xl">
          <span className="text-[10px] font-bold uppercase tracking-wider text-sand-200/50 block">
            Cargas en Tránsito
          </span>
          <p className="font-display text-2xl font-bold text-sand-50 mt-1">
            {inTransitCount} embarques
          </p>
          <span className="text-[10px] text-emerald-400 font-mono">En ruta hacia el país</span>
        </div>

        <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-xl">
          <span className="text-[10px] font-bold uppercase tracking-wider text-sand-200/50 block">
            Perfumes en Camino
          </span>
          <p className="font-display text-2xl font-bold text-sand-50 mt-1">
            {inTransitUnits} unidades
          </p>
          <span className="text-[10px] text-sand-200/40 font-mono">Próximos ingresos al inventario</span>
        </div>

        <div className="rounded-3xl border border-emerald-500/30 bg-emerald-950/20 p-4 backdrop-blur-xl">
          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300 block">
            Prorrateo Promedio de Flete
          </span>
          <p className="font-display text-2xl font-bold text-emerald-200 mt-1">
            RD$ {avgProratePerUnit.toLocaleString()}{' '}
            <span className="text-xs font-normal text-emerald-300/60">/ perfume</span>
          </p>
          <span className="text-[10px] text-emerald-400 font-mono">Flete + Arancel incluido</span>
        </div>
      </div>

      {/* LISTA DE CARGAS */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-sand-50">
            Historial de Embarques & Cargas ({shipments.length})
          </h2>
          {shipments.length > 0 && (
            <span className="text-xs text-sand-200/50">
              {inTransitCount} activas · {shipments.length - inTransitCount} recibidas
            </span>
          )}
        </div>

        {data.loading && !data.data ? (
          <div className="flex items-center justify-center py-16 text-sand-200/50 gap-2 text-xs">
            <Loader2 size={16} className="animate-spin text-emerald-400" />
            <span>Cargando datos de importación desde Supabase…</span>
          </div>
        ) : shipments.length === 0 ? (
          <div className="rounded-3xl border border-white/10 bg-white/[0.02] p-12 text-center text-sand-200/60 backdrop-blur-xl space-y-4">
            <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-white/[0.04] border border-white/10 text-sand-200/40">
              <Package size={32} />
            </div>
            <div>
              <p className="font-display text-lg font-bold text-sand-50">No hay cargas ni envíos registrados</p>
              <p className="mt-1 text-xs text-sand-200/60 max-w-sm mx-auto">
                No tienes importaciones activas registradas en esta empresa.
              </p>
            </div>
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowModal(true)}
                className="rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-4 py-2 text-xs shadow-lift transition active:scale-95 cursor-pointer flex items-center gap-1.5"
              >
                <Plus size={14} /> Registrar Nueva Carga
              </button>
            </div>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {shipments.map((s) => {
              const totalDop = s.freightCostUsd * 60.5 + s.customsTaxDop
              const unitImpact = Math.round(totalDop / s.unitsCount)

              return (
                <div
                  key={s.id}
                  className="group relative rounded-3xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-xl space-y-4 hover:border-white/20 transition shadow-lift"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="text-[10px] font-mono font-bold text-emerald-400 uppercase">
                        {s.courier}
                      </span>
                      <h3 className="font-display text-base font-bold text-sand-50">{s.tracking}</h3>
                      <span className="text-xs text-sand-200/60 block">{s.supplier}</span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(s)}
                        title="Clic para alternar estado (En tránsito / Recibido)"
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold cursor-pointer transition hover:opacity-85 active:scale-95 ${
                          s.status === 'received'
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                        }`}
                      >
                        {s.status === 'received' ? '✓ Recibido en tienda' : 'En tránsito'}
                      </button>

                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => setShipmentToDelete(s)}
                          title="Eliminar carga / embarque"
                          aria-label={`Eliminar carga ${s.tracking}`}
                          className="grid h-7 w-7 place-items-center rounded-xl text-sand-200/40 hover:text-rose-400 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/20 transition cursor-pointer"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-2xl bg-black/20 p-3 text-center text-xs">
                    <div>
                      <span className="text-[10px] text-sand-200/50 block">Peso</span>
                      <span className="font-mono font-bold text-sand-100">{s.weightLbs} lbs</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-sand-200/50 block">Frascos</span>
                      <span className="font-mono font-bold text-sand-100">{s.unitsCount} uds</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-sand-200/50 block">Impacto/ud</span>
                      <span className="font-mono font-bold text-emerald-300">+{money(unitImpact)}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs text-sand-200/60 pt-1 border-t border-white/5">
                    <span className="flex items-center gap-1">
                      <Calendar size={12} /> Llegada: {s.estimatedArrival}
                    </span>
                    <span className="font-mono text-sand-200/80">
                      Flete: US$ {s.freightCostUsd} · Impuesto: {money(s.customsTaxDop)}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* MODAL NUEVA CARGA */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-lg rounded-3xl border border-white/15 bg-[#0e1711] p-6 shadow-2xl text-sand-50 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <span className="text-[10px] font-mono font-bold uppercase text-emerald-400">
                  Cadena de Suministro
                </span>
                <h3 className="font-display text-lg font-bold">Registrar Nueva Carga / Embarque</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="grid h-7 w-7 place-items-center rounded-full text-sand-200 hover:bg-white/10 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateShipment} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-sand-200/70 block mb-1">Número de Guía / Tracking</label>
                  <input
                    type="text"
                    required
                    placeholder="Ej. EPS-774412"
                    value={tracking}
                    onChange={(e) => setTracking(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sand-50 outline-none"
                  />
                </div>
                <div>
                  <label className="text-sand-200/70 block mb-1">Courier / Vía</label>
                  <select
                    value={courier}
                    onChange={(e) => setCourier(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sand-50 outline-none cursor-pointer"
                  >
                    <option value="EPS Courier (Aéreo)" className="bg-[#07130b]">EPS Courier (Aéreo)</option>
                    <option value="BM Cargo (Marítimo)" className="bg-[#07130b]">BM Cargo (Marítimo)</option>
                    <option value="Vimenca Courier" className="bg-[#07130b]">Vimenca Courier</option>
                    <option value="CPS Logistics" className="bg-[#07130b]">CPS Logistics</option>
                    <option value="Taíno Courier" className="bg-[#07130b]">Taíno Courier</option>
                    <option value="Otro Courier" className="bg-[#07130b]">Otro Courier</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-sand-200/70 block mb-1">Suplidor de las fragancias</label>
                  <input
                    type="text"
                    required
                    placeholder="Ej. FragranceX, JomaShop..."
                    value={supplier}
                    onChange={(e) => setSupplier(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sand-50 outline-none"
                  />
                </div>
                <div>
                  <label className="text-sand-200/70 block mb-1">Fecha estimada de llegada</label>
                  <input
                    type="date"
                    value={estimatedArrival}
                    onChange={(e) => setEstimatedArrival(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sand-50 font-mono outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-sand-200/70 block mb-1">Peso en Libras (lbs)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={weightLbs}
                    onChange={(e) => setWeightLbs(Number(e.target.value) || 0)}
                    className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 font-mono text-sand-50 outline-none"
                  />
                </div>
                <div>
                  <label className="text-sand-200/70 block mb-1">Cantidad de Frascos (uds)</label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={unitsCount}
                    onChange={(e) => setUnitsCount(Number(e.target.value) || 1)}
                    className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 font-mono text-sand-50 outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-sand-200/70 block mb-1">Costo Flete Courier (US$)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={freightCostUsd}
                    onChange={(e) => setFreightCostUsd(Number(e.target.value) || 0)}
                    className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 font-mono text-sand-50 outline-none"
                  />
                </div>
                <div>
                  <label className="text-sand-200/70 block mb-1">Impuestos / DGA (RD$)</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={customsTaxDop}
                    onChange={(e) => setCustomsTaxDop(Number(e.target.value) || 0)}
                    className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 font-mono text-sand-50 outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="text-sand-200/70 block mb-1">Estado inicial</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as any)}
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sand-50 outline-none cursor-pointer"
                >
                  <option value="in_transit" className="bg-[#07130b]">En tránsito (Hacia el país)</option>
                  <option value="received" className="bg-[#07130b]">Recibido en tienda (Disponible)</option>
                </select>
              </div>

              {/* ESTIMACIÓN DEL PRORRATEO */}
              <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/20 p-3 space-y-1">
                <span className="text-[10px] font-bold uppercase text-emerald-400">
                  Prorrateo de importación automático:
                </span>
                <div className="flex justify-between text-xs">
                  <span>Costo extra por perfume:</span>
                  <span className="font-mono font-bold text-emerald-300">+{money(costPerUnitDop)}</span>
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  disabled={busyAction}
                  className="w-1/2 rounded-xl py-2.5 text-xs font-semibold text-sand-200 hover:bg-white/10 cursor-pointer disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busyAction}
                  className="w-1/2 rounded-xl bg-emerald-600 hover:bg-emerald-500 py-2.5 text-xs font-bold text-white shadow active:scale-95 cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
                >
                  {busyAction ? <Loader2 size={14} className="animate-spin" /> : null}
                  <span>{busyAction ? 'Guardando en Supabase…' : 'Guardar Carga'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DE CONFIRMACIÓN PARA ELIMINAR CARGA */}
      {shipmentToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-md rounded-3xl border border-rose-500/30 bg-[#0e1711] p-6 shadow-2xl text-sand-50 space-y-4">
            <div className="flex items-center gap-3 border-b border-white/10 pb-3">
              <div className="grid h-10 w-10 place-items-center rounded-2xl bg-rose-500/20 border border-rose-500/30 text-rose-400 shrink-0">
                <Trash2 size={20} />
              </div>
              <div>
                <h3 className="font-display text-lg font-bold text-sand-50">Eliminar Carga / Embarque</h3>
                <p className="text-xs text-sand-200/60">Confirmación de eliminación</p>
              </div>
            </div>

            <p className="text-xs text-sand-200/80 leading-relaxed">
              ¿Estás seguro de que deseas eliminar la carga{' '}
              <strong className="text-sand-50 font-mono font-bold">#{shipmentToDelete.tracking}</strong>{' '}
              ({shipmentToDelete.courier})? Esta acción removerá el registro de forma permanente en Supabase.
            </p>

            <div className="rounded-2xl bg-black/30 border border-white/5 p-3.5 text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-sand-200/50">Suplidor:</span>
                <span className="font-medium text-sand-100">{shipmentToDelete.supplier}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-sand-200/50">Contenido:</span>
                <span className="font-mono text-sand-100">
                  {shipmentToDelete.unitsCount} frascos ({shipmentToDelete.weightLbs} lbs)
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-sand-200/50">Total flete + arancel:</span>
                <span className="font-mono font-bold text-emerald-400">
                  {money(shipmentToDelete.freightCostUsd * 60.5 + shipmentToDelete.customsTaxDop)}
                </span>
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShipmentToDelete(null)}
                disabled={busyAction}
                className="w-1/2 rounded-xl py-2.5 text-xs font-semibold text-sand-200 hover:bg-white/10 transition cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => handleDeleteShipment(shipmentToDelete.id)}
                className="w-1/2 rounded-xl bg-rose-600 hover:bg-rose-500 py-2.5 text-xs font-bold text-white shadow-lift transition active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {busyAction ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                <span>{busyAction ? 'Eliminando…' : 'Sí, eliminar'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
