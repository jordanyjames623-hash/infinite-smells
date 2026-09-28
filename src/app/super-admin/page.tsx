'use client'

export const dynamic = 'force-dynamic'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { getSupabase } from '@/lib/supabase/client'
import {
  createCompanyWithAdminAction,
  savePlanConfigAction,
  toggleCompanyStatusServerAction,
  updateCompanyPlanServerAction,
} from '@/actions/saas'
import { Badge, Field, LiquidCard, Loading, Modal } from '@/components/admin/ui'
import { rows, useLoad } from '@/components/admin/hooks'
import {
  ArrowLeft,
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Globe,
  Lock,
  Mail,
  Phone,
  Plus,
  Power,
  Save,
  Search,
  Sliders,
  Sparkles,
  Store,
  User,
  Users,
  X,
  ShieldCheck,
  Filter,
} from 'lucide-react'
import type { Company, SaaSPlan } from '@/lib/types'

// Módulos que se pueden habilitar o restringir por plan
const ALL_MODULES = [
  { key: 'catalog_web', label: 'Catálogo Web & Tienda Online', desc: 'Acceso a la tienda virtual para clientes' },
  { key: 'pos', label: 'Punto de Venta (POS)', desc: 'Facturación rápida de mostrador y cobro' },
  { key: 'decants', label: 'Módulo de Decants & Mermas', desc: 'Deducción en ml por frascos y sprays' },
  { key: 'price_health', label: 'Salud de Precios & Margen Dinámico', desc: 'Alertas de margen mínimo y costeo' },
  { key: 'daily_closing', label: 'Cierre de Día (Arqueo Z)', desc: 'Conciliación de turnos y reporte diario' },
  { key: 'commissions', label: 'Comisiones de Personal', desc: 'Porcentaje por venta a vendedores' },
  { key: 'accounting_dgii', label: 'Panel Contador & DGII (606/607)', desc: 'Reportes tributarios e ITBIS' },
  { key: 'shipments_containers', label: 'Cargas & Contenedores', desc: 'Prorrateo de fletes e importaciones' },
  { key: 'flash_sale', label: 'Modo Venta Flash', desc: 'Promociones con temporizador' },
  { key: 'credits', label: 'Cuentas por Cobrar & Créditos', desc: 'Gestión de fiados y clientes morosos' },
  { key: 'purchases', label: 'Compras & Proveedores', desc: 'Órdenes de compra y recepción de stock' },
  { key: 'audit', label: 'Auditoría & Trazabilidad', desc: 'Registro de cambios por empleado' },
]

// Planes estándar
const DEFAULT_PLANS: Record<string, SaaSPlan> = {
  free: {
    id: 'free',
    name: 'Plan Free',
    description: 'Para emprendedores y tiendas pequeñas que inician',
    price_monthly: 0,
    max_users: 1,
    max_stores: 1,
    max_products: 25,
    features: {
      catalog_web: true,
      pos: true,
      decants: false,
      price_health: false,
      daily_closing: false,
      commissions: false,
      accounting_dgii: false,
      shipments_containers: false,
      flash_sale: false,
      credits: false,
      purchases: false,
      audit: false,
    },
    active: true,
  },
  pro: {
    id: 'pro',
    name: 'Plan Pro',
    description: 'Para perfumerías en crecimiento y tiendas con sucursales',
    price_monthly: 1950,
    max_users: 3,
    max_stores: 2,
    max_products: 400,
    features: {
      catalog_web: true,
      pos: true,
      decants: true,
      price_health: true,
      daily_closing: true,
      commissions: true,
      accounting_dgii: false,
      shipments_containers: false,
      flash_sale: true,
      credits: true,
      purchases: true,
      audit: true,
    },
    active: true,
  },
  enterprise: {
    id: 'enterprise',
    name: 'Plan Enterprise',
    description: 'Para mayoristas, cadenas de tiendas y operaciones fiscales',
    price_monthly: 3950,
    max_users: 999,
    max_stores: 999,
    max_products: 9999,
    features: {
      catalog_web: true,
      pos: true,
      decants: true,
      price_health: true,
      daily_closing: true,
      commissions: true,
      accounting_dgii: true,
      shipments_containers: true,
      flash_sale: true,
      credits: true,
      purchases: true,
      audit: true,
    },
    active: true,
  },
}

