'use client'

import Link from 'next/link'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Banknote, Building2, Check, Copy, ImageOff, MessageCircle, Minus, Plus, Tag, Trash2, UploadCloud, X } from 'lucide-react'
import { getSupabase } from '@/lib/supabase/client'
import { useCart } from './CartProvider'
import { money, waLink } from '@/lib/format'
import { buildOrderMessage } from '@/lib/whatsapp'
import { finalizeCheckout, verifyCollaboratorCode } from '@/actions/checkout'
import { verifyCustomerCodeWithRateLimitAction } from '@/actions/wholesale'
import { uploadOrderReceiptAction } from '@/actions/storage'
import { compressImage } from '@/lib/image'
import type { CatalogProduct, Priced, PricedLine, BankAccount } from '@/lib/types'

type Delivery = 'pickup' | 'delivery'
type PaymentMethod = 'transfer' | 'cash'

interface Done {
  number: number
  link: string
  text: string
}

interface CollabInfo {
  id: string
  name: string
  code: string
  discount_percent: number
}

export function CartView({
  whatsapp,
  business,
  shippingRates,
  bankAccounts: initialBankAccounts,
}: {
  whatsapp: string
  business: string
  shippingRates?: {
    delivery: number
    otherCity: number
    sfm?: number
  }
  bankAccounts?: BankAccount[]
}) {
  const supabase = getSupabase()
  const { lines, ready, code, setQty, remove, clear, setCode, isWholesale, wholesaleCustomer, wholesaleSettings, activateWholesale, deactivateWholesale } = useCart()

  const [products, setProducts] = useState<Record<string, CatalogProduct>>({})
  const [priced, setPriced] = useState<Priced | null>(null)
  const [pricing, setPricing] = useState(false)
  const [err, setErr] = useState('')
  const [codeInput, setCodeInput] = useState('')
  const [codeMsg, setCodeMsg] = useState('')
  const [appliedCode, setAppliedCode] = useState('')
  const [verifyingCode, setVerifyingCode] = useState(false)
  const [isCodeBlocked, setIsCodeBlocked] = useState(false)
  const [blockCountdown, setBlockCountdown] = useState(0)

  // Temporizador para desbloquear el botón tras finalizar la ventana de espera
  useEffect(() => {
    if (blockCountdown <= 0) {
      setIsCodeBlocked(false)
      return
    }
    const timer = setInterval(() => {
      setBlockCountdown((prev) => {
        if (prev <= 1) {
          setIsCodeBlocked(false)
          setCodeMsg('')
          return 0
        }
        return prev - 1
      })
    }, 1000)
    return () => clearInterval(timer)
  }, [blockCountdown])

  // Apartado Código Colaborador
  const [collabCodeInput, setCollabCodeInput] = useState('')
  const [appliedCollab, setAppliedCollab] = useState<CollabInfo | null>(null)
  const [collabMsg, setCollabMsg] = useState('')
  const [verifyingCollab, setVerifyingCollab] = useState(false)

  const [delivery, setDelivery] = useState<Delivery>('pickup')
  const [shippingZone, setShippingZone] = useState<'delivery' | 'other_city'>('delivery')
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>(initialBankAccounts ?? [])
  const [selectedBank, setSelectedBank] = useState<string>(initialBankAccounts?.[0]?.id ?? '')
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    initialBankAccounts && initialBankAccounts.length === 0 ? 'cash' : 'transfer'
  )

  useEffect(() => {
    if (initialBankAccounts !== undefined) {
      setBankAccounts(initialBankAccounts)
      if (initialBankAccounts.length === 0) {
        setPaymentMethod('cash')
      } else if (!initialBankAccounts.some((b) => b.id === selectedBank)) {
        setSelectedBank(initialBankAccounts[0].id)
      }
    }
  }, [initialBankAccounts, selectedBank])

  useEffect(() => {
    if (bankAccounts.length > 0 && (!selectedBank || !bankAccounts.some((b) => b.id === selectedBank))) {
      setSelectedBank(bankAccounts[0].id)
    }
  }, [bankAccounts, selectedBank])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    const urlTenant = params.get('empresa') || params.get('c')
    if (!urlTenant) {
      try {
        const savedTenant = sessionStorage.getItem('infinite_active_store_slug')
        if (savedTenant && savedTenant !== 'infinite-smells') {
          window.location.replace(`/carrito?empresa=${encodeURIComponent(savedTenant)}`)
        }
      } catch {}
    }
  }, [])
  const [paymentReference, setPaymentReference] = useState('')
  const [receiptFile, setReceiptFile] = useState<File | null>(null)
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null)
  const [copiedBank, setCopiedBank] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [address, setAddress] = useState('')
  const [notes, setNotes] = useState('')
  const [sending, setSending] = useState(false)
  const [done, setDone] = useState<Done | null>(null)
  const [readyFallback, setReadyFallback] = useState(false)
  const seq = useRef(0)
  const productsRef = useRef(products)
  productsRef.current = products

  useEffect(() => {
    const t = setTimeout(() => setReadyFallback(true), 400)
    return () => clearTimeout(t)
  }, [])

  const isCartReady = ready || readyFallback

  const idsKey = lines
    .map((l) => l.id)
    .sort()
    .join(',')
  const linesKey = JSON.stringify(lines)

  useEffect(() => {
    if (isCartReady) setCodeInput(code)
  }, [isCartReady])

  useEffect(() => {
    if (!isCartReady) return
    const ids = idsKey ? idsKey.split(',') : []
    if (ids.length === 0) {
      setProducts({})
      return
    }
    let cancel = false

    Promise.all([
      supabase.from('catalog_products').select('*').in('id', ids),
      supabase.from('settings').select('value').eq('key', 'product_wholesale_prices').maybeSingle(),
      supabase.from('settings').select('value').eq('key', 'product_wholesale_prices_2').maybeSingle(),
    ]).then(([prodsRes, wsRes1, wsRes2]) => {
      if (cancel || !prodsRes.data) return

      let wsMap: Record<string, number> = {}
      if (wsRes1.data?.value) {
        if (typeof wsRes1.data.value === 'object' && !Array.isArray(wsRes1.data.value)) {
          wsMap = wsRes1.data.value as Record<string, number>
        } else if (typeof wsRes1.data.value === 'string') {
          try { wsMap = JSON.parse(wsRes1.data.value) } catch {}
        }
      }

      let wsMap2: Record<string, number> = {}
      if (wsRes2.data?.value) {
        if (typeof wsRes2.data.value === 'object' && !Array.isArray(wsRes2.data.value)) {
          wsMap2 = wsRes2.data.value as Record<string, number>
        } else if (typeof wsRes2.data.value === 'string') {
          try { wsMap2 = JSON.parse(wsRes2.data.value) } catch {}
        }
      }

      const map: Record<string, CatalogProduct> = {}
      ;(prodsRes.data as CatalogProduct[]).forEach((p) => {
        const wp = wsMap[p.id] && Number(wsMap[p.id]) > 0
          ? Number(wsMap[p.id])
          : (p.wholesale_price && Number(p.wholesale_price) > 0 ? Number(p.wholesale_price) : null)
        const wp2 = wsMap2[p.id] && Number(wsMap2[p.id]) > 0
          ? Number(wsMap2[p.id])
          : ((p as any).wholesale_price_2 && Number((p as any).wholesale_price_2) > 0 ? Number((p as any).wholesale_price_2) : null)

        map[p.id] = {
          ...p,
          price: Number(p.price),
          wholesale_price: wp,
          wholesale_price_2: wp2,
        }
      })
      setProducts(map)
      ids.filter((id) => !map[id]).forEach((id) => remove(id))
    })

    return () => {
      cancel = true
    }
  }, [idsKey, isCartReady])

  useEffect(() => {
    if (!isCartReady) return
    if (lines.length === 0) {
      setPriced(null)
      setErr('')
      return
    }
    const mine = ++seq.current
    setPricing(true)
    const t = setTimeout(async () => {
      const { data, error } = await supabase.rpc('price_cart', {
        p_items: lines.map((l) => ({ product_id: l.id, quantity: l.qty })),
        p_code: effectiveCode || null,
        p_delivery: delivery,
      })
      if (mine !== seq.current) return
      setPricing(false)

      let d = data as Priced
      if (error || !d?.ok) {
        if (code) {
          setCodeMsg(error?.message || 'Ese código no es válido o ya no está activo.')
          setCode('')
          // Tarificar de inmediato sin código para no dejar el resumen en '—' y el botón deshabilitado
          const fallbackRes = await supabase.rpc('price_cart', {
            p_items: lines.map((l) => ({ product_id: l.id, quantity: l.qty })),
            p_code: null,
            p_delivery: delivery,
          })
          if (mine !== seq.current) return
          if (!fallbackRes.error && (fallbackRes.data as Priced)?.ok) {
            d = fallbackRes.data as Priced
          } else {
            if (fallbackRes.error) setErr(fallbackRes.error.message)
            return
          }
        } else {
          setErr(error?.message || 'Error al calcular los precios del carrito.')
          return
        }
      }

      setErr('')
      setCodeMsg('')
      setAppliedCode(code)
      if (isWholesale) {
        let wsSubtotal = 0
        const currentProducts = productsRef.current
        const wsLines = d.lines.map((l) => {
          const prod = currentProducts[l.product_id] || products[l.product_id]
          let wsPrice = l.unit_price
          if (wholesaleCustomer?.tier === 2) {
            if (prod?.wholesale_price_2 && Number(prod.wholesale_price_2) > 0) {
              wsPrice = Number(prod.wholesale_price_2)
            } else if (prod?.wholesale_price && Number(prod.wholesale_price) > 0) {
              wsPrice = Number(prod.wholesale_price)
            }
          } else {
            if (prod?.wholesale_price && Number(prod.wholesale_price) > 0) {
              wsPrice = Number(prod.wholesale_price)
            }
          }
          const lineTot = wsPrice * l.quantity
          wsSubtotal += lineTot
          return {
            ...l,
            unit_price: wsPrice,
            line_total: lineTot,
          }
        })
        d.lines = wsLines
        d.subtotal = wsSubtotal
        d.total = Math.max(0, wsSubtotal - (Number(d.discount_amount) || 0) + (Number(d.shipping) || 0))
      }
      setPriced(d)
    }, 250)
    return () => clearTimeout(t)
  }, [linesKey, code, delivery, isCartReady, isWholesale, wholesaleCustomer?.tier, wholesaleCustomer?.code])

  // Sincronizar precios mayoristas si los productos del catálogo terminan de cargar tras el RPC
  useEffect(() => {
    if (!isWholesale || !priced) return
    let wsSubtotal = 0
    let changed = false
    const wsLines = priced.lines.map((l) => {
      const prod = products[l.product_id]
      if (!prod) return l
      let wsPrice = l.unit_price
      if (wholesaleCustomer?.tier === 2) {
        if (prod.wholesale_price_2 && Number(prod.wholesale_price_2) > 0) {
          wsPrice = Number(prod.wholesale_price_2)
        } else if (prod.wholesale_price && Number(prod.wholesale_price) > 0) {
          wsPrice = Number(prod.wholesale_price)
        }
      } else {
        if (prod.wholesale_price && Number(prod.wholesale_price) > 0) {
          wsPrice = Number(prod.wholesale_price)
        }
      }
      if (wsPrice !== l.unit_price) changed = true
      const lineTot = wsPrice * l.quantity
      wsSubtotal += lineTot
      return { ...l, unit_price: wsPrice, line_total: lineTot }
    })
    if (changed) {
      setPriced({
        ...priced,
        lines: wsLines,
        subtotal: wsSubtotal,
        total: Math.max(0, wsSubtotal - (Number(priced.discount_amount) || 0) + (Number(priced.shipping) || 0)),
      })
    }
  }, [products, isWholesale, wholesaleCustomer?.tier])

  const byId = useMemo(() => {
    const m: Record<string, PricedLine> = {}
    priced?.lines.forEach((l) => {
      m[l.product_id] = l
    })
    return m
  }, [priced])
  const issueIds = useMemo(() => new Set((priced?.issues ?? []).map((i) => i.product_id)), [priced])
  const applied = !!code && appliedCode === code

  // El código mayorista de la sesión activa es el mismo código que el
  // servidor necesita en p_code. La sesión se puede activar desde la URL
  // (?mayorista=MAY-...) o desde el modal del catálogo, y en esos dos
  // caminos nunca se escribe el campo `code` del carrito (solo applyCode,
  // al teclear el código en el carrito, hace setCode). Sin esto,
  // place_catalog_order recibe p_code: null y tarifa a PVP aunque el
  // carrito muestre N1 (fallo #103). El código tecleado manda sobre el de
  // la sesión; sin código ni sesión, queda '' y el pedido es PVP normal.
  const effectiveCode = code || wholesaleCustomer?.code || ''

  async function applyCode() {
    const c = codeInput.trim().toUpperCase()
    if (!c || isCodeBlocked || verifyingCode) return
    setCodeMsg('')
    setVerifyingCode(true)
    try {
      const res = await verifyCustomerCodeWithRateLimitAction(c)
      setVerifyingCode(false)
      if (res.blocked) {
        setIsCodeBlocked(true)
        setBlockCountdown(res.retryAfter || 60)
        setCodeMsg('Demasiados intentos, espera un minuto.')
        setCode('')
        return
      }
      if (!res.valid || !res.success) {
        setCodeMsg(res.error || 'Ese código no es válido o ya no está activo.')
        setCode('')
        return
      }
      setCode(res.code || c)
      setCodeMsg('')
      if (res.isWholesale && res.wholesaleCustomer) {
        activateWholesale(res.wholesaleCustomer, res.wholesaleSettings || undefined)
      }
    } catch {
      setVerifyingCode(false)
      setCodeMsg('Error al verificar el código.')
    }
  }

  function removeCode() {
    setCode('')
    setCodeInput('')
    setCodeMsg('')
    setAppliedCode('')
    if (isWholesale) {
      deactivateWholesale()
    }
  }

  // Validación directa del código de colaborador vía Server Action (segura bajo RLS)
  async function applyCollabCode() {
    const c = collabCodeInput.trim().toUpperCase()
    if (!c) return
    setCollabMsg('')
    setVerifyingCollab(true)
    try {
      const res = await verifyCollaboratorCode(c)
      if (!res.success || !res.collab) {
        setCollabMsg(res.error || 'El código de colaboración no existe o no está activo.')
        setAppliedCollab(null)
      } else {
        setAppliedCollab({
          id: res.collab.id,
          name: res.collab.name,
          code: res.collab.code || c,
          discount_percent: Number(res.collab.discount_percent || 0),
        })
        setCollabMsg('')
      }
    } catch {
      setCollabMsg('Error al verificar el código.')
    } finally {
      setVerifyingCollab(false)
    }
  }

  function removeCollabCode() {
    setAppliedCollab(null)
    setCollabCodeInput('')
    setCollabMsg('')
  }

  function copyToClipboard(text: string, id: string) {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(text)
      setCopiedBank(id)
      setTimeout(() => setCopiedBank(null), 2500)
    }
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    const allowedMime = ['image/jpeg', 'image/png', 'image/webp']
    const ext = file.name.split('.').pop()?.toLowerCase() || ''
    const allowedExt = ['jpg', 'jpeg', 'png', 'webp']

    if (!allowedMime.includes(file.type) || !allowedExt.includes(ext)) {
      setErr('Por favor selecciona una imagen válida en formato JPG, PNG o WEBP.')
      return
    }
    if (file.size > 15 * 1024 * 1024) {
      setErr('La imagen del comprobante no debe superar los 15MB.')
      return
    }
    setErr('')
    try {
      const compressed = await compressImage(file, { maxWidth: 1200, maxHeight: 1600, quality: 0.8 })
      setReceiptFile(compressed)
      setReceiptPreview(URL.createObjectURL(compressed))
    } catch {
      setReceiptFile(file)
      setReceiptPreview(URL.createObjectURL(file))
    }
  }

  function removeReceipt() {
    setReceiptFile(null)
    if (receiptPreview) {
      URL.revokeObjectURL(receiptPreview)
      setReceiptPreview(null)
    }
  }

  const totalUnits = useMemo(() => lines.reduce((acc, l) => acc + l.qty, 0), [lines])
  const minWholesaleUnits = Number(wholesaleSettings?.minUnits || 3)
  const isWholesaleConditionMet = !isWholesale || totalUnits >= minWholesaleUnits

  const rates = useMemo(
    () => ({
      delivery: Number(shippingRates?.delivery ?? 150),
      otherCity: Number(shippingRates?.otherCity ?? 300),
    }),
    [shippingRates],
  )

  const currentShippingFee = useMemo(() => {
    if (delivery === 'pickup') return 0
    if (shippingZone === 'other_city') return rates.otherCity
    return rates.delivery
  }, [delivery, shippingZone, rates])

  const deliveryLabel = useMemo(() => {
    if (delivery === 'pickup') return 'Retiro en tienda física'
    if (shippingZone === 'other_city') return `Envío a Otra ciudad / Provincias (${money(rates.otherCity)})`
    return `Delivery local (${money(rates.delivery)})`
  }, [delivery, shippingZone, rates])

  const collabDiscountAmount = useMemo(() => {
    if (!appliedCollab || !priced) return 0
    const pct = Number(appliedCollab.discount_percent || 0)
    if (pct <= 0) return 0
    return Math.round((Number(priced.subtotal || 0) * pct) / 100)
  }, [appliedCollab, priced])

  const finalTotal = useMemo(() => {
    if (!priced) return 0
    const subtotal = Number(priced.subtotal || 0)
    const discountAmount = Number(priced.discount_amount || 0) + collabDiscountAmount
    return Math.max(0, subtotal - discountAmount + currentShippingFee)
  }, [priced, collabDiscountAmount, currentShippingFee])

  async function send() {
    setErr('')
    if (name.trim().length < 2) return setErr('Escribe tu nombre.')
    if (phone.trim().length < 7) return setErr('Escribe un teléfono válido.')
    if (delivery === 'delivery' && address.trim().length < 5) return setErr('Escribe la dirección de entrega.')
    if (paymentMethod === 'transfer') {
      if (bankAccounts.length === 0) {
        return setErr('Esta tienda no tiene cuentas bancarias configuradas para transferencias. Por favor selecciona pago en efectivo o comunícate por WhatsApp.')
      }
      if (!receiptFile) {
        return setErr('Para pagar por transferencia es obligatorio adjuntar la foto o captura del comprobante.')
      }
    }

    setSending(true)

    // El comprobante se sube DESPUÉS de crear el pedido (SEC-013), atado a
    // su token de checkout. Antes se subía sin pedido ni token.
    let uploadedReceiptUrl: string | null = null

    let paymentMethodLabel = delivery === 'delivery' ? 'Efectivo contra entrega' : 'Efectivo al retirar en tienda'
    if (paymentMethod === 'transfer') {
      const currentBankObj = bankAccounts.find((b) => b.id === selectedBank) || bankAccounts[0]
      paymentMethodLabel = currentBankObj ? `Transferencia (${currentBankObj.bank})` : 'Transferencia Bancaria'
    }

    const wholesaleNote = isWholesale
      ? `[PEDIDO MAYORISTA B2B - ${wholesaleCustomer?.tier === 2 ? 'NIVEL 2 (MAYORISTA)' : 'NIVEL 1 (AL MAYOR)'}] Cliente: ${wholesaleCustomer?.name || name} (Código: ${wholesaleCustomer?.code || ''})`
      : ''
    const collabNote = appliedCollab
      ? `[Colaborador: ${appliedCollab.name} (${appliedCollab.code}) ID:${appliedCollab.id}]`
      : ''
    const shippingNote = delivery === 'delivery'
      ? `[Zona: ${shippingZone === 'other_city' ? 'Otra ciudad / Provincias' : 'Delivery'} (${money(currentShippingFee)})]`
      : '[Entrega: Retiro en tienda]'
    const paymentNote = paymentMethod === 'transfer'
      ? `[Pago: ${paymentMethodLabel}${paymentReference.trim() ? ` · Ref: ${paymentReference.trim()}` : ''}]`
      : `[Pago: ${paymentMethodLabel}]`

    // Auto-registro de colaborador: marcador que liga el pedido a la
    // solicitud pendiente (lo pone la página de estado al pulsar "Hacer mi
    // pedido de 2 piezas"). El marcador solo es un puntero: la activación se
    // verifica en servidor al entregar (identidad, unidades, estado) y nunca
    // se activa nada por el marcador solo.
    let registrationNote = ''
    try {
      const regId = sessionStorage.getItem('infinite_collab_registration_id') || ''
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(regId)) {
        registrationNote = `[REGISTRO-COLABORADOR: ${regId}]`
      }
    } catch {}

    const fullNotes = [wholesaleNote, notes.trim(), shippingNote, collabNote, paymentNote, registrationNote].filter(Boolean).join(' · ')

    const { data, error } = await supabase.rpc('place_catalog_order', {
      p_items: lines.map((l) => ({ product_id: l.id, quantity: l.qty })),
      p_code: effectiveCode || null,
      p_customer_name: name.trim(),
      p_customer_phone: phone.trim(),
      p_delivery: delivery,
      p_address: address.trim() || null,
      p_notes: fullNotes || null,
    })
    setSending(false)
    if (error) return setErr(error.message)

    const res = data as Priced & { order_number: number; whatsapp_number: string | null; checkout_token?: string }
    if (!res.ok) {
      setErr('No se pudo procesar el pedido. Verifica los datos.')
      return
    }

    // El pedido ya existe con su marcador: el enlace registro↔pedido queda
    // guardado en notes y no debe repetirse en el próximo pedido.
    try {
      sessionStorage.removeItem('infinite_collab_registration_id')
    } catch {}

    // SEC-013: pedido ya creado con su token: ahora sí se sube el
    // comprobante atado a ese pedido pendiente.
    if (paymentMethod === 'transfer' && receiptFile) {
      try {
        const fileToUpload = await compressImage(receiptFile, { maxWidth: 1200, maxHeight: 1600, quality: 0.8 })
        const formData = new FormData()
        formData.append('file', fileToUpload)
        formData.append('orderNumber', String(res.order_number))
        formData.append('checkoutToken', res.checkout_token || '')
        const upRes = await uploadOrderReceiptAction(formData)
        if (upRes.success && upRes.publicUrl) {
          uploadedReceiptUrl = upRes.publicUrl
        } else if (upRes.error) {
          console.warn('Aviso: no se pudo guardar comprobante en storage:', upRes.error)
        }
      } catch (uploadError) {
        console.warn('Error subiendo comprobante:', uploadError)
      }
    }

    // Notas finales: igual que antes, pero el comprobante se añade ahora
    // que ya existe (antes se incluía antes de crear el pedido).
    const paymentNoteFinal = paymentMethod === 'transfer'
      ? `[Pago: ${paymentMethodLabel}${paymentReference.trim() ? ` · Ref: ${paymentReference.trim()}` : ''}${uploadedReceiptUrl ? ` · Comprobante: ${uploadedReceiptUrl}` : ''}]`
      : `[Pago: ${paymentMethodLabel}]`
    const finalNotes = [wholesaleNote, notes.trim(), shippingNote, collabNote, paymentNoteFinal, registrationNote].filter(Boolean).join(' · ')

    // Actualización de orden con método de pago, referencia, comprobante, envío y colaborador
    const updatePayload: Record<string, any> = {
      payment_method: paymentMethodLabel,
      payment_reference: paymentReference.trim() || null,
      receipt_url: uploadedReceiptUrl,
      notes: finalNotes,
      shipping: currentShippingFee,
      delivery_method: deliveryLabel,
      total: finalTotal,
    }

    if (appliedCollab) {
      updatePayload.code_used = appliedCollab.code
      updatePayload.discount_amount = (Number(res.discount_amount) || 0) + collabDiscountAmount
      updatePayload.total = finalTotal
    }

    // 1. Guardar de inmediato en la base de datos vía RPC con SECURITY DEFINER (bypassing RLS)
    await supabase.rpc('finalize_catalog_order', {
      p_order_number: res.order_number,
      p_collab_code: appliedCollab?.code || null,
      p_discount_amount: appliedCollab ? collabDiscountAmount : (Number(res.discount_amount) || 0),
      p_total: finalTotal,
      p_payment_method: paymentMethodLabel,
      p_payment_reference: paymentReference.trim() || null,
      p_receipt_url: uploadedReceiptUrl || null,
      p_notes: finalNotes,
    })

    // 2. Respaldo en servidor seguro con validación de checkout_token
    await finalizeCheckout(res.order_number, updatePayload, res.checkout_token).catch(() => {})

    const text = buildOrderMessage({
      business,
      orderNumber: res.order_number,
      lines: res.lines,
      subtotal: Number(res.subtotal),
      code: code || (appliedCollab ? `${appliedCollab.code} (${appliedCollab.name})` : undefined),
      discountPercent: (Number(res.discount_percent) || 0) + (appliedCollab?.discount_percent || 0),
      discountFixed: Number(res.discount_fixed),
      discountAmount: Number(res.discount_amount) + collabDiscountAmount,
      shipping: currentShippingFee,
      total: finalTotal,
      name: name.trim(),
      phone: phone.trim(),
      address: address.trim(),
      delivery,
      deliveryLabel,
      paymentMethod: paymentMethodLabel,
      paymentReference: paymentReference.trim() || undefined,
      hasReceipt: !!uploadedReceiptUrl,
      notes: finalNotes,
    })
    const number = (res.whatsapp_number || whatsapp || '').trim()
    const link = number ? waLink(number, text) : ''

    // Notificación automática a Telegram en segundo plano
    fetch('/api/notify-order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber: res.order_number,
        checkoutToken: res.checkout_token,
        customerName: name.trim(),
        customerPhone: phone.trim(),
        delivery: deliveryLabel,
        address: address.trim(),
        paymentMethod: paymentMethodLabel,
        paymentReference: paymentReference.trim() || null,
        receiptUrl: uploadedReceiptUrl,
        lines: res.lines,
        subtotal: Number(res.subtotal),
        discountAmount: Number(res.discount_amount) + collabDiscountAmount,
        collab: appliedCollab
          ? { name: appliedCollab.name, code: appliedCollab.code, discount_percent: appliedCollab.discount_percent }
          : null,
        shipping: currentShippingFee,
        total: finalTotal,
        notes: finalNotes,
      }),
    }).catch(() => {})

    clear()
    setDone({ number: res.order_number, link, text })
  }

  if (done) {
    return (
      <div className="glass-soft mx-auto max-w-xl animate-sheet-in rounded-[32px] p-8 text-center sm:p-12">
        <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-army-800 text-sand-50 shadow-md">
          <Check size={30} />
        </div>
        <h1 className="mt-6 font-display text-4xl font-semibold text-army-950">¡Pedido #{done.number} generado con éxito!</h1>
        <p className="mt-3 text-sm text-black/65 max-w-md mx-auto">
          Tu pedido ha quedado registrado en nuestro sistema. Para coordinar la entrega y finalizar los detalles, pulsa el botón a continuación para continuar en WhatsApp.
        </p>

        {done.link ? (
          <div className="mt-8 flex flex-col items-center gap-3">
            <a
              href={done.link}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2.5 rounded-full bg-[#25D366] hover:bg-[#20ba5a] text-white font-semibold px-8 py-4 text-base shadow-lift transition duration-300 active:scale-95 w-full sm:w-auto"
            >
              <MessageCircle size={20} /> Continuar en WhatsApp
            </a>
            <p className="text-xs text-black/45">
              Se abrirá WhatsApp con el resumen de tu pedido listo para enviar.
            </p>
          </div>
        ) : (
          <div className="mt-6">
            <p className="text-xs text-black/60 mb-2">Copia este mensaje y envíalo a Infinite Smells:</p>
            <textarea readOnly value={done.text} rows={8} className="field text-left" />
          </div>
        )}

        <div className="mt-8 border-t border-black/10 pt-5">
          <Link href="/catalogo" className="text-sm font-medium text-army-700 underline-offset-4 hover:underline">
            ← Seguir comprando en el catálogo
          </Link>
        </div>
      </div>
    )
  }

  if (!isCartReady) {
    return (
      <div className="glass-soft mx-auto max-w-xl rounded-[32px] p-12 text-center space-y-4 animate-fade-in">
        <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-army-800 border-t-transparent" />
        <p className="text-sm font-medium text-black/60">Cargando carrito…</p>
      </div>
    )
  }

  if (lines.length === 0) {
    return (
      <div className="glass-soft mx-auto max-w-xl rounded-[32px] px-8 py-16 text-center animate-fade-in">
        <p className="font-display text-4xl text-army-950">Tu carrito está vacío</p>
        <p className="mt-2 text-sm text-black/55">Explora la colección y agrega tus fragancias favoritas.</p>
        <Link href="/catalogo" className="btn-primary mt-7">
          Explorar colección
        </Link>
      </div>
    )
  }

  const hasIssues = (priced?.issues.length ?? 0) > 0

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_400px] lg:items-start">
      <div className="space-y-8">
        <section className="space-y-3">
          {lines.map((l) => {
            const p = products[l.id]
            const pl = byId[l.id]
            const bad = issueIds.has(l.id)
            return (
              <div
                key={l.id}
                className={`glass-soft flex items-center gap-4 rounded-[26px] p-3 pr-4 transition ${bad ? 'ring-2 ring-amber-400' : ''}`}
              >
                <div className="h-24 w-20 shrink-0 overflow-hidden rounded-2xl bg-sand-100">
                  {p?.image_url ? (
                    <img src={p.image_url} alt={p.name} className="h-full w-full object-cover" />
                  ) : (
                    <div className="grid h-full w-full place-items-center text-army-700/40">
                      <ImageOff size={22} />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  {p?.brand && <p className="eyebrow !text-[10px]">{p.brand}</p>}
                  <p className="truncate font-display text-xl font-semibold text-army-950">{p?.name ?? pl?.name ?? '…'}</p>
                  <p className="text-sm text-black/50">{pl ? money(pl.unit_price) : ''}</p>
                  {bad && <p className="mt-1 text-xs text-amber-800">No hay suficientes unidades disponibles.</p>}
                  <div className="mt-2 inline-flex items-center rounded-full bg-white/70 p-0.5">
                    <button
                      type="button"
                      onClick={() => setQty(l.id, l.qty - 1)}
                      aria-label="Disminuir cantidad"
                      className="grid h-8 w-8 place-items-center rounded-full transition hover:bg-black/5 active:scale-90"
                    >
                      <Minus size={14} />
                    </button>
                    <span className="w-8 text-center text-sm font-medium tabular-nums">{l.qty}</span>
                    <button
                      type="button"
                      onClick={() => setQty(l.id, l.qty + 1)}
                      aria-label="Aumentar cantidad"
                      className="grid h-8 w-8 place-items-center rounded-full transition hover:bg-black/5 active:scale-90"
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <p className="font-display text-xl font-semibold text-army-800">{pl ? money(pl.line_total) : ''}</p>
                  <button
                    type="button"
                    onClick={() => remove(l.id)}
                    aria-label="Eliminar producto"
                    className="grid h-9 w-9 place-items-center rounded-full text-black/40 transition hover:bg-red-50 hover:text-red-700 active:scale-90"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            )
          })}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-sm">
            <Link href="/catalogo" className="text-army-700 underline-offset-4 hover:underline">
              ← Continuar comprando
            </Link>
            {lines.length > 0 && (
              <button type="button" onClick={clear} className="text-black/45 underline-offset-4 hover:text-red-700 hover:underline">
                Vaciar carrito
              </button>
            )}
          </div>
        </section>

        <section className="glass-soft space-y-4 rounded-[28px] p-6">
          <h2 className="font-display text-3xl font-semibold text-army-950">Tus datos</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-army-700">Nombre</span>
              <input className="field" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-army-700">Teléfono</span>
              <input
                className="field"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                inputMode="tel"
                autoComplete="tel"
                placeholder="809 555 1234"
              />
            </label>
          </div>
          <div>
            <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-army-700">Forma de entrega</span>
            <div className="grid grid-cols-2 gap-2 rounded-full bg-black/5 p-1">
              {(
                [
                  ['pickup', 'Retiro en tienda'],
                  ['delivery', 'Envío a domicilio'],
                ] as const
              ).map(([v, label]) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setDelivery(v)}
                  className={`rounded-full py-2.5 text-sm transition ${
                    delivery === v ? 'bg-white font-medium text-army-900 shadow' : 'text-black/55'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Sub-selector de Tipo de Envío / Zona */}
          {delivery === 'delivery' && (
            <div className="space-y-2 animate-fade-in pt-1">
              <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-army-700">
                Selecciona tipo de envío / zona
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setShippingZone('delivery')}
                  className={`flex flex-col items-center justify-center p-3.5 rounded-2xl border text-center transition-all ${
                    shippingZone === 'delivery'
                      ? 'border-army-800 bg-army-100/90 text-army-950 font-semibold shadow-sm ring-1 ring-army-800/20'
                      : 'border-black/10 bg-white/60 text-black/70 hover:bg-white'
                  }`}
                >
                  <span className="text-xs font-medium">🛵 Delivery Local</span>
                  <span className="font-mono text-xs font-bold text-army-800 mt-0.5">
                    {rates.delivery === 0 ? 'Gratis' : money(rates.delivery)}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setShippingZone('other_city')}
                  className={`flex flex-col items-center justify-center p-3.5 rounded-2xl border text-center transition-all ${
                    shippingZone === 'other_city'
                      ? 'border-army-800 bg-army-100/90 text-army-950 font-semibold shadow-sm ring-1 ring-army-800/20'
                      : 'border-black/10 bg-white/60 text-black/70 hover:bg-white'
                  }`}
                >
                  <span className="text-xs font-medium">🚚 Otra ciudad / Provincias</span>
                  <span className="font-mono text-xs font-bold text-army-800 mt-0.5">
                    {rates.otherCity === 0 ? 'Gratis' : money(rates.otherCity)}
                  </span>
                </button>
              </div>
            </div>
          )}



          {delivery === 'delivery' && (
            <label className="block animate-fade-in">
              <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-army-700">
                {shippingZone === 'other_city'
                  ? 'Dirección completa y provincia / empresa de transporte'
                  : 'Dirección de entrega'}
              </span>
              <input
                className="field"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                autoComplete="street-address"
                placeholder={
                  shippingZone === 'other_city'
                    ? 'Ciudad, provincia, sector, o especificar transporte (Metro Pac, Caribe Tours, etc.)'
                    : 'Calle, número, sector y referencias...'
                }
              />
            </label>
          )}
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-army-700">Notas (opcional)</span>
            <input className="field" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </label>
        </section>

        {/* MÉTODO DE PAGO */}
        <section className="glass-soft space-y-4 rounded-[28px] p-6 animate-fade-in">
          <h2 className="font-display text-3xl font-semibold text-army-950">Método de pago</h2>

          {/* Selector Principal: Transferencia vs Efectivo */}
          <div>
            <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-army-700">
              ¿Cómo deseas pagar?
            </span>
            <div className="grid grid-cols-2 gap-2 rounded-full bg-black/5 p-1">
              <button
                type="button"
                onClick={() => setPaymentMethod('transfer')}
                className={`flex items-center justify-center gap-2 rounded-full py-2.5 text-sm transition ${
                  paymentMethod === 'transfer' ? 'bg-white font-medium text-army-900 shadow' : 'text-black/55'
                }`}
              >
                <Building2 size={16} /> Transferencia
              </button>
              <button
                type="button"
                onClick={() => setPaymentMethod('cash')}
                className={`flex items-center justify-center gap-2 rounded-full py-2.5 text-sm transition ${
                  paymentMethod === 'cash' ? 'bg-white font-medium text-army-900 shadow' : 'text-black/55'
                }`}
              >
                <Banknote size={16} /> Efectivo
              </button>
            </div>
          </div>

          {/* Detalle si es Efectivo */}
          {paymentMethod === 'cash' && (
            <div className="rounded-2xl border border-army-800/10 bg-army-50/50 p-4 text-xs text-army-900 animate-fade-in">
              <p className="font-medium">
                {delivery === 'delivery'
                  ? '💵 Pagas en efectivo al momento de recibir tu entrega.'
                  : '💵 Pagas en efectivo al retirar tu pedido en la tienda.'}
              </p>
              <p className="mt-1 text-black/50">
                Por favor procura tener el monto exacto o especificar en las notas si necesitas cambio.
              </p>
            </div>
          )}

          {/* Detalle si es Transferencia */}
          {paymentMethod === 'transfer' && (
            <div className="space-y-4 animate-fade-in">
              {bankAccounts.length === 0 ? (
                /* ESTADO ARMONIZADO CUANDO LA TIENDA NO TIENE CUENTAS CONFIGURADAS */
                <div className="rounded-2xl border border-army-800/15 bg-white/70 p-6 text-center space-y-4 shadow-sm backdrop-blur-sm">
                  <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-army-100 text-army-900 shadow-sm ring-1 ring-army-800/10">
                    <Building2 size={24} className="stroke-[1.75]" />
                  </div>
                  <div className="space-y-1.5">
                    <h4 className="font-display text-xl font-semibold text-army-950">
                      Transferencias no disponibles
                    </h4>
                    <p className="text-xs text-black/65 max-w-md mx-auto leading-relaxed">
                      Esta tienda aún no ha configurado sus cuentas bancarias. Te recomendamos continuar con <strong>Efectivo</strong> o coordinar el pago directo con la tienda por WhatsApp.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('cash')}
                      className="inline-flex items-center gap-2 rounded-full bg-army-900 hover:bg-army-800 text-sand-50 font-medium text-xs px-5 py-2.5 shadow-sm transition active:scale-95 cursor-pointer"
                    >
                      <Banknote size={15} /> Pagar en Efectivo
                    </button>

                    {whatsapp && (
                      <a
                        href={waLink(whatsapp, `Hola ${business}, deseo consultar los datos bancarios para realizar el pago de mi pedido.`)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 rounded-full border border-black/15 bg-white/90 hover:bg-white text-army-950 font-medium text-xs px-4 py-2.5 shadow-sm transition active:scale-95"
                      >
                        <MessageCircle size={15} className="text-[#25D366]" /> Coordinar por WhatsApp
                      </a>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  <div>
                    <span className="mb-2 block text-xs font-medium uppercase tracking-wider text-army-700">
                      Selecciona tu banco para ver los datos de la cuenta
                    </span>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {bankAccounts.map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => setSelectedBank(b.id)}
                          className={`rounded-xl border p-2.5 text-center text-xs transition ${
                            selectedBank === b.id
                              ? 'border-army-800 bg-army-100 font-semibold text-army-950 shadow-sm'
                              : 'border-black/10 bg-white/60 text-black/60 hover:bg-white'
                          }`}
                        >
                          {b.bank}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Tarjeta de Datos Bancarios */}
                  {(() => {
                    const b = bankAccounts.find((item) => item.id === selectedBank) || bankAccounts[0]
                    if (!b) return null
                    return (
                      <div className="rounded-2xl border border-army-800/15 bg-white/80 p-4 space-y-3">
                        <div className="flex items-center justify-between border-b border-black/5 pb-2">
                          <div>
                            <p className="text-xs font-semibold text-army-900">{b.bank}</p>
                            <p className="text-[11px] text-black/50">{b.type}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => copyToClipboard(b.account, b.id)}
                            className="flex items-center gap-1.5 rounded-lg bg-army-50 px-2.5 py-1.5 text-xs font-medium text-army-800 transition hover:bg-army-100 active:scale-95"
                            title="Copiar número de cuenta"
                          >
                            {copiedBank === b.id ? (
                              <>
                                <Check size={14} className="text-emerald-700" />
                                <span className="text-emerald-800 font-medium">¡Copiado!</span>
                              </>
                            ) : (
                              <>
                                <Copy size={14} />
                                <span>Copiar cuenta</span>
                              </>
                            )}
                          </button>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                          <div>
                            <span className="block text-[11px] text-black/45">Número de cuenta:</span>
                            <span className="font-mono text-sm font-bold tracking-wide text-army-950">{b.account}</span>
                          </div>
                          <div>
                            <span className="block text-[11px] text-black/45">Titular:</span>
                            <span className="font-medium text-army-950">{b.holder}</span>
                          </div>
                          {b.cedula && (
                            <div>
                              <span className="block text-[11px] text-black/45">Cédula:</span>
                              <span className="font-mono text-army-900">{b.cedula}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    )
                  })()}

                  {/* Referencia de Pago (Opcional) */}
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-army-700">
                      Número de Referencia / Comprobante (opcional)
                    </span>
                    <input
                      className="field !py-2.5 font-mono text-sm uppercase"
                      placeholder="Ej: 1492049"
                      value={paymentReference}
                      onChange={(e) => setPaymentReference(e.target.value)}
                    />
                  </label>

                  {/* Subida de Foto de Comprobante (Obligatoria SOLO si hay cuentas bancarias configuradas) */}
                  <div className="space-y-2">
                    <span className="block text-xs font-semibold uppercase tracking-wider text-army-900">
                      Foto o Captura del comprobante <span className="text-red-600 font-bold">* Obligatorio</span>
                    </span>
                    {receiptPreview ? (
                      <div className="relative flex items-center gap-3 rounded-2xl border border-emerald-600/30 bg-emerald-50/70 p-3">
                        <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-black/10 bg-white">
                          <img src={receiptPreview} alt="Comprobante" className="h-full w-full object-cover" />
                        </div>
                        <div className="min-w-0 flex-1 text-xs">
                          <p className="truncate font-semibold text-emerald-950">{receiptFile?.name}</p>
                          <p className="text-[11px] text-emerald-800">
                            {receiptFile ? `${(receiptFile.size / 1024).toFixed(1)} KB` : ''} · Comprobante cargado correctamente ✓
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={removeReceipt}
                          className="grid h-8 w-8 place-items-center rounded-full text-black/40 hover:bg-red-50 hover:text-red-700 transition"
                          title="Cambiar imagen"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    ) : (
                      <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-army-800/25 bg-white/70 p-5 transition hover:border-army-800 hover:bg-white">
                        <UploadCloud size={26} className="text-army-800 mb-1.5" />
                        <span className="text-xs font-bold text-army-950">Adjuntar comprobante de transferencia (Requerido)</span>
                        <span className="text-[11px] text-black/50 mt-0.5">JPG, PNG o WEBP (máx. 5MB)</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={handleFileChange}
                        />
                      </label>
                    )}
                    <p className="text-[11px] text-black/50">
                      {receiptFile
                        ? 'Comprobante listo. Se enviará junto con los datos de tu pedido.'
                        : 'Es obligatorio adjuntar la captura de tu transferencia bancaria para poder completar el pedido.'}
                    </p>
                  </div>
                </>
              )}
            </div>
          )}
        </section>
      </div>

      <aside className="glass-soft space-y-5 rounded-[32px] p-6 lg:sticky lg:top-28">
        <h2 className="font-display text-3xl font-semibold text-army-950">Resumen</h2>

        {/* TARJETA MODO MAYORISTA Y PROGRESO DE CONDICIÓN MÍNIMA */}
        {isWholesale && (
          <div className="rounded-2xl border border-purple-500/40 bg-purple-50 p-4 space-y-2.5 dark:bg-purple-950/30">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-purple-900 dark:text-purple-200 flex items-center gap-1.5">
                👑 Pedido Mayorista ({totalUnits} de {minWholesaleUnits} uds)
              </span>
              <div className="flex items-center gap-2">
                <span className="font-mono font-bold text-purple-700 dark:text-purple-300">
                  {Math.min(100, Math.round((totalUnits / minWholesaleUnits) * 100))}%
                </span>
                <button
                  type="button"
                  onClick={deactivateWholesale}
                  className="text-[11px] text-purple-700 hover:text-purple-900 dark:text-purple-300 dark:hover:text-purple-100 underline cursor-pointer font-medium ml-1"
                  title="Desactivar modo mayorista y volver a precios al detalle"
                >
                  Volver a PVP
                </button>
              </div>
            </div>
            <div className="h-2 w-full rounded-full bg-purple-200/80 dark:bg-black/50 overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  totalUnits >= minWholesaleUnits ? 'bg-emerald-500' : 'bg-purple-600'
                }`}
                style={{ width: `${Math.min(100, (totalUnits / minWholesaleUnits) * 100)}%` }}
              />
            </div>
            {totalUnits < minWholesaleUnits ? (
              <p className="text-xs text-amber-800 dark:text-amber-300 font-medium">
                ⚠️ Agrega {minWholesaleUnits - totalUnits} perfume{minWholesaleUnits - totalUnits > 1 ? 's' : ''} más para completar el mínimo mayorista de {minWholesaleUnits} frascos.
              </p>
            ) : (
              <p className="text-xs text-emerald-800 dark:text-emerald-300 font-medium">
                ✅ ¡Condición mayorista cumplida! ({totalUnits} unidades en el pedido).
              </p>
            )}
          </div>
        )}

        {/* APARTADO CÓDIGO DE COLABORACIÓN */}
        <div className="rounded-2xl border border-army-800/15 bg-army-50/70 p-4 space-y-2.5">
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-army-900">
            <Tag size={14} className="text-army-700" /> Código Colaboración
          </p>
          {appliedCollab ? (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-army-100 px-3.5 py-2.5 text-xs text-army-900">
              <div>
                <span className="block font-bold">Colaborador: {appliedCollab.name}</span>
                <span className="text-[11px] text-army-800/80 font-mono">
                  {appliedCollab.code} {appliedCollab.discount_percent > 0 ? `(-${appliedCollab.discount_percent}%)` : ''}
                </span>
              </div>
              <button
                type="button"
                onClick={removeCollabCode}
                className="text-army-700 hover:text-red-700 p-1 rounded-lg"
                title="Quitar código"
              >
                <X size={15} />
              </button>
            </div>
          ) : (
            <div className="flex gap-2">
              <input
                className="field !py-2 uppercase tracking-wider text-xs font-mono"
                placeholder="Código del colaborador"
                value={collabCodeInput}
                onChange={(e) => setCollabCodeInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && applyCollabCode()}
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
              />
              <button
                type="button"
                onClick={applyCollabCode}
                disabled={!collabCodeInput.trim() || verifyingCollab}
                className="btn-primary btn-sm shrink-0"
              >
                {verifyingCollab ? '...' : 'Aplicar'}
              </button>
            </div>
          )}
          {collabMsg && <p className="text-xs text-red-700">{collabMsg}</p>}
        </div>

        {/* CÓDIGO DE CLIENTE HABITUAL */}
        <div>
          <p className="mb-2 flex items-center gap-2 text-sm font-medium text-army-900">
            <Tag size={15} /> ¿Tienes un código de cliente?
          </p>
          {applied ? (
            <div className="flex animate-fade-in items-center justify-between gap-3 rounded-2xl bg-army-100 px-4 py-3 text-sm text-army-900">
              <span>
                Descuento de cliente aplicado:{' '}
                <b>
                  {priced && priced.discount_percent > 0 ? `${priced.discount_percent}%` : ''}
                  {priced && priced.discount_percent > 0 && priced.discount_fixed > 0 ? ' + ' : ''}
                  {priced && priced.discount_fixed > 0 ? money(priced.discount_fixed) : ''}
                  {priced && priced.discount_percent <= 0 && priced.discount_fixed <= 0 ? 'código verificado' : ''}
                </b>
              </span>
              <button type="button" onClick={removeCode} aria-label="Quitar código" className="text-army-700 hover:text-red-700">
                <X size={16} />
              </button>
            </div>
          ) : (
            <div className="flex gap-2">
              <input
                className={`field !py-2.5 uppercase tracking-wider ${isCodeBlocked ? 'opacity-50 cursor-not-allowed bg-black/5' : ''}`}
                placeholder={isCodeBlocked ? 'Espera un minuto...' : 'Introduce tu código'}
                value={codeInput}
                disabled={isCodeBlocked || verifyingCode}
                onChange={(e) => {
                  setCodeInput(e.target.value.toUpperCase())
                  if (codeMsg && !isCodeBlocked) setCodeMsg('')
                }}
                onKeyDown={(e) => e.key === 'Enter' && !isCodeBlocked && !verifyingCode && applyCode()}
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
              />
              <button
                type="button"
                onClick={applyCode}
                disabled={!codeInput.trim() || pricing || verifyingCode || isCodeBlocked}
                className="btn-primary btn-sm shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {verifyingCode ? 'Verificando…' : isCodeBlocked ? `Espera (${blockCountdown}s)` : 'Aplicar'}
              </button>
            </div>
          )}
          {codeMsg && (
            <p className={`mt-2 text-xs font-medium ${isCodeBlocked ? 'text-amber-800 bg-amber-500/10 border border-amber-500/20 px-3 py-2 rounded-xl' : 'text-red-700'}`}>
              {codeMsg}
            </p>
          )}
        </div>

        <dl className="space-y-2.5 border-t border-black/10 pt-4 text-sm">
          <div className="flex justify-between">
            <dt className="text-black/55">Subtotal</dt>
            <dd className="tabular-nums">{priced ? money(priced.subtotal) : '—'}</dd>
          </div>
          {priced && priced.discount_amount > 0 && (
            <div className="flex justify-between text-army-700">
              <dt>Descuento cliente</dt>
              <dd className="tabular-nums">−{money(priced.discount_amount)}</dd>
            </div>
          )}
          {collabDiscountAmount > 0 && (
            <div className="flex justify-between text-emerald-800 font-medium">
              <dt>Descuento colaboración ({appliedCollab?.discount_percent}%)</dt>
              <dd className="tabular-nums">−{money(collabDiscountAmount)}</dd>
            </div>
          )}
          <div className="flex justify-between">
            <dt className="text-black/55">Envío</dt>
            <dd className="tabular-nums font-semibold text-army-900">
              {currentShippingFee === 0
                ? 'Gratis'
                : `${money(currentShippingFee)} (${
                    delivery === 'pickup'
                      ? 'Retiro'
                      : shippingZone === 'other_city'
                      ? 'Otra ciudad'
                      : 'Delivery'
                  })`}
            </dd>
          </div>
          <div className="flex items-baseline justify-between border-t border-black/10 pt-4">
            <dt className="font-medium">Total</dt>
            <dd className="font-display text-4xl font-semibold text-army-900 tabular-nums">
              {priced ? money(finalTotal) : '—'}
            </dd>
          </div>
        </dl>

        {err && <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-800">{err}</p>}
        {hasIssues && (
          <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Algunos productos no tienen suficientes unidades. Ajusta las cantidades para continuar.
          </p>
        )}

        <button
          type="button"
          onClick={send}
          disabled={
            sending ||
            pricing ||
            !priced ||
            hasIssues ||
            (paymentMethod === 'transfer' && !receiptFile) ||
            (isWholesale && !isWholesaleConditionMet)
          }
          className={`btn-primary w-full !py-4 ${
            isWholesale && !isWholesaleConditionMet
              ? 'opacity-50 cursor-not-allowed !bg-purple-900/60'
              : isWholesale
              ? '!bg-purple-700 hover:!bg-purple-600 text-white shadow-lift'
              : ''
          }`}
        >
          {sending
            ? 'Generando pedido…'
            : isWholesale && !isWholesaleConditionMet
            ? `Mínimo ${minWholesaleUnits} unidades requeridas`
            : isWholesale
            ? '👑 Generar Pedido Mayorista'
            : 'Generar pedido'}
        </button>
        <p className="text-center text-xs text-black/40">
          Guardamos tu pedido y te damos la opción de continuar en WhatsApp.
        </p>
      </aside>
    </div>
  )
}
