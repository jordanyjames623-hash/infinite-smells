'use server'

import { getAdminClient } from '@/lib/supabase/admin'
import { companyScopeOr, requireTenantRole } from '@/lib/serverAuth'
import type { Invoice, InvoiceData, InvoiceLine } from '@/lib/types'

export interface GetOrCreateInvoiceParams {
  movementId: string
  type: 'venta' | 'cotizacion'
  companyId?: string | null
  orderNumber?: number | string | null
}

function cleanMachineTags(notes?: string | null): string | null {
  if (!notes) return null
  return notes
    .replace(/\[COTIZACION:[^\]]+\]/g, '')
    .replace(/\[COTIZACIÓN\][^·]+/g, '')
    .replace(/\[VENTA_FLASH:[^\]]+\]/g, '')
    .replace(/\[VENTA_FLASH\][^·]+/g, '')
    .replace(/\[GASTO:[^\]]+\]/g, '')
    .replace(/^·\s*|\s*·$/g, '')
    .trim() || null
}

export async function getOrCreateInvoiceAction(params: GetOrCreateInvoiceParams): Promise<{
  success: boolean
  invoice?: Invoice
  error?: string
}> {
  try {
    // M-06(1): guard de rol + tenant. La factura nace de una venta/cotización
    // que puede generar cualquier personal activo (admin, manager o empleado),
    // así que el guard exige rol conocido, no solo sesión.
    const auth = await requireTenantRole(['admin', 'manager', 'employee'], params.companyId)
    const companyId = auth.companyId

    const admin = getAdminClient()

    // 1. Ejecutar en paralelo: verificar si ya existe, obtener datos de empresa y orden
    const [existingRes, compRes, orderRes, allInvsRes, topOrderRes] = await Promise.all([
      (async () => {
        try {
          return await admin
            .from('invoices')
            .select('*')
            .eq('company_id', companyId)
            .eq('movement_id', params.movementId)
            .eq('type', params.type)
            .maybeSingle()
        } catch {
          return { data: null, error: null }
        }
      })(),
      admin
        .from('companies')
        .select('id, name, logo_url, phone, address, rnc, settings, active_template_id')
        .eq('id', companyId)
        .maybeSingle(),
      (async () => {
        try {
          // M-06(1): la orden de origen debe pertenecer a la empresa efectiva.
          const scope = companyScopeOr(companyId)
          let q = admin
            .from('orders')
            .select(
              'id, order_number, customer_name, customer_phone, subtotal, discount_amount, total, payment_method, notes, created_at, order_items(id, product_name, sku, quantity, unit_price)',
            )
            .eq('id', params.movementId)
          if (scope) q = q.or(scope)
          else q = q.eq('company_id', companyId)
          return await q.maybeSingle()
        } catch {
          return { data: null, error: null }
        }
      })(),
      (async () => {
        try {
          return await admin
            .from('invoices')
            .select('number')
            .eq('company_id', companyId)
            .eq('type', params.type)
        } catch {
          return { data: null, error: null }
        }
      })(),
      (async () => {
        try {
          return await admin
            .from('orders')
            .select('order_number')
            .eq('company_id', companyId)
            .order('order_number', { ascending: false })
            .limit(1)
            .maybeSingle()
        } catch {
          return { data: null, error: null }
        }
      })(),
    ])

    const order = orderRes?.data
    const ordNum = Number(params.orderNumber || order?.order_number || 0)

    if (existingRes?.data) {
      const existingInv = existingRes.data as Invoice
      // Auto-sanar números anómalos reiniciados (< 18) en facturas de venta cuando la orden era >= 18
      if (params.type === 'venta' && ordNum >= 18) {
        const match = existingInv.number.match(/\d+$/)
        const currentInvSeq = match ? parseInt(match[0], 10) : 0
        if (currentInvSeq < 18) {
          const healedNumber = `VTA-${String(ordNum).padStart(6, '0')}`
          try {
            await admin
              .from('invoices')
              .update({ number: healedNumber })
              .eq('id', existingInv.id)
            existingInv.number = healedNumber
          } catch (healErr) {
            console.warn('Aviso auto-sanando factura previa:', healErr)
          }
        }
      }
      return { success: true, invoice: existingInv }
    }

    // M-06(1): sin orden de origen no hay factura. La factura solo se genera
    // desde una orden existente en BD (los datos vienen de orders/order_items,
    // nunca de datos en memoria enviados por el cliente).
    if (!order) {
      return { success: false, error: 'Orden no encontrada: no se puede generar la factura sin la orden de origen' }
    }

    const comp = compRes?.data
    let activeTemplateLogo: string | null = null

    // Si la empresa tiene active_template_id, consultar plantilla
    if (comp?.active_template_id) {
      try {
        const { data: tmpl } = await admin
          .from('templates')
          .select('logo_url')
          .eq('id', comp.active_template_id)
          .eq('is_active', true)
          .maybeSingle()
        if (tmpl?.logo_url) activeTemplateLogo = tmpl.logo_url
      } catch {}
    }

    const compSettings = (comp?.settings as Record<string, any>) || {}
    const companyInfo = {
      name: comp?.name || compSettings.business_name || 'Infinite Smells',
      logo_url: activeTemplateLogo || comp?.logo_url || compSettings.logo_url || null,
      phone: comp?.phone || compSettings.whatsapp_number || null,
      address: comp?.address || compSettings.address || 'República Dominicana',
      rnc: comp?.rnc || compSettings.rnc || null,
    }

    let lines: InvoiceLine[] = []
    let subtotal = 0
    let discount = 0
    let total = 0
    let customerName = 'Consumidor Final'
    let customerPhone: string | null = null
    let paymentMethod = params.type === 'venta' ? 'Efectivo' : null
    let rawNotes: string | null = null
    let issuedAt = new Date().toISOString()

    if (order) {
      customerName =
        order.customer_name ||
        (params.type === 'cotizacion' ? 'Cliente Cotización' : 'Consumidor Final')
      customerPhone = order.customer_phone || null
      subtotal = Number(order.subtotal ?? order.total ?? 0)
      discount = Number(order.discount_amount ?? 0)
      total = Number(order.total ?? 0)
      paymentMethod = order.payment_method || (params.type === 'venta' ? 'Efectivo' : null)
      rawNotes = order.notes || null
      if (order.created_at) issuedAt = order.created_at

      const items = (order.order_items as any[]) || []
      if (items.length > 0) {
        lines = items.map((it) => {
          const q = Number(it.quantity) || 1
          const p = Number(it.unit_price) || 0
          return {
            description: it.product_name || 'Producto',
            quantity: q,
            unit_price: p,
            amount: q * p,
            sku: it.sku || null,
          }
        })
      }
    }

    if (lines.length === 0 && total > 0) {
      lines = [
        {
          description:
            params.type === 'cotizacion' ? 'Cotización de artículos' : 'Venta de mostrador',
          quantity: 1,
          unit_price: total,
          amount: total,
        },
      ]
    }

    const validityNote =
      params.type === 'cotizacion'
        ? 'Cotización válida por una semana (7 días) · Los precios pueden variar'
        : null

    const invoiceData: InvoiceData = {
      company: companyInfo,
      customer: {
        name: customerName,
        phone: customerPhone,
      },
      lines,
      subtotal,
      discount,
      total,
      payment_method: paymentMethod,
      notes: cleanMachineTags(rawNotes),
      validity_note: validityNote,
    }

    // Determinación robusta del consecutivo de factura
    const prefix = params.type === 'venta' ? 'VTA' : 'COT'

    // Consultar todos los números existentes en la tabla invoices para evitar duplicados
    let maxInvoiceSeq = 0
    const existingNumberSet = new Set<string>()

    for (const inv of allInvsRes?.data || []) {
      if (inv.number) {
        existingNumberSet.add(inv.number)
        const m = inv.number.match(/\d+$/)
        if (m) {
          const val = parseInt(m[0], 10)
          if (val > maxInvoiceSeq) maxInvoiceSeq = val
        }
      }
    }

    // Consultar el order_number más alto en orders
    const maxOrderSeq = Number(topOrderRes?.data?.order_number || 0)

    // Piso histórico garantizado: para ventas, el histórico real no puede bajar de 18
    const floor = params.type === 'venta' ? 18 : 1

    let targetSeq = 1

    if (ordNum > 0 && ordNum >= floor && !existingNumberSet.has(`${prefix}-${String(ordNum).padStart(6, '0')}`)) {
      // Coherencia directa con el número de orden oficial
      targetSeq = ordNum
    } else {
      // Si la orden no tiene número o su número ya está ocupado, continuar desde el máximo histórico
      targetSeq = Math.max(ordNum, maxInvoiceSeq, maxOrderSeq, floor) + 1
      while (existingNumberSet.has(`${prefix}-${String(targetSeq).padStart(6, '0')}`)) {
        targetSeq++
      }
    }

    const number = `${prefix}-${String(targetSeq).padStart(6, '0')}`

    // Insertar factura persistente
    try {
      const { data: inserted, error: insErr } = await admin
        .from('invoices')
        .insert({
          company_id: companyId,
          movement_id: params.movementId,
          type: params.type,
          number,
          issued_at: issuedAt,
          data: invoiceData,
        })
        .select()
        .single()

      if (!insErr && inserted) {
        return { success: true, invoice: inserted as Invoice }
      }

      if (insErr && insErr.code === '23505') {
        const { data: retry } = await admin
          .from('invoices')
          .select('*')
          .eq('company_id', companyId)
          .eq('movement_id', params.movementId)
          .eq('type', params.type)
          .maybeSingle()
        if (retry) return { success: true, invoice: retry as Invoice }
      }

      console.warn('Aviso insertando invoice en base de datos:', insErr?.message)
      // M-06(1): si la inserción falló, error visible. Nunca devolver
      // success:true con una factura fabricada en memoria.
      return { success: false, error: insErr?.message || 'No se pudo guardar la factura' }
    } catch (insertCatchErr: any) {
      console.warn('Excepción al insertar invoice:', insertCatchErr?.message)
      return { success: false, error: insertCatchErr?.message || 'No se pudo guardar la factura' }
    }
  } catch (err: any) {
    console.error('Error en getOrCreateInvoiceAction:', err)
    return { success: false, error: err.message || 'Error al generar factura' }
  }
}

