'use client'

import {
  useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import {
  Boxes,
  ClipboardList,
  Flame,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Percent,
  Receipt,
  Settings,
  ShoppingCart,
  Store as StoreIcon,
  Tags,
  UserCog,
  Users,
  X,
  UserCheck,
} from 'lucide-react'
import { getSupabase } from '@/lib/supabase/client'
import { LogoMark } from '@/components/site/Logo'
import { AdminContext, type AdminCtx } from './AdminContext'
import type { Profile, Role, Store } from '@/lib/types'

const RANK: Record<Role, number> = { employee: 0, manager: 1, admin: 2 }

const NAV = [
  { href: '/admin', label: 'Dashboard', icon: LayoutDashboard, min: 'employee' },
  { href: '/admin/venta', label: 'Nueva venta', icon: ShoppingCart, min: 'employee' },
  { href: '/admin/pedidos', label: 'Pedidos', icon: ClipboardList, min: 'employee' },
  { href: '/admin/creditos', label: 'Créditos', icon: Receipt, min: 'employee' },
  { href: '/admin/productos', label: 'Productos', icon: Package, min: 'employee' },
  { href: '/admin/ofertas', label: 'Ofertas', icon: Flame, min: 'manager' },
  { href: '/admin/inventario', label: 'Inventario', icon: Boxes, min: 'employee' },
  { href: '/admin/clientes', label: 'Clientes', icon: Users, min: 'employee' },
  { href: '/admin/colaboradores', label: 'Colaboradores', icon: UserCheck, min: 'employee' },
  { href: '/admin/descuentos', label: 'Descuentos', icon: Percent, min: 'manager' },
  { href: '/admin/categorias', label: 'Categorías', icon: Tags, min: 'manager' },
  { href: '/admin/puntos-de-venta', label: 'Puntos de venta', icon: StoreIcon, min: 'admin' },
  { href: '/admin/usuarios', label: 'Usuarios', icon: UserCog, min: 'admin' },
  { href: '/admin/configuracion', label: 'Configuración', icon: Settings, min: 'admin' },
] as const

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
  const [tick, setTick] = useState(0)
  const [toastMsg, setToastMsg] = useState<{ msg: string; kind: 'ok' | 'err' } | null>(null)
  const [navOpen, setNavOpen] = useState(false)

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
      const [st, su] = await Promise.all([
        supabase.from('stores').select('*').order('name'),
        supabase.from('store_users').select('store_id').eq('user_id', user.id),
      ])
      if (cancel) return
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

  const role: Role = profile?.role ?? 'employee'
  const isManager = RANK[role] >= 1
  const isAdmin = role === 'admin'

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

  const toast = useCallback((msg: string, kind: 'ok' | 'err' = 'ok') => {
    setToastMsg({ msg, kind })
    setTimeout(() => setToastMsg(null), 3200)
  }, [])

  async function signOut() {
    await supabase.auth.signOut()
    router.replace('/admin/login')
  }

  if (state === 'loading') {
    return <div className="grid min-h-screen place-items-center bg-sand-100 text-sm text-black/40">Cargando…</div>
  }

  if (state === 'pending' || !profile) {
    return (
      <div className="grid min-h-screen place-items-center bg-sand-100 p-6">
        <div className="card max-w-md p-8 text-center">
          <LogoMark className="mx-auto h-8 w-14 text-army-800" />
          <h1 className="mt-5 font-display text-3xl font-semibold">Cuenta pendiente de aprobación</h1>
          <p className="mt-3 text-sm text-black/55">
            {email ? `Iniciaste sesión como ${email}. ` : ''}Un administrador de Infinite Smells debe activar tu acceso antes de
            que puedas usar el sistema.
          </p>
          <div className="mt-6 flex justify-center gap-2">
            <button type="button" className="btn-ghost btn-sm" onClick={() => setTick((t) => t + 1)}>
              Revisar de nuevo
            </button>
            <button type="button" className="btn-primary btn-sm" onClick={signOut}>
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
    stores,
    myStores,
    storeId,
    setStoreId,
    reloadStores: () => setTick((t) => t + 1),
    toast,
  }

  const items = NAV.filter((n) => RANK[role] >= RANK[n.min])
  const isActive = (href: string) => (href === '/admin' ? pathname === '/admin' : pathname.startsWith(href))

  const navList = (
    <nav className="space-y-1">
      {items.map(({ href, label, icon: Icon }) => (
        <Link
          key={href}
          href={href}
          className={`flex items-center gap-3 rounded-2xl px-4 py-2.5 text-sm transition ${
            isActive(href) ? 'bg-white/15 font-medium text-white' : 'text-sand-200/70 hover:bg-white/10 hover:text-white'
          }`}
        >
          <Icon size={17} />
          {label}
        </Link>
      ))}
    </nav>
  )

  return (
    <AdminContext.Provider value={ctx}>
      <div className="min-h-screen bg-sand-100 lg:grid lg:grid-cols-[260px_1fr]">
        {/* Barra lateral (escritorio) */}
        <aside className="sticky top-0 hidden h-screen flex-col justify-between bg-army-950 p-5 lg:flex">
          <div>
            <div className="mb-8 flex items-center gap-2.5 px-2 text-sand-50">
              <LogoMark />
              <span className="font-display text-lg font-semibold uppercase tracking-[0.2em]">Admin</span>
            </div>
            {navList}
          </div>
          <div className="rounded-2xl bg-white/5 p-4 text-xs text-sand-200/70">
            <p className="truncate font-medium text-sand-50">{profile.full_name || email}</p>
            <p className="mt-0.5 capitalize">{profile.role}</p>
            <button type="button" onClick={signOut} className="mt-3 flex items-center gap-2 text-sand-200 hover:text-white">
              <LogOut size={14} /> Cerrar sesión
            </button>
          </div>
        </aside>

        <div className="min-w-0">
          {/* Barra superior */}
          <div className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-black/5 bg-sand-100/80 px-4 py-3 backdrop-blur-xl sm:px-8">
            <button
              type="button"
              onClick={() => setNavOpen(true)}
              aria-label="Abrir menú"
              className="grid h-10 w-10 place-items-center rounded-full hover:bg-black/5 lg:hidden"
            >
              <Menu size={20} />
            </button>
            <div className="ml-auto flex items-center gap-2">
              <span className="hidden text-xs uppercase tracking-wider text-black/40 sm:block">Punto de venta</span>
              <select
                value={storeId}
                onChange={(e) => setStoreId(e.target.value)}
                className="field !w-auto !rounded-full !py-2 text-sm"
                aria-label="Punto de venta activo"
              >
                {myStores.length === 0 && <option value="">Sin puntos de venta</option>}
                {myStores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <main className="px-4 py-6 sm:px-8 sm:py-8">
            {myStores.length === 0 && (
              <p className="mb-6 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
                Aún no tienes un punto de venta asignado. Pide a un administrador que te asigne uno en Usuarios.
              </p>
            )}
            {children}
          </main>
        </div>
      </div>

      {/* Menú móvil */}
      {navOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-army-950/60 backdrop-blur-sm" onClick={() => setNavOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-72 animate-fade-in flex-col justify-between bg-army-950 p-5">
            <div>
              <div className="mb-6 flex items-center justify-between text-sand-50">
                <span className="font-display text-lg font-semibold uppercase tracking-[0.2em]">Admin</span>
                <button type="button" onClick={() => setNavOpen(false)} aria-label="Cerrar" className="grid h-9 w-9 place-items-center rounded-full hover:bg-white/10">
                  <X size={18} />
                </button>
              </div>
              {navList}
            </div>
            <button type="button" onClick={signOut} className="flex items-center gap-2 px-2 text-sm text-sand-200">
              <LogOut size={15} /> Cerrar sesión
            </button>
          </div>
        </div>
      )}

      {toastMsg && (
        <div
          role="status"
          className={`fixed bottom-6 left-1/2 z-[70] -translate-x-1/2 animate-sheet-in rounded-full px-5 py-3 text-sm shadow-lift ${
            toastMsg.kind === 'err' ? 'bg-red-800 text-white' : 'bg-army-900 text-sand-50'
          }`}
        >
          {toastMsg.msg}
        </div>
      )}
    </AdminContext.Provider>
  )
}
