'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  Activity,
  Award,
  BarChart3,
  Boxes,
  Building2,
  Calculator,
  ChevronDown,
  ClipboardList,
  CreditCard,
  FileCheck,
  FileSpreadsheet,
  FileText,
  Globe,
  Handshake,
  Landmark,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  Package,
  Palette,
  Percent,
  Pipette,
  Settings,
  Shield,
  Ship,
  ShoppingCart,
  Sliders,
  Store as StoreIcon,
  Tag,
  Tags,
  Truck,
  UserCog,
  Users,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
  Zap,
  MailCheck,
  LayoutGrid,
  Sparkles,
  Bell,
} from 'lucide-react'
import { getSupabase } from '@/lib/supabase/client'
import { LogoMark } from '@/components/site/Logo'
import { AdminContext, type AdminCtx } from './AdminContext'
import type { Company, Profile, Role, RolePermission, Store, VisualTemplate } from '@/lib/types'
import { loadAdminShellDataAction, confirmTenantEmailAction } from '@/actions/saas'
import { signOutServerAction } from '@/actions/auth'
import { registrarAuditoria } from '@/lib/audit'

const RANK: Record<Role, number> = { employee: 0, manager: 1, admin: 2 }

interface NavItem {
  href: string
  label: string
  icon: any
  min?: Role
  module?: string
  superAdminOnly?: boolean
  badge?: string
}

interface NavGroup {
  title: string
  items: NavItem[]
}

const NAV_GROUPS: NavGroup[] = [
  { title: "Principal",
    items: [
      { href: '/admin', label: 'Inicio', icon: LayoutDashboard, min: 'employee', module: 'dashboard' },
      { href: '/admin/alertas', label: 'Alertas', icon: Bell, min: 'manager', module: 'alerts' },
      { href: '/admin/asistente', label: 'Asistente IA', icon: Sparkles, min: 'manager', module: 'assistant', badge: 'IA' },
      { href: '/admin/cartera', label: 'Cartera', icon: Wallet, min: 'employee', module: 'portfolio' },
      { href: '/admin/ganancias', label: 'Ganancia & Balance', icon: TrendingUp, min: 'manager', module: 'financials' },
      { href: '/admin/venta', label: 'Crear venta / Gasto', icon: ShoppingCart, min: 'employee', module: 'pos' },
      { href: '/admin/cotizaciones', label: 'Cotizaciones', icon: FileText, min: 'employee', module: 'quotations' },
      { href: '/admin/pedidos', label: 'Pedidos', icon: ClipboardList, min: 'employee', module: 'orders' },
    ],
  },
  {
    title: 'Operaciones',
    items: [
      { href: '/admin/inventario', label: 'Inventario', icon: Boxes, min: 'employee', module: 'inventory' },
      { href: '/admin/productos', label: 'Productos', icon: Package, min: 'employee', module: 'products' },
      { href: '/admin/decants', label: 'Decants & Mililitros', icon: Pipette, min: 'employee', module: 'decants' },
      { href: '/admin/salud-precios', label: 'Salud de Precios', icon: Sliders, min: 'manager', module: 'price_health' },
      { href: '/admin/compras', label: 'Compras & Proveedores', icon: Truck, min: 'manager', module: 'purchases' },
      { href: '/admin/cargas', label: 'Cargas & Envíos', icon: Ship, min: 'manager', module: 'shipments_containers' },
      { href: '/admin/caja', label: 'Caja & Turnos', icon: Landmark, min: 'employee', module: 'cash' },
    ],
  },
  {
    title: 'Comercial & Clientes',
    items: [
      { href: '/admin/clientes', label: 'Clientes & CRM', icon: Users, min: 'employee', module: 'customers' },
      { href: '/admin/creditos', label: 'Cuentas por Cobrar / Pagar', icon: CreditCard, min: 'employee', module: 'credits' },
      { href: '/admin/comisiones', label: 'Comisiones', icon: Award, min: 'manager', module: 'commissions' },
      { href: '/admin/colaboradores', label: 'Colaboradores & B2B', icon: Handshake, min: 'manager', module: 'collaborators' },
      { href: '/admin/ofertas', label: 'Ofertas & Precios', icon: Tag, min: 'manager', module: 'promotions' },
      { href: '/admin/descuentos', label: 'Cupones', icon: Percent, min: 'manager', module: 'discounts' },
      { href: '/admin/categorias', label: 'Categorías', icon: Tags, min: 'manager', module: 'categories' },
    ],
  },
  {
    title: 'Gestión & Empresa',
    items: [
      { href: '/admin/puntos-de-venta', label: 'Sucursales', icon: StoreIcon, min: 'admin', module: 'stores' },
      { href: '/admin/empleados', label: 'Empleados', icon: Users, min: 'admin', module: 'users' },
      { href: '/admin/roles', label: 'Roles & Permisos', icon: Shield, min: 'admin', module: 'roles' },
      { href: '/admin/reportes', label: 'Reportes Financieros', icon: BarChart3, min: 'manager', module: 'reports' },
      { href: '/admin/contador', label: 'Panel de Contador', icon: Calculator, min: 'manager', module: 'accounting_dgii' },
      { href: '/admin/auditoria', label: 'Centro de Auditoría', icon: Activity, min: 'admin', module: 'audit' },
      { href: '/admin/datos', label: 'Importar / Exportar', icon: FileSpreadsheet, min: 'manager', module: 'data_export' },
      { href: '/admin/configuracion', label: 'Configuración', icon: Settings, min: 'admin', module: 'settings' },
      { href: '/admin/apariencia', label: 'Apariencia & Plantilla', icon: Palette, min: 'admin', module: 'appearance' },
      { href: '/admin/soporte', label: 'Soporte General', icon: LifeBuoy, min: 'employee', module: 'support' },
    ],
  },
  {
    title: 'Plataforma SaaS',
    items: [
      { href: '/super-admin', label: 'Centro de Control SaaS', icon: Globe, superAdminOnly: true, badge: 'SaaS' },
      { href: '/super-admin/plantillas', label: 'Plantillas & Diseñador IA', icon: Palette, superAdminOnly: true, badge: 'Diseño' },
    ],
  },
]

