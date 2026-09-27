'use server'

import { getAdminClient } from '@/lib/supabase/admin'
import { createSupabaseServer } from '@/lib/supabase/server'

export interface SaveSettingsInput {
  businessName: string
  whatsappNumber: string
  shippingFeeDelivery: number
  shippingFeeSfm: number
  shippingFeeOtherCity: number
}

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

    const deliveryFee = Math.max(0, Number(params.shippingFeeDelivery) || 0)
    const sfmFee = Math.max(0, Number(params.shippingFeeSfm) || 0)
    const otherCityFee = Math.max(0, Number(params.shippingFeeOtherCity) || 0)

    const payload = [
      { key: 'business_name', value: params.businessName.trim() || 'Infinite Smells', is_public: true },
      { key: 'whatsapp_number', value: params.whatsappNumber.trim(), is_public: true },
      { key: 'shipping_fee', value: deliveryFee, is_public: true },
      { key: 'shipping_fee_delivery', value: deliveryFee, is_public: true },
      { key: 'shipping_fee_sfm', value: sfmFee, is_public: true },
      { key: 'shipping_fee_other_city', value: otherCityFee, is_public: true },
    ]

    const { error } = await admin.from('settings').upsert(payload)

    if (error) {
      return { success: false, error: error.message }
    }

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al guardar configuración' }
  }
}
