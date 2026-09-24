import { NextResponse } from 'next/server'

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const token = process.env.TELEGRAM_BOT_TOKEN
    const chatId = process.env.TELEGRAM_CHAT_ID

    if (!token || !chatId) {
      console.warn('Faltan credenciales de Telegram')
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
    } = body

    const linesText = (lines || [])
      .map((l: any) => `  • ${l.name} x${l.quantity} — RD$${Number(l.line_total).toLocaleString('es-DO')}`)
      .join('\n')

    const message = `🛍️ *¡NUEVO PEDIDO WEB! #${orderNumber}*
━━━━━━━━━━━━━━━━━━━━
👤 *Cliente:* ${customerName}
📞 *Teléfono:* ${customerPhone || 'No especificado'}
🛵 *Entrega:* ${delivery === 'delivery' ? `Envío a domicilio (${address || 'Sin dirección'})` : 'Retiro en tienda'}
${collab ? `🏷️ *Colaborador:* ${collab.name} (\`${collab.code}\`) — Desc: ${collab.discount_percent}%\n` : ''}${notes ? `📝 *Notas:* ${notes}\n` : ''}
📦 *Artículos:*
${linesText}

━━━━━━━━━━━━━━━━━━━━
💰 *Subtotal:* RD$${Number(subtotal || 0).toLocaleString('es-DO')}
${Number(discountAmount || 0) > 0 ? `🏷️ *Descuento:* -RD$${Number(discountAmount).toLocaleString('es-DO')}\n` : ''}${Number(shipping || 0) > 0 ? `🚚 *Envío:* RD$${Number(shipping).toLocaleString('es-DO')}\n` : ''}💵 *TOTAL:* *RD$${Number(total || 0).toLocaleString('es-DO')}*`

    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: message,
        parse_mode: 'Markdown',
      }),
    })

    const data = await res.json()
    return NextResponse.json({ ok: data.ok })
  } catch (error: any) {
    console.error('Error al enviar a Telegram:', error)
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
  }
}
