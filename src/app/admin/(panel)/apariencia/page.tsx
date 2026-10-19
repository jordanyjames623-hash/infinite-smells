'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useAdmin } from '@/components/admin/AdminContext'
import { Badge, LiquidCard, Loading, PageTitle } from '@/components/admin/ui'
import { useLoad } from '@/components/admin/hooks'
import { listTemplatesAction, setActiveTemplateAction } from '@/actions/templates'
import type { VisualTemplate } from '@/lib/types'
import {
  Palette,
  CheckCircle2,
  Sparkles,
  RotateCcw,
  ExternalLink,
  Eye,
  Check,
  ShieldAlert,
  ArrowRight,
  Layers,
  Store,
} from 'lucide-react'

export default function ClientAparienciaPage() {
  const { company, companyId, toast, reloadCompany } = useAdmin()

  const [activeId, setActiveId] = useState<string | null>(company?.active_template_id || null)
  const [activatingId, setActivatingId] = useState<string | null>(null)

  // Carga de plantillas asignadas a esta empresa
  const templatesData = useLoad(async () => {
    const res = await listTemplatesAction(company?.id || companyId)
    if (!res.success) {
      toast(res.error || 'Error al cargar plantillas asignadas', 'err')
      return { templates: [], activeTemplateId: null }
    }
    if (res.activeTemplateId !== undefined) {
      setActiveId(res.activeTemplateId)
    }
    return {
      templates: (res.templates || []) as VisualTemplate[],
      activeTemplateId: res.activeTemplateId || null,
    }
  }, [company?.id, companyId])

  const templates = templatesData.data?.templates ?? []

  async function handleActivateTemplate(templateId: string | null) {
    const targetCompId = company?.id || companyId
    if (!targetCompId) return toast('Error: Empresa no identificada', 'err')

    setActivatingId(templateId || 'classic')
    try {
      const res = await setActiveTemplateAction(targetCompId, templateId)
      if (!res.success) {
        return toast(res.error || 'No se pudo activar la plantilla', 'err')
      }

      setActiveId(templateId)
      toast(res.message || 'Plantilla activada con éxito')
      reloadCompany()
      templatesData.reload()
    } catch (err: any) {
      toast(err.message || 'Error al aplicar plantilla', 'err')
    } finally {
      setActivatingId(null)
    }
  }

  const catalogSlug = company?.slug && company.slug !== 'infinite-smells' ? company.slug : ''
  const catalogUrl = catalogSlug ? `/catalogo/${catalogSlug}` : '/catalogo'

  return (
    <div className="space-y-6 pb-24 animate-fade-in max-w-6xl mx-auto">
      {/* CABECERA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <span className="text-xs font-mono font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
            <Palette size={14} /> Identidad Visual & Tienda Online
          </span>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-sand-50 mt-1">
            Apariencia de tu Tienda
          </h1>
          <p className="text-xs sm:text-sm text-sand-200/60 mt-1">
            Personaliza la estética de tu catálogo público seleccionando una de las plantillas diseñadas y asignadas a tu empresa.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href={catalogUrl}
            target="_blank"
            className="flex items-center gap-2 rounded-2xl bg-white/[0.05] hover:bg-white/10 border border-white/10 px-4 py-2.5 text-xs font-bold text-sand-100 transition shadow-sm active:scale-95 shrink-0"
          >
            <ExternalLink size={14} className="text-emerald-400" />
            <span>Ver Mi Tienda en Vivo</span>
          </Link>
        </div>
      </div>

      {templatesData.loading && !templatesData.data ? (
        <Loading />
      ) : (
        <div className="space-y-8">
          {/* BANNER INFORMATIVO */}
          <div className="rounded-3xl border border-emerald-500/30 bg-gradient-to-r from-emerald-950/40 via-army-900/30 to-black/40 p-5 sm:p-6 backdrop-blur-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-lift">
            <div className="space-y-1">
              <span className="text-[10px] uppercase font-bold tracking-wider text-emerald-300 flex items-center gap-1">
                <Sparkles size={12} /> Plantilla Activa
              </span>
              <h2 className="font-display text-lg font-bold text-sand-50">
                {activeId
                  ? templates.find((t) => t.id === activeId)?.name || 'Plantilla Personalizada'
                  : 'Diseño Clásico de la Plataforma'}
              </h2>
              <p className="text-xs text-sand-200/60 max-w-xl">
                Los clientes que visiten tu catálogo online verán tus productos armonizados con estos colores, tipografía y logo.
              </p>
            </div>

            {activeId && (
              <button
                type="button"
                onClick={() => handleActivateTemplate(null)}
                disabled={activatingId === 'classic'}
                className="flex items-center gap-2 rounded-2xl border border-white/15 bg-white/5 hover:bg-white/10 px-4 py-2 text-xs font-bold text-sand-200 transition shrink-0 cursor-pointer disabled:opacity-50"
              >
                <RotateCcw size={13} />
                <span>{activatingId === 'classic' ? 'Restableciendo…' : 'Volver al Clásico'}</span>
              </button>
            )}
          </div>

          {/* LISTA DE PLANTILLAS EN TARJETAS */}
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-base sm:text-lg font-bold text-sand-50 flex items-center gap-2">
                <Layers size={18} className="text-emerald-400" /> Plantillas Disponibles para tu Negocio
              </h2>
              <span className="text-xs text-sand-200/40 font-mono">
                {templates.length} {templates.length === 1 ? 'asignada' : 'asignadas'}
              </span>
            </div>

            {templates.length === 0 ? (
              <div className="rounded-3xl border border-white/10 bg-white/[0.02] p-10 text-center space-y-4">
                <div className="grid h-16 w-16 place-items-center rounded-2xl bg-white/[0.04] border border-white/10 text-sand-200/40 mx-auto">
                  <Palette size={28} />
                </div>
                <div className="max-w-md mx-auto space-y-1">
                  <h3 className="font-display text-base font-bold text-sand-50">
                    Tu tienda utiliza el Diseño Clásico Predeterminado
                  </h3>
                  <p className="text-xs text-sand-200/60 leading-relaxed">
                    Aún no tienes plantillas personalizadas asignadas. El Super Administrador puede crear estilos y colores exclusivos para tu marca y asignártelos aquí.
                  </p>
                </div>
              </div>
            ) : (
              <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {templates.map((t) => {
                  const isCurrent = activeId === t.id
                  const isBusy = activatingId === t.id

                  return (
                    <div
                      key={t.id}
                      className={`relative overflow-hidden rounded-3xl border transition-all duration-300 backdrop-blur-xl flex flex-col justify-between ${
                        isCurrent
                          ? 'border-emerald-500/60 bg-gradient-to-b from-emerald-950/40 via-white/[0.03] to-black/60 shadow-lift ring-2 ring-emerald-500/30'
                          : 'border-white/10 bg-white/[0.03] hover:border-white/20 hover:bg-white/[0.05]'
                      }`}
                    >
                      {/* Cabecera / Banner o Vista Previa Visual */}
                      <div className="relative h-44 w-full overflow-hidden bg-black/40 border-b border-white/10">
                        {t.banner_url ? (
                          <img
                            src={t.banner_url}
                            alt={t.name}
                            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                          />
                        ) : (
                          // Mockup visual generado automáticamente con los colores de la plantilla
                          <div
                            className="h-full w-full p-4 flex flex-col justify-between"
                            style={{
                              background: `linear-gradient(135deg, ${t.primary_color}ee 0%, ${t.secondary_color || t.primary_color}99 100%)`,
                            }}
                          >
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                {t.logo_url ? (
                                  <img
                                    src={t.logo_url}
                                    alt="Logo"
                                    className="h-7 w-7 rounded-full object-cover border border-white/30 shadow-sm"
                                  />
                                ) : (
                                  <div className="h-7 w-7 rounded-full bg-white/20 border border-white/30 flex items-center justify-center text-white text-[10px] font-bold">
                                    IS
                                  </div>
                                )}
                                <span
                                  className="text-xs font-bold text-white tracking-wider truncate max-w-[140px]"
                                  style={{ fontFamily: t.font_family || 'inherit' }}
                                >
                                  {t.name}
                                </span>
                              </div>
                              <span
                                className="px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider text-black shadow-sm"
                                style={{ backgroundColor: t.accent_color || '#d4af37' }}
                              >
                                Vista Previa
                              </span>
                            </div>

                            <div className="bg-black/40 backdrop-blur-md rounded-2xl p-2.5 border border-white/15 flex items-center justify-between">
                              <div>
                                <span className="text-[10px] text-white/70 block">Botón de Compra</span>
                                <span className="text-[11px] font-bold text-white">RD$ 4,500</span>
                              </div>
                              <div
                                className="px-3 py-1 rounded-xl text-[10px] font-bold text-white shadow-sm"
                                style={{ backgroundColor: t.primary_color, borderColor: t.accent_color || 'transparent', borderWidth: '1px' }}
                              >
                                Agregar
                              </div>
                            </div>
                          </div>
                        )}

                        {isCurrent && (
                          <div className="absolute top-3 right-3 flex items-center gap-1.5 rounded-full bg-emerald-500 text-black px-3 py-1 text-[11px] font-bold shadow-md">
                            <CheckCircle2 size={13} />
                            <span>Activa</span>
                          </div>
                        )}
                      </div>

                      {/* Cuerpo de la Tarjeta */}
                      <div className="p-5 space-y-4 flex-1 flex flex-col justify-between">
                        <div className="space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="font-display text-lg font-bold text-sand-50">
                              {t.name}
                            </h3>
                            {t.font_family && (
                              <span className="text-[10px] font-mono text-sand-200/50 bg-white/5 border border-white/10 px-2 py-0.5 rounded-md">
                                {t.font_family}
                              </span>
                            )}
                          </div>

                          {t.description && (
                            <p className="text-xs text-sand-200/60 line-clamp-2 leading-relaxed">
                              {t.description}
                            </p>
                          )}

                          {/* Muestra de Colores */}
                          <div className="pt-2">
                            <span className="text-[10px] uppercase font-bold tracking-wider text-sand-200/40 block mb-1.5">
                              Paleta de Colores
                            </span>
                            <div className="flex items-center gap-2">
                              <div className="flex items-center gap-1.5 bg-black/40 border border-white/10 rounded-xl px-2 py-1">
                                <span
                                  className="h-3.5 w-3.5 rounded-full ring-1 ring-white/20"
                                  style={{ backgroundColor: t.primary_color }}
                                />
                                <span className="text-[10px] font-mono text-sand-200/80">{t.primary_color}</span>
                              </div>

                              {t.secondary_color && (
                                <div className="flex items-center gap-1.5 bg-black/40 border border-white/10 rounded-xl px-2 py-1">
                                  <span
                                    className="h-3.5 w-3.5 rounded-full ring-1 ring-white/20"
                                    style={{ backgroundColor: t.secondary_color }}
                                  />
                                  <span className="text-[10px] font-mono text-sand-200/80">{t.secondary_color}</span>
                                </div>
                              )}

                              {t.accent_color && (
                                <div className="flex items-center gap-1.5 bg-black/40 border border-white/10 rounded-xl px-2 py-1">
                                  <span
                                    className="h-3.5 w-3.5 rounded-full ring-1 ring-white/20"
                                    style={{ backgroundColor: t.accent_color }}
                                  />
                                  <span className="text-[10px] font-mono text-sand-200/80">{t.accent_color}</span>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Botón de Acción */}
                        <div className="pt-4 border-t border-white/10">
                          {isCurrent ? (
                            <button
                              type="button"
                              disabled
                              className="w-full py-2.5 rounded-2xl bg-emerald-500/20 text-emerald-300 font-bold text-xs border border-emerald-500/40 flex items-center justify-center gap-2 cursor-default"
                            >
                              <Check size={14} />
                              <span>Plantilla Actual en Uso</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleActivateTemplate(t.id)}
                              disabled={isBusy}
                              className="w-full py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-lift transition active:scale-95 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                            >
                              {isBusy ? (
                                <span>Activando en tu tienda…</span>
                              ) : (
                                <>
                                  <span>Activar esta Plantilla</span>
                                  <ArrowRight size={14} />
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
