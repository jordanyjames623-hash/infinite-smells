import { getAdminClient } from '@/lib/supabase/admin'
import { createSupabaseServer } from '@/lib/supabase/server'
import type { Profile } from '@/lib/types'
import type { User } from '@supabase/supabase-js'


// SEC-007: única fuente de super-admin de plataforma. Lista por entorno
// (SUPER_ADMIN_EMAILS, separada por comas) con los dos correos históricos
// como respaldo; quitar un correo de la variable lo revoca sin tocar código
// (aplica tras el siguiente despliegue, que lee variables nuevas).
export function getSuperAdminEmails(): string[] {
  const fromEnv = (process.env.SUPER_ADMIN_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
  return fromEnv.length > 0
    ? fromEnv
    : ['admin@infinitesmells.com', 'jordanyjames623@gmail.com']
}

export function isPlatformSuperAdmin(
  email: string | null | undefined,
  profile: { is_super_admin?: boolean | null } | null,
): boolean {
  if (profile?.is_super_admin) return true
  const clean = (email || '').trim().toLowerCase()
  return clean !== '' && getSuperAdminEmails().includes(clean)
}

// Hotfix regresión Etapa 2 (P0 dic-2026): los registros legacy con
// company_id NULL pertenecen a la empresa principal. Solo la empresa
// principal admite el alcance NULL-consciente.
export const PRINCIPAL_COMPANY_ID = 'c0000000-0000-0000-0000-000000000001'

export interface ServerTenantAuthResult {
  authorized: boolean
  error?: string
  user?: User | any
  profile?: Profile | any
  effectiveCompanyId?: string
  isSuperAdmin?: boolean
  isOwner?: boolean
  role?: string
}

// Caché en memoria de corta duración (45s) para evitar repetir 3 consultas secuenciales
// en cada Server Action invocada durante la carga del panel.
const AUTH_CACHE_TTL_MS = 45 * 1000
const serverAuthCache = new Map<string, { result: ServerTenantAuthResult; expiresAt: number }>()

export function invalidateServerAuthCache(userId?: string) {
  if (!userId) {
    serverAuthCache.clear()
    return
  }
  for (const key of serverAuthCache.keys()) {
    if (key.startsWith(`${userId}:`)) {
      serverAuthCache.delete(key)
    }
  }
}

/**
 * Validador estricto de autorización multiempresa en servidor (Prevención BOLA/IDOR).
 *
 * NUNCA confía ciegamente en el companyId enviado por el cliente.
 * Comprueba que el auth.uid() autenticado realmente pertenezca a la empresa solicitada,
 * impidiendo que usuarios de la Empresa A lean, modifiquen o creen datos en la Empresa B.
 */
export async function verifyServerTenantAccess(
  requestedCompanyId?: string | null
): Promise<ServerTenantAuthResult> {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
      error: authErr,
    } = await userClient.auth.getUser()

    if (authErr || !user) {
      return { authorized: false, error: 'No autorizado: Debes iniciar sesión en la plataforma.' }
    }

    const cacheKey = `${user.id}:${requestedCompanyId || 'default'}`
    const cached = serverAuthCache.get(cacheKey)
    if (cached && Date.now() < cached.expiresAt) {
      return cached.result
    }

    const admin = getAdminClient()

    // 1. Obtener perfil y accesos a empresas en PARALELO (elimina waterfall secuencial)
    const [profRes, accessRes] = await Promise.all([
      admin
        .from('profiles')
        .select('id, email, full_name, role, active, default_company_id, is_super_admin')
        .eq('id', user.id)
        .maybeSingle(),
      admin
        .from('user_company_access')
        .select('company_id, is_owner, active')
        .eq('user_id', user.id)
        .eq('active', true),
    ])

    const profile = profRes.data
    if (profRes.error || !profile || !profile.active) {
      return { authorized: false, error: 'Acceso denegado: Perfil de usuario inactivo o no encontrado.' }
    }

    const isSuperAdmin = isPlatformSuperAdmin(user.email, profile)

    // 2. Si es Super Admin de plataforma, tiene acceso a cualquier empresa solicitada o a la master
    if (isSuperAdmin) {
      const targetId = requestedCompanyId || profile.default_company_id || PRINCIPAL_COMPANY_ID
      const result: ServerTenantAuthResult = {
        authorized: true,
        user,
        profile,
        effectiveCompanyId: targetId,
        isSuperAdmin: true,
        isOwner: true,
        role: profile.role || 'admin',
      }
      serverAuthCache.set(cacheKey, { result, expiresAt: Date.now() + AUTH_CACHE_TTL_MS })
      return result
    }

    // 3. Validar empresas a las que este usuario tiene acceso explícito
    const accesses = accessRes.data || []
    const allowedCompanyIds = new Set<string>()
    // SEC-006: default_company_id SOLO cuenta si tiene fila de acceso
    // ACTIVA (accessRes ya viene filtrada por active = true). Antes el
    // default se añadía sin condiciones y la revocación no era efectiva.
    if (
      profile.default_company_id &&
      accesses.some((a) => a.company_id === profile.default_company_id)
    ) {
      allowedCompanyIds.add(profile.default_company_id)
    }
    accesses.forEach((a) => {
      if (a.company_id) allowedCompanyIds.add(a.company_id)
    })

    // Si el usuario intentó forzar un companyId ajeno
    if (requestedCompanyId) {
      if (!allowedCompanyIds.has(requestedCompanyId)) {
        console.warn(
          `[SEGURIDAD - BOLA/IDOR DETECTADO] Usuario ${user.id} (${user.email}) intentó acceder a la empresa no autorizada ${requestedCompanyId}`
        )
        return {
          authorized: false,
          error: 'Acceso denegado: No tienes permisos para operar sobre la empresa indicada.',
        }
      }
      const isOwner = Boolean(accesses.find((a) => a.company_id === requestedCompanyId)?.is_owner)
      const result: ServerTenantAuthResult = {
        authorized: true,
        user,
        profile,
        effectiveCompanyId: requestedCompanyId,
        isSuperAdmin: false,
        isOwner,
        role: profile.role,
      }
      serverAuthCache.set(cacheKey, { result, expiresAt: Date.now() + AUTH_CACHE_TTL_MS })
      return result
    }

    // Si no especificó empresa, usar su default_company_id o la primera autorizada
    const resolvedCompanyId = profile.default_company_id || Array.from(allowedCompanyIds)[0]
    if (!resolvedCompanyId) {
      return {
        authorized: false,
        error: 'Tu cuenta no tiene una empresa asignada activa en el sistema.',
      }
    }

    const isOwner = Boolean(accesses.find((a) => a.company_id === resolvedCompanyId)?.is_owner)

    const result: ServerTenantAuthResult = {
      authorized: true,
      user,
      profile,
      effectiveCompanyId: resolvedCompanyId,
      isSuperAdmin: false,
      isOwner,
      role: profile.role,
    }
    serverAuthCache.set(cacheKey, { result, expiresAt: Date.now() + AUTH_CACHE_TTL_MS })
    return result
  } catch (err: any) {
    console.error('Error en verifyServerTenantAccess:', err)
    return { authorized: false, error: err.message || 'Error de verificación de seguridad en servidor' }
  }
}

