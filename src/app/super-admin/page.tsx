'use client'

export const dynamic = 'force-dynamic'

import { useEffect, useState, useMemo } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { getSupabase } from '@/lib/supabase/client'
import {
  createCompanyWithAdminAction,
  savePlanConfigAction,
  toggleCompanyStatusServerAction,
  updateCompanyPlanServerAction,
  updateCompanyDetailsAction,
  loadSuperAdminDataAction,
  deleteCompanyTenantAction,
} from '@/actions/saas'
import { Badge, Field, LiquidCard, Loading, Modal } from '@/components/admin/ui'
import { rows, useLoad } from '@/components/admin/hooks'
import {
  ArrowLeft,
  Building2,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  Edit2,
  ExternalLink,
  Filter,
  Globe,
  Lock,
  Mail,
  Phone,
  Plus,
  Power,
  RotateCcw,
  Save,
  Search,
  Settings2,
  ShieldCheck,
  Sliders,
  Sparkles,
  Store,
  User,
  Users,
  X,
  XCircle,
  Trash2,
  AlertTriangle,
  AlertCircle,
  KeyRound,
  Loader2,
  Calendar,
  Activity,
  Palette,
} from 'lucide-react'
import type { Company, SaaSPlan } from '@/lib/types'

export interface ModuleItem {
  key: string
  label: string
  desc: string
  section: 'Principal' | 'Operaciones' | 'Comercial & Clientes' | 'Gestión & Empresa' | 'Tienda Web & Especiales'
}

// Todas las opciones disponibles en el panel lateral de la plataforma
const ALL_MODULES: ModuleItem[] = [
  // --- PRINCIPAL ---
  { key: 'dashboard', label: 'Inicio', desc: 'Panel principal de resumen, accesos rápidos y métricas', section: 'Principal' },
  { key: 'portfolio', label: 'Cartera', desc: 'Visualización de clientes, historial de consumo y filtros', section: 'Principal' },
  { key: 'financials', label: 'Ganancia & Balance', desc: 'Estado de resultados, ingresos, costos y ganancia neta', section: 'Principal' },
  { key: 'pos', label: 'Crear venta / Gasto', desc: 'Punto de venta POS de mostrador y registro de gastos', section: 'Principal' },
  { key: 'quotations', label: 'Cotizaciones', desc: 'Presupuestos para clientes sin reservar ni alterar stock', section: 'Principal' },
  { key: 'orders', label: 'Pedidos', desc: 'Control de órdenes web, pickup y mostrador', section: 'Principal' },

  // --- OPERACIONES ---
  { key: 'inventory', label: 'Inventario', desc: 'Existencias físicas por sucursal, kardex y ajustes', section: 'Operaciones' },
  { key: 'products', label: 'Productos', desc: 'Catálogo de fragancias, marcas, precios y códigos de barras', section: 'Operaciones' },
  { key: 'decants', label: 'Decants & Mililitros', desc: 'Deducción en ml por frascos, mermas y viales fraccionados', section: 'Operaciones' },
  { key: 'price_health', label: 'Salud de Precios', desc: 'Alertas de margen mínimo, rentabilidad y costeo dinámico', section: 'Operaciones' },
  { key: 'purchases', label: 'Compras & Proveedores', desc: 'Órdenes de compra, recepción de mercancía y suplidores', section: 'Operaciones' },
  { key: 'shipments_containers', label: 'Cargas & Envíos', desc: 'Prorrateo de fletes marítimos/aéreos e importaciones', section: 'Operaciones' },
  { key: 'cash', label: 'Caja & Turnos', desc: 'Apertura de turno, gaveta de efectivo y movimientos', section: 'Operaciones' },

  // --- COMERCIAL & CLIENTES ---
  { key: 'customers', label: 'Clientes & CRM', desc: 'Directorio de clientes, números de WhatsApp y saldos', section: 'Comercial & Clientes' },
  { key: 'credits', label: 'Cuentas por Cobrar / Pagar', desc: 'Cobranza de créditos a clientes y deudas con proveedores', section: 'Comercial & Clientes' },
  { key: 'commissions', label: 'Comisiones', desc: 'Liquidación de comisiones a empleados sobre ventas', section: 'Comercial & Clientes' },
  { key: 'collaborators', label: 'Colaboradores & B2B', desc: 'Asignación de perfumes a vendedores externos y liquidación', section: 'Comercial & Clientes' },
  { key: 'promotions', label: 'Ofertas & Precios', desc: 'Descuentos por volumen, paquetes y promociones temporales', section: 'Comercial & Clientes' },
  { key: 'discounts', label: 'Cupones', desc: 'Generación de cupones de descuento para marketing', section: 'Comercial & Clientes' },
  { key: 'categories', label: 'Categorías', desc: 'Familias olfativas, marcas y clasificación de productos', section: 'Comercial & Clientes' },

  // --- GESTIÓN & EMPRESA ---
  { key: 'stores', label: 'Sucursales', desc: 'Creación y administración de locales físicos y online', section: 'Gestión & Empresa' },
  { key: 'users', label: 'Empleados', desc: 'Cuentas de acceso, asignación a sucursales y estados', section: 'Gestión & Empresa' },
  { key: 'roles', label: 'Roles & Permisos', desc: 'Matriz de privilegios granulares y restricción de costos', section: 'Gestión & Empresa' },
  { key: 'reports', label: 'Reportes Financieros', desc: 'Gráficos avanzados, ventas por vendedor y exportaciones', section: 'Gestión & Empresa' },
  { key: 'accounting_dgii', label: 'Panel de Contador', desc: 'Formatos 606/607, ITBIS fiscal y retenciones', section: 'Gestión & Empresa' },
  { key: 'audit', label: 'Centro de Auditoría', desc: 'Historial de actividades, logs y trazabilidad de cambios', section: 'Gestión & Empresa' },
  { key: 'data_export', label: 'Importar / Exportar', desc: 'Carga masiva por Excel/CSV y respaldo de información', section: 'Gestión & Empresa' },
  { key: 'settings', label: 'Configuración', desc: 'RNC, moneda, tarifas de delivery y datos fiscales', section: 'Gestión & Empresa' },
  { key: 'support', label: 'Soporte General', desc: 'Centro de ayuda, guías del sistema y tickets de asistencia', section: 'Gestión & Empresa' },

  // --- TIENDA WEB & ESPECIALES ---
  { key: 'catalog_web', label: 'Catálogo Web & Tienda Online', desc: 'Acceso a la tienda virtual pública para compradores', section: 'Tienda Web & Especiales' },
  { key: 'flash_sale', label: 'Modo Venta Flash', desc: 'Cobro rápido sin requerir inventario previo', section: 'Tienda Web & Especiales' },
]

