import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/supabase/admin'
import { checkRateLimit, getClientIp } from '@/lib/rateLimit'

function escapeHtml(str: any): string {
  if (str === null || str === undefined) return ''
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export async function POST(req: Request) {
  try {
    const rawToken = process.env.TELEGRAM_BOT_TOKEN
    const rawChatId = process.env.TELEGRAM_CHAT_ID

    if (!rawToken || !rawChatId) {
      return NextResponse.json({ ok: false, error: 'Telegram no configurado' }, { status: 200 })
    }

    const token = rawToken.replace(/['"\s]/g, '').trim()
    const chatId = rawChatId.replace(/['"\s]/g, '').trim()

    // SEC-020: rate limit por IP real (10/min): sin él, cualquiera podía
    // disparar un mensaje de Telegram por cada número de pedido secuencial.
    const notifyLimit = await checkRateLimit('notify-order', getClientIp(), 10, 60_000)
    if (!notifyLimit.allowed) {
      return NextResponse.json({ ok: false }, { status: 429 })
    }

    const body = await req.json().catch(() => ({}))
    const parsedOrderNum = Number(body.orderNumber)
    const checkoutToken = typeof body.checkoutToken === 'string' ? body.checkoutToken.trim() : null

    if (isNaN(parsedOrderNum) || parsedOrderNum <= 0) {
      return NextResponse.json({ ok: false }, { status: 400 })
    }

    // SEC-020: el token de checkout es OBLIGATORIO (antes era opcional, el
    // mismo patrón de SEC-011). Sin token válido no se envía nada, y la
    // respuesta es idéntica exista o no el pedido (sin oráculo 404/200).
    if (!checkoutToken) {
      return NextResponse.json({ ok: false }, { status: 401 })
    }

    // BLINDAJE DE SEGURIDAD: Verificar el pedido REAL en la base de datos
    // Ningún atacante puede enviar datos falsos o inflados; todo se lee del servidor.
    const admin = getAdminClient()
    const { data: order, error: orderErr } = await admin
      .from('orders')
      .select('*, order_items(*)')
      .eq('order_number', parsedOrderNum)
      .eq('checkout_token', checkoutToken)
      .maybeSingle()

    if (orderErr || !order) {
      return NextResponse.json({ ok: false }, { status: 401 })
    }

    // Prevenir ataques de repetición / spam masivo a Telegram
    if (order.notes && order.notes.includes('[TG_NOTIFIED]')) {
      return NextResponse.json({ ok: true, message: 'El pedido ya fue notificado previamente' })
    }

    const safeOrderNum = escapeHtml(order.order_number)
    const safeName = escapeHtml(order.customer_name) || 'Cliente Web'
    const safePhone = escapeHtml(order.customer_phone) || 'No especificado'
    const safeDelivery =
      order.delivery_method === 'delivery'
        ? `Envío a domicilio (${escapeHtml(order.address) || 'Sin dirección'})`
        : 'Retiro en tienda'
    const safePayMethod = escapeHtml(order.payment_method)
    const safePayRef = escapeHtml(order.payment_reference)

    const rawReceipt = order.receipt_url || ''
    const safeReceiptUrl =
      typeof rawReceipt === 'string' && rawReceipt.startsWith('https://')
        ? encodeURI(rawReceipt.replace(/["'<>]/g, '').trim())
        : null

    const safeNotes = escapeHtml(order.notes?.replace(/\[TG_NOTIFIED\]/g, ''))

    const itemsList = Array.isArray(order.order_items) ? order.order_items : []
    const linesText = itemsList.length > 0
      ? itemsList
          .map(
            (l: any) =>
              `  • <b>${escapeHtml(l.product_name || 'Perfume')}</b> x${Number(l.quantity) || 1} — RD$${(
                Number(l.unit_price || 0) * (Number(l.quantity) || 1)
              ).toLocaleString('es-DO')}`,
          )
          .join('\n')
      : '  • Ver detalles en el panel'

    const messageLines = [
      `🛍️ <b>¡NUEVO PEDIDO WEB! #${safeOrderNum}</b>`,
      '━━━━━━━━━━━━━━━━━━━━',
      `👤 <b>Cliente:</b> ${safeName}`,
      `📞 <b>Teléfono:</b> ${safePhone}`,
      `🛵 <b>Entrega:</b> ${safeDelivery}`,
      safePayMethod ? `💳 <b>Pago:</b> ${safePayMethod}` : '',
      safePayRef ? `🔢 <b>Ref. Pago:</b> <code>${safePayRef}</code>` : '',
      safeReceiptUrl ? `🧾 <b>Comprobante:</b> <a href="${safeReceiptUrl}">Ver Comprobante Adjunto</a>` : '',
      order.code_used ? `🏷️ <b>Código usado:</b> <code>${escapeHtml(order.code_used)}</code>` : '',
      safeNotes ? `📝 <b>Notas:</b> ${safeNotes}` : '',
      '',
      '📦 <b>Artículos verificados:</b>',
      linesText,
      '',
      '━━━━━━━━━━━━━━━━━━━━',
      `💰 <b>Subtotal:</b> RD$${Number(order.subtotal || 0).toLocaleString('es-DO')}`,
      Number(order.discount_amount || 0) > 0 ? `🏷️ <b>Descuento:</b> -RD$${Number(order.discount_amount).toLocaleString('es-DO')}` : '',
      Number(order.shipping || 0) > 0 ? `🚚 <b>Envío:</b> RD$${Number(order.shipping).toLocaleString('es-DO')}` : '',
      `💵 <b>TOTAL:</b> <b>RD$${Number(order.total || 0).toLocaleString('es-DO')}</b>`,
    ]

    const message = messageLines.filter((s) => s.trim() !== '').join('\n')

    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: message,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
    })

    // SEC-020: nunca devolver el JSON de Telegram (exponía chat/mensaje).
    await res.json().catch(() => ({}))

    // Marcar orden como notificada para evitar repetición
    const updatedNotes = [order.notes?.trim(), '[TG_NOTIFIED]'].filter(Boolean).join(' ')
    try {
      await admin
        .from('orders')
        .update({ notes: updatedNotes })
        .eq('id', order.id)
    } catch {
      // Ignorar fallo de actualización secundaria
    }

    return NextResponse.json({ ok: true })
  } catch (error: any) {
    console.error('Error al enviar a Telegram:', error)
    return NextResponse.json({ ok: false }, { status: 500 })
  }
}
