'use client'

import { Minus, Plus, Search, Trash2, Printer, CheckCircle } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useAdmin } from '@/components/admin/AdminContext'
import { Badge, Field, Loading, PageTitle, Modal } from '@/components/admin/ui'
import { errMsg, rows, useLoad } from '@/components/admin/hooks'
import { money } from '@/lib/format';
import { printReceipt, type ReceiptPayload } from '@/lib/receipt';
import { BRAND } from '@/lib/config';
import type { Priced } from '@/lib/types'

interface Item {
  id: string
  name: string
  sku: string
  brand: string | null
  price: number
  stock: number
}

export default function VentaPage() {
  const { supabase, storeId, myStores, toast } = useAdmin()
  const [q, setQ] = useState('')
  const [cart, setCart] = useState<Record<string, number>>({})
  const [code, setCode] = useState('')
  const [pay, setPay] = useState('efectivo')
  const [customerId, setCustomerId] = useState('')
  const [notes, setNotes] = useState('')
  const [priced, setPriced] = useState<Priced | null>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false);
  const [receiptData, setReceiptData] = useState<ReceiptPayload | null>(null);
  const seq = useRef(0)

  const items = useLoad(async () => {
    if (!storeId) return [] as Item[]
    const products = await rows<{ id: string; name: string; sku: string; brand: string | null; price: number }>(
      supabase.from('products').select('id,name,sku,brand,price').eq('active', true).order('name'),
    )
    const inv = await rows<{ product_id: string; quantity: number }>(supabase.from('inventory').select('product_id,quantity').eq('store_id', storeId))
    const m = new Map(inv.map((i) => [i.product_id, i.quantity]))
    return products.map((p) => ({ ...p, price: Number(p.price), stock: m.get(p.id) ?? 0 })) as Item[]
  }, [storeId])
  const customers = useLoad(() => rows<{ id: string; name: string }>(supabase.from('customers').select('id,name').eq('active', true).order('name')), [])

  const byId = useMemo(() => new Map((items.data ?? []).map((i) => [i.id, i])), [items.data])
  const cartLines = Object.entries(cart).filter(([id]) => byId.has(id))
  const cartKey = JSON.stringify(cart)

  // Vista previa del total: la calcula el servidor (el descuento nunca se calcula aquí)
  useEffect(() => {
    if (cartLines.length === 0) {
      setPriced(null)
      setErr('')
      return
    }
    const mine = ++seq.current
    const t = setTimeout(async () => {
      const { data, error } = await supabase.rpc('price_cart', {
        p_items: cartLines.map(([id, n]) => ({ product_id: id, quantity: n })),
        p_code: code || null,
        p_delivery: 'pickup',
      })
      if (mine !== seq.current) return
      if (error) return setErr(error.message)
      const d = data as Priced
      if (!d.ok) {
        setErr('Código de cliente no válido o inactivo.')
        setPriced(null)
        return
      }
      setErr('')
      setPriced(d)
    }, 250)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cartKey, code, items.data])

  const shown = (items.data ?? []).filter((i) => {
    const t = q.trim().toLowerCase()
    return !t || i.name.toLowerCase().includes(t) || i.sku.toLowerCase().includes(t) || (i.brand ?? '').toLowerCase().includes(t)
  })

  function add(i: Item) {
    setCart((c) => {
      const n = (c[i.id] ?? 0) + 1
      if (n > i.stock) {
        toast('No hay más existencia en este punto de venta', 'err')
        return c
      }
      return { ...c, [i.id]: n }
    })
  }

  function dec(id: string) {
    setCart((c) => {
      const n = (c[id] ?? 0) - 1
      const { [id]: _drop, ...rest } = c
      return n > 0 ? { ...c, [id]: n } : rest
    })
  }

  async function charge() {
    if (!storeId) return toast('Selecciona un punto de venta', 'err')
    if (cartLines.length === 0) return
    setBusy(true)
    const { data, error } = await supabase.rpc('create_pos_order', {
      p_store: storeId,
      p_items: cartLines.map(([id, n]) => ({ product_id: id, quantity: n })),
      p_code: code || null,
      p_customer_id: customerId || null,
      p_payment_method: pay,
      p_notes: notes.trim() || null,
    })
    setBusy(false)
    if (error) return toast(errMsg(error), 'err')
    const res = data as Priced & { order_number?: number }
    if (!res.ok) return setErr('Código de cliente no válido o inactivo.')
    // Preparar datos para imprimir recibo de forma ultra segura
    try {
      const now = new Date();
      const custList = Array.isArray(customers) ? customers : (Array.isArray(customers?.data) ? customers.data : []);
      const selCustomer = custList.find((c: any) => c && c.id === customerId);
      
      const invoiceItems = (cartLines || []).map(([id, qty]) => {
        const prod = byId ? byId.get(id) : null;
        const unitPrice = Number(prod?.price) || 0;
        return {
          name: prod?.name || "Perfume",
          sku: prod?.sku || "",
          qty: Number(qty) || 1,
          price: unitPrice,
          total: unitPrice * (Number(qty) || 1)
        };
      });

      const receiptPayload: ReceiptPayload = {
        businessName: typeof BRAND === "string" ? BRAND : "Infinite Smells",
        orderNumber: res?.order_number || Math.floor(1000 + Math.random() * 9000),
        date: now.toLocaleDateString("es-DO", { year: "numeric", month: "2-digit", day: "2-digit" }),
        time: now.toLocaleTimeString("es-DO", { hour: "2-digit", minute: "2-digit", hour12: true }),
        customerName: selCustomer?.name ? selCustomer.name : (code ? `Cliente (${code})` : "Consumidor Final"),
        customerCode: code || undefined,
        paymentMethod: pay || "efectivo",
        items: invoiceItems,
        subtotal: Number(priced?.subtotal) || Number(res?.total) || 0,
        discount: Number(priced?.discount_amount) || 0,
        shipping: Number(priced?.shipping) || 0,
        total: Number(res?.total) || 0
      };

      setReceiptData(receiptPayload);
    } catch (e) {
      console.error("Error al preparar recibo:", e);
      // Fallback de emergencia para que el modal SIEMPRE abra
      setReceiptData({
        businessName: typeof BRAND === "string" ? BRAND : "Infinite Smells",
        orderNumber: res?.order_number || 1,
        date: new Date().toLocaleDateString("es-DO"),
        time: new Date().toLocaleTimeString("es-DO", { hour: "2-digit", minute: "2-digit" }),
        customerName: "Consumidor Final",
        paymentMethod: pay || "efectivo",
        items: [],
        subtotal: Number(res?.total) || 0,
        total: Number(res?.total) || 0
      });
    }

    toast(`Venta #${res.order_number} registrada · ${money(res.total)}`);
    setCart({})
    setCode('')
    setNotes('')
    setCustomerId('')
    items.reload()
  }

  const storeName = myStores.find((s) => s.id === storeId)?.name

  return (
    <>
      <PageTitle title="Nueva venta" sub={storeName ? `Punto de venta: ${storeName}` : 'Selecciona un punto de venta arriba'} />

      <div className="grid gap-6 lg:grid-cols-[1fr_380px] lg:items-start">
        <div>
          <div className="relative mb-4">
            <Search size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-black/35" />
            <input className="field !pl-10" placeholder="Buscar producto, marca o SKU…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          {items.loading && !items.data ? (
            <Loading error={items.error} />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {shown.map((i) => (
                <button
                  key={i.id}
                  type="button"
                  disabled={i.stock <= 0}
                  onClick={() => add(i)}
                  className="card p-4 text-left transition hover:-translate-y-0.5 hover:shadow-lift active:scale-[0.98] disabled:opacity-45"
                >
                  <p className="font-medium leading-snug">{i.name}</p>
                  <p className="text-xs text-black/45">{i.brand ?? i.sku}</p>
                  <div className="mt-3 flex items-center justify-between">
                    <span className="font-display text-xl font-semibold text-army-800">{money(i.price)}</span>
                    <Badge tone={i.stock === 0 ? 'red' : i.stock <= 3 ? 'amber' : 'green'}>{i.stock}</Badge>
                  </div>
                </button>
              ))}
              {shown.length === 0 && <p className="col-span-full py-10 text-center text-sm text-black/40">No hay productos</p>}
            </div>
          )}
        </div>

        <aside className="card space-y-4 p-5 lg:sticky lg:top-24">
          <h2 className="font-display text-2xl font-semibold">Venta actual</h2>
          {cartLines.length === 0 ? (
            <p className="py-6 text-center text-sm text-black/40">Toca un producto para agregarlo</p>
          ) : (
            <ul className="space-y-2">
              {cartLines.map(([id, n]) => {
                const it = byId.get(id) as Item
                return (
                  <li key={id} className="flex items-center gap-2 text-sm">
                    <span className="min-w-0 flex-1 truncate">{it.name}</span>
                    <div className="inline-flex items-center rounded-full bg-black/5 p-0.5">
                      <button type="button" onClick={() => dec(id)} aria-label="Quitar uno" className="grid h-7 w-7 place-items-center rounded-full hover:bg-white">
                        {n === 1 ? <Trash2 size={13} /> : <Minus size={13} />}
                      </button>
                      <span className="w-6 text-center tabular-nums">{n}</span>
                      <button type="button" onClick={() => add(it)} aria-label="Agregar uno" className="grid h-7 w-7 place-items-center rounded-full hover:bg-white">
                        <Plus size={13} />
                      </button>
                    </div>
                    <span className="w-20 text-right tabular-nums">{money(it.price * n)}</span>
                  </li>
                )
              })}
            </ul>
          )}

          <Field label="Código de cliente (opcional)">
            <input className="field uppercase" value={code} onChange={(e) => setCode(e.target.value.trim().toUpperCase())} placeholder="Ej. IS001" autoComplete="off" />
          </Field>
          <Field label="Cliente (opcional)">
            <select className="field" value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
              <option value="">Cliente general</option>
              {(customers.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Forma de pago">
            <select className="field" value={pay} onChange={(e) => setPay(e.target.value)}>
              <option value="efectivo">Efectivo</option>
              <option value="transferencia">Transferencia</option>
              <option value="tarjeta">Tarjeta</option>
              <option value="credito">Crédito</option>
            </select>
          </Field>
          <Field label="Nota (opcional)">
            <input className="field" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>

          {priced && (
            <dl className="space-y-1.5 border-t border-black/10 pt-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-black/50">Subtotal</dt>
                <dd className="tabular-nums">{money(priced.subtotal)}</dd>
              </div>
              {priced.discount_amount > 0 && (
                <div className="flex justify-between text-army-700">
                  <dt>Descuento{priced.discount_percent > 0 ? ` (${priced.discount_percent}%)` : ''}</dt>
                  <dd className="tabular-nums">−{money(priced.discount_amount)}</dd>
                </div>
              )}
              <div className="flex items-baseline justify-between pt-1">
                <dt className="font-medium">Total</dt>
                <dd className="font-display text-3xl font-semibold tabular-nums">{money(priced.total)}</dd>
              </div>
            </dl>
          )}
          {err && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{err}</p>}

          <button type="button" className="btn-primary w-full !py-3.5" disabled={busy || cartLines.length === 0 || !!err} onClick={charge}>
            {busy ? 'Registrando…' : 'Cobrar y registrar venta'}
          </button>
        </aside>
      </div>
      {receiptData && (
        <Modal
          title="Venta completada con éxito"
          onClose={() => setReceiptData(null)}
          footer={
            <div className="flex items-center justify-end gap-2 w-full">
              <button
                type="button"
                className="btn-ghost btn-sm"
                onClick={() => setReceiptData(null)}
              >
                Cerrar sin imprimir
              </button>
              <button
                type="button"
                className="btn-primary btn-sm inline-flex items-center gap-2"
                onClick={() => {
                  printReceipt(receiptData);
                  setReceiptData(null);
                }}
              >
                <Printer size={15} /> Imprimir factura
              </button>
            </div>
          }
        >
          <div className="space-y-3 py-1">
            <div className="flex items-center gap-3 rounded-xl bg-emerald-50 p-3 text-emerald-900 border border-emerald-200/60">
              <CheckCircle size={22} className="shrink-0 text-emerald-600" />
              <div>
                <p className="text-sm font-semibold">Venta #{receiptData.orderNumber} registrada</p>
                <p className="text-xs text-emerald-800/80">Total cobrado: RD${receiptData.total.toLocaleString("es-DO", { minimumFractionDigits: 2 })}</p>
              </div>
            </div>
            <p className="text-sm text-black/60">
              ¿Deseas imprimir el comprobante para el cliente ahora? Si tienes una impresora de tickets conectada, saldrá automáticamente.
            </p>
          </div>
        </Modal>
      )}

    </>
  )
}
