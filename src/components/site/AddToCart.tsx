'use client'

import { useState } from 'react'
import { Check, Minus, Plus, ShoppingBag } from 'lucide-react'
import { useCart } from './CartProvider'

export function AddToCartButton({
  id,
  disabled,
  compact = false,
}: {
  id: string
  disabled?: boolean
  compact?: boolean
}) {
  const { add } = useCart()
  const [done, setDone] = useState(false)

  function click() {
    add(id, 1)
    setDone(true)
    setTimeout(() => setDone(false), 1400)
  }

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={click}
      className={`${compact ? 'btn-primary btn-sm' : 'btn-primary'} w-full`}
    >
      {disabled ? (
        'Agotado'
      ) : done ? (
        <>
          <Check size={16} /> Agregado
        </>
      ) : (
        <>
          <ShoppingBag size={16} /> Agregar al carrito
        </>
      )}
    </button>
  )
}

export function AddWithQuantity({ id, disabled }: { id: string; disabled?: boolean }) {
  const { add } = useCart()
  const [qty, setQty] = useState(1)
  const [done, setDone] = useState(false)

  function click() {
    add(id, qty)
    setDone(true)
    setTimeout(() => setDone(false), 1400)
  }

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
      <div className="glass-soft inline-flex items-center justify-between rounded-full p-1">
        <button
          type="button"
          onClick={() => setQty((q) => Math.max(1, q - 1))}
          aria-label="Disminuir"
          className="grid h-10 w-10 place-items-center rounded-full transition hover:bg-black/5 active:scale-95"
        >
          <Minus size={16} />
        </button>
        <span className="w-10 text-center text-sm font-medium tabular-nums">{qty}</span>
        <button
          type="button"
          onClick={() => setQty((q) => Math.min(99, q + 1))}
          aria-label="Aumentar"
          className="grid h-10 w-10 place-items-center rounded-full transition hover:bg-black/5 active:scale-95"
        >
          <Plus size={16} />
        </button>
      </div>
      <button type="button" disabled={disabled} onClick={click} className="btn-primary flex-1">
        {disabled ? (
          'Agotado'
        ) : done ? (
          <>
            <Check size={16} /> Agregado
          </>
        ) : (
          <>
            <ShoppingBag size={16} /> Agregar al carrito
          </>
        )}
      </button>
    </div>
  )
}
