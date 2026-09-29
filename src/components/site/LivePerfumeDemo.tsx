'use client'

import { useState, useMemo } from 'react'
import { Plus, Minus, X, ShoppingBag, Check } from 'lucide-react'
import type { MotherBottle } from '@/actions/decants'

interface ProductDemo {
  id: string
  brand: string
  name: string
  type: string
  bottlePrice: number
  decant5Price: number
  decant10Price: number
}

const FALLBACK_PRODUCTS: ProductDemo[] = [
  {
    id: '1',
    brand: 'Carolina Herrera',
    name: '212 VIP Black',
    type: 'EDP 100ml',
    bottlePrice: 6350,
    decant5Price: 618,
    decant10Price: 1150,
  },
  {
    id: '2',
    brand: 'Afnan',
    name: 'Supremacy In Oud',
    type: 'EDP 100ml',
    bottlePrice: 3800,
    decant5Price: 450,
    decant10Price: 850,
  },
  {
    id: '3',
    brand: 'Lattafa',
    name: 'Set Yara & Yara Candy',
    type: 'EDP 100ml',
    bottlePrice: 3500,
    decant5Price: 400,
    decant10Price: 750,
  },
  {
    id: '4',
    brand: 'Carolina Herrera',
    name: 'Bad Boy Cobalt Elixir',
    type: 'EDP 100ml',
    bottlePrice: 7400,
    decant5Price: 750,
    decant10Price: 1390,
  },
]

