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

export interface QuotationMessageInput {
  business: string
  orderNumber?: number | string
  lines: { name: string; quantity: number; unit_price: number; line_total: number }[]
  subtotal: number
  discountAmount?: number
  total: number
  customerName: string
  customerPhone?: string
  notes?: string
}

export function buildQuotationMessage(q: QuotationMessageInput): string {
  const out: string[] = []
  out.push(`*COTIZACIÓN DE PRECIOS — ${q.business.toUpperCase()}*`)
  if (q.orderNumber) out.push(`No. #${q.orderNumber}`)
  out.push(`Fecha: ${new Date().toLocaleDateString('es-DO')}`)
  out.push('')
  out.push(`Cliente: ${q.customerName}`)
  if (q.customerPhone) out.push(`Teléfono: ${q.customerPhone}`)
  out.push('')
  out.push('*DETALLE DE PRODUCTOS:*')
  for (const l of q.lines) {
    out.push(`• ${l.name} x${l.quantity} — ${money(l.line_total)}`)
  }
  out.push('')
  out.push(`Subtotal: ${money(q.subtotal)}`)
  if (q.discountAmount && q.discountAmount > 0) {
    out.push(`Descuento aplicado: -${money(q.discountAmount)}`)
  }
  out.push(`*TOTAL COTIZADO: ${money(q.total)}*`)
  out.push('')
  out.push('⚠️ *Nota importante:*')
  out.push('• Los precios pueden variar.')
  out.push('• Cotización válida por una semana (7 días a partir de la fecha de emisión).')
  if (q.notes?.trim()) {
    out.push('')
    out.push(`Notas adicionales: ${q.notes.trim()}`)
  }
  out.push('')
  out.push('¡Gracias por cotizar con nosotros!')
  return out.join('\n')
}

export interface OrderStatusMessageInput {
  business: string
  orderNumber: number | string
  customerName: string
  status: 'pending' | 'confirmed' | 'preparing' | 'shipped' | 'delivered' | 'cancelled'
  deliveryMethod?: 'pickup' | 'delivery'
  deliveryAddress?: string | null
  total?: number
  items?: { product_name?: string; name?: string; quantity: number }[]
}

/**
 * Genera el mensaje de WhatsApp personalizado cuando un pedido cambia de estado.
 */
export function buildOrderStatusUpdateMessage(input: OrderStatusMessageInput): string {
  const {
    business,
    orderNumber,
    customerName,
    status,
    deliveryMethod = 'delivery',
    deliveryAddress,
    total,
    items = [],
  } = input

  const out: string[] = []
  const name = customerName ? customerName.trim() : 'Cliente'
  const itemsText = items.length > 0
    ? items.map((i) => `• ${i.product_name || i.name} x${i.quantity}`).join('\n')
    : ''

  switch (status) {
    case 'preparing':
    case 'confirmed':
      out.push(`¡Hola, ${name}! 👋`)
      out.push('')
      out.push(`Te informamos que tu pedido *#${orderNumber}* en *${business}* ya está en *PREPARACIÓN* 📦.`)
      out.push('')
      if (itemsText) {
        out.push('Estamos empacando tus productos cuidadosamente:')
        out.push(itemsText)
        out.push('')
      }
      out.push('Te notificaremos tan pronto esté listo para entrega o despacho. ¡Gracias por tu paciencia y confianza! ✨')
      break

    case 'shipped':
      out.push(`¡Hola, ${name}! 🎉`)
      out.push('')
      if (deliveryMethod === 'pickup') {
        out.push(`¡Buenas noticias! Tu pedido *#${orderNumber}* en *${business}* ya está *LISTO PARA RETIRAR* en nuestra tienda física 🛍️.`)
        out.push('')
        if (itemsText) {
          out.push('Tus productos listos para entrega:')
          out.push(itemsText)
          out.push('')
        }
        out.push('📍 Puedes pasar a recogerlo en nuestro horario habitual.')
      } else {
        out.push(`¡Buenas noticias! Tu pedido *#${orderNumber}* en *${business}* ya ha sido *DESPACHADO* y va en camino con el repartidor 🛵💨.`)
        out.push('')
        if (itemsText) {
          out.push('Productos en camino:')
          out.push(itemsText)
          out.push('')
        }
        if (deliveryAddress) {
          out.push(`📍 Dirección de entrega: ${deliveryAddress}`)
          out.push('')
        }
        out.push('¡Muy pronto estará contigo!')
      }
      if (total !== undefined && total > 0) {
        out.push('')
        out.push(`💰 Total: ${money(total)}`)
      }
      out.push('')
      out.push('¡Cualquier consulta estamos a tu completa disposición! ✨')
      break

    case 'delivered':
      out.push(`¡Hola, ${name}! 🎉✨`)
      out.push('')
      out.push(`Tu pedido *#${orderNumber}* en *${business}* ha sido marcado como *ENTREGADO* exitosamente.`)
      out.push('')
      if (itemsText) {
        out.push('Detalle de tus productos:')
        out.push(itemsText)
        out.push('')
      }
      out.push('Esperamos que disfrutes al máximo tus productos. Si tienes cualquier consulta o necesitas algo más, aquí estamos para ayudarte.')
      out.push('')
      out.push(`¡Muchas gracias por elegir y confiar en *${business}*! 🌟`)
      break

    case 'cancelled':
      out.push(`Hola, ${name}.`)
      out.push('')
      out.push(`Te comunicamos que tu pedido *#${orderNumber}* en *${business}* ha sido *CANCELADO*.`)
      out.push('')
      out.push('Si consideras que esto es un error o deseas reactivar tu compra, por favor respóndenos a este mensaje y con gusto te asistiremos.')
      break

    case 'pending':
    default:
      out.push(`Hola, ${name} 👋`)
      out.push('')
      out.push(`Tu pedido *#${orderNumber}* en *${business}* se encuentra registrado y *PENDIENTE* de confirmación.`)
      out.push('')
      if (itemsText) {
        out.push('Productos:')
        out.push(itemsText)
        out.push('')
      }
      if (total !== undefined && total > 0) {
        out.push(`Total: ${money(total)}`)
        out.push('')
      }
      out.push('En breve nuestro equipo revisará los detalles y te confirmará. ¡Gracias por preferirnos!')
      break
  }

  return out.join('\n')
}
