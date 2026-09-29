'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
  HelpCircle,
  MessageSquare,
  Send,
  CheckCircle2,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Cpu,
  Wifi,
  Database,
  ExternalLink,
  Sparkles,
  LifeBuoy,
  PhoneCall,
  Clock,
} from 'lucide-react'
import { useAdmin } from '@/components/admin/AdminContext'

export default function SoporteGeneralPage() {
  const { company, profile, stores, storeId, toast } = useAdmin()

  // Formulario de ticket
  const [subject, setSubject] = useState('')
  const [category, setCategory] = useState('pos')
  const [priority, setPriority] = useState('normal')
  const [message, setMessage] = useState('')
  const [ticketSent, setTicketSent] = useState(false)

  // Acordeón de FAQs
  const [openFaq, setOpenFaq] = useState<number | null>(null)

  const currentStore = stores.find((s) => s.id === storeId)?.name || 'Sucursal Principal'

  const handleOpenWhatsAppSupport = () => {
    const text = encodeURIComponent(
      `Hola Soporte Infinite Smells, necesito asistencia técnica:\n\n` +
        `🏢 Negocio: ${company?.name || 'Infinite Smells'}\n` +
        `📍 Sucursal: ${currentStore}\n` +
        `👤 Usuario: ${profile?.full_name || profile?.email || 'Administrador'}\n` +
        `🗓️ Fecha: ${new Date().toLocaleDateString('es-DO')}\n\n` +
        `Detalle de mi consulta: `,
    )
    window.open(`https://wa.me/18092498196?text=${text}`, '_blank')
  }

  const handleSendTicket = (e: React.FormEvent) => {
    e.preventDefault()
    if (!subject.trim() || !message.trim()) {
      return toast('Por favor completa el asunto y la descripción', 'err')
    }

    const priorityLabel = priority === 'urgente' ? '🔴 Urgente' : priority === 'alta' ? '🟠 Alta' : '🟢 Normal'
    const categoryLabel =
      category === 'pos'
        ? 'Punto de Venta / Caja'
        : category === 'inventario'
          ? 'Inventario / Decants'
          : category === 'pedidos'
            ? 'Catálogo Web / Pedidos'
            : category === 'contabilidad'
              ? 'Contabilidad / Finanzas'
              : 'Otra consulta'

    const ticketMsg =
      `🚨 *Nuevo Ticket de Soporte Técnico - Infinite Platform*\n\n` +
      `📌 *Asunto:* ${subject.trim()}\n` +
      `🏷️ *Área:* ${categoryLabel}\n` +
      `⚡ *Prioridad:* ${priorityLabel}\n` +
      `🏢 *Negocio:* ${company?.name || 'Infinite Smells'}\n` +
      `📍 *Sucursal:* ${currentStore}\n` +
      `👤 *Reportado por:* ${profile?.full_name || profile?.email || 'Administrador'}\n` +
      `🗓️ *Fecha:* ${new Date().toLocaleDateString('es-DO')}\n\n` +
      `📝 *Descripción del problema:*\n${message.trim()}`

    window.open(`https://wa.me/18092498196?text=${encodeURIComponent(ticketMsg)}`, '_blank')
    setTicketSent(true)
    toast('Reporte enviado a WhatsApp de Soporte (+1 809-249-8196)')
    setTimeout(() => {
      setSubject('')
      setMessage('')
      setTicketSent(false)
    }, 4000)
  }

  const FAQS = [
    {
      q: '¿Cómo anular una venta o corregir un ticket cobrado por error?',
      a: 'Ve a Pedidos, localiza la orden correspondiente y selecciona Cambiar Estado a "Cancelado". Si la orden incluyó movimiento de inventario, las existencias se reintegrarán automáticamente.',
    },
    {
      q: '¿Cómo funciona la venta de decants respecto al stock de botellas?',
      a: 'En el módulo de Decants puedes vincular una botella madre (ej. 100ml). Cada vez que vendes un decant de 5ml o 10ml, el sistema deduce exactamente los mililitros consumidos del frasco matriz.',
    },
    {
      q: '¿Qué hacer si un pago por transferencia no se refleja de inmediato?',
      a: 'En el Punto de Venta puedes dejar la orden en estado "Pendiente" y adjuntar el comprobante o referencia bancaria una vez tu banco confirme el depósito.',
    },
    {
      q: '¿Cómo compartir un comprobante de venta por WhatsApp con el cliente?',
      a: 'Al finalizar cualquier venta en el Punto de Venta (POS) o desde el detalle de la orden en Pedidos, presiona el botón verde "Enviar por WhatsApp" para generar el ticket digital con formato profesional.',
    },
  ]

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-20 animate-fade-in">
      {/* CABECERA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <span className="text-xs font-mono font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
            <LifeBuoy size={14} /> Centro de Ayuda & Asistencia
          </span>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-sand-50 mt-1">
            Soporte General
          </h1>
          <p className="text-xs sm:text-sm text-sand-200/60 mt-1">
            Asistencia en tiempo real, resolución de incidencias, guías operativas y diagnóstico de tu plataforma.
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenWhatsAppSupport}
          className="flex items-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-4 py-2.5 text-xs shadow-lift transition active:scale-95 shrink-0"
        >
          <PhoneCall size={15} />
          <span>Soporte por WhatsApp (809-249-8196)</span>
        </button>
      </div>

      {/* BANNER ASISTENCIA PRIORITARIA */}
      <div className="relative overflow-hidden rounded-3xl border border-emerald-500/30 bg-gradient-to-r from-emerald-950/40 via-army-900/30 to-black/40 p-6 backdrop-blur-xl shadow-lift">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5 max-w-md">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-mono font-bold text-emerald-300">
              <Sparkles size={11} /> Canal VIP 24/7
            </span>
            <h3 className="font-display text-lg font-bold text-sand-50">
              ¿Tienes una duda urgente en mostrador?
            </h3>
            <p className="text-xs text-sand-200/70 leading-relaxed">
              Nuestro equipo técnico está listo para ayudarte con cuadres de caja, pedidos, sincronización o configuración.
            </p>
          </div>

          <button
            type="button"
            onClick={handleOpenWhatsAppSupport}
            className="flex items-center justify-center gap-2 rounded-2xl bg-emerald-500 hover:bg-emerald-400 !text-black font-extrabold px-6 py-3.5 text-xs shadow-lift transition active:scale-95 border border-emerald-400"
          >
            <span className="!text-black font-extrabold">Iniciar chat de ayuda</span>
            <ExternalLink size={15} className="!text-black stroke-[2.5]" />
          </button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        {/* COLUMNA 1: FORMULARIO DE TICKET */}
        <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur-xl space-y-4">
          <div className="flex items-center gap-2.5 border-b border-white/10 pb-3">
            <MessageSquare size={18} className="text-emerald-400" />
            <h2 className="font-display text-base font-bold text-sand-50">Enviar reporte o solicitud</h2>
          </div>

          {ticketSent ? (
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/20 p-6 text-center space-y-2 animate-fade-in">
              <CheckCircle2 size={36} className="text-emerald-400 mx-auto" />
              <h4 className="font-display text-base font-bold text-sand-50">¡Ticket enviado con éxito!</h4>
              <p className="text-xs text-sand-200/70">
                Hemos recibido tu solicitud. Nuestro equipo técnico revisará el caso y se comunicará a tu correo en breve.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSendTicket} className="space-y-3.5">
              <div>
                <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">Asunto de la consulta</label>
                <input
                  type="text"
                  placeholder="Ej. Duda con cuadre de lote en tarjetas"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-sand-50 outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">Área / Módulo</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-sand-50 outline-none cursor-pointer"
                  >
                    <option value="pos" className="bg-[#07130b]">Punto de Venta / Caja</option>
                    <option value="inventario" className="bg-[#07130b]">Inventario / Decants</option>
                    <option value="pedidos" className="bg-[#07130b]">Catálogo Web / Pedidos</option>
                    <option value="contabilidad" className="bg-[#07130b]">Contabilidad / Finanzas</option>
                    <option value="otro" className="bg-[#07130b]">Otra consulta</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">Prioridad</label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-sand-50 outline-none cursor-pointer"
                  >
                    <option value="normal" className="bg-[#07130b]">Normal</option>
                    <option value="alta" className="bg-[#07130b]">Alta (Operativa)</option>
                    <option value="urgente" className="bg-[#07130b]">Urgente (Bloqueo)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">Descripción del problema</label>
                <textarea
                  rows={4}
                  placeholder="Detalla qué estabas haciendo y qué mensaje o situación observaste..."
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-black/40 p-3 text-xs text-sand-50 outline-none focus:border-emerald-500 resize-none"
                />
              </div>

              <button
                type="submit"
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-2.5 text-xs shadow transition active:scale-95"
              >
                <Send size={14} />
                <span>Enviar reporte a Soporte Técnico</span>
              </button>
            </form>
          )}
        </div>

        {/* COLUMNA 2: GUÍAS RÁPIDAS & SALUD DEL SISTEMA */}
        <div className="space-y-4">
          {/* BASE DE CONOCIMIENTO */}
          <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-xl space-y-3">
            <div className="flex items-center gap-2 border-b border-white/10 pb-2.5">
              <BookOpen size={16} className="text-sand-100" />
              <h3 className="font-display text-sm font-bold text-sand-50">Preguntas frecuentes</h3>
            </div>

            <div className="space-y-2">
              {FAQS.map((faq, idx) => {
                const isOpen = openFaq === idx
                return (
                  <div key={idx} className="rounded-2xl border border-white/10 bg-black/20 overflow-hidden text-xs">
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="w-full flex items-center justify-between p-3 text-left font-semibold text-sand-100 hover:text-white"
                    >
                      <span className="pr-2">{faq.q}</span>
                      {isOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                    </button>
                    {isOpen && (
                      <div className="p-3 pt-0 text-sand-200/70 leading-relaxed border-t border-white/5 animate-fade-in">
                        {faq.a}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>

          {/* DIAGNÓSTICO DEL SISTEMA */}
          <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-xl space-y-3 text-xs">
            <div className="flex items-center gap-2 border-b border-white/10 pb-2.5">
              <Cpu size={16} className="text-emerald-400" />
              <h3 className="font-display text-sm font-bold text-sand-50">Estado de la plataforma</h3>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-sand-200/70">
                  <Database size={13} className="text-emerald-400" /> Base de Datos (Supabase)
                </span>
                <span className="flex items-center gap-1 font-mono font-bold text-emerald-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" /> Operativo
                </span>
              </div>

              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-sand-200/70">
                  <Wifi size={13} className="text-emerald-400" /> Enlace de Servidor (Vercel)
                </span>
                <span className="font-mono text-emerald-400">Activo (Ready)</span>
              </div>

              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-sand-200/70">
                  <Clock size={13} className="text-sand-200/50" /> Versión de Plataforma
                </span>
                <span className="font-mono text-sand-200/60">v2.6 Enterprise</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
