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
  customerCode?: string
  items: ReceiptItem[]
  subtotal: number
  discount?: number
  shipping?: number
  total: number
  paymentMethod?: string
}

export function printReceipt(data: ReceiptPayload) {
  const printWindow = window.open('', '_blank', 'width=380,height=600')
  if (!printWindow) {
    alert('Por favor permite las ventanas emergentes (pop-ups) en tu navegador para imprimir la factura.')
    return
  }

  const itemsHtml = data.items
    .map(
      (item) => `
      <tr>
        <td style="padding: 4px 0; vertical-align: top;">
          <div style="font-weight: 600; font-size: 13px;">${item.name}</div>
          ${item.sku ? `<div style="font-size: 10px; color: #555;">SKU: ${item.sku}</div>` : ''}
          <div style="font-size: 11px; color: #444;">${item.qty} x RD$${item.price.toLocaleString('es-DO', { minimumFractionDigits: 2 })}</div>
        </td>
        <td style="padding: 4px 0; text-align: right; vertical-align: top; font-weight: 600; font-size: 13px;">
          RD$${item.total.toLocaleString('es-DO', { minimumFractionDigits: 2 })}
        </td>
      </tr>
    `
    )
    .join('')

  const discountHtml = data.discount && data.discount > 0
    ? `<tr>
        <td style="padding: 2px 0; color: #444;">Descuento:</td>
        <td style="padding: 2px 0; text-align: right; font-weight: 600; color: #c00;">-RD$${data.discount.toLocaleString('es-DO', { minimumFractionDigits: 2 })}</td>
       </tr>`
    : ''

  const shippingHtml = data.shipping && data.shipping > 0
    ? `<tr>
        <td style="padding: 2px 0; color: #444;">Envío:</td>
        <td style="padding: 2px 0; text-align: right; font-weight: 600;">RD$${data.shipping.toLocaleString('es-DO', { minimumFractionDigits: 2 })}</td>
       </tr>`
    : ''

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>Factura #${data.orderNumber || ''} - ${data.businessName}</title>
        <style>
          @page {
            margin: 4mm;
            size: auto;
          }
          body {
            font-family: 'Courier New', Courier, monospace, -apple-system, BlinkMacSystemFont, sans-serif;
            color: #000;
            background: #fff;
            margin: 0;
            padding: 8px;
            font-size: 12px;
            line-height: 1.3;
          }
          .text-center { text-align: center; }
          .bold { font-weight: bold; }
          .divider {
            border-top: 1px dashed #000;
            margin: 8px 0;
          }
          table {
            width: 100%;
            border-collapse: collapse;
          }
        </style>
      </head>
      <body>
        <div class="text-center">
          <div style="font-size: 18px; font-weight: 900; letter-spacing: 0.5px; text-transform: uppercase;">
            ${data.businessName}
          </div>
          ${data.orderNumber ? `<div style="font-size: 12px; margin-top: 2px; font-weight: bold;">FACTURA DE VENTA #${data.orderNumber}</div>` : '<div style="font-size: 12px; margin-top: 2px; font-weight: bold;">COMPROBANTE DE VENTA</div>'}
        </div>

        <div class="divider"></div>

        <div>
          <div><span class="bold">Fecha:</span> ${data.date}</div>
          <div><span class="bold">Hora:</span> ${data.time}</div>
          <div><span class="bold">Cliente:</span> ${data.customerName || 'Consumidor Final'}</div>
          ${data.customerCode ? `<div><span class="bold">Código/ID:</span> ${data.customerCode}</div>` : ''}
          ${data.paymentMethod ? `<div><span class="bold">Método de pago:</span> ${data.paymentMethod.toUpperCase()}</div>` : ''}
        </div>

        <div class="divider"></div>

        <table>
          <thead>
            <tr style="border-bottom: 1px dashed #000;">
              <th style="text-align: left; padding-bottom: 4px; font-size: 11px;">DESCRIPCIÓN</th>
              <th style="text-align: right; padding-bottom: 4px; font-size: 11px;">TOTAL</th>
            </tr>
          </thead>
          <tbody>
            ${itemsHtml}
          </tbody>
        </table>

        <div class="divider"></div>

        <table>
          <tbody>
            <tr>
              <td style="padding: 2px 0; color: #444;">Subtotal:</td>
              <td style="padding: 2px 0; text-align: right; font-weight: 600;">
                RD$${data.subtotal.toLocaleString('es-DO', { minimumFractionDigits: 2 })}
              </td>
            </tr>
            ${discountHtml}
            ${shippingHtml}
            <tr style="font-size: 15px;">
              <td style="padding: 6px 0 2px 0; font-weight: 900;">TOTAL:</td>
              <td style="padding: 6px 0 2px 0; text-align: right; font-weight: 900;">
                RD$${data.total.toLocaleString('es-DO', { minimumFractionDigits: 2 })}
              </td>
            </tr>
          </tbody>
        </table>

        <div class="divider"></div>

        <div class="text-center" style="margin-top: 14px; margin-bottom: 8px;">
          <div style="font-size: 13px; font-weight: bold;">¡Gracias por su compra!</div>
          <div style="font-size: 10px; margin-top: 4px; color: #555;">Esperamos servirle de nuevo pronto</div>
        </div>

        <script>
          window.onload = function() {
            window.focus();
            window.print();
            setTimeout(function() {
              window.close();
            }, 1000);
          };
        </script>
      </body>
    </html>
  `

  printWindow.document.open()
  printWindow.document.write(html)
  printWindow.document.close()
}
