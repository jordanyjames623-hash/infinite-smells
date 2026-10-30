'use client'

import { useMemo, useState, useRef, useEffect, useCallback } from 'react'
import Link from 'next/link'
import {
  Calendar,
  Check,
  ClipboardList,
  Clock,
  Copy,
  Crown,
  FileText,
  MessageCircle,
  Minus,
  Plus,
  Printer,
  Search,
  Share2,
  Tag,
  Trash2,
  User,
  X,
  Zap,
  ArrowUpRight,
} from 'lucide-react'
import { useAdmin } from '@/components/admin/AdminContext'
import { Badge, Field, Loading, Modal, PageTitle, th, td } from '@/components/admin/ui'
import { rows, useLoad } from '@/components/admin/hooks'
import { fmtDate, money, waLink } from '@/lib/format'
import { printReceipt } from '@/lib/receipt'
import { buildQuotationMessage } from '@/lib/whatsapp'
import { createQuotationOrder, type QuotationItemInput } from '@/actions/sales'
import { registrarAuditoria } from '@/lib/audit'
import { deleteOrderAction } from '@/actions/orders'
import { getOrCreateInvoiceAction } from '@/actions/invoices'
import { InvoiceModal } from '@/components/admin/InvoiceModal'
import { buildInstantInvoice } from '@/lib/invoiceUtils'
import type { Invoice } from '@/lib/types'

interface ProductCatalogItem {
  id: string
  name: string
  sku: string
  brand: string | null
  price: number
  wholesale_price?: number | null
  wholesale_price_2?: number | null
}

interface SavedQuotationOrder {
  id: string
  order_number: number
  customer_name: string
  customer_phone: string | null
  total: number
  subtotal: number
  discount_amount: number
  created_at: string
  notes: string | null
  order_items?: {
    id: string
    product_name: string
    sku: string | null
    quantity: number
    unit_price: number
  }[]
}