export async function getInvoiceByMovementAction(
  movementId: string,
  companyId?: string | null,
): Promise<{
  success: boolean
  invoice?: Invoice
  error?: string
}> {
  try {
    const auth = await requireTenantRole(['admin', 'manager', 'employee'], companyId)
    const effCompanyId = auth.companyId

    const admin = getAdminClient()

    // 1. Obtener la orden de origen primero para conocer su número y tipo
    // M-06(1): la orden debe pertenecer a la empresa efectiva.
    const orderScope = companyScopeOr(effCompanyId)
    let orderQuery = admin
      .from('orders')
      .select('id, order_number, notes, payment_method')
      .eq('id', movementId)
    if (orderScope) orderQuery = orderQuery.or(orderScope)
    else orderQuery = orderQuery.eq('company_id', effCompanyId)
    const { data: order } = await orderQuery.maybeSingle()

    // 2. Buscar factura existente con índice
    try {
      const { data: inv, error: invErr } = await admin
        .from('invoices')
        .select('*')
        .eq('company_id', effCompanyId)
        .eq('movement_id', movementId)
        .maybeSingle()

      if (inv && !invErr) {
        const existingInv = inv as Invoice
        const ordNum = Number(order?.order_number || 0)
        if (existingInv.type === 'venta' && ordNum >= 18) {
          const match = existingInv.number.match(/\d+$/)
          const currentInvSeq = match ? parseInt(match[0], 10) : 0
          if (currentInvSeq < 18) {
            const healedNumber = `VTA-${String(ordNum).padStart(6, '0')}`
            try {
              await admin
                .from('invoices')
                .update({ number: healedNumber })
                .eq('id', existingInv.id)
              existingInv.number = healedNumber
            } catch (healErr) {
              console.warn('Aviso auto-sanando factura previa en getInvoiceByMovementAction:', healErr)
            }
          }
        }
        return { success: true, invoice: existingInv }
      }
    } catch {}

    if (!order) {
      return { success: false, error: 'Movimiento no encontrado' }
    }

    const isQuote =
      order.payment_method === 'cotizacion' ||
      (order.notes && order.notes.includes('[COTIZACION:'))

    const type = isQuote ? 'cotizacion' : 'venta'

    return await getOrCreateInvoiceAction({
      movementId: order.id,
      type,
      companyId: effCompanyId,
      orderNumber: order.order_number,
    })
  } catch (err: any) {
    return { success: false, error: err.message || 'Error al obtener factura' }
  }
}
