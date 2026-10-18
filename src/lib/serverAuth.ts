import { getAdminClient } from '@/lib/supabase/admin'
import { createSupabaseServer } from '@/lib/supabase/server'
import type { Profile } from '@/lib/types'
import type { User } from '@supabase/supabase-js'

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

    const admin = getAdminClient()

    // 1. Obtener perfil del usuario
    const { data: profile, error: profErr } = await admin
      .from('profiles')
      .select('id, email, full_name, role, active, default_company_id, is_super_admin')
      .eq('id', user.id)
      .maybeSingle()

    if (profErr || !profile || !profile.active) {
      return { authorized: false, error: 'Acceso denegado: Perfil de usuario inactivo o no encontrado.' }
    }

    const isSuperAdmin = Boolean(
      profile.is_super_admin ||
      user.email === 'admin@infinitesmells.com' ||
      user.email === 'jordanyjames623@gmail.com'
    )

    // 2. Si es Super Admin de plataforma, tiene acceso a cualquier empresa solicitada o a la master
    if (isSuperAdmin) {
      const targetId = requestedCompanyId || profile.default_company_id || 'c0000000-0000-0000-0000-000000000001'
      return {
        authorized: true,
        user,
        profile,
        effectiveCompanyId: targetId,
        isSuperAdmin: true,
        isOwner: true,
        role: profile.role || 'admin',
      }
    }

    // 3. Obtener todas las empresas a las que este usuario tiene acceso explícito
    const { data: accesses } = await admin
      .from('user_company_access')
      .select('company_id, is_owner, active')
      .eq('user_id', user.id)
      .eq('active', true)

    const allowedCompanyIds = new Set<string>()
    if (profile.default_company_id) {
      allowedCompanyIds.add(profile.default_company_id)
    }
    ;(accesses || []).forEach((a) => {
      if (a.company_id) allowedCompanyIds.add(a.company_id)
    })

    // Si el usuario intentó forzar un companyId ajeno
    if (requestedCompanyId) {
      if (!allowedCompanyIds.has(requestedCompanyId)) {
        console.warn(`[SEGURIDAD - BOLA/IDOR DETECTADO] Usuario ${user.id} (${user.email}) intentó acceder a la empresa no autorizada ${requestedCompanyId}`)
        return {
          authorized: false,
          error: 'Acceso denegado: No tienes permisos para operar sobre la empresa indicada.',
        }
      }
      const isOwner = Boolean(accesses?.find((a) => a.company_id === requestedCompanyId)?.is_owner)
      return {
        authorized: true,
        user,
        profile,
        effectiveCompanyId: requestedCompanyId,
        isSuperAdmin: false,
        isOwner,
        role: profile.role,
      }
    }

    // Si no especificó empresa, usar su default_company_id o la primera autorizada
    const resolvedCompanyId = profile.default_company_id || Array.from(allowedCompanyIds)[0]
    if (!resolvedCompanyId) {
      return {
        authorized: false,
        error: 'Tu cuenta no tiene una empresa asignada activa en el sistema.',
      }
    }

    const isOwner = Boolean(accesses?.find((a) => a.company_id === resolvedCompanyId)?.is_owner)

    return {
      authorized: true,
      user,
      profile,
      effectiveCompanyId: resolvedCompanyId,
      isSuperAdmin: false,
      isOwner,
      role: profile.role,
    }
  } catch (err: any) {
    console.error('Error en verifyServerTenantAccess:', err)
    return { authorized: false, error: err.message || 'Error de verificación de seguridad en servidor' }
  }
}
