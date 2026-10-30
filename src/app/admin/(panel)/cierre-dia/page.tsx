'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

// La redirección del servidor (redirect()) no llegaba a ejecutarse en esta ruta:
// la URL quedaba fija en /admin/cierre-dia y la página caía en "Application error".
// Redirección en cliente, que sí navega de forma fiable al destino.
export default function CierreDiaRedirectPage() {
  const router = useRouter()
  useEffect(() => {
    router.replace('/admin/caja?tab=cierre_z')
  }, [router])
  return <div className="p-6 text-sm text-sand-200">Abriendo cierre del día…</div>
}
