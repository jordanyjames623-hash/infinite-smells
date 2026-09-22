'use client'

import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import type { OrderStatus } from '@/lib/types'

export const th = 'px-4 py-3 text-left text-[11px] font-medium uppercase tracking-wider text-black/45'
export const td = 'px-4 py-3 align-middle'

export function PageTitle({ title, sub, actions }: { title: string; sub?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-display text-4xl font-semibold text-army-950">{title}</h1>
        {sub && <p className="mt-1 text-sm text-black/50">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function Modal({
  title,
  onClose,
  children,
  footer,
  wide = false,
}: {
  title: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  wide?: boolean
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-army-950/50 p-0 backdrop-blur-sm sm:items-center sm:p-6"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className={`flex max-h-[92vh] w-full animate-sheet-in flex-col overflow-hidden rounded-t-[28px] border border-black/5 bg-sand-50 shadow-lift sm:rounded-[28px] ${
          wide ? 'sm:max-w-3xl' : 'sm:max-w-xl'
        }`}
      >
        <div className="flex items-center justify-between border-b border-black/5 px-6 py-4">
          <h2 className="font-display text-2xl font-semibold text-army-950">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="grid h-9 w-9 place-items-center rounded-full hover:bg-black/5">
            <X size={18} />
          </button>
        </div>
        <div className="overflow-y-auto px-6 py-5">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-black/5 bg-white/60 px-6 py-4">{footer}</div>}
      </div>
    </div>
  )
}

export function Field({ label, children, hint, className = '' }: { label: string; children: ReactNode; hint?: string; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-army-700">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-black/40">{hint}</span>}
    </label>
  )
}

const tones = {
  gray: 'bg-black/5 text-black/60',
  green: 'bg-army-100 text-army-800',
  amber: 'bg-amber-100 text-amber-900',
  red: 'bg-red-100 text-red-800',
  blue: 'bg-sky-100 text-sky-800',
} as const

export function Badge({ tone = 'gray', children }: { tone?: keyof typeof tones; children: ReactNode }) {
  return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-medium ${tones[tone]}`}>{children}</span>
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: string }) {
  return (
    <div className="card p-5">
      <p className="text-xs uppercase tracking-wider text-black/45">{label}</p>
      <p className="mt-2 font-display text-4xl font-semibold text-army-900">{value}</p>
      {sub && <p className="mt-1 text-xs text-black/40">{sub}</p>}
    </div>
  )
}

export function Loading({ error }: { error?: string | null }) {
  if (error) return <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>
  return <p className="py-10 text-center text-sm text-black/40">Cargando…</p>
}

export function Empty({ text }: { text: string }) {
  return <p className="card px-6 py-12 text-center text-sm text-black/45">{text}</p>
}

export const statusTone = (s: OrderStatus) =>
  s === 'delivered' ? 'green' : s === 'cancelled' ? 'red' : s === 'pending' ? 'amber' : 'blue'
