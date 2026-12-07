'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

const KEY = 'is_cart_v1'
const CODE_KEY = 'is_code_v1'
const WHOLESALE_KEY = 'is_wholesale_session_v1'

export interface CartLine {
  id: string
  qty: number
}

export interface WholesaleCustomerSession {
  id: string
  name: string
  code: string
  phone?: string | null
  tier?: 1 | 2
  expiresAt?: string | null
}

export interface WholesaleSettingsState {
  minUnits: number
  minAmount: number
  enabled: boolean
}

interface CartCtx {
  lines: CartLine[]
  count: number
  ready: boolean
  code: string
  isWholesale: boolean
  wholesaleCustomer: WholesaleCustomerSession | null
  wholesaleSettings: WholesaleSettingsState | null
  activateWholesale: (customer: WholesaleCustomerSession, settings?: WholesaleSettingsState) => void
  deactivateWholesale: () => void
  add: (id: string, qty?: number) => void
  setQty: (id: string, qty: number) => void
  remove: (id: string) => void
  clear: () => void
  setCode: (code: string) => void
}

const Ctx = createContext<CartCtx | null>(null)

export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>([])
  const [code, setCodeState] = useState('')
  const [wholesaleCustomer, setWholesaleCustomer] = useState<WholesaleCustomerSession | null>(null)
  const [wholesaleSettings, setWholesaleSettings] = useState<WholesaleSettingsState | null>({
    minUnits: 3,
    minAmount: 0,
    enabled: true,
  })
  const [ready, setReady] = useState(false)

  useEffect(() => {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as CartLine[]
      setLines(parsed.filter((l) => typeof l.id === 'string' && l.qty > 0).slice(0, 50))
    }
    setCodeState(localStorage.getItem(CODE_KEY) ?? '')

    const rawWholesale = localStorage.getItem(WHOLESALE_KEY)
    if (rawWholesale) {
      const parsedWs = JSON.parse(rawWholesale)
      // La sesión mayorista expira: un código vencido no debe seguir
      // mostrando precios al por mayor al restaurar la sesión (la fecha
      // sin hora se interpreta como fin de ese día, igual que en el servidor).
      const expiresAt = parsedWs?.customer?.expiresAt as string | null | undefined
      const expired = expiresAt
        ? new Date(expiresAt.includes('T') ? expiresAt : `${expiresAt}T23:59:59`).getTime() <= Date.now()
        : false
      if (expired) {
        localStorage.removeItem(WHOLESALE_KEY)
      } else if (parsedWs?.customer?.code) {
        setWholesaleCustomer(parsedWs.customer)
        if (parsedWs.settings) setWholesaleSettings(parsedWs.settings)
      }
    }
  } catch (err) {
    console.error('[CART] Error leyendo localStorage:', err)
  } finally {
    setReady(true)
  }
}, [])

  useEffect(() => {
    if (!ready) return
    try {
      localStorage.setItem(KEY, JSON.stringify(lines))
      localStorage.setItem(CODE_KEY, code)
    } catch {
      // almacenamiento no disponible
    }
  }, [lines, code, ready])

  const activateWholesale = useCallback(
    (customer: WholesaleCustomerSession, settings?: WholesaleSettingsState) => {
      setWholesaleCustomer(customer)
      if (settings) setWholesaleSettings(settings)
      try {
        localStorage.setItem(
          WHOLESALE_KEY,
          JSON.stringify({
            customer,
            settings: settings || { minUnits: 3, minAmount: 0, enabled: true },
          }),
        )
      } catch {}
    },
    [],
  )

  const deactivateWholesale = useCallback(() => {
    setWholesaleCustomer(null)
    try {
      localStorage.removeItem(WHOLESALE_KEY)
    } catch {}
  }, [])

  const add = useCallback((id: string, qty = 1) => {
    setLines((prev) => {
      const found = prev.find((l) => l.id === id)
      if (found) return prev.map((l) => (l.id === id ? { ...l, qty: Math.min(99, l.qty + qty) } : l))
      return [...prev, { id, qty: Math.min(99, qty) }]
    })
  }, [])

  const setQty = useCallback((id: string, qty: number) => {
    setLines((prev) =>
      qty <= 0 ? prev.filter((l) => l.id !== id) : prev.map((l) => (l.id === id ? { ...l, qty: Math.min(99, qty) } : l)),
    )
  }, [])

  const remove = useCallback((id: string) => setLines((prev) => prev.filter((l) => l.id !== id)), [])
  const clear = useCallback(() => {
    setLines([])
    setCodeState('')
  }, [])
  const setCode = useCallback((c: string) => setCodeState(c.trim().toUpperCase()), [])

  const isWholesale = Boolean(wholesaleCustomer && wholesaleCustomer.code)

  const value = useMemo<CartCtx>(
    () => ({
      lines,
      count: lines.reduce((n, l) => n + l.qty, 0),
      ready,
      code,
      isWholesale,
      wholesaleCustomer,
      wholesaleSettings,
      activateWholesale,
      deactivateWholesale,
      add,
      setQty,
      remove,
      clear,
      setCode,
    }),
    [
      lines,
      ready,
      code,
      isWholesale,
      wholesaleCustomer,
      wholesaleSettings,
      activateWholesale,
      deactivateWholesale,
      add,
      setQty,
      remove,
      clear,
      setCode,
    ],
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useCart(): CartCtx {
  const v = useContext(Ctx)
  if (!v) throw new Error('useCart debe usarse dentro de <CartProvider>')
  return v
}
