'use server'

import { getAdminClient } from '@/lib/supabase/admin'
import { createSupabaseServer } from '@/lib/supabase/server'
import { createClient } from '@supabase/supabase-js'

import type { BankAccount } from '@/lib/types'

export interface SaveSettingsInput {
  companyId?: string
  businessName: string
  whatsappNumber: string
  shippingFeeDelivery: number
  shippingFeeSfm?: number
  shippingFeeOtherCity: number
  logoUrl?: string
  slogan?: string
  instagramUrl?: string
  tiktokUrl?: string
  facebookUrl?: string
  bankAccounts?: BankAccount[]
}

/**
 * Guarda los ajustes de la tienda online, marca, redes sociales, tarifas de envío y cuentas bancarias.
 */
export async function saveSettingsAction(params: SaveSettingsInput) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) {
      return { success: false, error: 'No autorizado' }
    }

    const admin = getAdminClient()

    let targetCompanyId = params.companyId
    if (!targetCompanyId) {
      const { data: prof } = await admin
        .from('profiles')
        .select('default_company_id, is_super_admin')
        .eq('id', user.id)
        .maybeSingle()
      targetCompanyId = prof?.default_company_id || 'c0000000-0000-0000-0000-000000000001'
    }

    const deliveryFee = Math.max(0, Number(params.shippingFeeDelivery) || 0)
    const sfmFee = Math.max(0, Number(params.shippingFeeSfm) || 0)
    const otherCityFee = Math.max(0, Number(params.shippingFeeOtherCity) || 0)

    const cleanBankAccounts: BankAccount[] = (params.bankAccounts || [])
      .map((acc, idx) => ({
        id: acc.id || `bank-${idx}-${Date.now()}`,
        bank: (acc.bank || '').trim(),
        type: (acc.type || 'Cta. Ahorros').trim(),
        account: (acc.account || '').trim(),
        holder: (acc.holder || '').trim(),
        cedula: (acc.cedula || '').trim(),
      }))
      .filter((acc) => acc.bank && acc.account)

    if (targetCompanyId) {
      const { data: comp } = await admin
        .from('companies')
        .select('settings')
        .eq('id', targetCompanyId)
        .maybeSingle()

      const prevSettings = (comp?.settings as Record<string, any>) || {}
      const updatedSettings = {
        ...prevSettings,
        business_name: params.businessName.trim() || 'Infinite Smells',
        whatsapp_number: params.whatsappNumber.trim(),
        shipping_fee: deliveryFee,
        shipping_fee_delivery: deliveryFee,
        shipping_fee_sfm: sfmFee,
        shipping_fee_other_city: otherCityFee,
        logo_url: params.logoUrl?.trim() || '',
        catalog_slogan: params.slogan?.trim() || '',
        instagram_url: params.instagramUrl?.trim() || '',
        tiktok_url: params.tiktokUrl?.trim() || '',
        facebook_url: params.facebookUrl?.trim() || '',
        bank_accounts: cleanBankAccounts,
      }

      await admin
        .from('companies')
        .update({
          name: params.businessName.trim() || undefined,
          logo_url: params.logoUrl?.trim() || null,
          settings: updatedSettings,
          updated_at: new Date().toISOString(),
        })
        .eq('id', targetCompanyId)
    }

    if (!targetCompanyId || targetCompanyId === 'c0000000-0000-0000-0000-000000000001') {
      const payload = [
        { key: 'business_name', value: params.businessName.trim() || 'Infinite Smells', is_public: true },
        { key: 'whatsapp_number', value: params.whatsappNumber.trim(), is_public: true },
        { key: 'shipping_fee', value: deliveryFee, is_public: true },
        { key: 'shipping_fee_delivery', value: deliveryFee, is_public: true },
        { key: 'shipping_fee_sfm', value: sfmFee, is_public: true },
        { key: 'shipping_fee_other_city', value: otherCityFee, is_public: true },
        { key: 'logo_url', value: params.logoUrl?.trim() || '', is_public: true },
        { key: 'catalog_slogan', value: params.slogan?.trim() || '', is_public: true },
        { key: 'instagram_url', value: params.instagramUrl?.trim() || '', is_public: true },
        { key: 'tiktok_url', value: params.tiktokUrl?.trim() || '', is_public: true },
        { key: 'facebook_url', value: params.facebookUrl?.trim() || '', is_public: true },
        { key: 'bank_accounts', value: cleanBankAccounts, is_public: true },
      ]

      let { error } = await admin.from('settings').upsert(payload, { onConflict: 'key' })
      if (error) {
        const userRes = await userClient.from('settings').upsert(payload, { onConflict: 'key' })
        error = userRes.error
      }

      if (error) {
        return { success: false, error: error.message }
      }
    }

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al guardar configuración' }
  }
}

