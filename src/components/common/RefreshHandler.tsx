'use client'

import { useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'

export function RefreshHandler() {
  const router = useRouter()
  const executedRef = useRef(false)

  useEffect(() => {
    // Se ejecuta una sola vez al cargar/recargar la página, nunca al hacer clic entre pestañas
    if (executedRef.current) return
    executedRef.current = true

    // 1. Resetear scroll arriba del todo
    if (typeof window !== 'undefined' && 'scrollRestoration' in history) {
      history.scrollRestoration = 'manual'
    }
    window.scrollTo(0, 0)

    // 2. Detectar si la carga inicial fue por un refresh (F5 / Cmd+R)
    const navEntries = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[]
    const isReload =
      navEntries.length > 0
        ? navEntries[0].type === 'reload'
        : (performance as unknown as { navigation?: { type: number } }).navigation?.type === 1

    if (isReload) {
      const currentPath = window.location.pathname
      // IMPORTANTE: En el catálogo público, tiendas de clientes (/catalogo/[slug]), productos y carrito,
      // NUNCA se debe redirigir al inicio al hacer refresh para no expulsar al cliente de la tienda activa.
      if (
        currentPath.startsWith('/admin') &&
        !currentPath.startsWith('/admin/login') &&
        !currentPath.startsWith('/admin/registro')
      ) {
        if (currentPath !== '/admin') {
          router.replace('/admin')
        }
      }
    }
  }, [router])

  return null
}
