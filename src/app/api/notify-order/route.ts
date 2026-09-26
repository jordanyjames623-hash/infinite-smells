import { NextResponse } from 'next/server'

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
      return NextResponse.json({ ok: false, error: 'Telegram no configurado en variables de entorno' }, { status: 200 })
    }

    const token = rawToken.replace(/['"\s]/g, '').trim()
    const chatId = rawChatId.replace(/['"\s]/g, '').trim()

    const body = await req.json().catch(() => ({}))
    const {
      orderNumber,
      customerName,
      customerPhone,
      delivery,
      address,
      lines,
      subtotal,
      discountAmount,
      collab,
      shipping,
      total,
      notes,
      paymentMethod,
      paymentReference,
      receiptUrl,
    } = body

    // Sanitización exhaustiva contra HTML Injection
    const safeOrderNum = escapeHtml(orderNumber)
    const safeName = escapeHtml(customerName) || 'Cliente Web'
    const safePhone = escapeHtml(customerPhone) || 'No especificado'
    const safeAddress = escapeHtml(address) || 'Sin dirección'
    const safePayMethod = escapeHtml(paymentMethod)
    const safePayRef = escapeHtml(paymentReference)
    const safeNotes = escapeHtml(notes)

    // Validar que el comprobante sea una URL HTTPS real y válida
    const safeReceiptUrl =
      typeof receiptUrl === 'string' && receiptUrl.startsWith('https://')
        ? receiptUrl.replace(/["'<>]/g, '').trim()
        : null

    const linesList = Array.isArray(lines) ? lines : []
    const linesText = linesList.length > 0
      ? linesList
          .map(
            (l: any) =>
              `  • <b>${escapeHtml(l.name || 'Perfume')}</b> x${Number(l.quantity) || 1} — RD$${Number(
                l.line_total || 0,
              ).toLocaleString('es-DO')}`,
          )
          .join('\n')
      : '  • Ver detalles en el panel'

    const messageLines = [
      `🛍️ <b>¡NUEVO PEDIDO WEB! #${safeOrderNum}</b>`,
      '━━━━━━━━━━━━━━━━━━━━',
      `👤 <b>Cliente:</b> ${safeName}`,
      `📞 <b>Teléfono:</b> ${safePhone}`,
      `🛵 <b>Entrega:</b> ${delivery === 'delivery' ? `Envío a domicilio (${safeAddress})` : 'Retiro en tienda'}`,
      safePayMethod ? `💳 <b>Pago:</b> ${safePayMethod}` : '',
      safePayRef ? `🔢 <b>Ref. Pago:</b> <code>${safePayRef}</code>` : '',
      safeReceiptUrl ? `🧾 <b>Comprobante:</b> <a href="${safeReceiptUrl}">Ver Comprobante Adjunto</a>` : '',
      collab
        ? `🏷️ <b>Colaborador:</b> ${escapeHtml(collab.name)} (<code>${escapeHtml(collab.code)}</code>) — Desc: ${Number(
            collab.discount_percent || 0,
          )}%`
        : '',
      safeNotes ? `📝 <b>Notas:</b> ${safeNotes}` : '',
      '',
      '📦 <b>Artículos:</b>',
      linesText,
      '',
      '━━━━━━━━━━━━━━━━━━━━',
      `💰 <b>Subtotal:</b> RD$${Number(subtotal || 0).toLocaleString('es-DO')}`,
      Number(discountAmount || 0) > 0 ? `🏷️ <b>Descuento:</b> -RD$${Number(discountAmount).toLocaleString('es-DO')}` : '',
      Number(shipping || 0) > 0 ? `🚚 <b>Envío:</b> RD$${Number(shipping).toLocaleString('es-DO')}` : '',
      `💵 <b>TOTAL:</b> <b>RD$${Number(total || 0).toLocaleString('es-DO')}</b>`,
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

    const data = await res.json().catch(() => ({}))
    return NextResponse.json(data)
  } catch (error: any) {
    console.error('Error al enviar a Telegram:', error)
    return NextResponse.json({ ok: false, error: 'Error procesando notificación' }, { status: 500 })
  }
}