export interface UpdateCompanyInput {
  companyId: string
  name: string
  legalName?: string
  rnc?: string
  phone?: string
  email?: string
  address?: string
  currency?: string
  taxPercentage?: number
}

/**
 * Actualiza los datos corporativos, legales y fiscales de la empresa.
 */
export async function updateCompanySettingsAction(params: UpdateCompanyInput) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) {
      return { success: false, error: 'No autorizado' }
    }

    const admin = getAdminClient()

    if (!params.companyId) {
      return { success: false, error: 'Identificador de empresa no válido' }
    }

    const updatePayload = {
      name: params.name.trim() || 'Infinite Smells',
      legal_name: params.legalName?.trim() || null,
      rnc: params.rnc?.trim() || null,
      phone: params.phone?.trim() || null,
      email: params.email?.trim() || null,
      address: params.address?.trim() || null,
      currency: params.currency?.trim() || 'DOP',
      tax_percentage: Number(params.taxPercentage ?? 18),
      updated_at: new Date().toISOString(),
    }

    let { error } = await admin.from('companies').update(updatePayload).eq('id', params.companyId)
    if (error) {
      const userRes = await userClient.from('companies').update(updatePayload).eq('id', params.companyId)
      error = userRes.error
    }

    if (error) {
      return { success: false, error: error.message }
    }

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al actualizar empresa' }
  }
}

export interface UpdateUserProfileInput {
  fullName: string
  currentPassword?: string
  newPassword?: string
}

/**
 * Actualiza el perfil del usuario actual (nombre y cambio de contraseña con verificación segura).
 */
export async function updateUserProfileSettingsAction(params: UpdateUserProfileInput) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user || !user.email) {
      return { success: false, error: 'No autorizado: Debes iniciar sesión' }
    }

    const admin = getAdminClient()

    // 1. Actualizar nombre en tabla profiles
    const cleanName = params.fullName.trim()
    if (cleanName) {
      await admin.from('profiles').update({ full_name: cleanName }).eq('id', user.id)
      await userClient.from('profiles').update({ full_name: cleanName }).eq('id', user.id)
    }

    // 2. Si solicitó cambio de contraseña de inicio de sesión
    if (params.newPassword && params.newPassword.trim()) {
      const newPass = params.newPassword.trim()
      if (newPass.length < 6) {
        return { success: false, error: 'La nueva contraseña debe tener al menos 6 caracteres' }
      }

      if (!params.currentPassword) {
        return { success: false, error: 'Debes ingresar tu contraseña actual para autorizar el cambio' }
      }

      // Validar contraseña actual con Supabase Auth
      const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
        auth: { persistSession: false },
      })

      const { error: verifyErr } = await anon.auth.signInWithPassword({
        email: user.email,
        password: params.currentPassword,
      })

      if (verifyErr) {
        return { success: false, error: 'La contraseña actual ingresada es incorrecta' }
      }

      // Actualizar contraseña de forma segura
      const { error: updateAuthErr } = await admin.auth.admin.updateUserById(user.id, {
        password: newPass,
      })

      if (updateAuthErr) {
        return { success: false, error: updateAuthErr.message }
      }
    }

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al actualizar perfil' }
  }
}

/**
 * Consulta el estado de la contraseña de peligro personalizada del usuario.
 */
