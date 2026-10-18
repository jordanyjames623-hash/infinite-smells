'use server'

import crypto from 'crypto'
import { getAdminClient } from '@/lib/supabase/admin'
import { verifyServerTenantAccess } from '@/lib/serverAuth'

export interface EnsureNextexIdResult {
  success: boolean
  error?: string
  customer?: {
    id: string
    name: string
    phone?: string | null
    nextex_id?: string | null
    nextex_api_key?: string | null
    nextex_key_prefix?: string | null
  }
}

/**
 * Asegura que un cliente tenga asignado su nextex_id y nextex_api_key.
 * Si no los tiene, calcula el siguiente número de la secuencia 'isNNNN'
 * y genera una api key con formato 'isx_...'.
 * 
 * Solo disponible para administradores y managers.
 */
export async function ensureNextexId(customerId: string): Promise<EnsureNextexIdResult> {
  try {
    if (!customerId) {
      return { success: false, error: 'ID de cliente requerido' }
    }

    // 1. Verificación de autorización de administrador
    const auth = await verifyServerTenantAccess()
    if (!auth.authorized) {
      return { success: false, error: auth.error || 'No autorizado' }
    }

    const role = auth.role || auth.profile?.role
    if (!auth.isSuperAdmin && role !== 'admin' && role !== 'manager') {
      return { success: false, error: 'Acceso restringido a administradores' }
    }

    const admin = getAdminClient()

    // 2. Consultar datos actuales del cliente
    const { data: customer, error: fetchErr } = await admin
      .from('customers')
      .select('id, name, phone, nextex_id, nextex_api_key, nextex_key_prefix')
      .eq('id', customerId)
      .maybeSingle()

    if (fetchErr || !customer) {
      return { success: false, error: 'Cliente no encontrado' }
    }

    // Si ya tiene tanto nextex_id como nextex_api_key, retornar sin cambios
    if (customer.nextex_id && customer.nextex_api_key) {
      return {
        success: true,
        customer,
      }
    }

    // 3. Determinar el siguiente nextex_id si no tiene
    let nextNextexId = customer.nextex_id
    if (!nextNextexId) {
      const { data: list, error: listErr } = await admin
        .from('customers')
        .select('nextex_id')
        .not('nextex_id', 'is', null)

      if (listErr) {
        return { success: false, error: `Error leyendo secuencia nextex: ${listErr.message}` }
      }

      let maxNum = 0
      for (const row of list ?? []) {
        if (row.nextex_id) {
          const m = String(row.nextex_id).trim().match(/^is(\d+)$/i)
          if (m) {
            const num = parseInt(m[1], 10)
            if (!isNaN(num) && num > maxNum) {
              maxNum = num
            }
          }
        }
      }

      const nextNum = maxNum + 1
      nextNextexId = `is${String(nextNum).padStart(4, '0')}`
    }

    // 4. Generar API Key y prefijo si no tiene
    let apiKey = customer.nextex_api_key
    let keyPrefix = customer.nextex_key_prefix

    if (!apiKey) {
      const randomHex = crypto.randomBytes(24).toString('hex')
      apiKey = `isx_${randomHex}`
      keyPrefix = apiKey.slice(0, 10)
    } else if (!keyPrefix) {
      keyPrefix = apiKey.slice(0, 10)
    }

    // 5. Guardar en la base de datos
    const updatePayload = {
      nextex_id: nextNextexId,
      nextex_api_key: apiKey,
      nextex_key_prefix: keyPrefix,
    }

    const { data: updated, error: updateErr } = await admin
      .from('customers')
      .update(updatePayload)
      .eq('id', customerId)
      .select('id, name, phone, nextex_id, nextex_api_key, nextex_key_prefix')
      .single()

    if (updateErr) {
      return { success: false, error: updateErr.message }
    }

    return {
      success: true,
      customer: updated,
    }
  } catch (err: any) {
    console.error('Error en ensureNextexId:', err)
    return { success: false, error: err?.message || 'Error inesperado al generar NexTex ID' }
  }
}