export default function SuperAdminPage() {
  const router = useRouter()
  const supabase = getSupabase()

  const [toastMsg, setToastMsg] = useState<{ msg: string; kind?: 'ok' | 'err' } | null>(null)
  const [search, setSearch] = useState('')
  const [filterPlan, setFilterPlan] = useState<'all' | 'free' | 'pro' | 'enterprise'>('all')
  const [filterStatus, setFilterStatus] = useState<'all' | 'active' | 'suspended'>('all')

  // Acordeón desplegable de Planes
  const [expandedPlan, setExpandedPlan] = useState<string | null>('free')
  const [planConfigs, setPlanConfigs] = useState<Record<string, SaaSPlan>>(DEFAULT_PLANS)
  const [savingPlanId, setSavingPlanId] = useState<string | null>(null)

  // Modal Alta de Empresa y Usuario
  const [modalNewCompany, setModalNewCompany] = useState(false)
  const [busyCreate, setBusyCreate] = useState(false)
  const [newCompForm, setNewCompForm] = useState({
    name: '',
    slug: '',
    legalName: '',
    rnc: '',
    phone: '',
    planId: 'free',
    adminEmail: '',
    adminPassword: '',
    adminFullName: '',
  })

  function toast(msg: string, kind?: 'ok' | 'err') {
    setToastMsg({ msg, kind })
    setTimeout(() => setToastMsg(null), 3500)
  }

  // Carga de datos
  const data = useLoad(async () => {
    const companies = await rows<Company>(supabase.from('companies').select('*').order('created_at', { ascending: false }))
    const dbPlans = await rows<SaaSPlan>(supabase.from('saas_plans').select('*'))

    // Mezclar planes de la base de datos con los default
    const mergedPlans: Record<string, SaaSPlan> = { ...DEFAULT_PLANS }
    if (dbPlans && dbPlans.length > 0) {
      dbPlans.forEach((p) => {
        mergedPlans[p.id] = {
          ...p,
          features: { ...(DEFAULT_PLANS[p.id]?.features || {}), ...(p.features || {}) },
        }
      })
    }
    setPlanConfigs(mergedPlans)

    return { companies, plans: Object.values(mergedPlans) }
  }, [])

  const companies = data.data?.companies ?? []

  // Conteo de métricas
  const totalCount = companies.length
  const activeCount = companies.filter((c) => c.status === 'active').length
  const inactiveCount = companies.filter((c) => c.status !== 'active').length
  const freeCount = companies.filter((c) => !c.plan_id || c.plan_id === 'free' || c.plan_id === 'basic').length
  const proCount = companies.filter((c) => c.plan_id === 'pro').length
  const enterpriseCount = companies.filter((c) => c.plan_id === 'enterprise').length

  // Filtrado de empresas
  const filteredCompanies = companies.filter((c) => {
    const matchesSearch =
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.slug.toLowerCase().includes(search.toLowerCase()) ||
      (c.rnc && c.rnc.includes(search)) ||
      (c.email && c.email.toLowerCase().includes(search.toLowerCase()))

    const cPlan = c.plan_id || 'free'
    const normalizedPlan = cPlan === 'basic' ? 'free' : cPlan
    const matchesPlan = filterPlan === 'all' || normalizedPlan === filterPlan

    const matchesStatus =
      filterStatus === 'all' ||
      (filterStatus === 'active' && c.status === 'active') ||
      (filterStatus === 'suspended' && c.status !== 'active')

    return matchesSearch && matchesPlan && matchesStatus
  })

  // Guardar configuración de un plan (módulos y límites)
  async function handleSavePlan(planKey: string) {
    const plan = planConfigs[planKey]
    if (!plan) return
    setSavingPlanId(planKey)
    try {
      const res = await savePlanConfigAction({
        planId: plan.id,
        name: plan.name,
        priceMonthly: Number(plan.price_monthly),
        maxProducts: Number(plan.max_products),
        maxStores: Number(plan.max_stores),
        maxUsers: Number(plan.max_users),
        features: plan.features,
      })

      if (!res.success) throw new Error(res.error)
      toast(`Configuración de ${plan.name} guardada correctamente`)
    } catch (e: any) {
      toast(e?.message || 'Error al guardar plan', 'err')
    } finally {
      setSavingPlanId(null)
    }
  }

  // Alternar un módulo en la configuración del plan
  function handleTogglePlanFeature(planKey: string, moduleKey: string) {
    setPlanConfigs((prev) => {
      const currentPlan = prev[planKey]
      if (!currentPlan) return prev
      const currentVal = !!currentPlan.features?.[moduleKey]
      return {
        ...prev,
        [planKey]: {
          ...currentPlan,
          features: {
            ...currentPlan.features,
            [moduleKey]: !currentVal,
          },
        },
      }
    })
  }

  // Cambiar límite de un plan
  function handleUpdatePlanLimit(planKey: string, field: 'max_products' | 'max_stores' | 'max_users' | 'price_monthly', val: number) {
    setPlanConfigs((prev) => {
      const currentPlan = prev[planKey]
      if (!currentPlan) return prev
      return {
        ...prev,
        [planKey]: {
          ...currentPlan,
          [field]: val,
        },
      }
    })
  }

  // Cambiar plan directo de una empresa
  async function handleChangeCompanyPlan(companyId: string, newPlan: string) {
    try {
      const res = await updateCompanyPlanServerAction(companyId, newPlan)
      if (!res.success) throw new Error(res.error)
      toast('Plan de la empresa actualizado')
      data.reload()
    } catch (e: any) {
      toast(e?.message || 'Error al cambiar plan', 'err')
    }
  }

  // Activar / Suspender empresa
  async function handleToggleStatus(comp: Company) {
    const nextStatus = comp.status === 'active' ? 'suspended' : 'active'
    try {
      const res = await toggleCompanyStatusServerAction(comp.id, nextStatus)
      if (!res.success) throw new Error(res.error)
      toast(`Empresa ${nextStatus === 'active' ? 'reactivada' : 'suspendida'}`)
      data.reload()
    } catch (e: any) {
      toast(e?.message || 'Error al cambiar estado', 'err')
    }
  }

  // Dar de alta Empresa y Usuario Directo
  async function handleCreateCompanyWithAdmin(e: React.FormEvent) {
    e.preventDefault()
    if (!newCompForm.name.trim()) return toast('El nombre de la empresa es obligatorio', 'err')
    if (!newCompForm.adminEmail.trim()) return toast('El correo del administrador es obligatorio', 'err')
    if (!newCompForm.adminPassword || newCompForm.adminPassword.length < 6) {
      return toast('La contraseña debe tener mínimo 6 caracteres', 'err')
    }

    setBusyCreate(true)
    try {
      const res = await createCompanyWithAdminAction({
        name: newCompForm.name,
        slug: newCompForm.slug || newCompForm.name,
        legalName: newCompForm.legalName,
        rnc: newCompForm.rnc,
        phone: newCompForm.phone,
        planId: newCompForm.planId,
        adminEmail: newCompForm.adminEmail,
        adminPassword: newCompForm.adminPassword,
        adminFullName: newCompForm.adminFullName || newCompForm.name,
      })

      if (!res.success) throw new Error(res.error)

      toast('¡Empresa y usuario administrador creados con éxito!')
      setModalNewCompany(false)
      setNewCompForm({
        name: '',
        slug: '',
        legalName: '',
        rnc: '',
        phone: '',
        planId: 'free',
        adminEmail: '',
        adminPassword: '',
        adminFullName: '',
      })
      data.reload()
    } catch (e: any) {
      toast(e?.message || 'Error al crear empresa y usuario', 'err')
    } finally {
      setBusyCreate(false)
    }
  }

  function handleImpersonate(comp: Company) {
    try {
      localStorage.setItem('infinite_active_company_id', comp.id)
    } catch {}
    toast(`Ingresando al entorno de ${comp.name}...`)
    router.push('/admin')
  }

  return (
    <div className="min-h-screen bg-[#07130b] text-sand-50 p-6 sm:p-10 relative isolate">
      {/* Toast Alert */}
      {toastMsg && (
        <div
          className={`fixed top-5 right-5 z-50 rounded-2xl border px-4 py-3 text-xs font-semibold shadow-2xl backdrop-blur-xl transition ${
            toastMsg.kind === 'err'
              ? 'border-rose-500/40 bg-rose-950/90 text-rose-200'
              : 'border-emerald-500/40 bg-emerald-950/90 text-emerald-200'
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
        {/* Cabecera Principal */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-6">
          <div className="flex items-center gap-3">
            <Link
              href="/admin"
              className="rounded-full border border-white/10 bg-white/[0.04] p-2 text-sand-200 hover:bg-white/10 transition"
              title="Volver al panel de tienda"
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
                Gestión centralizada de planes, empresas, suscripciones y alta directa de usuarios
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setModalNewCompany(true)}
            className="flex items-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-5 py-2.5 text-xs shadow-lift transition active:scale-95 border border-emerald-400/30"
          >
            <Plus size={16} /> Dar de Alta Empresa & Usuario
          </button>
        </div>

        {/* CONTADORES INTERACTIVOS Y FILTROS RÁPIDOS */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <button
            type="button"
            onClick={() => {
              setFilterStatus('active')
              setFilterPlan('all')
            }}
            className={`rounded-2xl border p-4 text-left transition backdrop-blur-xl ${
              filterStatus === 'active' && filterPlan === 'all'
                ? 'border-emerald-500/60 bg-emerald-950/40 shadow-lift'
                : 'border-white/10 bg-white/[0.02] hover:bg-white/[0.05]'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-sand-200/60">Cuentas Activas</span>
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            </div>
            <p className="font-display text-2xl font-bold text-emerald-300 mt-1">{activeCount}</p>
            <span className="text-[10px] text-sand-200/40 block mt-0.5">operando normalmente</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setFilterStatus('suspended')
              setFilterPlan('all')
            }}
            className={`rounded-2xl border p-4 text-left transition backdrop-blur-xl ${
              filterStatus === 'suspended'
                ? 'border-amber-500/60 bg-amber-950/40 shadow-lift'
                : 'border-white/10 bg-white/[0.02] hover:bg-white/[0.05]'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-sand-200/60">Cuentas Inactivas</span>
              <span className="h-2 w-2 rounded-full bg-amber-400" />
            </div>
            <p className="font-display text-2xl font-bold text-amber-300 mt-1">{inactiveCount}</p>
            <span className="text-[10px] text-sand-200/40 block mt-0.5">pausadas o suspendidas</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setFilterPlan('free')
              setFilterStatus('all')
            }}
            className={`rounded-2xl border p-4 text-left transition backdrop-blur-xl ${
              filterPlan === 'free'
                ? 'border-blue-500/60 bg-blue-950/40 shadow-lift'
                : 'border-white/10 bg-white/[0.02] hover:bg-white/[0.05]'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-blue-200/70">Usuarios en Free</span>
              <Sparkles size={14} className="text-blue-400" />
            </div>
            <p className="font-display text-2xl font-bold text-blue-300 mt-1">{freeCount}</p>
            <span className="text-[10px] text-sand-200/40 block mt-0.5">hasta 25 productos</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setFilterPlan('pro')
              setFilterStatus('all')
            }}
            className={`rounded-2xl border p-4 text-left transition backdrop-blur-xl ${
              filterPlan === 'pro'
                ? 'border-purple-500/60 bg-purple-950/40 shadow-lift'
                : 'border-white/10 bg-white/[0.02] hover:bg-white/[0.05]'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-purple-200/70">Usuarios Pro</span>
              <ShieldCheck size={14} className="text-purple-400" />
            </div>
            <p className="font-display text-2xl font-bold text-purple-300 mt-1">{proCount}</p>
            <span className="text-[10px] text-sand-200/40 block mt-0.5">RD$ 1,950 / mes</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setFilterPlan('enterprise')
              setFilterStatus('all')
            }}
            className={`rounded-2xl border p-4 text-left transition backdrop-blur-xl ${
              filterPlan === 'enterprise'
                ? 'border-emerald-500/60 bg-emerald-950/40 shadow-lift'
                : 'border-white/10 bg-white/[0.02] hover:bg-white/[0.05]'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-emerald-200/70">Usuarios Enterprise</span>
              <Building2 size={14} className="text-emerald-400" />
            </div>
            <p className="font-display text-2xl font-bold text-emerald-300 mt-1">{enterpriseCount}</p>
            <span className="text-[10px] text-sand-200/40 block mt-0.5">RD$ 3,950 / mes</span>
          </button>
        </div>

        {/* SECCIÓN 1: PLANES DESPLEGABLES (FREE, PRO, ENTERPRISE) Y CONFIGURACIÓN MODULAR */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-xl font-bold text-sand-50 flex items-center gap-2">
                <Sliders size={20} className="text-emerald-400" />
                Configuración de Planes & Opciones Desplegables
              </h2>
              <p className="text-xs text-sand-200/60 mt-0.5">
                Despliega cada plan para activar o desactivar qué opciones y módulos le salen a cada cliente.
              </p>
            </div>
            {(filterPlan !== 'all' || filterStatus !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setFilterPlan('all')
                  setFilterStatus('all')
                }}
                className="text-xs text-emerald-400 hover:underline flex items-center gap-1"
              >
                <X size={12} /> Quitar filtros de lista
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4">
            {(['free', 'pro', 'enterprise'] as const).map((planKey) => {
              const isExpanded = expandedPlan === planKey
              const plan = planConfigs[planKey] || DEFAULT_PLANS[planKey]
              const isSaving = savingPlanId === planKey

              return (
                <div
                  key={planKey}
                  className={`rounded-3xl border transition-all duration-300 backdrop-blur-2xl ${
                    isExpanded
                      ? 'border-emerald-500/40 bg-white/[0.03] shadow-2xl'
                      : 'border-white/10 bg-white/[0.015] hover:bg-white/[0.03]'
                  }`}
                >
                  {/* Barra de cabecera del plan (click para colapsar/desplegar) */}
                  <div
                    onClick={() => setExpandedPlan(isExpanded ? null : planKey)}
                    className="flex cursor-pointer items-center justify-between p-5 select-none"
                  >
                    <div className="flex items-center gap-3.5">
                      <div
                        className={`grid h-10 w-10 place-items-center rounded-2xl border ${
                          planKey === 'free'
                            ? 'border-blue-500/30 bg-blue-500/15 text-blue-300'
                            : planKey === 'pro'
                            ? 'border-purple-500/30 bg-purple-500/15 text-purple-300'
                            : 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                        }`}
                      >
                        {planKey === 'free' ? <Sparkles size={18} /> : planKey === 'pro' ? <ShieldCheck size={18} /> : <Building2 size={18} />}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="font-display text-lg font-bold text-sand-50">{plan.name}</h3>
                          <span className="font-mono text-xs font-bold text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 rounded-full">
                            {plan.price_monthly === 0 ? 'GRATIS' : `RD$ ${plan.price_monthly.toLocaleString()} / mes`}
                          </span>
                        </div>
                        <p className="text-xs text-sand-200/60 mt-0.5">{plan.description}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-4">
                      <div className="hidden sm:flex items-center gap-4 text-xs font-mono text-sand-200/60">
                        <span>Límite: <strong>{plan.max_products}</strong> prod.</span>
                        <span>•</span>
                        <span><strong>{plan.max_stores}</strong> suc.</span>
                      </div>
                      <div className="rounded-full border border-white/10 p-1 text-sand-200/70">
                        {isExpanded ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                      </div>
                    </div>
                  </div>

                  {/* Contenido desplegado del plan */}
                  {isExpanded && (
                    <div className="border-t border-white/10 p-6 space-y-6 animate-fade-in">
                      {/* Parámetros numéricos y límites del plan */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-black/30 p-4 rounded-2xl border border-white/5">
                        <div>
                          <label className="text-[10px] font-mono uppercase tracking-wider text-sand-200/50 block mb-1">
                            Precio Mensual (DOP)
                          </label>
                          <input
                            type="number"
                            value={plan.price_monthly}
                            onChange={(e) => handleUpdatePlanLimit(planKey, 'price_monthly', Number(e.target.value))}
                            className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-1.5 text-xs text-sand-50 outline-none focus:border-emerald-500"
                          />
                        </div>

                        <div>
                          <label className="text-[10px] font-mono uppercase tracking-wider text-sand-200/50 block mb-1">
                            Máx. Productos
                          </label>
                          <input
                            type="number"
                            value={plan.max_products}
                            onChange={(e) => handleUpdatePlanLimit(planKey, 'max_products', Number(e.target.value))}
                            className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-1.5 text-xs text-sand-50 outline-none focus:border-emerald-500"
                          />
                        </div>

                        <div>
                          <label className="text-[10px] font-mono uppercase tracking-wider text-sand-200/50 block mb-1">
                            Máx. Sucursales
                          </label>
                          <input
                            type="number"
                            value={plan.max_stores}
                            onChange={(e) => handleUpdatePlanLimit(planKey, 'max_stores', Number(e.target.value))}
                            className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-1.5 text-xs text-sand-50 outline-none focus:border-emerald-500"
                          />
                        </div>

                        <div>
                          <label className="text-[10px] font-mono uppercase tracking-wider text-sand-200/50 block mb-1">
                            Máx. Usuarios
                          </label>
                          <input
                            type="number"
                            value={plan.max_users}
                            onChange={(e) => handleUpdatePlanLimit(planKey, 'max_users', Number(e.target.value))}
                            className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-1.5 text-xs text-sand-50 outline-none focus:border-emerald-500"
                          />
                        </div>
                      </div>

                      {/* Matriz de Opciones y Módulos Visibles para este Plan */}
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold uppercase tracking-wider text-sand-200/70">
                            Módulos y funciones visibles para clientes en {plan.name}:
                          </span>
                          <span className="text-[10px] text-sand-200/50">
                            Marca las casillas que deseas activar para este plan
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                          {ALL_MODULES.map((m) => {
                            const isEnabled = !!plan.features?.[m.key]
                            return (
                              <div
                                key={m.key}
                                onClick={() => handleTogglePlanFeature(planKey, m.key)}
                                className={`flex cursor-pointer items-start justify-between rounded-2xl border p-3 transition select-none ${
                                  isEnabled
                                    ? 'border-emerald-500/40 bg-emerald-950/20'
                                    : 'border-white/5 bg-black/20 opacity-60 hover:opacity-100'
                                }`}
                              >
                                <div className="pr-2">
                                  <p className="text-xs font-semibold text-sand-50">{m.label}</p>
                                  <p className="text-[10px] text-sand-200/50 mt-0.5 leading-snug">{m.desc}</p>
                                </div>
                                <div
                                  className={`grid h-6 w-6 shrink-0 place-items-center rounded-lg border transition ${
                                    isEnabled
                                      ? 'border-emerald-400 bg-emerald-500 text-black'
                                      : 'border-white/20 bg-white/5 text-transparent'
                                  }`}
                                >
                                  <Check size={14} className="stroke-[3]" />
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      </div>

                      <div className="flex justify-end pt-2 border-t border-white/5">
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => handleSavePlan(planKey)}
                          className="flex items-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 !text-black font-extrabold px-5 py-2.5 text-xs shadow-lift transition active:scale-95 disabled:opacity-50"
                        >
                          <Save size={15} className="!text-black" />
                          <span>{isSaving ? 'Guardando plan…' : `Guardar Cambios de ${plan.name}`}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>

        {/* SECCIÓN 2: DIRECTORIO DE CUENTAS / TENANTS CON FILTROS */}
        <div className="space-y-4 pt-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-bold text-sand-50 flex items-center gap-2">
                <Building2 size={20} className="text-emerald-400" />
                Directorio de Empresas Registradas ({filteredCompanies.length})
              </h2>
              <p className="text-xs text-sand-200/60 mt-0.5">
                Supervisa el estado, modifica el plan sobre la marcha o accede directamente al panel de cada negocio.
              </p>
            </div>

            {/* Barra de Búsqueda y Filtros */}
            <div className="flex items-center gap-2">
              <div className="relative min-w-[260px]">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-sand-200/40" />
                <input
                  type="text"
                  placeholder="Buscar por nombre, slug o RNC..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full rounded-2xl border border-white/10 bg-white/[0.03] pl-10 pr-3 py-2 text-xs text-sand-100 placeholder:text-sand-200/30 outline-none focus:border-emerald-500"
                />
              </div>

              {/* Selector de Plan */}
              <select
                value={filterPlan}
                onChange={(e) => setFilterPlan(e.target.value as any)}
                className="rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-sand-100 outline-none"
              >
                <option value="all" className="bg-[#07130b]">Todos los planes</option>
                <option value="free" className="bg-[#07130b]">Plan Free</option>
                <option value="pro" className="bg-[#07130b]">Plan Pro</option>
                <option value="enterprise" className="bg-[#07130b]">Plan Enterprise</option>
              </select>

              {/* Selector de Estado */}
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value as any)}
                className="rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-sand-100 outline-none"
              >
                <option value="all" className="bg-[#07130b]">Todos los estados</option>
                <option value="active" className="bg-[#07130b]">Solo Activas</option>
                <option value="suspended" className="bg-[#07130b]">Solo Inactivas</option>
              </select>
            </div>
          </div>

          {/* Tabla de Empresas */}
          <div className="overflow-x-auto rounded-3xl border border-white/10 bg-white/[0.02] backdrop-blur-2xl">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/10 bg-white/[0.03] text-sand-200/60 uppercase font-mono text-[10px] tracking-wider">
                <tr>
                  <th className="p-4">Empresa / Negocio</th>
                  <th className="p-4">Plan Actual</th>
                  <th className="p-4">Estado</th>
                  <th className="p-4">Contacto</th>
                  <th className="p-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filteredCompanies.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-sand-200/40">
                      No se encontraron empresas con los filtros seleccionados.
                    </td>
                  </tr>
                ) : (
                  filteredCompanies.map((c) => {
                    const currentPlan = c.plan_id || 'free'
                    return (
                      <tr key={c.id} className="hover:bg-white/[0.02] transition">
                        <td className="p-4">
                          <p className="font-bold text-sand-50 text-sm">{c.name}</p>
                          <span className="text-[10px] font-mono text-sand-200/50 block">slug: {c.slug}</span>
                          {c.rnc && <span className="text-[10px] text-sand-200/40 block">RNC: {c.rnc}</span>}
                        </td>

                        <td className="p-4">
                          <select
                            value={currentPlan}
                            onChange={(e) => handleChangeCompanyPlan(c.id, e.target.value)}
                            className={`rounded-xl border px-2.5 py-1 text-xs font-semibold outline-none transition ${
                              currentPlan === 'free' || currentPlan === 'basic'
                                ? 'border-blue-500/40 bg-blue-500/15 text-blue-300'
                                : currentPlan === 'pro'
                                ? 'border-purple-500/40 bg-purple-500/15 text-purple-300'
                                : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                            }`}
                          >
                            <option value="free" className="bg-[#07130b] text-white">🎁 Plan Free</option>
                            <option value="pro" className="bg-[#07130b] text-white">⭐ Plan Pro</option>
                            <option value="enterprise" className="bg-[#07130b] text-white">💎 Plan Enterprise</option>
                          </select>
                        </td>

                        <td className="p-4">
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(c)}
                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold text-[10px] border transition ${
                              c.status === 'active'
                                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                                : 'border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                            }`}
                          >
                            <span className={`h-1.5 w-1.5 rounded-full ${c.status === 'active' ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                            {c.status === 'active' ? 'Activa' : 'Pausada'}
                          </button>
                        </td>

                        <td className="p-4 text-sand-200/70">
                          {c.email ? <div className="flex items-center gap-1 text-[11px]"><Mail size={12} className="text-sand-200/40" /> {c.email}</div> : null}
                          {c.phone ? <div className="flex items-center gap-1 text-[11px] mt-0.5"><Phone size={12} className="text-sand-200/40" /> {c.phone}</div> : null}
                          {!c.email && !c.phone && <span className="text-sand-200/30">—</span>}
                        </td>

                        <td className="p-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => handleImpersonate(c)}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 transition shadow-sm"
                            >
                              <ExternalLink size={13} /> Entrar
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleStatus(c)}
                              className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/[0.02] p-1.5 text-sand-200/60 hover:text-white transition"
                              title={c.status === 'active' ? 'Suspender empresa' : 'Reactivar empresa'}
                            >
                              <Power size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* MODAL: DAR DE ALTA EMPRESA CON USUARIO DIRECTO EN SUPABASE */}
        {modalNewCompany && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-md animate-fade-in">
            <div className="w-full max-w-xl rounded-3xl border border-emerald-500/40 bg-[#07130b] p-7 shadow-2xl text-sand-50 space-y-5 animate-sheet-in max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b border-white/10 pb-4">
                <div className="flex items-center gap-2.5">
                  <span className="grid h-9 w-9 place-items-center rounded-2xl bg-emerald-500/20 text-emerald-400 font-bold border border-emerald-500/30">
                    <Building2 size={18} />
                  </span>
                  <div>
                    <h3 className="font-display text-lg font-bold text-sand-50">
                      Dar de Alta Empresa & Usuario Directo
                    </h3>
                    <p className="text-[11px] text-sand-200/60">
                      Crea la empresa y su cuenta de acceso en Supabase en un solo paso
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setModalNewCompany(false)}
                  className="rounded-full p-1 text-sand-200/50 hover:bg-white/10 hover:text-white transition"
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleCreateCompanyWithAdmin} className="space-y-4">
                {/* BLOQUE 1: DATOS DE LA EMPRESA */}
                <div className="space-y-3">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-emerald-400 font-bold block">
                    1. Datos de la Empresa / Negocio
                  </span>

                  <div>
                    <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">
                      Nombre Comercial de la Empresa *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Ej: Perfumería Royal"
                      value={newCompForm.name}
                      onChange={(e) => setNewCompForm({ ...newCompForm, name: e.target.value })}
                      className="w-full rounded-2xl border border-white/10 bg-black/40 px-3.5 py-2.5 text-xs text-sand-50 outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">
                        Slug / Identificador (Opcional)
                      </label>
                      <input
                        type="text"
                        placeholder="perfumeria-royal"
                        value={newCompForm.slug}
                        onChange={(e) => setNewCompForm({ ...newCompForm, slug: e.target.value })}
                        className="w-full rounded-2xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-sand-50 outline-none focus:border-emerald-500"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">
                        Plan SaaS Asignado
                      </label>
                      <select
                        value={newCompForm.planId}
                        onChange={(e) => setNewCompForm({ ...newCompForm, planId: e.target.value })}
                        className="w-full rounded-2xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-sand-50 outline-none focus:border-emerald-500 font-semibold"
                      >
                        <option value="free" className="bg-[#07130b] text-white">🎁 Plan Free (RD$ 0)</option>
                        <option value="pro" className="bg-[#07130b] text-white">⭐ Plan Pro (RD$ 1,950)</option>
                        <option value="enterprise" className="bg-[#07130b] text-white">💎 Plan Enterprise (RD$ 3,950)</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">
                        RNC / Identificación Fiscal
                      </label>
                      <input
                        type="text"
                        placeholder="130-12345-6"
                        value={newCompForm.rnc}
                        onChange={(e) => setNewCompForm({ ...newCompForm, rnc: e.target.value })}
                        className="w-full rounded-2xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-sand-50 outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">
                        Teléfono / WhatsApp
                      </label>
                      <input
                        type="tel"
                        placeholder="809-555-1234"
                        value={newCompForm.phone}
                        onChange={(e) => setNewCompForm({ ...newCompForm, phone: e.target.value })}
                        className="w-full rounded-2xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-sand-50 outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>
                </div>

                {/* BLOQUE 2: CREDENCIALES DEL USUARIO DIRECTO EN SUPABASE */}
                <div className="space-y-3 pt-3 border-t border-white/10">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-emerald-400 font-bold block">
                    2. Cuenta de Acceso del Administrador (Supabase Auth)
                  </span>

                  <div>
                    <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">
                      Nombre del Administrador / Dueño
                    </label>
                    <input
                      type="text"
                      placeholder="Ej: Carlos Santana"
                      value={newCompForm.adminFullName}
                      onChange={(e) => setNewCompForm({ ...newCompForm, adminFullName: e.target.value })}
                      className="w-full rounded-2xl border border-white/10 bg-black/40 px-3.5 py-2 text-xs text-sand-50 outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">
                        Correo de Acceso *
                      </label>
                      <input
                        type="email"
                        required
                        placeholder="admin@empresa.com"
                        value={newCompForm.adminEmail}
                        onChange={(e) => setNewCompForm({ ...newCompForm, adminEmail: e.target.value })}
                        className="w-full rounded-2xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-sand-50 outline-none focus:border-emerald-500"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">
                        Contraseña de Acceso *
                      </label>
                      <input
                        type="password"
                        required
                        placeholder="Mínimo 6 caracteres"
                        value={newCompForm.adminPassword}
                        onChange={(e) => setNewCompForm({ ...newCompForm, adminPassword: e.target.value })}
                        className="w-full rounded-2xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-sand-50 outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border border-emerald-500/20 bg-emerald-950/20 p-3 text-[11px] text-sand-200/70 space-y-1">
                  <p className="font-semibold text-emerald-300">✓ Automatización del alta:</p>
                  <p>1. Crea al usuario en Supabase Auth con confirmación automática inmediata.</p>
                  <p>2. Crea la empresa vinculada con su sucursal inicial y rol de Administrador.</p>
                </div>

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => setModalNewCompany(false)}
                    className="rounded-2xl border border-white/10 px-4 py-2.5 text-xs font-semibold text-sand-200 hover:bg-white/5 transition"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={busyCreate}
                    className="flex items-center gap-2 rounded-2xl bg-emerald-500 hover:bg-emerald-400 !text-black font-extrabold px-6 py-2.5 text-xs shadow-lift transition active:scale-95 disabled:opacity-50"
                  >
                    <span>{busyCreate ? 'Creando empresa y usuario…' : '🚀 Guardar y Crear Usuario en Supabase'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
