'use client'

import { useState } from 'react'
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
} from 'lucide-react'
import { useAdmin } from '@/components/admin/AdminContext'
import { money } from '@/lib/format'

interface MotherBottle {
  id: string
  name: string
  brand: string
  bottleVolumeMl: number
  remainingMl: number
  bottleCost: number
  bottlePrice: number
  price5ml: number
  price10ml: number
}

const INITIAL_BOTTLES: MotherBottle[] = [
  {
    id: 'mb-1',
    name: '212 VIP Black',
    brand: 'Carolina Herrera',
    bottleVolumeMl: 100,
    remainingMl: 75,
    bottleCost: 4500,
    bottlePrice: 6350,
    price5ml: 618,
    price10ml: 1150,
  },
  {
    id: 'mb-2',
    name: 'Bad Boy Cobalt Elixir',
    brand: 'Carolina Herrera',
    bottleVolumeMl: 100,
    remainingMl: 40,
    bottleCost: 5200,
    bottlePrice: 7400,
    price5ml: 750,
    price10ml: 1390,
  },
  {
    id: 'mb-3',
    name: 'Supremacy In Oud',
    brand: 'Afnan',
    bottleVolumeMl: 100,
    remainingMl: 90,
    bottleCost: 2400,
    bottlePrice: 3800,
    price5ml: 450,
    price10ml: 850,
  },
  {
    id: 'mb-4',
    name: 'Yara EDP',
    brand: 'Lattafa',
    bottleVolumeMl: 100,
    remainingMl: 15,
    bottleCost: 2100,
    bottlePrice: 3500,
    price5ml: 400,
    price10ml: 750,
  },
  {
    id: 'mb-5',
    name: 'Aventus',
    brand: 'Creed',
    bottleVolumeMl: 100,
    remainingMl: 60,
    bottleCost: 18000,
    bottlePrice: 24500,
    price5ml: 2200,
    price10ml: 4100,
  },
]

export default function DecantsPage() {
  const { toast } = useAdmin()
  const [bottles, setBottles] = useState<MotherBottle[]>(INITIAL_BOTTLES)

  // Calculadora interactiva
  const [calcSelectedId, setCalcSelectedId] = useState<string>(INITIAL_BOTTLES[0].id)
  const [calcDecantSize, setCalcDecantSize] = useState<number>(5)
  const [vialAtomizerCost, setVialAtomizerCost] = useState<number>(45) // Costo del frasquito de vidrio + atomizador

  // Modal para decantar mililitros
  const [decantingBottle, setDecantingBottle] = useState<MotherBottle | null>(null)
  const [mlToDecant, setMlToDecant] = useState<number>(10)

  const selectedBottle = bottles.find((b) => b.id === calcSelectedId) || bottles[0]

  // Cálculos de la calculadora
  const costPerMl = selectedBottle.bottleCost / selectedBottle.bottleVolumeMl
  const liquidCost = costPerMl * calcDecantSize
  const totalDecantCost = liquidCost + vialAtomizerCost
  const salePrice = calcDecantSize === 5 ? selectedBottle.price5ml : selectedBottle.price10ml
  const netProfit = salePrice - totalDecantCost
  const profitMarginPercent = salePrice > 0 ? ((netProfit / salePrice) * 100).toFixed(1) : '0'

  const handleApplyDecant = () => {
    if (!decantingBottle) return
    if (mlToDecant <= 0 || mlToDecant > decantingBottle.remainingMl) {
      return toast('La cantidad de ml supera el volumen disponible en el frasco', 'err')
    }

    setBottles((prev) =>
      prev.map((b) =>
        b.id === decantingBottle.id
          ? { ...b, remainingMl: Math.max(0, b.remainingMl - mlToDecant) }
          : b,
      ),
    )

    toast(
      `¡Se decantaron ${mlToDecant}ml de ${decantingBottle.name}! Quedan ${
        decantingBottle.remainingMl - mlToDecant
      }ml en el frasco madre.`,
    )
    setDecantingBottle(null)
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-20 animate-fade-in">
      {/* CABECERA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <span className="text-xs font-mono font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
            <Pipette size={14} /> Gestión de Perfumería
          </span>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-sand-50 mt-1">
            Módulo de Decants
          </h1>
          <p className="text-xs sm:text-sm text-sand-200/60 mt-1">
            Control de mililitros de frascos matriz, rendimiento de atomización y calculadora de rentabilidad por vial.
          </p>
        </div>

        <Link
          href="/admin/inventario"
          className="self-start rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-sand-200 hover:bg-white/10 transition"
        >
          ← Ir a Inventario General
        </Link>
      </div>

      {/* CALCULADORA DE RENTABILIDAD POR DECANT */}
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
            <label className="text-[11px] font-semibold text-sand-200/60 block mb-1">Perfume matriz</label>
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

      {/* LISTA DE FRASCOS MADRE */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-sand-50">Frascos Matrices en Operación</h2>
          <span className="text-xs text-sand-200/50">{bottles.length} frascos activos</span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {bottles.map((b) => {
            const pctRemaining = (b.remainingMl / b.bottleVolumeMl) * 100
            const isLow = b.remainingMl <= 20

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
                    {isLow && (
                      <span className="flex items-center gap-1 rounded-full bg-rose-500/20 px-2 py-0.5 text-[9px] font-bold text-rose-300 border border-rose-500/30">
                        <AlertTriangle size={11} /> Casi agotado
                      </span>
                    )}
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
      </div>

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
