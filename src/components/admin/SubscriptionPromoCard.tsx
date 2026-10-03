'use client'

import { useState } from 'react'
import { Sparkles, ArrowUpRight, Check, X, ShieldCheck, Zap, Crown, Building2 } from 'lucide-react'
import type { Company } from '@/lib/types'

interface SubscriptionPromoCardProps {
  company?: Company | null
  userEmail?: string | null
}

export function SubscriptionPromoCard({ company, userEmail }: SubscriptionPromoCardProps) {
  const [showModal, setShowModal] = useState(false)

  const currentPlan = (company?.plan_id || 'free').toLowerCase()
  // A los que tienen business o enterprise NO se les muestra la promoción
  const isBusiness = currentPlan === 'business' || currentPlan === 'enterprise'

  if (isBusiness) {
    return null
  }

  const isPro = currentPlan === 'pro'
  const companyName = company?.name || 'Mi Empresa'
  const companyMail = company?.email || userEmail || 'No especificado'
  const companyId = company?.id || 'N/A'
  const currentPlanLabel = isPro ? 'Plan Pro' : 'Plan Free'
  const targetUpgradeLabel = isPro ? 'Plan Business' : 'Plan Pro o Business'

  const buildWhatsAppUrl = (targetPlan?: string) => {
    const planToRequest = targetPlan || targetUpgradeLabel
    const msg = encodeURIComponent(
      `¡Hola! Deseo subir de suscripción en Infinite Platform.\n\n` +
      `📌 *Datos de la Empresa:*\n` +
      `• Nombre: ${companyName}\n` +
      `• Correo: ${companyMail}\n` +
      `• ID Empresa: ${companyId}\n` +
      `• Plan Actual: ${currentPlanLabel}\n` +
      `• Deseo subir a: ${planToRequest}\n\n` +
      `Por favor indíquenme los pasos para activar el nuevo plan.`
    )
    return `https://wa.me/18092498196?text=${msg}`
  }

  return (
    <>
      {/* BANNER PROMOCIONAL EN INICIO */}
      <div className="relative isolate overflow-hidden rounded-[28px] border border-amber-500/30 bg-gradient-to-r from-amber-950/40 via-emerald-950/40 to-black/60 p-5 sm:p-6 backdrop-blur-2xl shadow-lift">
        <div aria-hidden className="pointer-events-none absolute -right-10 -top-10 h-44 w-44 rounded-full bg-amber-500/10 blur-[70px]" />
        <div aria-hidden className="pointer-events-none absolute -left-10 -bottom-10 h-44 w-44 rounded-full bg-emerald-500/10 blur-[70px]" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="space-y-2 max-w-xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-300 border border-amber-500/30 shadow-xs">
                <Sparkles size={12} className="text-amber-400" />
                Mejora tu Suscripción
              </span>
              <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-semibold text-sand-200/80 border border-white/10">
                Plan actual: <strong className="text-white">{currentPlanLabel}</strong>
              </span>
            </div>

            <h3 className="font-display text-lg sm:text-xl font-bold text-sand-50 tracking-tight">
              {isPro
                ? '¿Deseas escalar a Plan Business sin límites operativos?'
                : '¿Deseas subir de plan y desbloquear todo el potencial de tu negocio?'}
            </h3>

            <p className="text-xs text-sand-200/80 leading-relaxed">
              {isPro
                ? 'Obtén productos y sucursales ilimitadas, panel fiscal para contador (DGII 606/607), gestión de cargas/fletes y soporte prioritario.'
                : 'Amplía tu catálogo hasta 400 productos, activa decants en mililitros, control de turnos en caja, comisiones, cuentas por cobrar y más.'}
            </p>
          </div>

          {/* BOTONES DE ACCIÓN: WHATSAPP + VER MÁS */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowModal(true)}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-2xl border border-white/15 bg-white/[0.06] hover:bg-white/10 px-4 py-3 text-xs font-bold text-sand-100 transition active:scale-95 shadow-sm cursor-pointer"
            >
              <span>Ver más</span>
              <ArrowUpRight size={14} className="text-sand-200/60" />
            </button>

            <a
              href={buildWhatsAppUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 !text-black font-extrabold px-5 py-3 text-xs shadow-lift transition-all active:scale-95 border border-emerald-400/40"
            >
              <Zap size={14} className="!text-black fill-black" />
              <span>Subir de suscripción</span>
            </a>
          </div>
        </div>
      </div>

      {/* MODAL COMPARATIVA DE LAS 3 SUSCRIPCIONES (VER MÁS) */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 sm:p-5 backdrop-blur-md animate-fade-in overflow-y-auto">
          <div className="relative my-auto w-full max-w-4xl rounded-[32px] border border-white/15 bg-[#07130b] p-6 sm:p-8 text-sand-50 shadow-2xl animate-sheet-in space-y-6 max-h-[92vh] overflow-y-auto">
            {/* Header Modal */}
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="grid h-8 w-8 place-items-center rounded-xl bg-amber-500/20 text-amber-300 font-bold border border-amber-500/30">
                    <Crown size={17} />
                  </span>
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-sand-50">
                    Comparativa de Suscripciones
                  </h2>
                </div>
                <p className="mt-1 text-xs text-sand-200/70">
                  Compara las diferencias de cada plan y elige el que mejor impulse el crecimiento de tu tienda.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="grid h-9 w-9 place-items-center rounded-full text-sand-200/60 hover:bg-white/10 hover:text-white transition cursor-pointer"
                title="Cerrar"
              >
                <X size={18} />
              </button>
            </div>

            {/* TABLA / CUADRÍCULA DE LOS 3 PLANES */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* 1. PLAN FREE */}
              <div
                className={`relative flex flex-col justify-between rounded-3xl border p-5 transition-all ${
                  currentPlan === 'free' || currentPlan === 'basic'
                    ? 'border-emerald-500/50 bg-emerald-950/20 ring-1 ring-emerald-500/30'
                    : 'border-white/10 bg-white/[0.02]'
                }`}
              >
                {currentPlan === 'free' || currentPlan === 'basic' ? (
                  <span className="absolute -top-2.5 right-4 rounded-full bg-emerald-500/90 text-black text-[9px] font-black px-2.5 py-0.5 uppercase tracking-wider shadow">
                    Tu Plan Actual
                  </span>
                ) : null}

                <div>
                  <h4 className="font-display text-base font-bold text-sand-50">Plan Free</h4>
                  <p className="text-[11px] text-sand-200/60 mt-0.5">Para emprendimientos y pruebas iniciales</p>

                  <div className="mt-4 pb-4 border-b border-white/10">
                    <span className="font-display text-3xl font-extrabold text-sand-50">RD$ 0</span>
                    <span className="text-xs text-sand-200/50 ml-1">/ mes</span>
                  </div>

                  <ul className="mt-4 space-y-2.5 text-xs text-sand-200/80">
                    <li className="flex items-start gap-2">
                      <Check size={14} className="text-emerald-400 mt-0.5 shrink-0" />
                      <span>Hasta <strong>25 productos</strong> en catálogo</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check size={14} className="text-emerald-400 mt-0.5 shrink-0" />
                      <span><strong>1 sucursal</strong> física o virtual</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check size={14} className="text-emerald-400 mt-0.5 shrink-0" />
                      <span><strong>1 usuario</strong> administrador</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check size={14} className="text-emerald-400 mt-0.5 shrink-0" />
                      <span>Catálogo web público activo</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check size={14} className="text-emerald-400 mt-0.5 shrink-0" />
                      <span>Punto de venta (POS) mostrador</span>
                    </li>
                    <li className="flex items-start gap-2 opacity-50 text-sand-200/50 line-through">
                      <X size={14} className="mt-0.5 shrink-0" />
                      <span>Módulo de Decants & Mililitros</span>
                    </li>
                    <li className="flex items-start gap-2 opacity-50 text-sand-200/50 line-through">
                      <X size={14} className="mt-0.5 shrink-0" />
                      <span>Arqueo de Caja & Turnos</span>
                    </li>
                    <li className="flex items-start gap-2 opacity-50 text-sand-200/50 line-through">
                      <X size={14} className="mt-0.5 shrink-0" />
                      <span>Cuentas por cobrar y deudas</span>
                    </li>
                  </ul>
                </div>

                <div className="mt-6 pt-4 border-t border-white/5">
                  <span className="block text-center text-xs font-semibold text-sand-200/40">
                    {currentPlan === 'free' || currentPlan === 'basic' ? 'Activo en este negocio' : 'Plan Básico'}
                  </span>
                </div>
              </div>

              {/* 2. PLAN PRO */}
              <div
                className={`relative flex flex-col justify-between rounded-3xl border p-5 transition-all ${
                  isPro
                    ? 'border-purple-500/50 bg-purple-950/25 ring-1 ring-purple-500/30'
                    : 'border-emerald-500/40 bg-gradient-to-b from-emerald-950/30 to-black/40 shadow-lift'
                }`}
              >
                {isPro ? (
                  <span className="absolute -top-2.5 right-4 rounded-full bg-purple-400 text-black text-[9px] font-black px-2.5 py-0.5 uppercase tracking-wider shadow">
                    Tu Plan Actual
                  </span>
                ) : (
                  <span className="absolute -top-2.5 right-4 rounded-full bg-amber-400 text-black text-[9px] font-black px-2.5 py-0.5 uppercase tracking-wider shadow">
                    Más Popular
                  </span>
                )}

                <div>
                  <div className="flex items-center gap-1.5">
                    <ShieldCheck size={16} className="text-purple-400" />
                    <h4 className="font-display text-base font-bold text-sand-50">Plan Pro</h4>
                  </div>
                  <p className="text-[11px] text-sand-200/60 mt-0.5">Para perfumerías en constante crecimiento</p>

                  <div className="mt-4 pb-4 border-b border-white/10">
                    <span className="font-display text-3xl font-extrabold text-emerald-400">RD$ 1,950</span>
                    <span className="text-xs text-sand-200/50 ml-1">/ mes</span>
                  </div>

                  <ul className="mt-4 space-y-2.5 text-xs text-sand-200/80">
                    <li className="flex items-start gap-2">
                      <Check size={14} className="text-emerald-400 mt-0.5 shrink-0" />
                      <span>Hasta <strong>400 productos</strong> en catálogo</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check size={14} className="text-emerald-400 mt-0.5 shrink-0" />
                      <span>Hasta <strong>2 sucursales</strong> activas</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check size={14} className="text-emerald-400 mt-0.5 shrink-0" />
                      <span>Hasta <strong>3 usuarios</strong> y empleados</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check size={14} className="text-emerald-400 mt-0.5 shrink-0" />
                      <span><strong>Decants & Mililitros</strong> (fraccionamiento automático)</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check size={14} className="text-emerald-400 mt-0.5 shrink-0" />
                      <span><strong>Caja & Turnos</strong> (Apertura y Arqueo Z)</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check size={14} className="text-emerald-400 mt-0.5 shrink-0" />
                      <span><strong>Cuentas por Cobrar & Pagar</strong> (Créditos)</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check size={14} className="text-emerald-400 mt-0.5 shrink-0" />
                      <span>Compras & Proveedores</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check size={14} className="text-emerald-400 mt-0.5 shrink-0" />
                      <span>Colaboradores & Comisiones</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check size={14} className="text-emerald-400 mt-0.5 shrink-0" />
                      <span>Salud de Precios y márgenes mínimos</span>
                    </li>
                  </ul>
                </div>

                <div className="mt-6 pt-4 border-t border-white/5">
                  {isPro ? (
                    <span className="block text-center text-xs font-semibold text-purple-300">
                      Plan activo en tu empresa
                    </span>
                  ) : (
                    <a
                      href={buildWhatsAppUrl('Plan Pro')}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-center gap-1.5 w-full rounded-2xl bg-emerald-500 hover:bg-emerald-400 !text-black font-extrabold py-2.5 text-xs shadow-md transition active:scale-95"
                    >
                      <Zap size={13} className="fill-black" />
                      <span>Elegir Plan Pro</span>
                    </a>
                  )}
                </div>
              </div>

              {/* 3. PLAN BUSINESS / ENTERPRISE */}
              <div className="relative flex flex-col justify-between rounded-3xl border border-amber-500/40 bg-gradient-to-b from-amber-950/30 to-black/50 p-5 shadow-lift">
                <span className="absolute -top-2.5 right-4 rounded-full bg-gradient-to-r from-amber-400 to-orange-400 text-black text-[9px] font-black px-2.5 py-0.5 uppercase tracking-wider shadow">
                  Ilimitado VIP
                </span>

                <div>
                  <div className="flex items-center gap-1.5">
                    <Crown size={16} className="text-amber-400" />
                    <h4 className="font-display text-base font-bold text-sand-50">Plan Business</h4>
                  </div>
                  <p className="text-[11px] text-sand-200/60 mt-0.5">Para mayoristas, cadenas de tiendas y empresas</p>

                  <div className="mt-4 pb-4 border-b border-white/10">
                    <span className="font-display text-3xl font-extrabold text-amber-300">RD$ 3,950</span>
                    <span className="text-xs text-sand-200/50 ml-1">/ mes</span>
                  </div>

                  <ul className="mt-4 space-y-2.5 text-xs text-sand-200/80">
                    <li className="flex items-start gap-2">
                      <Check size={14} className="text-amber-400 mt-0.5 shrink-0" />
                      <span><strong>Productos ILIMITADOS</strong></span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check size={14} className="text-amber-400 mt-0.5 shrink-0" />
                      <span><strong>Sucursales ILIMITADAS</strong></span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check size={14} className="text-amber-400 mt-0.5 shrink-0" />
                      <span><strong>Usuarios y empleados ILIMITADOS</strong></span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check size={14} className="text-amber-400 mt-0.5 shrink-0" />
                      <span><strong>Todo lo del Plan Pro</strong> incluido</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check size={14} className="text-amber-400 mt-0.5 shrink-0" />
                      <span><strong>Cargas & Envíos</strong> (Fletes aéreos y marítimos)</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check size={14} className="text-amber-400 mt-0.5 shrink-0" />
                      <span><strong>Panel de Contador DGII</strong> (606, 607, ITBIS)</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check size={14} className="text-amber-400 mt-0.5 shrink-0" />
                      <span>Matriz de Roles y Permisos avanzados</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check size={14} className="text-amber-400 mt-0.5 shrink-0" />
                      <span>Centro de Auditoría y trazabilidad</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check size={14} className="text-amber-400 mt-0.5 shrink-0" />
                      <span>Importación y exportación masiva Excel/CSV</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Check size={14} className="text-amber-400 mt-0.5 shrink-0" />
                      <span>Soporte prioritario VIP directo por WhatsApp</span>
                    </li>
                  </ul>
                </div>

                <div className="mt-6 pt-4 border-t border-white/5">
                  <a
                    href={buildWhatsAppUrl('Plan Business')}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-1.5 w-full rounded-2xl bg-gradient-to-r from-amber-400 to-orange-400 hover:from-amber-300 hover:to-orange-300 !text-black font-extrabold py-2.5 text-xs shadow-md transition active:scale-95"
                  >
                    <Crown size={13} className="fill-black" />
                    <span>Elegir Plan Business</span>
                  </a>
                </div>
              </div>
            </div>

            {/* Footer Modal con botón de contacto general */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-white/10 pt-4">
              <p className="text-xs text-sand-200/60 text-center sm:text-left">
                ¿Tienes dudas o requieres un plan personalizado para tu cadena? Habla con nosotros.
              </p>
              <div className="flex items-center gap-3 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="flex-1 sm:flex-none rounded-2xl border border-white/10 px-4 py-2.5 text-xs font-semibold text-sand-200 hover:bg-white/5 transition cursor-pointer"
                >
                  Cerrar
                </button>
                <a
                  href={buildWhatsAppUrl()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 !text-black font-extrabold px-4 py-2.5 text-xs shadow transition active:scale-95"
                >
                  <Building2 size={14} className="stroke-[2.5]" />
                  <span>Contactar Asesor</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
