'use client'

import { useState, useRef, useEffect } from 'react'
import {
  Sparkles,
  Send,
  Loader2,
  Bot,
  User,
  TrendingUp,
  Boxes,
  Award,
  CreditCard,
  RefreshCw,
  Copy,
  Check,
} from 'lucide-react'
import { useAdmin } from '@/components/admin/AdminContext'
import { PageTitle, LiquidCard } from '@/components/admin/ui'

interface Message {
  role: 'user' | 'model'
  content: string
  toolCalled?: string
  toolResult?: any
  time?: string
}

const SUGGESTIONS = [
  { text: '¿Cuánto vendí esta semana?', icon: TrendingUp },
  { text: '¿Qué productos tienen poco stock?', icon: Boxes },
  { text: '¿Cuáles son los productos más vendidos?', icon: Award },
  { text: '¿Quiénes tienen créditos o deudas pendientes?', icon: CreditCard },
  { text: '¿Cómo van las ventas de hoy?', icon: TrendingUp },
]

export default function AsistenteIAPage() {
  const { isManager, isAdmin, company } = useAdmin()
  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'model',
      content:
        '¡Dímelo, patrón! Aquí estoy pa’ lo que necesites saber del negocio: ventas, stock bajo, clientes, créditos y los más vendidos. ¿Qué chequeamos hoy?',
      time: new Date().toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit' }),
    },
  ])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null)
  const chatEndRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, loading])

  if (!isManager && !isAdmin) {
    return (
      <div className="mx-auto max-w-2xl py-16 text-center space-y-3">
        <div className="grid h-12 w-12 place-items-center rounded-2xl bg-amber-500/10 text-amber-400 mx-auto border border-amber-500/20">
          <Bot size={24} />
        </div>
        <h2 className="font-display text-2xl font-bold text-sand-50">Acceso Restringido</h2>
        <p className="text-xs text-sand-200/60 max-w-md mx-auto">
          El Asistente IA con acceso a métricas financieras, inventario y cuentas por cobrar está disponible únicamente para gerentes y administradores.
        </p>
      </div>
    )
  }

  async function handleSend(textToSend?: string) {
    const query = (textToSend || input).trim()
    if (!query || loading) return

    const now = new Date().toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit' })
    const userMsg: Message = { role: 'user', content: query, time: now }

    setMessages((prev) => [...prev, userMsg])
    setInput('')
    setLoading(true)

    try {
      // Historial para mantener contexto
      const history = messages.slice(-8).map((m) => ({
        role: m.role,
        content: m.content,
      }))

      const res = await fetch('/api/admin/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: query, history }),
      })

      const data = await res.json()

      if (!res.ok) {
        throw new Error(data.error || 'Error al consultar asistente')
      }

      const botMsg: Message = {
        role: 'model',
        content: data.reply || 'No recibí respuesta.',
        toolCalled: data.toolCalled,
        toolResult: data.toolResult,
        time: new Date().toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit' }),
      }

      setMessages((prev) => [...prev, botMsg])
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'model',
          content: `Hubo un inconveniente al consultar los datos: ${err.message || 'error desconocido'}. Verifica que GEMINI_API_KEY esté configurada en las variables de entorno.`,
          time: new Date().toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit' }),
        },
      ])
    } finally {
      setLoading(false)
      inputRef.current?.focus()
    }
  }

  function handleCopy(idx: number, text: string) {
    navigator.clipboard.writeText(text)
    setCopiedIndex(idx)
    setTimeout(() => setCopiedIndex(null), 2000)
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5 pb-12 animate-fade-in">
      <PageTitle
        title="Asistente IA · Negocio en Vivo"
        sub={`Consultas operativas y financieras con Gemini 1.5 Flash para ${company?.name || 'Infinite Smells'}`}
        actions={
          <button
            type="button"
            onClick={() => {
              setMessages([
                {
                  role: 'model',
                  content: 'Conversación reiniciada. ¿Qué otra cosa quieres chequear del negocio?',
                  time: new Date().toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit' }),
                },
              ])
            }}
            className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-sand-200/70 hover:text-white hover:bg-white/10 transition flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw size={12} />
            <span>Limpiar chat</span>
          </button>
        }
      />

      {/* CONTENEDOR DEL CHAT */}
      <LiquidCard className="flex flex-col h-[650px] p-0 overflow-hidden border border-white/10 shadow-lift">
        {/* CABECERA INTERNA */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-3.5 bg-white/[0.02]">
          <div className="flex items-center gap-2.5">
            <div className="grid h-8 w-8 place-items-center rounded-xl bg-gradient-to-tr from-emerald-600 to-army-800 text-white shadow-sm ring-1 ring-emerald-400/40">
              <Sparkles size={16} />
            </div>
            <div>
              <p className="font-semibold text-xs text-sand-50">Gemini 1.5 Flash · Asistente Ejecutivo</p>
              <p className="text-[10px] text-emerald-400 font-mono">Conectado a la base de datos en tiempo real</p>
            </div>
          </div>
          <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-mono px-2.5 py-0.5 font-bold">
            En vivo
          </span>
        </div>

        {/* ÁREA DE MENSAJES */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          {messages.map((m, idx) => {
            const isUser = m.role === 'user'
            return (
              <div
                key={idx}
                className={`flex gap-3 max-w-[88%] sm:max-w-[80%] ${
                  isUser ? 'ml-auto flex-row-reverse' : 'mr-auto'
                }`}
              >
                <div
                  className={`grid h-8 w-8 shrink-0 place-items-center rounded-xl text-xs font-bold ${
                    isUser
                      ? 'bg-army-700 text-sand-50 border border-white/10'
                      : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                  }`}
                >
                  {isUser ? <User size={15} /> : <Bot size={16} />}
                </div>

                <div className="space-y-1">
                  <div
                    className={`rounded-2xl p-4 text-xs leading-relaxed shadow-sm ${
                      isUser
                        ? 'bg-army-800 text-sand-50 rounded-tr-sm border border-white/10 font-medium'
                        : 'bg-white/[0.04] text-sand-100 rounded-tl-sm border border-white/[0.08] backdrop-blur-xl'
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{m.content}</p>

                    {/* Badge si se ejecutó una herramienta de datos */}
                    {m.toolCalled && (
                      <div className="mt-2.5 pt-2 border-t border-white/10 flex items-center justify-between text-[10px] text-emerald-400/90 font-mono">
                        <span>⚡ Datos obtenidos vía: {m.toolCalled}()</span>
                        <button
                          type="button"
                          onClick={() => handleCopy(idx, m.content)}
                          className="hover:text-white transition flex items-center gap-1 cursor-pointer"
                        >
                          {copiedIndex === idx ? <Check size={11} /> : <Copy size={11} />}
                          <span>{copiedIndex === idx ? 'Copiado' : 'Copiar'}</span>
                        </button>
                      </div>
                    )}
                  </div>

                  <span className={`text-[10px] text-sand-200/40 block font-mono ${isUser ? 'text-right' : 'text-left'}`}>
                    {m.time}
                  </span>
                </div>
              </div>
            )
          })}

          {loading && (
            <div className="flex gap-3 mr-auto max-w-[80%] animate-fade-in">
              <div className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                <Bot size={16} />
              </div>
              <div className="rounded-2xl rounded-tl-sm bg-white/[0.04] p-3.5 border border-white/[0.08] text-xs text-sand-200/70 flex items-center gap-2">
                <Loader2 size={14} className="animate-spin text-emerald-400" />
                <span>Consultando la base de datos y redactando respuesta…</span>
              </div>
            </div>
          )}

          <div ref={chatEndRef} />
        </div>

        {/* SUGERENCIAS RÁPIDAS */}
        <div className="border-t border-white/[0.06] bg-black/30 px-4 py-2.5 overflow-x-auto flex items-center gap-2 no-scrollbar">
          <span className="text-[10px] font-bold uppercase tracking-wider text-sand-200/40 shrink-0">
            Preguntas rápidas:
          </span>
          {SUGGESTIONS.map((s, i) => {
            const Icon = s.icon
            return (
              <button
                key={i}
                type="button"
                disabled={loading}
                onClick={() => handleSend(s.text)}
                className="whitespace-nowrap rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/10 text-sand-200/80 hover:text-sand-50 px-3 py-1.5 text-[11px] font-medium transition active:scale-95 flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
              >
                <Icon size={12} className="text-emerald-400" />
                <span>{s.text}</span>
              </button>
            )
          })}
        </div>

        {/* INPUT DE MENSAJE */}
        <div className="border-t border-white/[0.08] p-3 sm:p-4 bg-white/[0.02]">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              handleSend()
            }}
            className="flex items-center gap-2"
          >
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Pregúntale a Gemini sobre ventas, inventario, clientes o créditos..."
              disabled={loading}
              className="flex-1 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-xs text-sand-50 placeholder:text-sand-200/40 outline-none focus:border-emerald-500/50 transition"
              autoFocus
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold transition active:scale-95 disabled:opacity-40 disabled:hover:bg-emerald-600 cursor-pointer shadow-lift"
              title="Enviar mensaje"
            >
              {loading ? <Loader2 size={16} className="animate-spin" /> : <Send size={15} />}
            </button>
          </form>
        </div>
      </LiquidCard>
    </div>
  )
}
