'use server'

import { getAdminClient } from '@/lib/supabase/admin'
import { createExpenseRecord } from '@/actions/sales'
import { verifyServerTenantAccess, requireTenantRole, companyScopeOr, PRINCIPAL_COMPANY_ID } from '@/lib/serverAuth'

export type PayableCategory = 'supplier' | 'loan' | 'credit_card' | 'service' | 'other'
export type PayableStatus = 'pending' | 'partial' | 'paid' | 'cancelled'

export interface PayableItem {
  id: string
  company_id: string
  store_id?: string | null
  supplier_id?: string | null
  category: PayableCategory
  creditor_name: string
  concept: string
  total_amount: number
  pending_amount: number
  due_date: string | null
  reference_number?: string | null
  status: PayableStatus
  payment_method?: string | null
  notes?: string | null
  created_at: string
  updated_at?: string
}

export interface CreatePayableInput {
  companyId?: string | null
  storeId?: string | null
  supplierId?: string | null
  category: PayableCategory
  creditorName: string
  concept: string
  totalAmount: number
  pendingAmount?: number
  dueDate?: string | null
  referenceNumber?: string | null
  paymentMethod?: string
  notes?: string | null
}

export async function createPayableAction(params: CreatePayableInput) {
  try {
    const auth = await verifyServerTenantAccess(params.companyId)
    if (!auth.authorized || !auth.effectiveCompanyId) {
      return { success: false, error: auth.error || 'No autorizado para operar en esta empresa' }
    }
    const companyId = auth.effectiveCompanyId
    const admin = getAdminClient()

    const total = Number(params.totalAmount) || 0
    if (total <= 0) {
      return { success: false, error: 'El monto total debe ser mayor a 0' }
    }

    const creditor = (params.creditorName || '').trim()
    if (!creditor) {
      return { success: false, error: 'Indica el nombre del acreedor, suplidor o entidad' }
    }

    const concept = (params.concept || '').trim()
    if (!concept) {
      return { success: false, error: 'Indica el concepto o detalle de la cuenta por pagar' }
    }

    const pending = params.pendingAmount !== undefined ? Math.max(0, Number(params.pendingAmount)) : total

    // 1. Intento de inserción en tabla formal accounts_payable
    try {
      const { data: row, error: tableErr } = await admin
        .from('accounts_payable')
        .insert({
          company_id: companyId,
          store_id: params.storeId || null,
          supplier_id: params.supplierId || null,
          category: params.category || 'other',
          creditor_name: creditor,
          concept,
          total_amount: total,
          pending_amount: pending,
          due_date: params.dueDate ? params.dueDate.split('T')[0] : null,
          reference_number: params.referenceNumber?.trim() || null,
          status: pending === 0 ? 'paid' : pending < total ? 'partial' : 'pending',
          payment_method: params.paymentMethod || 'transferencia',
          notes: params.notes?.trim() || null,
          created_by: auth.user.id,
        })
        .select()
        .single()

      if (!tableErr && row) {
        return { success: true, payable: row as PayableItem }
      }
    } catch {
      // Ignorar y pasar a fallback
    }

    // 2. Fallback resiliente usando expenses con etiqueta estructurada
    const tag = `[CUENTA_POR_PAGAR:cat=${params.category}:cred=${creditor}:tot=${total}:pend=${pending}:due=${params.dueDate || ''}:ref=${params.referenceNumber || ''}]`
    const { data: expRow, error: expErr } = await admin
      .from('expenses')
      .insert({
        company_id: companyId,
        store_id: params.storeId || 'c0000000-0000-0000-0000-000000000001',
        category: `Deuda: ${params.category}`,
        concept: `[Por Pagar] ${creditor} - ${concept}`,
        amount: 0, // 0 en expenses para no alterar balance hasta que se abone
        payment_method: params.paymentMethod || 'transferencia',
        beneficiary: creditor,
        reference: params.referenceNumber || null,
        notes: [params.notes, tag].filter(Boolean).join(' · '),
        created_by: auth.user.id,
      })
      .select()
      .single()

    if (expErr || !expRow) {
      return { success: false, error: expErr?.message || 'Error al guardar la cuenta por pagar' }
    }

    return {
      success: true,
      payable: {
        id: expRow.id,
        company_id: companyId,
        category: params.category,
        creditor_name: creditor,
        concept,
        total_amount: total,
        pending_amount: pending,
        due_date: params.dueDate || null,
        reference_number: params.referenceNumber || null,
        status: pending === 0 ? 'paid' : 'pending',
        created_at: expRow.created_at,
      } as PayableItem,
    }
  } catch (err: any) {
    console.error('Error en createPayableAction:', err)
    return { success: false, error: err?.message || 'Error inesperado' }
  }
}

