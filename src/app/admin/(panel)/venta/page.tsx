'use client'

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Check,
  Edit2,
  Filter,
  MessageCircle,
  Minus,
  Plus,
  RefreshCw,
  Search,
  ShoppingCart,
  Trash2,
  TrendingDown,
  TrendingUp,
  FileText,
  Crown,
  Tag,
  X,
  Zap,
} from 'lucide-react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useAdmin } from '@/components/admin/AdminContext'
import { MobileSalesWizard } from '@/components/admin/MobileSalesWizard'
import { Badge, Field, Loading, Modal, PageTitle, td, th } from '@/components/admin/ui'
import { errMsg, rows, useLoad } from '@/components/admin/hooks'
import { fmtDate, money, waLink } from '@/lib/format'
import {
  createFlashSaleOrder,
  createCustomPosOrder,
  createExpenseRecord,
  fetchVentaModuleHistory,
  updateExpenseRecord,
  deleteExpenseRecord,
  updateSaleRecord,
  deleteSaleRecord,
  type HistoryRecord,
} from '@/actions/sales'
import type { Invoice, Priced } from '@/lib/types'
import { recordCashSaleMovementAction } from '@/actions/cash'
import { registerCreditSaleOrderAction } from '@/actions/credits'
import { getOrCreateInvoiceAction, getInvoiceByMovementAction } from '@/actions/invoices'
import { InvoiceModal } from '@/components/admin/InvoiceModal'
import { buildInstantInvoice } from '@/lib/invoiceUtils'

interface Item {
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

interface FlashSuccess {
  id: string
  order_number: number
  total: number
  customer_name: string
  customer_phone: string | null
  profit: number
  product_name: string
}

interface ExpenseSuccess {
  id: string
  concept: string
  category: string
  amount: number
  order_number?: number
}

function VentaPageContent() {
  const router = useRouter()
  const { supabase, companyId, storeId, myStores, company, activeTemplate, toast } = useAdmin()
  const [q, setQ] = useState('')
  const [cart, setCart] = useState<Record<string, number>>({})
  const [code, setCode] = useState('')
  const [pay, setPay] = useState('efectivo')
  const [customerId, setCustomerId] = useState('')
  const [notes, setNotes] = useState('')
  const [priced, setPriced] = useState<Priced | null>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null)
  const seq = useRef(0)
  const asideRef = useRef<HTMLDivElement>(null)

  async function handleViewInvoice(movementId: string) {
    try {
      const res = await getInvoiceByMovementAction(movementId, companyId)
      if (res.success && res.invoice) {
        setPreviewInvoice(res.invoice)
      } else {
        toast(res.error || 'No se pudo cargar la factura', 'err')
      }
    } catch (e: any) {
      toast(e?.message || 'Error al abrir la factura', 'err')
    }
  }

  // Selector principal del panel: 'sale' (Ventas) o 'expense' (Gastos)
  // El arco de ventas enlaza con ?tab=expense y ?mode=flash; se sincroniza al navegar
  const searchParams = useSearchParams()
  const [mainTab, setMainTab] = useState<'sale' | 'expense'>(() =>
    searchParams.get('tab') === 'expense' ? 'expense' : 'sale'
  )

  // Modalidad: 'pos' (inventario normal) o 'flash' (venta rápida sin inventario)
  const [mode, setMode] = useState<'pos' | 'flash'>(() =>
    searchParams.get('mode') === 'flash' ? 'flash' : 'pos'
  )

  useEffect(() => {
    setMainTab(searchParams.get('tab') === 'expense' ? 'expense' : 'sale')
    setMode(searchParams.get('mode') === 'flash' ? 'flash' : 'pos')
  }, [searchParams])

  // Estados para Venta Flash
  const [selectedFlashProduct, setSelectedFlashProduct] = useState<Item | null>(null)
  const [flashCustomName, setFlashCustomName] = useState('')
  const [flashInvestment, setFlashInvestment] = useState('')
  const [flashSale, setFlashSale] = useState('')
  const [flashCustomerId, setFlashCustomerId] = useState('')
  const [flashCustomerName, setFlashCustomerName] = useState('')
  const [flashCustomerPhone, setFlashCustomerPhone] = useState('')
  const [flashPay, setFlashPay] = useState('efectivo')
  const [flashNotes, setFlashNotes] = useState('')
  const [flashSuccess, setFlashSuccess] = useState<FlashSuccess | null>(null)

  // Estados para Gastos
  const [expenseConcept, setExpenseConcept] = useState('')
  const [expenseCategory, setExpenseCategory] = useState('Mercancía / Inventario')
  const [expenseAmount, setExpenseAmount] = useState('')
  const [expensePay, setExpensePay] = useState('efectivo')
  const [expenseBeneficiary, setExpenseBeneficiary] = useState('')
  const [expenseRef, setExpenseRef] = useState('')
  const [expenseNotes, setExpenseNotes] = useState('')
  const [expenseSuccess, setExpenseSuccess] = useState<ExpenseSuccess | null>(null)

  // ================= ESTADOS DEL HISTORIAL UNIFICADO =================
  const [historyList, setHistoryList] = useState<HistoryRecord[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyTab, setHistoryTab] = useState<'all' | 'sales' | 'expenses'>('all')
  const [historyPeriod, setHistoryPeriod] = useState<'today' | '7d' | '30d' | 'all'>('today')
  const [historySearch, setHistorySearch] = useState('')

  // Estados de Modales de Edición
  const [editingExpense, setEditingExpense] = useState<HistoryRecord | null>(null)
  const [editingSale, setEditingSale] = useState<HistoryRecord | null>(null)
  const [savingEdit, setSavingEdit] = useState(false)

  // Confirmaciones con modal propio (sin confirm() nativo: el diálogo nativo no responde
  // de forma fiable en automatización ni en algunos navegadores móviles y dejaba los
  // botones Anular/Eliminar sin efecto aparente)
  const [saleToCancel, setSaleToCancel] = useState<string | null>(null)
  const [expenseToDelete, setExpenseToDelete] = useState<string | null>(null)
  // Piso de venta (costo + 30%): si el servidor rechaza por debajo del
  // mínimo, se pide la contraseña del admin para autorizar y reintentar.
  const [floorBreach, setFloorBreach] = useState<{ lines: { name: string; floor: number; finalUnitPrice: number }[]; canBypass: boolean } | null>(null)
  const [floorPassword, setFloorPassword] = useState('')

  // Campos para editar gasto
  const [editExpConcept, setEditExpConcept] = useState('')
  const [editExpCategory, setEditExpCategory] = useState('')
  const [editExpAmount, setEditExpAmount] = useState('')
  const [editExpPay, setEditExpPay] = useState('efectivo')
  const [editExpBeneficiary, setEditExpBeneficiary] = useState('')
  const [editExpRef, setEditExpRef] = useState('')
  const [editExpNotes, setEditExpNotes] = useState('')

  // Campos para editar venta
  const [editSaleCustomer, setEditSaleCustomer] = useState('')
  const [editSalePhone, setEditSalePhone] = useState('')
  const [editSalePay, setEditSalePay] = useState('efectivo')
  const [editSaleStatus, setEditSaleStatus] = useState('delivered')
  const [editSaleNotes, setEditSaleNotes] = useState('')
  const [editSaleFlashAmount, setEditSaleFlashAmount] = useState('')
  const [editSaleFlashInv, setEditSaleFlashInv] = useState('')

  // Función para cargar el historial
  const loadHistory = useCallback(async () => {
    setHistoryLoading(true)
    try {
      const res = await fetchVentaModuleHistory(storeId || undefined, companyId || undefined)
      if (res.success && res.history) {
        setHistoryList(res.history)
      }
    } catch (e: any) {
      console.error('Error cargando historial de ventas y gastos:', e)
    } finally {
      setHistoryLoading(false)
    }
  }, [storeId, companyId])

  useEffect(() => {
    loadHistory()
  }, [loadHistory])

  const items = useLoad(async () => {
    if (!storeId) return [] as Item[]
    let prodsQ = supabase.from('products').select('*').order('name')
    if (companyId) {
      if (companyId === 'c0000000-0000-0000-0000-000000000001') {
        prodsQ = prodsQ.or(`company_id.eq.${companyId},company_id.is.null`)
      } else {
        prodsQ = prodsQ.eq('company_id', companyId)
      }
    }

    let prodsRes: any[] = []
    try {
      prodsRes = await rows<any>(prodsQ)
    } catch (err: any) {
      console.error('[POS items] Error cargando productos:', err?.message || err)
      prodsRes = []
    }

    const [inv, wsRes, wsRes2] = await Promise.all([
      rows<{ product_id: string; quantity: number }>(
        supabase.from('inventory').select('product_id,quantity').eq('store_id', storeId),
      ),
      supabase.from('settings').select('value').eq('key', 'product_wholesale_prices').maybeSingle(),
      supabase.from('settings').select('value').eq('key', 'product_wholesale_prices_2').maybeSingle(),
    ])
    const m = new Map(inv.map((i) => [i.product_id, i.quantity]))
    let wsMap: Record<string, number> = {}
    if (wsRes.data?.value) {
      if (typeof wsRes.data.value === 'object' && !Array.isArray(wsRes.data.value)) {
        wsMap = wsRes.data.value as Record<string, number>
      } else if (typeof wsRes.data.value === 'string') {
        try {
          wsMap = JSON.parse(wsRes.data.value)
        } catch {}
      }
    }
    let wsMap2: Record<string, number> = {}
    if (wsRes2.data?.value) {
      if (typeof wsRes2.data.value === 'object' && !Array.isArray(wsRes2.data.value)) {
        wsMap2 = wsRes2.data.value as Record<string, number>
      } else if (typeof wsRes2.data.value === 'string') {
        try {
          wsMap2 = JSON.parse(wsRes2.data.value)
        } catch {}
      }
    }

    return prodsRes
      .filter((p: any) => p.active !== false)
      .map((p: any) => {
        const wp =
          wsMap[p.id] && Number(wsMap[p.id]) > 0
            ? Number(wsMap[p.id])
            : p.wholesale_price && Number(p.wholesale_price) > 0
            ? Number(p.wholesale_price)
            : null
        const wp2 =
          wsMap2[p.id] && Number(wsMap2[p.id]) > 0
            ? Number(wsMap2[p.id])
            : p.wholesale_price_2 && Number(p.wholesale_price_2) > 0
            ? Number(p.wholesale_price_2)
            : null
        return {
          ...p,
          price: Number(p.price),
          wholesale_price: wp,
          wholesale_price_2: wp2,
          stock: m.get(p.id) ?? 0,
          image_url: p.image_url || null,
        }
      }) as Item[]
  }, [storeId, companyId])

