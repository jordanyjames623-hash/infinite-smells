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
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react'
import { getSupabase } from '@/lib/supabase/client'
import { LogoMark } from '@/components/site/Logo'
import { AdminContext, type AdminCtx } from './AdminContext'
import type { Company, Profile, Role, RolePermission, Store } from '@/lib/types'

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
      { href: '/admin/soporte', label: 'Soporte General', icon: LifeBuoy, min: 'employee', module: 'support' },
    ],
  },
  {
    title: 'Plataforma SaaS',
    items: [
      { href: '/super-admin', label: 'Centro de Control SaaS', icon: Globe, superAdminOnly: true, badge: 'SaaS' },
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
  const [permissions, setPermissions] = useState<Record<string, RolePermission>>({})
  const [tick, setTick] = useState(0)
  const [toastMsg, setToastMsg] = useState<{ msg: string; kind: 'ok' | 'err' } | null>(null)
  const [navOpen, setNavOpen] = useState(false)
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({})
  const [adminTheme, setAdminTheme] = useState<'dark' | 'light'>('dark')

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
    let cancel = false
    ;(async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!user) {
        router.replace('/admin/login')
        return
      }
      if (cancel) return
      setEmail(user.email ?? '')

      const { data: p } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle()
      if (!p || !p.active) {
        setProfile((p as Profile) ?? null)
        setState('pending')
        return
      }

      // Carga paralela de tiendas, asignaciones y empresas
      const [st, su, compData, myCompAccess] = await Promise.all([
        supabase.from('stores').select('*').order('name'),
        supabase.from('store_users').select('store_id').eq('user_id', user.id),
        supabase.from('companies').select('*').order('name'),
        supabase.from('user_company_access').select('*, role:roles(*)').eq('user_id', user.id),
      ])

      if (cancel) return

      const availableCompanies = (compData.data ?? []) as Company[]
      const myAccess = (myCompAccess.data ?? []) as any[]

      // Si no hay empresas en DB (previo a migración), crear fallback local
      const fallbackCompany: Company = {
        id: 'c0000000-0000-0000-0000-000000000001',
        slug: 'infinite-smells',
        name: 'Infinite Smells',
        legal_name: 'Infinite Smells SRL',
        currency: 'DOP',
        tax_percentage: 18,
        status: 'active',
        created_at: new Date().toISOString(),
      }

      const activeComps = availableCompanies.length > 0 ? availableCompanies : [fallbackCompany]
      setCompanies(activeComps)

      // Determinar empresa activa
      const savedComp =
        typeof window !== 'undefined'
          ? localStorage.getItem('ip_company') || localStorage.getItem('infinite_active_company_id')
          : null
      const selectedComp = activeComps.find((c) => c.id === savedComp) ?? activeComps[0]
      setCompany(selectedComp)
      setCompanyIdState(selectedComp.id)

      // 5. Cargar matriz de permisos del rol asignado para la empresa activa
      const activeAccess = myAccess.find((a) => a.company_id === selectedComp.id) || myAccess[0]
      const assignedRoleId = activeAccess?.role_id || (p as any)?.custom_role_id

      let targetRoleId = assignedRoleId
      if (!targetRoleId) {
        // Fallback a rol del sistema por defecto
        const defaultRoleName =
          p.role === 'admin'
            ? 'Administrador General'
            : p.role === 'manager'
              ? 'Gerente de Sucursal'
              : 'Cajero / Vendedor'

        const { data: sysRole } = await supabase
          .from('roles')
          .select('id')
          .eq('name', defaultRoleName)
          .maybeSingle()

        targetRoleId = sysRole?.id
      }

      if (targetRoleId) {
        const { data: perms } = await supabase
          .from('role_permissions')
          .select('*')
          .eq('role_id', targetRoleId)

        if (perms && perms.length > 0) {
          const permMap: Record<string, RolePermission> = {}
          perms.forEach((pm) => {
            permMap[pm.module] = pm
          })
          setPermissions(permMap)
        } else {
          setPermissions({})
        }
      } else {
        setPermissions({})
      }

      setProfile(p as Profile)
      setStores((st.data ?? []) as Store[])
      setMyIds(((su.data ?? []) as { store_id: string }[]).map((r) => r.store_id))
      setState('ready')
    })()

    return () => {
      cancel = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick])

  useEffect(() => setNavOpen(false), [pathname])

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

  const myStores = useMemo(
    () => stores.filter((s) => s.active && (isManager || myIds.includes(s.id))),
    [stores, myIds, isManager],
  )

  useEffect(() => {
    if (state !== 'ready') return
    const saved = typeof window !== 'undefined' ? localStorage.getItem('is_store') : null
    const pick = myStores.find((s) => s.id === saved) ?? myStores.find((s) => !s.is_online) ?? myStores[0]
    setStoreIdState(pick ? pick.id : '')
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
    [isSuperAdmin, isOwner, isManager, permissions, normalizeModule],
  )

  async function signOut() {
    await supabase.auth.signOut()
    router.replace('/admin/login')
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
    permissions,
  }

  const navList = (
    <nav className="space-y-4 overflow-y-auto pr-1">
      {NAV_GROUPS.map((group) => {
        const visibleItems = group.items.filter((item) => {
          if (item.superAdminOnly && !isSuperAdmin) return false
          if (item.min && RANK[role] < RANK[item.min]) return false
          // Si el usuario no tiene permiso de ver este módulo específico en su matriz de rol, ocultarlo
          if (item.module && !can(item.module, 'view')) {
            return false
          }
          // Si la empresa tiene módulos restringidos en su plan o settings, ocultar los desactivados
          if (!isSuperAdmin && item.module) {
            const compFeatures = (company?.settings as any)?.features
            if (compFeatures && compFeatures[item.module] === false) {
              return false
            }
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
        className={`admin-shell relative isolate min-h-screen ${
          adminTheme === 'light' ? 'admin-light bg-[#f7f5ee] text-[#161c16]' : 'bg-[#07130b] text-sand-50'
        } lg:grid lg:grid-cols-[280px_1fr]`}
      >
        {/* Capas ambientales de profundidad Liquid Glass */}
        <div aria-hidden className="fixed inset-0 -z-10 pointer-events-none">
          <div className="absolute -top-32 -left-32 w-96 h-96 rounded-full bg-army-700/20 blur-[130px]" />
          <div className="absolute top-1/3 -right-32 w-[30rem] h-[30rem] rounded-full bg-emerald-900/15 blur-[150px]" />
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
            {/* Branding Infinite Platform */}
            <div className="mb-6 flex items-center gap-3 px-2 text-sand-50">
              <LogoMark className="h-7 w-7 text-sand-200" />
              <div>
                <span className="font-display text-lg font-semibold tracking-wider block text-sand-50">
                  Infinite Platform
                </span>
                <span className="text-[10px] uppercase tracking-[0.25em] text-sand-200/40 block">
                  Enterprise Suite
                </span>
              </div>
            </div>

            {/* Selector de Empresa Activa */}
            {companies.length > 0 && (
              <div className="mb-6 rounded-2xl border border-white/10 bg-white/[0.03] p-2.5 backdrop-blur-xl">
                <span className="block px-1.5 text-[9px] font-bold uppercase tracking-wider text-sand-200/40">
                  Empresa activa
                </span>
                <div className="mt-1 flex items-center gap-2 px-1 text-xs font-semibold text-sand-100">
                  <Building2 size={13} className="text-sand-200/60 shrink-0" />
                  <span className="truncate flex-1">{company?.name || 'Infinite Smells'}</span>
                  {companies.length > 1 && (
                    <select
                      value={companyId}
                      onChange={(e) => setCompanyId(e.target.value)}
                      className="absolute inset-0 opacity-0 cursor-pointer w-full"
                      aria-label="Seleccionar empresa"
                    >
                      {companies.map((c) => (
                        <option key={c.id} value={c.id} className="bg-army-950 text-white">
                          {c.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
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
        <div className="min-w-0 flex flex-col">
          {/* Header Superior Liquid Glass */}
          <header
            className={`sticky top-0 z-30 flex items-center justify-between gap-3 border-b ${
              adminTheme === 'light'
                ? 'border-black/10 bg-[#ede9df]/90 text-[#161c16]'
                : 'border-white/[0.08] bg-[#07130b]/75 text-sand-50'
            } px-4 py-3 backdrop-blur-2xl sm:px-8`}
          >
            <button
              type="button"
              onClick={() => setNavOpen(true)}
              aria-label="Abrir menú"
              className="grid h-10 w-10 place-items-center rounded-2xl border border-white/10 bg-white/[0.03] text-sand-200 hover:bg-white/10 lg:hidden transition"
            >
              <Menu size={18} />
            </button>

            {/* Selector de Sucursal y Empresa */}
            <div className="ml-auto flex items-center gap-3">
              <div className="flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-1.5 backdrop-blur-xl text-xs">
                <StoreIcon size={13} className="text-sand-200/60" />
                <span className="hidden font-medium text-sand-200/40 sm:inline">Sucursal:</span>
                <select
                  value={storeId}
                  onChange={(e) => setStoreId(e.target.value)}
                  className="bg-transparent text-xs font-semibold text-sand-100 outline-none cursor-pointer"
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
            </div>
          </header>

          {/* Main Content */}
          <main className="flex-1 px-4 py-6 sm:px-8 sm:py-8">
            {myStores.length === 0 && (
              <div className="mb-6 rounded-2xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-sm text-amber-200 backdrop-blur-xl">
                Aún no tienes una sucursal asignada. Un administrador debe asignarte una en Personal.
              </div>
            )}
            {children}
          </main>
        </div>
      </div>

      {/* Menú Móvil Liquid Glass */}
      {navOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/80 backdrop-blur-md" onClick={() => setNavOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-72 animate-fade-in flex-col justify-between border-r border-white/10 bg-[#07130b]/95 p-5 backdrop-blur-2xl">
            <div className="flex flex-col overflow-hidden">
              <div className="mb-6 flex items-center justify-between text-sand-50">
                <div className="flex items-center gap-2.5">
                  <LogoMark className="h-6 w-6 text-sand-200" />
                  <span className="font-display text-base font-semibold tracking-wider">Infinite Platform</span>
                </div>
                <button
                  type="button"
                  onClick={() => setNavOpen(false)}
                  aria-label="Cerrar"
                  className="grid h-8 w-8 place-items-center rounded-full text-sand-200/60 hover:bg-white/10"
                >
                  <X size={16} />
                </button>
              </div>
              {navList}
            </div>
            <button
              type="button"
              onClick={signOut}
              className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-xs text-sand-200 hover:bg-white/10"
            >
              <LogOut size={14} /> Cerrar sesión
            </button>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toastMsg && (
        <div
          role="status"
          className={`fixed bottom-6 left-1/2 z-[70] -translate-x-1/2 animate-sheet-in rounded-full border px-5 py-3 text-sm font-medium shadow-lift backdrop-blur-2xl ${
            toastMsg.kind === 'err'
              ? 'border-rose-500/30 bg-rose-950/90 text-rose-100'
              : 'border-white/15 bg-army-900/90 text-sand-50'
          }`}
        >
          {toastMsg.msg}
        </div>
      )}
    </AdminContext.Provider>
  )
}
