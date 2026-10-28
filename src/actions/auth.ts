'use server'

import { createSupabaseServer } from '@/lib/supabase/server'
import { getAdminClient } from '@/lib/supabase/admin'
import { redirect } from 'next/navigation'
import { reportSecurityEvent } from '@/lib/nextex-report'
import { checkRateLimit, clearRateLimit, getClientIp } from '@/lib/rateLimit'
import { registrarAuditoria } from '@/actions/audit'

// SEC-002: la exención QA SOLO vive si la variable de entorno lo activa
// (por defecto, desactivada en producción) y SOLO contra la IP real del
// edge (último elemento de x-forwarded-for), nunca contra la cadena
// entrante ni por prefijos. La lista sale de QA_IP_ALLOWLIST o, si no
// está definida, de las dos IPs históricas del equipo de QA.
const QA_BYPASS_ENABLED = process.env.QA_IP_BYPASS === 'true'
const QA_ALLOWLIST: ReadonlySet<string> = new Set(
  (process.env.QA_IP_ALLOWLIST || '104.29.200.165,2a04:4e41:0:50fe::dc:d0fe')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
)

function isQaBypassIp(edgeIp: string): boolean {
  return QA_BYPASS_ENABLED && QA_ALLOWLIST.has(edgeIp)
}

/**
 * Valida rate limit en el login: máximo 10 intentos por minuto por IP del
 * edge (SEC-001: contador en la tabla `rate_limits`, compartido entre
 * instancias serverless, no un Map en memoria). Las IPs QA exentas solo
 * aplican con QA_IP_BYPASS=true y contra la IP real del edge.
 */
export async function checkLoginRateLimitAction(): Promise<{
  success: boolean
  error?: string
  status?: number
  retryAfter?: number
}> {
  try {
    const ip = getClientIp()

    if (isQaBypassIp(ip)) {
      return { success: true }
    }

    const res = await checkRateLimit('login', ip, 10, 60 * 1000)

    if (!res.allowed) {
      const retryAfter = res.retryAfterSeconds
      const retryMinutes = Math.ceil(retryAfter / 60)
      const errorMsg = `Demasiados intentos, espera ${retryMinutes > 1 ? `${retryMinutes} minutos` : `${retryAfter} segundos`}.`

      // Reportar bloqueo de IP por rate limit a NEXTEХ VIGÍA (solo al bloquear)
      await reportSecurityEvent('rate_limited', ip, { target: 'admin_login' })

      return {
        success: false,
        status: 429,
        retryAfter,
        error: errorMsg,
      }
    }

    return { success: true }
  } catch {
    return { success: true }
  }
}

/**
 * Server Action para reportar eventos de login a NEXTEХ VIGÍA
 */
export async function reportLoginEventAction(
  kind: 'failed_login' | 'rate_limited',
  identifier?: string,
): Promise<void> {
  try {
    const ip = getClientIp()

    await reportSecurityEvent(kind, ip, {
      target: 'admin_login',
      identifier: identifier ? identifier.trim() : undefined,
    })
  } catch (err) {
    console.error('Error en reportLoginEventAction:', err)
  }
}

/**
 * SEC-003: liberar IPs bloqueadas SOLO con sesión de super-admin.
 * Limpia el contador en memoria y en la tabla `rate_limits`, y deja el
 * desbloqueo registrado en auditoría. Sin sesión o sin rol: no hace nada.
 */
export async function unlockIpAction(targetIp?: string): Promise<{ success: boolean; cleared: string }> {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()
    if (!user) {
      return { success: false, cleared: 'No autorizado' }
    }
    const admin = getAdminClient()
    const { data: profile } = await admin
      .from('profiles')
      .select('active, is_super_admin')
      .eq('id', user.id)
      .maybeSingle()
    if (!(profile?.active && profile?.is_super_admin)) {
      return { success: false, cleared: 'No autorizado' }
    }

    const cleanIp = targetIp?.trim()
    await clearRateLimit('login', cleanIp || undefined)

    try {
      await registrarAuditoria({
        companyId: null,
        modulo: 'seguridad',
        accion: 'UPDATE',
        registro_id: cleanIp || 'todas',
        detalle: { accion: 'desbloqueo_ip', ip: cleanIp || 'todas', por: user.id },
      })
    } catch {}

    return { success: true, cleared: cleanIp || 'Todas las IPs' }
  } catch {
    return { success: false, cleared: 'No autorizado' }
  }
}

/**
 * Server Action para cierre de sesión completo e invalidación de cookies de autenticación
 */
export async function signOutServerAction() {
  try {
    const supabase = createSupabaseServer()
    await supabase.auth.signOut()
  } catch (err) {
    console.error('Error al cerrar sesión en servidor:', err)
  }
  redirect('/admin/login')
}