// Guardián reutilizable P0 (dic-2026): exige sesión + tenant + rol.
// Toda Server Action que muta o lee datos de una empresa debe llamarlo
// al inicio y usar auth.companyId en lugar del companyId del cliente.
export type AllowedRole = 'admin' | 'manager' | 'employee'

export async function requireTenantRole(
  allowedRoles: AllowedRole[],
  requestedCompanyId?: string | null,
) {
  const auth = await verifyServerTenantAccess(requestedCompanyId)
  if (!auth.authorized || !auth.effectiveCompanyId || !auth.user) {
    throw new Error(auth.error || 'No autorizado: inicia sesión nuevamente.')
  }
  const currentRole = (auth.role || '') as AllowedRole
  if (!auth.isSuperAdmin && !allowedRoles.includes(currentRole)) {
    throw new Error('Permisos insuficientes para realizar esta operación.')
  }
  return {
    user: auth.user,
    profile: auth.profile,
    companyId: auth.effectiveCompanyId,
    role: currentRole,
    isSuperAdmin: Boolean(auth.isSuperAdmin),
  }
}

/**
 * Filtro PostgREST NULL-consciente para la empresa dada.
 * Devuelve `company_id.eq.<id>,company_id.is.null` solo cuando la empresa
 * es la principal (sus registros legacy tienen company_id NULL); en otro
 * caso devuelve null y el llamador debe usar `.eq('company_id', id)`.
 * SOLO para Server Actions — NUNCA importar serverAuth en cliente.
 */
export function companyScopeOr(companyId: string): string | null {
  if (companyId === PRINCIPAL_COMPANY_ID) {
    return `company_id.eq.${companyId},company_id.is.null`
  }
  return null
}
