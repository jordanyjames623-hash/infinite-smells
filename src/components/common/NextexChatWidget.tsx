import { headers } from 'next/headers'
import { resolveCompany } from '@/lib/data'

/**
 * Widget de chat de atención al cliente (NexTex).
 * 
 * Reglas de aislamiento estricto:
 * - Se renderiza ÚNICAMENTE en el catálogo público / storefront de clientes y visitantes.
 * - En el panel administrativo (/admin, /super-admin o hosts admin) NO se renderiza bajo ninguna circunstancia.
 * - Lee la clave específica del tenant (company.settings.nextex_widget_key),
 *   con fallback a NEXT_PUBLIC_NEXTEX_WIDGET_KEY.
 */
export async function NextexChatWidget() {
  try {
    const h = headers()
    const isAdminHost = h.get('x-is-admin-host') === '1'
    const host = (h.get('x-forwarded-host') || h.get('host') || '').toLowerCase().split(':')[0]

    // 1. En hostnames administrativos (admin.infinite-smells.com o admin.localhost) nunca renderizar
    if (isAdminHost || host.startsWith('admin.')) {
      return null
    }

    // 2. Resolver empresa del tenant activo
    const { company } = await resolveCompany()

    // 3. Obtener widget_key de la configuración de la empresa o fallback global
    const settings = (company?.settings as Record<string, unknown>) || {}
    const widgetKey =
      (settings.nextex_widget_key as string) ||
      (settings.widget_key as string) ||
      process.env.NEXT_PUBLIC_NEXTEX_WIDGET_KEY

    if (!widgetKey || !widgetKey.trim()) {
      return null
    }

    return (
      <script
        src="https://nextex-seven.vercel.app/widget/nextex-chat.js"
        data-key={widgetKey.trim()}
        defer
      />
    )
  } catch {
    return null
  }
}