export async function fetchPayablesAction(companyId?: string) {
  try {
    const auth = await verifyServerTenantAccess(companyId)
    if (!auth.authorized || !auth.effectiveCompanyId) {
      return { success: false, error: auth.error || 'No autorizado', payables: [] }
    }
    const targetComp = auth.effectiveCompanyId
    const admin = getAdminClient()

    // 1. Intentar leer de accounts_payable
    try {
      const { data, error } = await admin
        .from('accounts_payable')
        .select('*')
        .eq('company_id', targetComp)
        .order('created_at', { ascending: false })

      if (!error && data) {
        return { success: true, payables: data as PayableItem[] }
      }
    } catch {
      // Ignorar si aún no existe tabla
    }

    // 2. Fallback de lectura desde expenses
    // A-05: este fallback ES el camino en vivo (accounts_payable no existe
    // en producción, error 42P01) y debe acotarse a la empresa como la vía
    // principal (companyScopeOr: is.null solo para la principal).
    const expScope = companyScopeOr(targetComp)
    let expQuery = admin
      .from('expenses')
      .select('*')
      .ilike('notes', '%[CUENTA_POR_PAGAR%')
    expQuery = expScope ? expQuery.or(expScope) : expQuery.eq('company_id', targetComp)
    const { data: expList } = await expQuery.order('created_at', { ascending: false })

    const list: PayableItem[] = []
    for (const e of expList || []) {
      const match = e.notes?.match(
        /\[CUENTA_POR_PAGAR:cat=([^:]+):cred=([^:]+):tot=([\d.]+):pend=([\d.]+):due=([^:]*):ref=([^\]]*)\]/,
      )
      if (match) {
        const cat = match[1] as PayableCategory
        const cred = match[2]
        const tot = Number(match[3]) || 0
        const pend = Number(match[4]) || 0
        const due = match[5] || null
        const ref = match[6] || null

        list.push({
          id: e.id,
          company_id: e.company_id,
          store_id: e.store_id,
          category: cat,
          creditor_name: cred || e.beneficiary || 'Acreedor',
          concept: e.concept.replace(/^\[Por Pagar\]\s*/i, ''),
          total_amount: tot,
          pending_amount: pend,
          due_date: due,
          reference_number: ref || e.reference,
          status: pend <= 0 ? 'paid' : pend < tot ? 'partial' : 'pending',
          notes: e.notes,
          created_at: e.created_at,
        })
      }
    }

    return { success: true, payables: list }
  } catch (err: any) {
    console.error('Error fetching payables:', err)
    return { success: false, error: err?.message || 'Error al obtener cuentas por pagar', payables: [] }
  }
}

export interface ApplyPayablePaymentInput {
  payableId: string
  amount: number
  paymentMethod: string
  registerExpense?: boolean
  notes?: string | null
  reference?: string | null
  storeId?: string | null
  companyId?: string | null
}