export async function getUserDangerPinStatusAction() {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) {
      return { success: false, error: 'No autorizado', hasCustomPin: false }
    }

    const admin = getAdminClient()
    const { data } = await admin
      .from('settings')
      .select('value')
      .eq('key', `danger_pin_${user.id}`)
      .maybeSingle()

    const hasCustomPin = Boolean(data && data.value && String(data.value).trim())

    return { success: true, hasCustomPin }
  } catch (err: any) {
    return { success: false, error: err?.message, hasCustomPin: false }
  }
}

export interface SaveUserDangerPinInput {
  newPin: string
  authorizationPass: string
}

/**
 * Permite a cada usuario personalizar su propia contraseña para la Zona de Peligro ("Borrar Todo").
 * Para activarla o cambiarla, se verifica primero su contraseña actual (de login, clave maestra o PIN anterior).
 */
export async function saveUserDangerPinAction(params: SaveUserDangerPinInput) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user || !user.email) {
      return { success: false, error: 'No autorizado' }
    }

    const cleanPin = params.newPin.trim()
    if (!cleanPin || cleanPin.length < 4) {
      return { success: false, error: 'La clave de autorización debe tener al menos 4 caracteres' }
    }

    const authPass = params.authorizationPass.trim()
    if (!authPass) {
      return { success: false, error: 'Debes ingresar tu contraseña actual o clave maestra para autorizar este cambio' }
    }

    const admin = getAdminClient()

    // 1. Verificar si la clave ingresada es la clave maestra o el PIN personalizado anterior
    let isAuthorized = authPass === 'James161423'

    if (!isAuthorized) {
      const { data: currentPinData } = await admin
        .from('settings')
        .select('value')
        .eq('key', `danger_pin_${user.id}`)
        .maybeSingle()

      if (currentPinData && currentPinData.value && String(currentPinData.value).trim() === authPass) {
        isAuthorized = true
      }
    }

    // 2. Si no coincide con el PIN anterior, verificar contra su contraseña de inicio de sesión en Supabase Auth
    if (!isAuthorized) {
      const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
        auth: { persistSession: false },
      })

      const { data: authData, error: authErr } = await anon.auth.signInWithPassword({
        email: user.email,
        password: authPass,
      })

      if (!authErr && authData.user) {
        isAuthorized = true
      }
    }

    if (!isAuthorized) {
      return { success: false, error: 'Contraseña de autorización incorrecta. No se pudo guardar la nueva clave.' }
    }

    // 3. Guardar el PIN personalizado único para este usuario
    const pinPayload = {
      key: `danger_pin_${user.id}`,
      value: cleanPin,
      is_public: false,
    }

    let { error: saveErr } = await admin.from('settings').upsert(pinPayload, { onConflict: 'key' })
    if (saveErr) {
      const userRes = await userClient.from('settings').upsert(pinPayload, { onConflict: 'key' })
      saveErr = userRes.error
    }

    if (saveErr) {
      return { success: false, error: saveErr.message }
    }

    return {
      success: true,
      message: '¡Contraseña de autorización para Zona de Peligro actualizada exitosamente para tu usuario!',
    }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error inesperado al guardar clave de autorización' }
  }
}

/**
 * Borrado seguro y total de historial de ventas, pedidos, movimientos de caja
 * e inventario sin afectar catálogo de productos, existencias ni clientes.
 * Valida la clave personalizada de cada usuario, su contraseña de inicio de sesión o la clave maestra.
 */
