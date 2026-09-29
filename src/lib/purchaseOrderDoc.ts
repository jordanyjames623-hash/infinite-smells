function escapeHtml(str: unknown): string {
  if (str === null || str === undefined) return ''
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function formatMoney(amount: unknown): string {
  const num = Number(amount) || 0
  return 'RD$ ' + num.toLocaleString('es-DO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export interface PurchaseOrderItemDoc {
  quantity: number
  size?: string
  productName?: string
  brand?: string
  sku?: string
  unitCost?: number
  unit_cost?: number
  subtotal?: number
}

export interface PurchaseOrderDocPayload {
  order_number: number | string
  created_at?: string
  status?: string
  supplier?: {
    name?: string
    rnc?: string
    phone?: string
    email?: string
    contact_name?: string
    address?: string
  }
  storeName?: string
  invoice_number?: string
  items: PurchaseOrderItemDoc[]
  subtotal_products?: number
  subtotal?: number
  handling_cost?: number
  shipping_cost?: number
  total?: number
  notes?: string
}

export function generatePurchaseOrderHtml(order: PurchaseOrderDocPayload): string {
  const orderNumber = escapeHtml(order.order_number || 'OC')
  const dateFormatted = order.created_at
    ? new Date(order.created_at).toLocaleDateString('es-DO', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      })
    : new Date().toLocaleDateString('es-DO', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      })

  const supplierName = escapeHtml(order.supplier?.name || 'Proveedor General')
  const supplierRnc = escapeHtml(order.supplier?.rnc || 'No especificado')
  const supplierPhone = escapeHtml(order.supplier?.phone || 'No especificado')
  const supplierEmail = escapeHtml(order.supplier?.email || 'No especificado')
  const supplierContact = escapeHtml(order.supplier?.contact_name || '')
  const supplierAddress = escapeHtml(order.supplier?.address || '')

  const storeName = escapeHtml(order.storeName || 'Almacén Central / Tienda Principal')
  const invoiceNumber = order.invoice_number ? escapeHtml(order.invoice_number) : ''

  const statusLabel =
    order.status === 'received'
      ? 'RECIBIDA EN ALMACÉN'
      : order.status === 'ordered'
      ? 'EN CAMINO / CONFIRMADA'
      : 'POR CONFIRMAR (EN ESPERA)'

  const statusColor =
    order.status === 'received'
      ? '#059669'
      : order.status === 'ordered'
      ? '#2563eb'
      : '#d97706'

  const items = order.items || []
  const subtotalProducts = Number(order.subtotal_products ?? order.subtotal ?? 0)
  const handlingCost = Number(order.handling_cost || 0)
  const shippingCost = Number(order.shipping_cost || 0)
  const total = Number(order.total || subtotalProducts + handlingCost + shippingCost)

  const cleanNotes = (order.notes || '')
    .replace(/\[OC_DATA:[^\]]+\]/g, '')
    .replace(/\[OC_ITEMS:[^\]]+\]/g, '')
    .replace(/\[FACTURA:[^\]]+\]/g, '')
    .trim()

  const itemsHtml = items
    .map((it, idx) => {
      const qty = Number(it.quantity) || 1
      const size = escapeHtml(it.size || '100ml')
      const name = escapeHtml(it.productName || (it as any).product?.name || 'Fragancia')
      const brand = (it as any).brand ? escapeHtml((it as any).brand) : ''
      const sku = (it as any).sku ? escapeHtml((it as any).sku) : ''
      const cost = Number(it.unitCost ?? it.unit_cost ?? 0)
      const rowSubtotal = Number(it.subtotal || qty * cost)

      return `
      <tr style="border-bottom: 1px solid #e5e7eb; font-size: 11px;">
        <td style="padding: 8px 10px; text-align: center; font-weight: 700; color: #4b5563;">${idx + 1}</td>
        <td style="padding: 8px 10px; text-align: center; font-weight: 800; font-size: 12px; color: #111827;">${qty}</td>
        <td style="padding: 8px 10px; text-align: center; font-weight: 700; color: #b45309; background: #fffbeb;">${size}</td>
        <td style="padding: 8px 10px; vertical-align: middle;">
          <div style="font-weight: 700; color: #111827; font-size: 12px;">${name}</div>
          <div style="font-size: 10px; color: #6b7280; margin-top: 2px;">
            ${brand ? `<span>Marca: ${brand}</span>` : ''}
            ${brand && sku ? ' &bull; ' : ''}
            ${sku ? `<span>SKU: ${sku}</span>` : ''}
          </div>
        </td>
        <td style="padding: 8px 10px; text-align: right; font-family: 'Courier New', monospace; font-weight: 600; color: #374151;">
          ${formatMoney(cost)}
        </td>
        <td style="padding: 8px 10px; text-align: right; font-family: 'Courier New', monospace; font-weight: 800; color: #111827;">
          ${formatMoney(rowSubtotal)}
        </td>
      </tr>
      `
    })
    .join('')

  return `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>Orden de Compra #${orderNumber} — Infinite Smells SRL</title>
  <style>
    @page {
      size: letter portrait;
      margin: 12mm 15mm;
    }
    *, *::before, *::after {
      box-sizing: border-box;
    }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff !important;
      color: #111827 !important;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      font-size: 11px;
      line-height: 1.4;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .page-container {
      max-width: 800px;
      margin: 0 auto;
      padding: 24px;
      background: #ffffff;
    }
    @media screen {
      body {
        background: #f3f4f6 !important;
        padding: 24px 12px;
      }
      .page-container {
        border-radius: 8px;
        box-shadow: 0 4px 20px rgba(0, 0, 0, 0.08);
      }
      .screen-actions {
        display: flex;
        justify-content: flex-end;
        gap: 12px;
        max-width: 800px;
        margin: 0 auto 16px auto;
      }
      .screen-btn {
        background: #111827;
        color: #ffffff;
        border: none;
        padding: 8px 16px;
        border-radius: 6px;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }
      .screen-btn:hover {
        background: #374151;
      }
      .screen-btn-secondary {
        background: #ffffff;
        color: #374151;
        border: 1px solid #d1d5db;
      }
      .screen-btn-secondary:hover {
        background: #f9fafb;
      }
    }
    @media print {
      .screen-actions {
        display: none !important;
      }
      body {
        background: #ffffff !important;
        padding: 0 !important;
      }
      .page-container {
        padding: 0 !important;
        box-shadow: none !important;
        max-width: 100% !important;
      }
    }
    .header-box {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #111827;
      padding-bottom: 16px;
      margin-bottom: 20px;
    }
    .company-title {
      font-size: 20px;
      font-weight: 900;
      letter-spacing: 0.5px;
      color: #111827;
      margin: 0 0 4px 0;
    }
    .company-subtitle {
      font-size: 11px;
      color: #4b5563;
      margin: 2px 0;
    }
    .order-badge-title {
      text-align: right;
    }
    .doc-type {
      font-size: 18px;
      font-weight: 900;
      color: #111827;
      letter-spacing: 0.5px;
      margin: 0;
    }
    .doc-number {
      font-size: 16px;
      font-weight: 800;
      color: #b45309;
      font-family: 'Courier New', monospace;
      margin: 2px 0;
    }
    .doc-meta {
      font-size: 11px;
      color: #4b5563;
      margin: 2px 0;
    }
    .status-pill {
      display: inline-block;
      margin-top: 4px;
      padding: 3px 10px;
      border-radius: 9999px;
      font-size: 10px;
      font-weight: 800;
      letter-spacing: 0.5px;
      text-transform: uppercase;
      border: 1px solid ${statusColor};
      color: ${statusColor};
      background: #ffffff;
    }
    .info-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 16px;
      margin-bottom: 20px;
    }
    .info-card {
      border: 1px solid #e5e7eb;
      border-radius: 6px;
      padding: 12px 14px;
      background: #f9fafb;
    }
    .info-card-title {
      font-size: 10px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      color: #6b7280;
      margin-bottom: 6px;
      border-bottom: 1px solid #e5e7eb;
      padding-bottom: 4px;
    }
    .info-card-text {
      font-size: 11px;
      color: #1f2937;
      margin: 3px 0;
    }
    .info-card-text strong {
      color: #111827;
    }
    .table-container {
      margin-bottom: 20px;
      border: 1px solid #e5e7eb;
      border-radius: 6px;
      overflow: hidden;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      text-align: left;
    }
    thead th {
      background: #f3f4f6;
      color: #374151;
      font-size: 10px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      padding: 8px 10px;
      border-bottom: 2px solid #e5e7eb;
    }
    .summary-grid {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 20px;
      margin-bottom: 24px;
    }
    .notes-box {
      flex: 1;
      border: 1px solid #e5e7eb;
      border-radius: 6px;
      padding: 10px 12px;
      background: #f9fafb;
      min-height: 80px;
    }
    .notes-box-title {
      font-size: 10px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      color: #6b7280;
      margin-bottom: 4px;
    }
    .totals-box {
      width: 280px;
      border: 1px solid #e5e7eb;
      border-radius: 6px;
      overflow: hidden;
    }
    .totals-row {
      display: flex;
      justify-content: space-between;
      padding: 6px 12px;
      font-size: 11px;
      color: #4b5563;
      border-bottom: 1px solid #f3f4f6;
    }
    .totals-row.grand-total {
      background: #111827;
      color: #ffffff;
      font-weight: 900;
      font-size: 13px;
      border-bottom: none;
      padding: 10px 12px;
    }
    .signatures-grid {
      display: grid;
      grid-template-columns: 1fr 1fr 1fr;
      gap: 24px;
      margin-top: 40px;
      padding-top: 16px;
      border-top: 1px solid #e5e7eb;
    }
    .signature-slot {
      text-align: center;
    }
    .signature-line {
      border-top: 1px solid #9ca3af;
      margin-bottom: 6px;
      height: 1px;
    }
    .signature-label {
      font-size: 10px;
      font-weight: 700;
      color: #4b5563;
      text-transform: uppercase;
    }
    .footer-note {
      text-align: center;
      font-size: 9px;
      color: #9ca3af;
      margin-top: 24px;
      border-top: 1px dashed #e5e7eb;
      padding-top: 8px;
    }
  </style>
</head>
<body>
  <div class="screen-actions">
    <button class="screen-btn screen-btn-secondary" onclick="window.close()">Cerrar</button>
    <button class="screen-btn" onclick="window.print()">🖨️ Imprimir / Guardar como PDF</button>
  </div>

  <div class="page-container">
    <!-- ENCABEZADO -->
    <div class="header-box">
      <div>
        <h1 class="company-title">INFINITE SMELLS SRL</h1>
        <div class="company-subtitle">Perfumería Fina &amp; Distribución Mayorista</div>
        <div class="company-subtitle"><strong>RNC:</strong> 132-45678-9</div>
        <div class="company-subtitle">Santo Domingo, República Dominicana &bull; Tel: (809) 555-0199</div>
      </div>
      <div class="order-badge-title">
        <h2 class="doc-type">ORDEN DE COMPRA</h2>
        <div class="doc-number">#${orderNumber}</div>
        <div class="doc-meta"><strong>Fecha:</strong> ${dateFormatted}</div>
        <div>
          <span class="status-pill">${statusLabel}</span>
        </div>
      </div>
    </div>

    <!-- DATOS DE PROVEEDOR Y ENTREGA -->
    <div class="info-grid">
      <div class="info-card">
        <div class="info-card-title">Datos del Proveedor (Suplidor)</div>
        <div class="info-card-text"><strong>Razón Social:</strong> ${supplierName}</div>
        <div class="info-card-text"><strong>RNC / Cédula:</strong> ${supplierRnc}</div>
        ${supplierContact ? `<div class="info-card-text"><strong>Contacto:</strong> ${supplierContact}</div>` : ''}
        <div class="info-card-text"><strong>Teléfono:</strong> ${supplierPhone}</div>
        <div class="info-card-text"><strong>Correo:</strong> ${supplierEmail}</div>
        ${supplierAddress ? `<div class="info-card-text"><strong>Dirección:</strong> ${supplierAddress}</div>` : ''}
      </div>

      <div class="info-card">
        <div class="info-card-title">Destino de Entrega &amp; Facturación</div>
        <div class="info-card-text"><strong>Entregar en:</strong> ${storeName}</div>
        <div class="info-card-text"><strong>Consignatario:</strong> Infinite Smells SRL</div>
        <div class="info-card-text"><strong>RNC Empresa:</strong> 132-45678-9</div>
        ${invoiceNumber ? `<div class="info-card-text"><strong>No. Factura Suplidor:</strong> <span style="font-family: 'Courier New', monospace; font-weight: 700; color: #059669;">${invoiceNumber}</span></div>` : ''}
        <div class="info-card-text" style="color: #6b7280; font-size: 10px; margin-top: 6px;">
          * Favor de remitir factura y conduce al momento del despacho.
        </div>
      </div>
    </div>

    <!-- TABLA DE PRODUCTOS -->
    <div class="table-container">
      <table>
        <thead>
          <tr>
            <th style="width: 35px; text-align: center;">#</th>
            <th style="width: 50px; text-align: center;">Cant.</th>
            <th style="width: 75px; text-align: center;">Size</th>
            <th>Descripción del Producto / Fragancia</th>
            <th style="width: 110px; text-align: right;">Costo Unit.</th>
            <th style="width: 120px; text-align: right;">Importe</th>
          </tr>
        </thead>
        <tbody>
          ${itemsHtml.length > 0 ? itemsHtml : '<tr><td colspan="6" style="padding: 20px; text-align: center; color: #9ca3af;">No se especificaron productos en la orden.</td></tr>'}
        </tbody>
      </table>
    </div>

    <!-- RESUMEN FINANCIERO Y NOTAS -->
    <div class="summary-grid">
      <div class="notes-box">
        <div class="notes-box-title">Observaciones / Condiciones Comerciales</div>
        <div style="font-size: 11px; color: #374151; white-space: pre-wrap;">${cleanNotes || 'Favor despachar según las cantidades y presentaciones (Size) estipuladas. Notificar cualquier variación de costos previa entrega.'}</div>
      </div>

      <div class="totals-box">
        <div class="totals-row">
          <span>Subtotal Fragancias:</span>
          <span style="font-family: 'Courier New', monospace; font-weight: 600;">${formatMoney(subtotalProducts)}</span>
        </div>
        ${
          handlingCost > 0
            ? `
        <div class="totals-row">
          <span>+ Manejo / Embalaje:</span>
          <span style="font-family: 'Courier New', monospace; color: #b45309; font-weight: 600;">+${formatMoney(handlingCost)}</span>
        </div>
        `
            : ''
        }
        ${
          shippingCost > 0
            ? `
        <div class="totals-row">
          <span>+ Envío / Flete:</span>
          <span style="font-family: 'Courier New', monospace; color: #b45309; font-weight: 600;">+${formatMoney(shippingCost)}</span>
        </div>
        `
            : ''
        }
        <div class="totals-row grand-total">
          <span>TOTAL GENERAL:</span>
          <span style="font-family: 'Courier New', monospace;">${formatMoney(total)}</span>
        </div>
      </div>
    </div>

    <!-- FIRMAS DE AUTORIZACIÓN -->
    <div class="signatures-grid">
      <div class="signature-slot">
        <div style="height: 35px;"></div>
        <div class="signature-line"></div>
        <div class="signature-label">Elaborado por (Compras)</div>
      </div>
      <div class="signature-slot">
        <div style="height: 35px;"></div>
        <div class="signature-line"></div>
        <div class="signature-label">Aprobado / Gerencia</div>
      </div>
      <div class="signature-slot">
        <div style="height: 35px;"></div>
        <div class="signature-line"></div>
        <div class="signature-label">Recibido por (Proveedor)</div>
      </div>
    </div>

    <!-- NOTA AL PIE -->
    <div class="footer-note">
      Documento emitido electrónicamente por el sistema ERP de Infinite Smells SRL &bull; Válido para trámite de importación y recepción de almacén.
    </div>
  </div>

  <script>
    window.onload = function() {
      // Auto disparar impresion en cuanto cargue el documento
      setTimeout(function() {
        window.focus();
        window.print();
      }, 300);
    };
  </script>
</body>
</html>
  `
}

export function printPurchaseOrder(order: PurchaseOrderDocPayload) {
  const html = generatePurchaseOrderHtml(order)
  const printWindow = window.open('', '_blank', 'width=880,height=920')
  if (!printWindow) {
    alert('Por favor permite las ventanas emergentes en tu navegador para ver e imprimir la orden de compra.')
    return
  }

  printWindow.document.open()
  printWindow.document.write(html)
  printWindow.document.close()
}
