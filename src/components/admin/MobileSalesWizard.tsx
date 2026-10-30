'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  Banknote,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  Crown,
  Info,
  Landmark,
  Layers,
  Package,
  Plus,
  Minus,
  Search,
  ShoppingBasket,
  Tag,
  Trash2,
  TrendingDown,
  User,
  X,
  Zap,
  FileText,
} from 'lucide-react'
import { money } from '@/lib/format'
import { createCustomPosOrder } from '@/actions/sales'
import { getSupabase } from '@/lib/supabase/client'

export interface WizardProduct {
  id: string
  name: string
  sku: string
  brand: string | null
  price: number
  wholesale_price?: number | null
  wholesale_price_2?: number | null
  stock: number
  image_url?: string | null
}

export interface WizardCustomer {
  id: string
  name: string
  phone?: string | null
  credit_enabled?: boolean
  customer_type?: 'final' | 'wholesale'
  wholesale_code?: string | null
  wholesale_tier?: 1 | 2 | null
  discount_percent?: number | null
  customer_codes?: any[]
  notes?: string | null
}

interface Props {
  products: WizardProduct[]
  customers: WizardCustomer[]
  storeId: string
  companyId?: string | null
  onSaleSuccess: (order: any, details?: any) => void
  onOpenFlash: () => void
  onOpenQuotation: () => void
  onOpenExpense: () => void
  toast: (msg: string, kind?: 'ok' | 'err') => void
  initialStep?: 0 | 1 | 2 | 3
}