export function LivePerfumeDemo({ realBottles }: { realBottles?: MotherBottle[] }) {
  const productsList: ProductDemo[] = useMemo(() => {
    if (realBottles && realBottles.length > 0) {
      return realBottles.map((b) => ({
        id: b.id,
        brand: b.brand || 'Infinite Smells',
        name: b.name,
        type: `EDP ${b.bottleVolumeMl || 100}ml`,
        bottlePrice: b.bottleCost ? Math.round(b.bottleCost * 1.5) : 3500,
        decant5Price: b.price5ml || 450,
        decant10Price: b.price10ml || 850,
      }))
    }
    return FALLBACK_PRODUCTS
  }, [realBottles])

  const [selectedProduct, setSelectedProduct] = useState<ProductDemo | null>(null)
  const [selectedSize, setSelectedSize] = useState<'5ml' | '10ml' | 'bottle'>('5ml')
  const [qty, setQty] = useState(1)
  const [cartCount, setCartCount] = useState(0)
  const [cartTotal, setCartTotal] = useState(0)
  const [addedAnimation, setAddedAnimation] = useState(false)

  const handleOpenProduct = (p: ProductDemo) => {
    setSelectedProduct(p)
    setSelectedSize('5ml')
    setQty(1)
  }

  const getPrice = () => {
    if (!selectedProduct) return 0
    if (selectedSize === '5ml') return selectedProduct.decant5Price
    if (selectedSize === '10ml') return selectedProduct.decant10Price
    return selectedProduct.bottlePrice
  }

  const handleAddToCart = () => {
    const price = getPrice() * qty
    setCartCount((c) => c + qty)
    setCartTotal((t) => t + price)
    setAddedAnimation(true)
    setTimeout(() => {
      setAddedAnimation(false)
      setSelectedProduct(null)
    }, 400)
  }

  return (
    <div className="relative mx-auto w-full max-w-[340px] rounded-[42px] border-4 border-black/80 bg-[#0d140e] p-3 shadow-2xl ring-1 ring-white/20">
      <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 rounded-full bg-black/90 px-3.5 py-1 border border-white/20 text-[10px] font-mono font-bold tracking-widest text-emerald-400 shadow-md">
        <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
        DEMO EN VIVO — PRUÉBALA
      </div>

      <div className="relative overflow-hidden rounded-[32px] bg-[#07130b] text-sand-50 p-4 min-h-[560px] flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between pb-3 border-b border-white/10">
            <div className="flex items-center gap-2">
              <div className="grid h-8 w-8 place-items-center rounded-xl bg-emerald-500/20 text-emerald-300 font-bold text-xs border border-emerald-500/40">
                IS
              </div>
              <div>
                <span className="text-xs font-bold text-sand-50 block leading-none">Infinite Smells</span>
                <span className="text-[10px] text-sand-200/50">Perfumería Demo</span>
              </div>
            </div>

            <div className="relative grid h-8 w-8 place-items-center rounded-xl bg-white/[0.05] border border-white/10">
              <ShoppingBag size={14} className="text-sand-100" />
              {cartCount > 0 && (
                <span className="absolute -top-1 -right-1 grid h-4 w-4 place-items-center rounded-full bg-emerald-500 text-[9px] font-bold text-black animate-scale-in">
                  {cartCount}
                </span>
              )}
            </div>
          </div>

          <div className="mt-3 rounded-xl bg-white/[0.04] border border-white/10 px-3 py-1.5 text-[11px] text-sand-200/40 flex items-center justify-between">
            <span>Buscar un decant o perfume…</span>
            <span>🔍</span>
          </div>

          <div className="mt-3 flex items-center gap-1.5 text-[10px] overflow-x-auto pb-1">
            <span className="rounded-full bg-emerald-500/20 px-2.5 py-1 font-bold text-emerald-300 border border-emerald-500/30">
              🔥 Decants
            </span>
            <span className="rounded-full bg-white/[0.04] px-2.5 py-1 text-sand-200/60 border border-white/10">
              Botellas
            </span>
            <span className="rounded-full bg-white/[0.04] px-2.5 py-1 text-sand-200/60 border border-white/10">
              Árabes
            </span>
          </div>

          <div className="mt-3 space-y-2">
            {productsList.map((p) => (
              <div
                key={p.id}
                onClick={() => handleOpenProduct(p)}
                className="flex items-center justify-between p-2 rounded-2xl border border-white/10 bg-white/[0.02] hover:bg-white/[0.06] cursor-pointer transition active:scale-[0.98]"
              >
                <div>
                  <span className="text-[9px] font-bold uppercase tracking-wider text-sand-200/40 block">
                    {p.brand}
                  </span>
                  <span className="text-xs font-semibold text-sand-50 block">{p.name}</span>
                  <span className="text-[10px] text-emerald-300 font-mono">
                    Decants desde RD$ {p.decant5Price}
                  </span>
                </div>
                <button
                  type="button"
                  className="rounded-xl bg-white/[0.08] px-2.5 py-1 text-[11px] font-bold text-sand-100 border border-white/10 hover:bg-emerald-600 hover:text-white transition"
                >
                  Elegir
                </button>
              </div>
            ))}
          </div>
        </div>

        {cartCount > 0 && (
          <div className="mt-4 rounded-2xl bg-emerald-950/80 border border-emerald-500/40 p-2.5 flex items-center justify-between text-xs animate-fade-in shadow-lift">
            <div>
              <span className="text-[10px] text-emerald-300/80 block">Total simulado:</span>
              <span className="font-display font-extrabold text-sm text-emerald-100">
                RD$ {cartTotal.toLocaleString()}
              </span>
            </div>
            <span className="text-[10px] font-bold text-emerald-300 bg-emerald-500/20 px-2 py-0.5 rounded-full">
              {cartCount} artículos
            </span>
          </div>
        )}

        {selectedProduct && (
          <div className="absolute inset-0 z-30 flex items-end bg-black/80 backdrop-blur-xs animate-fade-in p-2">
            <div className="w-full rounded-[24px] border border-white/15 bg-[#121c15] p-3.5 shadow-2xl text-sand-50 animate-sheet-in">
              <div className="flex items-center justify-between pb-2 border-b border-white/10">
                <div>
                  <span className="text-[9px] font-bold uppercase text-sand-200/50">
                    {selectedProduct.brand}
                  </span>
                  <h4 className="text-xs font-bold text-sand-50">{selectedProduct.name}</h4>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedProduct(null)}
                  className="grid h-6 w-6 place-items-center rounded-full bg-white/10 text-sand-200"
                >
                  <X size={12} />
                </button>
              </div>

              <div className="mt-2.5 space-y-1.5">
                <span className="text-[10px] font-semibold text-sand-200/70 block">
                  Elige el tamaño:
                </span>
                <div className="grid grid-cols-3 gap-1.5 text-center text-[10px]">
                  <button
                    type="button"
                    onClick={() => setSelectedSize('5ml')}
                    className={`p-2 rounded-xl border transition ${
                      selectedSize === '5ml'
                        ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300 font-bold'
                        : 'bg-white/[0.03] border-white/10 text-sand-200/60'
                    }`}
                  >
                    <div>🧪 5ml</div>
                    <div className="font-mono text-[9px] mt-0.5">RD$ {selectedProduct.decant5Price}</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedSize('10ml')}
                    className={`p-2 rounded-xl border transition ${
                      selectedSize === '10ml'
                        ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300 font-bold'
                        : 'bg-white/[0.03] border-white/10 text-sand-200/60'
                    }`}
                  >
                    <div>🧪 10ml</div>
                    <div className="font-mono text-[9px] mt-0.5">RD$ {selectedProduct.decant10Price}</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedSize('bottle')}
                    className={`p-2 rounded-xl border transition ${
                      selectedSize === 'bottle'
                        ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300 font-bold'
                        : 'bg-white/[0.03] border-white/10 text-sand-200/60'
                    }`}
                  >
                    <div>🍾 100ml</div>
                    <div className="font-mono text-[9px] mt-0.5">RD$ {selectedProduct.bottlePrice}</div>
                  </button>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-2 py-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setQty((q) => Math.max(1, q - 1))}
                    className="text-sand-200/60 hover:text-white"
                  >
                    <Minus size={11} />
                  </button>
                  <span className="font-mono font-bold text-xs">{qty}</span>
                  <button
                    type="button"
                    onClick={() => setQty((q) => q + 1)}
                    className="text-sand-200/60 hover:text-white"
                  >
                    <Plus size={11} />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleAddToCart}
                  className="flex-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3 py-2 text-center text-xs font-bold text-white shadow-lift active:scale-95 transition"
                >
                  {addedAnimation ? (
                    <span className="flex items-center justify-center gap-1">
                      <Check size={14} /> ¡Agregado!
                    </span>
                  ) : (
                    `Agregar · RD$ ${(getPrice() * qty).toLocaleString()}`
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