export async function applyPayablePaymentAction(params: ApplyPayablePaymentInput) {
  try {
    const auth = await verifyServerTenantAccess(params.companyId)
    if (!auth.authorized || !auth.effectiveCompanyId) {
      return { success: false, error: auth.error || 'No autorizado' }
    }

    const admin = getAdminClient()
    const monto = Number(params.amount) || 0
    if (monto <= 0) {
      return { success: false, error: 'El monto a abonar debe ser mayor a 0' }
    }

    // 1. Intentar actualizar en accounts_payable
    try {
      let q = admin
        .from('accounts_payable')
        .select('*')
        .eq('id', params.payableId)

      if (!auth.isSuperAdmin) {
        q = q.eq('company_id', auth.effectiveCompanyId)
      }

      const { data: payable, error: fetchErr } = await q.maybeSingle()

      if (!fetchErr && payable) {
        const saldoActual = Number(payable.pending_amount)
        const nuevoSaldo = Math.max(0, saldoActual - monto)
        const nuevoEstado = nuevoSaldo === 0 ? 'paid' : 'partial'

        const { error: updErr } = await admin
          .from('accounts_payable')
          .update({
            pending_amount: nuevoSaldo,
            status: nuevoEstado,
            updated_at: new Date().toISOString(),
          })
          .eq('id', payable.id)

        if (updErr) return { success: false, error: updErr.message }

        // Registrar abono en payable_payments si existe
        try {
          await admin.from('payable_payments').insert({
            payable_id: payable.id,
            amount: monto,
            payment_method: params.paymentMethod || 'efectivo',
            reference: params.reference?.trim() || null,
            notes: params.notes?.trim() || 'Abono a cuenta por pagar',
            created_by: auth.user.id,
          })
        } catch {
          // Ignorar si la tabla no está creada
        }

        // Si se solicitó registrar como gasto operativo en la caja del negocio:
        if (params.registerExpense) {
          const storeId = params.storeId || payable.store_id
          if (storeId) {
            await createExpenseRecord({
              storeId,
              companyId: auth.effectiveCompanyId,
              concept: `Pago a deuda [${payable.category}]: ${payable.creditor_name} (${payable.concept})`,
              category: payable.category === 'supplier' ? 'Mercancía / Inventario' : 'Otro Gasto General',
              amount: monto,
              paymentMethod: params.paymentMethod || 'efectivo',
              beneficiary: payable.creditor_name,
              reference: params.reference || null,
              notes: params.notes || null,
            })
          }
        }

        return {
          success: true,
          nuevoSaldo,
          nuevoEstado,
        }
      }
    } catch {
      // Pasar a fallback
    }

    // 2. Fallback con expenses
    let qExp = admin.from('expenses').select('*').eq('id', params.payableId)
    if (!auth.isSuperAdmin) {
      qExp = qExp.eq('company_id', auth.effectiveCompanyId)
    }
    const { data: expRow } = await qExp.maybeSingle()
    if (expRow) {
      const match = expRow.notes?.match(
        /\[CUENTA_POR_PAGAR:cat=([^:]+):cred=([^:]+):tot=([\d.]+):pend=([\d.]+):due=([^:]*):ref=([^\]]*)\]/,
      )
      if (match) {
        const cat = match[1]
        const cred = match[2]
        const tot = Number(match[3]) || 0
        const pend = Number(match[4]) || 0
        const due = match[5]
        const ref = match[6]

        const nuevoSaldo = Math.max(0, pend - monto)
        const newTag = `[CUENTA_POR_PAGAR:cat=${cat}:cred=${cred}:tot=${tot}:pend=${nuevoSaldo}:due=${due}:ref=${ref}]`
        const cleanNotes = (expRow.notes || '').replace(/\[CUENTA_POR_PAGAR:[^\]]+\]/g, '').trim()

        await admin
          .from('expenses')
          .update({
            notes: [cleanNotes, newTag, `Abono de RD$${monto} el ${new Date().toLocaleDateString('es-DO')}`]
              .filter(Boolean)
              .join(' · '),
          })
          .eq('id', expRow.id)

        if (params.registerExpense && expRow.store_id) {
          await createExpenseRecord({
            storeId: expRow.store_id,
            companyId: expRow.company_id,
            concept: `Pago a deuda: ${cred}`,
            category: 'Otro Gasto General',
            amount: monto,
            paymentMethod: params.paymentMethod || 'efectivo',
            beneficiary: cred,
          })
        }

        return { success: true, nuevoSaldo }
      }
    }

    return { success: false, error: 'Cuenta por pagar no encontrada' }
  } catch (err: any) {
    console.error('Error aplicando abono a cuenta por pagar:', err)
    return { success: false, error: err?.message || 'Error inesperado' }
  }
}