export default function CotizacionesPage() {
  const { supabase, storeId, myStores, company, activeTemplate, toast, companyId } = useAdmin()
  const asideRef = useRef<HTMLDivElement>(null)

  // Pestaña activa: 'create' (Nueva cotización) o 'history' (Historial y movimientos)
  const [tab, setTab] = useState<'create' | 'history'>('create')

  // Búsqueda y catálogo
  const [q, setQ] = useState('')
  const [cart, setCart] = useState<Record<string, { item: QuotationItemInput; qty: number }>>({})

  // Artículo manual / personalizado
  const [showCustomItem, setShowCustomItem] = useState(false)
  const [customName, setCustomName] = useState('')
  const [customPrice, setCustomPrice] = useState('')
  const [customQty, setCustomQty] = useState('1')

  // Datos del cliente para la cotización
  const [customerId, setCustomerId] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [discount, setDiscount] = useState('0')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)

  // Cotización activa para ver/imprimir/compartir en el modal
  const [activeQuotation, setActiveQuotation] = useState<{
    orderNumber: number | string
    date: string
    time: string
    customerName: string
    customerPhone?: string
    items: { name: string; sku?: string; qty: number; price: number; total: number }[]
    subtotal: number
    discount: number
    total: number
    notes?: string
  } | null>(null)

  // Cotización recién creada (para notificación y botón de ver ticket sin bloquear pantalla)
  const [lastGeneratedQuote, setLastGeneratedQuote] = useState<{
    orderNumber: number | string
    date: string
    time: string
    customerName: string
    customerPhone?: string
    items: { name: string; sku?: string; qty: number; price: number; total: number }[]
    subtotal: number
    discount: number
    total: number
    notes?: string
  } | null>(null)

  // Cotización seleccionada para confirmar eliminación
  const [quotationToDelete, setQuotationToDelete] = useState<SavedQuotationOrder | null>(null)
  // Piso de venta (costo + 30%): si el servidor rechaza por debajo del
  // mínimo, se pide la contraseña del admin para autorizar y reintentar.
  const [floorBreach, setFloorBreach] = useState<{ lines: { name: string; floor: number; finalUnitPrice: number }[]; canBypass: boolean } | null>(null)
  const [floorPassword, setFloorPassword] = useState('')
  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null)

  const [copied, setCopied] = useState(false)

  // Cargar catálogo de productos y clientes
  const products = useLoad(async () => {
    let q = supabase.from('products').select('*').order('name')
    if (companyId) {
      if (companyId === 'c0000000-0000-0000-0000-000000000001') {
        q = q.or(`company_id.eq.${companyId},company_id.is.null`)
      } else {
        q = q.eq('company_id', companyId)
      }
    }
    let prods: any[] = []
    try {
      prods = await rows<ProductCatalogItem>(q)
    } catch (err: any) {
      console.error('[Cotizaciones products] Error cargando productos:', err?.message || err)
      prods = []
    }

    // Combinar con precios mayoristas guardados en settings si existen
    try {
      const [setRow1, setRow2] = await Promise.all([
        supabase.from('settings').select('value').eq('key', 'product_wholesale_prices').maybeSingle(),
        supabase.from('settings').select('value').eq('key', 'product_wholesale_prices_2').maybeSingle(),
      ])
      const map1 = (setRow1.data?.value && typeof setRow1.data.value === 'object' ? setRow1.data.value : {}) as Record<string, number>
      const map2 = (setRow2.data?.value && typeof setRow2.data.value === 'object' ? setRow2.data.value : {}) as Record<string, number>

      return prods
        .filter((p) => p.active !== false)
        .map((p) => ({
          ...p,
          price: Number(p.price),
          wholesale_price: map1[p.id] !== undefined ? map1[p.id] : p.wholesale_price ? Number(p.wholesale_price) : null,
          wholesale_price_2: map2[p.id] !== undefined ? map2[p.id] : p.wholesale_price_2 ? Number(p.wholesale_price_2) : null,
        }))
    } catch (err) {
      console.error('[Cotizaciones settings] Error:', err)
    }

    return prods.filter((p) => p.active !== false)
  }, [companyId])

  const customers = useLoad(async () => {
    let q = supabase
      .from('customers')
      .select('*, customer_codes(*)')
      .order('name')
    if (companyId) {
      if (companyId === 'c0000000-0000-0000-0000-000000000001') {
        q = q.or(`company_id.eq.${companyId},company_id.is.null`)
      } else {
        q = q.eq('company_id', companyId)
      }
    }
    try {
      const data = await rows<any>(q)
      return (data ?? []).filter((c: any) => c.active !== false)
    } catch (err: any) {
      console.error('[Cotizaciones customers] Error:', err?.message || err)
      try {
        let fbQ = supabase.from('customers').select('*').order('name')
        if (companyId) {
          if (companyId === 'c0000000-0000-0000-0000-000000000001') {
            fbQ = fbQ.or(`company_id.eq.${companyId},company_id.is.null`)
          } else {
            fbQ = fbQ.eq('company_id', companyId)
          }
        }
        const data = await rows<any>(fbQ)
        return (data ?? []).filter((c: any) => c.active !== false)
      } catch (e2) {
        return []
      }
    }
  }, [companyId])

  // Detección automática del beneficio del cliente seleccionado (Mayorista vs Descuento %)
  const selectedCustomerObj = useMemo(() => {
    if (!customerId) return null
    return (customers.data ?? []).find((c) => c.id === customerId) || null
  }, [customerId, customers.data])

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

  // Obtiene el precio unitario efectivo del producto según beneficio del cliente
  const getItemPrice = useCallback(
    (p: ProductCatalogItem): number => {
      if (customerBenefit?.type === 'wholesale') {
        if (customerBenefit.tier === 2) {
          const wp2 = Number(p.wholesale_price_2)
          if (wp2 > 0) return wp2
        }
        const wp = Number(p.wholesale_price)
        if (wp > 0) return wp
      }
      return Number(p.price) || 0
    },
    [customerBenefit],
  )

  // Cargar historial de cotizaciones guardadas en orders
  const quotationOrders = useLoad(async () => {
    let query = supabase
      .from('orders')
      .select('id, order_number, customer_name, customer_phone, total, subtotal, discount_amount, created_at, notes, order_items(id, product_name, sku, quantity, unit_price)')
      .ilike('notes', '%[COTIZACION%')
      .order('created_at', { ascending: false })

    if (companyId) {
      if (companyId === 'c0000000-0000-0000-0000-000000000001') {
        query = query.or(`company_id.eq.${companyId},company_id.is.null`)
      } else {
        query = query.eq('company_id', companyId)
      }
    }
    if (storeId) query = query.eq('store_id', storeId)
    return rows<SavedQuotationOrder>(query)
  }, [companyId, storeId, tab])

  // Filtrado de productos en catálogo
  const filteredProducts = (products.data ?? []).filter((p) => {
    const term = q.trim().toLowerCase()
    return !term || p.name.toLowerCase().includes(term) || p.sku.toLowerCase().includes(term) || (p.brand ?? '').toLowerCase().includes(term)
  })

  // Recalcular precios de los productos en carrito al cambiar o quitar el cliente
  useEffect(() => {
    setCart((prevCart) => {
      const entries = Object.entries(prevCart)
      if (entries.length === 0) return prevCart
      let changed = false
      const updated: typeof prevCart = {}

      for (const [key, line] of entries) {
        if (!line.item.productId) {
          updated[key] = line
          continue
        }
        const prod = (products.data ?? []).find((p) => p.id === line.item.productId)
        if (!prod) {
          updated[key] = line
          continue
        }
        const targetPrice = getItemPrice(prod)
        if (line.item.price !== targetPrice) {
          changed = true
          updated[key] = {
            ...line,
            item: { ...line.item, price: targetPrice },
          }
        } else {
          updated[key] = line
        }
      }

      return changed ? updated : prevCart
    })
  }, [customerBenefit, products.data, getItemPrice])

  // Funciones del carrito de cotización
  function addItem(p: ProductCatalogItem) {
    const unitPrice = getItemPrice(p)
    setCart((prev) => {
      const existing = prev[p.id]
      const qty = (existing?.qty ?? 0) + 1
      return {
        ...prev,
        [p.id]: {
          item: {
            productId: p.id,
            name: p.name,
            sku: p.sku || undefined,
            price: unitPrice,
            quantity: qty,
          },
          qty,
        },
      }
    })

    // En pantallas móviles, desplazar suavemente al panel superior
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      asideRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  function addCustomItem() {
    const name = customName.trim()
    const price = Number(customPrice) || 0
    const qty = Math.max(1, Number(customQty) || 1)

    if (!name) return toast('Ingresa el nombre del producto o servicio', 'err')
    if (price <= 0) return toast('El precio unitario debe ser mayor a 0', 'err')

    const fakeId = `custom_${Date.now()}`
    setCart((prev) => ({
      ...prev,
      [fakeId]: {
        item: {
          productId: null,
          name,
          sku: 'PERSONALIZADO',
          price,
          quantity: qty,
        },
        qty,
      },
    }))

    setCustomName('')
    setCustomPrice('')
    setCustomQty('1')
    setShowCustomItem(false)
    toast('Artículo añadido a la cotización')

    // En pantallas móviles, desplazar suavemente al panel superior
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      asideRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  function updateQty(id: string, delta: number) {
    setCart((prev) => {
      const cur = prev[id]
      if (!cur) return prev
      const newQty = cur.qty + delta
      if (newQty <= 0) {
        const { [id]: _, ...rest } = prev
        return rest
      }
      return {
        ...prev,
        [id]: {
          item: { ...cur.item, quantity: newQty },
          qty: newQty,
        },
      }
    })
  }

  function removeItem(id: string) {
    setCart((prev) => {
      const { [id]: _, ...rest } = prev
      return rest
    })
  }

  function clearQuote() {
    setCart({})
    setDiscount('0')
    setNotes('')
    setCustomerId('')
    setCustomerName('')
    setCustomerPhone('')
  }

  // Cálculos en tiempo real
  const cartList = Object.values(cart)
  const subtotal = useMemo(() => {
    return cartList.reduce((acc, c) => acc + c.item.price * c.qty, 0)
  }, [cartList])

  // Auto-aplicar porcentaje de descuento si el cliente no es mayorista y tiene descuento asignado
  useEffect(() => {
    if (customerBenefit?.type === 'discount' && customerBenefit.discountPercent > 0) {
      const autoDisc = Math.round((subtotal * customerBenefit.discountPercent) / 100)
      setDiscount(String(autoDisc))
    } else if (!customerBenefit || customerBenefit.type === 'wholesale') {
      setDiscount('0')
    }
  }, [customerBenefit, subtotal])

  const discountNum = Math.max(0, Number(discount) || 0)
  const total = Math.max(0, subtotal - discountNum)

  // Crear la cotización formalmente sin afectar stock
  async function handleGenerateQuote(floorBypassPassword?: string | null) {
    // onClick pasa el evento como primer argumento: solo se acepta string.
    const bypass = typeof floorBypassPassword === 'string' ? floorBypassPassword : null
    if (!storeId) return toast('Selecciona un punto de venta arriba', 'err')
    if (cartList.length === 0) return toast('Agrega al menos un producto a la cotización', 'err')

    const finalClientName = customerName.trim() || 'Cliente'
    const finalClientPhone = customerPhone.trim()

    setBusy(true)
    try {
      const itemsPayload: QuotationItemInput[] = cartList.map((c) => ({
        productId: c.item.productId || null,
        name: c.item.name,
        sku: c.item.sku || null,
        price: c.item.price,
        quantity: c.qty,
      }))

      let benefitTag = ''
      if (customerBenefit?.type === 'wholesale') {
        benefitTag = `[BENEFICIO:PRECIO_MAYORISTA_NIVEL_${customerBenefit.tier}]`
      } else if (customerBenefit?.type === 'discount') {
        benefitTag = `[BENEFICIO:DESCUENTO_${customerBenefit.discountPercent}%]`
      }
      const fullNotes = [notes.trim(), benefitTag].filter(Boolean).join(' · ')

      const res = await createQuotationOrder({
        storeId,
        companyId,
        customerId: customerId || null,
        customerName: finalClientName,
        customerPhone: finalClientPhone || null,
        items: itemsPayload,
        discountAmount: discountNum,
        notes: fullNotes || null,
        floorBypassPassword: bypass ?? null,
      })

      if (!res.success || !res.quotation) {
        setBusy(false)
        const breach = (res as any).floorBreach as { lines: { name: string; floor: number; finalUnitPrice: number }[]; canBypass: boolean } | undefined
        if (breach) {
          setFloorBreach(breach)
          setFloorPassword('')
          return
        }
        return toast(res.error || 'Error al generar la cotización', 'err')
      }

      // Registrar evento de auditoría
      await registrarAuditoria({
        companyId,
        modulo: 'cotizaciones',
        accion: 'CREATE',
        registro_id: String(res.quotation.order_number),
        detalle: { id: res.quotation.id, order_number: res.quotation.order_number, cliente: finalClientName, total },
      })

      toast(`¡Cotización #${res.quotation.order_number} generada con éxito!`)

      const now = new Date()
      const dStr = now.toLocaleDateString('es-DO', { day: '2-digit', month: '2-digit', year: 'numeric' })
      const tStr = now.toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit' })

      const newQuoteData = {
        orderNumber: res.quotation.order_number,
        date: dStr,
        time: tStr,
        customerName: finalClientName,
        customerPhone: finalClientPhone,
        items: itemsPayload.map((it) => ({
          name: it.name,
          sku: it.sku || undefined,
          qty: it.quantity,
          price: it.price,
          total: it.price * it.quantity,
        })),
        subtotal,
        discount: discountNum,
        total,
        notes: fullNotes || undefined,
      }

      // Guardar cotización reciente para acceso rápido
      setLastGeneratedQuote(newQuoteData)
      setActiveQuotation(null)

      clearQuote()
      quotationOrders.reload()

      // Generar/obtener factura persistente de cotización y abrir vista previa modal automáticamente al instante
      const instantInvoice = buildInstantInvoice({
        movementId: res.quotation.id,
        type: 'cotizacion',
        orderNumber: res.quotation.order_number,
        company,
        activeTemplate,
        customerName: finalClientName,
        customerPhone: finalClientPhone || null,
        lines: itemsPayload.map((it) => ({
          description: it.name,
          quantity: it.quantity,
          unit_price: it.price,
          amount: it.price * it.quantity,
          sku: it.sku || null,
        })),
        subtotal,
        discount: discountNum,
        total,
        paymentMethod: null,
        notes: fullNotes || null,
      })
      setPreviewInvoice(instantInvoice)

      void getOrCreateInvoiceAction({
        movementId: res.quotation.id,
        type: 'cotizacion',
        companyId,
        orderNumber: res.quotation.order_number,
        fallbackData: instantInvoice.data,
      }).then((invRes) => {
        if (invRes.success && invRes.invoice) {
          setPreviewInvoice(invRes.invoice)
        }
      }).catch((err) => {
        console.warn('Reintento cotizacion invoice:', err)
        void getOrCreateInvoiceAction({
          movementId: res.quotation.id,
          type: 'cotizacion',
          companyId,
          fallbackData: instantInvoice.data,
        }).then((retryRes) => {
          if (retryRes.success && retryRes.invoice) {
            setPreviewInvoice(retryRes.invoice)
          } else {
            toast('Aviso: no se pudo sincronizar la cotización en la nube', 'err')
          }
        })
      })
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e)
      toast(msg, 'err')
    } finally {
      setBusy(false)
    }
  }

  // Eliminar cotización física de la base de datos
  async function handleConfirmDeleteQuotation() {
    if (!quotationToDelete) return
    setBusy(true)
    try {
      // 1. Probar eliminación mediante Server Action con bypass seguro
      const srvRes = await deleteOrderAction(quotationToDelete.id)
      if (!srvRes.success) {
        // Fallback directo en cliente
        await supabase.from('order_items').delete().eq('order_id', quotationToDelete.id)
        const { error } = await supabase.from('orders').delete().eq('id', quotationToDelete.id)
        if (error) {
          toast(srvRes.error || error.message || 'Error al eliminar cotización', 'err')
          setQuotationToDelete(null)
          return
        }
      }

      await registrarAuditoria({
        companyId,
        modulo: 'cotizaciones',
        accion: 'DELETE',
        registro_id: String(quotationToDelete.order_number),
        detalle: { id: quotationToDelete.id, order_number: quotationToDelete.order_number, cliente: quotationToDelete.customer_name },
      })
      toast('Cotización eliminada con éxito')
      setQuotationToDelete(null)
      quotationOrders.reload()
    } catch (e: any) {
      toast(e?.message || 'Error al eliminar cotización', 'err')
      setQuotationToDelete(null)
    } finally {
      setBusy(false)
    }
  }

  // Abrir cotización pasada desde el historial
  async function openHistoricalQuote(order: SavedQuotationOrder) {
    try {
      const res = await getOrCreateInvoiceAction({
        movementId: order.id,
        type: 'cotizacion',
        companyId,
      })
      if (res.success && res.invoice) {
        setPreviewInvoice(res.invoice)
        return
      }
    } catch {}

    const d = new Date(order.created_at)
    const dStr = d.toLocaleDateString('es-DO', { day: '2-digit', month: '2-digit', year: 'numeric' })
    const tStr = d.toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit' })

    const items = (order.order_items ?? []).map((it) => ({
      name: it.product_name,
      sku: it.sku || undefined,
      qty: it.quantity,
      price: Number(it.unit_price) || 0,
      total: (Number(it.unit_price) || 0) * it.quantity,
    }))

    setActiveQuotation({
      orderNumber: order.order_number,
      date: dStr,
      time: tStr,
      customerName: order.customer_name,
      customerPhone: order.customer_phone || undefined,
      items,
      subtotal: Number(order.subtotal || order.total),
      discount: Number(order.discount_amount || 0),
      total: Number(order.total),
      notes: order.notes?.replace(/\[COTIZACION:[^\]]+\]/g, '').replace(/\[COTIZACIÓN\][^·]+/g, '').replace(/^·\s*|\s*·$/g, '').trim() || undefined,
    })
  }

  // Imprimir comprobante / factura de cotización
  function handlePrintQuotation() {
    if (!activeQuotation) return
    printReceipt({
      businessName: company?.name || 'Infinite Smells',
      orderNumber: activeQuotation.orderNumber,
      date: activeQuotation.date,
      time: activeQuotation.time,
      customerName: activeQuotation.customerName,
      customerPhone: activeQuotation.customerPhone,
      items: activeQuotation.items,
      subtotal: activeQuotation.subtotal,
      discount: activeQuotation.discount,
      total: activeQuotation.total,
      isQuotation: true,
    })
  }

  // Copiar cotización como texto
  function handleCopyText() {
    if (!activeQuotation) return
    const text = buildQuotationMessage({
      business: company?.name || 'Infinite Smells',
      orderNumber: activeQuotation.orderNumber,
      lines: activeQuotation.items.map((i) => ({
        name: i.name,
        quantity: i.qty,
        unit_price: i.price,
        line_total: i.total,
      })),
      subtotal: activeQuotation.subtotal,
      discountAmount: activeQuotation.discount,
      total: activeQuotation.total,
      customerName: activeQuotation.customerName,
      customerPhone: activeQuotation.customerPhone,
      notes: activeQuotation.notes,
    })

    if (navigator.clipboard) {
      navigator.clipboard.writeText(text)
      setCopied(true)
      toast('Cotización copiada al portapapeles')
      setTimeout(() => setCopied(false), 2500)
    }
  }

  // Enlace directo de WhatsApp
  const whatsappShareLink = useMemo(() => {
    if (!activeQuotation) return ''
    const text = buildQuotationMessage({
      business: company?.name || 'Infinite Smells',
      orderNumber: activeQuotation.orderNumber,
      lines: activeQuotation.items.map((i) => ({
        name: i.name,
        quantity: i.qty,
        unit_price: i.price,
        line_total: i.total,
      })),
      subtotal: activeQuotation.subtotal,
      discountAmount: activeQuotation.discount,
      total: activeQuotation.total,
      customerName: activeQuotation.customerName,
      customerPhone: activeQuotation.customerPhone,
      notes: activeQuotation.notes,
    })

    const phone = activeQuotation.customerPhone ? activeQuotation.customerPhone.trim() : ''
    return phone ? waLink(phone, text) : `https://wa.me/?text=${encodeURIComponent(text)}`
  }, [activeQuotation, company?.name])

  const storeName = myStores.find((s) => s.id === storeId)?.name

  return (
    <>
      <PageTitle
        title="Cotizaciones"
        sub={storeName ? `Punto de venta: ${storeName} · Presupuestos de precios sin reservar inventario` : 'Selecciona una sucursal para operar'}
      />

      {/* SELECTOR DE PESTAÑAS: NUEVA COTIZACIÓN VS HISTORIAL */}
      <div className="mb-6 flex items-center justify-between border-b border-white/10 pb-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('create')}
            className={`rounded-2xl px-4 py-2.5 text-xs sm:text-sm font-semibold transition ${
              tab === 'create'
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow-sm'
                : 'text-sand-200/60 hover:text-sand-100 hover:bg-white/[0.04]'
            }`}
          >
            + Nueva Cotización
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`rounded-2xl px-4 py-2.5 text-xs sm:text-sm font-semibold transition ${
              tab === 'history'
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow-sm'
                : 'text-sand-200/60 hover:text-sand-100 hover:bg-white/[0.04]'
            }`}
          >
            Historial & Movimientos ({quotationOrders.data?.length ?? 0})
          </button>
        </div>

        <span className="hidden sm:inline-block text-[11px] font-medium text-sand-200/50">
          ℹ️ Válido por 7 días · No afecta stock
        </span>
      </div>

      {tab === 'create' ? (
        /* ================= VISTA CREAR COTIZACIÓN ================= */
        <div className="grid gap-6 lg:grid-cols-[1fr_380px] lg:items-start animate-fade-in">
          {/* COLUMNA PRODUCTOS (Abajo en móvil, a la izquierda en desktop) */}
          <div className="space-y-4 order-last lg:order-first">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <div className="relative flex-1">
                <Search size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-sand-200/40" />
                <input
                  className="field !pl-10 text-sm"
                  placeholder="Buscar fragancia por nombre, marca o SKU…"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
              </div>
              <button
                type="button"
                onClick={() => setShowCustomItem(true)}
                className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-xs font-semibold text-sand-100 hover:bg-white/[0.08] transition shrink-0"
              >
                <Plus size={14} className="text-amber-400" />
                <span>Artículo Manual</span>
              </button>
            </div>

            {/* Cuadrícula de Productos */}
            {products.loading && !products.data ? (
              <Loading error={products.error} />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 max-h-[580px] overflow-y-auto pr-1">
                {filteredProducts.map((p) => {
                  const inCart = cart[p.id]
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => addItem(p)}
                      className={`card p-4 text-left transition hover:-translate-y-0.5 hover:shadow-lift active:scale-[0.98] ${
                        inCart ? 'ring-2 ring-amber-400/60 bg-amber-950/20' : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-semibold text-sand-50 leading-snug">{p.name}</p>
                        {inCart && (
                          <span className="shrink-0 rounded-full bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                            x{inCart.qty}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-sand-200/60 mt-0.5 font-medium">{p.brand ?? p.sku}</p>
                      <div className="mt-3 flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <span className="font-display text-xl font-bold tracking-tight text-emerald-400 tabular-nums">
                            {money(getItemPrice(p))}
                          </span>
                          {customerBenefit?.type === 'wholesale' && (
                            <span className="rounded bg-purple-500/20 border border-purple-500/35 px-1.5 py-0.2 text-[9px] font-bold text-purple-300">
                              {customerBenefit.tier === 2 ? 'Mayorista' : 'Al Mayor'}
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] font-semibold text-amber-300/80 bg-amber-500/10 px-2 py-0.5 rounded-full border border-amber-500/20">
                          + Agregar
                        </span>
                      </div>
                    </button>
                  )
                })}
                {filteredProducts.length === 0 && (
                  <p className="col-span-full py-12 text-center text-sm text-sand-200/40">
                    No se encontraron productos con ese término
                  </p>
                )}
              </div>
            )}
          </div>

          {/* ASIDE DE COTIZACIÓN (Primero en móvil, a la derecha en desktop) */}
          <aside ref={asideRef} id="panel-cotizacion" className="card space-y-4 p-4 sm:p-5 order-first lg:order-last lg:sticky lg:top-24 scroll-mt-20">
            <div className="border-b border-white/10 pb-3 flex items-center justify-between">
              <div>
                <h2 className="font-display text-2xl font-bold flex items-center gap-2 text-amber-200">
                  <FileText size={20} className="text-amber-400" /> Cotización
                </h2>
                <p className="text-xs text-sand-200/60 mt-0.5">Válida por 7 días · No afecta inventario</p>
              </div>
              {cartList.length > 0 && (
                <button
                  type="button"
                  onClick={clearQuote}
                  className="text-xs text-rose-400 hover:text-rose-300 hover:underline"
                >
                  Limpiar
                </button>
              )}
            </div>

            {/* Lista de Artículos en la Cotización */}
            {cartList.length === 0 ? (
              <div className="py-8 text-center text-xs text-sand-200/40 space-y-1">
                <ClipboardList size={32} className="mx-auto text-sand-200/20 mb-2" />
                <p>Toca fragancias del catálogo o agrega un artículo manual para cotizar.</p>
              </div>
            ) : (
              <ul className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {cartList.map(({ item, qty }) => {
                  const lineId = item.productId || item.name
                  return (
                    <li key={lineId} className="flex items-center justify-between gap-2 text-xs border-b border-white/5 pb-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-sand-50">{item.name}</p>
                        <p className="text-sand-200/50">
                          {money(item.price)} c/u
                          {customerBenefit?.type === 'wholesale' && (
                            <span className="ml-1 text-purple-400 font-bold">
                              ({customerBenefit.tier === 2 ? 'Mayorista' : 'Al Mayor'})
                            </span>
                          )}
                        </p>
                      </div>
                      <div className="inline-flex items-center rounded-full bg-white/[0.06] border border-white/10 p-0.5">
                        <button
                          type="button"
                          onClick={() => updateQty(lineId, -1)}
                          className="grid h-6 w-6 place-items-center rounded-full hover:bg-white/10 text-sand-200"
                        >
                          {qty === 1 ? <Trash2 size={11} className="text-rose-400" /> : <Minus size={11} />}
                        </button>
                        <span className="w-6 text-center tabular-nums font-semibold text-sand-50">{qty}</span>
                        <button
                          type="button"
                          onClick={() => updateQty(lineId, 1)}
                          className="grid h-6 w-6 place-items-center rounded-full hover:bg-white/10 text-sand-200"
                        >
                          <Plus size={11} />
                        </button>
                      </div>
                      <span className="w-16 text-right font-mono font-bold text-sand-50 tabular-nums">
                        {money(item.price * qty)}
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}

            {/* Datos del Cliente */}
            <div className="space-y-3 pt-2 border-t border-white/10">
              <Field label="Cliente recurrente (opcional)">
                <select
                  className="field !py-2 text-xs"
                  value={customerId}
                  onChange={(e) => {
                    const id = e.target.value
                    setCustomerId(id)
                    const found = (customers.data ?? []).find((c) => c.id === id)
                    if (found) {
                      setCustomerName(found.name)
                      setCustomerPhone(found.phone || '')
                    }
                  }}
                >
                  <option value="">Seleccionar cliente existente…</option>
                  {(customers.data ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.phone ? `(${c.phone})` : ''}
                    </option>
                  ))}
                </select>
              </Field>

              <div className="grid grid-cols-2 gap-2">
                <Field label="Nombre del cliente">
                  <input
                    className="field !py-2 text-xs"
                    placeholder="Ej. Juan Pérez"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                  />
                </Field>
                <Field label="WhatsApp / Teléfono">
                  <input
                    className="field !py-2 text-xs font-mono"
                    placeholder="Ej. 8095551234"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                  />
                </Field>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <Field label="Descuento (RD$)">
                  <input
                    className="field !py-2 text-xs font-mono"
                    type="number"
                    min="0"
                    placeholder="0"
                    value={discount}
                    onChange={(e) => setDiscount(e.target.value)}
                  />
                </Field>
                <Field label="Nota / Comentarios">
                  <input
                    className="field !py-2 text-xs"
                    placeholder="Opcional..."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </Field>
              </div>
            </div>

            {/* Resumen de Totales */}
            <div className="rounded-2xl border border-amber-500/20 bg-amber-950/20 p-4 space-y-2 backdrop-blur-md">
              <div className="flex justify-between text-xs text-sand-200/70">
                <span>Subtotal:</span>
                <span className="font-mono font-semibold text-sand-50">{money(subtotal)}</span>
              </div>
              {discountNum > 0 && (
                <div className="flex justify-between text-xs text-amber-300">
                  <span>Descuento aplicado:</span>
                  <span className="font-mono font-semibold">−{money(discountNum)}</span>
                </div>
              )}
              <div className="flex items-baseline justify-between border-t border-white/10 pt-2">
                <span className="font-bold text-xs uppercase tracking-wider text-sand-200">TOTAL COTIZADO:</span>
                <span className="font-display text-2xl font-bold text-amber-200 tabular-nums">
                  {money(total)}
                </span>
              </div>
            </div>

            {/* Banner de acceso rápido a la última cotización sin bloquear pantalla */}
            {lastGeneratedQuote && (
              <div className="rounded-2xl border border-amber-500/40 bg-amber-950/40 p-3.5 flex items-center justify-between text-xs animate-fade-in shadow-sm">
                <div>
                  <span className="font-bold text-amber-300 flex items-center gap-1.5">
                    <Check size={14} className="text-emerald-400" /> Cotización #{lastGeneratedQuote.orderNumber} lista
                  </span>
                  <p className="text-[11px] text-sand-200/70 mt-0.5 font-medium">
                    {lastGeneratedQuote.customerName} · {money(lastGeneratedQuote.total)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveQuotation(lastGeneratedQuote)}
                  className="rounded-xl bg-amber-500 hover:bg-amber-400 text-black px-3.5 py-1.5 font-bold text-xs shadow transition active:scale-95 cursor-pointer"
                >
                  Ver ticket
                </button>
              </div>
            )}

            {/* Botón Principal: Generar Cotización */}
            <button
              type="button"
              disabled={busy || cartList.length === 0}
              onClick={() => void handleGenerateQuote()}
              className="w-full flex items-center justify-center gap-2 rounded-2xl bg-amber-500 hover:bg-amber-400 text-black font-bold py-3.5 px-4 shadow-lg transition active:scale-[0.98] disabled:opacity-40 disabled:pointer-events-none text-sm"
            >
              <FileText size={17} />
              <span>{busy ? 'Generando cotización…' : 'Generar y Compartir Cotización'}</span>
            </button>
          </aside>
        </div>
      ) : (
        /* ================= VISTA HISTORIAL & MOVIMIENTOS ================= */
        <div className="card space-y-4 p-0 overflow-x-auto animate-fade-in">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-white/10 bg-white/[0.02]">
                <th className={`${th} text-center w-28`}># Cotización</th>
                <th className={`${th} text-left`}>Cliente</th>
                <th className={`${th} text-center w-36`}>Teléfono</th>
                <th className={`${th} text-center whitespace-nowrap px-4`}>Fecha Emisión</th>
                <th className={`${th} text-center w-32`}>Validez</th>
                <th className={`${th} text-right w-36`}>Total</th>
                <th className={`${th} text-center w-32`}>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {(quotationOrders.data ?? []).map((o) => {
                const createdTime = new Date(o.created_at).getTime()
                const expireTime = createdTime + 7 * 24 * 60 * 60 * 1000
                const isExpired = Date.now() > expireTime

                return (
                  <tr key={o.id} className="border-b border-white/5 last:border-0 hover:bg-white/[0.02] transition">
                    <td className={`${td} text-center`}>
                      <span className="font-mono text-xs font-bold text-amber-300 bg-white/[0.04] px-2.5 py-0.5 rounded-lg border border-white/5 inline-block">
                        #{o.order_number}
                      </span>
                    </td>
                    <td className={`${td} text-left`}>
                      <span className="font-semibold text-sand-50">{o.customer_name}</span>
                    </td>
                    <td className={`${td} text-center font-mono text-sand-200/70 text-xs`}>
                      {o.customer_phone || '—'}
                    </td>
                    <td className={`${td} text-center text-sand-200/70 text-xs font-mono whitespace-nowrap`}>
                      {fmtDate(o.created_at)}
                    </td>
                    <td className={`${td} text-center`}>
                      <div className="flex justify-center">
                        {isExpired ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2.5 py-0.5 text-[10px] font-bold text-rose-300 border border-rose-500/30">
                            Vencida (&gt;7d)
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300 border border-emerald-500/30">
                            Válida
                          </span>
                        )}
                      </div>
                    </td>
                    <td className={`${td} text-right font-mono text-base font-bold text-emerald-400 tabular-nums`}>
                      {money(o.total)}
                    </td>
                    <td className={`${td} text-center`}>
                      <div className="flex justify-center items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openHistoricalQuote(o)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 px-3 py-1.5 text-xs font-semibold text-sand-100 transition active:scale-95 cursor-pointer shadow-sm"
                        >
                          <Printer size={13} className="text-amber-400" />
                          <span>Ver Factura</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setQuotationToDelete(o)}
                          className="inline-flex items-center gap-1 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 px-2.5 py-1.5 text-xs font-semibold text-rose-300 transition active:scale-95 cursor-pointer shadow-sm"
                          title="Eliminar cotización"
                        >
                          <Trash2 size={13} />
                          <span>Eliminar</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
              {(quotationOrders.data ?? []).length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-16 text-center text-sm text-sand-200/40">
                    Aún no hay cotizaciones registradas. Cambia a la pestaña &quot;+ Nueva Cotización&quot; para generar la primera.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* MODAL: FACTURA / TICKET DE COTIZACIÓN (Backdrop click-outside habilitado) */}
      {activeQuotation && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md animate-fade-in"
          onClick={() => setActiveQuotation(null)}
        >
          <div
            className="w-full max-w-md rounded-[32px] border border-white/15 bg-[#07130b] p-6 shadow-2xl space-y-5 animate-sheet-in"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Cabecera del Modal */}
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2 text-amber-300">
                <FileText size={20} />
                <span className="font-display text-lg font-bold">Cotización #{activeQuotation.orderNumber}</span>
              </div>
              <button
                type="button"
                onClick={() => setActiveQuotation(null)}
                className="grid h-8 w-8 place-items-center rounded-full text-sand-200/50 hover:bg-white/10 hover:text-white transition"
              >
                <X size={16} />
              </button>
            </div>

            {/* Vista previa tipo Ticket Térmico de Factura */}
            <div className="rounded-2xl border border-black/10 bg-white p-5 text-black font-mono text-xs shadow-inner space-y-3">
              {/* Encabezado del ticket */}
              <div className="text-center">
                <h3 className="font-black text-sm uppercase tracking-wider">{company?.name || 'INFINITE SMELLS'}</h3>
                <div className="font-bold text-xs mt-0.5 tracking-wide">COTIZACIÓN #{activeQuotation.orderNumber}</div>
                <div className="text-[10px] text-gray-500 uppercase mt-0.5">Presupuesto preliminar · No reserva inventario</div>
              </div>

              <div className="border-t border-dashed border-black/30 pt-2 space-y-0.5 text-[11px]">
                <div><span className="font-bold">Fecha:</span> {activeQuotation.date} <span className="font-bold ml-2">Hora:</span> {activeQuotation.time}</div>
                <div><span className="font-bold">Cliente:</span> {activeQuotation.customerName}</div>
                {activeQuotation.customerPhone && (
                  <div><span className="font-bold">Teléfono:</span> {activeQuotation.customerPhone}</div>
                )}
              </div>

              {/* Tabla de artículos */}
              <div className="border-t border-dashed border-black/30 pt-2">
                <div className="flex justify-between font-bold text-[10px] uppercase border-b border-dashed border-black/20 pb-1">
                  <span>CANT / ARTÍCULO</span>
                  <span>TOTAL</span>
                </div>
                <div className="space-y-1.5 pt-1.5 max-h-40 overflow-y-auto pr-1">
                  {activeQuotation.items.map((it, idx) => (
                    <div key={idx} className="flex justify-between text-[11px] leading-tight">
                      <div className="pr-2">
                        <div className="font-bold">{it.name}</div>
                        <div className="text-[10px] text-gray-600">{it.qty} x {money(it.price)}</div>
                      </div>
                      <div className="font-bold whitespace-nowrap">{money(it.total)}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Totales */}
              <div className="border-t border-dashed border-black/30 pt-2 space-y-1 text-[11px]">
                <div className="flex justify-between">
                  <span>Subtotal:</span>
                  <span className="font-bold">{money(activeQuotation.subtotal)}</span>
                </div>
                {activeQuotation.discount > 0 && (
                  <div className="flex justify-between text-red-700">
                    <span>Descuento:</span>
                    <span className="font-bold">−{money(activeQuotation.discount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-black border-t border-black/20 pt-1">
                  <span>TOTAL COTIZADO:</span>
                  <span>{money(activeQuotation.total)}</span>
                </div>
              </div>

              {/* Leyenda obligatoria de validez */}
              <div className="border-t border-double border-black/40 pt-3 text-center space-y-0.5">
                <div className="font-black text-[10px] uppercase tracking-wide">
                  Los precios pueden variar
                </div>
                <div className="font-bold text-[10px] text-gray-800">
                  Cotización válida por una semana (7 días)
                </div>
                <div className="text-[9px] text-gray-500 mt-1">
                  Gracias por cotizar con {company?.name || 'Infinite Smells'}
                </div>
              </div>
            </div>

            {/* Botones de Acción Armonizados */}
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={handlePrintQuotation}
                className="w-full flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 !text-white font-extrabold py-3.5 text-xs shadow-lift transition active:scale-95 border border-emerald-400/30"
              >
                <Printer size={16} className="text-emerald-200" />
                <span>Imprimir / Descargar Cotización (Ticket)</span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <a
                  href={whatsappShareLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-1.5 rounded-2xl bg-[#25D366] hover:bg-[#20ba5a] text-white font-bold py-2.5 text-xs shadow transition active:scale-95 text-center"
                >
                  <MessageCircle size={15} />
                  <span>WhatsApp</span>
                </a>

                <button
                  type="button"
                  onClick={handleCopyText}
                  className="flex items-center justify-center gap-1.5 rounded-2xl border border-white/15 bg-white/[0.05] hover:bg-white/[0.1] text-sand-100 font-semibold py-2.5 text-xs transition active:scale-95"
                >
                  {copied ? <Check size={15} className="text-emerald-400" /> : <Copy size={15} />}
                  <span>{copied ? 'Copiado' : 'Copiar Texto'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL PARA AGREGAR ARTÍCULO MANUAL */}
      {showCustomItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-sm rounded-3xl border border-white/10 bg-[#07130b] p-6 shadow-2xl space-y-4 animate-sheet-in">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="font-display text-base font-bold text-sand-50">Agregar Artículo Personalizado</h3>
              <button
                type="button"
                onClick={() => setShowCustomItem(false)}
                className="text-sand-200/50 hover:text-white"
              >
                <X size={16} />
              </button>
            </div>

            <Field label="Nombre del producto / concepto">
              <input
                className="field text-sm"
                placeholder="Ej. Perfume por encargo, decant, kit..."
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                autoFocus
              />
            </Field>

            <div className="grid grid-cols-2 gap-2">
              <Field label="Precio unitario (RD$)">
                <input
                  className="field text-sm font-mono"
                  type="number"
                  min="0"
                  placeholder="Ej. 1200"
                  value={customPrice}
                  onChange={(e) => setCustomPrice(e.target.value)}
                />
              </Field>
              <Field label="Cantidad">
                <input
                  className="field text-sm font-mono"
                  type="number"
                  min="1"
                  value={customQty}
                  onChange={(e) => setCustomQty(e.target.value)}
                />
              </Field>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCustomItem(false)}
                className="rounded-xl px-4 py-2 text-xs font-semibold text-sand-200/70 hover:bg-white/5"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={addCustomItem}
                className="rounded-xl bg-amber-500 hover:bg-amber-400 text-black px-4 py-2 text-xs font-bold shadow transition active:scale-95"
              >
                Agregar a Cotización
              </button>
            </div>
          </div>
        </div>
      )}

      {/* BARRA FLOTANTE MÓVIL: ACCESO DIRECTO A LA COTIZACIÓN */}
      {cartList.length > 0 && tab === 'create' && (
        <div className="fixed bottom-3 inset-x-3 z-40 lg:hidden animate-sheet-in">
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-[#07130b]/95 p-3 shadow-2xl backdrop-blur-xl">
            <div className="min-w-0 flex-1">
              <span className="text-[10px] uppercase font-bold text-amber-400 block tracking-wider">
                {cartList.reduce((acc, c) => acc + c.qty, 0)} fragancia(s) cotizadas
              </span>
              <span className="font-display text-lg font-bold text-amber-200 tabular-nums">
                {money(total)}
              </span>
            </div>
            <button
              type="button"
              onClick={() => asideRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              className="rounded-2xl bg-amber-500 hover:bg-amber-400 text-black px-4 py-2 text-xs font-bold shadow-lift cursor-pointer shrink-0 flex items-center gap-1.5 transition active:scale-95"
            >
              <span>Ver Cotización</span>
              <ArrowUpRight size={14} />
            </button>
          </div>
        </div>
      )}

      {/* MODAL DE CONFIRMACIÓN DE ELIMINACIÓN DE COTIZACIÓN */}
      {quotationToDelete && (
        <Modal
          title="Confirmar eliminación"
          onClose={() => !busy && setQuotationToDelete(null)}
          footer={
            <>
              <button
                type="button"
                className="btn-ghost btn-sm"
                onClick={() => setQuotationToDelete(null)}
                disabled={busy}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn-danger btn-sm font-bold shadow-lift cursor-pointer"
                disabled={busy}
                onClick={handleConfirmDeleteQuotation}
              >
                {busy ? 'Eliminando…' : 'Eliminar'}
              </button>
            </>
          }
        >
          <p className="text-sm text-sand-200">
            ¿Seguro que quieres eliminar este registro? Esta acción no se puede deshacer.
          </p>
        </Modal>
      )}

      {/* MODAL: AUTORIZAR COTIZACIÓN POR DEBAJO DEL MÍNIMO (costo + 30%) */}
      {floorBreach && (
        <Modal
          title="Cotización por debajo del mínimo"
          onClose={() => !busy && setFloorBreach(null)}
          footer={
            <>
              <button type="button" className="btn-ghost btn-sm" onClick={() => setFloorBreach(null)} disabled={busy}>
                Cancelar
              </button>
              <button
                type="button"
                className="btn-primary btn-sm font-bold shadow-lift cursor-pointer"
                disabled={busy || !floorBreach.canBypass || !floorPassword}
                onClick={() => { const pw = floorPassword; setFloorBreach(null); setFloorPassword(''); void handleGenerateQuote(pw) }}
              >
                {busy ? 'Verificando…' : 'Autorizar y generar'}
              </button>
            </>
          }
        >
          <div className="space-y-3">
            <p className="text-sm text-sand-200">
              El precio quedaría por debajo del mínimo (costo + 30%). Solo un administrador puede autorizarlo con su contraseña.
            </p>
            <ul className="space-y-1 text-sm">
              {floorBreach.lines.map((l) => (
                <li key={l.name} className="flex justify-between gap-2">
                  <span>{l.name}</span>
                  <span className="whitespace-nowrap">mín. {money(l.floor)} · quedaría en {money(l.finalUnitPrice)}</span>
                </li>
              ))}
            </ul>
            {floorBreach.canBypass ? (
              <Field label="Contraseña de administrador">
                <input className="field" type="password" value={floorPassword} onChange={(e) => setFloorPassword(e.target.value)} autoFocus autoComplete="current-password" />
              </Field>
            ) : (
              <p className="text-sm text-amber-300">Tu cuenta no puede autorizar esto. Pide a un administrador que lo autorice.</p>
            )}
          </div>
        </Modal>
      )}

      {/* ================= MODAL VISTA PREVIA COTIZACIÓN / FACTURA PERSISTENTE ================= */}
      {previewInvoice && (
        <InvoiceModal
          invoice={previewInvoice}
          onClose={() => setPreviewInvoice(null)}
        />
      )}
    </>
  )
}
