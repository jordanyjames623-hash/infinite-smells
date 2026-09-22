'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

const KEY = 'is_cart_v1'
const CODE_KEY = 'is_code_v1'

export interface CartLine {
  id: string
  qty: number
}

interface CartCtx {
  lines: CartLine[]
  count: number
  ready: boolean
  code: string
  add: (id: string, qty?: number) => void
  setQty: (id: string, qty: number) => void
  remove: (id: string) => void
  clear: () => void
  setCode: (code: string) => void
}

const Ctx = createContext<CartCtx | null>(null)

// El carrito del visitante vive en su navegador. Solo guarda IDs y cantidades:
// los precios y descuentos SIEMPRE los calcula el servidor.
export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>([])
  const [code, setCodeState] = useState('')
  const [ready, setReady] = useState(false)

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as CartLine[]
        setLines(parsed.filter((l) => typeof l.id === 'string' && l.qty > 0).slice(0, 50))
      }
      setCodeState(localStorage.getItem(CODE_KEY) ?? '')
    } catch {
      // almacenamiento no disponible
    }
    setReady(true)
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

  const value = useMemo<CartCtx>(
    () => ({
      lines,
      count: lines.reduce((n, l) => n + l.qty, 0),
      ready,
      code,
      add,
      setQty,
      remove,
      clear,
      setCode,
    }),
    [lines, code, ready, add, setQty, remove, clear, setCode],
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useCart() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useCart debe usarse dentro de CartProvider')
  return c
}
