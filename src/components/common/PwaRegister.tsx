'use client'

import { useEffect } from 'react'

/**
 * Registrador seguro del Service Worker PWA para Infinite Platform.
 * Solo se activa en entornos de navegador y en producción o con soporte de serviceWorker.
 */
export function PwaRegister() {
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      return
    }

    // Registrar en segundo plano tras la carga inicial
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .then((reg) => {
          if (process.env.NODE_ENV === 'development') {
            console.log('[PWA] Service Worker registrado con alcance:', reg.scope)
          }
        })
        .catch((err) => {
          console.warn('[PWA] No se pudo registrar el Service Worker:', err)
        })
    })
  }, [])

  return null
}
