'use server'

import { getAdminClient } from '@/lib/supabase/admin'
import { createSupabaseServer } from '@/lib/supabase/server'
import { verifyServerTenantAccess } from '@/lib/serverAuth'
import type { Invoice, InvoiceData, InvoiceLine } from '@/lib/types'

export interface GetOrCreateInvoiceParams {
  movementId: string
  type: 'venta' | 'cotizacion'
  companyId?: string | null
  fallbackData?: Partial<InvoiceData>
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
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) {
      return { success: false, error: 'No autorizado: Debes iniciar sesión' }
    }

    const admin = getAdminClient()
    const auth = await verifyServerTenantAccess(params.companyId)
    if (!auth.authorized || !auth.effectiveCompanyId) {
      return { success: false, error: auth.error || 'No autorizado para acceder a esta empresa' }
    }
    const companyId = auth.effectiveCompanyId

    // 1. Verificar si la factura ya existe registrada para este movimiento
    try {
      const { data: existing, error: existErr } = await admin
        .from('invoices')
        .select('*')
        .eq('company_id', companyId)
        .eq('movement_id', params.movementId)
        .eq('type', params.type)
        .maybeSingle()

      if (existing && !existErr) {
        return { success: true, invoice: existing as Invoice }
      }
    } catch {
      // Continuar si la tabla aún se está creando
    }

    // 2. Obtener datos de la empresa y plantilla activa
    const { data: comp } = await admin
      .from('companies')
      .select('id, name, logo_url, phone, address, rnc, settings, active_template_id')
      .eq('id', companyId)
      .maybeSingle()

    let activeTemplateLogo: string | null = null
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

    // 3. Obtener movimiento de origen (orden o cotización)
    const { data: order } = await admin
      .from('orders')
      .select('id, order_number, customer_name, customer_phone, subtotal, discount_amount, total, payment_method, notes, created_at, order_items(id, product_name, sku, quantity, unit_price)')
      .eq('id', params.movementId)
      .maybeSingle()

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
      customerName = order.customer_name || (params.type === 'cotizacion' ? 'Cliente Cotización' : 'Consumidor Final')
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

    // Fallback con datos recibidos directamente si la orden aún no tenía líneas o items cargados
    if (params.fallbackData) {
      if (params.fallbackData.customer?.name) customerName = params.fallbackData.customer.name
      if (params.fallbackData.customer?.phone) customerPhone = params.fallbackData.customer.phone
      if (params.fallbackData.subtotal !== undefined) subtotal = params.fallbackData.subtotal
      if (params.fallbackData.discount !== undefined) discount = params.fallbackData.discount
      if (params.fallbackData.total !== undefined) total = params.fallbackData.total
      if (params.fallbackData.payment_method !== undefined) paymentMethod = params.fallbackData.payment_method
      if (params.fallbackData.notes !== undefined) rawNotes = params.fallbackData.notes
      if (params.fallbackData.lines && params.fallbackData.lines.length > 0) {
        lines = params.fallbackData.lines
      }
    }

    // Si aún no hay líneas pero hay total
    if (lines.length === 0 && total > 0) {
      lines = [
        {
          description: params.type === 'cotizacion' ? 'Cotización de artículos' : 'Venta de mostrador',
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

    // 4. Generar número consecutivo en el servidor
    const prefix = params.type === 'venta' ? 'VTA' : 'COT'
    let nextSeq = 1

    try {
      const { data: latest } = await admin
        .from('invoices')
        .select('number')
        .eq('company_id', companyId)
        .eq('type', params.type)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()

      if (latest?.number) {
        const match = latest.number.match(/\d+$/)
        if (match) {
          nextSeq = parseInt(match[0], 10) + 1
        }
      } else {
        const { count } = await admin
          .from('invoices')
          .select('id', { count: 'exact', head: true })
          .eq('company_id', companyId)
          .eq('type', params.type)
        if (count && count > 0) nextSeq = count + 1
      }
    } catch {
      // Fallback
    }

    const number = `${prefix}-${String(nextSeq).padStart(6, '0')}`

    // 5. Guardar factura persistente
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

      // Si falló por duplicado concurrente (unique constraint), recuperar la existente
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
    } catch (insertCatchErr: any) {
      console.warn('Excepción al insertar invoice:', insertCatchErr?.message)
    }

    // Fallback en memoria si la tabla de invoices aún no ha sido migrada en Supabase
    const fallbackInvoice: Invoice = {
      id: params.movementId,
      company_id: companyId,
      movement_id: params.movementId,
      type: params.type,
      number,
      issued_at: issuedAt,
      data: invoiceData,
      created_at: issuedAt,
    }

    return { success: true, invoice: fallbackInvoice }
  } catch (err: any) {
    console.error('Error en getOrCreateInvoiceAction:', err)
    return { success: false, error: err.message || 'Error al generar factura' }
  }
}

export async function getInvoiceByMovementAction(movementId: string, companyId?: string | null): Promise<{
  success: boolean
  invoice?: Invoice
  error?: string
}> {
  try {
    const admin = getAdminClient()
    const auth = await verifyServerTenantAccess(companyId)
    if (!auth.authorized || !auth.effectiveCompanyId) {
      return { success: false, error: auth.error || 'No autorizado' }
    }
    const effCompanyId = auth.effectiveCompanyId

    // 1. Buscar factura existente
    try {
      const { data: inv, error: invErr } = await admin
        .from('invoices')
        .select('*')
        .eq('company_id', effCompanyId)
        .eq('movement_id', movementId)
        .maybeSingle()

      if (inv && !invErr) {
        return { success: true, invoice: inv as Invoice }
      }
    } catch {}

    // 2. Si no existe, averiguar tipo desde orders y generarla
    const { data: order } = await admin
      .from('orders')
      .select('id, notes, payment_method')
      .eq('id', movementId)
      .maybeSingle()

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
    })
  } catch (err: any) {
    return { success: false, error: err.message || 'Error al obtener factura' }
  }
}