export async function resetSalesAndHistoryAction(adminKey: string) {
  try {
    if (!adminKey || !adminKey.trim()) {
      return { success: false, error: 'Debes ingresar tu contraseña de autorización. Acción denegada.' }
    }

    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user || !user.email) {
      return { success: false, error: 'No autorizado: Debes iniciar sesión como administrador' }
    }

    const admin = getAdminClient()
    const enteredKey = adminKey.trim()

    // 1. Verificación de autorización por orden de prioridad:
    let isAuthorized = false

    // A. ¿Coincide con el PIN / Contraseña personalizada que este usuario configuró?
    const { data: customPinRow } = await admin
      .from('settings')
      .select('value')
      .eq('key', `danger_pin_${user.id}`)
      .maybeSingle()

    if (customPinRow && customPinRow.value && String(customPinRow.value).trim() === enteredKey) {
      isAuthorized = true
    }

    // B. ¿Coincide con la clave maestra del sistema?
    if (!isAuthorized && enteredKey === 'James161423') {
      isAuthorized = true
    }

    // C. Si no ha configurado clave o ingresó su contraseña de inicio de sesión:
    if (!isAuthorized) {
      const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
        auth: { persistSession: false },
      })

      const { data: authData, error: authErr } = await anon.auth.signInWithPassword({
        email: user.email,
        password: enteredKey,
      })

      if (!authErr && authData.user) {
        isAuthorized = true
      }
    }

    if (!isAuthorized) {
      return {
        success: false,
        error: 'Contraseña de autorización incorrecta. Puedes usar tu clave personalizada o tu contraseña de inicio de sesión.',
      }
    }

    // 2. Ejecutar RPC de base de datos si existe (sin retornar prematuramente para garantizar limpieza total)
    try {
      await admin.rpc('reset_sales_and_history', {
        admin_key: 'James161423',
      })
    } catch (rpcEx) {
      console.warn('Aviso llamando RPC reset_sales_and_history:', rpcEx)
    }

    // 3. Limpieza de turnos y movimientos de caja (Garantizada primero para liberar dependencias de caja)
    try {
      await admin.from('cash_movements').delete().not('id', 'is', null)
    } catch {}
    try {
      await admin.from('cash_movements').delete().gte('amount', 0)
    } catch {}
    try {
      await userClient.from('cash_movements').delete().not('id', 'is', null)
    } catch {}

    try {
      await admin.from('cash_shifts').delete().not('id', 'is', null)
    } catch {}
    try {
      await userClient.from('cash_shifts').delete().not('id', 'is', null)
    } catch {}

    // 4. Pagos de órdenes, recibos e historial de estados
    try {
      await admin.from('order_payments').delete().not('id', 'is', null)
    } catch {}
    try {
      await admin.from('receipts').delete().not('id', 'is', null)
    } catch {}
    try {
      await admin.from('order_status_history').delete().not('id', 'is', null)
    } catch {}

    // 5. Renglones de pedidos (order_items)
    try {
      await admin.from('order_items').delete().not('id', 'is', null)
    } catch {}

    // 6. Pedidos principales (orders)
    try {
      await admin.from('orders').delete().not('id', 'is', null)
    } catch {}
    try {
      await userClient.from('orders').delete().not('id', 'is', null)
    } catch {}

    // 7. Ventas y liquidaciones de colaboradores
    try {
      await admin.from('collaborator_payouts').delete().not('id', 'is', null)
    } catch {}
    try {
      await admin.from('collaborator_sales').delete().not('id', 'is', null)
    } catch {}

    // 8. Movimientos de inventario del historial (existencias actuales en inventory se preservan)
    try {
      await admin.from('inventory_movements').delete().not('id', 'is', null)
    } catch {}

    // 9. Gastos operativos registrados de prueba
    try {
      await admin.from('expenses').delete().not('id', 'is', null)
    } catch {}
    try {
      await userClient.from('expenses').delete().not('id', 'is', null)
    } catch {}

    return {
      success: true,
      message: 'Historial de ventas, pedidos, movimientos de caja y gastos eliminado permanentemente.',
    }
  } catch (err: any) {
    console.error('Error en resetSalesAndHistoryAction:', err)
    return { success: false, error: err?.message || 'Error al eliminar historial' }
  }
}

export interface TenantBranding {
  name: string
  logoUrl?: string | null
  slogan?: string | null
}

/**
 * Obtiene el branding (nombre, logo y eslogan) de una empresa específica o de la empresa principal.
 * Se utiliza para renderizar de forma aislada y dinámica el logo de cada tienda en el catálogo y navbar.
 */
export async function getTenantBrandingAction(
  slugOrId?: string
): Promise<{ success: boolean; data?: TenantBranding; error?: string }> {
  try {
    const { getPublicSettings } = await import('@/lib/data')
    const settings = await getPublicSettings(slugOrId)
    return {
      success: true,
      data: {
        name: settings.name,
        logoUrl: settings.logoUrl || null,
        slogan: settings.slogan || null,
      },
    }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al obtener branding' }
  }
}
