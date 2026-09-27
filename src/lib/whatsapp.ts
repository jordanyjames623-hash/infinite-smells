import { money } from './format'
import type { PricedLine } from './types'

interface OrderMessageInput {
  business: string
  orderNumber?: number
  lines: PricedLine[]
  subtotal: number
  code?: string
  discountPercent: number
  discountFixed: number
  discountAmount: number
  shipping: number
  total: number
  name: string
  phone: string
  address: string
  delivery: string
  deliveryLabel?: string
  paymentMethod?: string
  paymentReference?: string
  hasReceipt?: boolean
  notes?: string
}

// Todas las cifras vienen de la respuesta del servidor; aquí solo se da formato.
export function buildOrderMessage(o: OrderMessageInput): string {
  const out: string[] = []
  out.push(`Hola, quiero realizar el siguiente pedido en ${o.business}:`)
  out.push('')
  out.push(o.orderNumber ? `PEDIDO #${o.orderNumber}` : 'PEDIDO')
  out.push('')
  for (const l of o.lines) out.push(`• ${l.name} x${l.quantity} — ${money(l.line_total)}`)
  out.push('')
  out.push(`Subtotal: ${money(o.subtotal)}`)
  if (o.code && o.discountAmount > 0) {
    out.push('')
    out.push(`Código de cliente: ${o.code}`)
    if (o.discountPercent > 0) out.push(`Descuento: ${o.discountPercent}%`)
    if (o.discountFixed > 0) out.push(`Descuento fijo: ${money(o.discountFixed)}`)
    out.push('')
    out.push(`Descuento aplicado: ${money(o.discountAmount)}`)
  }
  if (o.shipping > 0) out.push(`Envío (${o.deliveryLabel || 'Entrega'}): ${money(o.shipping)}`)
  out.push('')
  out.push(`TOTAL: ${money(o.total)}`)
  out.push('')
  out.push(`Nombre: ${o.name}`)
  out.push(`Teléfono: ${o.phone}`)
  out.push(`Dirección: ${o.delivery === 'pickup' ? 'Retiro en tienda física' : o.address}`)
  out.push(`Forma de entrega: ${o.deliveryLabel || (o.delivery === 'pickup' ? 'Retiro en tienda' : 'Envío a domicilio')}`)
  if (o.paymentMethod) {
    out.push(`Método de pago: ${o.paymentMethod}`)
    if (o.paymentReference) out.push(`Referencia / Comprobante: ${o.paymentReference}`)
    if (o.hasReceipt) out.push(`Comprobante adjunto: Imagen cargada en la web ✓`)
  }
  if (o.notes?.trim()) out.push(`Notas: ${o.notes.trim()}`)
  return out.join('\n')
}