  const customers = useLoad(
    async () => {
      let custQ = supabase.from('customers').select('*, customer_codes(*)').order('name')
      if (companyId) {
        if (companyId === 'c0000000-0000-0000-0000-000000000001') {
          custQ = custQ.or(`company_id.eq.${companyId},company_id.is.null`)
        } else {
          custQ = custQ.eq('company_id', companyId)
        }
      }
      try {
        const list = await rows<any>(custQ)
        return (list ?? []).filter((c: any) => c.active !== false)
      } catch (err: any) {
        console.error('[POS customers] Error cargando clientes:', err?.message || err)
        try {
          let fallbackQ = supabase.from('customers').select('*').order('name')
          if (companyId) {
            if (companyId === 'c0000000-0000-0000-0000-000000000001') {
              fallbackQ = fallbackQ.or(`company_id.eq.${companyId},company_id.is.null`)
            } else {
              fallbackQ = fallbackQ.eq('company_id', companyId)
            }
          }
          const fallbackList = await rows<any>(fallbackQ)
          return (fallbackList ?? []).filter((c: any) => c.active !== false)
        } catch (fbErr: any) {
          console.error('[POS customers fallback] Error:', fbErr?.message || fbErr)
          return []
        }
      }
    },
    [companyId],
  )

  const creditEligibleCustomers = useMemo(
    () => (customers.data ?? []).filter((c) => Boolean(c.credit_enabled || c.notes?.includes('[CREDITO:HABILITADO]'))),
    [customers.data],
  )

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
      (c.customer_codes ?? []).some((k: any) => {
        if (!k.active || !String(k.code).startsWith('MAY-')) return false
        // Un código temporal vencido ya no es mayorista en el POS
        if (k.expires_at) {
          const expTime = new Date(k.expires_at.includes('T') ? k.expires_at : `${k.expires_at}T23:59:59`).getTime()
          if (!isNaN(expTime) && expTime < Date.now()) return false
        }
        return true
      })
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

    // 2. Cliente con descuento asignado (porcentaje en ficha o código de descuento vinculado)
    let discountPct = 0
    if (c.discount_percent !== undefined && c.discount_percent !== null && Number(c.discount_percent) > 0) {
      discountPct = Number(c.discount_percent)
    } else {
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
      } else {
        const match = c.notes?.match(/\[DESCUENTO:(\d+(?:\.\d+)?)%\]/)
        if (match) discountPct = Number(match[1])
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
    (it: Item): number => {
      if (customerBenefit?.type === 'wholesale') {
        if (customerBenefit.tier === 2) {
          const wp2 = Number(it.wholesale_price_2)
          if (wp2 > 0) return wp2
        }
        const wp = Number(it.wholesale_price)
        if (wp > 0) return wp
      }
      return it.price
    },
    [customerBenefit],
  )

  const byId = useMemo(() => new Map((items.data ?? []).map((i) => [i.id, i])), [items.data])
  const cartLines = Object.entries(cart).filter(([id]) => byId.has(id))
  const cartKey = JSON.stringify(cart)

