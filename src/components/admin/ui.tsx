'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X, TrendingUp, TrendingDown } from 'lucide-react'
import type { OrderStatus } from '@/lib/types'

export const th = 'px-4 py-3.5 text-left text-[11px] font-semibold uppercase tracking-wider text-sand-200/80'
export const td = 'px-4 py-3.5 align-middle text-sand-100 font-medium'

export function PageTitle({
  title,
  sub,
  actions,
}: {
  title: string
  sub?: string
  actions?: ReactNode
}) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-6">
      <div>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-sand-50 sm:text-4xl">
          {title}
        </h1>
        {sub && <p className="mt-1.5 text-sm text-sand-200/80 font-sans">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
    </div>
  )
}

export function LiquidCard({
  children,
  className = '',
  onClick,
}: {
  children: ReactNode
  className?: string
  onClick?: () => void
}) {
  return (
    <div
      onClick={onClick}
      className={`relative isolate overflow-hidden rounded-3xl border border-white/[0.12] bg-army-950/45 p-6 backdrop-blur-2xl shadow-lift transition duration-300 hover:border-white/[0.22] ${className}`}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-army-500/10 blur-3xl"
      />
      {children}
    </div>
  )
}

export function Modal({
  title,
  subtitle,
  onClose,
  children,
  footer,
  wide = false,
  size,
  className = '',
}: {
  title: ReactNode
  subtitle?: ReactNode
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  wide?: boolean
  size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | '4xl' | '5xl'
  className?: string
}) {
  const maxWClass = size
    ? size === '5xl'
      ? 'sm:max-w-5xl'
      : size === '4xl'
      ? 'sm:max-w-4xl'
      : size === '3xl'
      ? 'sm:max-w-3xl'
      : size === '2xl'
      ? 'sm:max-w-2xl'
      : size === 'xl'
      ? 'sm:max-w-xl'
      : size === 'lg'
      ? 'sm:max-w-lg'
      : size === 'md'
      ? 'sm:max-w-md'
      : 'sm:max-w-sm'
    : wide
    ? 'sm:max-w-4xl'
    : 'sm:max-w-xl'

  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [])

  if (!mounted || typeof document === 'undefined') return null

  return createPortal(
    <div
      className="admin-modal fixed inset-0 z-[9999] flex items-center justify-center bg-black/85 p-2 sm:p-6 md:p-8 backdrop-blur-md overflow-hidden"
      onClick={(e) => e.target === e.currentTarget && onClose()}
      onTouchEnd={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className={`relative flex max-h-[92dvh] sm:max-h-[90dvh] w-full animate-sheet-in flex-col overflow-hidden rounded-[22px] sm:rounded-[32px] border border-white/15 bg-army-950/98 text-sand-50 shadow-2xl ${maxWClass} ${className}`}
        onClick={(e) => e.stopPropagation()}
        onTouchEnd={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 flex items-center justify-between border-b border-white/10 px-4 py-3.5 sm:px-8 sm:py-5 bg-white/[0.02]">
          <div className="min-w-0 pr-2">
            {typeof title === 'string' ? (
              <h2 className="font-display text-xl sm:text-2xl font-bold text-sand-50 truncate">{title}</h2>
            ) : (
              title
            )}
            {subtitle && (
              <div className="mt-0.5 text-xs text-sand-200/70 font-sans truncate">{subtitle}</div>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="grid h-8 w-8 sm:h-9 sm:w-9 shrink-0 place-items-center rounded-full text-sand-200/70 hover:bg-white/10 hover:text-white transition cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-8 sm:py-7 text-sand-100 overscroll-contain">
          {children}
        </div>
        {footer && (
          <div className="shrink-0 flex flex-wrap items-center justify-end gap-2.5 sm:gap-4 border-t border-white/10 bg-black/40 px-4 py-3 sm:px-10 sm:py-4.5">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  )
}

export function Field({
  label,
  children,
  hint,
  className = '',
}: {
  label: string
  children: ReactNode
  hint?: string
  className?: string
}) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-sand-100/90">
        {label}
      </span>
      {children}
      {hint && <span className="mt-1.5 block text-xs text-sand-200/70">{hint}</span>}
    </label>
  )
}

const tones = {
  gray: 'bg-white/10 text-sand-100 border border-white/15',
  green: 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30',
  amber: 'bg-amber-500/20 text-amber-300 border border-amber-500/30',
  orange: 'bg-orange-500/20 text-orange-300 border border-orange-500/30',
  purple: 'bg-purple-500/20 text-purple-300 border border-purple-500/30',
  red: 'bg-rose-500/20 text-rose-300 border border-rose-500/30',
  blue: 'bg-sky-500/20 text-sky-300 border border-sky-500/30',
} as const

export function Badge({ tone = 'gray', children }: { tone?: keyof typeof tones; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold tracking-wide ${tones[tone]}`}
    >
      {children}
    </span>
  )
}

export function Stat({
  label,
  value,
  sub,
  trend,
}: {
  label: string
  value: ReactNode
  sub?: string
  trend?: { value: string; isPositive: boolean }
}) {
  return (
    <div className="relative isolate overflow-hidden rounded-3xl border border-white/[0.12] bg-army-950/45 p-6 backdrop-blur-2xl shadow-lift transition duration-300 hover:border-white/[0.22]">
      <div
        aria-hidden
        className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-army-500/10 blur-2xl"
      />
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-widest text-sand-200/75">{label}</p>
        {trend && (
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
              trend.isPositive ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
            }`}
          >
            {trend.isPositive ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
            {trend.value}
          </span>
        )}
      </div>
      <p className="mt-3 font-display text-3xl font-semibold tracking-tight text-sand-50 sm:text-4xl tabular-nums">
        {value}
      </p>
      {sub && <p className="mt-1.5 text-xs text-sand-200/70 font-medium">{sub}</p>}
    </div>
  )
}

export function Loading({ error }: { error?: string | null }) {
  if (error)
    return (
      <div className="rounded-2xl border border-rose-500/20 bg-rose-500/10 p-4 text-sm text-rose-200">
        {error}
      </div>
    )
  return <p className="py-12 text-center text-sm text-sand-200/70">Cargando datos del sistema…</p>
}

export function Empty({ text }: { text: string }) {
  return (
    <div className="rounded-3xl border border-white/10 bg-army-950/30 p-12 text-center text-sm text-sand-200/70 backdrop-blur-xl">
      {text}
    </div>
  )
}

export const statusTone = (s: OrderStatus): keyof typeof tones => {
  switch (s) {
    case 'delivered':
      return 'green'
    case 'cancelled':
      return 'red'
    case 'pending':
      return 'amber'
    case 'confirmed':
      return 'orange'
    case 'preparing':
      return 'purple'
    case 'shipped':
    default:
      return 'blue'
  }
}
