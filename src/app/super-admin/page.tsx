'use client'

export const dynamic = 'force-dynamic'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { getSupabase } from '@/lib/supabase/client'
import { createCompanyServerAction, updateCompanyPlanServerAction } from '@/actions/saas'
import { Badge, Field, LiquidCard, Loading, Modal, Stat } from '@/components/admin/ui'
import { rows, run, useLoad } from '@/components/admin/hooks'
import {
  ArrowLeft,
  Building2,
  Check,
  CheckCircle2,
  ExternalLink,
  Globe,
  Lock,
  PauseCircle,
  Plus,
  Power,
  Search,
  Shield,
  Sliders,
  Sparkles,
  Users,
  X,
} from 'lucide-react'
import type { Company, SaaSPlan } from '@/lib/types'

const AVAILABLE_MODULES = [
  { key: 'pos', label: 'Punto de Venta (POS)' },
  { key: 'flash_sale', label: 'Modo Venta Flash' },
  { key: 'inventory', label: 'Inventario & Existencias' },
  { key: 'customers', label: 'Clientes & CRM' },
  { key: 'credits', label: 'Cuentas por Cobrar & Créditos' },
  { key: 'collaborators', label: 'Colaboradores, Vendedores & B2B' },
  { key: 'purchases', label: 'Compras & Proveedores' },
  { key: 'cash_shifts', label: 'Caja & Turnos' },
  { key: 'expenses', label: 'Egresos & Gastos Operativos' },
  { key: 'reports', label: 'Reportes Financieros' },
  { key: 'audit', label: 'Auditoría & Trazabilidad' },
  { key: 'multi_store', label: 'Multi-Sucursal' },
]