  // Auto-resolver cliente al escribir un código válido en el POS (ej. MAY-2728 o código de descuento no vencido)
  useEffect(() => {
    if (!code) return
    const clean = code.trim().toUpperCase()
    if (!clean) return
    const found = (customers.data ?? []).find(
      (c: any) =>
        (c.customer_codes ?? []).some((k: any) => {
          if (!k.active || !k.code || k.code.toUpperCase() !== clean) return false
          if (k.expires_at) {
            const expTime = new Date(k.expires_at.includes('T') ? k.expires_at : `${k.expires_at}T23:59:59`).getTime()
            if (!isNaN(expTime) && expTime < Date.now()) return false
          }
          return true
        }) ||
        (c.wholesale_code && c.wholesale_code.toUpperCase() === clean),
    )
    if (found && found.id !== customerId) {
      setCustomerId(found.id)
    }
    // Solo al escribir el código: si la lista de clientes recarga, no se
    // vuelve a imponer el cliente del código por encima de una selección manual.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code])

  // Vista previa del total POS: la calcula el servidor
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
      if (error) {
        if (code && !code.startsWith('MAY-')) return setErr(error.message)
        return
      }
      const d = data as Priced
      if (!d.ok) {
        if (code && !code.startsWith('MAY-')) {
          setErr('Código no válido, inactivo o vencido.')
          setPriced(null)
        }
        return
      }
      setErr('')
      setPriced(d)
    }, 250)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cartKey, code, items.data])

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase()
    const all = items.data ?? []
    if (!t) return all.slice(0, 48)
    return all.filter((i) => {
      return (
        i.name.toLowerCase().includes(t) ||
        i.sku.toLowerCase().includes(t) ||
        (i.brand ?? '').toLowerCase().includes(t)
      )
    }).slice(0, 72)
  }, [items.data, q])

  // Funciones POS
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

  const calculatedSubtotal = useMemo(() => {
    return cartLines.reduce((acc, [id, n]) => {
      const it = byId.get(id)
      if (!it) return acc
      return acc + getItemPrice(it) * n
    }, 0)
  }, [cartLines, byId, getItemPrice])

  const calculatedDiscount = useMemo(() => {
    if (customerBenefit?.type === 'discount' && customerBenefit.discountPercent > 0) {
      return Math.round((calculatedSubtotal * customerBenefit.discountPercent) / 100)
    }
    return Number(priced?.discount_amount ?? 0)
  }, [customerBenefit, calculatedSubtotal, priced?.discount_amount])

  const calculatedTotal = Math.max(0, calculatedSubtotal - calculatedDiscount)

  async function charge(floorBypassPassword?: string | null) {
    // onClick pasa el evento como primer argumento: solo se acepta string.
    const bypass = typeof floorBypassPassword === 'string' ? floorBypassPassword : null
    if (!storeId) return toast('Selecciona un punto de venta', 'err')
    if (cartLines.length === 0) return
    if (pay === 'credito') {
      if (!customerId) return toast('Debes seleccionar un cliente con crédito habilitado para vender a crédito', 'err')
      const isEligible = creditEligibleCustomers.some((c) => c.id === customerId)
      if (!isEligible) return toast('El cliente seleccionado no tiene crédito autorizado', 'err')
    }
    setBusy(true)

    const finalItems = cartLines.map(([id, n]) => {
      const it = byId.get(id)!
      return {
        productId: id,
        name: it.name,
        sku: it.sku || null,
        quantity: n,
        unitPrice: getItemPrice(it),
        currentStock: it.stock,
      }
    })

    const appliedDiscount =
      customerBenefit?.type === 'discount' && customerBenefit.discountPercent > 0
        ? Math.round((calculatedSubtotal * customerBenefit.discountPercent) / 100)
        : Number(priced?.discount_amount ?? 0)

    let benefitTag = ''
    if (customerBenefit?.type === 'wholesale') {
      benefitTag = `[BENEFICIO:PRECIO_MAYORISTA_NIVEL_${customerBenefit.tier}]`
    } else if (customerBenefit?.type === 'discount') {
      benefitTag = `[BENEFICIO:DESCUENTO_${customerBenefit.discountPercent}%]`
    }

    const fullNotes = [notes.trim(), benefitTag].filter(Boolean).join(' · ')

    const res = await createCustomPosOrder({
      storeId,
      companyId,
      items: finalItems,
      customerId: customerId || null,
      customerName: selectedCustomerObj?.name || 'Cliente Mostrador',
      customerPhone: selectedCustomerObj?.phone || null,
      paymentMethod: pay,
      discountAmount: appliedDiscount,
      notes: fullNotes || null,
      isCredit: pay === 'credito',
      floorBypassPassword: bypass ?? null,
    })

    setBusy(false)
    const breach = (res as any).floorBreach as { lines: { name: string; floor: number; finalUnitPrice: number }[]; canBypass: boolean } | undefined
    if (breach) {
      setFloorBreach(breach)
      setFloorPassword('')
      return
    }
    if (!res.success || !res.order) return toast(res.error || 'Error al procesar la venta', 'err')
    toast(`Venta #${res.order.order_number} registrada · ${money(res.order.total)}`)

    // Refuerzo en cliente: si el servidor no pudo aplicar el RPC de inventario (ej. falta de service role en Server Actions),
    // el cliente autenticado aplica el descuento directamente con el mismo RPC oficial
    if (!res.deductedOnServer) {
      for (const it of finalItems) {
        try {
          await supabase.rpc('adjust_inventory', {
            p_product: it.productId,
            p_store: (res as any).targetStoreId || storeId,
            p_delta: -it.quantity,
            p_reason: 'sale',
            p_note: `Venta POS #${res.order.order_number}: ${it.name}`,
          })
        } catch (clientAdjErr) {
          console.warn('Aviso deducción inventario cliente:', clientAdjErr)
        }
      }
    }

    const instantInvoice = buildInstantInvoice({
      movementId: res.order.id,
      type: 'venta',
      orderNumber: res.order.order_number,
      company,
      activeTemplate,
      customerName: selectedCustomerObj?.name || 'Consumidor Final',
      customerPhone: selectedCustomerObj?.phone || null,
      lines: finalItems.map((it) => ({
        description: it.name,
        quantity: it.quantity,
        unit_price: it.unitPrice,
        amount: it.quantity * it.unitPrice,
        sku: it.sku || null,
      })),
      subtotal: calculatedSubtotal,
      discount: appliedDiscount,
      total: Number(res.order.total),
      paymentMethod: pay,
      notes: fullNotes || null,
    })
    setPreviewInvoice(instantInvoice)

    void getOrCreateInvoiceAction({
      movementId: res.order.id,
      type: 'venta',
      companyId,
      orderNumber: res.order.order_number,
      fallbackData: instantInvoice.data,
    }).then((invRes) => {
      if (invRes.success && invRes.invoice) {
        setPreviewInvoice(invRes.invoice)
      }
    }).catch((err) => {
      console.warn('Reintentando guardar factura en segundo plano...', err)
      void getOrCreateInvoiceAction({
        movementId: res.order.id,
        type: 'venta',
        companyId,
        orderNumber: res.order.order_number,
        fallbackData: instantInvoice.data,
      }).then((retryRes) => {
        if (retryRes.success && retryRes.invoice) {
          setPreviewInvoice(retryRes.invoice)
        } else {
          toast('Aviso: no se pudo sincronizar la factura en la nube', 'err')
        }
      })
    })

    if (pay === 'credito' && (res.order.order_number || res.order.id)) {
      registerCreditSaleOrderAction({
        orderNumber: res.order.order_number,
        orderId: res.order.id,
        total: Number(res.order.total),
        storeId,
        companyId,
      }).catch((e) => console.warn('Aviso registrando crédito en servidor:', e))
    }

    setCart({})
    setCode('')
    setNotes('')
    setCustomerId('')
    items.reload()
    loadHistory()
  }

  // Cálculos Venta Flash en tiempo real
  const flashSaleNum = Number(flashSale) || 0
  const flashInvestNum = Number(flashInvestment) || 0
  const flashProfitNum = flashSaleNum - flashInvestNum

  function handleProductClick(i: Item) {
    if (mode === 'flash') {
      setSelectedFlashProduct(i)
      if (!flashSale || flashSale === '0') {
        setFlashSale(String(i.price))
      }
      toast(`Producto vinculado a venta flash: ${i.name}`)
    } else {
      add(i)
    }

    // En dispositivos móviles, deslizar suavemente hacia el panel superior para ver la venta inmediatamente
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      asideRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  async function chargeFlash() {
    if (!storeId) return toast('Selecciona un punto de venta', 'err')
    const prodName = selectedFlashProduct?.name || flashCustomName.trim()
    if (!prodName) return toast('Selecciona un producto o escribe el concepto', 'err')
    if (flashSaleNum <= 0) return toast('El monto de venta debe ser mayor a 0', 'err')

    setBusy(true)
    try {
      const selectedCustomerObj = (customers.data ?? []).find((c) => c.id === flashCustomerId)
      const res = await createFlashSaleOrder({
        storeId,
        companyId,
        productId: selectedFlashProduct?.id || null,
        productName: prodName,
        sku: selectedFlashProduct?.sku || null,
        quantity: 1,
        investmentAmount: flashInvestNum,
        saleAmount: flashSaleNum,
        customerId: flashCustomerId || null,
        customerName: flashCustomerName.trim() || selectedCustomerObj?.name || 'Cliente Venta Rápida',
        customerPhone: flashCustomerPhone.trim() || null,
        paymentMethod: flashPay,
        notes: flashNotes.trim() || null,
      })

      if (!res.success || !res.order) {
        setBusy(false)
        return toast(res.error || 'Error al procesar venta flash', 'err')
      }

      toast(`¡Venta Flash #${res.order.order_number} registrada! Ganancia: ${money(flashProfitNum)}`)
      const instantInvoice = buildInstantInvoice({
        movementId: res.order.id,
        type: 'venta',
        orderNumber: res.order.order_number,
        company,
        activeTemplate,
        customerName: flashCustomerName.trim() || selectedCustomerObj?.name || 'Cliente Venta Rápida',
        customerPhone: flashCustomerPhone.trim() || null,
        lines: [
          {
            description: prodName,
            quantity: 1,
            unit_price: flashSaleNum,
            amount: flashSaleNum,
            sku: selectedFlashProduct?.sku || null,
          },
        ],
        subtotal: flashSaleNum,
        discount: 0,
        total: flashSaleNum,
        paymentMethod: flashPay,
        notes: flashNotes.trim() || null,
      })
      setPreviewInvoice(instantInvoice)

      void getOrCreateInvoiceAction({
        movementId: res.order.id,
        type: 'venta',
        companyId,
        orderNumber: res.order.order_number,
        fallbackData: instantInvoice.data,
      }).then((invRes) => {
        if (invRes.success && invRes.invoice) {
          setPreviewInvoice(invRes.invoice)
        }
      }).catch((err) => {
        console.warn('Reintento factura flash:', err)
        void getOrCreateInvoiceAction({
          movementId: res.order.id,
          type: 'venta',
          companyId,
          fallbackData: instantInvoice.data,
        }).then((retryRes) => {
          if (retryRes.success && retryRes.invoice) {
            setPreviewInvoice(retryRes.invoice)
          } else {
            toast('Aviso: no se pudo sincronizar la factura en la nube', 'err')
          }
        })
      })

      // Limpiar formulario flash
      setSelectedFlashProduct(null)
      setFlashCustomName('')
      setFlashInvestment('')
      setFlashSale('')
      setFlashCustomerId('')
      setFlashCustomerName('')
      setFlashCustomerPhone('')
      setFlashNotes('')
      loadHistory()
    } catch (e: any) {
      toast(errMsg(e), 'err')
    } finally {
      setBusy(false)
    }
  }

  // Registro de Gasto
  async function handleRegisterExpense() {
    if (!storeId) return toast('Selecciona un punto de venta', 'err')
    const amt = Number(expenseAmount) || 0
    if (amt <= 0) return toast('El monto del gasto debe ser mayor a 0', 'err')
    if (!expenseConcept.trim()) return toast('Escribe el concepto o motivo del gasto', 'err')

    setBusy(true)
    try {
      const res = await createExpenseRecord({
        storeId,
        companyId,
        concept: expenseConcept.trim(),
        category: expenseCategory,
        amount: amt,
        paymentMethod: expensePay,
        beneficiary: expenseBeneficiary.trim() || null,
        reference: expenseRef.trim() || null,
        notes: expenseNotes.trim() || null,
      })

      if (!res.success || !res.expense) {
        setBusy(false)
        return toast(res.error || 'Error al registrar el gasto', 'err')
      }

      toast(`Gasto de ${money(amt)} registrado exitosamente`)
      setExpenseSuccess({
        id: res.expense.id,
        concept: res.expense.concept,
        category: res.expense.category,
        amount: res.expense.amount,
      })

      setExpenseConcept('')
      setExpenseAmount('')
      setExpenseBeneficiary('')
      setExpenseRef('')
      setExpenseNotes('')
      loadHistory()
    } catch (e: any) {
      toast(errMsg(e), 'err')
    } finally {
      setBusy(false)
    }
  }

  // Filtrado reactivo del historial
  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase()
    const now = new Date()

    return historyList.filter((item) => {
      // 1. Selector de pestaña (todos, solo ventas o solo gastos)
      if (historyTab === 'sales' && item.kind === 'expense') return false
      if (historyTab === 'expenses' && item.kind !== 'expense') return false

      // 2. Filtro por período de fecha
      if (historyPeriod !== 'all') {
        const itemDate = new Date(item.date)
        if (historyPeriod === 'today') {
          const isSameDay =
            itemDate.getFullYear() === now.getFullYear() &&
            itemDate.getMonth() === now.getMonth() &&
            itemDate.getDate() === now.getDate()
          if (!isSameDay) return false
        } else if (historyPeriod === '7d') {
          const diffDays = (now.getTime() - itemDate.getTime()) / (1000 * 60 * 60 * 24)
          if (diffDays > 7) return false
        } else if (historyPeriod === '30d') {
          const diffDays = (now.getTime() - itemDate.getTime()) / (1000 * 60 * 60 * 24)
          if (diffDays > 30) return false
        }
      }

      // 3. Filtro por buscador
      if (!q) return true
      const fullText = [
        item.conceptOrClient,
        item.detail,
        item.paymentMethod,
        item.category ?? '',
        item.orderNumber ? `#${item.orderNumber}` : '',
        item.reference ?? '',
        item.beneficiary ?? '',
        item.notes ?? '',
      ]
        .join(' ')
        .toLowerCase()

      return fullText.includes(q)
    })
  }, [historyList, historyTab, historyPeriod, historySearch])

  // Métricas agregadas de los registros visibles
  const summaryMetrics = useMemo(() => {
    let salesTotal = 0
    let expensesTotal = 0
    let salesCount = 0
    let expensesCount = 0

    filteredHistory.forEach((item) => {
      if (item.kind === 'expense') {
        expensesTotal += item.amount
        expensesCount++
      } else {
        if (item.status !== 'cancelled') {
          salesTotal += item.amount
          salesCount++
        }
      }
    })

    const netBalance = salesTotal - expensesTotal
    return { salesTotal, expensesTotal, netBalance, salesCount, expensesCount }
  }, [filteredHistory])

  // Abrir modal de edición
  function handleOpenEdit(item: HistoryRecord) {
    if (item.kind === 'expense') {
      setEditingExpense(item)
      setEditExpConcept(item.conceptOrClient)
      setEditExpCategory(item.category || 'Mercancía / Inventario')
      setEditExpAmount(String(item.amount))
      setEditExpPay(item.paymentMethod || 'efectivo')
      setEditExpBeneficiary(item.beneficiary || '')
      setEditExpRef(item.reference || '')
      setEditExpNotes(item.notes || '')
    } else {
      setEditingSale(item)
      setEditSaleCustomer(item.conceptOrClient)
      setEditSalePhone(item.customerPhone || '')
      setEditSalePay(item.paymentMethod || 'efectivo')
      setEditSaleStatus(item.status || 'delivered')
      setEditSaleNotes(item.notes || '')
      setEditSaleFlashAmount(item.kind === 'flash' ? String(item.amount) : '')
      setEditSaleFlashInv(item.kind === 'flash' ? String(item.costOrInvestment ?? 0) : '')
    }
  }

  // Guardar edición de gasto
  async function handleSaveExpenseEdit() {
    if (!editingExpense) return
    const amt = Number(editExpAmount) || 0
    if (amt <= 0) return toast('El monto debe ser mayor a 0', 'err')
    if (!editExpConcept.trim()) return toast('El concepto es obligatorio', 'err')

    setSavingEdit(true)
    try {
      const res = await updateExpenseRecord({
        id: editingExpense.id,
        concept: editExpConcept.trim(),
        category: editExpCategory,
        amount: amt,
        paymentMethod: editExpPay,
        beneficiary: editExpBeneficiary.trim() || null,
        reference: editExpRef.trim() || null,
        notes: editExpNotes.trim() || null,
      })

      if (!res.success) return toast(res.error || 'Error al guardar cambios', 'err')

      toast('Gasto actualizado correctamente')
      setEditingExpense(null)
      loadHistory()
    } catch (e: any) {
      toast(errMsg(e), 'err')
    } finally {
      setSavingEdit(false)
    }
  }

  // Eliminar gasto (la confirmación la pide el modal propio, no confirm() nativo)
  async function handleDeleteExpense(id: string) {
    setSavingEdit(true)
    try {
      const res = await deleteExpenseRecord(id)
      if (!res.success) return toast(res.error || 'Error al eliminar', 'err')
      toast('Gasto eliminado')
      setEditingExpense(null)
      setExpenseToDelete(null)
      loadHistory()
    } catch (e: any) {
      toast(errMsg(e), 'err')
    } finally {
      setSavingEdit(false)
    }
  }

  // Guardar edición de venta
  async function handleSaveSaleEdit() {
    if (!editingSale) return
    setSavingEdit(true)
    try {
      const payload: any = {
        id: editingSale.id,
        customerName: editSaleCustomer.trim(),
        customerPhone: editSalePhone.trim() || null,
        paymentMethod: editSalePay,
        status: editSaleStatus,
        notes: editSaleNotes.trim() || null,
      }

      if (editingSale.kind === 'flash') {
        const saleAmt = Number(editSaleFlashAmount) || 0
        const invAmt = Number(editSaleFlashInv) || 0
        if (saleAmt <= 0) return toast('El monto de venta debe ser mayor a 0', 'err')
        payload.flashSaleAmount = saleAmt
        payload.flashInvestmentAmount = invAmt
      }

      const res = await updateSaleRecord(payload)
      if (!res.success) return toast(res.error || 'Error al guardar cambios', 'err')

      toast('Venta actualizada correctamente')
      setEditingSale(null)
      loadHistory()
    } catch (e: any) {
      toast(errMsg(e), 'err')
    } finally {
      setSavingEdit(false)
    }
  }

  // Anular venta (la confirmación la pide el modal propio, no confirm() nativo)
  async function handleCancelSale(id: string) {
    setSavingEdit(true)
    try {
      const res = await deleteSaleRecord(id)
      if (!res.success) return toast(res.error || 'Error al anular venta', 'err')

      // Refuerzo en cliente para restaurar stock si el servidor no pudo aplicar el RPC
      if ((res as any).itemsToRestore && (res as any).itemsToRestore.length > 0) {
        for (const item of (res as any).itemsToRestore) {
          try {
            await supabase.rpc('adjust_inventory', {
              p_product: item.productId,
              p_store: item.storeId || storeId,
              p_delta: item.quantity,
              p_reason: 'order_cancel',
              p_note: `Cancelación Venta POS #${item.orderNumber}: ${item.productName || ''}`.trim(),
            })
          } catch (restErr) {
            console.warn('Aviso restaurando inventario en cliente:', restErr)
          }
        }
      }

      toast('Venta anulada')
      setEditingSale(null)
      setSaleToCancel(null)
      items.reload()
      loadHistory()
    } catch (e: any) {
      toast(errMsg(e), 'err')
    } finally {
      setSavingEdit(false)
    }
  }

  const storeName = myStores.find((s) => s.id === storeId)?.name

  return (
    <div className="space-y-10 pb-16">
      <PageTitle
        title="Crear venta / Gasto"
        sub={storeName ? `Punto de venta: ${storeName}` : 'Selecciona un punto de venta arriba'}
      />

      {/* ================= VISTA MÓVIL DEDICADA: FLUJO TÁCTIL EN PASOS ================= */}
      {mainTab === 'sale' && mode === 'pos' && (
        <MobileSalesWizard
          products={(items.data ?? []).map((i) => ({
            id: i.id,
            name: i.name,
            sku: i.sku,
            brand: i.brand,
            price: i.price,
            wholesale_price: i.wholesale_price,
            wholesale_price_2: i.wholesale_price_2,
            stock: i.stock,
            image_url: i.image_url || null,
          }))}
          customers={(customers.data ?? []).map((c) => ({
            id: c.id,
            name: c.name,
            phone: c.phone,
            credit_enabled: Boolean(c.credit_enabled || c.notes?.includes('[CREDITO:HABILITADO]')),
            customer_type: c.customer_type,
            wholesale_code: c.wholesale_code,
            wholesale_tier: c.wholesale_tier,
            discount_percent: c.discount_percent,
            customer_codes: c.customer_codes,
            notes: c.notes,
          }))}
          storeId={storeId}
          companyId={companyId}
          onSaleSuccess={(order?: any, details?: any) => {
            items.reload()
            loadHistory()
            if (order?.id) {
              const instantInvoice = buildInstantInvoice({
                movementId: order.id,
                type: 'venta',
                orderNumber: order.order_number,
                company,
                activeTemplate,
                customerName: details?.customerName || order.customer_name || 'Consumidor Final',
                customerPhone: details?.customerPhone || order.customer_phone || null,
                lines: (details?.items || []).map((it: any) => ({
                  description: it.name || it.product_name || 'Producto',
                  quantity: it.quantity,
                  unit_price: it.unitPrice || it.unit_price || 0,
                  amount: (it.quantity || 1) * (it.unitPrice || it.unit_price || 0),
                  sku: it.sku || null,
                })),
                subtotal: details?.subtotal || order.subtotal || order.total || 0,
                discount: details?.discount || order.discount_amount || 0,
                total: details?.total || order.total || 0,
                paymentMethod: details?.paymentMethod || order.payment_method || 'Efectivo',
                notes: details?.notes || order.notes || null,
              })
              setPreviewInvoice(instantInvoice)

              void getOrCreateInvoiceAction({
                movementId: order.id,
                type: 'venta',
                companyId,
                orderNumber: order.order_number,
                fallbackData: instantInvoice.data,
              }).then((invRes) => {
                if (invRes.success && invRes.invoice) {
                  setPreviewInvoice(invRes.invoice)
                }
              }).catch((e) => {
                console.warn('Reintento factura móvil:', e)
              })
            }
          }}
          onOpenFlash={() => {
            setMainTab('sale')
            setMode('flash')
          }}
          onOpenQuotation={() => {
            router.push('/admin/cotizaciones')
          }}
          onOpenExpense={() => {
            setMainTab('expense')
          }}
          toast={toast}
          initialStep={searchParams.get('wizard') === 'productos' ? 1 : 0}
        />
      )}

      {/* ================= SECCIÓN SUPERIOR: FORMULARIO DE CREACIÓN ================= */}
      <div className={`grid gap-6 lg:grid-cols-[1fr_380px] lg:items-start ${mainTab === 'sale' && mode === 'pos' ? 'hidden lg:grid' : ''}`}>
        {/* COLUMNA PRODUCTOS (Abajo en móvil, a la izquierda en desktop) */}
        <div className="order-last lg:order-first">
          {mainTab === 'expense' && (
            <div className="mb-4 flex items-center justify-between rounded-2xl border border-rose-500/30 bg-rose-950/40 backdrop-blur-md p-3.5 text-xs text-rose-200 animate-sheet-in shadow-[0_0_20px_rgba(244,63,94,0.12)]">
              <div className="flex items-center gap-2">
                <TrendingDown size={16} className="text-rose-400 shrink-0" />
                <span>
                  <strong className="text-rose-100">Módulo de Gastos activo:</strong> Completa el formulario de arriba para asentar la salida de dinero de tu caja o cuenta.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMainTab('sale')}
                className="ml-3 shrink-0 rounded-lg bg-emerald-600 hover:bg-emerald-500 !text-white border border-emerald-400 px-3 py-1 font-bold text-xs shadow-sm transition"
              >
                Ir a Ventas
              </button>
            </div>
          )}

          {mainTab === 'sale' && mode === 'flash' && (
            <div className="mb-4 flex items-center justify-between rounded-2xl border border-amber-500/30 bg-amber-950/25 p-3.5 text-xs text-amber-200/90 backdrop-blur-xl animate-sheet-in shadow-[0_0_25px_rgba(245,158,11,0.08)]">
              <div className="flex items-center gap-2.5">
                <div className="grid h-7 w-7 place-items-center rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-300">
                  <Zap size={15} className="fill-amber-400" />
                </div>
                <span>
                  <strong className="text-amber-100 font-bold">Modo Venta Flash activo:</strong> Toca cualquier fragancia para vincularla a la venta rápida (incluso con stock 0).
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMode('pos')}
                className="ml-3 shrink-0 rounded-full border border-amber-500/40 bg-amber-500/10 px-3.5 py-1 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 hover:text-amber-100 transition shadow-sm cursor-pointer"
              >
                Volver al POS
              </button>
            </div>
          )}

          <div className="relative mb-4">
            <Search size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-black/35" />
            <input
              className="field !pl-10"
              placeholder={
                mainTab === 'expense'
                  ? 'Consultar catálogo de fragancias…'
                  : mode === 'flash'
                  ? 'Buscar fragancia para vincular a Venta Flash…'
                  : 'Buscar producto, marca o SKU…'
              }
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>

          {items.loading && !items.data ? (
            <Loading error={items.error} />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 max-h-[580px] overflow-y-auto pr-1">
              {shown.map((i) => {
                const isFlashSelected = mainTab === 'sale' && mode === 'flash' && selectedFlashProduct?.id === i.id
                return (
                  <button
                    key={i.id}
                    type="button"
                    disabled={mainTab === 'sale' && mode === 'pos' && i.stock <= 0}
                    onClick={() => {
                      if (mainTab === 'expense') {
                        setExpenseConcept(`Compra / Reposición: ${i.name}`)
                        toast(`Concepto vinculado a gasto: ${i.name}`)
                        if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                          asideRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                        }
                      } else {
                        handleProductClick(i)
                      }
                    }}
                    className={`card p-4 text-left transition hover:-translate-y-0.5 hover:shadow-lift active:scale-[0.98] ${
                      mainTab === 'sale' && mode === 'pos' && i.stock <= 0 ? 'disabled:opacity-50' : ''
                    } ${isFlashSelected ? 'ring-2 ring-emerald-500 bg-emerald-950/40 shadow-md' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold text-sand-50 leading-snug">{i.name}</p>
                      {isFlashSelected && (
                        <span className="shrink-0 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                          Vinculado
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-sand-200/70 mt-0.5 font-medium">{i.brand ?? i.sku}</p>
                    <div className="mt-3 flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <span className="font-display text-xl font-bold tracking-tight text-emerald-400 tabular-nums">
                          {money(getItemPrice(i))}
                        </span>
                        {customerBenefit?.type === 'wholesale' && (
                          <span className="rounded bg-purple-500/20 border border-purple-500/35 px-1.5 py-0.2 text-[9px] font-bold text-purple-300">
                            {customerBenefit.tier === 2 ? 'Mayorista' : 'Al Mayor'}
                          </span>
                        )}
                      </div>
                      <Badge tone={i.stock === 0 ? 'red' : i.stock <= 3 ? 'amber' : 'green'}>{i.stock}</Badge>
                    </div>
                  </button>
                )
              })}
              {shown.length === 0 && <p className="col-span-full py-10 text-center text-sm text-black/40">No hay productos</p>}
            </div>
          )}
        </div>

        {/* ASIDE DE VENTA / GASTO (Primero en móvil, a la derecha en desktop) */}
        <aside ref={asideRef} id="panel-venta-gasto" className="card space-y-4 p-4 sm:p-5 order-first lg:order-last lg:sticky lg:top-24 scroll-mt-20">
          {/* BOTONES PRINCIPALES: VENTA VS GASTO */}
          <div className="grid grid-cols-2 gap-2 p-1.5 bg-black/30 dark:bg-black/30 rounded-2xl border border-white/10 dark:border-white/10">
            <button
              type="button"
              onClick={() => {
                setMainTab('sale')
                setErr('')
              }}
              className={`btn-tab-sale relative flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-bold transition-all duration-200 cursor-pointer ${
                mainTab === 'sale'
                  ? 'btn-tab-sale-active bg-emerald-600 !text-white border border-emerald-500 shadow-md font-bold'
                  : 'btn-tab-sale-inactive text-sand-200/70 hover:text-sand-100 hover:bg-white/[0.06] border border-transparent'
              }`}
            >
              <ShoppingCart size={15} className={mainTab === 'sale' ? '!text-white shrink-0' : 'text-sand-200/60 shrink-0'} />
              <span className={mainTab === 'sale' ? '!text-white font-bold' : ''}>Venta</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMainTab('expense')
                setErr('')
              }}
              className={`btn-tab-expense relative flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-bold transition-all duration-200 cursor-pointer ${
                mainTab === 'expense'
                  ? 'btn-tab-expense-active bg-rose-600 !text-white border border-rose-500 shadow-md font-bold'
                  : 'btn-tab-expense-inactive text-sand-200/70 hover:text-sand-100 hover:bg-white/[0.06] border border-transparent'
              }`}
            >
              <TrendingDown size={15} className={mainTab === 'expense' ? '!text-white shrink-0' : 'text-sand-200/60 shrink-0'} />
              <span className={mainTab === 'expense' ? '!text-white font-bold' : ''}>Gasto</span>
            </button>
          </div>

          {mainTab === 'expense' ? (
            /* ================= MODO REGISTRAR GASTO ================= */
            <div className="space-y-4 animate-sheet-in">
              <div className="border-b border-white/10 pb-3">
                <h2 className="font-display text-2xl font-semibold flex items-center gap-2 text-rose-200">
                  <TrendingDown size={20} className="text-rose-400" /> Registrar Gasto
                </h2>
                <p className="text-xs text-sand-200/60">Salida de dinero de caja o cuentas del negocio</p>
              </div>

              <Field label="Concepto / Motivo del gasto (obligatorio)">
                <input
                  className="field !py-2.5 text-sm"
                  placeholder="Ej. Envío delivery, Compra frascos, Publicidad..."
                  value={expenseConcept}
                  onChange={(e) => setExpenseConcept(e.target.value)}
                />
              </Field>

              <Field label="Categoría de gasto">
                <select
                  className="field !py-2 text-sm"
                  value={expenseCategory}
                  onChange={(e) => setExpenseCategory(e.target.value)}
                >
                  <option value="Mercancía / Inventario">Mercancía / Inventario</option>
                  <option value="Logística y Envíos">Logística y Envíos</option>
                  <option value="Publicidad y Marketing">Publicidad y Marketing</option>
                  <option value="Empaques y Suministros">Empaques y Suministros</option>
                  <option value="Alquiler y Servicios">Alquiler y Servicios</option>
                  <option value="Sueldos / Comisiones">Sueldos / Comisiones</option>
                  <option value="Otro Gasto General">Otro Gasto General</option>
                </select>
              </Field>

              <Field label="Monto del Gasto (RD$)">
                <input
                  className="field font-mono font-semibold text-lg text-rose-300 focus:text-white !py-2.5"
                  type="number"
                  min="0"
                  step="1"
                  placeholder="Ej. 1500"
                  value={expenseAmount}
                  onChange={(e) => setExpenseAmount(e.target.value)}
                />
              </Field>

              <Field label="Forma de pago / Salida de fondos">
                <select
                  className="field !py-2 text-sm"
                  value={expensePay}
                  onChange={(e) => setExpensePay(e.target.value)}
                >
                  <option value="efectivo">Efectivo en caja</option>
                  <option value="transferencia">Transferencia bancaria</option>
                  <option value="tarjeta">Tarjeta de débito/crédito</option>
                </select>
              </Field>

              <Field label="Proveedor / Beneficiario (opcional)">
                <input
                  className="field !py-2 text-xs"
                  placeholder="Ej. Moto Envío Express / Suplidora Central"
                  value={expenseBeneficiary}
                  onChange={(e) => setExpenseBeneficiary(e.target.value)}
                />
              </Field>

              <Field label="No. Factura / Comprobante / Ref (opcional)">
                <input
                  className="field !py-2 text-xs font-mono"
                  placeholder="Ej. B010003429 / Ref: 98124"
                  value={expenseRef}
                  onChange={(e) => setExpenseRef(e.target.value)}
                />
              </Field>

              <Field label="Nota adicional (opcional)">
                <input
                  className="field !py-2 text-xs"
                  placeholder="Detalles adicionales..."
                  value={expenseNotes}
                  onChange={(e) => setExpenseNotes(e.target.value)}
                />
              </Field>

              {/* Resumen del Egreso */}
              <div className="rounded-2xl border border-rose-500/30 bg-rose-950/30 backdrop-blur-md p-4 space-y-1.5 shadow-[0_0_20px_rgba(244,63,94,0.12)]">
                <span className="text-[11px] font-bold uppercase tracking-wider text-rose-300 flex items-center gap-1.5">
                  <span className="inline-block h-2 w-2 rounded-full bg-rose-400 shadow-[0_0_8px_rgba(244,63,94,0.6)]" />
                  Total Egreso a Registrar
                </span>
                <p className="font-display text-3xl font-bold text-rose-100 tabular-nums">
                  {money(Number(expenseAmount) || 0)}
                </p>
                <p className="text-[11px] text-rose-300/70">
                  Punto de venta: {storeName || 'Online'} · Pago: {expensePay}
                </p>
              </div>

              <button
                type="button"
                className="w-full !py-3.5 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-all duration-200 active:scale-[0.98] bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 hover:text-white border border-rose-500/40 hover:border-rose-500/60 shadow-[0_0_20px_rgba(244,63,94,0.25)] disabled:opacity-35 disabled:pointer-events-none disabled:shadow-none"
                disabled={busy || (Number(expenseAmount) || 0) <= 0 || !expenseConcept.trim()}
                onClick={handleRegisterExpense}
              >
                <TrendingDown size={17} className="text-rose-300" />
                <span>{busy ? 'Registrando gasto…' : 'Registrar Gasto'}</span>
              </button>
            </div>
          ) : mode === 'pos' ? (
            /* ================= MODO POS NORMAL ================= */
            <>
              <h2 className="font-display text-2xl font-semibold">Venta actual</h2>
              {cartLines.length === 0 ? (
                <p className="py-6 text-center text-sm text-black/40">Toca un producto para agregarlo</p>
              ) : (
                <ul className="space-y-2">
                  {cartLines.map(([id, n]) => {
                    const it = byId.get(id) as Item
                    const effectivePrice = getItemPrice(it)
                    const isWholesaleLower =
                      customerBenefit?.type === 'wholesale' &&
                      effectivePrice < it.price

                    return (
                      <li key={id} className="flex items-center gap-2 text-sm">
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium">{it.name}</p>
                          <p className="text-[11px] text-sand-200/50">
                            {money(effectivePrice)} c/u
                            {isWholesaleLower && (
                              <span className="ml-1 text-purple-400 font-bold">
                                ({customerBenefit?.tier === 2 ? 'Mayorista' : 'Al Mayor'})
                              </span>
                            )}
                          </p>
                        </div>
                        <div className="inline-flex items-center rounded-full bg-black/5 p-0.5">
                          <button
                            type="button"
                            onClick={() => dec(id)}
                            aria-label="Quitar uno"
                            className="grid h-7 w-7 place-items-center rounded-full hover:bg-white"
                          >
                            {n === 1 ? <Trash2 size={13} /> : <Minus size={13} />}
                          </button>
                          <span className="w-6 text-center tabular-nums">{n}</span>
                          <button
                            type="button"
                            onClick={() => add(it)}
                            aria-label="Agregar uno"
                            className="grid h-7 w-7 place-items-center rounded-full hover:bg-white"
                          >
                            <Plus size={13} />
                          </button>
                        </div>
                        <div className="w-24 text-right">
                          <span className="tabular-nums font-semibold block">{money(effectivePrice * n)}</span>
                          {isWholesaleLower && (
                            <span className="text-[10px] text-purple-400/80 line-through block">
                              {money(it.price * n)}
                            </span>
                          )}
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}

              <Field label="Código de cliente (opcional)">
                <input
                  className="field uppercase"
                  value={code}
                  onChange={(e) => setCode(e.target.value.trim().toUpperCase())}
                  placeholder="Ej. IS001"
                  autoComplete="off"
                />
              </Field>
              <Field label={pay === 'credito' ? 'Cliente con Crédito Habilitado *' : 'Cliente (opcional)'}>
                <select
                  className={`field ${pay === 'credito' ? '!border-amber-500/50 !bg-amber-950/20 font-medium' : ''}`}
                  value={customerId}
                  onChange={(e) => {
                    const newId = e.target.value
                    setCustomerId(newId)
                    if (newId) {
                      const c = (customers.data ?? []).find((x: any) => x.id === newId)
                      const wCode = (c?.customer_codes ?? []).find((k: any) => k.active && String(k.code).startsWith('MAY-'))?.code || c?.wholesale_code
                      if (wCode) {
                        setCode(wCode)
                      }
                    } else {
                      if (code && code.startsWith('MAY-')) setCode('')
                    }
                  }}
                >
                  <option value="">
                    {pay === 'credito'
                      ? creditEligibleCustomers.length === 0
                        ? '⚠️ No hay clientes con crédito habilitado'
                        : 'Selecciona cliente autorizado…'
                      : 'Cliente general'}
                  </option>
                  {(pay === 'credito' ? creditEligibleCustomers : (customers.data ?? [])).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {pay === 'credito' && c.phone ? `(${c.phone})` : ''}
                    </option>
                  ))}
                </select>
                {pay === 'credito' && creditEligibleCustomers.length === 0 && (
                  <p className="mt-1.5 text-[11px] text-rose-300 font-semibold bg-rose-950/40 border border-rose-500/30 p-2 rounded-xl">
                    ⚠️ Ningún cliente tiene crédito autorizado. Actívalo en <strong>Clientes &amp; CRM</strong>.
                  </p>
                )}
              </Field>

              {/* BANNER VISUAL DE BENEFICIO APLICADO AL SELECCIONAR CLIENTE */}
              {customerBenefit?.type === 'wholesale' && (
                <div className="flex items-center gap-2 p-2.5 rounded-xl bg-purple-500/15 border border-purple-500/35 text-xs text-purple-300 font-bold animate-fade-in">
                  <Crown size={15} className="text-purple-400 shrink-0" />
                  <span>{customerBenefit.label} ({selectedCustomerObj?.name})</span>
                </div>
              )}
              {customerBenefit?.type === 'discount' && (
                <div className="flex items-center gap-2 p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-xs text-emerald-300 font-bold animate-fade-in">
                  <Tag size={15} className="text-emerald-400 shrink-0" />
                  <span>
                    Descuento de cliente −{customerBenefit.discountPercent}% ({selectedCustomerObj?.name})
                  </span>
                </div>
              )}

              <Field label="Forma de pago">
                <select
                  className="field"
                  value={pay}
                  onChange={(e) => {
                    const newPay = e.target.value
                    setPay(newPay)
                    if (newPay === 'credito' && !creditEligibleCustomers.some((c) => c.id === customerId)) {
                      setCustomerId('')
                    }
                  }}
                >
                  <option value="efectivo">Efectivo</option>
                  <option value="transferencia">Transferencia</option>
                  <option value="tarjeta">Tarjeta</option>
                  <option value="credito">Crédito</option>
                </select>
              </Field>
              <Field label="Nota (opcional)">
                <input className="field" value={notes} onChange={(e) => setNotes(e.target.value)} />
              </Field>

              {cartLines.length > 0 && (
                <dl className="space-y-1.5 border-t border-black/10 pt-3 text-sm">
                  <div className="flex justify-between">
                    <dt className="text-black/50">Subtotal</dt>
                    <dd className="tabular-nums">{money(calculatedSubtotal)}</dd>
                  </div>
                  {calculatedDiscount > 0 && (
                    <div className="flex justify-between text-army-700">
                      <dt>
                        Descuento
                        {customerBenefit?.type === 'discount'
                          ? ` (${customerBenefit.discountPercent}%)`
                          : priced?.discount_percent
                          ? ` (${priced.discount_percent}%)`
                          : ''}
                      </dt>
                      <dd className="tabular-nums">−{money(calculatedDiscount)}</dd>
                    </div>
                  )}
                  <div className="flex items-baseline justify-between pt-1">
                    <dt className="font-medium">Total</dt>
                    <dd className="font-display text-3xl font-semibold tabular-nums">{money(calculatedTotal)}</dd>
                  </div>
                </dl>
              )}
              {err && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{err}</p>}

              <button
                type="button"
                className="btn-primary w-full !py-3.5"
                disabled={busy || cartLines.length === 0 || !!err}
                onClick={() => void charge()}
              >
                {busy ? 'Registrando…' : 'Cobrar y registrar venta'}
              </button>

              {/* BOTÓN MODO VENTA FLASH (DEBAJO DE COBRAR Y REGISTRAR VENTA) */}
              <div className="pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    setMode('flash')
                    setErr('')
                  }}
                  className="w-full flex items-center justify-center gap-2 rounded-2xl border border-dashed border-amber-500/40 bg-amber-500/10 p-3 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/20 hover:border-amber-500/60 active:scale-[0.98]"
                >
                  <Zap size={15} className="text-amber-400 fill-amber-400" />
                  <span>⚡ Modo Venta Flash (Sin inventario)</span>
                </button>
                <p className="text-[11px] text-center text-sand-200/65 mt-1">
                  Registra una venta rápida eligiendo un producto sin descontar stock físico.
                </p>
              </div>
            </>
          ) : (
            /* ================= MODO VENTA FLASH ================= */
            <div className="space-y-4 animate-sheet-in">
              <div className="flex items-center justify-between border-b border-black/10 pb-3">
                <div>
                  <h2 className="font-display text-2xl font-semibold flex items-center gap-2 text-army-950">
                    <Zap size={20} className="text-amber-600 fill-amber-500" /> Venta Flash
                  </h2>
                  <p className="text-xs text-black/50">Venta rápida directa · Sin tocar inventario</p>
                </div>
                <button
                  type="button"
                  onClick={() => setMode('pos')}
                  className="text-xs font-semibold text-army-700 hover:text-army-950 hover:underline"
                >
                  ← Volver al POS
                </button>
              </div>

              {/* Tarjeta Producto Vinculado */}
              <div className="rounded-2xl border border-army-800/15 bg-white/80 p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="block text-[11px] font-semibold uppercase tracking-wider text-army-700">
                    Producto vinculado (Facturación)
                  </span>
                  {selectedFlashProduct && (
                    <button
                      type="button"
                      onClick={() => setSelectedFlashProduct(null)}
                      className="text-[11px] text-red-600 hover:underline"
                    >
                      Desvincular
                    </button>
                  )}
                </div>
                {selectedFlashProduct ? (
                  <div className="rounded-xl bg-army-50/80 p-2.5 text-xs">
                    <p className="font-semibold text-sm text-army-950">{selectedFlashProduct.name}</p>
                    <p className="text-black/50 text-[11px]">
                      {selectedFlashProduct.brand ?? selectedFlashProduct.sku} · Precio de lista: {money(selectedFlashProduct.price)}
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-black/40 italic">
                    Ninguno. Toca un producto del catálogo para vincularlo o escribe el concepto abajo.
                  </p>
                )}
              </div>

              {!selectedFlashProduct && (
                <Field label="Concepto / Nombre del producto">
                  <input
                    className="field !py-2 text-sm"
                    placeholder="Ej. Baccarat Rouge 540 Extrait"
                    value={flashCustomName}
                    onChange={(e) => setFlashCustomName(e.target.value)}
                  />
                </Field>
              )}

              <div className="grid grid-cols-2 gap-3">
                <Field label="Inversión / Costo (RD$)">
                  <input
                    className="field font-mono text-sm !py-2"
                    type="number"
                    min="0"
                    step="1"
                    placeholder="Ej. 1800"
                    value={flashInvestment}
                    onChange={(e) => setFlashInvestment(e.target.value)}
                  />
                </Field>
                <Field label="Monto Venta (RD$) *">
                  <input
                    className="field font-mono font-bold text-base !py-2 text-emerald-700"
                    type="number"
                    min="0"
                    step="1"
                    placeholder="Ej. 2500"
                    value={flashSale}
                    onChange={(e) => setFlashSale(e.target.value)}
                  />
                </Field>
              </div>

              {/* Indicador de Ganancia Neta en tiempo real */}
              <div
                className={`rounded-2xl p-3 text-xs transition border ${
                  flashProfitNum > 0
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-900'
                    : flashProfitNum < 0
                    ? 'border-rose-500/30 bg-rose-500/10 text-rose-900'
                    : 'border-black/10 bg-black/5 text-black/60'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold uppercase tracking-wider text-[10px]">
                    Margen / Ganancia Neta:
                  </span>
                  <span className="font-mono font-bold text-sm">
                    {money(flashProfitNum)}
                  </span>
                </div>
              </div>

              <Field label="Cliente (opcional)">
                <select
                  className="field !py-2 text-sm"
                  value={flashCustomerId}
                  onChange={(e) => setFlashCustomerId(e.target.value)}
                >
                  <option value="">Cliente general</option>
                  {(customers.data ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </Field>

              {!flashCustomerId && (
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Nombre cliente">
                    <input
                      className="field !py-1.5 text-xs"
                      placeholder="Ej. Juan Pérez"
                      value={flashCustomerName}
                      onChange={(e) => setFlashCustomerName(e.target.value)}
                    />
                  </Field>
                  <Field label="Teléfono">
                    <input
                      className="field !py-1.5 text-xs"
                      placeholder="Ej. 8095551234"
                      value={flashCustomerPhone}
                      onChange={(e) => setFlashCustomerPhone(e.target.value)}
                    />
                  </Field>
                </div>
              )}

              <Field label="Forma de pago">
                <select
                  className="field !py-2 text-sm"
                  value={flashPay}
                  onChange={(e) => setFlashPay(e.target.value)}
                >
                  <option value="efectivo">Efectivo</option>
                  <option value="transferencia">Transferencia</option>
                  <option value="tarjeta">Tarjeta</option>
                </select>
              </Field>

              <Field label="Nota adicional (opcional)">
                <input
                  className="field !py-2 text-xs"
                  placeholder="Detalles adicionales..."
                  value={flashNotes}
                  onChange={(e) => setFlashNotes(e.target.value)}
                />
              </Field>

              <button
                type="button"
                className="btn-primary w-full !py-3.5 font-bold flex items-center justify-center gap-2 shadow-lift cursor-pointer disabled:opacity-50"
                disabled={busy || flashSaleNum <= 0 || (!selectedFlashProduct && !flashCustomName.trim())}
                onClick={chargeFlash}
              >
                <Zap size={16} className="text-amber-300 fill-amber-400" />
                <span>{busy ? 'Procesando…' : 'Cobrar Venta Flash'}</span>
              </button>
            </div>
          )}
        </aside>
      </div>

      {/* ================= SECCIÓN INFERIOR: HISTORIAL DE VENTAS Y GASTOS ================= */}
      <section className="space-y-6 pt-6 border-t border-white/10">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-wide text-sand-50">
              Historial de Ventas & Gastos Operativos
            </h2>
            <p className="text-xs text-sand-200/60 mt-0.5">
              Control transaccional del punto de venta en tiempo real. Selecciona qué tipo de movimiento deseas consultar y edita registros cuando sea necesario.
            </p>
          </div>
          <button
            type="button"
            onClick={loadHistory}
            disabled={historyLoading}
            className="self-start sm:self-auto rounded-full border border-white/15 bg-white/[0.04] px-3.5 py-1.5 text-xs font-semibold text-sand-200 hover:bg-white/10 transition flex items-center gap-1.5"
          >
            <RefreshCw size={13} className={historyLoading ? 'animate-spin' : ''} />
            <span>Actualizar</span>
          </button>
        </div>

        {/* Tarjetas KPI de Resumen del Historial Filtrado (Elegantes y Armonizadas con el Sistema) */}
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          {/* 1. Total Ventas Facturadas */}
          <div className="card p-5 transition hover:-translate-y-0.5 hover:shadow-lift">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-sand-200/70 flex items-center gap-1.5">
                <ArrowUpRight size={14} className="text-emerald-500" />
                Total Ventas
              </span>
              <span className="rounded-full bg-emerald-500/10 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300 border border-emerald-500/20 px-2 py-0.5 text-[10px] font-mono font-bold">
                Cobradas
              </span>
            </div>
            <p className="font-display text-3xl font-extrabold tracking-tight text-emerald-600 dark:text-emerald-400 mt-2 tabular-nums">
              {money(summaryMetrics.salesTotal)}
            </p>
            <span className="text-xs text-sand-200/60 mt-1 block">
              {summaryMetrics.salesCount} venta{summaryMetrics.salesCount === 1 ? '' : 's'} en el período
            </span>
          </div>

          {/* 2. Total Gastos Egresados */}
          <div className="card p-5 transition hover:-translate-y-0.5 hover:shadow-lift">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-sand-200/70 flex items-center gap-1.5">
                <ArrowDownRight size={14} className="text-rose-500" />
                Total Gastos
              </span>
              <span className="rounded-full bg-rose-500/10 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300 border border-rose-500/20 px-2 py-0.5 text-[10px] font-mono font-bold">
                Egresos
              </span>
            </div>
            <p className="font-display text-3xl font-extrabold tracking-tight text-rose-600 dark:text-rose-400 mt-2 tabular-nums">
              -{money(summaryMetrics.expensesTotal)}
            </p>
            <span className="text-xs text-sand-200/60 mt-1 block">
              {summaryMetrics.expensesCount} gasto{summaryMetrics.expensesCount === 1 ? '' : 's'} asentado{summaryMetrics.expensesCount === 1 ? '' : 's'}
            </span>
          </div>

          {/* 3. Balance Neto */}
          <div className="card p-5 transition hover:-translate-y-0.5 hover:shadow-lift">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-sand-200/70 flex items-center gap-1.5">
                <TrendingUp size={14} className={summaryMetrics.netBalance >= 0 ? "text-emerald-500" : "text-rose-500"} />
                Balance Neto
              </span>
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-mono font-bold border ${
                summaryMetrics.netBalance >= 0
                  ? 'bg-emerald-500/10 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300 border-emerald-500/20'
                  : 'bg-rose-500/10 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300 border-rose-500/20'
              }`}>
                {summaryMetrics.netBalance >= 0 ? 'Superávit' : 'Déficit'}
              </span>
            </div>
            <p className={`font-display text-3xl font-extrabold tracking-tight mt-2 tabular-nums ${
              summaryMetrics.netBalance >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
            }`}>
              {money(summaryMetrics.netBalance)}
            </p>
            <span className="text-xs text-sand-200/60 mt-1 block">
              Ingresos − Gastos
            </span>
          </div>

          {/* 4. Total Movimientos */}
          <div className="card p-5 transition hover:-translate-y-0.5 hover:shadow-lift">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-sand-200/70 flex items-center gap-1.5">
                <FileText size={14} className="text-sand-200/60" />
                Total Movimientos
              </span>
              <span className="rounded-full bg-white/10 dark:bg-white/10 text-sand-700 dark:text-sand-200 border border-black/10 dark:border-white/10 px-2 py-0.5 text-[10px] font-mono font-bold">
                Historial
              </span>
            </div>
            <p className="font-display text-3xl font-extrabold tracking-tight text-sand-900 dark:text-sand-50 mt-2 tabular-nums">
              {filteredHistory.length} <span className="text-base font-normal text-sand-200/50">reg.</span>
            </p>
            <span className="text-xs text-sand-200/60 mt-1 block">
              En el período seleccionado
            </span>
          </div>
        </div>

        {/* Barra de Filtros: Selector de Tipo (Todos, Ventas, Gastos), Período y Buscador */}
        <div className="card p-3.5 space-y-3">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            {/* SELECTOR PRINCIPAL: TODOS | SOLO VENTAS | SOLO GASTOS */}
            <div className="flex items-center gap-1.5 p-1 bg-black/40 rounded-2xl border border-white/10">
              <button
                type="button"
                onClick={() => setHistoryTab('all')}
                className={`btn-history-tab-all flex-1 sm:flex-initial px-4 py-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                  historyTab === 'all'
                    ? 'btn-history-tab-all-active bg-white/[0.15] text-sand-50 shadow-sm border border-white/20'
                    : 'btn-history-tab-inactive text-sand-200/60 hover:text-white hover:bg-white/[0.04]'
                }`}
              >
                <span>Todos</span>
                <span className={`rounded-full px-1.5 py-0.2 text-[10px] font-mono ${
                  historyTab === 'all'
                    ? 'bg-white/20 text-white font-bold'
                    : 'bg-white/10 text-sand-200/70'
                }`}>
                  {historyList.length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setHistoryTab('sales')}
                className={`btn-history-tab-sales flex-1 sm:flex-initial px-4 py-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                  historyTab === 'sales'
                    ? 'btn-history-tab-sales-active bg-emerald-600 !text-white border border-emerald-500 shadow-sm'
                    : 'btn-history-tab-inactive text-sand-200/60 hover:text-white hover:bg-white/[0.04]'
                }`}
              >
                <ShoppingCart size={13} className={historyTab === 'sales' ? '!text-white' : ''} />
                <span className={historyTab === 'sales' ? '!text-white font-bold' : ''}>Solo Ventas</span>
                <span className={`rounded-full px-1.5 py-0.2 text-[10px] font-mono ${
                  historyTab === 'sales'
                    ? 'bg-white/25 !text-white font-bold'
                    : 'bg-emerald-500/20 text-emerald-300'
                }`}>
                  {historyList.filter((x) => x.kind !== 'expense').length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setHistoryTab('expenses')}
                className={`btn-history-tab-expenses flex-1 sm:flex-initial px-4 py-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                  historyTab === 'expenses'
                    ? 'btn-history-tab-expenses-active bg-rose-600 !text-white border border-rose-500 shadow-sm'
                    : 'btn-history-tab-inactive text-sand-200/60 hover:text-white hover:bg-white/[0.04]'
                }`}
              >
                <TrendingDown size={13} className={historyTab === 'expenses' ? '!text-white' : ''} />
                <span className={historyTab === 'expenses' ? '!text-white font-bold' : ''}>Solo Gastos</span>
                <span className={`rounded-full px-1.5 py-0.2 text-[10px] font-mono ${
                  historyTab === 'expenses'
                    ? 'bg-white/25 !text-white font-bold'
                    : 'bg-rose-500/20 text-rose-300'
                }`}>
                  {historyList.filter((x) => x.kind === 'expense').length}
                </span>
              </button>
            </div>

            {/* BOTONES DE PERÍODO: HOY | 7 DÍAS | 30 DÍAS | TODO */}
            <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
              {(['today', '7d', '30d', 'all'] as const).map((p) => {
                const labels = { today: 'Hoy', '7d': '7 días', '30d': '30 días', all: 'Todo' }
                const active = historyPeriod === p
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setHistoryPeriod(p)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                      active
                        ? 'bg-army-700 text-sand-50 shadow border border-white/15'
                        : 'bg-white/[0.03] text-sand-200/60 hover:bg-white/[0.07] hover:text-white border border-white/5'
                    }`}
                  >
                    {labels[p]}
                  </button>
                )
              })}
            </div>
          </div>

          {/* BUSCADOR */}
          <div className="relative">
            <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sand-200/40" />
            <input
              type="text"
              className="field !pl-9 !py-2 text-xs w-full"
              placeholder="Buscar por cliente, concepto, categoría, producto, comprobante o referencia…"
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
            />
          </div>
        </div>

        {/* TABLA DEL HISTORIAL CON COLUMNAS CENTRALIZADAS Y LEGIBLES */}
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-white/10 bg-white/[0.02]">
                <th className={`${th} text-center w-24`}># / ID</th>
                <th className={`${th} text-center w-32`}>Tipo</th>
                <th className={`${th} text-center whitespace-nowrap px-6`}>Fecha & Hora</th>
                <th className={`${th} text-left`}>Concepto / Detalle</th>
                <th className={`${th} text-center w-40`}>Pago</th>
                <th className={`${th} text-center w-32`}>Estado</th>
                <th className={`${th} text-center w-36`}>Monto</th>
                <th className={`${th} text-center w-24`}>Acción</th>
              </tr>
            </thead>
            <tbody>
              {filteredHistory.map((item) => {
                const isExp = item.kind === 'expense'
                const isFlash = item.kind === 'flash'
                return (
                  <tr
                    key={item.id}
                    className="border-b border-white/5 last:border-0 hover:bg-white/[0.02] transition"
                  >
                    {/* 1. ID CENTRALIZADO CON PILL MONOSPACE */}
                    <td className={`${td} text-center`}>
                      <span className="font-mono text-xs font-semibold text-sand-100 bg-white/[0.04] px-2 py-0.5 rounded-lg border border-white/5 inline-block">
                        {item.orderNumber ? `#${item.orderNumber}` : item.id.slice(0, 8)}
                      </span>
                    </td>

                    {/* 2. TIPO CENTRALIZADO CON BADGE */}
                    <td className={`${td} text-center`}>
                      <div className="flex justify-center">
                        {isExp ? (
                          <span className="inline-flex items-center justify-center gap-1 rounded-full bg-rose-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-rose-300 border border-rose-500/30">
                            <TrendingDown size={11} /> Gasto
                          </span>
                        ) : isFlash ? (
                          <span className="inline-flex items-center justify-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300 border border-amber-500/30">
                            <Zap size={11} className="fill-amber-400 text-amber-400" /> Venta Flash
                          </span>
                        ) : (
                          <span className="inline-flex items-center justify-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300 border border-emerald-500/30">
                            <ShoppingCart size={11} /> Venta POS
                          </span>
                        )}
                      </div>
                    </td>

                    {/* 3. FECHA & HORA CENTRALIZADA */}
                    <td className={`${td} text-center text-xs text-sand-200/70 whitespace-nowrap font-mono`}>
                      {fmtDate(item.date)}
                    </td>

                    {/* 4. CONCEPTO / DETALLE ALINEADO A LA IZQUIERDA PARA MÁXIMA LECTURA */}
                    <td className={`${td} text-left`}>
                      <p className="font-semibold text-sand-50 truncate max-w-sm">{item.conceptOrClient}</p>
                      <p className="text-[11px] text-sand-200/60 truncate max-w-sm mt-0.5">{item.detail}</p>
                    </td>

                    {/* 5. MÉTODO DE PAGO CENTRALIZADO CON PILL */}
                    <td className={`${td} text-center`}>
                      <span className="inline-flex items-center justify-center rounded-full bg-white/[0.04] border border-white/10 px-2.5 py-0.5 text-[11px] font-medium text-sand-100 capitalize">
                        {item.paymentMethod || 'Efectivo'}
                      </span>
                    </td>

                    {/* 6. ESTADO CENTRALIZADO Y EN ESPAÑOL */}
                    <td className={`${td} text-center`}>
                      <div className="flex justify-center">
                        {isExp ? (
                          <span className="inline-flex items-center justify-center rounded-full bg-sand-200/10 border border-sand-200/20 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-sand-200">
                            Asentado
                          </span>
                        ) : item.status === 'cancelled' ? (
                          <span className="inline-flex items-center justify-center rounded-full bg-rose-950/80 border border-rose-500/30 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-rose-300">
                            Cancelado
                          </span>
                        ) : (() => {
                          const st = (item.status || 'delivered').toLowerCase()
                          const label = st === 'delivered' ? 'Entregado' : st === 'confirmed' ? 'Confirmado' : st === 'pending' ? 'Pendiente' : st === 'preparing' ? 'En preparación' : st === 'shipped' ? 'Enviado' : st
                          return (
                            <span className="inline-flex items-center justify-center rounded-full bg-emerald-950/80 border border-emerald-500/30 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                              {label}
                            </span>
                          )
                        })()}
                      </div>
                    </td>

                    {/* 7. MONTO CENTRALIZADO EN PILL MONOSPACE */}
                    <td className={`${td} text-center`}>
                      <span className={`inline-block px-3 py-1 rounded-xl font-mono font-bold text-xs tabular-nums border ${
                        isExp ? 'text-rose-400 bg-rose-500/10 border-rose-500/20' : 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
                      }`}>
                        {isExp ? `-${money(item.amount)}` : `+${money(item.amount)}`}
                      </span>
                    </td>

                    {/* 8. BOTÓN DE ACCIÓN CENTRALIZADO */}
                    <td className={`${td} text-center`}>
                      <div className="flex justify-center items-center gap-1.5">
                        {!isExp && (
                          <button
                            type="button"
                            onClick={() => handleViewInvoice(item.id)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 px-2.5 py-1.5 text-xs font-semibold text-emerald-300 border border-emerald-500/20 transition active:scale-95 shadow-sm cursor-pointer"
                            title="Ver Factura de Venta"
                          >
                            <FileText size={12} className="text-emerald-400" />
                            <span>Factura</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(item)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-white/[0.05] hover:bg-white/10 px-3 py-1.5 text-xs font-semibold text-sand-100 hover:text-white border border-white/10 transition active:scale-95 shadow-sm cursor-pointer"
                        >
                          <Edit2 size={12} className="text-emerald-400" />
                          <span>Editar</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
              {filteredHistory.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-sm text-sand-200/40">
                    {historyLoading
                      ? 'Cargando movimientos…'
                      : 'No se encontraron registros de ventas ni gastos con los filtros actuales.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* MODAL: CONFIRMAR ANULACIÓN DE VENTA (sin confirm() nativo) */}
      {saleToCancel && (
        <Modal
          title="Confirmar anulación"
          onClose={() => !savingEdit && setSaleToCancel(null)}
          footer={
            <>
              <button
                type="button"
                className="btn-ghost btn-sm"
                onClick={() => setSaleToCancel(null)}
                disabled={savingEdit}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn-danger btn-sm font-bold shadow-lift cursor-pointer"
                disabled={savingEdit}
                onClick={() => handleCancelSale(saleToCancel)}
              >
                {savingEdit ? 'Anulando…' : 'Anular Venta'}
              </button>
            </>
          }
        >
          <p className="text-sm text-sand-200">
            ¿Seguro que deseas anular esta venta? Su estado cambiará a cancelado y el stock volverá al inventario. Esta acción no se puede deshacer.
          </p>
        </Modal>
      )}

      {/* MODAL: CONFIRMAR ELIMINACIÓN DE GASTO (sin confirm() nativo) */}
      {expenseToDelete && (
        <Modal
          title="Confirmar eliminación"
          onClose={() => !savingEdit && setExpenseToDelete(null)}
          footer={
            <>
              <button
                type="button"
                className="btn-ghost btn-sm"
                onClick={() => setExpenseToDelete(null)}
                disabled={savingEdit}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn-danger btn-sm font-bold shadow-lift cursor-pointer"
                disabled={savingEdit}
                onClick={() => handleDeleteExpense(expenseToDelete)}
              >
                {savingEdit ? 'Eliminando…' : 'Eliminar'}
              </button>
            </>
          }
        >
          <p className="text-sm text-sand-200">
            ¿Seguro que deseas eliminar este gasto operativo? Esta acción no se puede deshacer.
          </p>
        </Modal>
      )}

      {/* MODAL: AUTORIZAR VENTA POR DEBAJO DEL MÍNIMO (costo + 30%) */}
      {floorBreach && (
        <Modal
          title="Venta por debajo del mínimo"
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
                onClick={() => { const pw = floorPassword; setFloorBreach(null); setFloorPassword(''); void charge(pw) }}
              >
                {busy ? 'Verificando…' : 'Autorizar y registrar'}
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

      {/* ================= MODAL: EDITAR GASTO ================= */}
      {editingExpense && (
        <Modal
          title={`Editar Gasto Operativo (${editingExpense.conceptOrClient})`}
          onClose={() => setEditingExpense(null)}
          footer={
            <div className="flex items-center justify-between w-full">
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => setExpenseToDelete(editingExpense.id)}
                className="btn-danger btn-sm flex items-center gap-1.5"
              >
                <Trash2 size={13} />
                <span>Eliminar Gasto</span>
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="btn-ghost btn-sm"
                  onClick={() => setEditingExpense(null)}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={savingEdit}
                  onClick={handleSaveExpenseEdit}
                  className="btn-primary btn-sm !bg-rose-700 hover:!bg-rose-800 text-white"
                >
                  {savingEdit ? 'Guardando…' : 'Guardar Cambios'}
                </button>
              </div>
            </div>
          }
        >
          <div className="space-y-4">
            <Field label="Concepto / Motivo del gasto">
              <input
                className="field !py-2 text-sm"
                value={editExpConcept}
                onChange={(e) => setEditExpConcept(e.target.value)}
              />
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Categoría">
                <select
                  className="field !py-2 text-sm"
                  value={editExpCategory}
                  onChange={(e) => setEditExpCategory(e.target.value)}
                >
                  <option value="Mercancía / Inventario">Mercancía / Inventario</option>
                  <option value="Logística y Envíos">Logística y Envíos</option>
                  <option value="Publicidad y Marketing">Publicidad y Marketing</option>
                  <option value="Empaques y Suministros">Empaques y Suministros</option>
                  <option value="Alquiler y Servicios">Alquiler y Servicios</option>
                  <option value="Sueldos / Comisiones">Sueldos / Comisiones</option>
                  <option value="Otro Gasto General">Otro Gasto General</option>
                </select>
              </Field>

              <Field label="Monto del Gasto (RD$)">
                <input
                  className="field font-mono font-bold text-sm text-rose-300 !py-2"
                  type="number"
                  min="1"
                  value={editExpAmount}
                  onChange={(e) => setEditExpAmount(e.target.value)}
                />
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Forma de Pago">
                <select
                  className="field !py-2 text-sm"
                  value={editExpPay}
                  onChange={(e) => setEditExpPay(e.target.value)}
                >
                  <option value="efectivo">Efectivo en caja</option>
                  <option value="transferencia">Transferencia bancaria</option>
                  <option value="tarjeta">Tarjeta</option>
                </select>
              </Field>

              <Field label="Beneficiario / Proveedor">
                <input
                  className="field !py-2 text-xs"
                  placeholder="Ej. Suplidora Central"
                  value={editExpBeneficiary}
                  onChange={(e) => setEditExpBeneficiary(e.target.value)}
                />
              </Field>
            </div>

            <Field label="No. Factura / Comprobante / Referencia">
              <input
                className="field !py-2 text-xs font-mono"
                placeholder="Ej. B010003429 / Ref: 98124"
                value={editExpRef}
                onChange={(e) => setEditExpRef(e.target.value)}
              />
            </Field>

            <Field label="Notas adicionales">
              <input
                className="field !py-2 text-xs"
                placeholder="Detalles adicionales..."
                value={editExpNotes}
                onChange={(e) => setEditExpNotes(e.target.value)}
              />
            </Field>
          </div>
        </Modal>
      )}

      {/* ================= MODAL: EDITAR VENTA ================= */}
      {editingSale && (
        <Modal
          title={`Editar Venta #${editingSale.orderNumber || ''}`}
          onClose={() => setEditingSale(null)}
          footer={
            <div className="flex items-center justify-between w-full">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={savingEdit || editingSale.status === 'cancelled'}
                  onClick={() => setSaleToCancel(editingSale.id)}
                  className="btn-danger btn-sm"
                >
                  {editingSale.status === 'cancelled' ? 'Ya Cancelada' : 'Anular Venta'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const id = editingSale.id
                    setEditingSale(null)
                    handleViewInvoice(id)
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 px-3 py-1.5 text-xs font-semibold text-emerald-300 transition cursor-pointer"
                >
                  <FileText size={13} />
                  <span>Ver Factura</span>
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="btn-ghost btn-sm"
                  onClick={() => setEditingSale(null)}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={savingEdit}
                  onClick={handleSaveSaleEdit}
                  className="btn-primary btn-sm"
                >
                  {savingEdit ? 'Guardando…' : 'Guardar Cambios'}
                </button>
              </div>
            </div>
          }
        >
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Cliente / Nombre">
                <input
                  className="field !py-2 text-sm"
                  value={editSaleCustomer}
                  onChange={(e) => setEditSaleCustomer(e.target.value)}
                />
              </Field>

              <Field label="Teléfono de contacto">
                <input
                  className="field !py-2 text-sm"
                  placeholder="Ej. 8095551234"
                  value={editSalePhone}
                  onChange={(e) => setEditSalePhone(e.target.value)}
                />
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Forma de pago">
                <select
                  className="field !py-2 text-sm"
                  value={editSalePay}
                  onChange={(e) => setEditSalePay(e.target.value)}
                >
                  <option value="efectivo">Efectivo</option>
                  <option value="transferencia">Transferencia</option>
                  <option value="tarjeta">Tarjeta</option>
                  <option value="credito">Crédito</option>
                </select>
              </Field>

              <Field label="Estado de la Orden">
                <select
                  className="field !py-2 text-sm"
                  value={editSaleStatus}
                  onChange={(e) => setEditSaleStatus(e.target.value)}
                >
                  <option value="delivered">Entregado</option>
                  <option value="confirmed">Confirmado</option>
                  <option value="pending">Pendiente</option>
                  <option value="cancelled">Cancelado</option>
                </select>
              </Field>
            </div>

            {editingSale.kind === 'flash' && (
              <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5 space-y-3">
                <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                  <Zap size={14} className="fill-amber-400 text-amber-400" /> Parámetros de Venta Flash
                </span>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Monto Venta (RD$)">
                    <input
                      className="field font-mono font-bold text-sm text-emerald-400 !py-2"
                      type="number"
                      min="1"
                      value={editSaleFlashAmount}
                      onChange={(e) => setEditSaleFlashAmount(e.target.value)}
                    />
                  </Field>
                  <Field label="Costo / Inversión (RD$)">
                    <input
                      className="field font-mono text-sm !py-2"
                      type="number"
                      min="0"
                      value={editSaleFlashInv}
                      onChange={(e) => setEditSaleFlashInv(e.target.value)}
                    />
                  </Field>
                </div>
                <div className="flex justify-between items-center text-xs font-semibold pt-1 border-t border-amber-500/20 text-amber-200">
                  <span>Ganancia Neta Resultante:</span>
                  <span className="font-mono text-sm text-emerald-300 font-bold">
                    {money((Number(editSaleFlashAmount) || 0) - (Number(editSaleFlashInv) || 0))}
                  </span>
                </div>
              </div>
            )}

            <Field label="Notas del pedido">
              <input
                className="field !py-2 text-xs"
                placeholder="Notas adicionales..."
                value={editSaleNotes}
                onChange={(e) => setEditSaleNotes(e.target.value)}
              />
            </Field>
          </div>
        </Modal>
      )}

      {/* ================= MODAL DE CONFIRMACIÓN VENTA FLASH ================= */}
      {flashSuccess && (
        <Modal
          title="¡Venta Flash registrada!"
          onClose={() => setFlashSuccess(null)}
          footer={
            <>
              {flashSuccess.customer_phone && (
                <a
                  className="btn-primary btn-sm !bg-[#25D366] hover:!bg-[#20ba5a] text-white mr-auto"
                  target="_blank"
                  rel="noopener noreferrer"
                  href={waLink(
                    flashSuccess.customer_phone,
                    `Hola ${flashSuccess.customer_name}, te confirmamos tu compra en Infinite Smells: Pedido #${flashSuccess.order_number} por un total de ${money(
                      flashSuccess.total,
                    )} (${flashSuccess.product_name}). ¡Muchas gracias por tu preferencia!`,
                  )}
                >
                  <MessageCircle size={15} /> Enviar recibo a WhatsApp
                </a>
              )}
              <button
                type="button"
                className="btn-ghost btn-sm"
                onClick={() => setFlashSuccess(null)}
              >
                Cerrar
              </button>
            </>
          }
        >
          <div className="space-y-4 text-center sm:text-left">
            <div className="flex items-center gap-3">
              <div className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-emerald-100 text-emerald-800">
                <Check size={24} />
              </div>
              <div>
                <p className="font-semibold text-army-950">Venta registrada con éxito</p>
                <p className="text-xs text-black/50">Esta venta no afectó las existencias del inventario físico.</p>
              </div>
            </div>

            <div className="rounded-2xl border border-black/10 bg-white/70 p-4 text-xs space-y-2">
              <div className="flex justify-between">
                <span className="text-black/50">Producto:</span>
                <span className="font-medium text-army-950">{flashSuccess.product_name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-black/50">Cliente:</span>
                <span className="font-medium text-army-950">{flashSuccess.customer_name}</span>
              </div>
              <div className="flex justify-between border-t border-black/5 pt-2">
                <span className="text-black/50">Total Facturado:</span>
                <span className="font-bold text-sm text-army-950">{money(flashSuccess.total)}</span>
              </div>
              <div className="flex justify-between text-emerald-800">
                <span className="font-semibold">Ganancia Neta:</span>
                <span className="font-bold text-sm">{money(flashSuccess.profit)}</span>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* ================= MODAL DE CONFIRMACIÓN GASTO ================= */}
      {expenseSuccess && (
        <Modal
          title="¡Gasto registrado con éxito!"
          onClose={() => setExpenseSuccess(null)}
          footer={
            <button
              type="button"
              className="btn-primary btn-sm !bg-rose-800 hover:!bg-rose-900 text-white"
              onClick={() => setExpenseSuccess(null)}
            >
              Aceptar
            </button>
          }
        >
          <div className="space-y-4 text-center sm:text-left">
            <div className="flex items-center gap-3">
              <div className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-rose-100 text-rose-800">
                <Check size={24} />
              </div>
              <div>
                <p className="font-semibold text-army-950">Egreso asentado correctamente</p>
                <p className="text-xs text-black/50">Se ha guardado la salida de dinero en el sistema.</p>
              </div>
            </div>

            <div className="rounded-2xl border border-black/10 bg-white/70 p-4 text-xs space-y-2">
              <div className="flex justify-between">
                <span className="text-black/50">Concepto:</span>
                <span className="font-medium text-army-950">{expenseSuccess.concept}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-black/50">Categoría:</span>
                <span className="font-medium text-army-950">{expenseSuccess.category}</span>
              </div>
              <div className="flex justify-between border-t border-black/5 pt-2 text-rose-800">
                <span className="font-semibold">Monto del Gasto:</span>
                <span className="font-bold text-sm">{money(expenseSuccess.amount)}</span>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* ================= MODAL VISTA PREVIA FACTURA PERSISTENTE ================= */}
      {previewInvoice && (
        <InvoiceModal
          invoice={previewInvoice}
          onClose={() => setPreviewInvoice(null)}
        />
      )}
    </div>
  )
}

export default function VentaPage() {
  return (
    <Suspense fallback={null}>
      <VentaPageContent />
    </Suspense>
  )
}
