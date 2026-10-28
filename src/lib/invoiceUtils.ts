import type { Invoice, InvoiceData, InvoiceLine, Company, VisualTemplate } from '@/lib/types'

export interface BuildInstantInvoiceParams {
  movementId: string
  type: 'venta' | 'cotizacion'
  orderNumber?: number | string
  company?: Company | null
  activeTemplate?: VisualTemplate | null
  customerName?: string | null
  customerPhone?: string | null
  lines: InvoiceLine[]
  subtotal: number
  discount: number
  total: number
  paymentMethod?: string | null
  notes?: string | null
}

export function buildInstantInvoice(params: BuildInstantInvoiceParams): Invoice {
  const isQuote = params.type === 'cotizacion'
  const prefix = isQuote ? 'COT' : 'VTA'
  const rawNum = Number(params.orderNumber || 0)
  const effectiveSeq = (!isQuote && rawNum > 0 && rawNum < 18) ? Math.max(rawNum, 18) : rawNum
  const seqStr = effectiveSeq ? String(effectiveSeq).padStart(6, '0') : (!isQuote ? '000018' : '000001')
  const provisionalNumber = `${prefix}-${seqStr}`

  const compSettings = (params.company?.settings as Record<string, any>) || {}
  const companyInfo = {
    name: params.company?.name || compSettings.business_name || 'Infinite Smells',
    logo_url: params.activeTemplate?.logo_url || params.company?.logo_url || compSettings.logo_url || null,
    phone: params.company?.phone || compSettings.whatsapp_number || null,
    address: params.company?.address || compSettings.address || 'República Dominicana',
    rnc: params.company?.rnc || compSettings.rnc || null,
  }

  const now = new Date().toISOString()
  const cleanNotes = params.notes
    ? params.notes
        .replace(/\[COTIZACION:[^\]]+\]/g, '')
        .replace(/\[COTIZACIÓN\][^·]+/g, '')
        .replace(/\[VENTA_FLASH:[^\]]+\]/g, '')
        .replace(/\[VENTA_FLASH\][^·]+/g, '')
        .replace(/\[GASTO:[^\]]+\]/g, '')
        .replace(/^·\s*|\s*·$/g, '')
        .trim() || null
    : null

  const invoiceData: InvoiceData = {
    company: companyInfo,
    customer: {
      name: params.customerName || (isQuote ? 'Cliente Cotización' : 'Consumidor Final'),
      phone: params.customerPhone || null,
    },
    lines: params.lines.length > 0 ? params.lines : [
      {
        description: isQuote ? 'Cotización de artículos' : 'Venta de mostrador',
        quantity: 1,
        unit_price: params.total,
        amount: params.total,
      }
    ],
    subtotal: params.subtotal,
    discount: params.discount,
    total: params.total,
    payment_method: params.paymentMethod || (isQuote ? null : 'Efectivo'),
    notes: cleanNotes,
    validity_note: isQuote ? 'Cotización válida por una semana (7 días) · Los precios pueden variar' : null,
  }

  return {
    id: params.movementId,
    company_id: params.company?.id || 'temp',
    movement_id: params.movementId,
    type: params.type,
    number: provisionalNumber,
    issued_at: now,
    data: invoiceData,
    created_at: now,
  }
}
