export interface ReceiptItem {
  name: string
  sku?: string
  qty: number
  price: number
  total: number
}

export interface ReceiptPayload {
  businessName: string
  orderNumber?: number | string
  date: string
  time: string
  customerName?: string
  customerPhone?: string
  customerCode?: string
  items: ReceiptItem[]
  subtotal: number
  discount?: number
  shipping?: number
  total: number
  paymentMethod?: string
  isQuotation?: boolean
  validityNote?: string
}

function escapeHtml(str: unknown): string {
  if (str === null || str === undefined) return ''
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function printReceipt(data: ReceiptPayload) {
  const printWindow = window.open('', '_blank', 'width=340,height=600')
  if (!printWindow) {
    alert('Por favor permite las ventanas emergentes en tu navegador para imprimir la factura.')
    return
  }

  const itemsHtml = data.items
    .map(
      (item) => `
      <tr>
        <td style="padding: 2.5px 0; vertical-align: top;">
          <div style="font-weight: 700; font-size: 11px; line-height: 1.15; word-break: break-word;">${escapeHtml(item.name)}</div>
          ${item.sku ? `<div style="font-size: 9px; color: #444;">SKU: ${escapeHtml(item.sku)}</div>` : ''}
          <div style="font-size: 10px; color: #333;">${Number(item.qty)} x RD$${Number(item.price).toLocaleString('es-DO', { minimumFractionDigits: 2 })}</div>
        </td>
        <td style="padding: 2.5px 0; text-align: right; vertical-align: top; font-weight: 700; font-size: 11px; white-space: nowrap;">
          RD$${Number(item.total).toLocaleString('es-DO', { minimumFractionDigits: 2 })}
        </td>
      </tr>
    `
    )
    .join('')

  const discountHtml = data.discount && data.discount > 0
    ? `<tr>
        <td style="padding: 1.5px 0; color: #333;">Descuento:</td>
        <td style="padding: 1.5px 0; text-align: right; font-weight: 700; color: #000;">-RD$${Number(data.discount).toLocaleString('es-DO', { minimumFractionDigits: 2 })}</td>
       </tr>`
    : ''

  const shippingHtml = data.shipping && data.shipping > 0
    ? `<tr>
        <td style="padding: 1.5px 0; color: #333;">Envío:</td>
        <td style="padding: 1.5px 0; text-align: right; font-weight: 700;">RD$${Number(data.shipping).toLocaleString('es-DO', { minimumFractionDigits: 2 })}</td>
       </tr>`
    : ''

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${data.isQuotation ? 'Cotización' : 'Factura'} #${escapeHtml(data.orderNumber || '')} - ${escapeHtml(data.businessName)}</title>
        <style>
          @page {
            /* 58mm estandar para mini impresoras termicas POS. Si la impresora es de 80mm se autoajusta */
            size: 58mm auto;
            margin: 0;
          }
          *, *::before, *::after {
            box-sizing: border-box;
          }
          html, body {
            margin: 0;
            padding: 0;
            background: #fff;
            color: #000;
            font-family: 'Courier New', Courier, monospace, -apple-system, sans-serif;
            font-size: 10.5px;
            line-height: 1.25;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .ticket-container {
            width: 58mm;
            max-width: 58mm;
            margin: 0 auto;
            padding: 2mm 3mm 4mm 3mm;
          }
          .text-center { text-align: center; }
          .bold { font-weight: 700; }
          .divider {
            border-top: 1px dashed #000;
            margin: 4px 0;
          }
          .double-divider {
            border-top: 1px double #000;
            margin: 4px 0;
          }
          table {
            width: 100%;
            border-collapse: collapse;
          }
          @media screen {
            body {
              background: #e5e5e5;
              padding: 15px;
              display: flex;
              justify-content: center;
            }
            .ticket-container {
              background: #fff;
              box-shadow: 0 4px 10px rgba(0,0,0,0.15);
              border-radius: 4px;
            }
          }
        </style>
      </head>
      <body>
        <div class="ticket-container">
          <!-- CABECERA -->
          <div class="text-center">
            <div style="font-size: 14px; font-weight: 900; letter-spacing: 0.5px; text-transform: uppercase;">
              ${escapeHtml(data.businessName)}
            </div>
            ${data.isQuotation
              ? `<div style="font-size: 12px; margin-top: 2px; font-weight: 900; letter-spacing: 0.5px;">COTIZACIÓN ${data.orderNumber ? `#${escapeHtml(data.orderNumber)}` : ''}</div>
                 <div style="font-size: 8.5px; color: #555; text-transform: uppercase; margin-top: 1px;">Presupuesto de precios · Sin reserva de inventario</div>`
              : data.orderNumber 
              ? `<div style="font-size: 11px; margin-top: 2px; font-weight: 700;">FACTURA #${escapeHtml(data.orderNumber)}</div>` 
              : '<div style="font-size: 10px; margin-top: 2px; font-weight: 700;">COMPROBANTE DE VENTA</div>'}
          </div>

          <div class="divider"></div>

          <!-- DATOS DE LA VENTA / COTIZACIÓN -->
          <div style="font-size: 10px;">
            <div><span class="bold">Fecha:</span> ${escapeHtml(data.date)} <span class="bold" style="margin-left: 4px;">Hora:</span> ${escapeHtml(data.time)}</div>
            <div><span class="bold">Cliente:</span> ${escapeHtml(data.customerName || (data.isQuotation ? 'Cliente' : 'Consumidor Final'))}</div>
            ${data.customerPhone ? `<div><span class="bold">Teléfono:</span> ${escapeHtml(data.customerPhone)}</div>` : ''}
            ${data.customerCode ? `<div><span class="bold">Código/ID:</span> ${escapeHtml(data.customerCode)}</div>` : ''}
            ${data.paymentMethod && !data.isQuotation ? `<div><span class="bold">Pago:</span> ${escapeHtml(data.paymentMethod.toUpperCase())}</div>` : ''}
          </div>

          <div class="divider"></div>

          <!-- TABLA PRODUCTOS -->
          <table>
            <thead>
              <tr style="border-bottom: 1px dashed #000;">
                <th style="text-align: left; padding-bottom: 2px; font-size: 9.5px;">CANT / ARTÍCULO</th>
                <th style="text-align: right; padding-bottom: 2px; font-size: 9.5px;">TOTAL</th>
              </tr>
            </thead>
            <tbody>
              ${itemsHtml}
            </tbody>
          </table>

          <div class="divider"></div>

          <!-- TOTALES -->
          <table>
            <tbody>
              <tr>
                <td style="padding: 1.5px 0; color: #333;">Subtotal:</td>
                <td style="padding: 1.5px 0; text-align: right; font-weight: 700;">
                  RD$${Number(data.subtotal).toLocaleString('es-DO', { minimumFractionDigits: 2 })}
                </td>
              </tr>
              ${discountHtml}
              ${shippingHtml}
              <tr style="font-size: 12.5px;">
                <td style="padding: 4px 0 2px 0; font-weight: 900;">${data.isQuotation ? 'TOTAL COTIZADO:' : 'TOTAL:'}</td>
                <td style="padding: 4px 0 2px 0; text-align: right; font-weight: 900;">
                  RD$${Number(data.total).toLocaleString('es-DO', { minimumFractionDigits: 2 })}
                </td>
              </tr>
            </tbody>
          </table>

          <div class="double-divider"></div>

          <!-- PIE DE PAGINA -->
          ${data.isQuotation
            ? `
              <div class="text-center" style="margin-top: 8px; margin-bottom: 2px; padding: 0 1mm;">
                <div style="font-size: 10px; font-weight: 800; text-transform: uppercase; color: #000; letter-spacing: 0.2px;">
                  Los precios pueden variar
                </div>
                <div style="font-size: 9.5px; margin-top: 2px; font-weight: 700; color: #111;">
                  Cotización válida por una semana (7 días)
                </div>
                <div style="font-size: 8.5px; margin-top: 5px; color: #444;">
                  Gracias por cotizar con ${escapeHtml(data.businessName)}
                </div>
              </div>
            `
            : `
              <div class="text-center" style="margin-top: 8px; margin-bottom: 2px;">
                <div style="font-size: 11px; font-weight: 700;">¡Gracias por su compra!</div>
                <div style="font-size: 9px; margin-top: 2px; color: #444;">Vuelva pronto</div>
              </div>
            `
          }
        </div>

        <script>
          window.onload = function() {
            window.focus();
            window.print();
            setTimeout(function() {
              window.close();
            }, 600);
          };
        </script>
      </body>
    </html>
  `

  printWindow.document.open()
  printWindow.document.write(html)
  printWindow.document.close()
}

export function printInvoiceDocument(invoice: import('./types').Invoice) {
  const isQuotation = invoice.type === 'cotizacion'
  const issuedDate = new Date(invoice.issued_at)
  const dateStr = isNaN(issuedDate.getTime())
    ? new Date().toLocaleDateString('es-DO', { day: '2-digit', month: '2-digit', year: 'numeric' })
    : issuedDate.toLocaleDateString('es-DO', { day: '2-digit', month: '2-digit', year: 'numeric' })
  const timeStr = isNaN(issuedDate.getTime())
    ? new Date().toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit' })
    : issuedDate.toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit' })

  const printWindow = window.open('', '_blank', 'width=380,height=650')
  if (!printWindow) {
    alert('Por favor permite las ventanas emergentes en tu navegador para imprimir la factura.')
    return
  }

  const { company, customer, lines, subtotal, discount, total, payment_method, notes, validity_note } = invoice.data

  const linesHtml = (lines || [])
    .map(
      (l) => `
      <tr>
        <td style="padding: 3px 0; vertical-align: top;">
          <div style="font-weight: 700; font-size: 11px; line-height: 1.15; word-break: break-word;">${escapeHtml(l.description)}</div>
          ${l.sku ? `<div style="font-size: 9px; color: #555;">SKU: ${escapeHtml(l.sku)}</div>` : ''}
          <div style="font-size: 10px; color: #333;">${Number(l.quantity)} x RD$${Number(l.unit_price).toLocaleString('es-DO', { minimumFractionDigits: 2 })}</div>
        </td>
        <td style="padding: 3px 0; text-align: right; vertical-align: top; font-weight: 700; font-size: 11px; white-space: nowrap;">
          RD$${Number(l.amount).toLocaleString('es-DO', { minimumFractionDigits: 2 })}
        </td>
      </tr>
    `
    )
    .join('')

  const discountHtml = discount > 0
    ? `<tr>
        <td style="padding: 2px 0; color: #444;">Descuento:</td>
        <td style="padding: 2px 0; text-align: right; font-weight: 700; color: #000;">-RD$${Number(discount).toLocaleString('es-DO', { minimumFractionDigits: 2 })}</td>
       </tr>`
    : ''

  const html = `
    <!DOCTYPE html>
    <html lang="es">
      <head>
        <meta charset="utf-8" />
        <title>${isQuotation ? 'Cotización' : 'Factura'} ${escapeHtml(invoice.number)} - ${escapeHtml(company.name)}</title>
        <style>
          @page {
            size: 80mm auto;
            margin: 0;
          }
          *, *::before, *::after {
            box-sizing: border-box;
          }
          html, body {
            margin: 0;
            padding: 0;
            background: #fff;
            color: #000;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, 'Courier New', Courier, monospace, sans-serif;
            font-size: 11px;
            line-height: 1.3;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .ticket-container {
            width: 76mm;
            max-width: 76mm;
            margin: 0 auto;
            padding: 3mm 4mm 6mm 4mm;
          }
          .text-center { text-align: center; }
          .bold { font-weight: 700; }
          .divider {
            border-top: 1px dashed #222;
            margin: 5px 0;
          }
          .double-divider {
            border-top: 1px solid #000;
            border-bottom: 1px solid #000;
            height: 3px;
            margin: 6px 0;
          }
          table {
            width: 100%;
            border-collapse: collapse;
          }
          @media screen {
            body {
              background: #ececec;
              padding: 20px;
              display: flex;
              justify-content: center;
            }
            .ticket-container {
              background: #fff;
              box-shadow: 0 4px 16px rgba(0,0,0,0.18);
              border-radius: 6px;
            }
          }
        </style>
      </head>
      <body>
        <div class="ticket-container">
          <!-- CABECERA -->
          <div class="text-center">
            ${company.logo_url ? `<img src="${escapeHtml(company.logo_url)}" alt="Logo" style="max-height: 42px; max-width: 140px; object-fit: contain; margin-bottom: 4px;" />` : ''}
            <div style="font-size: 14px; font-weight: 900; letter-spacing: 0.5px; text-transform: uppercase;">
              ${escapeHtml(company.name)}
            </div>
            <div style="font-size: 12px; margin-top: 2px; font-weight: 900; letter-spacing: 0.5px; text-transform: uppercase;">
              ${isQuotation ? 'COTIZACIÓN' : 'FACTURA DE VENTA'}
            </div>
            <div style="font-size: 11px; font-weight: 700; font-family: monospace; margin-top: 1px;">
              ${escapeHtml(invoice.number)}
            </div>
            ${company.phone ? `<div style="font-size: 9.5px; color: #444;">Tel: ${escapeHtml(company.phone)}</div>` : ''}
            ${company.address ? `<div style="font-size: 9px; color: #555;">${escapeHtml(company.address)}</div>` : ''}
            ${company.rnc ? `<div style="font-size: 9px; color: #555;">RNC: ${escapeHtml(company.rnc)}</div>` : ''}
          </div>

          <div class="divider"></div>

          <!-- DATOS DE EMISIÓN -->
          <div style="font-size: 10px; line-height: 1.35;">
            <div><span class="bold">Fecha:</span> ${escapeHtml(dateStr)} <span class="bold" style="margin-left: 6px;">Hora:</span> ${escapeHtml(timeStr)}</div>
            <div><span class="bold">Cliente:</span> ${escapeHtml(customer.name || 'Consumidor Final')}</div>
            ${customer.phone ? `<div><span class="bold">Teléfono:</span> ${escapeHtml(customer.phone)}</div>` : ''}
            ${payment_method && !isQuotation ? `<div><span class="bold">Método de pago:</span> ${escapeHtml(payment_method.toUpperCase())}</div>` : ''}
          </div>

          <div class="divider"></div>

          <!-- TABLA LÍNEAS -->
          <table>
            <thead>
              <tr style="border-bottom: 1px dashed #222;">
                <th style="text-align: left; padding-bottom: 3px; font-size: 9.5px;">CANT / ARTÍCULO</th>
                <th style="text-align: right; padding-bottom: 3px; font-size: 9.5px;">TOTAL</th>
              </tr>
            </thead>
            <tbody>
              ${linesHtml}
            </tbody>
          </table>

          <div class="divider"></div>

          <!-- TOTALES -->
          <table>
            <tbody>
              <tr>
                <td style="padding: 2px 0; color: #444;">Subtotal:</td>
                <td style="padding: 2px 0; text-align: right; font-weight: 700;">
                  RD$${Number(subtotal).toLocaleString('es-DO', { minimumFractionDigits: 2 })}
                </td>
              </tr>
              ${discountHtml}
              <tr style="font-size: 13px;">
                <td style="padding: 4px 0 2px 0; font-weight: 900;">${isQuotation ? 'TOTAL COTIZADO:' : 'TOTAL:'}</td>
                <td style="padding: 4px 0 2px 0; text-align: right; font-weight: 900;">
                  RD$${Number(total).toLocaleString('es-DO', { minimumFractionDigits: 2 })}
                </td>
              </tr>
            </tbody>
          </table>

          <div class="double-divider"></div>

          <!-- PIE DE DOCUMENTO -->
          ${notes ? `<div style="font-size: 9.5px; color: #333; margin: 4px 0;"><strong>Notas:</strong> ${escapeHtml(notes)}</div><div class="divider"></div>` : ''}

          ${isQuotation
            ? `
              <div class="text-center" style="margin-top: 6px; padding: 0 1mm;">
                <div style="font-size: 9.5px; font-weight: 800; text-transform: uppercase;">
                  Los precios pueden variar
                </div>
                <div style="font-size: 9px; font-weight: 700; color: #222; margin-top: 1px;">
                  ${escapeHtml(validity_note || 'Cotización válida por una semana (7 días)')}
                </div>
                <div style="font-size: 8.5px; color: #555; margin-top: 4px;">
                  Gracias por cotizar con ${escapeHtml(company.name)}
                </div>
              </div>
            `
            : `
              <div class="text-center" style="margin-top: 6px;">
                <div style="font-size: 11px; font-weight: 800;">¡Gracias por su compra!</div>
                <div style="font-size: 9px; color: #555; margin-top: 2px;">Vuelva pronto</div>
              </div>
            `
          }
        </div>

        <script>
          window.onload = function() {
            window.focus();
            window.print();
            setTimeout(function() {
              window.close();
            }, 600);
          };
        </script>
      </body>
    </html>
  `

  printWindow.document.open()
  printWindow.document.write(html)
  printWindow.document.close()
}
