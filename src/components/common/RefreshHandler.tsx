'use client'

import { useEffect } from 'react'
import { usePathname, useRouter } from 'next/navigation'

export function RefreshHandler() {
  const pathname = usePathname()
  const router = useRouter()

  useEffect(() => {
    // 1. Resetear scroll siempre arriba al recargar
    if (typeof window !== 'undefined' && 'scrollRestoration' in history) {
      history.scrollRestoration = 'manual'
    }
    window.scrollTo(0, 0)

    // 2. Detectar si la carga actual fue por refresh (F5 / Cmd+R)
    const navEntries = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[]
    const isReload =
      navEntries.length > 0
        ? navEntries[0].type === 'reload'
        : (performance as unknown as { navigation?: { type: number } }).navigation?.type === 1

    if (isReload) {
      if (pathname.startsWith('/admin')) {
        // En cualquier parte del admin, volver al Dashboard (/admin)
        if (pathname !== '/admin') {
          router.replace('/admin')
        }
      } else {
        // En cualquier parte de la tienda pública, volver a Inicio (/)
        if (pathname !== '/') {
          router.replace('/')
        }
      }
    }
  }, [pathname, router])

  return null
}
