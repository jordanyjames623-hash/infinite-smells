'use client'

import { useState } from 'react'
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
} from 'lucide-react'
import { useAdmin } from '@/components/admin/AdminContext'
import { money } from '@/lib/format'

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

const INITIAL_SHIPMENTS: Shipment[] = [
  {
    id: 'shp-1',
    tracking: 'EPS-9923841',
    courier: 'EPS Courier / Aéreo',
    origin: 'Miami, USA',
    supplier: 'FragranceX International',
    weightLbs: 32,
    freightCostUsd: 145,
    customsTaxDop: 6500,
    unitsCount: 28,
    status: 'in_transit',
    estimatedArrival: '2026-10-02',
  },
  {
    id: 'shp-2',
    tracking: 'BM-8831024',
    courier: 'BM Cargo / Marítimo',
    origin: 'Panamá (Zona Libre)',
    supplier: 'Al Haramain & Lattafa Direct',
    weightLbs: 110,
    freightCostUsd: 310,
    customsTaxDop: 18400,
    unitsCount: 95,
    status: 'received',
    estimatedArrival: '2026-09-24',
  },
]

export default function CargasPage() {
  const { toast } = useAdmin()
  const [shipments, setShipments] = useState<Shipment[]>(INITIAL_SHIPMENTS)
  const [showModal, setShowModal] = useState(false)

  // Formulario nueva carga
  const [tracking, setTracking] = useState('')
  const [courier, setCourier] = useState('Aéreo (Miami)')
  const [supplier, setSupplier] = useState('')
  const [weightLbs, setWeightLbs] = useState<number>(20)
  const [freightCostUsd, setFreightCostUsd] = useState<number>(90)
  const [customsTaxDop, setCustomsTaxDop] = useState<number>(3500)
  const [unitsCount, setUnitsCount] = useState<number>(20)

  // Prorrateo unitario de la carga activa:
  // Tasa referencial USD/DOP = 60.50
  const usdRate = 60.5
  const freightDop = freightCostUsd * usdRate
  const totalImportExpenseDop = freightDop + customsTaxDop
  const costPerUnitDop = unitsCount > 0 ? totalImportExpenseDop / unitsCount : 0

  const handleCreateShipment = (e: React.FormEvent) => {
    e.preventDefault()
    if (!tracking.trim() || !supplier.trim()) {
      return toast('Ingresa el número de guía y el suplidor', 'err')
    }

    const newShipment: Shipment = {
      id: `shp-${Date.now()}`,
      tracking,
      courier,
      origin: courier.includes('Miami') ? 'Miami, USA' : 'Panamá',
      supplier,
      weightLbs,
      freightCostUsd,
      customsTaxDop,
      unitsCount,
      status: 'in_transit',
      estimatedArrival: new Date(Date.now() + 5 * 86400000).toISOString().split('T')[0],
    }

    setShipments([newShipment, ...shipments])
    toast(`Carga ${tracking} registrada. Costo de flete prorrateado: ${money(costPerUnitDop)} por perfume.`)
    setShowModal(false)
    setTracking('')
    setSupplier('')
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
            Seguimiento de compras internacionales, fletes por libra y prorrateo de costo de importación por frasco.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="flex items-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-4 py-2.5 text-xs shadow-lift transition active:scale-95 shrink-0"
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
            {shipments.filter((s) => s.status === 'in_transit').length} embarques
          </p>
          <span className="text-[10px] text-emerald-400 font-mono">En ruta hacia el país</span>
        </div>

        <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-xl">
          <span className="text-[10px] font-bold uppercase tracking-wider text-sand-200/50 block">
            Perfumes en Camino
          </span>
          <p className="font-display text-2xl font-bold text-sand-50 mt-1">
            {shipments.reduce((acc, s) => acc + (s.status === 'in_transit' ? s.unitsCount : 0), 0)} unidades
          </p>
          <span className="text-[10px] text-sand-200/40 font-mono">Próximos ingresos al inventario</span>
        </div>

        <div className="rounded-3xl border border-emerald-500/30 bg-emerald-950/20 p-4 backdrop-blur-xl">
          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300 block">
            Prorrateo Promedio de Flete
          </span>
          <p className="font-display text-2xl font-bold text-emerald-200 mt-1">
            RD$ 385 <span className="text-xs font-normal text-emerald-300/60">/ perfume</span>
          </p>
          <span className="text-[10px] text-emerald-400 font-mono">Flete + Arancel incluido</span>
        </div>
      </div>

      {/* LISTA DE CARGAS */}
      <div className="space-y-3">
        <h2 className="font-display text-lg font-bold text-sand-50">Historial de Embarques & Cargas</h2>

        <div className="grid gap-3 sm:grid-cols-2">
          {shipments.map((s) => {
            const totalDop = s.freightCostUsd * 60.5 + s.customsTaxDop
            const unitImpact = Math.round(totalDop / s.unitsCount)

            return (
              <div
                key={s.id}
                className="rounded-3xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-xl space-y-4 hover:border-white/20 transition shadow-lift"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <span className="text-[10px] font-mono font-bold text-emerald-400 uppercase">
                      {s.courier}
                    </span>
                    <h3 className="font-display text-base font-bold text-sand-50">{s.tracking}</h3>
                    <span className="text-xs text-sand-200/60 block">{s.supplier}</span>
                  </div>

                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                      s.status === 'received'
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                        : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                    }`}
                  >
                    {s.status === 'received' ? '✓ Recibido en tienda' : 'En tránsito'}
                  </span>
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
                className="grid h-7 w-7 place-items-center rounded-full text-sand-200 hover:bg-white/10"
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
                    <option value="Vimenca / Western" className="bg-[#07130b]">Vimenca Courier</option>
                    <option value="CPS Logistics" className="bg-[#07130b]">CPS Logistics</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-sand-200/70 block mb-1">Suplidor de las fragancias</label>
                <input
                  type="text"
                  required
                  placeholder="Ej. FragranceX, JomaShop, Suplidor Dubái..."
                  value={supplier}
                  onChange={(e) => setSupplier(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sand-50 outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-sand-200/70 block mb-1">Peso en Libras (lbs)</label>
                  <input
                    type="number"
                    value={weightLbs}
                    onChange={(e) => setWeightLbs(Number(e.target.value) || 0)}
                    className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 font-mono text-sand-50 outline-none"
                  />
                </div>
                <div>
                  <label className="text-sand-200/70 block mb-1">Cantidad de Frascos (uds)</label>
                  <input
                    type="number"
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
                    value={freightCostUsd}
                    onChange={(e) => setFreightCostUsd(Number(e.target.value) || 0)}
                    className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 font-mono text-sand-50 outline-none"
                  />
                </div>
                <div>
                  <label className="text-sand-200/70 block mb-1">Impuestos / DGA (RD$)</label>
                  <input
                    type="number"
                    value={customsTaxDop}
                    onChange={(e) => setCustomsTaxDop(Number(e.target.value) || 0)}
                    className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 font-mono text-sand-50 outline-none"
                  />
                </div>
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
                  className="w-1/2 rounded-xl py-2.5 text-xs font-semibold text-sand-200 hover:bg-white/10"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="w-1/2 rounded-xl bg-emerald-600 hover:bg-emerald-500 py-2.5 text-xs font-bold text-white shadow active:scale-95"
                >
                  Guardar Carga
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
