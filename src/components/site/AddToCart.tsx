'use client'

import { useState } from 'react'
import { useCart } from './CartProvider'
import { Plus, Minus, Trash2, ShoppingBag } from 'lucide-react'

interface AddToCartProps {
  id: string
  disabled?: boolean
  compact?: boolean
  label?: string
}

// Botón para tarjetas de catálogo y página principal con selector de cantidad dinámico
export function AddToCartButton({ id, disabled = false, compact = false, label }: AddToCartProps) {
  const { lines, add, setQty, remove } = useCart()

  const cartItem = lines.find((item) => item.id === id)
  const qty = cartItem ? cartItem.qty : 0

  if (disabled) {
    return (
      <button
        disabled
        className={`w-full cursor-not-allowed rounded-full border border-black/10 bg-sand-200/50 font-medium text-black/40 ${
          compact ? 'py-1.5 text-xs' : 'py-3 text-sm'
        }`}
      >
        Agotado
      </button>
    )
  }

  if (qty > 0) {
    return (
      <div
        className={`flex w-full items-center justify-between rounded-full border border-army-800 bg-[#34d399] hover:bg-[#10b981] text-[#0b1712] text-sand-50 shadow-sm ${
          compact ? 'px-2 py-1' : 'px-3 py-1.5'
        }`}
      >
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault()
            e.stopPropagation()
            if (qty <= 1) {
              remove(id)
            } else {
              setQty(id, qty - 1)
            }
          }}
          className="flex h-7 w-7 items-center justify-center rounded-full text-sand-200 transition hover:bg-white/20 active:scale-95"
          aria-label={qty <= 1 ? 'Eliminar del carrito' : 'Reducir cantidad'}
        >
          {qty <= 1 ? <Trash2 size={14} className="text-red-300" /> : <Minus size={14} />}
        </button>

        <span className="font-semibold text-xs sm:text-sm text-sand-50 select-none">
          {qty} en carrito
        </span>

        <button
          type="button"
          onClick={(e) => {
            e.preventDefault()
            e.stopPropagation()
            add(id, 1)
          }}
          className="flex h-7 w-7 items-center justify-center rounded-full text-sand-200 transition hover:bg-white/20 active:scale-95"
          aria-label="Aumentar cantidad"
        >
          <Plus size={14} />
        </button>
      </div>
    )
  }

  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
        add(id, 1)
      }}
      className={`group/btn flex w-full items-center justify-center gap-1.5 rounded-full border border-army-800 bg-[#34d399] hover:bg-[#10b981] text-[#0b1712] font-medium text-sand-50 shadow-sm transition hover:bg-[#34d399] hover:bg-[#10b981] text-[#0b1712] active:scale-95 ${
        compact ? 'py-1.5 text-xs' : 'py-3 text-sm'
      }`}
    >
      <ShoppingBag size={compact ? 13 : 15} className="transition group-hover/btn:scale-110" />
      <span>{label || (compact ? 'Agregar' : 'Agregar al carrito')}</span>
    </button>
  )
}

// Control interactivo para la página individual de producto /producto/[slug]
export function AddWithQuantity({ id, disabled = false }: { id: string; disabled?: boolean }) {
  const { lines, add, setQty, remove } = useCart()
  const [localQty, setLocalQty] = useState(1)

  const cartItem = lines.find((item) => item.id === id)
  const inCartQty = cartItem ? cartItem.qty : 0

  if (disabled) {
    return (
      <button
        disabled
        className="w-full cursor-not-allowed rounded-full border border-black/10 bg-sand-200/50 py-3.5 text-sm font-medium text-black/40"
      >
        Producto agotado
      </button>
    )
  }

  // Si ya está agregado al carrito, se sincroniza el control directamente con el carrito
  if (inCartQty > 0) {
    return (
      <div className="flex w-full items-center justify-between rounded-full border border-army-800 bg-[#34d399] hover:bg-[#10b981] text-[#0b1712] px-4 py-2 text-sand-50 shadow-sm">
        <button
          type="button"
          onClick={() => {
            if (inCartQty <= 1) {
              remove(id)
            } else {
              setQty(id, inCartQty - 1)
            }
          }}
          className="flex h-9 w-9 items-center justify-center rounded-full text-sand-200 transition hover:bg-white/20 active:scale-95"
          aria-label={inCartQty <= 1 ? 'Eliminar del carrito' : 'Reducir unidades'}
        >
          {inCartQty <= 1 ? <Trash2 size={16} className="text-red-300" /> : <Minus size={16} />}
        </button>

        <span className="font-semibold text-sm sm:text-base text-sand-50 select-none">
          {inCartQty} en el carrito
        </span>

        <button
          type="button"
          onClick={() => add(id, 1)}
          className="flex h-9 w-9 items-center justify-center rounded-full text-sand-200 transition hover:bg-white/20 active:scale-95"
          aria-label="Agregar más unidades"
        >
          <Plus size={16} />
        </button>
      </div>
    )
  }

  // Si aún no está en el carrito, permite elegir cantidad y presionar Agregar
  return (
    <div className="flex flex-col gap-3 sm:flex-row">
      <div className="flex items-center justify-between rounded-full border border-black/10 bg-sand-100 px-3 py-1.5 sm:w-36">
        <button
          type="button"
          onClick={() => setLocalQty((prev) => Math.max(1, prev - 1))}
          className="flex h-8 w-8 items-center justify-center rounded-full text-army-900 transition hover:bg-[#34d399] hover:bg-[#10b981] text-[#0b1712]/5"
          aria-label="Disminuir"
        >
          <Minus size={15} />
        </button>
        <span className="font-semibold text-sm text-army-950">{localQty}</span>
        <button
          type="button"
          onClick={() => setLocalQty((prev) => prev + 1)}
          className="flex h-8 w-8 items-center justify-center rounded-full text-army-900 transition hover:bg-[#34d399] hover:bg-[#10b981] text-[#0b1712]/5"
          aria-label="Aumentar"
        >
          <Plus size={15} />
        </button>
      </div>

      <button
        type="button"
        onClick={() => add(id, localQty)}
        className="flex flex-1 items-center justify-center gap-2 rounded-full border border-army-800 bg-[#34d399] hover:bg-[#10b981] text-[#0b1712] py-3.5 text-sm font-medium text-sand-50 shadow-sm transition hover:bg-[#34d399] hover:bg-[#10b981] text-[#0b1712] active:scale-95"
      >
        <ShoppingBag size={16} />
        <span>Agregar al carrito</span>
      </button>
    </div>
  )
}