// Mapeo inicial de características para todos los módulos
const ALL_ENABLED_MAP: Record<string, boolean> = ALL_MODULES.reduce(
  (acc, m) => ({ ...acc, [m.key]: true }),
  {} as Record<string, boolean>,
)

// Planes estándar con todos los módulos tipificados
const DEFAULT_PLANS: Record<string, SaaSPlan> = {
  free: {
    id: 'free',
    name: 'Plan Free',
    description: 'Para emprendedores y tiendas pequeñas que inician',
    price_monthly: 0,
    max_users: 1,
    max_stores: 1,
    max_products: 50,
    features: {
      dashboard: true,
      portfolio: false,
      financials: false,
      pos: true,
      quotations: true,
      orders: false,
      inventory: true,
      products: true,
      decants: false,
      price_health: false,
      purchases: false,
      shipments_containers: false,
      cash: false,
      customers: true,
      credits: false,
      commissions: false,
      collaborators: false,
      promotions: false,
      discounts: false,
      categories: true,
      stores: false,
      users: false,
      roles: false,
      reports: false,
      accounting_dgii: false,
      audit: false,
      data_export: false,
      settings: true,
      support: true,
      catalog_web: false,
      flash_sale: true,
    },
    active: true,
  },
  pro: {
    id: 'pro',
    name: 'Plan Pro',
    description: 'Para negocios en crecimiento con vendedores y crédito',
    price_monthly: 500,
    max_users: 3,
    max_stores: 2,
    max_products: 100,
    features: {
      dashboard: true,
      portfolio: true,
      financials: true,
      pos: true,
      quotations: true,
      orders: true,
      inventory: true,
      products: true,
      decants: true,
      price_health: true,
      purchases: false,
      shipments_containers: false,
      cash: true,
      customers: true,
      credits: true,
      commissions: true,
      collaborators: true,
      promotions: true,
      discounts: true,
      categories: true,
      stores: false,
      users: true,
      roles: true,
      reports: true,
      accounting_dgii: false,
      audit: false,
      data_export: true,
      settings: true,
      support: true,
      catalog_web: true,
      flash_sale: true,
    },
    active: true,
  },
  enterprise: {
    id: 'enterprise',
    name: 'Plan Enterprise',
    description: 'Acceso ilimitado con auditoría, compras y finanzas avanzadas',
    price_monthly: 1000,
    max_users: 100,
    max_stores: 10,
    max_products: 9999,
    features: { ...ALL_ENABLED_MAP },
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

  // Modal Editar Empresa y Usuario (con todos los módulos)
  const [editingCompany, setEditingCompany] = useState<Company | null>(null)
  const [busyEdit, setBusyEdit] = useState(false)
  const [editCompForm, setEditCompForm] = useState<{
    name: string
    slug: string
    legalName: string
    rnc: string
    phone: string
    email: string
    planId: string
    status: 'active' | 'suspended'
    adminUserId: string
    adminFullName: string
    adminEmail: string
    adminNewPassword?: string
    customFeatures: Record<string, boolean>
  }>({
    name: '',
    slug: '',
    legalName: '',
    rnc: '',
    phone: '',
    email: '',
    planId: 'free',
    status: 'active',
    adminUserId: '',
    adminFullName: '',
    adminEmail: '',
    adminNewPassword: '',
    customFeatures: {},
  })

  // Modal Borrado Seguro de Cuenta de Empresa
  const [deletingCompany, setDeletingCompany] = useState<Company | null>(null)
  const [adminPasswordForDelete, setAdminPasswordForDelete] = useState('')
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteErr, setDeleteErr] = useState('')

  function toast(msg: string, kind?: 'ok' | 'err') {
    setToastMsg({ msg, kind })
    setTimeout(() => setToastMsg(null), 3500)
  }

  // Carga de datos vía Server Action (Super Admin) para evitar bloqueo de RLS en companies y saas_plans
  const data = useLoad(async () => {
    const res = await loadSuperAdminDataAction()
    if (!res.success) {
      toast(res.error || 'Error al cargar datos del Centro de Control', 'err')
      return { companies: [], plans: Object.values(DEFAULT_PLANS), profiles: [] }
    }

    const companies = res.companies || []
    const dbPlans = res.plans || []
    const profs = res.profiles || []

    // Mezclar planes de la base de datos con los default
    const mergedPlans: Record<string, SaaSPlan> = { ...DEFAULT_PLANS }
    if (dbPlans && dbPlans.length > 0) {
      dbPlans.forEach((p) => {
        mergedPlans[p.id] = {
          ...DEFAULT_PLANS[p.id],
          ...p,
          price_monthly: p.price_monthly !== undefined && p.price_monthly !== null ? Number(p.price_monthly) : DEFAULT_PLANS[p.id]?.price_monthly ?? 0,
          max_products: p.max_products !== undefined && p.max_products !== null ? Number(p.max_products) : DEFAULT_PLANS[p.id]?.max_products ?? 25,
          max_stores: p.max_stores !== undefined && p.max_stores !== null ? Number(p.max_stores) : DEFAULT_PLANS[p.id]?.max_stores ?? 1,
          max_users: p.max_users !== undefined && p.max_users !== null ? Number(p.max_users) : DEFAULT_PLANS[p.id]?.max_users ?? 1,
          features: { ...(DEFAULT_PLANS[p.id]?.features || {}), ...(p.features || {}) },
        }
      })
    }
    setPlanConfigs(mergedPlans)

    const authUsers = (res as any).authUsers || []
    const recentOrders = (res as any).recentOrders || []

    return { companies, plans: Object.values(mergedPlans), profiles: profs, authUsers, recentOrders }
  }, [])

  const companies = data.data?.companies ?? []
  const profiles = data.data?.profiles ?? []
  const authUsers: any[] = (data.data as any)?.authUsers ?? []
  const recentOrders: any[] = (data.data as any)?.recentOrders ?? []

  function getAccountAge(createdAt?: string | null): { text: string; dateStr: string } {
    if (!createdAt) return { text: '—', dateStr: '' }
    const d = new Date(createdAt)
    if (isNaN(d.getTime())) return { text: '—', dateStr: '' }

    const now = new Date()
    const diffMs = now.getTime() - d.getTime()
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24))
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60))

    const dateStr = d.toLocaleDateString('es-DO', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })

    if (diffHours < 24) {
      return { text: diffHours <= 1 ? 'Creada hoy' : `Hace ${diffHours}h`, dateStr }
    }
    if (diffDays === 1) {
      return { text: 'Hace 1 día', dateStr }
    }
    if (diffDays < 30) {
      return { text: `Hace ${diffDays} días`, dateStr }
    }
    const diffMonths = Math.floor(diffDays / 30)
    if (diffMonths < 12) {
      return { text: `Hace ${diffMonths} ${diffMonths === 1 ? 'mes' : 'meses'}`, dateStr }
    }
    const diffYears = Math.floor(diffDays / 365)
    return { text: `Hace ${diffYears} ${diffYears === 1 ? 'año' : 'años'}`, dateStr }
  }

  function getInactivityStatus(
    company: Company,
    adminProf?: any,
  ): {
    label: string
    tone: 'active' | 'warning' | 'idle'
    detail: string
  } {
    if (company.status === 'suspended') {
      return {
        label: 'Suspendida',
        tone: 'warning',
        detail: 'Acceso en pausa',
      }
    }

    const authUser = authUsers.find(
      (u) =>
        u.id === adminProf?.id ||
        (adminProf?.email && u.email?.toLowerCase() === adminProf.email.toLowerCase()),
    )
    const lastSignIn = authUser?.last_sign_in_at ? new Date(authUser.last_sign_in_at) : null
    const lastOrder = recentOrders.find((o) => o.company_id === company.id)
    const lastOrderDate = lastOrder?.created_at ? new Date(lastOrder.created_at) : null
    const lastProfileUpdate = adminProf?.updated_at ? new Date(adminProf.updated_at) : null

    const dates = [lastSignIn, lastOrderDate, lastProfileUpdate].filter(Boolean) as Date[]
    if (dates.length === 0) {
      const createdD = company.created_at ? new Date(company.created_at) : null
      if (createdD) {
        const days = Math.floor((Date.now() - createdD.getTime()) / (1000 * 60 * 60 * 24))
        return {
          label: days > 0 ? `Sin actividad (${days}d)` : 'Sin actividad aún',
          tone: 'idle',
          detail: 'Esperando primer ingreso',
        }
      }
      return { label: 'Sin actividad', tone: 'idle', detail: '—' }
    }

    const latest = new Date(Math.max(...dates.map((d) => d.getTime())))
    const diffMs = Date.now() - latest.getTime()
    const diffMins = Math.floor(diffMs / (1000 * 60))
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60))
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24))

    if (diffMins < 60) {
      return {
        label: 'Activa ahora',
        tone: 'active',
        detail: diffMins <= 2 ? 'En línea' : `Hace ${diffMins} min`,
      }
    }
    if (diffHours < 24) {
      return {
        label: 'Activa hoy',
        tone: 'active',
        detail: `Hace ${diffHours}h`,
      }
    }
    if (diffDays <= 7) {
      return {
        label: `Inactiva ${diffDays}d`,
        tone: 'warning',
        detail: `Último ingreso: hace ${diffDays} días`,
      }
    }
    return {
      label: `Inactiva ${diffDays}d`,
      tone: 'idle',
      detail: `Sin uso hace más de ${Math.floor(diffDays / 7)} semanas`,
    }
  }

  async function handleConfirmDeleteCompany(e: React.FormEvent) {
    e.preventDefault()
    if (!deletingCompany) return
    if (!adminPasswordForDelete) {
      setDeleteErr('Ingresa tu contraseña de administrador para autorizar la eliminación')
      return
    }

    setDeleteBusy(true)
    setDeleteErr('')
    try {
      const res = await deleteCompanyTenantAction({
        companyId: deletingCompany.id,
        adminPassword: adminPasswordForDelete,
      })
      if (!res.success) {
        setDeleteErr(res.error || 'Error al eliminar empresa')
        setDeleteBusy(false)
        return
      }

      toast(`La cuenta de "${deletingCompany.name}" ha sido eliminada con éxito`)
      setDeletingCompany(null)
      setAdminPasswordForDelete('')
      setDeleteErr('')
      data.reload()
    } catch (err: any) {
      setDeleteErr(err.message || 'Error inesperado al eliminar la empresa')
    } finally {
      setDeleteBusy(false)
    }
  }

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

  // Activar o desactivar todos los módulos de un plan
  function handleSetAllPlanFeatures(planKey: string, val: boolean) {
    setPlanConfigs((prev) => {
      const currentPlan = prev[planKey]
      if (!currentPlan) return prev
      const updated: Record<string, boolean> = {}
      ALL_MODULES.forEach((m) => {
        updated[m.key] = val
      })
      return {
        ...prev,
        [planKey]: {
          ...currentPlan,
          features: updated,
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

  // Abrir modal de edición completa para empresa y usuario
  function handleOpenEditCompany(c: Company) {
    const adminProf =
      profiles.find((p) => p.default_company_id === c.id && p.role === 'admin') ||
      profiles.find((p) => p.default_company_id === c.id)

    const basePlanFeatures = planConfigs[c.plan_id || 'free']?.features || DEFAULT_PLANS.free.features
    const companyCustomFeatures = (c.settings as any)?.features || {}
    const merged = { ...basePlanFeatures, ...companyCustomFeatures }

    setEditingCompany(c)
    setEditCompForm({
      name: c.name || '',
      slug: c.slug || '',
      legalName: c.legal_name || '',
      rnc: c.rnc || '',
      phone: c.phone || '',
      email: c.email || '',
      planId: c.plan_id || 'free',
      status: (c.status as any) || 'active',
      adminUserId: adminProf?.id || '',
      adminFullName: adminProf?.full_name || '',
      adminEmail: adminProf?.email || c.email || '',
      adminNewPassword: '',
      customFeatures: merged,
    })
  }

  function handleToggleEditFeature(moduleKey: string) {
    setEditCompForm((prev) => ({
      ...prev,
      customFeatures: {
        ...prev.customFeatures,
        [moduleKey]: !prev.customFeatures[moduleKey],
      },
    }))
  }

  function handleSetAllEditFeatures(val: boolean) {
    setEditCompForm((prev) => {
      const updated: Record<string, boolean> = {}
      ALL_MODULES.forEach((m) => {
        updated[m.key] = val
      })
      return {
        ...prev,
        customFeatures: updated,
      }
    })
  }

  function handleResetEditFeaturesToPlan(planId: string) {
    const planFeatures = planConfigs[planId]?.features || DEFAULT_PLANS[planId]?.features || {}
    setEditCompForm((prev) => ({
      ...prev,
      customFeatures: { ...planFeatures },
    }))
  }

  async function handleSaveCompanyEdit(e: React.FormEvent) {
    e.preventDefault()
    if (!editingCompany) return
    if (!editCompForm.name.trim()) return toast('El nombre de la empresa es obligatorio', 'err')

    setBusyEdit(true)
    try {
      const res = await updateCompanyDetailsAction({
        companyId: editingCompany.id,
        name: editCompForm.name,
        slug: editCompForm.slug,
        legalName: editCompForm.legalName,
        rnc: editCompForm.rnc,
        phone: editCompForm.phone,
        email: editCompForm.email,
        planId: editCompForm.planId,
        status: editCompForm.status,
        adminUserId: editCompForm.adminUserId || undefined,
        adminFullName: editCompForm.adminFullName || undefined,
        adminEmail: editCompForm.adminEmail || undefined,
        adminNewPassword: editCompForm.adminNewPassword?.trim() || undefined,
        customFeatures: editCompForm.customFeatures,
      })

      if (!res.success) throw new Error(res.error)

      toast('¡Empresa, usuario y módulos actualizados correctamente!')
      setEditingCompany(null)
      data.reload()
    } catch (err: any) {
      toast(err.message || 'Error al guardar cambios', 'err')
    } finally {
      setBusyEdit(false)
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
      localStorage.setItem('ip_company', comp.id)
    } catch {}
    toast(`Ingresando al entorno de ${comp.name}...`)
    router.push('/admin')
  }

  // Módulos agrupados por sección para navegación visual limpia
  const groupedModules = useMemo(() => {
    const map: Record<string, ModuleItem[]> = {}
    ALL_MODULES.forEach((m) => {
      if (!map[m.section]) map[m.section] = []
      map[m.section].push(m)
    })
    return map
  }, [])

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
                Gestión centralizada de planes, empresas, suscripciones, usuarios y activación de módulos
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/super-admin/plantillas"
              className="flex items-center gap-2 rounded-2xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold px-4 py-2.5 text-xs shadow-lift transition active:scale-95 border border-purple-400/30 cursor-pointer"
            >
              <Palette size={16} />
              <span>Plantillas & Diseñador IA</span>
            </Link>

            <button
              type="button"
              onClick={() => setModalNewCompany(true)}
              className="flex items-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-5 py-2.5 text-xs shadow-lift transition active:scale-95 border border-emerald-400/30 cursor-pointer"
            >
              <Plus size={16} /> Dar de Alta Empresa & Usuario
            </button>
          </div>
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

        {/* SECCIÓN 1: PLANES DESPLEGABLES CON TODAS LAS OPCIONES DEL PANEL LATERAL */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-xl font-bold text-sand-50 flex items-center gap-2">
                <Sliders size={20} className="text-emerald-400" />
                Configuración de Planes & Opciones Desplegables ({ALL_MODULES.length} módulos disponibles)
              </h2>
              <p className="text-xs text-sand-200/60 mt-0.5">
                Configura exactamente cuáles de las {ALL_MODULES.length} opciones del panel izquierdo le salen a los clientes según su suscripción.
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
                  {/* Barra de cabecera del plan */}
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

                      {/* Botones de acción rápida para selección en masa */}
                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <div>
                          <span className="text-xs font-bold uppercase tracking-wider text-sand-200/70 block">
                            Opciones del panel izquierdo incluidas en {plan.name}:
                          </span>
                          <span className="text-[10px] text-sand-200/50">
                            Activa o desactiva qué secciones ve el cliente en su barra de navegación lateral.
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleSetAllPlanFeatures(planKey, true)}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 transition"
                          >
                            <CheckCheck size={13} /> Activar todos ({ALL_MODULES.length})
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSetAllPlanFeatures(planKey, false)}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs font-semibold text-sand-200/70 hover:bg-white/10 transition"
                          >
                            <XCircle size={13} /> Desactivar todos
                          </button>
                        </div>
                      </div>

                      {/* Lista de Módulos agrupada por Sección */}
                      <div className="space-y-5">
                        {Object.entries(groupedModules).map(([sectionTitle, mods]) => (
                          <div key={sectionTitle} className="space-y-2.5">
                            <span className="text-[11px] font-mono uppercase tracking-wider text-emerald-400 font-bold block border-b border-white/5 pb-1">
                              📂 Sección: {sectionTitle}
                            </span>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                              {mods.map((m) => {
                                const isEnabled = !!plan.features?.[m.key]
                                return (
                                  <div
                                    key={m.key}
                                    onClick={() => handleTogglePlanFeature(planKey, m.key)}
                                    className={`flex cursor-pointer items-start justify-between rounded-2xl border p-3.5 transition select-none ${
                                      isEnabled
                                        ? 'border-emerald-500/40 bg-emerald-950/20 shadow-sm'
                                        : 'border-white/5 bg-black/25 opacity-55 hover:opacity-95'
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
                        ))}
                      </div>

                      <div className="flex justify-end pt-3 border-t border-white/10">
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => handleSavePlan(planKey)}
                          className="flex items-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 !text-black font-extrabold px-6 py-2.5 text-xs shadow-lift transition active:scale-95 disabled:opacity-50"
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

        {/* SECCIÓN 2: DIRECTORIO DE CUENTAS CON BOTÓN PARA EDITAR USUARIO & EMPRESA */}
        <div className="space-y-4 pt-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-bold text-sand-50 flex items-center gap-2">
                <Building2 size={20} className="text-emerald-400" />
                Directorio de Empresas & Usuarios Registrados ({filteredCompanies.length})
              </h2>
              <p className="text-xs text-sand-200/60 mt-0.5">
                Toca <strong>Editar</strong> en cualquier cliente para personalizar directamente su usuario, contraseña, plan o habilitarle opciones específicas.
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
                className="rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-sand-100 outline-none cursor-pointer"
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
                className="rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-sand-100 outline-none cursor-pointer"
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
                  <th className="p-4">Usuario Admin</th>
                  <th className="p-4">Antigüedad</th>
                  <th className="p-4">Actividad</th>
                  <th className="p-4">Plan Actual</th>
                  <th className="p-4">Estado</th>
                  <th className="p-4">Contacto</th>
                  <th className="p-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filteredCompanies.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-8 text-center text-sand-200/40">
                      No se encontraron empresas con los filtros seleccionados.
                    </td>
                  </tr>
                ) : (
                  filteredCompanies.map((c) => {
                    const currentPlan = c.plan_id || 'free'
                    const adminProf =
                      profiles.find((p) => p.default_company_id === c.id && p.role === 'admin') ||
                      profiles.find((p) => p.default_company_id === c.id)
                    const age = getAccountAge(c.created_at || adminProf?.created_at)
                    const inact = getInactivityStatus(c, adminProf)

                    return (
                      <tr key={c.id} className="hover:bg-white/[0.02] transition">
                        <td className="p-4">
                          <p className="font-bold text-sand-50 text-sm">{c.name}</p>
                          <span className="text-[10px] font-mono text-sand-200/50 block">slug: {c.slug}</span>
                          {c.rnc && <span className="text-[10px] text-sand-200/40 block">RNC: {c.rnc}</span>}
                        </td>

                        <td className="p-4">
                          <p className="font-semibold text-sand-100">{adminProf?.full_name || 'Sin asignar'}</p>
                          <span className="text-[11px] text-sand-200/50 block">{adminProf?.email || c.email || '—'}</span>
                        </td>

                        <td className="p-4 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <Calendar size={13} className="text-sand-200/50" />
                            <span className="font-semibold text-sand-100">{age.text}</span>
                          </div>
                          {age.dateStr && (
                            <span className="text-[10px] font-mono text-sand-200/50 block mt-0.5">
                              {age.dateStr}
                            </span>
                          )}
                        </td>

                        <td className="p-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-semibold text-[10px] border ${
                              inact.tone === 'active'
                                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                                : inact.tone === 'warning'
                                ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                                : 'border-white/10 bg-white/5 text-sand-200/60'
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                inact.tone === 'active'
                                  ? 'bg-emerald-400 animate-pulse'
                                  : inact.tone === 'warning'
                                  ? 'bg-amber-400'
                                  : 'bg-sand-200/40'
                              }`}
                            />
                            {inact.label}
                          </span>
                          <span className="text-[10px] text-sand-200/50 block mt-0.5">
                            {inact.detail}
                          </span>
                        </td>

                        <td className="p-4">
                          <select
                            value={currentPlan}
                            onChange={(e) => handleChangeCompanyPlan(c.id, e.target.value)}
                            className={`rounded-xl border px-2.5 py-1 text-xs font-semibold outline-none transition cursor-pointer ${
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
                            {/* BOTÓN EDITAR USUARIO & EMPRESA */}
                            <button
                              type="button"
                              onClick={() => handleOpenEditCompany(c)}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-3 py-1.5 text-xs font-semibold text-sand-100 hover:bg-white/10 hover:text-white transition shadow-sm"
                              title="Editar datos de empresa, usuario y módulos"
                            >
                              <Edit2 size={13} /> Editar
                            </button>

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

                            {/* BOTÓN ELIMINAR CUENTA (Acción Destructiva con Contraseña) */}
                            {c.id !== 'c0000000-0000-0000-0000-000000000001' && c.slug !== 'infinite-smells' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setDeletingCompany(c)
                                  setAdminPasswordForDelete('')
                                  setDeleteErr('')
                                }}
                                className="inline-flex items-center gap-1 rounded-xl border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20 hover:text-rose-200 transition cursor-pointer"
                                title="Eliminar cuenta de empresa (requiere contraseña de administrador)"
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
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

        {/* MODAL 1: EDITAR EMPRESA, USUARIO Y TODAS LAS OPCIONES DEL PANEL LATERAL */}
        {editingCompany && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-md animate-fade-in">
            <div className="w-full max-w-4xl rounded-3xl border border-emerald-500/40 bg-[#07130b] p-7 shadow-2xl text-sand-50 space-y-6 animate-sheet-in max-h-[92vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b border-white/10 pb-4">
                <div className="flex items-center gap-3">
                  <span className="grid h-10 w-10 place-items-center rounded-2xl bg-emerald-500/20 text-emerald-400 font-bold border border-emerald-500/30">
                    <Settings2 size={20} />
                  </span>
                  <div>
                    <h3 className="font-display text-xl font-bold text-sand-50">
                      Editar Usuario, Empresa & Módulos Activos
                    </h3>
                    <p className="text-xs text-sand-200/60">
                      {editingCompany.name} · Personaliza los accesos a las {ALL_MODULES.length} opciones del panel izquierdo
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingCompany(null)}
                  className="rounded-full p-1.5 text-sand-200/50 hover:bg-white/10 hover:text-white transition"
                >
                  <X size={20} />
                </button>
              </div>

              <form onSubmit={handleSaveCompanyEdit} className="space-y-6">
                {/* BLOQUE 1: DATOS GENERALES Y PLAN */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-white/[0.02] p-4 rounded-2xl border border-white/5">
                  <div>
                    <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">
                      Nombre de la Empresa *
                    </label>
                    <input
                      type="text"
                      required
                      value={editCompForm.name}
                      onChange={(e) => setEditCompForm({ ...editCompForm, name: e.target.value })}
                      className="field !h-10 text-xs !bg-black/40 !border-white/10"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">
                      Plan SaaS Asignado
                    </label>
                    <select
                      value={editCompForm.planId}
                      onChange={(e) => {
                        const newPlan = e.target.value
                        setEditCompForm({ ...editCompForm, planId: newPlan })
                        handleResetEditFeaturesToPlan(newPlan)
                      }}
                      className="field !h-10 text-xs !bg-black/40 !border-white/10 cursor-pointer"
                    >
                      <option value="free" className="bg-[#07130b]">🎁 Plan Free</option>
                      <option value="pro" className="bg-[#07130b]">⭐ Plan Pro</option>
                      <option value="enterprise" className="bg-[#07130b]">💎 Plan Enterprise</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">
                      Estado de la Cuenta
                    </label>
                    <select
                      value={editCompForm.status}
                      onChange={(e) => setEditCompForm({ ...editCompForm, status: e.target.value as any })}
                      className="field !h-10 text-xs !bg-black/40 !border-white/10 cursor-pointer"
                    >
                      <option value="active" className="bg-[#07130b]">Activa (Operación normal)</option>
                      <option value="suspended" className="bg-[#07130b]">Suspendida (Acceso bloqueado)</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">
                      RNC / Identificación Fiscal
                    </label>
                    <input
                      type="text"
                      value={editCompForm.rnc}
                      onChange={(e) => setEditCompForm({ ...editCompForm, rnc: e.target.value })}
                      placeholder="132-45678-9"
                      className="field !h-10 text-xs !bg-black/40 !border-white/10"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">
                      Teléfono de Contacto
                    </label>
                    <input
                      type="text"
                      value={editCompForm.phone}
                      onChange={(e) => setEditCompForm({ ...editCompForm, phone: e.target.value })}
                      placeholder="809-555-1234"
                      className="field !h-10 text-xs !bg-black/40 !border-white/10"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">
                      Slug / Identificador URL
                    </label>
                    <input
                      type="text"
                      value={editCompForm.slug}
                      onChange={(e) => setEditCompForm({ ...editCompForm, slug: e.target.value })}
                      className="field !h-10 text-xs font-mono !bg-black/40 !border-white/10 text-sand-200/80"
                    />
                  </div>
                </div>

                {/* BLOQUE 2: USUARIO ADMINISTRADOR */}
                <div className="bg-emerald-950/20 p-4 rounded-2xl border border-emerald-500/20 space-y-3">
                  <div className="flex items-center gap-2">
                    <User size={15} className="text-emerald-400" />
                    <span className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                      Usuario Administrador Principal
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">
                        Nombre Completo del Usuario
                      </label>
                      <input
                        type="text"
                        value={editCompForm.adminFullName}
                        onChange={(e) => setEditCompForm({ ...editCompForm, adminFullName: e.target.value })}
                        className="field !h-10 text-xs !bg-black/40 !border-white/10"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">
                        Correo de Acceso en Supabase
                      </label>
                      <input
                        type="email"
                        value={editCompForm.adminEmail}
                        onChange={(e) => setEditCompForm({ ...editCompForm, adminEmail: e.target.value })}
                        className="field !h-10 text-xs font-mono !bg-black/40 !border-white/10"
                      />
                    </div>

                    <div className="sm:col-span-2 pt-2 border-t border-white/5">
                      <label className="text-[11px] font-semibold text-emerald-300 block mb-1">
                        Nueva Contraseña (Opcional - Cambio Directo)
                      </label>
                      <input
                        type="password"
                        placeholder="Escribe una nueva contraseña (mínimo 6 caracteres) para cambiarla de inmediato"
                        value={editCompForm.adminNewPassword || ''}
                        onChange={(e) => setEditCompForm({ ...editCompForm, adminNewPassword: e.target.value })}
                        className="field !h-10 text-xs !bg-black/50 !border-emerald-500/30 text-white placeholder:text-sand-200/30"
                      />
                      <span className="text-[10px] text-sand-200/50 mt-1 block">
                        Si el cliente olvidó su contraseña o el correo de restablecimiento no le llega, puedes cambiarla aquí directamente sin confirmaciones por correo.
                      </span>
                    </div>
                  </div>
                </div>

                {/* BLOQUE 3: TODAS LAS OPCIONES DEL PANEL IZQUIERDO ({ALL_MODULES.length}) */}
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
                    <div>
                      <h4 className="text-sm font-bold text-sand-50 flex items-center gap-2">
                        <Sliders size={16} className="text-emerald-400" />
                        Opciones del Panel Izquierdo Habilitadas ({ALL_MODULES.length} módulos)
                      </h4>
                      <p className="text-[11px] text-sand-200/60 mt-0.5">
                        Marca las casillas que este usuario o empresa verá activas en su barra lateral.
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleSetAllEditFeatures(true)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 transition"
                      >
                        <CheckCheck size={13} /> Habilitar Todos ({ALL_MODULES.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSetAllEditFeatures(false)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs font-semibold text-sand-200/70 hover:bg-white/10 transition"
                      >
                        <XCircle size={13} /> Desactivar Todos
                      </button>
                      <button
                        type="button"
                        onClick={() => handleResetEditFeaturesToPlan(editCompForm.planId)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs font-semibold text-sand-200/70 hover:bg-white/10 transition"
                        title="Restablecer según su plan"
                      >
                        <RotateCcw size={13} /> Reset al Plan
                      </button>
                    </div>
                  </div>

                  {/* Agrupación de todos los módulos por sección */}
                  <div className="space-y-5">
                    {Object.entries(groupedModules).map(([sectionTitle, mods]) => (
                      <div key={sectionTitle} className="space-y-2.5">
                        <span className="text-[11px] font-mono uppercase tracking-wider text-emerald-400 font-bold block border-b border-white/5 pb-1">
                          📂 {sectionTitle}
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                          {mods.map((m) => {
                            const isEnabled = !!editCompForm.customFeatures?.[m.key]
                            return (
                              <div
                                key={m.key}
                                onClick={() => handleToggleEditFeature(m.key)}
                                className={`flex cursor-pointer items-start justify-between rounded-2xl border p-3.5 transition select-none ${
                                  isEnabled
                                    ? 'border-emerald-500/40 bg-emerald-950/20 shadow-sm'
                                    : 'border-white/5 bg-black/25 opacity-55 hover:opacity-95'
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
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => setEditingCompany(null)}
                    className="rounded-xl border border-white/10 px-5 py-2.5 text-xs font-semibold text-sand-200 hover:bg-white/5"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={busyEdit}
                    className="flex items-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 !text-black font-extrabold px-6 py-2.5 text-xs shadow-lift transition active:scale-95 disabled:opacity-50"
                  >
                    <Save size={15} className="!text-black" />
                    <span>{busyEdit ? 'Guardando cambios…' : 'Guardar Cambios de la Empresa'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* MODAL 2: DAR DE ALTA EMPRESA CON USUARIO DIRECTO EN SUPABASE */}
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
                      className="field !h-10 text-xs !bg-black/40 !border-white/10"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">
                        RNC Fiscal (Opcional)
                      </label>
                      <input
                        type="text"
                        placeholder="Ej: 132-45678-9"
                        value={newCompForm.rnc}
                        onChange={(e) => setNewCompForm({ ...newCompForm, rnc: e.target.value })}
                        className="field !h-10 text-xs !bg-black/40 !border-white/10"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">
                        Plan Inicial Asignado
                      </label>
                      <select
                        value={newCompForm.planId}
                        onChange={(e) => setNewCompForm({ ...newCompForm, planId: e.target.value })}
                        className="field !h-10 text-xs !bg-black/40 !border-white/10 cursor-pointer"
                      >
                        <option value="free" className="bg-[#07130b]">🎁 Plan Free</option>
                        <option value="pro" className="bg-[#07130b]">⭐ Plan Pro</option>
                        <option value="enterprise" className="bg-[#07130b]">💎 Plan Enterprise</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">
                        Teléfono / WhatsApp
                      </label>
                      <input
                        type="text"
                        placeholder="809-555-0100"
                        value={newCompForm.phone}
                        onChange={(e) => setNewCompForm({ ...newCompForm, phone: e.target.value })}
                        className="field !h-10 text-xs !bg-black/40 !border-white/10"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">
                        Slug Personalizado (Opcional)
                      </label>
                      <input
                        type="text"
                        placeholder="perfumeria-royal"
                        value={newCompForm.slug}
                        onChange={(e) => setNewCompForm({ ...newCompForm, slug: e.target.value })}
                        className="field !h-10 text-xs font-mono !bg-black/40 !border-white/10 text-sand-200/80"
                      />
                    </div>
                  </div>
                </div>

                {/* BLOQUE 2: CREDENCIALES DEL USUARIO DIRECTO EN SUPABASE */}
                <div className="space-y-3 pt-3 border-t border-white/10">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-emerald-400 font-bold block">
                    2. Cuenta de Acceso Directo (Supabase Auth)
                  </span>

                  <div>
                    <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">
                      Nombre Completo del Administrador
                    </label>
                    <input
                      type="text"
                      placeholder="Ej: Carlos Santana"
                      value={newCompForm.adminFullName}
                      onChange={(e) => setNewCompForm({ ...newCompForm, adminFullName: e.target.value })}
                      className="field !h-10 text-xs !bg-black/40 !border-white/10"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">
                      Correo Electrónico de Inicio de Sesión *
                    </label>
                    <input
                      type="email"
                      required
                      placeholder="admin@perfumeriaroyal.com"
                      value={newCompForm.adminEmail}
                      onChange={(e) => setNewCompForm({ ...newCompForm, adminEmail: e.target.value })}
                      className="field !h-10 text-xs font-mono !bg-black/40 !border-white/10"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">
                      Contraseña Directa * (mínimo 6 caracteres)
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      placeholder="••••••••••••"
                      value={newCompForm.adminPassword}
                      onChange={(e) => setNewCompForm({ ...newCompForm, adminPassword: e.target.value })}
                      className="field !h-10 text-xs font-mono !bg-black/40 !border-white/10"
                    />
                  </div>
                </div>

                <div className="rounded-2xl border border-emerald-500/25 bg-emerald-950/20 p-3 text-[11px] text-emerald-200/80 leading-relaxed space-y-1">
                  <p>1. Crea al usuario en Supabase Auth con confirmación automática inmediata.</p>
                  <p>2. Crea la empresa en companies vinculada al plan seleccionado.</p>
                  <p>3. Asigna rol Dueño / Administrador y sucursal principal automáticamente.</p>
                </div>

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => setModalNewCompany(false)}
                    className="rounded-xl border border-white/10 px-4 py-2 text-xs font-semibold text-sand-200 hover:bg-white/5"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={busyCreate}
                    className="flex items-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 !text-black font-extrabold px-5 py-2 text-xs shadow-lift transition active:scale-95 disabled:opacity-50"
                  >
                    <span>{busyCreate ? 'Creando empresa y usuario…' : '🚀 Guardar y Crear Usuario en Supabase'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* MODAL 3: BORRADO SEGURO DE CUENTA DE EMPRESA */}
        {deletingCompany && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-md animate-fade-in">
            <div className="w-full max-w-md rounded-3xl border border-rose-500/40 bg-[#07130b] p-7 shadow-2xl text-sand-50 space-y-5 animate-sheet-in">
              <div className="flex items-center gap-3 border-b border-white/10 pb-4">
                <span className="grid h-12 w-12 place-items-center rounded-2xl bg-rose-500/20 text-rose-400 font-bold border border-rose-500/30">
                  <Trash2 size={24} />
                </span>
                <div>
                  <h3 className="font-display text-lg font-bold text-sand-50">
                    Eliminar Cuenta de Empresa
                  </h3>
                  <p className="text-xs text-rose-300/80">
                    {deletingCompany.name} ({deletingCompany.slug})
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-rose-500/30 bg-rose-950/30 p-4 text-xs text-rose-200 leading-relaxed space-y-2">
                <p className="font-semibold text-rose-300 flex items-center gap-1.5">
                  <AlertTriangle size={15} /> Acción destructiva e irreversible
                </p>
                <p>
                  Se eliminarán permanentemente todos los datos de esta empresa, incluyendo sus sucursales, inventario, productos, pedidos y accesos de usuario asociados.
                </p>
              </div>

              <form onSubmit={handleConfirmDeleteCompany} className="space-y-4">
                <div>
                  <label className="text-[11px] font-semibold text-sand-200/80 block mb-1.5">
                    Ingresa tu Contraseña de Administrador para confirmar *
                  </label>
                  <div className="relative">
                    <KeyRound size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sand-200/40" />
                    <input
                      type="password"
                      required
                      autoFocus
                      placeholder="Tu contraseña actual"
                      value={adminPasswordForDelete}
                      onChange={(e) => {
                        setAdminPasswordForDelete(e.target.value)
                        setDeleteErr('')
                      }}
                      className="field !h-11 text-xs !bg-black/50 !border-rose-500/30 pl-10 focus:!border-rose-400 text-white"
                    />
                  </div>
                </div>

                {deleteErr && (
                  <div className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-950/60 p-3 text-xs text-rose-200 animate-fade-in">
                    <AlertCircle size={15} className="shrink-0 text-rose-400" />
                    <span>{deleteErr}</span>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => {
                      setDeletingCompany(null)
                      setAdminPasswordForDelete('')
                      setDeleteErr('')
                    }}
                    disabled={deleteBusy}
                    className="rounded-2xl border border-white/10 px-4 py-2.5 text-xs font-semibold text-sand-200/70 hover:text-white transition cursor-pointer"
                  >
                    Cancelar
                  </button>

                  <button
                    type="submit"
                    disabled={deleteBusy || !adminPasswordForDelete}
                    className="rounded-2xl bg-rose-600 hover:bg-rose-500 text-white font-bold px-5 py-2.5 text-xs shadow-lift transition disabled:opacity-50 inline-flex items-center gap-2 cursor-pointer"
                  >
                    {deleteBusy ? (
                      <>
                        <Loader2 size={14} className="animate-spin" />
                        <span>Eliminando...</span>
                      </>
                    ) : (
                      <>
                        <Trash2 size={14} />
                        <span>Confirmar y Borrar Cuenta</span>
                      </>
                    )}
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
