import { NextResponse } from 'next/server'

// SEC-022: respuesta de error genérica para rutas /api/*. El detalle real
// queda en el log del servidor; al cliente nunca le llega texto de BD,
// nombres de tablas ni mensajes internos.
export function apiServerError(logPrefix: string, err: unknown): NextResponse {
  console.error(logPrefix, err)
  return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 })
}
