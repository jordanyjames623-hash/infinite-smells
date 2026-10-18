'use client'

import { useEffect, useState } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import {
  Moon,
  Sun,
  RotateCcw,
  SlidersHorizontal,
  X,
  MapPin,
  Phone,
  User,
  ShieldCheck,
  Truck,
  CheckCircle2,
  Sparkles,
} from 'lucide-react'

interface CatalogSettingsModalProps {
  onResetFilters?: () => void
}

export function CatalogSettingsModal({ onResetFilters }: CatalogSettingsModalProps) {
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const tenantMatch = pathname.match(/^\/(?:catalogo|tienda)\/([^/?#]+)/)
  const tenantFromPath = tenantMatch && tenantMatch[1] !== 'infinite-smells' ? tenantMatch[1] : null
  const tenantFromQuery = searchParams ? searchParams.get('empresa') || searchParams.get('c') : null
  const activeTenant = tenantFromPath || (tenantFromQuery && tenantFromQuery !== 'infinite-smells' ? tenantFromQuery : null)

  const [open, setOpen] = useState(false)
  const [darkMode, setDarkMode] = useState(false)

  // Sincronizar tema con documentElement
  useEffect(() => {
    const isDark = localStorage.getItem('infinite_theme') === 'dark'
    setDarkMode(isDark)
    if (isDark) {
      document.documentElement.classList.add('dark')
    } else {
      document.documentElement.classList.remove('dark')
    }
  }, [])

  const toggleTheme = (dark: boolean) => {
    setDarkMode(dark)
    if (dark) {
      document.documentElement.classList.add('dark')
      localStorage.setItem('infinite_theme', 'dark')
    } else {
      document.documentElement.classList.remove('dark')
      localStorage.setItem('infinite_theme', 'light')
    }
  }

  const handleFullReset = () => {
    if (confirm('¿Deseas reiniciar la sesión? Esto vaciará el carrito y restablecerá el tema y filtros.')) {
      // 1. Limpiar carrito en localStorage
      localStorage.removeItem('infinite_cart')
      localStorage.removeItem('cart')
      localStorage.removeItem('cart_items')
      localStorage.removeItem('infinite_smells_cart')

      // 2. Restablecer tema
      toggleTheme(false)

      // 3. Resetear filtros
      if (onResetFilters) onResetFilters()

      setOpen(false)
      window.location.reload()
    }
  }

  return (
    <>
      {/* Botón flotante: en móvil se ubica separado justo debajo de la barra principal (top-[92px]); en desktop en la esquina superior (sm:top-4 sm:right-6) */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Opciones e Información"
        className="fixed top-[92px] right-3.5 sm:top-4 sm:right-6 z-40 flex items-center gap-1.5 rounded-full bg-white/70 hover:bg-white text-army-950 px-3.5 py-1.5 text-xs font-medium shadow-sm backdrop-blur-md transition-all duration-200 hover:scale-105 active:scale-95 border border-black/10 dark:bg-army-950/90 dark:text-sand-50 dark:border-white/20 dark:hover:bg-black cursor-pointer"
      >
        <SlidersHorizontal size={15} />
        <span>Opciones & Info</span>
      </button>

      {/* Drawer / Modal Lateral */}
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs transition-opacity animate-in fade-in duration-200">
          <div
            className="relative flex h-full w-full max-w-sm flex-col justify-between bg-white p-5 shadow-2xl overflow-y-auto transition-transform duration-300 dark:bg-[#121212] dark:text-sand-100"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Cabecera */}
            <div>
              <div className="flex items-center justify-between border-b border-black/10 pb-3 dark:border-white/10">
                <div className="flex items-center gap-2">
                  <div className="rounded-lg bg-black/5 p-1.5 dark:bg-white/10">
                    <SlidersHorizontal size={17} />
                  </div>
                  <h3 className="font-display font-semibold text-base">Opciones & Ajustes</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-full p-1.5 text-black/50 hover:bg-black/5 hover:text-black dark:text-white/60 dark:hover:bg-white/10"
                >
                  <X size={18} />
                </button>
              </div>

              {/* SECCIÓN 1: APARIENCIA (TEMA) */}
              <div className="mt-5 space-y-2">
                <label className="text-xs font-bold uppercase tracking-wider text-black/45 dark:text-white/45">
                  Apariencia
                </label>
                <div className="grid grid-cols-2 gap-2 rounded-xl bg-black/5 p-1 dark:bg-white/5">
                  <button
                    type="button"
                    onClick={() => toggleTheme(false)}
                    className={`flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-semibold transition ${
                      !darkMode
                        ? 'bg-white text-army-950 shadow-sm dark:bg-zinc-800'
                        : 'text-black/60 hover:text-black dark:text-white/60'
                    }`}
                  >
                    <Sun size={15} />
                    <span>Claro</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleTheme(true)}
                    className={`flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-semibold transition ${
                      darkMode
                        ? 'bg-army-900 text-white shadow-sm dark:bg-zinc-700'
                        : 'text-black/60 hover:text-black dark:text-white/60'
                    }`}
                  >
                    <Moon size={15} />
                    <span>Oscuro</span>
                  </button>
                </div>
              </div>

              {/* SECCIÓN 2: REINICIO / REFRESH */}
              <div className="mt-5 space-y-2">
                <label className="text-xs font-bold uppercase tracking-wider text-black/45 dark:text-white/45">
                  Restablecer
                </label>
                <button
                  type="button"
                  onClick={handleFullReset}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-red-200/80 bg-red-50/50 py-2.5 text-xs font-semibold text-red-700 transition hover:bg-red-100/80 active:scale-98 dark:border-red-900/40 dark:bg-red-950/20 dark:text-red-400"
                >
                  <RotateCcw size={14} />
                  <span>Vaciar carrito y reiniciar filtros</span>
                </button>
              </div>

              {/* SECCIÓN 3: INFORMACIÓN DEL NEGOCIO */}
              <div className="mt-6 border-t border-black/10 pt-5 dark:border-white/10 space-y-4">
                <label className="text-xs font-bold uppercase tracking-wider text-black/45 dark:text-white/45 block">
                  {activeTenant ? 'Sobre la Tienda' : 'Sobre el Negocio'}
                </label>

                {activeTenant ? (
                  <div className="flex items-center gap-3 rounded-2xl bg-black/[0.03] p-3.5 dark:bg-white/[0.04]">
                    <div className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-tr from-emerald-600 to-army-800 text-lg font-bold text-white shadow-md">
                      {activeTenant.slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <div className="text-xs text-black/45 dark:text-white/50 font-medium">Tienda Oficial</div>
                      <div className="font-display text-base font-bold text-army-950 dark:text-sand-100 capitalize">
                        {activeTenant.replace(/-/g, ' ')}
                      </div>
                      <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold mt-0.5">
                        Catálogo activo en línea
                      </p>
                    </div>
                  </div>
                ) : (
                  <>
                    {/* Perfil Jordany Castaños */}
                    <div className="flex items-center gap-3 rounded-2xl bg-black/[0.03] p-3 dark:bg-white/[0.04]">
                      <div className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-amber-600 to-army-800 text-lg font-bold text-white shadow-md ring-2 ring-amber-400/40">
                        JC
                      </div>
                      <div>
                        <div className="text-xs text-black/45 dark:text-white/50 font-medium">Fundador & Gestión</div>
                        <div className="font-display text-base font-bold text-army-950 dark:text-sand-100">
                          Jordany Castaños
                        </div>
                      </div>
                    </div>

                    {/* Datos de contacto y ubicación */}
                    <div className="space-y-2 text-xs">
                      <div className="flex items-start gap-2.5 rounded-xl border border-black/5 bg-sand-50/60 p-2.5 dark:border-white/5 dark:bg-white/[0.02]">
                        <MapPin size={16} className="shrink-0 text-amber-700 dark:text-amber-400 mt-0.5" />
                        <div>
                          <div className="font-semibold">Ubicación principal:</div>
                          <div className="text-black/60 dark:text-white/70">San Francisco de Macorís, Rep. Dom.</div>
                        </div>
                      </div>

                      <a
                        href="https://wa.me/18092498196"
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-start gap-2.5 rounded-xl border border-black/5 bg-sand-50/60 p-2.5 transition hover:bg-amber-50/80 dark:border-white/5 dark:bg-white/[0.02]"
                      >
                        <Phone size={16} className="shrink-0 text-emerald-600 dark:text-emerald-400 mt-0.5" />
                        <div>
                          <div className="font-semibold">Teléfono / WhatsApp:</div>
                          <div className="text-black/70 dark:text-white/80 font-mono">809-249-8196</div>
                        </div>
                      </a>
                    </div>

                    {/* Frase institucional */}
                    <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 text-xs leading-relaxed text-black/80 dark:text-sand-200">
                      <p className="font-medium italic">
                        “Infinite Smells se dedica a la venta de productos 100% originales garantizando la máxima calidad en cada una de sus fragancias.”
                      </p>
                    </div>
                  </>
                )}

                {/* Badges de confianza */}
                <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                  <div className="flex items-center gap-1.5 rounded-lg bg-black/[0.02] p-2 dark:bg-white/[0.03]">
                    <Truck size={14} className="text-army-800 dark:text-amber-400" />
                    <span>Envíos directos</span>
                  </div>
                  <div className="flex items-center gap-1.5 rounded-lg bg-black/[0.02] p-2 dark:bg-white/[0.03]">
                    <ShieldCheck size={14} className="text-emerald-600 dark:text-emerald-400" />
                    <span>Garantía de calidad</span>
                  </div>
                  <div className="flex items-center gap-1.5 rounded-lg bg-black/[0.02] p-2 dark:bg-white/[0.03]">
                    <CheckCircle2 size={14} className="text-blue-600 dark:text-blue-400" />
                    <span>Compra segura</span>
                  </div>
                  <div className="flex items-center gap-1.5 rounded-lg bg-black/[0.02] p-2 dark:bg-white/[0.03]">
                    <Sparkles size={14} className="text-amber-600 dark:text-amber-400" />
                    <span>Atención por WhatsApp</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Pie del modal */}
            <div className="pt-4 border-t border-black/5 dark:border-white/10 text-center">
              <span className="text-[10px] text-black/40 dark:text-white/40 uppercase tracking-widest font-mono">
                {activeTenant ? activeTenant.replace(/-/g, ' ').toUpperCase() : 'Infinite Smells'} © {new Date().getFullYear()}
              </span>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
