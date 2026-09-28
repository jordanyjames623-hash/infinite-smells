'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { Sparkles, Package, Landmark, ShoppingCart, CheckCircle2, X } from 'lucide-react'

export function FirstStepsCard({
  hasProducts = false,
  hasSales = false,
  companyId,
}: {
  hasProducts?: boolean
  hasSales?: boolean
  companyId?: string | null
}) {
  const [closed, setClosed] = useState(true)

  useEffect(() => {
    // Si ya no es un usuario nuevo (ya tiene productos registrados y ventas), no mostrar
    if (hasProducts && hasSales) {
      setClosed(true)
      return
    }

    const storageKey = companyId
      ? `infinite_onboarding_dismissed_${companyId}`
      : 'infinite_onboarding_dismissed'

    try {
      const isDismissed = localStorage.getItem(storageKey) === 'true'
      setClosed(isDismissed)
    } catch {
      setClosed(false)
    }
  }, [hasProducts, hasSales, companyId])

  const handleDismiss = () => {
    const storageKey = companyId
      ? `infinite_onboarding_dismissed_${companyId}`
      : 'infinite_onboarding_dismissed'
    try {
      localStorage.setItem(storageKey, 'true')
    } catch {}
    setClosed(true)
  }

  if (closed) return null

  const completed = (hasProducts ? 1 : 0) + (hasSales ? 1 : 0)

  return (
    <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur-xl shadow-lift relative animate-fade-up">
      <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-[0.25em] text-emerald-400 flex items-center gap-1.5">
            <Sparkles size={12} /> Configuración Inicial
          </span>
          <h2 className="font-display text-lg font-bold text-sand-50 mt-0.5">
            Primeros Pasos para tu Negocio
          </h2>
        </div>
        <div className="flex items-center gap-3">
          <span className="rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-mono font-bold text-emerald-300 border border-emerald-500/30">
            {completed} de 3 completados
          </span>
          <button
            type="button"
            onClick={handleDismiss}
            className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs text-sand-200/50 hover:bg-white/10 hover:text-sand-50 transition"
            title="No volver a mostrar esta guía"
          >
            <X size={12} />
            <span>Ocultar</span>
          </button>
        </div>
      </div>

      <p className="text-xs text-sand-200/60 mt-3">
        Tres cosas y tu tienda queda lista para vender de forma automática:
      </p>

      <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        {/* Paso 1 */}
        <Link
          href="/admin/productos"
          className="flex flex-col justify-between p-4 rounded-2xl border border-white/10 bg-white/[0.02] hover:bg-white/[0.06] transition group"
        >
          <div className="flex items-center justify-between">
            <div className="grid h-8 w-8 place-items-center rounded-xl bg-white/[0.05] text-emerald-400 border border-white/10">
              <Package size={16} />
            </div>
            {hasProducts ? (
              <span className="text-emerald-400 font-bold text-xs flex items-center gap-1">
                <CheckCircle2 size={14} /> Listo
              </span>
            ) : (
              <span className="text-[10px] font-mono text-sand-200/50">Paso 1</span>
            )}
          </div>
          <div className="mt-3">
            <span className="text-sm font-semibold text-sand-50 block group-hover:text-emerald-300 transition">
              Agrega tus perfumes
            </span>
            <span className="text-[11px] text-sand-200/50 mt-0.5 block">
              Define stock, mililitros y precios de venta
            </span>
          </div>
        </Link>

        {/* Paso 2 */}
        <Link
          href="/admin/configuracion"
          className="flex flex-col justify-between p-4 rounded-2xl border border-white/10 bg-white/[0.02] hover:bg-white/[0.06] transition group"
        >
          <div className="flex items-center justify-between">
            <div className="grid h-8 w-8 place-items-center rounded-xl bg-white/[0.05] text-sand-100 border border-white/10">
              <Landmark size={16} />
            </div>
            <span className="text-[10px] font-mono text-sand-200/50">Paso 2</span>
          </div>
          <div className="mt-3">
            <span className="text-sm font-semibold text-sand-50 block group-hover:text-emerald-300 transition">
              Confirma cómo te pagan
            </span>
            <span className="text-[11px] text-sand-200/50 mt-0.5 block">
              Efectivo, transferencias bancarias o tarjeta
            </span>
          </div>
        </Link>

        {/* Paso 3 */}
        <Link
          href="/admin/venta"
          className="flex flex-col justify-between p-4 rounded-2xl border border-white/10 bg-white/[0.02] hover:bg-white/[0.06] transition group"
        >
          <div className="flex items-center justify-between">
            <div className="grid h-8 w-8 place-items-center rounded-xl bg-white/[0.05] text-amber-400 border border-white/10">
              <ShoppingCart size={16} />
            </div>
            {hasSales ? (
              <span className="text-emerald-400 font-bold text-xs flex items-center gap-1">
                <CheckCircle2 size={14} /> Listo
              </span>
            ) : (
              <span className="text-[10px] font-mono text-sand-200/50">Paso 3</span>
            )}
          </div>
          <div className="mt-3">
            <span className="text-sm font-semibold text-sand-50 block group-hover:text-emerald-300 transition">
              Haz tu primera venta
            </span>
            <span className="text-[11px] text-sand-200/50 mt-0.5 block">
              Genera tu primer ticket listo para WhatsApp
            </span>
          </div>
        </Link>
      </div>
    </div>
  )
}