export interface UpdatePayableInput {
  id: string
  creditorName: string
  concept: string
  category: PayableCategory
  totalAmount: number
  pendingAmount: number
  dueDate?: string | null
  referenceNumber?: string | null
  notes?: string | null
}

export async function updatePayableAction(params: UpdatePayableInput) {
  try {
    const admin = getAdminClient()
    const total = Number(params.totalAmount) || 0
    const pending = Number(params.pendingAmount) || 0

    if (total <= 0) return { success: false, error: 'El monto total debe ser mayor a 0' }
    if (!params.creditorName.trim()) return { success: false, error: 'El acreedor es obligatorio' }
    if (!params.concept.trim()) return { success: false, error: 'El concepto es obligatorio' }

    // C-06: la empresa del registro manda. Cualquier rol del tenant puede
    // actualizar sus propias cuentas por pagar, pero nunca las de otra
    // empresa. `undefined` = registro no encontrado en ninguna tabla.
    let recordCompanyId: string | null | undefined
    try {
      const { data: payable } = await admin
        .from('accounts_payable')
        .select('company_id')
        .eq('id', params.id)
        .maybeSingle()
      recordCompanyId = payable ? payable.company_id ?? null : undefined
    } catch {
      // Ignorar si no existe tabla
    }
    if (recordCompanyId === undefined) {
      try {
        const { data: expRow } = await admin
          .from('expenses')
          .select('company_id')
          .eq('id', params.id)
          .maybeSingle()
        recordCompanyId = expRow ? expRow.company_id ?? null : undefined
      } catch {
        // Ignorar si no existe tabla
      }
    }
    // C-06 resto: NULL legacy = empresa principal (solo su personal o
    // super-admin pasa); sin registro, el guard de sesión+rol sigue
    // corriendo aunque la operación sea no-op.
    const auth =
      recordCompanyId === undefined
        ? await requireTenantRole(['admin', 'manager', 'employee'])
        : await requireTenantRole(['admin', 'manager', 'employee'], recordCompanyId ?? PRINCIPAL_COMPANY_ID)

    // 1. Intentar actualizar en accounts_payable. Con .select('id') el
    // resultado trae las filas casadas: 0 filas = la cuenta vive en
    // expenses como fallback (accounts_payable no existe en producción)
    // y hay que actualizar el tag ahí. Sin .select no hay forma de
    // saberlo: un update de 0 filas no devuelve error en PostgREST.
    try {
      let upd = admin
        .from('accounts_payable')
        .update({
          creditor_name: params.creditorName.trim(),
          concept: params.concept.trim(),
          category: params.category,
          total_amount: total,
          pending_amount: pending,
          due_date: params.dueDate ? params.dueDate.split('T')[0] : null,
          reference_number: params.referenceNumber?.trim() || null,
          notes: params.notes?.trim() || null,
          status: pending === 0 ? 'paid' : pending < total ? 'partial' : 'pending',
          updated_at: new Date().toISOString(),
        })
        .eq('id', params.id)
      // C-06 resto: el filtro sigue a la empresa efectiva del guard;
      // companyScopeOr incluye is.null solo para la principal, así que un
      // registro legacy NULL queda acotado a su empresa.
      const scope = companyScopeOr(auth.companyId)
      if (scope) {
        upd = upd.or(scope)
      } else {
        upd = upd.eq('company_id', auth.companyId)
      }

      const { data: updated, error } = await upd.select('id')
      if (!error && updated && updated.length > 0) return { success: true }
    } catch {
      // Ignorar si no existe tabla: caer al fallback en expenses
    }

    // 2. Fallback: la fila vive en expenses con el tag
    // [CUENTA_POR_PAGAR:cat=...:cred=...:tot=...:pend=...:due=...:ref=...]
    // (mismo formato que createPayableAction y applyPayablePaymentAction).
    // Se actualizan concepto, beneficiario, categoría, referencia y el tag
    // con los valores nuevos. `amount` se deja en 0 a propósito, como en
    // la creación: la fila es el registro de la deuda, no un gasto; poner
    // el total ahí alteraría los balances.
    try {
      let qExp = admin.from('expenses').select('*').eq('id', params.id)
      if (!auth.isSuperAdmin) {
        qExp = qExp.eq('company_id', auth.companyId)
      }
      const { data: expRow } = await qExp.maybeSingle()
      if (expRow && expRow.notes?.includes('[CUENTA_POR_PAGAR:')) {
        const creditor = params.creditorName.trim()
        const concept = params.concept.trim()
        const due = params.dueDate ? params.dueDate.split('T')[0] : ''
        const ref = params.referenceNumber?.trim() || ''
        const newTag = `[CUENTA_POR_PAGAR:cat=${params.category}:cred=${creditor}:tot=${total}:pend=${pending}:due=${due}:ref=${ref}]`
        const userNotes = (params.notes || '').replace(/\[CUENTA_POR_PAGAR:[^\]]+\]/g, '').trim()
          || (expRow.notes || '').replace(/\[CUENTA_POR_PAGAR:[^\]]+\]/g, '').trim()
        const { error: expErr } = await admin
          .from('expenses')
          .update({
            concept: `[Por Pagar] ${creditor} - ${concept}`,
            category: `Deuda: ${params.category}`,
            beneficiary: creditor,
            reference: ref || null,
            notes: [userNotes, newTag].filter(Boolean).join(' · '),
          })
          .eq('id', expRow.id)
        if (!expErr) return { success: true }
      }
    } catch {
      // Ignorar y devolver no encontrada
    }

    return { success: false, error: 'Cuenta por pagar no encontrada' }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al actualizar cuenta por pagar' }
  }
}

