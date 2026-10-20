'use client'

import { useMemo, useState } from 'react'
import { Printer, MessageCircle, X, Check, FileText, Building2, Phone } from 'lucide-react'
import type { Invoice } from '@/lib/types'
import { money, waLink } from '@/lib/format'
import { printInvoiceDocument } from '@/lib/receipt'

interface InvoiceModalProps {
  invoice: Invoice
  onClose: () => void
}

export function InvoiceModal({ invoice, onClose }: InvoiceModalProps) {
  const isQuotation = invoice.type === 'cotizacion'
  const documentTitle = isQuotation ? 'COTIZACIÓN' : 'FACTURA DE VENTA'

  const [customerPhone, setCustomerPhone] = useState(invoice.data.customer?.phone || '')

  const issuedDate = useMemo(() => {
    const d = new Date(invoice.issued_at)
    if (isNaN(d.getTime())) return new Date()
    return d
  }, [invoice.issued_at])

  const dateStr = issuedDate.toLocaleDateString('es-DO', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
  const timeStr = issuedDate.toLocaleTimeString('es-DO', {
    hour: '2-digit',
    minute: '2-digit',
  })

  // Mensaje estructurado y limpio para compartir por WhatsApp
  const whatsappMessage = useMemo(() => {
    const { company, customer, lines, subtotal, discount, total, payment_method, validity_note } = invoice.data

    const itemsSummary = (lines || [])
      .map(
        (l) =>
          `• ${l.quantity}x ${l.description} — RD$ ${Number(l.amount).toLocaleString('es-DO', {
            minimumFractionDigits: 2,
          })}`,
      )
      .join('\n')

    const discountLine =
      discount > 0
        ? `\nDescuento: −RD$ ${Number(discount).toLocaleString('es-DO', { minimumFractionDigits: 2 })}`
        : ''

    const paymentLine =
      payment_method && !isQuotation ? `\nMétodo de pago: ${payment_method.toUpperCase()}` : ''

    const validityLine = validity_note ? `\n_${validity_note}_` : ''

    return `*${documentTitle} - ${company.name}*
No: *${invoice.number}*
Fecha: ${dateStr}, ${timeStr}
Cliente: ${customer.name || 'Consumidor Final'}

*Detalle:*
${itemsSummary}

Subtotal: RD$ ${Number(subtotal).toLocaleString('es-DO', { minimumFractionDigits: 2 })}${discountLine}
*TOTAL: RD$ ${Number(total).toLocaleString('es-DO', { minimumFractionDigits: 2 })}*${paymentLine}${validityLine}

¡Muchas gracias por su preferencia!`
  }, [invoice, documentTitle, dateStr, timeStr, isQuotation])

  const whatsappHref = useMemo(() => {
    const cleanPhone = customerPhone.trim()
    if (cleanPhone) {
      return waLink(cleanPhone, whatsappMessage)
    }
    return `https://wa.me/?text=${encodeURIComponent(whatsappMessage)}`
  }, [customerPhone, whatsappMessage])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-4 backdrop-blur-md animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-[32px] border border-white/15 bg-[#0b1712] p-5 sm:p-7 shadow-2xl space-y-4 animate-sheet-in max-h-[94vh] flex flex-col justify-between overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabecera del Modal */}
        <div className="flex items-center justify-between border-b border-white/10 pb-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div
              className={`grid h-9 w-9 place-items-center rounded-xl font-bold shadow-sm ${
                isQuotation
                  ? 'bg-amber-500/20 border border-amber-500/40 text-amber-300'
                  : 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300'
              }`}
            >
              <FileText size={18} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-display text-base sm:text-lg font-bold text-sand-50">
                  {documentTitle}
                </span>
                <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-sand-200">
                  {invoice.number}
                </span>
              </div>
              <p className="text-[11px] text-sand-200/50">
                Documento emitido y guardado correctamente en el sistema
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="grid h-8 w-8 place-items-center rounded-full text-sand-200/60 hover:bg-white/10 hover:text-white transition"
          >
            <X size={16} />
          </button>
        </div>

        {/* Vista previa tipo Ticket Recibo (Scrollable) */}
        <div className="flex-1 overflow-y-auto pr-1">
          <div className="rounded-2xl border border-black/10 bg-white p-5 text-black font-mono text-xs shadow-inner space-y-3">
            {/* Cabecera de la Empresa */}
            <div className="text-center space-y-1">
              {invoice.data.company.logo_url && (
                <img
                  src={invoice.data.company.logo_url}
                  alt={invoice.data.company.name}
                  className="max-h-11 max-w-[150px] mx-auto object-contain mb-1"
                  onError={(e) => {
                    ;(e.target as HTMLElement).style.display = 'none'
                  }}
                />
              )}
              <h3 className="font-black text-sm uppercase tracking-wider text-black">
                {invoice.data.company.name}
              </h3>
              <div className="font-black text-xs tracking-wider text-gray-900 uppercase">
                {documentTitle}
              </div>
              <div className="font-bold text-xs font-mono text-black">
                {invoice.number}
              </div>
              {invoice.data.company.phone && (
                <div className="text-[10px] text-gray-600">Tel: {invoice.data.company.phone}</div>
              )}
              {invoice.data.company.address && (
                <div className="text-[9.5px] text-gray-500">{invoice.data.company.address}</div>
              )}
              {invoice.data.company.rnc && (
                <div className="text-[9.5px] text-gray-500">RNC: {invoice.data.company.rnc}</div>
              )}
            </div>

            <div className="border-t border-dashed border-black/30 pt-2 space-y-0.5 text-[11px]">
              <div>
                <span className="font-bold">Fecha:</span> {dateStr}{' '}
                <span className="font-bold ml-2">Hora:</span> {timeStr}
              </div>
              <div>
                <span className="font-bold">Cliente:</span>{' '}
                {invoice.data.customer.name || 'Consumidor Final'}
              </div>
              {invoice.data.customer.phone && (
                <div>
                  <span className="font-bold">Teléfono:</span> {invoice.data.customer.phone}
                </div>
              )}
              {invoice.data.payment_method && !isQuotation && (
                <div>
                  <span className="font-bold">Pago:</span> {invoice.data.payment_method.toUpperCase()}
                </div>
              )}
            </div>

            {/* Tabla de Artículos */}
            <div className="border-t border-dashed border-black/30 pt-2">
              <div className="flex justify-between font-bold text-[10px] uppercase border-b border-dashed border-black/20 pb-1">
                <span>CANT / ARTÍCULO</span>
                <span>TOTAL</span>
              </div>
              <div className="space-y-1.5 pt-1.5 max-h-48 overflow-y-auto pr-1">
                {(invoice.data.lines || []).map((l, idx) => (
                  <div key={idx} className="flex justify-between text-[11px] leading-tight">
                    <div className="pr-2">
                      <div className="font-bold">{l.description}</div>
                      {l.sku && <div className="text-[9px] text-gray-500">SKU: {l.sku}</div>}
                      <div className="text-[10px] text-gray-600">
                        {l.quantity} x {money(l.unit_price)}
                      </div>
                    </div>
                    <div className="font-bold whitespace-nowrap">{money(l.amount)}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Totales */}
            <div className="border-t border-dashed border-black/30 pt-2 space-y-1 text-[11px]">
              <div className="flex justify-between">
                <span>Subtotal:</span>
                <span className="font-bold">{money(invoice.data.subtotal)}</span>
              </div>
              {invoice.data.discount > 0 && (
                <div className="flex justify-between text-red-700">
                  <span>Descuento:</span>
                  <span className="font-bold">−{money(invoice.data.discount)}</span>
                </div>
              )}
              <div className="flex justify-between text-sm font-black border-t border-black/20 pt-1">
                <span>{isQuotation ? 'TOTAL COTIZADO:' : 'TOTAL:'}</span>
                <span>{money(invoice.data.total)}</span>
              </div>
            </div>

            {/* Notas adicionales */}
            {invoice.data.notes && (
              <div className="border-t border-dashed border-black/30 pt-2 text-[10px] text-gray-700">
                <span className="font-bold">Notas:</span> {invoice.data.notes}
              </div>
            )}

            {/* Pie de Validez y Agradecimiento */}
            <div className="border-t border-double border-black/40 pt-2.5 text-center space-y-0.5">
              {isQuotation ? (
                <>
                  <div className="font-black text-[10px] uppercase tracking-wide">
                    Los precios pueden variar
                  </div>
                  <div className="font-bold text-[10px] text-gray-800">
                    {invoice.data.validity_note || 'Cotización válida por una semana (7 días)'}
                  </div>
                  <div className="text-[9px] text-gray-500 mt-1">
                    Gracias por cotizar con {invoice.data.company.name}
                  </div>
                </>
              ) : (
                <>
                  <div className="font-black text-[11px]">¡Gracias por su compra!</div>
                  <div className="text-[9px] text-gray-500">Vuelva pronto</div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Acciones del Modal: Imprimir, WhatsApp, Cerrar */}
        <div className="shrink-0 space-y-3 pt-2 border-t border-white/10">
          {/* Teléfono opcional si no vino prellenado */}
          {!invoice.data.customer?.phone && (
            <div className="flex items-center gap-2 bg-white/[0.03] border border-white/10 rounded-2xl px-3 py-1.5 text-xs">
              <Phone size={13} className="text-sand-200/50 shrink-0" />
              <input
                type="text"
                placeholder="Teléfono del cliente para WhatsApp (ej: 809 555 1234)"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                className="bg-transparent text-xs text-sand-50 placeholder:text-sand-200/40 outline-none flex-1 font-mono"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {/* Botón Imprimir */}
            <button
              type="button"
              onClick={() => printInvoiceDocument(invoice)}
              className="flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-3 text-xs shadow-lift transition active:scale-95 border border-emerald-400/30 cursor-pointer"
            >
              <Printer size={16} />
              <span>Imprimir Documento</span>
            </button>

            {/* Botón Compartir por WhatsApp */}
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-2 rounded-2xl bg-[#25D366] hover:bg-[#20ba5a] text-white font-bold py-3 text-xs shadow transition active:scale-95 text-center"
            >
              <MessageCircle size={16} />
              <span>Compartir por WhatsApp</span>
            </a>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 rounded-2xl border border-white/10 bg-white/[0.04] hover:bg-white/10 text-sand-200/80 font-semibold text-xs transition active:scale-98"
          >
            Cerrar y seguir trabajando
          </button>
        </div>
      </div>
    </div>
  )
}
