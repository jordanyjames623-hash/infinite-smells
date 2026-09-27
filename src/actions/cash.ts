'use server'

import { getAdminClient } from '@/lib/supabase/admin'
import { createSupabaseServer } from '@/lib/supabase/server'

export interface OpenShiftInput {
  companyId?: string | null
  storeId: string
  initialCash: number
}

export async function openCashShiftAction(params: OpenShiftInput) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) {
      return { success: false, error: 'No autorizado: Debes iniciar sesión como personal' }
    }

    const admin = getAdminClient()

    const { data: profile } = await admin
      .from('profiles')
      .select('id, role, default_company_id, active')
      .eq('id', user.id)
      .maybeSingle()

    if (!profile || !profile.active) {
      return { success: false, error: 'Acceso denegado: Tu cuenta no tiene permisos activos' }
    }

    const effectiveCompanyId =
      params.companyId ||
      profile.default_company_id ||
      'c0000000-0000-0000-0000-000000000001'

    if (!params.storeId) {
      return { success: false, error: 'Selecciona una sucursal para abrir turno' }
    }

    const init = Number(params.initialCash) || 0

    // Verificar si ya existe un turno abierto en esta sucursal
    const { data: existing } = await admin
      .from('cash_shifts')
      .select('id')
      .eq('company_id', effectiveCompanyId)
      .eq('store_id', params.storeId)
      .eq('status', 'open')
      .limit(1)

    if (existing && existing.length > 0) {
      return { success: false, error: 'Ya existe un turno de caja abierto en esta sucursal' }
    }

    const { data: shift, error } = await admin
      .from('cash_shifts')
      .insert({
        company_id: effectiveCompanyId,
        store_id: params.storeId,
        user_id: user.id,
        initial_cash: init,
        expected_cash: init,
        status: 'open',
      })
      .select()
      .single()

    if (error) {
      console.error('Error abriendo turno de caja:', error)
      return { success: false, error: error.message }
    }

    return { success: true, shift }
  } catch (err: any) {
    console.error('Excepción en openCashShiftAction:', err)
    return { success: false, error: err?.message || 'Error inesperado al abrir turno' }
  }
}

export interface AddMovementInput {
  shiftId: string
  type: 'in' | 'out'
  amount: number
  reason: string
}

export async function addCashMovementAction(params: AddMovementInput) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) {
      return { success: false, error: 'No autorizado' }
    }

    const admin = getAdminClient()

    const amt = Number(params.amount) || 0
    if (amt <= 0) {
      return { success: false, error: 'El monto debe ser mayor a 0' }
    }

    const cleanReason = params.reason.trim()
    if (!cleanReason) {
      return { success: false, error: 'Debes especificar el motivo del movimiento' }
    }

    const { data: movement, error } = await admin
      .from('cash_movements')
      .insert({
        shift_id: params.shiftId,
        type: params.type,
        amount: amt,
        reason: cleanReason,
      })
      .select()
      .single()

    if (error) {
      return { success: false, error: error.message }
    }

    // Actualizar expected_cash en el turno
    const { data: shift } = await admin
      .from('cash_shifts')
      .select('expected_cash')
      .eq('id', params.shiftId)
      .single()

    if (shift) {
      const currentExpected = Number(shift.expected_cash || 0)
      const newExpected = currentExpected + (params.type === 'in' ? amt : -amt)
      await admin.from('cash_shifts').update({ expected_cash: newExpected }).eq('id', params.shiftId)
    }

    return { success: true, movement }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error inesperado al registrar movimiento' }
  }
}

export interface CloseShiftInput {
  shiftId: string
  actualCash: number
  calculatedExpected: number
  notes?: string | null
}

export async function closeCashShiftAction(params: CloseShiftInput) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) {
      return { success: false, error: 'No autorizado' }
    }

    const admin = getAdminClient()

    const actual = Number(params.actualCash) || 0
    const diff = actual - params.calculatedExpected

    const { data: shift, error } = await admin
      .from('cash_shifts')
      .update({
        actual_cash: actual,
        expected_cash: params.calculatedExpected,
        difference: diff,
        status: 'closed',
        closed_at: new Date().toISOString(),
        notes: params.notes?.trim() || null,
      })
      .eq('id', params.shiftId)
      .select()
      .single()

    if (error) {
      return { success: false, error: error.message }
    }

    return { success: true, shift, difference: diff }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error inesperado al cerrar caja' }
  }
}
