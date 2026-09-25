import { NextResponse } from 'next/server'

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}))
    const rawToken = process.env.TELEGRAM_BOT_TOKEN || '8746077066:AAGtiIwNIlKvLpLLAokPh14p-7_LESYUHtM'
    const rawChatId = process.env.TELEGRAM_CHAT_ID || '7966422307'

    const token = rawToken.replace(/['"\s]/g, '').trim()
    const chatId = rawChatId.replace(/['"\s]/g, '').trim()

    if (!token || !chatId) {
      return NextResponse.json({ ok: false, error: 'Telegram no configurado' }, { status: 200 })
    }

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

    const linesList = lines || []
    const linesText = linesList.length > 0
      ? linesList.map((l: any) => `  • <b>${l.name || 'Perfume'}</b> x${l.quantity || 1} — RD$${Number(l.line_total || 0).toLocaleString('es-DO')}`).join('\n')
      : '  • Ver detalles en el panel'

    const messageLines = [
      `🛍️ <b>¡NUEVO PEDIDO WEB! #${orderNumber || ''}</b>`,
      '━━━━━━━━━━━━━━━━━━━━',
      `👤 <b>Cliente:</b> ${customerName || 'Cliente Web'}`,
      `📞 <b>Teléfono:</b> ${customerPhone || 'No especificado'}`,
      `🛵 <b>Entrega:</b> ${delivery === 'delivery' ? `Envío a domicilio (${address || 'Sin dirección'})` : 'Retiro en tienda'}`,
      paymentMethod ? `💳 <b>Pago:</b> ${paymentMethod}` : '',
      paymentReference ? `🔢 <b>Ref. Pago:</b> <code>${paymentReference}</code>` : '',
      receiptUrl ? `🧾 <b>Comprobante:</b> <a href="${receiptUrl}">Ver Comprobante Adjunto</a>` : '',
      collab ? `🏷️ <b>Colaborador:</b> ${collab.name} (<code>${collab.code}</code>) — Desc: ${collab.discount_percent}%` : '',
      notes ? `📝 <b>Notas:</b> ${notes}` : '',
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
      }),
    })

    const data = await res.json()
    return NextResponse.json(data)
  } catch (error: any) {
    console.error('Error al enviar a Telegram:', error)
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
  }
}