export function AdminShell({ children }: { children: ReactNode }) {
  const supabase = getSupabase()
  const router = useRouter()
  const pathname = usePathname()
  const [state, setState] = useState<'loading' | 'pending' | 'ready'>('loading')
  const [profile, setProfile] = useState<Profile | null>(null)
  const [email, setEmail] = useState('')
  const [stores, setStores] = useState<Store[]>([])
  const [myIds, setMyIds] = useState<string[]>([])
  const [storeId, setStoreIdState] = useState('')
  const [companies, setCompanies] = useState<Company[]>([])
  const [companyId, setCompanyIdState] = useState('c0000000-0000-0000-0000-000000000001')
  const [company, setCompany] = useState<Company | null>(null)
  const [activeTemplate, setActiveTemplate] = useState<VisualTemplate | null>(null)
  const [permissions, setPermissions] = useState<Record<string, RolePermission>>({})
  const [planId, setPlanId] = useState('free')
  const [planName, setPlanName] = useState<string>('Plan Free')
  const [planLimits, setPlanLimits] = useState<{
    max_users: number
    max_stores: number
    max_products: number
  }>({ max_users: 1, max_stores: 1, max_products: 25 })
  const [planFeatures, setPlanFeatures] = useState<Record<string, boolean>>({})
  const [tick, setTick] = useState(0)
  const [toastMsg, setToastMsg] = useState<{ msg: string; kind: 'ok' | 'err' } | null>(null)
  const [navOpen, setNavOpen] = useState(false)
  const [salesArcOpen, setSalesArcOpen] = useState(false)
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({})
  const [adminTheme, setAdminTheme] = useState<'dark' | 'light'>('dark')

  // Estado para verificación de correo pendiente
  const [unconfirmedEmail, setUnconfirmedEmail] = useState<string | null>(null)
  const [shellOtpCode, setShellOtpCode] = useState('')
  const [shellOtpBusy, setShellOtpBusy] = useState(false)
  const [shellOtpErr, setShellOtpErr] = useState('')
  const [shellResendBusy, setShellResendBusy] = useState(false)
  const [shellResendMsg, setShellResendMsg] = useState('')

  useEffect(() => {
    function applyTheme() {
      try {
        const saved = localStorage.getItem('infinite_admin_theme') || 'dark'
        let effective: 'dark' | 'light' = 'dark'
        if (saved === 'light') {
          effective = 'light'
        } else if (saved === 'dark') {
          effective = 'dark'
        } else {
          const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches
          effective = prefersDark ? 'dark' : 'light'
        }

        setAdminTheme(effective)
        if (effective === 'light') {
          document.documentElement.classList.add('admin-light')
          document.documentElement.setAttribute('data-admin-theme', 'light')
        } else {
          document.documentElement.classList.remove('admin-light')
          document.documentElement.setAttribute('data-admin-theme', 'dark')
        }
      } catch {}
    }

    applyTheme()
    window.addEventListener('infinite_theme_change', applyTheme)
    window.addEventListener('storage', applyTheme)
    return () => {
      window.removeEventListener('infinite_theme_change', applyTheme)
      window.removeEventListener('storage', applyTheme)
    }
  }, [])

  useEffect(() => {
    try {
      const saved = localStorage.getItem('infinite_nav_collapsed')
      if (saved) {
        setCollapsedGroups(JSON.parse(saved))
      }
    } catch {
      // sin almacenamiento
    }
  }, [])

  const toggleGroup = useCallback((title: string) => {
    setCollapsedGroups((prev) => {
      const next = { ...prev, [title]: !prev[title] }
      try {
        localStorage.setItem('infinite_nav_collapsed', JSON.stringify(next))
      } catch {}
      return next
    })
  }, [])

  useEffect(() => {
  try {
    const widgetEl = document.querySelector('[id*="nextex"]') || document.querySelector('.nextex-widget')
    if (widgetEl) widgetEl.remove()
    const widgetScript = document.querySelector('script[src*="nextex-chat.js"]')
    if (widgetScript) widgetScript.remove()
  } catch {}
}, [])

  // Chequeo periódico de sesión en segundo plano (cada 5 min) para mantener vivo el token de Supabase
  useEffect(() => {
    const HEARTBEAT_INTERVAL_MS = 5 * 60 * 1000
    const interval = setInterval(async () => {
      try {
        const { error } = await supabase.auth.getSession()
        if (error) {
          console.warn('[ADMIN SHELL] Comprobación periódica de sesión (aviso transitorio):', error.message)
        }
      } catch {
        // Red no disponible temporalmente, nunca expulsar por error de red
      }
    }, HEARTBEAT_INTERVAL_MS)

    const { data: authSub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        router.replace('/admin/login')
      }
    })

    return () => {
      clearInterval(interval)
      authSub?.subscription.unsubscribe()
    }
  }, [supabase, router])

  useEffect(() => {
    let cancel = false
    const SNAPSHOT_KEY = 'infinite_shell_snapshot_v1'

    // Hidratación rápida desde sessionStorage para primer pintado instantáneo en caliente (<100ms)
    if (typeof window !== 'undefined' && state === 'loading') {
      try {
        const rawSnap = sessionStorage.getItem(SNAPSHOT_KEY)
        if (rawSnap) {
          const snap = JSON.parse(rawSnap)
          const preferredComp =
            localStorage.getItem('infinite_active_company_id') || localStorage.getItem('ip_company')
          if (
            snap &&
            snap.profile &&
            Date.now() - (snap.ts || 0) < 5 * 60 * 1000 &&
            (!preferredComp || snap.activeCompanyId === preferredComp)
          ) {
            setEmail(snap.email || snap.profile.email || '')
            setProfile(snap.profile)
            setCompanies(snap.companies || [])
            setCompany(snap.activeCompany || null)
            setCompanyIdState(snap.activeCompanyId)
            setStores(snap.stores || [])
            setMyIds(snap.myStoreIds || [])
            if (snap.initialStoreId !== undefined) setStoreIdState(snap.initialStoreId)
            setPermissions(snap.permissions || {})
            if (snap.planId) setPlanId(snap.planId)
            if (snap.planName) setPlanName(snap.planName)
            if (snap.planLimits) setPlanLimits(snap.planLimits)
            if (snap.planFeatures) setPlanFeatures(snap.planFeatures)
            setActiveTemplate(snap.activeTemplate || null)
            setState('ready')
          }
        }
      } catch {}
    }

    ;(async () => {
      const preferred =
        typeof window !== 'undefined'
          ? localStorage.getItem('infinite_active_company_id') || localStorage.getItem('ip_company')
          : undefined

      // 1. Lanzar la carga del servidor e inspección de sesión local EN PARALELO (cero waterfall cliente->servidor)
      const [sessionRes, initialRes] = await Promise.all([
        supabase.auth.getSession().catch(() => ({ data: { session: null } })),
        loadAdminShellDataAction(preferred || undefined),
      ])

      if (cancel) return

      let res = initialRes
      let user: any = sessionRes?.data?.session?.user ?? null
      let isDefinitiveMissing = false

      if (!user && res.success && res.profile) {
        user = { id: res.profile.id, email: res.profile.email }
      }

      // Solo si el servidor no devolvió sesión válida, hacer verificación de respaldo con getUser()
      if (!user && !res.success) {
        try {
          const { data, error } = await supabase.auth.getUser()
          if (data?.user) {
            user = data.user
            res = await loadAdminShellDataAction(preferred || undefined)
          } else if (error) {
            const msg = error.message?.toLowerCase() || ''
            if (
              error.name === 'AuthSessionMissingError' ||
              (error as any).status === 400 ||
              (error as any).status === 401 ||
              msg.includes('missing') ||
              msg.includes('invalid refresh token')
            ) {
              isDefinitiveMissing = true
            }
          }
        } catch {}
      }

      // 2. Solo expulsar si tanto cliente como servidor confirman ausencia definitiva de sesión
      if (!user) {
        if (res.error && !res.error.toLowerCase().includes('no autenticado') && !isDefinitiveMissing) {
          console.warn('[ADMIN SHELL] Error transitorio de red al cargar shell. Reintentando sin redirigir:', res.error)
          toast('Problema temporal de conexión con el servidor. Reintentando…', 'err')
          return
        }
        try {
          sessionStorage.removeItem(SNAPSHOT_KEY)
        } catch {}
        console.warn('[ADMIN SHELL] Sesión no detectada ni en cliente ni en servidor. Redirigiendo a /admin/login.')
        router.replace('/admin/login')
        return
      }

      if (cancel) return
      setEmail(user.email ?? '')

      if (!res.success) {
        if ((res as any).pendingEmailConfirmation) {
          setUnconfirmedEmail((res as any).email || email)
          setState('pending')
          return
        }
        toast(res.error || 'Error al conectar con la empresa', 'err')
      }

      if (res.pending || !res.profile) {
        setProfile((res.profile as Profile) ?? null)
        setState('pending')
        return
      }

      const loadedProfile = res.profile as Profile
      const loadedStores = (res.stores || []) as Store[]
      const loadedMyIds = (res.myStoreIds || []) as string[]
      const loadedRole: Role = loadedProfile.role ?? 'employee'
      const loadedIsManager = RANK[loadedRole] >= 1
      const eligibleStores = loadedStores.filter((s) => s.active && (loadedIsManager || loadedMyIds.includes(s.id)))
      const savedStore = typeof window !== 'undefined' ? localStorage.getItem('is_store') : null
      const pickStore =
        eligibleStores.find((s) => s.id === savedStore) ??
        eligibleStores.find((s) => !s.is_online) ??
        eligibleStores[0]
      const resolvedStoreId = pickStore ? pickStore.id : ''

      // Actualizar todos los estados (incluido storeId) en un único batch antes de pasar a 'ready'
      // Esto evita el segundo disparo en cascada de las consultas del Dashboard.
      setProfile(loadedProfile)
      setCompanies(res.companies || [])
      setCompany(res.activeCompany || null)
      setCompanyIdState(res.activeCompanyId)
      setStores(loadedStores)
      setMyIds(loadedMyIds)
      setStoreIdState(resolvedStoreId)
      setPermissions(res.permissions || {})
      if (res.planId) setPlanId(res.planId)
      if (res.planName) setPlanName(res.planName)
      if (res.planLimits) setPlanLimits(res.planLimits)
      if (res.planFeatures) setPlanFeatures(res.planFeatures)
      setActiveTemplate((res as any).activeTemplate || null)
      setState('ready')

      // Sincronizar localStorage y snapshot de sesión
      if (typeof window !== 'undefined') {
        try {
          if (res.activeCompanyId) {
            localStorage.setItem('ip_company', res.activeCompanyId)
            localStorage.setItem('infinite_active_company_id', res.activeCompanyId)
          }
          sessionStorage.setItem(
            SNAPSHOT_KEY,
            JSON.stringify({
              ts: Date.now(),
              email: user.email ?? '',
              profile: loadedProfile,
              companies: res.companies || [],
              activeCompany: res.activeCompany || null,
              activeCompanyId: res.activeCompanyId,
              stores: loadedStores,
              myStoreIds: loadedMyIds,
              initialStoreId: resolvedStoreId,
              permissions: res.permissions || {},
              planId: res.planId,
              planName: res.planName,
              planLimits: res.planLimits,
              planFeatures: res.planFeatures,
              activeTemplate: (res as any).activeTemplate || null,
            })
          )
        } catch {}
      }
    })()

    return () => {
      cancel = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick])

  useEffect(() => { setNavOpen(false); setSalesArcOpen(false) }, [pathname])

  const isActive = useCallback(
    (href: string) => (href === '/admin' ? pathname === '/admin' : pathname.startsWith(href)),
    [pathname],
  )

  // Asegurar que si el usuario visita una página dentro de un grupo, ese grupo se mantenga abierto
  useEffect(() => {
    const activeGroup = NAV_GROUPS.find((g) => g.items.some((i) => isActive(i.href)))
    if (activeGroup && collapsedGroups[activeGroup.title]) {
      setCollapsedGroups((prev) => {
        const next = { ...prev, [activeGroup.title]: false }
        try {
          localStorage.setItem('infinite_nav_collapsed', JSON.stringify(next))
        } catch {}
        return next
      })
    }
  }, [pathname, isActive, collapsedGroups])

  const role: Role = profile?.role ?? 'employee'
  const isManager = RANK[role] >= 1
  const isAdmin = role === 'admin'
  const isSuperAdmin = Boolean(profile?.is_super_admin || email === 'admin@infinitesmells.com')
  const isOwner = Boolean(isAdmin || isSuperAdmin)

  // Logo dinámico y aislado de la empresa activa
  const activeCompanyLogo =
    company?.logo_url || ((company?.settings as Record<string, any>)?.logo_url as string | undefined) || ''

  const isMasterCompany = companyId === 'c0000000-0000-0000-0000-000000000001' || company?.slug === 'infinite-smells'
  const isSuperAdminSection = pathname.startsWith('/super-admin')
  const hasActiveTemplate = Boolean(activeTemplate && !isMasterCompany && !isSuperAdminSection)

  const panelDisplayName = hasActiveTemplate
    ? activeTemplate?.name || company?.name || 'Mi Tienda'
    : company?.name || 'Infinite Platform'

  const panelLogoUrl = hasActiveTemplate
    ? activeTemplate?.logo_url || activeCompanyLogo
    : activeCompanyLogo

  const myStores = useMemo(
    () => stores.filter((s) => s.active && (isManager || myIds.includes(s.id))),
    [stores, myIds, isManager],
  )

  useEffect(() => {
    if (state !== 'ready') return
    const saved = typeof window !== 'undefined' ? localStorage.getItem('is_store') : null
    const pick = myStores.find((s) => s.id === saved) ?? myStores.find((s) => !s.is_online) ?? myStores[0]
    const nextId = pick ? pick.id : ''
    setStoreIdState((prev) => (prev === nextId ? prev : nextId))
  }, [state, myStores])

  const setStoreId = useCallback((id: string) => {
    setStoreIdState(id)
    try {
      localStorage.setItem('is_store', id)
    } catch {
      // sin almacenamiento
    }
  }, [])

  const setCompanyId = useCallback(
    (id: string) => {
      setCompanyIdState(id)
      const found = companies.find((c) => c.id === id)
      if (found) setCompany(found)
      try {
        localStorage.setItem('ip_company', id)
        localStorage.setItem('infinite_active_company_id', id)
      } catch {
        // sin almacenamiento
      }
      setTick((t) => t + 1)
    },
    [companies],
  )

  const toast = useCallback((msg: string, kind: 'ok' | 'err' = 'ok') => {
    setToastMsg({ msg, kind })
    setTimeout(() => setToastMsg(null), 3200)
  }, [])

  // Normalizador de claves de módulo entre la navegación y la matriz de permisos
  const normalizeModule = useCallback((mod: string) => {
    switch (mod) {
      case 'pos':
        return 'sales'
      case 'quotations':
        return 'orders'
      case 'portfolio':
        return 'reports'
      case 'financials':
        return 'reports'
      case 'shipments_containers':
        return 'shipments'
      case 'accounting_dgii':
        return 'accounting'
      case 'price_health':
        return 'price_health'
      default:
        return mod
    }
  }, [])

  // Comprobación de permisos granulares
  const can = useCallback(
    (moduleName: string, action: 'view' | 'create' | 'edit' | 'delete' | 'approve' | 'export' = 'view') => {
      // 1. REGLA SAAS: Si no es Super Admin global, el plan contratado manda.
      // Si el plan desactiva este módulo, nadie en la empresa (ni el dueño ni admin) tiene acceso.
      if (!isSuperAdmin && moduleName) {
        if (planFeatures && planFeatures[moduleName] === false) {
          return false
        }
      }

      if (isSuperAdmin || isOwner) return true
      const normalized = normalizeModule(moduleName)
      const perm = permissions[normalized]
      if (!perm) {
        // Para empleados comunes, restringir por defecto los módulos administrativos y financieros
        if (action === 'view') {
          const sensitiveAdminModules = [
            'cash',
            'credits',
            'reports',
            'financials',
            'accounting',
            'audit',
            'users',
            'roles',
            'settings',
            'purchases',
            'shipments',
            'price_health',
            'promotions',
            'discounts',
            'stores',
            'collaborators',
            'appearance',
          ]
          if (sensitiveAdminModules.includes(normalized)) return false
          return true
        }
        return isManager
      }
      switch (action) {
        case 'view':
          return perm.can_view
        case 'create':
          return perm.can_create
        case 'edit':
          return perm.can_edit
        case 'delete':
          return perm.can_delete
        case 'approve':
          return perm.can_approve
        case 'export':
          return perm.can_export
        default:
          return false
      }
    },
    [isSuperAdmin, isOwner, isManager, permissions, normalizeModule, planFeatures],
  )

  async function signOut() {
    try {
      void registrarAuditoria({ modulo: 'seguridad', accion: 'logout admin', detalle: { email: profile?.email || email } })
      // Hotfix dic-2026: esperar al cierre de sesión del servidor antes de
      // seguir con el de navegador. Si la acción redirige, redirect() lanza
      // y el catch la absorbe; el signOut de navegador + router.replace
      // que siguen garantizan igualmente la salida a /admin/login.
      await signOutServerAction()
      await supabase.auth.signOut()
    } catch {}
    router.replace('/admin/login')
  }

  async function handleVerifyShellOtp(e: React.FormEvent) {
    e.preventDefault()
    if (!unconfirmedEmail) return
    setShellOtpErr('')
    setShellOtpBusy(true)
    try {
      let verifyRes = await supabase.auth.verifyOtp({
        email: unconfirmedEmail,
        token: shellOtpCode.trim(),
        type: 'signup',
      })
      if (verifyRes.error) {
        verifyRes = await supabase.auth.verifyOtp({
          email: unconfirmedEmail,
          token: shellOtpCode.trim(),
          type: 'email',
        })
      }
      if (verifyRes.error) {
        setShellOtpBusy(false)
        return setShellOtpErr('Código de confirmación incorrecto o expirado.')
      }

      await confirmTenantEmailAction(unconfirmedEmail, verifyRes.data?.user?.id)
      setUnconfirmedEmail(null)
      setTick((t) => t + 1)
    } catch (err: any) {
      setShellOtpErr(err.message || 'Error al verificar código.')
    } finally {
      setShellOtpBusy(false)
    }
  }

  async function handleResendShellOtp() {
    if (!unconfirmedEmail || shellResendBusy) return
    setShellResendBusy(true)
    setShellOtpErr('')
    setShellResendMsg('')
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: unconfirmedEmail,
      })
      if (error) {
        setShellOtpErr(error.message)
      } else {
        setShellResendMsg('¡Nuevo código enviado a tu correo!')
      }
    } catch {
      setShellOtpErr('Error al reenviar código.')
    } finally {
      setShellResendBusy(false)
    }
  }

  if (unconfirmedEmail) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#07130b] p-6 text-sand-50">
        <div className="relative isolate overflow-hidden rounded-[32px] border border-white/10 bg-black/60 p-8 text-center backdrop-blur-2xl max-w-md shadow-lift sm:p-10 space-y-4 animate-fade-in">
          <div className="grid h-14 w-14 place-items-center rounded-2xl bg-emerald-500/20 border border-emerald-500/30 text-emerald-400 mx-auto">
            <MailCheck size={28} />
          </div>
          <h1 className="font-display text-2xl font-bold text-sand-50">Confirma tu correo electrónico</h1>
          <p className="text-xs text-sand-200/70 leading-relaxed">
            Hemos enviado un código de confirmación de 6 dígitos a:
            <strong className="block text-emerald-300 font-mono text-sm mt-1 break-all">{unconfirmedEmail}</strong>
            Debes confirmar tu correo para poder entrar a tu panel administrativo.
          </p>

          {shellResendMsg && (
            <p className="rounded-xl border border-emerald-500/30 bg-emerald-950/30 p-2.5 text-center text-xs text-emerald-300">
              {shellResendMsg}
            </p>
          )}

          <form onSubmit={handleVerifyShellOtp} className="space-y-3 pt-2">
            <input
              type="text"
              required
              maxLength={8}
              autoFocus
              placeholder="123456"
              value={shellOtpCode}
              onChange={(e) => setShellOtpCode(e.target.value.replace(/[^0-9a-zA-Z]/g, '').toUpperCase())}
              className="w-full rounded-2xl border border-emerald-500/40 bg-black/60 px-4 py-3.5 text-center font-mono text-2xl font-bold tracking-[0.35em] text-emerald-300 outline-none focus:border-emerald-400 shadow-inner"
            />

            {shellOtpErr && (
              <p className="text-xs text-rose-300 bg-rose-950/40 p-2.5 rounded-xl border border-rose-500/30">{shellOtpErr}</p>
            )}

            <button
              type="submit"
              disabled={shellOtpBusy || shellOtpCode.trim().length < 6}
              className="btn-primary w-full py-3.5 text-xs font-bold shadow-lift cursor-pointer disabled:opacity-50"
            >
              {shellOtpBusy ? 'Comprobando código…' : 'Confirmar Código y Entrar'}
            </button>

            <div className="flex items-center justify-between text-xs pt-1 text-sand-200/60">
              <button
                type="button"
                onClick={handleResendShellOtp}
                disabled={shellResendBusy}
                className="text-emerald-400 hover:underline cursor-pointer disabled:opacity-50"
              >
                {shellResendBusy ? 'Reenviando…' : 'Reenviar código'}
              </button>
              <button
                type="button"
                onClick={signOut}
                className="text-sand-200/50 hover:text-white cursor-pointer"
              >
                Cerrar sesión
              </button>
            </div>
          </form>
        </div>
      </div>
    )
  }

  if (state === 'loading') {
    return (
      <div className="grid min-h-screen place-items-center bg-[#07130b] text-sm text-sand-200/50">
        <div className="flex flex-col items-center gap-3">
          <LogoMark className="h-10 w-10 text-sand-200/60 animate-pulse" />
          <span className="font-display tracking-widest text-xs uppercase text-sand-200/60">
            Cargando Infinite Platform…
          </span>
        </div>
      </div>
    )
  }

  if (state === 'pending' || !profile) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#07130b] p-6 text-sand-50">
        <div className="relative isolate overflow-hidden rounded-[32px] border border-white/10 bg-black/60 p-8 text-center backdrop-blur-2xl max-w-md shadow-lift sm:p-10">
          <LogoMark className="mx-auto h-12 w-12 text-sand-200" />
          <h1 className="mt-6 font-display text-3xl font-semibold text-sand-50">Cuenta pendiente de aprobación</h1>
          <p className="mt-3 text-sm text-sand-200/60">
            {email ? `Iniciaste sesión como ${email}. ` : ''}Un administrador debe asignar tu empresa y activar tu
            acceso antes de operar en la plataforma.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <button
              type="button"
              className="rounded-full border border-white/15 px-4 py-2 text-xs font-semibold text-sand-200 hover:bg-white/10 transition"
              onClick={() => setTick((t) => t + 1)}
            >
              Revisar de nuevo
            </button>
            <button
              type="button"
              className="rounded-full bg-army-700 px-5 py-2 text-xs font-semibold text-sand-50 shadow-md hover:bg-army-600 transition"
              onClick={signOut}
            >
              Cerrar sesión
            </button>
          </div>
        </div>
      </div>
    )
  }

  const ctx: AdminCtx = {
    supabase,
    profile,
    role,
    isManager,
    isAdmin,
    isSuperAdmin,
    isOwner,
    company,
    companies,
    companyId,
    setCompanyId,
    stores,
    myStores,
    storeId,
    setStoreId,
    reloadStores: () => setTick((t) => t + 1),
    reloadCompany: () => setTick((t) => t + 1),
    toast,
    can,
    canViewCost: isManager || Boolean(permissions['costs']?.view_cost || permissions['financials']?.view_cost),
    canViewProfit: isManager || Boolean(permissions['financials']?.view_profit),
    canViewCash: isManager || Boolean(permissions['cash']?.view_cash),
    canViewFinancials: isManager || Boolean(permissions['financials']?.can_view || permissions['reports']?.can_view),
    planId,
    planName,
    planLimits,
    planFeatures,
    permissions,
    activeTemplate,
  }

  const navList = (
    <nav className="space-y-4 overflow-y-auto pr-1">
      {NAV_GROUPS.map((group) => {
        const visibleItems = group.items.filter((item) => {
          if (item.superAdminOnly && !isSuperAdmin) return false
          if (item.min && RANK[role] < RANK[item.min]) return false

          // 1. Control del Plan SaaS: Si no es Super Admin, ocultar los módulos inactivos en su plan
          if (!isSuperAdmin && item.module) {
            if (planFeatures && planFeatures[item.module] === false) {
              return false
            }
          }

          // 2. Control de permisos de usuario/rol
          if (item.module && !can(item.module, 'view')) {
            return false
          }

          return true
        })

        if (visibleItems.length === 0) return null
        const isCollapsed = Boolean(collapsedGroups[group.title])

        return (
          <div key={group.title} className="space-y-1">
            <button
              type="button"
              onClick={() => toggleGroup(group.title)}
              className="w-full flex items-center justify-between px-3 py-1.5 text-left rounded-xl hover:bg-white/[0.04] transition-all group/btn cursor-pointer select-none"
              title={isCollapsed ? `Desplegar ${group.title}` : `Guardar / Contraer ${group.title}`}
            >
              <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-sand-200/40 group-hover/btn:text-sand-200/80 transition-colors">
                {group.title}
              </span>
              <ChevronDown
                size={13}
                className={`text-sand-200/40 group-hover/btn:text-sand-200/80 transition-transform duration-200 ${
                  isCollapsed ? '-rotate-90' : 'rotate-0'
                }`}
              />
            </button>

            {!isCollapsed && (
              <div className="space-y-1 pt-0.5 animate-fade-in">
                {visibleItems.map(({ href, label, icon: Icon, badge }) => (
                  <Link
                    key={href}
                    href={href}
                    prefetch={true}
                    className={`flex items-center justify-between rounded-2xl px-3.5 py-2.5 text-sm transition-all duration-200 ${
                      isActive(href)
                        ? 'bg-white/[0.08] font-medium text-sand-50 shadow-sm border border-white/15 backdrop-blur-xl'
                        : 'text-sand-200/65 hover:bg-white/[0.04] hover:text-sand-50'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Icon size={16} className={isActive(href) ? 'text-emerald-400' : 'text-sand-200/50'} />
                      <span className="truncate">{label}</span>
                    </div>
                    {badge && (
                      <span className="rounded-full bg-army-700/60 px-2 py-0.5 text-[10px] font-bold tracking-wider text-sand-200 border border-white/10">
                        {badge}
                      </span>
                    )}
                  </Link>
                ))}
              </div>
            )}
          </div>
        )
      })}
    </nav>
  )

  return (
    <AdminContext.Provider value={ctx}>
      <div
        className={`admin-shell relative min-h-screen ${
          adminTheme === 'light' ? 'admin-light bg-[#f7f5ee] text-[#161c16]' : 'bg-[#07130b] text-sand-50'
        } lg:grid lg:grid-cols-[280px_1fr]`}
      >
        {hasActiveTemplate && activeTemplate && (
          <style
            dangerouslySetInnerHTML={{
              __html: `
                .admin-shell {
                  --admin-primary: ${activeTemplate.primary_color};
                  --admin-accent: ${activeTemplate.accent_color || activeTemplate.primary_color};
                  --admin-secondary: ${activeTemplate.secondary_color || activeTemplate.primary_color};
                  ${activeTemplate.font_family ? `--font-display: '${activeTemplate.font_family}', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;` : ''}
                }
                .admin-shell .btn-primary,
                .admin-shell button.btn-primary {
                  background-color: var(--admin-primary) !important;
                  border-color: var(--admin-accent) !important;
                  color: #ffffff !important;
                }
                .admin-shell .btn-primary:hover {
                  filter: brightness(1.1);
                }
                .admin-shell aside nav a[class*="bg-white/[0.08]"] {
                  border-color: color-mix(in srgb, var(--admin-primary) 50%, transparent) !important;
                  background-color: color-mix(in srgb, var(--admin-primary) 15%, transparent) !important;
                }
                .admin-shell aside nav a[class*="bg-white/[0.08]"] svg {
                  color: var(--admin-accent) !important;
                }
                .admin-shell nav a[title*="Crear Venta"],
                .admin-shell nav a[title*="POS"],
                .admin-shell nav button[title*="Opciones de venta"] {
                  background: linear-gradient(135deg, var(--admin-primary), var(--admin-accent)) !important;
                  color: #ffffff !important;
                  box-shadow: 0 10px 25px -5px color-mix(in srgb, var(--admin-primary) 50%, transparent) !important;
                }
                .admin-shell aside .border-emerald-400\\/40,
                .admin-shell aside .border-emerald-500\\/20 {
                  border-color: color-mix(in srgb, var(--admin-primary) 40%, transparent) !important;
                }
                .admin-shell aside .text-emerald-400 {
                  color: var(--admin-primary) !important;
                }
                .admin-shell .admin-ambient-primary {
                  background-color: color-mix(in srgb, var(--admin-primary) 25%, transparent) !important;
                }
                .admin-shell .admin-ambient-accent {
                  background-color: color-mix(in srgb, var(--admin-accent) 20%, transparent) !important;
                }
              `,
            }}
          />
        )}

        {/* Capas ambientales de profundidad Liquid Glass */}
        <div aria-hidden className="fixed inset-0 -z-10 pointer-events-none">
          <div className="admin-ambient-primary absolute -top-32 -left-32 w-96 h-96 rounded-full bg-army-700/20 blur-[130px]" />
          <div className="admin-ambient-accent absolute top-1/3 -right-32 w-[30rem] h-[30rem] rounded-full bg-emerald-900/15 blur-[150px]" />
          <div className="absolute -bottom-32 left-1/3 w-96 h-96 rounded-full bg-sand-300/5 blur-[140px]" />
        </div>

        {/* Barra lateral (escritorio) */}
        <aside
          className={`sticky top-0 hidden h-screen flex-col justify-between border-r ${
            adminTheme === 'light'
              ? 'border-black/10 bg-[#ede9df] text-[#161c16]'
              : 'border-white/[0.08] bg-black/40 text-sand-50'
          } p-5 backdrop-blur-2xl lg:flex`}
        >
          <div className="flex flex-col overflow-hidden">
            {/* Branding Negocio Activo / Infinite Platform */}
            <div className="mb-6 flex items-center gap-3 px-2 text-sand-50">
              {panelLogoUrl ? (
                <img
                  src={panelLogoUrl}
                  alt={panelDisplayName}
                  className="h-9 w-9 rounded-2xl object-cover border border-emerald-400/40 shadow-md shrink-0"
                  onError={(e) => {
                    ;(e.target as HTMLElement).style.display = 'none'
                  }}
                />
              ) : (
                <LogoMark className="h-7 w-7 text-sand-200" />
              )}
              <div className="min-w-0 flex-1">
                <span className="font-display text-base font-semibold tracking-wider block text-sand-50 truncate" title={panelDisplayName}>
                  {panelDisplayName}
                </span>
                <span className="text-[10px] uppercase tracking-[0.2em] text-sand-200/50 block truncate">
                  {hasActiveTemplate ? 'Panel de Control' : company ? 'Panel de Control' : 'Enterprise Suite'}
                </span>
              </div>
            </div>

            {/* Selector de Empresa Activa */}
            {companies.length > 0 && (
              <div className="relative mb-6 rounded-2xl border border-emerald-500/20 bg-white/[0.04] p-3 backdrop-blur-xl group hover:border-emerald-500/40 transition">
                <div className="flex items-center justify-between px-1 mb-1">
                  <span className="text-[9px] font-bold uppercase tracking-wider text-sand-200/50">
                    Empresa activa
                  </span>
                  {companies.length > 1 && (
                    <span className="text-[9px] font-bold text-emerald-400 flex items-center gap-0.5">
                      Cambiar <ChevronDown size={10} />
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2.5 px-1 text-xs font-semibold text-sand-100">
                  {activeCompanyLogo ? (
                    <img
                      src={activeCompanyLogo}
                      alt={company?.name || 'Logo'}
                      className="h-5 w-5 rounded-md object-cover border border-emerald-400/40 shadow-sm shrink-0"
                    />
                  ) : (
                    <Building2 size={14} className="text-emerald-400 shrink-0" />
                  )}
                  <span className="truncate flex-1">{company?.name || 'Infinite Smells'}</span>
                </div>
                {companies.length > 1 && (
                  <select
                    value={companyId}
                    onChange={(e) => setCompanyId(e.target.value)}
                    className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                    aria-label="Seleccionar empresa activa"
                    title="Haz clic para cambiar de empresa"
                  >
                    {companies.map((c) => (
                      <option key={c.id} value={c.id} className="bg-[#07130b] text-white py-2">
                        {c.name} {c.id === 'c0000000-0000-0000-0000-000000000001' ? '★ (Principal)' : ''}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            {navList}
          </div>

          {/* Perfil de Usuario en el Sidebar */}
          <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-3.5 backdrop-blur-xl text-xs text-sand-200/70">
            <div className="flex items-center justify-between">
              <div className="truncate pr-2">
                <p className="truncate font-semibold text-sand-50">{profile.full_name || email}</p>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className="capitalize text-[11px] text-sand-200/50">{profile.role}</span>
                  {isSuperAdmin && (
                    <span className="rounded bg-army-700/80 px-1.5 py-0.2 text-[9px] font-mono text-sand-100">
                      Super
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={signOut}
                title="Cerrar sesión"
                className="grid h-8 w-8 place-items-center rounded-xl text-sand-200/60 hover:bg-white/10 hover:text-white transition"
              >
                <LogOut size={14} />
              </button>
            </div>
          </div>
        </aside>

        {/* Área Principal de Contenido */}
        <div className="min-w-0 flex-1 flex flex-col w-full overflow-x-hidden">
          {/* Header Superior sólido (sin blur: el blur lavaba la barra en móvil) */}
          <header
            className={`sticky top-0 z-30 flex items-center justify-between gap-2.5 border-b ${
              adminTheme === 'light'
                ? 'border-black/10 bg-[#ede9df] text-[#161c16]'
                : 'border-white/[0.08] bg-[#07130b] text-sand-50'
            } px-3.5 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] sm:py-2.5 sm:px-8`}
          >
            {/* VISTA MÓVIL: App Bar Nativa (lg:hidden) */}
            <div className="flex items-center gap-2.5 lg:hidden min-w-0">
              <Link href="/admin" className="flex items-center gap-2 min-w-0">
                {panelLogoUrl ? (
                  <img
                    src={panelLogoUrl}
                    alt={panelDisplayName}
                    className="h-8 w-8 rounded-xl object-cover border border-emerald-400/40 shadow-sm shrink-0"
                    onError={(e) => {
                      ;(e.target as HTMLElement).style.display = 'none'
                    }}
                  />
                ) : (
                  <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-emerald-600 to-army-800 border border-emerald-400/30 grid place-items-center text-white font-extrabold text-xs shadow-sm shrink-0">
                    {panelDisplayName.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <span className="font-display text-sm font-bold text-sand-50 block truncate max-w-[130px] leading-tight">
                    {panelDisplayName}
                  </span>
                  <div className="flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0"></span>
                    <span className="text-[10px] uppercase tracking-wider text-sand-200/80 font-semibold truncate capitalize">
                      {profile.role}
                    </span>
                  </div>
                </div>
              </Link>
            </div>

            {/* VISTA TABLET: Botón Menú solo en caso de pantallas sm intermedias (oculto en lg) */}
            <button
              type="button"
              onClick={() => setNavOpen(true)}
              aria-label="Abrir menú"
              className="hidden sm:grid lg:hidden h-9 w-9 place-items-center rounded-xl border border-white/10 bg-white/[0.03] text-sand-200 hover:bg-white/10 transition"
            >
              <Menu size={17} />
            </button>

            {/* VISTA ESCRITORIO: Empresa Activa con Logo en Header */}
            {company && (
              <div className="hidden lg:flex items-center gap-2.5 rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-1.5 backdrop-blur-xl text-xs">
                {activeCompanyLogo ? (
                  <img
                    src={activeCompanyLogo}
                    alt={company.name}
                    className="h-5 w-5 rounded-md object-cover border border-emerald-400/40 shadow-sm shrink-0"
                  />
                ) : (
                  <Building2 size={13} className="text-emerald-400" />
                )}
                <span className="font-semibold text-sand-100 max-w-[200px] truncate">
                  {company.name}
                </span>
              </div>
            )}

            {/* Selector de Sucursal y Acciones Rápidas (Desktop & Mobile) */}
            <div className="ml-auto flex items-center gap-2">
              <div className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1.5 sm:px-3.5 sm:py-1.5 text-xs max-w-[170px] sm:max-w-none">
                <StoreIcon size={13} className="text-emerald-400 shrink-0" />
                <span className="hidden font-medium text-sand-200/40 sm:inline">Sucursal:</span>
                <select
                  value={storeId}
                  onChange={(e) => setStoreId(e.target.value)}
                  className="bg-transparent text-xs font-semibold text-sand-100 outline-none cursor-pointer truncate max-w-[105px] sm:max-w-none"
                  aria-label="Punto de venta activo"
                >
                  {myStores.length === 0 && <option value="">Sin sucursal</option>}
                  {myStores.map((s) => (
                    <option key={s.id} value={s.id} className="bg-army-950 text-white">
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Botón rápido del Hub en la App Bar móvil */}
              <button
                type="button"
                onClick={() => setNavOpen(true)}
                aria-label="Más opciones"
                title="Cajón de módulos"
                className="grid h-8 w-8 place-items-center rounded-full border border-white/10 bg-white/[0.04] text-sand-200 lg:hidden active:scale-95 transition"
              >
                <LayoutGrid size={15} />
              </button>
            </div>
          </header>

          {/* Main Content */}
          <main className="flex-1 px-3.5 py-4 sm:px-8 sm:py-8 pb-28 lg:pb-8">
            {myStores.length === 0 && (
              <div className="mb-6 rounded-2xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-sm text-amber-200 backdrop-blur-xl">
                Aún no tienes una sucursal asignada. Un administrador debe asignarte una en Personal.
              </div>
            )}
            {children}
          </main>
        </div>
      </div>

      {/* BARRA DE NAVEGACIÓN INFERIOR NATIVA (MÓVIL LG:HIDDEN) */}
      <nav
        aria-label="Navegación Móvil"
        className={`fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t py-1.5 px-2 pb-[max(0.6rem,env(safe-area-inset-bottom))] lg:hidden backdrop-blur-2xl shadow-lift ${
          adminTheme === 'light'
            ? 'border-black/10 bg-[#ede9df]/95 text-[#161c16]'
            : 'border-white/[0.08] bg-[#07130b]/92 text-sand-50'
        }`}
      >
        {/* Tab 1: Inicio */}
        <Link
          href="/admin"
          className={`flex flex-col items-center gap-0.5 rounded-xl px-2.5 py-1 text-center transition-all ${
            pathname === '/admin'
              ? 'text-emerald-400 font-bold'
              : 'text-sand-200/60 hover:text-sand-50'
          }`}
        >
          <LayoutDashboard size={19} className={pathname === '/admin' ? 'text-emerald-400' : 'text-sand-200/60'} />
          <span className="text-[10px] tracking-tight">Inicio</span>
        </Link>

        {/* Tab 2: Stock / Inventario */}
        <Link
          href="/admin/inventario"
          className={`flex flex-col items-center gap-0.5 rounded-xl px-2.5 py-1 text-center transition-all ${
            pathname.startsWith('/admin/inventario')
              ? 'text-emerald-400 font-bold'
              : 'text-sand-200/60 hover:text-sand-50'
          }`}
        >
          <Boxes size={19} className={pathname.startsWith('/admin/inventario') ? 'text-emerald-400' : 'text-sand-200/60'} />
          <span className="text-[10px] tracking-tight">Stock</span>
        </Link>

        {/* Tab 3: BOTÓN CENTRAL DE DESPLIEGUE (ARCO DE VENTAS) */}
        <button
          type="button"
          title="Opciones de venta"
          aria-label="Opciones de venta"
          aria-expanded={salesArcOpen}
          aria-haspopup="true"
          onClick={() => setSalesArcOpen((v) => !v)}
          className={`-mt-5 grid h-12 w-12 place-items-center rounded-full bg-gradient-to-tr from-emerald-500 to-emerald-400 text-black shadow-lg shadow-emerald-500/30 active:scale-95 transition-all ${
            pathname.startsWith('/admin/venta') ? 'ring-2 ring-white/60' : ''
          }`}
        >
          {salesArcOpen ? <X size={22} className="stroke-[2.2]" /> : <ShoppingCart size={22} className="stroke-[2.2]" />}
        </button>

        {/* Tab 4: Pedidos */}
        <Link
          href="/admin/pedidos"
          className={`flex flex-col items-center gap-0.5 rounded-xl px-2.5 py-1 text-center transition-all ${
            pathname.startsWith('/admin/pedidos') || pathname.startsWith('/admin/cotizaciones')
              ? 'text-emerald-400 font-bold'
              : 'text-sand-200/60 hover:text-sand-50'
          }`}
        >
          <ClipboardList size={19} className={pathname.startsWith('/admin/pedidos') || pathname.startsWith('/admin/cotizaciones') ? 'text-emerald-400' : 'text-sand-200/60'} />
          <span className="text-[10px] tracking-tight">Pedidos</span>
        </Link>

        {/* Tab 5: Más / Hub de Apps */}
        <button
          type="button"
          onClick={() => { setNavOpen((prev) => !prev); setSalesArcOpen(false) }}
          className={`flex flex-col items-center gap-0.5 rounded-xl px-2.5 py-1 text-center transition-all ${
            navOpen || (!['/admin', '/admin/inventario', '/admin/venta', '/admin/pedidos', '/admin/cotizaciones'].some((p) => pathname.startsWith(p)) && pathname !== '/admin')
              ? 'text-emerald-400 font-bold'
              : 'text-sand-200/60 hover:text-sand-50'
          }`}
        >
          <LayoutGrid size={19} className={navOpen ? 'text-emerald-400' : 'text-sand-200/60'} />
          <span className="text-[10px] tracking-tight">Más</span>
        </button>
      </nav>

      {/* Arco de opciones de venta (móvil) */}
      {salesArcOpen && (
        <>
          <div
            className="fixed inset-x-0 top-0 bottom-24 z-40 bg-black/60 lg:hidden"
            onClick={() => setSalesArcOpen(false)}
            aria-hidden="true"
          />
          <div className="fixed left-1/2 bottom-28 z-50 lg:hidden animate-fade-in" aria-label="Opciones de venta">
            {[
              { href: '/admin/venta?tab=expense', icon: TrendingDown, label: 'Gasto', x: -100, y: -50 },
              { href: '/admin/venta?mode=flash', icon: Zap, label: 'Flash', x: -40, y: -105 },
              { href: '/admin/venta?wizard=productos', icon: ShoppingCart, label: 'Venta', x: 40, y: -105 },
              { href: '/admin/cotizaciones', icon: FileText, label: 'Cotizaciones', x: 100, y: -50 },
            ].map((opt) => (
              <Link
                key={opt.label}
                href={opt.href}
                onClick={() => setSalesArcOpen(false)}
                className="absolute flex flex-col items-center gap-1"
                style={{ transform: `translate(calc(-50% + ${opt.x}px), calc(-50% + ${opt.y}px))` }}
              >
                <span className="grid h-14 w-14 place-items-center rounded-full border border-emerald-500/40 bg-[#07130b] text-emerald-300 shadow-lift">
                  <opt.icon size={24} className="stroke-[2.2]" />
                </span>
                <span className="whitespace-nowrap text-[10px] font-bold text-sand-50 drop-shadow">{opt.label}</span>
              </Link>
            ))}
          </div>
        </>
      )}

      {/* Cajón de Aplicaciones / App Hub Móvil (Bottom Sheet) */}
      {navOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex flex-col justify-end animate-fade-in">
          {/* Backdrop con desenfoque */}
          <div
            className="absolute inset-0 bg-black/75 backdrop-blur-md transition-opacity"
            onClick={() => setNavOpen(false)}
          />

          {/* Sheet deslizable desde abajo */}
          <div
            className={`relative max-h-[85vh] w-full animate-sheet-in rounded-t-[32px] border-t flex flex-col overflow-hidden shadow-2xl backdrop-blur-2xl ${
              adminTheme === 'light'
                ? 'border-black/10 bg-[#ede9df]/98 text-[#161c16]'
                : 'border-white/15 bg-[#07130b]/96 text-sand-50'
            }`}
          >
            {/* Manija táctil superior (Handle pill) */}
            <div className="py-2.5 flex justify-center cursor-pointer shrink-0" onClick={() => setNavOpen(false)}>
              <div className="h-1.5 w-12 rounded-full bg-white/25" />
            </div>

            {/* Cabecera del Sheet: Perfil + Empresa + Cerrar */}
            <div className="px-5 pb-3 pt-1 border-b border-white/10 shrink-0 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="grid h-10 w-10 place-items-center rounded-2xl bg-gradient-to-tr from-emerald-600/30 to-army-800/40 border border-emerald-500/30 text-emerald-300 font-display font-bold text-base shadow-sm shrink-0">
                    {profile.full_name ? profile.full_name.slice(0, 2).toUpperCase() : 'IS'}
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold text-sand-50 text-sm truncate">
                      {profile.full_name || email}
                    </p>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className="capitalize text-[11px] text-emerald-400 font-medium">
                        {profile.role}
                      </span>
                      {isSuperAdmin && (
                        <span className="rounded bg-army-700/80 px-1.5 py-0.2 text-[9px] font-mono text-sand-100">
                          Super
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setNavOpen(false)}
                  aria-label="Cerrar menú"
                  className="grid h-9 w-9 place-items-center rounded-full bg-white/[0.05] border border-white/10 text-sand-200 hover:bg-white/10 active:scale-95 transition"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Selector de Empresa Activa (Móvil) */}
              {companies.length > 0 && (
                <div className="relative rounded-2xl border border-emerald-500/25 bg-white/[0.03] p-2.5 backdrop-blur-xl">
                  <div className="flex items-center justify-between px-1 mb-1">
                    <span className="text-[9px] font-bold uppercase tracking-wider text-sand-200/50">
                      Empresa activa
                    </span>
                    {companies.length > 1 && (
                      <span className="text-[9px] font-bold text-emerald-400 flex items-center gap-0.5">
                        Cambiar <ChevronDown size={10} />
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 px-1 text-xs font-semibold text-sand-100">
                    {activeCompanyLogo ? (
                      <img
                        src={activeCompanyLogo}
                        alt={company?.name || 'Logo'}
                        className="h-5 w-5 rounded-md object-cover border border-emerald-400/40 shadow-sm shrink-0"
                      />
                    ) : (
                      <Building2 size={13} className="text-emerald-400 shrink-0" />
                    )}
                    <span className="truncate flex-1">{company?.name || 'Infinite Smells'}</span>
                  </div>
                  {companies.length > 1 && (
                    <select
                      value={companyId}
                      onChange={(e) => setCompanyId(e.target.value)}
                      className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                      aria-label="Seleccionar empresa activa"
                    >
                      {companies.map((c) => (
                        <option key={c.id} value={c.id} className="bg-[#07130b] text-white">
                          {c.name} {c.id === 'c0000000-0000-0000-0000-000000000001' ? '★ (Principal)' : ''}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}
            </div>

            {/* Contenido scrolleable con todos los módulos organizados */}
            <div className="flex-1 overflow-y-auto px-4 py-3 no-scrollbar space-y-4">
              {navList}
            </div>

            {/* Footer del Sheet: Botón de Cerrar Sesión */}
            <div className="p-4 border-t border-white/10 shrink-0 bg-black/20">
              <button
                type="button"
                onClick={signOut}
                className="w-full flex items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/[0.04] py-3 text-xs font-semibold text-sand-200 hover:bg-rose-500/10 hover:text-rose-300 hover:border-rose-500/30 transition active:scale-98"
              >
                <LogOut size={15} /> Cerrar sesión
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification Container (Abajo a la derecha, pointer-events: none en contenedor para no bloquear clics) */}
      <div className="fixed bottom-6 right-6 z-[100] pointer-events-none flex flex-col items-end">
        {toastMsg && (
          <div
            role="status"
            className={`pointer-events-auto max-w-sm animate-sheet-in rounded-2xl border px-5 py-3 text-sm font-medium shadow-lift backdrop-blur-2xl ${
              toastMsg.kind === 'err'
                ? 'border-rose-500/30 bg-rose-950/90 text-rose-100'
                : 'border-white/15 bg-army-900/95 text-sand-50'
            }`}
          >
            {toastMsg.msg}
          </div>
        )}
      </div>
    </AdminContext.Provider>
  )
}