export default function SuperAdminPage() {
  const router = useRouter()
  const supabase = getSupabase()

  const [toastMsg, setToastMsg] = useState<{ msg: string; kind?: 'ok' | 'err' } | null>(null)
  const [isSuperAdmin, setIsSuperAdmin] = useState(false)
  const [authLoading, setAuthLoading] = useState(true)

  const [search, setSearch] = useState('')
  const [selectedComp, setSelectedComp] = useState<Company | null>(null)

  function toast(msg: string, kind?: 'ok' | 'err') {
    setToastMsg({ msg, kind })
    setTimeout(() => setToastMsg(null), 3500)
  }

  // Verificar sesión y rol de super admin
  useEffect(() => {
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) {
        setAuthLoading(false)
        return
      }

      const { data: profile } = await supabase
        .from('profiles')
        .select('is_super_admin')
        .eq('id', user.id)
        .maybeSingle()

      if (profile?.is_super_admin) {
        setIsSuperAdmin(true)
      }
      setAuthLoading(false)
    })
  }, [supabase])

  // Modales
  const [modalNewCompany, setModalNewCompany] = useState(false)
  const [compForm, setCompForm] = useState({
    name: '',
    slug: '',
    legal_name: '',
    rnc: '',
    email: '',
    phone: '',
    plan_id: 'pro',
  })

  // Carga de empresas, planes y features
  const data = useLoad(async () => {
    const companies = await rows<Company>(supabase.from('companies').select('*').order('created_at'))
    const plans = await rows<SaaSPlan>(supabase.from('saas_plans').select('*').order('price_monthly'))
    const features = await rows<{ company_id: string; module_key: string; enabled: boolean }>(
      supabase.from('company_features').select('*'),
    )
    return { companies, plans, features }
  }, [])

  const companies = data.data?.companies ?? []
  const plans = data.data?.plans ?? []
  const features = data.data?.features ?? []

  const activeComp = selectedComp ?? companies[0] ?? null
  const activeFeatures = features.filter((f) => f.company_id === activeComp?.id)

  const activeCompaniesCount = companies.filter((c) => c.status === 'active').length
  const suspendedCount = companies.filter((c) => c.status === 'suspended').length

  async function handleCreateCompany(e: React.FormEvent) {
    e.preventDefault()
    if (!compForm.name.trim()) return toast('El nombre de la empresa es obligatorio', 'err')

    const cleanSlug = (
      compForm.slug.trim() || compForm.name.trim().toLowerCase().replace(/[^a-z0-9]/g, '-')
    ).replace(/-+/g, '-')

    try {
      const { data: newC, error } = await supabase
        .from('companies')
        .insert({
          name: compForm.name.trim(),
          slug: cleanSlug,
          legal_name: compForm.legal_name.trim() || null,
          rnc: compForm.rnc.trim() || null,
          email: compForm.email.trim() || null,
          phone: compForm.phone.trim() || null,
          plan_id: compForm.plan_id,
          status: 'active',
          currency: 'DOP',
          tax_percentage: 18,
        })
        .select()
        .single()

      if (error) throw error

      // Inicializar módulos estándar para la nueva empresa
      if (newC) {
        const initialFeatures = AVAILABLE_MODULES.map((m) => ({
          company_id: newC.id,
          module_key: m.key,
          enabled: true,
        }))
        await supabase.from('company_features').insert(initialFeatures)

        // Crear sucursal principal por defecto
        await supabase.from('stores').insert({
          company_id: newC.id,
          name: 'Principal',
          slug: `${cleanSlug}-principal`,
          is_online: false,
          active: true,
        })
      }

      toast('Empresa dada de alta en la plataforma')
      setModalNewCompany(false)
      setCompForm({ name: '', slug: '', legal_name: '', rnc: '', email: '', phone: '', plan_id: 'pro' })
      data.reload()
    } catch (e: any) {
      toast(e?.message || 'Error al crear empresa', 'err')
    }
  }

  async function handleToggleStatus(comp: Company) {
    const nextStatus = comp.status === 'active' ? 'suspended' : 'active'
    try {
      await run(supabase.from('companies').update({ status: nextStatus }).eq('id', comp.id))
      toast(`Empresa ${nextStatus === 'active' ? 'reactivada' : 'suspendida'}`)
      data.reload()
    } catch (e: any) {
      toast(e?.message || 'Error al cambiar estado', 'err')
    }
  }

  async function handleToggleModule(companyId: string, moduleKey: string, currentEnabled: boolean) {
    try {
      const existing = activeFeatures.find((f) => f.module_key === moduleKey)
      if (existing) {
        await run(
          supabase
            .from('company_features')
            .update({ enabled: !currentEnabled })
            .eq('company_id', companyId)
            .eq('module_key', moduleKey),
        )
      } else {
        await run(
          supabase.from('company_features').insert({
            company_id: companyId,
            module_key: moduleKey,
            enabled: !currentEnabled,
          }),
        )
      }
      toast(`Módulo ${!currentEnabled ? 'activado' : 'desactivado'}`)
      data.reload()
    } catch (e: any) {
      toast(e?.message || 'Error al modificar módulo', 'err')
    }
  }

  function handleImpersonate(comp: Company) {
    try {
      localStorage.setItem('infinite_active_company_id', comp.id)
    } catch {}
    toast(`Has ingresado al entorno de ${comp.name}`)
    router.push('/admin')
  }

  const filteredCompanies = companies.filter(
    (c) =>
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.slug.toLowerCase().includes(search.toLowerCase()) ||
      (c.rnc && c.rnc.includes(search)),
  )

  return (
    <div className="min-h-screen bg-[#07130b] text-sand-50 p-6 sm:p-10 relative isolate">
      {/* Notificación Toast */}
      {toastMsg && (
        <div
          className={`fixed top-5 right-5 z-50 rounded-2xl border px-4 py-3 text-xs font-semibold shadow-2xl backdrop-blur-xl transition ${
            toastMsg.kind === 'err'
              ? 'border-rose-500/40 bg-rose-950/80 text-rose-200'
              : 'border-emerald-500/40 bg-emerald-950/80 text-emerald-200'
          }`}
        >
          {toastMsg.msg}
        </div>
      )}

      {/* Capas ambientales */}
      <div aria-hidden className="fixed inset-0 -z-10 pointer-events-none">
        <div className="absolute top-0 right-1/4 h-[30rem] w-[30rem] rounded-full bg-army-700/20 blur-[160px]" />
        <div className="absolute bottom-0 left-10 h-96 w-96 rounded-full bg-emerald-900/15 blur-[140px]" />
      </div>

      <div className="max-w-7xl mx-auto space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-6">
          <div className="flex items-center gap-3">
            <Link
              href="/admin"
              className="rounded-full border border-white/10 bg-white/[0.04] p-2 text-sand-200 hover:bg-white/10 transition"
              title="Volver al panel"
            >
              <ArrowLeft size={16} />
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <Globe className="h-6 w-6 text-sand-200" />
                <h1 className="font-display text-3xl font-semibold text-sand-50">Centro de Control SaaS</h1>
                <Badge tone="green">Super Admin</Badge>
              </div>
              <p className="mt-1 text-xs text-sand-200/60">
                Administración multiempresa, control de suscripciones y activación modular de la plataforma
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setModalNewCompany(true)}
            className="btn-primary flex items-center gap-2"
          >
            <Plus size={16} /> Dar de alta empresa
          </button>
        </div>

        {/* KPIs Globales */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
          <Stat label="Empresas en Plataforma" value={companies.length} sub="total de tenants registrados" />
          <Stat label="Empresas Activas" value={activeCompaniesCount} sub="operando actualmente" />
          <Stat label="Empresas Suspendidas" value={suspendedCount} sub="acceso pausado" />
          <Stat label="Planes Activos" value={plans.length} sub="configuraciones de suscripción" />
        </div>

        {data.loading && !data.data ? (
          <Loading error={data.error} />
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[380px_1fr]">
            {/* Listado de Empresas */}
            <div className="space-y-4">
              <div className="relative">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-sand-200/40" />
                <input
                  type="text"
                  placeholder="Buscar empresa por nombre o RNC..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full rounded-2xl border border-white/10 bg-white/[0.03] pl-10 pr-3 py-2 text-xs text-sand-100 placeholder:text-sand-200/30 outline-none"
                />
              </div>

              <div className="space-y-2.5 max-h-[600px] overflow-y-auto pr-1">
                {filteredCompanies.map((c) => {
                  const isSelected = activeComp?.id === c.id
                  return (
                    <div
                      key={c.id}
                      onClick={() => setSelectedComp(c)}
                      className={`cursor-pointer rounded-2xl border p-4 transition duration-200 backdrop-blur-xl ${
                        isSelected
                          ? 'border-white/30 bg-army-900/60 shadow-lift'
                          : 'border-white/[0.08] bg-army-950/30 hover:bg-army-950/50'
                      }`}
                    >
                      <div className="flex items-start justify-between">
                        <div>
                          <p className="font-semibold text-sand-50 text-sm">{c.name}</p>
                          <span className="text-[10px] font-mono text-sand-200/50 block mt-0.5">
                            slug: {c.slug}
                          </span>
                        </div>
                        <Badge tone={c.status === 'active' ? 'green' : 'amber'}>
                          {c.status === 'active' ? 'Activa' : 'Suspendida'}
                        </Badge>
                      </div>
                      <div className="mt-3 flex items-center justify-between text-xs text-sand-200/60 border-t border-white/[0.06] pt-2">
                        <span>Plan: {c.plan_id ? c.plan_id.toUpperCase() : 'PRO'}</span>
                        <span>{c.currency}</span>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Panel de Configuración Modular de la Empresa Seleccionada */}
            {activeComp && (
              <LiquidCard className="space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.08] pb-5">
                  <div>
                    <div className="flex items-center gap-3">
                      <Building2 className="h-6 w-6 text-sand-200/70" />
                      <h2 className="font-display text-2xl font-semibold text-sand-50">{activeComp.name}</h2>
                      <Badge tone={activeComp.status === 'active' ? 'green' : 'amber'}>
                        {activeComp.status}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-sand-200/50">
                      RNC: {activeComp.rnc || 'No registrado'} • Contacto: {activeComp.email || '—'}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleImpersonate(activeComp)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/20 transition shadow-sm"
                    >
                      <ExternalLink size={14} /> Entrar al entorno
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleStatus(activeComp)}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                        activeComp.status === 'active'
                          ? 'border-amber-500/30 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20'
                          : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20'
                      }`}
                    >
                      <Power size={13} /> {activeComp.status === 'active' ? 'Suspender' : 'Activar'}
                    </button>
                  </div>
                </div>

                {/* Control Modular Activo / Inactivo */}
                <div className="space-y-4">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sand-200/60">
                    <Sliders size={14} />
                    <span>Control de Funcionalidades & Módulos Disponibles</span>
                  </div>

                  <p className="text-xs text-sand-200/50">
                    Activa o desactiva módulos individualmente para esta empresa según su plan contratado:
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {AVAILABLE_MODULES.map((m) => {
                      const feat = activeFeatures.find((f) => f.module_key === m.key)
                      const isEnabled = feat ? feat.enabled : true

                      return (
                        <div
                          key={m.key}
                          className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.02] p-3.5 backdrop-blur-xl transition hover:border-white/15"
                        >
                          <div>
                            <p className="font-semibold text-sand-50 text-xs">{m.label}</p>
                            <span className="text-[10px] font-mono text-sand-200/40">{m.key}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleToggleModule(activeComp.id, m.key, isEnabled)}
                            className={`inline-grid h-7 w-7 place-items-center rounded-lg border transition ${
                              isEnabled
                                ? 'border-emerald-500/40 bg-emerald-500/20 text-emerald-300'
                                : 'border-white/[0.08] bg-black/30 text-sand-200/30'
                            }`}
                          >
                            {isEnabled ? <Check size={14} /> : <X size={14} />}
                          </button>
                        </div>
                      )
                    })}
                  </div>
                </div>
              </LiquidCard>
            )}
          </div>
        )}

        {/* Modal Crear Nueva Empresa */}
        {modalNewCompany && (
          <Modal
            title="Dar de Alta Nueva Empresa (Tenant)"
            onClose={() => setModalNewCompany(false)}
            footer={
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setModalNewCompany(false)}
                  className="rounded-full border border-white/10 px-4 py-2 text-xs font-semibold text-sand-200 hover:bg-white/10"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleCreateCompany}
                  className="rounded-full bg-army-700 px-5 py-2 text-xs font-semibold text-sand-50 shadow-md hover:bg-army-600"
                >
                  Crear Empresa
                </button>
              </div>
            }
          >
            <form onSubmit={handleCreateCompany} className="space-y-4">
              <Field label="Nombre Comercial de la Empresa *">
                <input
                  type="text"
                  required
                  value={compForm.name}
                  onChange={(e) => setCompForm({ ...compForm, name: e.target.value })}
                  placeholder="Ej: Perfumería Royal"
                  className="field !border-white/10 !bg-white/5 !text-sand-50"
                />
              </Field>

              <div className="grid grid-cols-2 gap-3">
                <Field label="Razón Social">
                  <input
                    type="text"
                    value={compForm.legal_name}
                    onChange={(e) => setCompForm({ ...compForm, legal_name: e.target.value })}
                    placeholder="Royal Fragrances SRL"
                    className="field !border-white/10 !bg-white/5 !text-sand-50"
                  />
                </Field>
                <Field label="RNC / Identificación Fiscal">
                  <input
                    type="text"
                    value={compForm.rnc}
                    onChange={(e) => setCompForm({ ...compForm, rnc: e.target.value })}
                    placeholder="130-12345-6"
                    className="field !border-white/10 !bg-white/5 !text-sand-50"
                  />
                </Field>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <Field label="Plan SaaS">
                  <select
                    value={compForm.plan_id}
                    onChange={(e) => setCompForm({ ...compForm, plan_id: e.target.value })}
                    className="field !border-white/10 !bg-white/5 !text-sand-50"
                  >
                    <option value="basic" className="bg-army-950 text-white">
                      Básico
                    </option>
                    <option value="pro" className="bg-army-950 text-white">
                      Profesional
                    </option>
                    <option value="enterprise" className="bg-army-950 text-white">
                      Empresarial
                    </option>
                  </select>
                </Field>

                <Field label="Teléfono de Contacto">
                  <input
                    type="tel"
                    value={compForm.phone}
                    onChange={(e) => setCompForm({ ...compForm, phone: e.target.value })}
                    placeholder="809-555-0000"
                    className="field !border-white/10 !bg-white/5 !text-sand-50"
                  />
                </Field>
              </div>

              <Field label="Correo Administrativo">
                <input
                  type="email"
                  value={compForm.email}
                  onChange={(e) => setCompForm({ ...compForm, email: e.target.value })}
                  placeholder="admin@empresa.com"
                  className="field !border-white/10 !bg-white/5 !text-sand-50"
                />
              </Field>
            </form>
          </Modal>
        )}
      </div>
    </div>
  )
}