export function MobileSalesWizard({
  products,
  customers,
  storeId,
  companyId,
  onSaleSuccess,
  onOpenFlash,
  onOpenQuotation,
  onOpenExpense,
  toast,
  initialStep,
}: Props) {
  // Pasos:
  // 0: Selector de modalidad (Venta productos, Flash, Cotización o Gastos)
  // 1: Selección de productos con steppers [+] y [-]
  // 2: Confirmación de precios y cantidades (precios editables)
  // 3: Cierre de venta (tipo de pago, cliente, crédito, descuento y submit)
  const [step, setStep] = useState<0 | 1 | 2 | 3>(initialStep ?? 0)

  // Si el enlace trae un paso inicial (arco de ventas), sincronizar al navegar
  useEffect(() => {
    setStep(initialStep ?? 0)
  }, [initialStep])

  // Estado de cantidades seleccionadas { [productId]: number }
  const [cartMap, setCartMap] = useState<Record<string, number>>({})

  // Estado de precios unitarios personalizados { [productId]: number }
  const [customPrices, setCustomPrices] = useState<Record<string, number>>({})

  // Filtros de búsqueda en paso 1
  const [search, setSearch] = useState('')
  const [filterCat, setFilterCat] = useState<'all' | 'stock' | 'low'>('all')

  // Datos del paso 3 (Cierre de venta)
  const [isCredit, setIsCredit] = useState(false)
  const [creditDays, setCreditDays] = useState(30)
  const [advanceAmount, setAdvanceAmount] = useState('')
  const [payMethod, setPayMethod] = useState<'efectivo' | 'tarjeta' | 'transferencia' | 'otro'>('efectivo')
  const [selectedCustomerId, setSelectedCustomerId] = useState('')
  const [discountVal, setDiscountVal] = useState('')
  const [saleNotes, setSaleNotes] = useState('')
  const [busy, setBusy] = useState(false)

  // Manejo de cantidades
  function setQty(id: string, delta: number) {
    setCartMap((prev) => {
      const current = prev[id] || 0
      const next = Math.max(0, current + delta)
      const copy = { ...prev }
      if (next === 0) {
        delete copy[id]
      } else {
        copy[id] = next
      }
      return copy
    })
  }

  function removeItem(id: string) {
    setCartMap((prev) => {
      const copy = { ...prev }
      delete copy[id]
      return copy
    })
  }

  // Detección automática del beneficio del cliente seleccionado (Mayorista vs Descuento %)
  const selectedCustomerObj = useMemo(() => {
    if (!selectedCustomerId) return null
    return customers.find((c) => c.id === selectedCustomerId) || null
  }, [selectedCustomerId, customers])

  const customerBenefit = useMemo(() => {
    if (!selectedCustomerObj) return null
    const c = selectedCustomerObj

    // 1. Cliente Mayorista: tiene estado/código mayorista activo
    const isWholesale = Boolean(
      c.customer_type === 'wholesale' ||
      c.notes?.includes('[TIPO:MAYORISTA]') ||
      c.notes?.includes('[MAYORISTA]') ||
      Boolean(c.wholesale_code) ||
      (c.customer_codes ?? []).some((k: any) => k.active && String(k.code).startsWith('MAY-'))
    )

    if (isWholesale) {
      let tier: 1 | 2 = 1
      if (c.wholesale_tier === 2 || (c as any).wholesale_tier === '2') {
        tier = 2
      } else if ((c.customer_codes ?? []).some((k: any) => k.active && String(k.code).startsWith('MAY-') && ((k as any).wholesale_tier === 2 || (k as any).wholesale_tier === '2'))) {
        tier = 2
      } else if (c.notes?.includes('[NIVEL_MAYORISTA:2]') || c.notes?.includes('[TIER:2]')) {
        tier = 2
      }

      return {
        type: 'wholesale' as const,
        label: tier === 2 ? 'Precio Mayorista aplicado (Nivel 2)' : 'Precio Al Mayor aplicado (Nivel 1)',
        tier,
        discountPercent: 0,
      }
    }

    // 2. Cliente con descuento asignado: discount_percent o tag en notas [DESCUENTO:X%]
    let discountPct = Number(c.discount_percent ?? 0)
    if (!discountPct) {
      const activeCode = (c.customer_codes ?? []).find((k: any) => {
        if (!k.active || !(Number(k.discount_percent) > 0)) return false
        if (k.expires_at) {
          const expTime = new Date(k.expires_at.includes('T') ? k.expires_at : `${k.expires_at}T23:59:59`).getTime()
          if (!isNaN(expTime) && expTime < Date.now()) return false
        }
        return true
      })
      if (activeCode) {
        discountPct = Number(activeCode.discount_percent)
      } else if (c.notes) {
        const m = c.notes.match(/\[DESCUENTO:(\d+(?:\.\d+)?)%?\]/i)
        if (m && m[1]) {
          discountPct = parseFloat(m[1])
        }
      }
    }

    if (discountPct > 0) {
      return {
        type: 'discount' as const,
        label: `Descuento de cliente −${discountPct}%`,
        discountPercent: discountPct,
      }
    }

    return null
  }, [selectedCustomerObj])

  // Lista de productos seleccionados
  const selectedItems = useMemo(() => {
    return Object.entries(cartMap)
      .map(([id, qty]) => {
        const prod = products.find((p) => p.id === id)
        if (!prod || qty <= 0) return null
        const defaultPrice = (() => {
          if (customerBenefit?.type === 'wholesale') {
            if (customerBenefit.tier === 2) {
              const wp2 = Number(prod.wholesale_price_2)
              if (wp2 > 0) return wp2
            }
            const wp1 = Number(prod.wholesale_price)
            if (wp1 > 0) return wp1
          }
          return prod.price
        })()
        const unitPrice = customPrices[id] !== undefined ? customPrices[id] : defaultPrice
        return {
          product: prod,
          qty,
          unitPrice,
          total: qty * unitPrice,
        }
      })
      .filter(Boolean) as {
      product: WizardProduct
      qty: number
      unitPrice: number
      total: number
    }[]
  }, [cartMap, customPrices, products, customerBenefit])

  const totalItemsCount = useMemo(() => {
    return selectedItems.reduce((acc, it) => acc + it.qty, 0)
  }, [selectedItems])

  const subtotalAmount = useMemo(() => {
    return selectedItems.reduce((acc, it) => acc + it.total, 0)
  }, [selectedItems])

  // Auto-aplicar descuento cuando cambia el beneficio de descuento del cliente o el subtotal
  useEffect(() => {
    if (customerBenefit?.type === 'discount' && customerBenefit.discountPercent > 0) {
      const autoDisc = Math.round((subtotalAmount * customerBenefit.discountPercent) / 100)
      setDiscountVal(String(autoDisc))
    } else if (!customerBenefit || customerBenefit.type === 'wholesale') {
      setDiscountVal('')
    }
  }, [customerBenefit, subtotalAmount])

  const discountAmount = useMemo(() => {
    const d = Number(discountVal) || 0
    return Math.max(0, Math.min(subtotalAmount, d))
  }, [discountVal, subtotalAmount])

  const finalTotalAmount = Math.max(0, subtotalAmount - discountAmount)

  // Cálculos de Crédito
  const advanceNum = useMemo(() => {
    return Math.max(0, Math.min(finalTotalAmount, Number(advanceAmount) || 0))
  }, [advanceAmount, finalTotalAmount])

  const pendingCreditNum = Math.max(0, finalTotalAmount - advanceNum)

  const dueDateFormatted = useMemo(() => {
    const d = new Date()
    d.setDate(d.getDate() + creditDays)
    return d.toLocaleDateString('es-DO', { day: '2-digit', month: 'short' })
  }, [creditDays])

  // Filtrado de productos en Paso 1
  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase()
    return products.filter((p) => {
      if (filterCat === 'stock' && p.stock <= 0) return false
      if (filterCat === 'low' && (p.stock <= 0 || p.stock > 3)) return false
      if (!q) return true
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.brand && p.brand.toLowerCase().includes(q))
      )
    })
  }, [products, search, filterCat])

  // Clientes con crédito habilitado
  const creditCustomers = useMemo(
    () => customers.filter((c) => Boolean(c.credit_enabled)),
    [customers],
  )

  // Ejecución final del cierre de venta
  async function handleCloseSale() {
    if (!storeId) {
      return toast('Selecciona una sucursal para operar la venta', 'err')
    }
    if (selectedItems.length === 0) {
      return toast('Agrega al menos un producto a la venta', 'err')
    }
    if (isCredit) {
      if (!selectedCustomerId) {
        return toast('Debes seleccionar un cliente con crédito habilitado para vender a crédito', 'err')
      }
      const isEligible = creditCustomers.some((c) => c.id === selectedCustomerId)
      if (!isEligible) {
        return toast('El cliente seleccionado no tiene el crédito habilitado', 'err')
      }
    }

    setBusy(true)
    try {
      const customer = customers.find((c) => c.id === selectedCustomerId)

      let benefitTag = ''
      if (customerBenefit?.type === 'wholesale') {
        benefitTag = `[BENEFICIO:PRECIO_MAYORISTA_NIVEL_${customerBenefit.tier}]`
      } else if (customerBenefit?.type === 'discount') {
        benefitTag = `[BENEFICIO:DESCUENTO_${customerBenefit.discountPercent}%]`
      }
      const fullNotes = [saleNotes.trim(), benefitTag].filter(Boolean).join(' · ')

      const payload = {
        storeId,
        companyId,
        items: selectedItems.map((it) => ({
          productId: it.product.id,
          name: it.product.name,
          sku: it.product.sku,
          quantity: it.qty,
          unitPrice: it.unitPrice,
          currentStock: it.product.stock,
        })),
        customerId: customer?.id || null,
        customerName: customer?.name || (isCredit ? 'Cliente a Crédito' : 'Cliente Mostrador'),
        customerPhone: customer?.phone || null,
        paymentMethod: isCredit ? 'credito' : payMethod,
        discountAmount,
        notes: fullNotes || null,
        isCredit,
        creditDays,
        advanceAmount: advanceNum,
      }

      const res = await createCustomPosOrder(payload)
      if (!res.success || !res.order) {
        setBusy(false)
        return toast(res.error || 'Error al procesar la venta', 'err')
      }

      // Refuerzo en cliente móvil si el servidor no pudo aplicar el RPC de inventario
      if (!res.deductedOnServer) {
        const supabase = getSupabase()
        for (const it of selectedItems) {
          try {
            await supabase.rpc('adjust_inventory', {
              p_product: it.product.id,
              p_store: (res as any).targetStoreId || storeId,
              p_delta: -it.qty,
              p_reason: 'sale',
              p_note: `Venta POS #${res.order.order_number}: ${it.product.name}`,
            })
          } catch (e) {
            console.warn('Aviso deducción móvil en cliente:', e)
          }
        }
      }

      toast(
        isCredit
          ? `¡Venta a Crédito #${res.order.order_number} registrada!`
          : `¡Venta #${res.order.order_number} realizada con éxito!`,
        'ok',
      )
      onSaleSuccess(res.order, {
        items: payload.items,
        customerName: payload.customerName,
        customerPhone: payload.customerPhone,
        subtotal: subtotalAmount,
        discount: discountAmount,
        total: finalTotalAmount,
        paymentMethod: payload.paymentMethod,
        notes: payload.notes,
      })

      // Reiniciar estado
      setCartMap({})
      setCustomPrices({})
      setDiscountVal('')
      setSaleNotes('')
      setSelectedCustomerId('')
      setAdvanceAmount('')
      setIsCredit(false)
      setStep(0)
    } catch (err: any) {
      toast(err.message || 'Error inesperado al crear la venta', 'err')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="lg:hidden">
      {/* ========================================================================= */}
      {/* PASO 0: SELECTOR MODAL / BOTTOM SHEET DE TIPO DE VENTA                     */}
      {/* ========================================================================= */}
      {step === 0 && (
        <div className="space-y-4 animate-fade-in">
          <div className="rounded-3xl border border-white/10 bg-[#07130b]/80 p-5 backdrop-blur-2xl shadow-lift space-y-4">
            <div className="border-b border-white/10 pb-3">
              <h2 className="font-display text-2xl font-bold text-sand-50">Nueva venta</h2>
              <p className="text-xs text-sand-200/60 mt-0.5">
                Selecciona la modalidad de venta o movimiento que deseas realizar:
              </p>
            </div>

            <div className="space-y-2.5">
              {/* Opción 1: Venta de productos con Inventario */}
              <button
                type="button"
                onClick={() => setStep(1)}
                className="w-full text-left p-4 rounded-2xl border border-emerald-500/30 bg-emerald-950/20 hover:bg-emerald-950/40 transition active:scale-[0.99] flex items-center justify-between"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-11 h-11 rounded-2xl bg-emerald-500/20 text-emerald-400 grid place-items-center shrink-0 border border-emerald-500/30">
                    <ShoppingBasket size={22} />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-sand-50">Venta de productos</p>
                    <p className="text-[11px] text-sand-200/70">
                      Selecciona productos y descuenta automáticamente de tu inventario.
                    </p>
                  </div>
                </div>
                <ChevronRight size={18} className="text-sand-200/40 shrink-0" />
              </button>

              {/* Opción 2: Venta Libre / Flash */}
              <button
                type="button"
                onClick={onOpenFlash}
                className="w-full text-left p-4 rounded-2xl border border-amber-500/30 bg-amber-950/15 hover:bg-amber-950/30 transition active:scale-[0.99] flex items-center justify-between"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-11 h-11 rounded-2xl bg-amber-500/20 text-amber-400 grid place-items-center shrink-0 border border-amber-500/30">
                    <Zap size={22} />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-sand-50">Venta libre (Flash)</p>
                    <p className="text-[11px] text-sand-200/70">
                      Registra una venta rápida sin comprometer existencias del catálogo.
                    </p>
                  </div>
                </div>
                <ChevronRight size={18} className="text-sand-200/40 shrink-0" />
              </button>

              {/* Opción 3: Cotizaciones */}
              <button
                type="button"
                onClick={onOpenQuotation}
                className="w-full text-left p-4 rounded-2xl border border-sky-500/30 bg-sky-950/15 hover:bg-sky-950/30 transition active:scale-[0.99] flex items-center justify-between"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-11 h-11 rounded-2xl bg-sky-500/20 text-sky-400 grid place-items-center shrink-0 border border-sky-500/30">
                    <FileText size={22} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-bold text-sand-50">Cotizaciones</p>
                      <span className="rounded bg-emerald-500 px-1.5 py-0.2 text-[9px] font-bold text-black">
                        Nuevo
                      </span>
                    </div>
                    <p className="text-[11px] text-sand-200/70">
                      Crea un presupuesto para tus clientes y compártelo por WhatsApp.
                    </p>
                  </div>
                </div>
                <ChevronRight size={18} className="text-sand-200/40 shrink-0" />
              </button>

              {/* Opción 4: Registrar Gasto (Egreso) */}
              <button
                type="button"
                onClick={onOpenExpense}
                className="w-full text-left p-4 rounded-2xl border border-rose-500/30 bg-rose-950/15 hover:bg-rose-950/30 transition active:scale-[0.99] flex items-center justify-between"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-11 h-11 rounded-2xl bg-rose-500/20 text-rose-400 grid place-items-center shrink-0 border border-rose-500/30">
                    <TrendingDown size={22} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-bold text-rose-200">Registrar Gasto (Egreso)</p>
                      <span className="rounded bg-rose-500/20 border border-rose-500/40 px-1.5 py-0.2 text-[9px] font-bold text-rose-300">
                        Caja
                      </span>
                    </div>
                    <p className="text-[11px] text-sand-200/70">
                      Asienta pagos a proveedores, envíos o salidas de dinero de tu caja.
                    </p>
                  </div>
                </div>
                <ChevronRight size={18} className="text-rose-400/60 shrink-0" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* PASO 1: SELECCIONAR PRODUCTOS CON [+] Y [-]                              */}
      {/* ========================================================================= */}
      {step === 1 && (
        <div className="space-y-3 animate-fade-in pb-40">
          {/* Header Paso 1 */}
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setStep(0)}
                className="grid h-8 w-8 place-items-center rounded-xl bg-white/[0.05] border border-white/10 text-sand-200 active:scale-95"
              >
                <ArrowLeft size={16} />
              </button>
              <h2 className="font-display text-xl font-bold text-sand-50">Seleccionar productos</h2>
            </div>
            <span className="text-xs font-mono text-emerald-400">
              {products.length} disponibles
            </span>
          </div>

          {/* Buscador */}
          <div className="relative">
            <Search size={16} className="absolute left-3.5 top-3 text-sand-200/40" />
            <input
              type="text"
              placeholder="Buscar perfume, marca o SKU…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-2xl border border-white/15 bg-black/60 py-2.5 pl-9 pr-8 text-xs text-sand-50 outline-none focus:border-emerald-400"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-3 top-3 text-sand-200/50 hover:text-white"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Chips de filtro */}
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar py-0.5">
            <button
              type="button"
              onClick={() => setFilterCat('all')}
              className={`rounded-full px-3 py-1 text-[10px] font-semibold transition shrink-0 ${
                filterCat === 'all'
                  ? 'bg-emerald-500 text-black font-bold'
                  : 'bg-white/[0.04] text-sand-200/70 border border-white/10'
              }`}
            >
              Todos ({products.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterCat('stock')}
              className={`rounded-full px-3 py-1 text-[10px] font-semibold transition shrink-0 ${
                filterCat === 'stock'
                  ? 'bg-emerald-500 text-black font-bold'
                  : 'bg-white/[0.04] text-sand-200/70 border border-white/10'
              }`}
            >
              Con Stock
            </button>
            <button
              type="button"
              onClick={() => setFilterCat('low')}
              className={`rounded-full px-3 py-1 text-[10px] font-semibold transition shrink-0 ${
                filterCat === 'low'
                  ? 'bg-emerald-500 text-black font-bold'
                  : 'bg-white/[0.04] text-sand-200/70 border border-white/10'
              }`}
            >
              Stock Bajo (≤3)
            </button>
          </div>

          {/* Lista de Productos con Steppers */}
          <div className="space-y-2.5">
            {filteredProducts.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-8 text-center text-xs text-sand-200/50">
                No se encontraron productos coincidentes.
              </div>
            ) : (
              filteredProducts.map((p) => {
                const currentQty = cartMap[p.id] || 0
                return (
                  <div
                    key={p.id}
                    className={`p-3 rounded-2xl border transition-all flex items-center justify-between gap-3 ${
                      currentQty > 0
                        ? 'border-emerald-500/40 bg-emerald-950/20 shadow-md'
                        : 'border-white/[0.08] bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="w-12 h-12 rounded-xl bg-sand-100/10 grid place-items-center shrink-0 overflow-hidden border border-white/10">
                        {p.image_url ? (
                          <img src={p.image_url} alt={p.name} className="w-full h-full object-cover" />
                        ) : (
                          <Package size={22} className="text-sand-200/50" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-sand-50 truncate leading-snug">{p.name}</p>
                        <p className="text-[10px] text-sand-200/60 truncate font-medium">
                          {p.brand ? `${p.brand} · ` : ''}{p.sku}
                        </p>
                        <div className="flex items-center gap-2 mt-1">
                          <span className="font-mono text-xs font-bold text-emerald-400">
                            {money(p.price)}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.2 text-[9px] font-mono font-semibold ${
                              p.stock > 0
                                ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-500/30'
                                : 'bg-rose-950/60 text-rose-300 border border-rose-500/30'
                            }`}
                          >
                            {p.stock > 0 ? `${p.stock} disp.` : 'Agotado'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Stepper [+] y [-] */}
                    <div className="flex items-center gap-1.5 bg-black/50 border border-white/10 rounded-full p-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setQty(p.id, -1)}
                        disabled={currentQty === 0}
                        className="w-7 h-7 rounded-full bg-white/[0.06] hover:bg-white/10 disabled:opacity-30 grid place-items-center text-sand-50 font-bold active:scale-90 transition"
                      >
                        <Minus size={13} />
                      </button>
                      <span className="w-6 text-center font-mono text-xs font-bold text-sand-50">
                        {currentQty}
                      </span>
                      <button
                        type="button"
                        onClick={() => setQty(p.id, 1)}
                        className="w-7 h-7 rounded-full bg-emerald-500 hover:bg-emerald-400 grid place-items-center text-black font-extrabold active:scale-90 transition shadow-sm"
                      >
                        <Plus size={13} />
                      </button>
                    </div>
                  </div>
                )
              })
            )}
          </div>

          {/* BARRA FLOTANTE JUSTO ENCIMA DEL PANEL DE OPCIONES INFERIOR (DOCK) */}
          {totalItemsCount > 0 && (
            <div className="fixed bottom-[calc(env(safe-area-inset-bottom,0px)+4.75rem)] inset-x-3 z-30 animate-sheet-in">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="w-full p-3.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-emerald-400 text-black font-extrabold flex items-center justify-between shadow-2xl active:scale-[0.98] transition cursor-pointer border border-emerald-300"
              >
                <div className="flex items-center gap-2.5">
                  <span className="w-6 h-6 rounded-full bg-black text-white text-xs grid place-items-center font-mono font-bold">
                    {totalItemsCount}
                  </span>
                  <span className="text-xs uppercase tracking-wide">
                    Continuar venta ({totalItemsCount} selec.)
                  </span>
                </div>
                <div className="flex items-center gap-1 font-mono text-sm font-extrabold">
                  <span>{money(subtotalAmount)}</span>
                  <ChevronRight size={18} />
                </div>
              </button>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* PASO 2: CONFIRMAR PRECIOS Y CANTIDADES (EDITABLE)                         */}
      {/* ========================================================================= */}
      {step === 2 && (
        <div className="space-y-3.5 animate-fade-in pb-40">
          {/* Header Paso 2 */}
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="grid h-8 w-8 place-items-center rounded-xl bg-white/[0.05] border border-white/10 text-sand-200 active:scale-95"
              >
                <ArrowLeft size={16} />
              </button>
              <h2 className="font-display text-xl font-bold text-sand-50">Confirma precios y cantidades</h2>
            </div>
          </div>

          {/* Banner informativo */}
          <div className="rounded-2xl border border-emerald-500/25 bg-emerald-950/30 p-3 flex items-start gap-2.5 text-xs text-emerald-300">
            <Info size={16} className="text-emerald-400 shrink-0 mt-0.5" />
            <span>Al crear la venta se descontarán las unidades seleccionadas de tu inventario.</span>
          </div>

          {/* Lista de productos con Precio Unitario Editable */}
          <div className="space-y-3">
            {selectedItems.map(({ product: p, qty, unitPrice }) => (
              <div
                key={p.id}
                className="p-3.5 rounded-2xl border border-white/10 bg-[#07130b]/80 backdrop-blur-xl shadow-sm space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Package size={16} className="text-emerald-400 shrink-0" />
                    <p className="text-xs font-bold text-sand-50 truncate">{p.name}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeItem(p.id)}
                    title="Eliminar producto"
                    className="grid h-7 w-7 place-items-center rounded-lg text-rose-400 hover:bg-rose-500/10 transition"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3 items-end pt-1">
                  {/* Cantidad con botones +/- */}
                  <div>
                    <label className="text-[10px] uppercase font-bold text-sand-200/60 block mb-1">
                      Cantidad *
                    </label>
                    <div className="flex items-center justify-around bg-black/60 border border-white/15 rounded-xl p-1">
                      <button
                        type="button"
                        onClick={() => setQty(p.id, -1)}
                        className="w-7 h-7 rounded-lg text-sand-200 font-bold active:scale-90"
                      >
                        -
                      </button>
                      <span className="font-mono text-xs font-bold text-sand-50">{qty}</span>
                      <button
                        type="button"
                        onClick={() => setQty(p.id, 1)}
                        className="w-7 h-7 rounded-lg text-emerald-400 font-bold active:scale-90"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {/* Precio Unitario Editable */}
                  <div>
                    <label className="text-[10px] uppercase font-bold text-sand-200/60 block mb-1">
                      Precio unitario *
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        step="any"
                        value={customPrices[p.id] !== undefined ? customPrices[p.id] : p.price}
                        onChange={(e) => {
                          const val = Number(e.target.value) || 0
                          setCustomPrices((prev) => ({ ...prev, [p.id]: val }))
                        }}
                        className="w-full py-1.5 px-3 rounded-xl bg-black/60 border border-emerald-500/40 text-emerald-300 font-mono font-bold text-sm outline-none text-right focus:border-emerald-400"
                      />
                      <span className="absolute left-2.5 top-2 text-[10px] font-mono text-sand-200/50">
                        RD$
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[10px] text-sand-200/50 pt-0.5 border-t border-white/5">
                  <span>Precio sugerido: {money(p.price)}</span>
                  <span className="font-mono font-semibold text-sand-100">
                    Subtotal: {money(qty * unitPrice)}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* BARRA FLOTANTE JUSTO ENCIMA DEL PANEL DE OPCIONES INFERIOR (DOCK) */}
          <div className="fixed bottom-[calc(env(safe-area-inset-bottom,0px)+4.75rem)] inset-x-3 z-30 animate-sheet-in">
            <button
              type="button"
              onClick={() => setStep(3)}
              className="w-full p-3.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-emerald-400 text-black font-extrabold flex items-center justify-between shadow-2xl active:scale-[0.98] transition cursor-pointer border border-emerald-300"
            >
              <div className="flex items-center gap-2.5">
                <span className="w-6 h-6 rounded-full bg-black text-white text-xs grid place-items-center font-mono font-bold">
                  {totalItemsCount}
                </span>
                <span className="text-xs uppercase tracking-wide">
                  Proceder al cobro
                </span>
              </div>
              <div className="flex items-center gap-1 font-mono text-sm font-extrabold">
                <span>{money(subtotalAmount)}</span>
                <ChevronRight size={18} />
              </div>
            </button>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* PASO 3: RESUMEN, TIPO DE PAGO, CRÉDITO Y CIERRE                           */}
      {/* ========================================================================= */}
      {step === 3 && (
        <div className="space-y-4 animate-fade-in pb-40">
          {/* Header Paso 3 */}
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="grid h-8 w-8 place-items-center rounded-xl bg-white/[0.05] border border-white/10 text-sand-200 active:scale-95"
              >
                <ArrowLeft size={16} />
              </button>
              <h2 className="font-display text-xl font-bold text-sand-50">Cierre de venta</h2>
            </div>
          </div>

          {/* Toggle: Pagado o Deuda (Crédito) */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-black/60 border border-white/10">
            <button
              type="button"
              onClick={() => setIsCredit(false)}
              className={`py-2.5 rounded-xl text-xs font-extrabold transition ${
                !isCredit
                  ? 'bg-emerald-500 text-black shadow-sm'
                  : 'text-sand-200/60 hover:text-white'
              }`}
            >
              Pagado (Contado)
            </button>
            <button
              type="button"
              onClick={() => setIsCredit(true)}
              className={`py-2.5 rounded-xl text-xs font-extrabold transition ${
                isCredit
                  ? 'bg-amber-500 text-black shadow-sm'
                  : 'text-sand-200/60 hover:text-white'
              }`}
            >
              Deuda (Crédito)
            </button>
          </div>

          {/* ================= OPCIÓN A: PAGO DE CONTADO ================= */}
          {!isCredit && (
            <div className="space-y-3.5 animate-fade-in">
              <div>
                <label className="text-[10px] uppercase font-bold text-sand-200/60 block mb-2 px-1">
                  Método de pago *
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPayMethod('efectivo')}
                    className={`p-3 rounded-2xl border text-left flex items-center gap-2.5 transition active:scale-98 ${
                      payMethod === 'efectivo'
                        ? 'border-2 border-emerald-400 bg-emerald-950/30 text-sand-50 shadow-md'
                        : 'border-white/10 bg-white/[0.03] text-sand-200/70'
                    }`}
                  >
                    <Banknote size={20} className={payMethod === 'efectivo' ? 'text-emerald-400' : 'text-sand-200/50'} />
                    <div>
                      <p className="text-xs font-bold">Efectivo</p>
                      <p className="text-[9px] text-sand-200/50">Caja física</p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPayMethod('tarjeta')}
                    className={`p-3 rounded-2xl border text-left flex items-center gap-2.5 transition active:scale-98 ${
                      payMethod === 'tarjeta'
                        ? 'border-2 border-emerald-400 bg-emerald-950/30 text-sand-50 shadow-md'
                        : 'border-white/10 bg-white/[0.03] text-sand-200/70'
                    }`}
                  >
                    <CreditCard size={20} className={payMethod === 'tarjeta' ? 'text-emerald-400' : 'text-sand-200/50'} />
                    <div>
                      <p className="text-xs font-bold">Tarjeta</p>
                      <p className="text-[9px] text-sand-200/50">POS / Boucher</p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPayMethod('transferencia')}
                    className={`p-3 rounded-2xl border text-left flex items-center gap-2.5 transition active:scale-98 ${
                      payMethod === 'transferencia'
                        ? 'border-2 border-emerald-400 bg-emerald-950/30 text-sand-50 shadow-md'
                        : 'border-white/10 bg-white/[0.03] text-sand-200/70'
                    }`}
                  >
                    <Landmark size={20} className={payMethod === 'transferencia' ? 'text-emerald-400' : 'text-sand-200/50'} />
                    <div>
                      <p className="text-xs font-bold">Transferencia</p>
                      <p className="text-[9px] text-sand-200/50">BHD / Banreservas</p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPayMethod('otro')}
                    className={`p-3 rounded-2xl border text-left flex items-center gap-2.5 transition active:scale-98 ${
                      payMethod === 'otro'
                        ? 'border-2 border-emerald-400 bg-emerald-950/30 text-sand-50 shadow-md'
                        : 'border-white/10 bg-white/[0.03] text-sand-200/70'
                    }`}
                  >
                    <Layers size={20} className={payMethod === 'otro' ? 'text-emerald-400' : 'text-sand-200/50'} />
                    <div>
                      <p className="text-xs font-bold">Otro</p>
                      <p className="text-[9px] text-sand-200/50">Mixto / Link</p>
                    </div>
                  </button>
                </div>
              </div>

              {/* Cliente en Contado */}
              <div className="space-y-1.5">
                <label className="text-[10px] uppercase font-bold text-sand-200/60 block px-1">
                  Cliente (Opcional)
                </label>
                <div className="relative">
                  <select
                    value={selectedCustomerId}
                    onChange={(e) => setSelectedCustomerId(e.target.value)}
                    className="w-full rounded-2xl border border-white/15 bg-black/60 py-2.5 px-3.5 text-xs text-sand-50 outline-none focus:border-emerald-400 cursor-pointer"
                  >
                    <option value="" className="bg-[#07130b] text-white">
                      Cliente de Mostrador (Sin registrar)
                    </option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id} className="bg-[#07130b] text-white">
                        {c.name} {c.phone ? `(${c.phone})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
                {customerBenefit?.type === 'wholesale' && (
                  <div className="flex items-center gap-2 p-2.5 rounded-xl bg-purple-500/15 border border-purple-500/35 text-xs text-purple-300 font-bold animate-fade-in">
                    <Crown size={15} className="text-purple-400 shrink-0" />
                    <span>Precio mayorista aplicado (cliente)</span>
                  </div>
                )}
                {customerBenefit?.type === 'discount' && (
                  <div className="flex items-center gap-2 p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-xs text-emerald-300 font-bold animate-fade-in">
                    <Tag size={15} className="text-emerald-400 shrink-0" />
                    <span>{customerBenefit.label}</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================= OPCIÓN B: VENTA A CRÉDITO (DEUDA) ================= */}
          {isCredit && (
            <div className="space-y-3.5 animate-fade-in">
              {/* Banner Informativo */}
              <div className="rounded-2xl border border-amber-500/30 bg-amber-950/25 p-3 flex items-start gap-2.5 text-xs text-amber-200">
                <AlertCircle size={16} className="text-amber-400 shrink-0 mt-0.5" />
                <span>
                  Esta venta se registrará como <strong>cuenta por cobrar</strong> y pasará al módulo de Cartera de Clientes.
                </span>
              </div>

              {/* 1. Cliente Deudor Obligatorio con Crédito Habilitado */}
              <div className="p-3.5 rounded-2xl border border-amber-500/30 bg-amber-950/15 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] uppercase font-bold text-amber-300 block">
                    Cliente con Crédito Habilitado *
                  </label>
                  <span className="text-[9px] font-mono text-amber-400 font-bold uppercase">
                    Requerido
                  </span>
                </div>
                <div className="relative">
                  <select
                    value={selectedCustomerId}
                    onChange={(e) => setSelectedCustomerId(e.target.value)}
                    className="w-full rounded-xl border border-amber-500/40 bg-black/70 py-2.5 px-3 text-xs font-bold text-amber-100 outline-none focus:border-amber-400 cursor-pointer"
                  >
                    <option value="" className="bg-[#07130b] text-sand-200">
                      {creditCustomers.length === 0
                        ? '⚠️ No hay clientes con crédito habilitado'
                        : 'Selecciona cliente autorizado…'}
                    </option>
                    {creditCustomers.map((c) => (
                      <option key={c.id} value={c.id} className="bg-[#07130b] text-white">
                        {c.name} {c.phone ? `(${c.phone})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
                {creditCustomers.length === 0 ? (
                  <p className="text-[11px] text-rose-300 font-semibold bg-rose-950/40 border border-rose-500/30 p-2.5 rounded-xl">
                    ⚠️ Ningún cliente tiene crédito autorizado actualmente. Ve a <strong>Clientes &amp; CRM</strong> y activa &quot;Habilitar crédito&quot; en la ficha del cliente.
                  </p>
                ) : !selectedCustomerId ? (
                  <p className="text-[10px] text-amber-300/80">
                    ⚠️ Debes asignar un cliente con crédito habilitado para crear la deuda.
                  </p>
                ) : null}
                {customerBenefit?.type === 'wholesale' && (
                  <div className="flex items-center gap-2 p-2.5 rounded-xl bg-purple-500/15 border border-purple-500/35 text-xs text-purple-300 font-bold animate-fade-in">
                    <Crown size={15} className="text-purple-400 shrink-0" />
                    <span>Precio mayorista aplicado (cliente)</span>
                  </div>
                )}
                {customerBenefit?.type === 'discount' && (
                  <div className="flex items-center gap-2 p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-xs text-emerald-300 font-bold animate-fade-in">
                    <Tag size={15} className="text-emerald-400 shrink-0" />
                    <span>{customerBenefit.label}</span>
                  </div>
                )}
              </div>

              {/* 2. Plazos de Crédito */}
              <div className="p-3.5 rounded-2xl border border-white/10 bg-[#07130b]/80 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] uppercase font-bold text-sand-200/70">
                    Plazo de pago acordado *
                  </label>
                  <span className="text-[10px] font-mono text-emerald-400 font-bold">
                    Vence: {dueDateFormatted} ({creditDays} días)
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5 pt-1">
                  {[15, 30, 45, 60].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setCreditDays(d)}
                      className={`py-2 rounded-xl text-xs font-mono font-bold transition text-center ${
                        creditDays === d
                          ? 'border-2 border-emerald-400 bg-emerald-950/40 text-emerald-300 shadow-sm'
                          : 'border border-white/10 bg-white/[0.04] text-sand-200/70 hover:text-white'
                      }`}
                    >
                      {d} días
                    </button>
                  ))}
                </div>
              </div>

              {/* 3. Abono Inicial (Adelanto en efectivo) */}
              <div className="p-3.5 rounded-2xl border border-white/10 bg-[#07130b]/80 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] uppercase font-bold text-sand-200/70">
                    Abono / Pago inicial (Opcional)
                  </label>
                  <span className="text-[10px] text-sand-200/50">Si deja adelanto hoy</span>
                </div>
                <div className="relative">
                  <input
                    type="number"
                    min="0"
                    max={finalTotalAmount}
                    placeholder="0.00"
                    value={advanceAmount}
                    onChange={(e) => setAdvanceAmount(e.target.value)}
                    className="w-full py-2 pl-9 pr-3 rounded-xl bg-black/60 border border-emerald-500/40 text-emerald-300 font-mono font-bold text-sm outline-none focus:border-emerald-400"
                  />
                  <span className="absolute left-2.5 top-2.5 text-xs text-sand-200/40 font-mono">
                    RD$
                  </span>
                </div>
                <p className="text-[9px] text-sand-200/40">
                  El abono en efectivo entrará directamente a la caja del día.
                </p>
              </div>

              {/* 4. Tarjeta de Balance de la Deuda */}
              <div className="p-3.5 rounded-2xl bg-amber-950/25 border border-amber-500/30 space-y-1.5 text-xs">
                <div className="flex justify-between text-sand-200/70">
                  <span>Total de la venta:</span>
                  <span className="font-mono text-sand-50">{money(finalTotalAmount)}</span>
                </div>
                {advanceNum > 0 && (
                  <div className="flex justify-between text-emerald-300 font-medium">
                    <span>Abono recibido hoy:</span>
                    <span className="font-mono">-{money(advanceNum)}</span>
                  </div>
                )}
                <div className="flex justify-between text-base font-bold text-amber-300 pt-2 border-t border-amber-500/30">
                  <span>Deuda por cobrar:</span>
                  <span className="font-mono font-extrabold">{money(pendingCreditNum)}</span>
                </div>
              </div>
            </div>
          )}

          {/* Descuento y Notas */}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="text-[10px] uppercase font-bold text-sand-200/60 block mb-1 px-1">
                Descuento (RD$)
              </label>
              <input
                type="number"
                placeholder="0.00"
                value={discountVal}
                onChange={(e) => setDiscountVal(e.target.value)}
                className="w-full rounded-2xl border border-white/15 bg-black/60 py-2 px-3 text-xs text-sand-50 outline-none focus:border-emerald-400 font-mono"
              />
            </div>
            <div>
              <label className="text-[10px] uppercase font-bold text-sand-200/60 block mb-1 px-1">
                Notas / Referencia
              </label>
              <input
                type="text"
                placeholder="Opcional"
                value={saleNotes}
                onChange={(e) => setSaleNotes(e.target.value)}
                className="w-full rounded-2xl border border-white/15 bg-black/60 py-2 px-3 text-xs text-sand-50 outline-none focus:border-emerald-400"
              />
            </div>
          </div>

          {/* Resumen de Totales */}
          <div className="p-3.5 rounded-2xl bg-black/60 border border-white/10 space-y-1.5 text-xs">
            <div className="flex justify-between text-sand-200/60">
              <span>Artículos seleccionados:</span>
              <span className="font-mono text-sand-50 font-bold">{totalItemsCount}</span>
            </div>
            <div className="flex justify-between text-sand-200/60">
              <span>Subtotal:</span>
              <span className="font-mono text-sand-50">{money(subtotalAmount)}</span>
            </div>
            {discountAmount > 0 && (
              <div className="flex justify-between text-rose-300 font-medium">
                <span>Descuento aplicado:</span>
                <span className="font-mono">-{money(discountAmount)}</span>
              </div>
            )}
            <div className="flex justify-between text-base font-bold text-sand-50 pt-1.5 border-t border-white/10">
              <span>Total neto:</span>
              <span className="font-mono text-emerald-400">{money(finalTotalAmount)}</span>
            </div>
          </div>

          {/* BARRA FLOTANTE JUSTO ENCIMA DEL PANEL DE OPCIONES INFERIOR (DOCK) */}
          <div className="fixed bottom-[calc(env(safe-area-inset-bottom,0px)+4.75rem)] inset-x-3 z-30 animate-sheet-in">
            <button
              type="button"
              disabled={busy || totalItemsCount === 0 || (isCredit && !selectedCustomerId)}
              onClick={handleCloseSale}
              className={`w-full p-4 rounded-2xl font-extrabold flex items-center justify-center gap-2 shadow-2xl active:scale-[0.98] transition disabled:opacity-50 cursor-pointer ${
                isCredit
                  ? 'bg-gradient-to-r from-amber-500 to-amber-400 text-black border border-amber-300'
                  : 'bg-gradient-to-r from-emerald-500 to-emerald-400 text-black border border-emerald-300'
              }`}
            >
              <CheckCircle2 size={18} />
              <span className="text-sm">
                {busy
                  ? 'Procesando venta…'
                  : isCredit
                  ? `Registrar Crédito · ${money(pendingCreditNum)}`
                  : `Cerrar Venta · ${money(finalTotalAmount)}`}
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
