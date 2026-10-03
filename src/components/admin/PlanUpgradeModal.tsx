'use client'

import { Sparkles, Check, X, PhoneCall } from 'lucide-react'

export function PlanUpgradeModal({
  isOpen,
  onClose,
  companyName = 'Mi Tienda',
  currentLimitMsg = 'Has alcanzado el límite de 50 productos del Plan Free.',
}: {
  isOpen: boolean
  onClose: () => void
  companyName?: string
  currentLimitMsg?: string
}) {
  if (!isOpen) return null

  const handleWhatsAppUpgrade = () => {
    const msg = encodeURIComponent(
      `Hola Jordany, deseo mejorar el plan en Infinite Platform para mi negocio "${companyName}". Me interesa subir a Plan Pro (RD$ 500/mes) o Enterprise (RD$ 1,000/mes) para ampliar catálogo y módulos.`
    )
    window.open(`https://wa.me/18092498196?text=${msg}`, '_blank')
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-md animate-fade-in">
      <div className="w-full max-w-lg rounded-3xl border border-emerald-500/30 bg-[#07130b] p-6 shadow-2xl text-sand-50 space-y-5 animate-sheet-in">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-xl bg-amber-500/20 text-amber-300 font-bold border border-amber-500/30">
              <Sparkles size={16} />
            </span>
            <span className="font-mono font-bold text-xs uppercase tracking-wider text-amber-300">
              Límite del Plan Free
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1 text-sand-200/50 hover:bg-white/10 hover:text-white transition cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="space-y-2">
          <h3 className="font-display text-xl font-bold text-sand-50">
            ¡Haz crecer tu negocio sin límites!
          </h3>
          <p className="text-xs text-sand-200/70 leading-relaxed">
            {currentLimitMsg} Actualiza a <strong>Plan Pro (RD$ 500/mes)</strong> o <strong>Plan Enterprise (RD$ 1,000/mes)</strong> para desbloquear inventario ampliado, decants y herramientas financieras avanzadas.
          </p>
        </div>

        {/* COMPARATIVA DE BENEFICIOS */}
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/20 p-4 space-y-2.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-bold text-emerald-300 block">¿Qué obtienes con el Plan Pro?</span>
            <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-mono font-bold text-emerald-300">
              RD$ 500 / mes
            </span>
          </div>
          <div className="space-y-1.5 text-sand-200/80 pt-1">
            <div className="flex items-center gap-2">
              <Check size={14} className="text-emerald-400 shrink-0" />
              <span>Hasta 100 productos en catálogo y 2 sucursales</span>
            </div>
            <div className="flex items-center gap-2">
              <Check size={14} className="text-emerald-400 shrink-0" />
              <span>Módulo especializado de Decants y deducción automática de stock</span>
            </div>
            <div className="flex items-center gap-2">
              <Check size={14} className="text-emerald-400 shrink-0" />
              <span>Caja & Turnos (Apertura y Arqueo Z) y Salud de Precios</span>
            </div>
            <div className="flex items-center gap-2">
              <Check size={14} className="text-emerald-400 shrink-0" />
              <span>Hasta 3 usuarios/empleados y roles de permisos</span>
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-center gap-2.5 pt-2">
          <button
            type="button"
            onClick={handleWhatsAppUpgrade}
            className="w-full flex items-center justify-center gap-2 rounded-2xl bg-emerald-500 hover:bg-emerald-400 !text-black font-extrabold py-3.5 text-xs shadow-lift transition active:scale-95 border border-emerald-400 cursor-pointer"
          >
            <PhoneCall size={15} className="!text-black stroke-[2.5]" />
            <span className="!text-black font-extrabold">Mejorar mi Plan por WhatsApp</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto rounded-2xl border border-white/10 px-4 py-3 text-xs font-semibold text-sand-200 hover:bg-white/5 transition cursor-pointer"
          >
            Continuar en Free
          </button>
        </div>
      </div>
    </div>
  )
}
