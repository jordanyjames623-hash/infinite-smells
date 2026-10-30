'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

// Igual que cierre-dia: la redirección del servidor no se ejecutaba en esta ruta
// (URL fija en /admin/usuarios + "Application error"). Redirección en cliente.
export default function UsuariosRedirect() {
  const router = useRouter()
  useEffect(() => {
    router.replace('/admin/empleados')
  }, [router])
  return <div className="p-6 text-sm text-sand-200">Abriendo empleados…</div>
}