export async function deletePayableAction(id: string) {
  try {
    const admin = getAdminClient()

    // C-06: la empresa del registro manda (mismo criterio que en
    // updatePayableAction). `undefined` = registro no encontrado en
    // ninguna tabla; en ese caso los borrados son no-op, como antes,
    // pero el guard de sesión+rol sí corre.
    let recordCompanyId: string | null | undefined
    try {
      const { data: payable } = await admin
        .from('accounts_payable')
        .select('company_id')
        .eq('id', id)
        .maybeSingle()
      recordCompanyId = payable ? payable.company_id ?? null : undefined
    } catch {
      // Ignorar si no existe tabla
    }
    if (recordCompanyId === undefined) {
      try {
        const { data: expRow } = await admin
          .from('expenses')
          .select('company_id')
          .eq('id', id)
          .maybeSingle()
        recordCompanyId = expRow ? expRow.company_id ?? null : undefined
      } catch {
        // Ignorar si no existe tabla
      }
    }
    // C-06 resto: NULL legacy = empresa principal (solo su personal o
    // super-admin pasa); sin registro, el guard de sesión+rol sigue
    // corriendo aunque la operación sea no-op.
    const auth =
      recordCompanyId === undefined
        ? await requireTenantRole(['admin', 'manager', 'employee'])
        : await requireTenantRole(['admin', 'manager', 'employee'], recordCompanyId ?? PRINCIPAL_COMPANY_ID)

    // Borrar en AMBAS tablas: la fila vive en una sola (accounts_payable
    // si la tabla existe, expenses como fallback si no), pero un delete de
    // 0 filas no es error en PostgREST, así que el early return de antes
    // devolvía success:true sin borrar la fila fallback. Ahora los dos
    // borrados corren siempre. El borrado de payable_payments va en su
    // propio try: si esa tabla no existe, su error no debe saltarse el
    // borrado formal (antes lo hacía).
    try {
      try {
        await admin.from('payable_payments').delete().eq('payable_id', id)
      } catch {
        // Ignorar si no existe tabla
      }
      let del = admin.from('accounts_payable').delete().eq('id', id)
      const delScope = companyScopeOr(auth.companyId)
      if (delScope) {
        del = del.or(delScope)
      } else {
        del = del.eq('company_id', auth.companyId)
      }
      await del
    } catch {
      // Ignorar si no existe tabla
    }

    try {
      let delExp = admin.from('expenses').delete().eq('id', id)
      const delExpScope = companyScopeOr(auth.companyId)
      if (delExpScope) {
        delExp = delExp.or(delExpScope)
      } else {
        delExp = delExp.eq('company_id', auth.companyId)
      }
      await delExp
    } catch {}

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al eliminar cuenta por pagar' }
  }
}
