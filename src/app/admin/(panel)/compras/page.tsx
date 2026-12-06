'use client'

import { useState, useMemo } from 'react'
import { useAdmin } from '@/components/admin/AdminContext'
import { Badge, Field, LiquidCard, Loading, Modal, PageTitle, Stat, td, th } from '@/components/admin/ui'
import { useLoad } from '@/components/admin/hooks'
import { money } from '@/lib/format'
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  Eye,
  FileText,
  Minus,
  PackageCheck,
  Plus,
  Printer,
  Search,
  Share2,
  Trash2,
  Truck,
  Users,
  X,
  MessageCircle,
  Building2,
  Package,
  ShoppingCart,
  FileSpreadsheet,
  FileUp,
  Sparkles,
  UploadCloud,
} from 'lucide-react'
import type { PurchaseOrder, Supplier } from '@/lib/types'
import { parseSupplierInvoiceAction } from '@/actions/invoiceParser'
import {
  createSupplierAction,
  createPurchaseOrderAction,
  updatePurchaseOrderAction,
  receivePurchaseOrderAction,
  fetchPurchasesDataAction,
  deleteSupplierAction,
  deletePurchaseOrderAction,
  type PurchaseOrderItemInput,
} from '@/actions/purchases'
import { printPurchaseOrder } from '@/lib/purchaseOrderDoc'
import { registrarAuditoria } from '@/lib/audit'

const COMMON_SIZES = ['100ml', '105ml', '200ml', '50ml', '75ml', '125ml', '150ml', 'Tester', '30ml']

export default function ComprasPage() {
  const { companyId, storeId, stores, toast } = useAdmin()
  const [tab, setTab] = useState<'orders' | 'suppliers'>('orders')
  const [search, setSearch] = useState('')

  // ================= MODAL PROVEEDOR =================
  const [modalSupplier, setModalSupplier] = useState(false)
  const [supplierToDelete, setSupplierToDelete] = useState<Supplier | null>(null)
  const [isSavingSupplier, setIsSavingSupplier] = useState(false)
  const [supplierForm, setSupplierForm] = useState({
    name: '',
    rnc: '',
    contact_name: '',
    phone: '',
    email: '',
    address: '',
    notes: '',
  })

  // ================= MODAL NUEVA ORDEN DE COMPRA =================
  const [modalOrder, setModalOrder] = useState(false)
  const [isSavingOrder, setIsSavingOrder] = useState(false)
  const [orderSupplierId, setOrderSupplierId] = useState('')
  const [orderStoreId, setOrderStoreId] = useState(storeId || '')
  const [orderItems, setOrderItems] = useState<PurchaseOrderItemInput[]>([])
  const [orderHandling, setOrderHandling] = useState<string>('')
  const [orderShipping, setOrderShipping] = useState<string>('')
  const [orderNotes, setOrderNotes] = useState('')
  const [orderInvoiceNumber, setOrderInvoiceNumber] = useState('')
  const [orderStatus, setOrderStatus] = useState<'ordered' | 'draft'>('ordered')
  const [prodSearch, setProdSearch] = useState('')
  const [modalReceiveOrder, setModalReceiveOrder] = useState<any | null>(null)
  const [isReceivingOrder, setIsReceivingOrder] = useState(false)

  // Estados del Lector Automático de Facturas
  const [isParsingInvoice, setIsParsingInvoice] = useState(false)
  const [parseMethod, setParseMethod] = useState<'file' | 'text'>('file')
  const [invoiceRawText, setInvoiceRawText] = useState('')
  const [uploadedFileName, setUploadedFileName] = useState('')
  const [parseSuccessMsg, setParseSuccessMsg] = useState('')
  const [parseErrorMsg, setParseErrorMsg] = useState('')

  // ================= MODAL VISTA PREVIA & COMPARTIR =================
  const [previewOrder, setPreviewOrder] = useState<any | null>(null)

  // ================= MODAL CONCLUIR / AJUSTAR ORDEN =================
  const [modalConclude, setModalConclude] = useState(false)
  const [concludeOrder, setConcludeOrder] = useState<any | null>(null)
  const [concludeItems, setConcludeItems] = useState<PurchaseOrderItemInput[]>([])
  const [concludeHandling, setConcludeHandling] = useState<string>('')
  const [concludeShipping, setConcludeShipping] = useState<string>('')
  const [concludeInvoice, setConcludeInvoice] = useState('')
  const [concludeNotes, setConcludeNotes] = useState('')
  const [concludeProdSearch, setConcludeProdSearch] = useState('')
  const [isSavingConclude, setIsSavingConclude] = useState(false)

  // Carga de proveedores, órdenes y catálogo de fragancias con acción segura en servidor
  const data = useLoad(async () => {
    return fetchPurchasesDataAction({ companyId })
  }, [companyId])

  const suppliers = (data.data?.suppliers as Supplier[]) ?? []
  const orders = (data.data?.orders as any[]) ?? []
  const catalogProducts = (data.data?.products as any[]) ?? []

  // Métricas
  const totalPurchases = orders.reduce((sum, o) => sum + Number(o.total || 0), 0)
  const pendingOrders = orders.filter((o) => o.status === 'draft' || o.status === 'ordered').length
  const receivedOrders = orders.filter((o) => o.status === 'received').length

  // Cálculos financieros Nueva Orden
  const newOrderSubtotal = useMemo(() => {
    return orderItems.reduce((acc, it) => acc + (Number(it.quantity) || 1) * (Number(it.unitCost) || 0), 0)
  }, [orderItems])

  const newOrderHandlingNum = Math.max(0, Number(orderHandling) || 0)
  const newOrderShippingNum = Math.max(0, Number(orderShipping) || 0)
  const newOrderTotal = newOrderSubtotal + newOrderHandlingNum + newOrderShippingNum

  // Cálculos financieros Concluir Orden
  const concludeSubtotal = useMemo(() => {
    return concludeItems.reduce((acc, it) => acc + (Number(it.quantity) || 1) * (Number(it.unitCost) || 0), 0)
  }, [concludeItems])

  const concludeHandlingNum = Math.max(0, Number(concludeHandling) || 0)
  const concludeShippingNum = Math.max(0, Number(concludeShipping) || 0)
  const concludeTotal = concludeSubtotal + concludeHandlingNum + concludeShippingNum

  // Filtrado de productos para agregar a la orden
  const filteredProductsToAdd = useMemo(() => {
    if (!prodSearch.trim()) return []
    const q = prodSearch.toLowerCase()
    return catalogProducts
      .filter((p) => p.name.toLowerCase().includes(q) || (p.sku && p.sku.toLowerCase().includes(q)) || (p.brand && p.brand.toLowerCase().includes(q)))
      .slice(0, 6)
  }, [prodSearch, catalogProducts])

  const filteredProductsToAddConclude = useMemo(() => {
    if (!concludeProdSearch.trim()) return []
    const q = concludeProdSearch.toLowerCase()
    return catalogProducts
      .filter((p) => p.name.toLowerCase().includes(q) || (p.sku && p.sku.toLowerCase().includes(q)) || (p.brand && p.brand.toLowerCase().includes(q)))
      .slice(0, 6)
  }, [concludeProdSearch, catalogProducts])

  // Funciones para manipular renglones en Nueva Orden
  function addProductToOrder(prod: any) {
    const existingIndex = orderItems.findIndex((it) => it.productId === prod.id)
    if (existingIndex >= 0) {
      const updated = [...orderItems]
      updated[existingIndex].quantity += 1
      setOrderItems(updated)
    } else {
      setOrderItems((prev) => [
        ...prev,
        {
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku || '',
          brand: prod.brand || '',
          size: '100ml',
          quantity: 1,
          unitCost: Number(prod.suggestedCost) || 0,
        },
      ])
    }
    setProdSearch('')
  }

  function updateOrderItem(index: number, patch: Partial<PurchaseOrderItemInput>) {
    setOrderItems((prev) => {
      const updated = [...prev]
      updated[index] = { ...updated[index], ...patch }
      return updated
    })
  }

  function removeOrderItem(index: number) {
    setOrderItems((prev) => prev.filter((_, i) => i !== index))
  }

  // Funciones para manipular renglones en Concluir Orden
  function addProductToConclude(prod: any) {
    const existingIndex = concludeItems.findIndex((it) => it.productId === prod.id)
    if (existingIndex >= 0) {
      const updated = [...concludeItems]
      updated[existingIndex].quantity += 1
      setConcludeItems(updated)
    } else {
      setConcludeItems((prev) => [
        ...prev,
        {
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku || '',
          brand: prod.brand || '',
          size: '100ml',
          quantity: 1,
          unitCost: Number(prod.suggestedCost) || 0,
        },
      ])
    }
    setConcludeProdSearch('')
  }

  function updateConcludeItem(index: number, patch: Partial<PurchaseOrderItemInput>) {
    setConcludeItems((prev) => {
      const updated = [...prev]
      updated[index] = { ...updated[index], ...patch }
      return updated
    })
  }

  function removeConcludeItem(index: number) {
    setConcludeItems((prev) => prev.filter((_, i) => i !== index))
  }

  // Lector automático de factura / lista del suplidor (PDF, Excel, CSV o texto)
  async function handleParseInvoice(file?: File | null, customText?: string) {
    if (file && file.size > 10 * 1024 * 1024) {
      setParseErrorMsg('El archivo supera el tamaño máximo permitido (10 MB)')
      return toast('El archivo supera el tamaño máximo permitido (10 MB)', 'err')
    }
    setIsParsingInvoice(true)
    setParseSuccessMsg('')
    setParseErrorMsg('')
    try {
      const fd = new FormData()
      if (companyId) fd.append('companyId', companyId)
      if (file) {
        fd.append('file', file)
        setUploadedFileName(file.name)
      }
      if (customText) {
        fd.append('rawText', customText)
      } else if (invoiceRawText.trim()) {
        fd.append('rawText', invoiceRawText.trim())
      }

      const res = await parseSupplierInvoiceAction(fd)
      if (!res || !res.success) {
        return toast(res?.error || 'No se pudo leer la factura', 'err')
      }

      if (res.items.length === 0) {
        return toast('No se detectaron renglones de fragancias en el archivo', 'err')
      }

      // Precargar los datos en la orden de compra
      setOrderItems(
        res.items.map((it) => ({
          productId: it.productId,
          productName: it.productName,
          sku: it.sku || '',
          brand: it.brand || '',
          size: it.size || '100ml',
          quantity: it.quantity,
          unitCost: it.unitCost,
        }))
      )

      if (res.invoiceNumber) {
        setOrderInvoiceNumber(res.invoiceNumber)
      }

      if (res.supplierId) {
        setOrderSupplierId(res.supplierId)
      }

      const invTag = res.invoiceNumber ? ` (Factura #${res.invoiceNumber})` : ''
      const supTag = res.supplierName ? ` del suplidor ${res.supplierName}` : ''
      setParseSuccessMsg(`¡Factura leída con éxito! Se cargaron ${res.items.length} fragancias${supTag}${invTag}.`)
      toast(`¡Factura leída con éxito! Se precargaron ${res.items.length} productos.`)
    } catch (e: any) {
      toast(e?.message || 'Error al procesar archivo de factura', 'err')
    } finally {
      setIsParsingInvoice(false)
    }
  }

  // Guardar nuevo proveedor
  async function handleSaveSupplier(e: React.FormEvent) {
    e.preventDefault()
    if (!supplierForm.name.trim()) return toast('El nombre del proveedor es obligatorio', 'err')

    setIsSavingSupplier(true)
    try {
      const res = await createSupplierAction({
        companyId,
        name: supplierForm.name.trim(),
        rnc: supplierForm.rnc.trim() || null,
        contactName: supplierForm.contact_name.trim() || null,
        phone: supplierForm.phone.trim() || null,
        email: supplierForm.email.trim() || null,
        address: supplierForm.address.trim() || null,
        notes: supplierForm.notes.trim() || null,
      })

      if (!res.success) {
        return toast(res.error || 'Error al guardar proveedor', 'err')
      }

      try {
        await registrarAuditoria({
          companyId,
          modulo: 'proveedores',
          accion: 'CREATE',
          registro_id: res.supplier?.id || null,
          detalle: { id: res.supplier?.id, nombre: supplierForm.name, telefono: supplierForm.phone, rnc: supplierForm.rnc },
        })
      } catch (auditErr: any) {
        console.error('AUDIT FAILED:', auditErr)
      }
      toast('Proveedor registrado con éxito en el directorio')
      setModalSupplier(false)
      setSupplierForm({ name: '', rnc: '', contact_name: '', phone: '', email: '', address: '', notes: '' })
      data.reload()
    } catch (e: any) {
      toast(e?.message || 'Error al guardar proveedor', 'err')
    } finally {
      setIsSavingSupplier(false)
    }
  }

  // Emitir orden de compra
  async function handleCreateOrder(e: React.FormEvent) {
    e.preventDefault()
    const targetStore = orderStoreId || storeId || stores[0]?.id
    if (!targetStore) return toast('Selecciona una sucursal para la recepción', 'err')
    if (orderItems.length === 0) return toast('Agrega al menos una fragancia a la orden de compra', 'err')

    setIsSavingOrder(true)
    try {
      const res = await createPurchaseOrderAction({
        companyId,
        storeId: targetStore,
        supplierId: orderSupplierId || null,
        items: orderItems,
        handlingCost: newOrderHandlingNum,
        shippingCost: newOrderShippingNum,
        invoiceNumber: orderInvoiceNumber.trim() || null,
        notes: orderNotes.trim() || null,
        status: orderStatus, // 'ordered' (En Camino) o 'draft' (Por Confirmar)
      })

      if (!res.success || !res.order) {
        return toast(res.error || 'Error al emitir orden de compra', 'err')
      }

      toast('Orden emitida con éxito en estado Por Confirmar')
      setModalOrder(false)

      // Abrir vista previa inmediata con opciones de compartir
      const targetSupplierObj = suppliers.find((s) => s.id === orderSupplierId)
      const targetStoreObj = stores.find((s) => s.id === targetStore)

      setPreviewOrder({
        ...res.order,
        supplier: targetSupplierObj || res.order.supplier,
        storeName: targetStoreObj?.name || 'Tienda Principal',
        items: orderItems,
        handling_cost: newOrderHandlingNum,
        shipping_cost: newOrderShippingNum,
        subtotal_products: newOrderSubtotal,
        total: newOrderTotal,
      })

      // Limpiar formulario
      setOrderSupplierId('')
      setOrderItems([])
      setOrderHandling('')
      setOrderShipping('')
      setOrderNotes('')
      setOrderInvoiceNumber('')
      setOrderStatus('ordered')
      data.reload()
    } catch (e: any) {
      toast(e?.message || 'Error al emitir orden de compra', 'err')
    } finally {
      setIsSavingOrder(false)
    }
  }

  // Abrir modal de concluir orden
  function openConcludeModal(o: any) {
    setConcludeOrder(o)
    setConcludeItems(o.items && o.items.length > 0 ? o.items : [])
    setConcludeHandling(String(o.handling_cost || ''))
    setConcludeShipping(String(o.shipping_cost || ''))
    setConcludeInvoice(o.invoice_number || '')
    setConcludeNotes(o.notes?.replace(/\[OC_DATA:[^\]]+\]/g, '').replace(/\[OC_ITEMS:[^\]]+\]/g, '').replace(/\[FACTURA:[^\]]+\]/g, '').trim() || '')
    setModalConclude(true)
  }

  // Guardar conclusión / ajuste de orden
  async function handleSaveConclude(e: React.FormEvent) {
    e.preventDefault()
    if (!concludeOrder) return
    if (concludeItems.length === 0) return toast('La orden debe tener al menos una fragancia confirmada', 'err')

    setIsSavingConclude(true)
    try {
      const res = await updatePurchaseOrderAction({
        orderId: concludeOrder.id,
        items: concludeItems,
        handlingCost: concludeHandlingNum,
        shippingCost: concludeShippingNum,
        invoiceNumber: concludeInvoice.trim() || null,
        notes: concludeNotes.trim() || null,
        status: 'ordered', // Poner En Camino
      })

      if (!res.success) {
        return toast(res.error || 'Error al ajustar la orden', 'err')
      }

      toast(`Orden #${concludeOrder.order_number} confirmada y puesta En Camino`)
      setModalConclude(false)
      setConcludeOrder(null)
      data.reload()
    } catch (e: any) {
      toast(e?.message || 'Error al ajustar orden', 'err')
    } finally {
      setIsSavingConclude(false)
    }
  }

  // Recepción de mercancía física con confirmación y desglose de costo promedio y nuevo PVP
  function handleReceiveOrder(order: any) {
    setModalReceiveOrder(order)
  }

  async function executeConfirmReceive() {
    if (!modalReceiveOrder) return
    setIsReceivingOrder(true)
    try {
      const res = await receivePurchaseOrderAction(modalReceiveOrder.id)
      if (!res.success) {
        return toast(res.error || 'Error al recibir orden', 'err')
      }
      toast(`¡Orden #${modalReceiveOrder.order_number} recibida con éxito! Stock sumado, costos promedio ponderados y nuevos PVP actualizados.`)
      setModalReceiveOrder(null)
      data.reload()
    } catch (e: any) {
      toast(e?.message || 'Error al recibir orden', 'err')
    } finally {
      setIsReceivingOrder(false)
    }
  }

  // Eliminar orden
  async function handleDeleteOrder(order: any) {
    if (!confirm(`¿Estás seguro de eliminar la orden de compra #${order.order_number}?`)) return
    try {
      const res = await deletePurchaseOrderAction(order.id)
      if (!res.success) return toast(res.error || 'Error al eliminar orden', 'err')
      toast('Orden de compra eliminada')
      data.reload()
    } catch (e: any) {
      toast(e?.message || 'Error al eliminar orden', 'err')
    }
  }

  // Eliminar proveedor
  async function confirmDeleteSupplier() {
    if (!supplierToDelete) return
    const targetSupplier = {
      id: supplierToDelete.id,
      name: supplierToDelete.name,
      rnc: supplierToDelete.rnc,
      phone: supplierToDelete.phone,
    }
    const id = targetSupplier.id
    try {
      // C-03: el borrado va solo por Server Action guardada (sin delete directo de cliente).
      let deleteOk = false
      const srvRes = await deleteSupplierAction(id)
      if (!srvRes.success) {
        const errMsg = srvRes.error || 'Error al eliminar proveedor'
        console.error('[PROVEEDORES] Error al eliminar proveedor:', errMsg)
        toast(errMsg, 'err')
        setSupplierToDelete(null)
        return
      }
      deleteOk = true

      if (!deleteOk) {
        toast('No se pudo confirmar la eliminación del proveedor', 'err')
        setSupplierToDelete(null)
        return
      }

      let auditOk = false
      try {
        const auditRes = await registrarAuditoria({
          modulo: 'proveedores',
          accion: 'DELETE',
          registro_id: id,
          detalle: {
            id: targetSupplier.id,
            nombre: targetSupplier.name,
            telefono: targetSupplier.phone,
            rnc: targetSupplier.rnc,
          },
        })
        auditOk = Boolean(auditRes?.success)
      } catch (auditErr: any) {
        console.error('AUDIT FAILED:', auditErr)
      }

      toast(auditOk ? 'Proveedor eliminado (registrado en auditoría)' : 'Proveedor eliminado correctamente')
      setSupplierToDelete(null)
      await data.reload()
    } catch (e: any) {
      console.error('[PROVEEDORES] Excepción al eliminar proveedor:', e)
      toast(e?.message || 'Error al eliminar proveedor', 'err')
      setSupplierToDelete(null)
    }
  }

  // Generador de texto de la orden para compartir
  function buildOrderShareText(order: any) {
    const lines = (order.items || []).map(
      (it: any) => `• ${it.quantity}x [${it.size || '100ml'}] ${it.productName || it.product?.name || 'Fragancia'} — RD$ ${(Number(it.unitCost || it.unit_cost || 0)).toLocaleString('es-DO', { minimumFractionDigits: 2 })} c/u = RD$ ${(Number(it.subtotal || (it.quantity * it.unitCost) || 0)).toLocaleString('es-DO', { minimumFractionDigits: 2 })}`
    ).join('\n')

    const handlingStr = order.handling_cost ? `\nCosto de Manejo: +RD$ ${Number(order.handling_cost).toLocaleString('es-DO', { minimumFractionDigits: 2 })}` : ''
    const shippingStr = order.shipping_cost ? `\nEnvío / Flete: +RD$ ${Number(order.shipping_cost).toLocaleString('es-DO', { minimumFractionDigits: 2 })}` : ''
    const notesStr = order.notes ? `\nNotas: ${order.notes}` : ''

    return `*ORDEN DE COMPRA #${order.order_number || 'OC'} — INFINITE SMELLS*
Proveedor: ${order.supplier?.name || 'Suplidor Comercial'}
Fecha: ${new Date(order.created_at || Date.now()).toLocaleDateString('es-DO')}

*Detalle de Productos Solicitados:*
${lines}

Subtotal Productos: RD$ ${Number(order.subtotal_products || order.subtotal || 0).toLocaleString('es-DO', { minimumFractionDigits: 2 })}${handlingStr}${shippingStr}
*TOTAL ESTIMADO:* RD$ ${Number(order.total || 0).toLocaleString('es-DO', { minimumFractionDigits: 2 })}${notesStr}

Favor confirmar disponibilidad y tarifas de envío.`
  }

  // Compartir por WhatsApp
  function handleShareWhatsApp(order: any) {
    const text = encodeURIComponent(buildOrderShareText(order))
    const rawPhone = (order.supplier?.phone || '').replace(/\D/g, '')
    const url = rawPhone ? `https://wa.me/${rawPhone}?text=${text}` : `https://wa.me/?text=${text}`
    window.open(url, '_blank')
  }

  // Copiar al portapapeles
  function handleCopyOrder(order: any) {
    const text = buildOrderShareText(order)
    navigator.clipboard.writeText(text).then(() => {
      toast('Orden copiada al portapapeles con formato listo para enviar')
    })
  }

  const filteredOrders = orders.filter(
    (o) =>
      o.supplier?.name?.toLowerCase().includes(search.toLowerCase()) ||
      String(o.order_number).includes(search) ||
      o.notes?.toLowerCase().includes(search.toLowerCase()),
  )

  const filteredSuppliers = suppliers.filter(
    (s) =>
      s.name.toLowerCase().includes(search.toLowerCase()) ||
      (s.rnc && s.rnc.includes(search)) ||
      (s.phone && s.phone.includes(search)),
  )

  return (
    <div className="space-y-8 animate-fade-in">
      <PageTitle
        title="Compras & Proveedores"
        sub="Cadena de suministro, órdenes de compra con selección de size, control de fletes y recepción"
        actions={
          <div className="flex items-center gap-2.5">
            {/* BOTÓN PROVEEDOR ARMONIZADO CON LA ESTÉTICA LIQUID GLASS */}
            <button
              type="button"
              onClick={() => setModalSupplier(true)}
              className="rounded-full border border-white/15 bg-white/[0.04] px-4 py-2 text-xs font-semibold text-sand-200 hover:bg-white/10 hover:text-white transition shadow-sm cursor-pointer inline-flex items-center gap-1.5"
            >
              <Plus size={14} className="text-sand-200/70" />
              <span>Nuevo Proveedor</span>
            </button>

            {/* BOTÓN ORDEN DE COMPRA PRIMARIO */}
            <button
              type="button"
              onClick={() => {
                setOrderItems([])
                setOrderHandling('')
                setOrderShipping('')
                setOrderNotes('')
                setOrderInvoiceNumber('')
                setOrderStatus('ordered')
                setUploadedFileName('')
                setParseSuccessMsg('')
                setParseErrorMsg('')
                setInvoiceRawText('')
                setOrderStoreId(storeId || stores[0]?.id || '')
                setModalOrder(true)
              }}
              className="btn-primary btn-sm inline-flex items-center gap-1.5 shadow-lift"
            >
              <Truck size={14} />
              <span>Nueva Orden de Compra</span>
            </button>
          </div>
        }
      />

      {/* Tarjetas KPI Liquid Glass */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Stat label="Total Compras" value={money(totalPurchases)} sub="volumen total registrado" />
        <Stat label="Órdenes en Tránsito" value={pendingOrders} sub="en espera o en camino" />
        <Stat label="Proveedores Activos" value={suppliers.length} sub="en directorio comercial" />
      </div>

      {/* Pestañas y Buscador */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.02] p-2 backdrop-blur-xl">
        <div className="flex gap-1.5 p-1 bg-black/40 dark:bg-black/40 rounded-xl border border-white/10 dark:border-white/10">
          <button
            type="button"
            onClick={() => setTab('orders')}
            className={`btn-compras-tab-orders rounded-lg px-4 py-2 text-xs font-bold transition cursor-pointer ${
              tab === 'orders'
                ? 'btn-compras-tab-active bg-emerald-600 text-white dark:bg-emerald-500/20 dark:text-emerald-300 dark:border dark:border-emerald-500/40 shadow-sm'
                : 'btn-compras-tab-inactive text-sand-200/70 hover:text-white dark:text-sand-200/60 dark:hover:text-white'
            }`}
          >
            Órdenes de Compra ({orders.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('suppliers')}
            className={`btn-compras-tab-suppliers rounded-lg px-4 py-2 text-xs font-bold transition cursor-pointer ${
              tab === 'suppliers'
                ? 'btn-compras-tab-active bg-emerald-600 text-white dark:bg-emerald-500/20 dark:text-emerald-300 dark:border dark:border-emerald-500/40 shadow-sm'
                : 'btn-compras-tab-inactive text-sand-200/70 hover:text-white dark:text-sand-200/60 dark:hover:text-white'
            }`}
          >
            Directorio de Proveedores ({suppliers.length})
          </button>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-sand-200/40" />
          <input
            type="text"
            placeholder="Buscar por proveedor o no. orden..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-xl border border-white/10 bg-white/[0.03] pl-9 pr-3 py-1.5 text-xs text-sand-100 placeholder:text-sand-200/30 outline-none focus:border-white/20"
          />
        </div>
      </div>

      {/* Contenido según Pestaña */}
      {data.loading && !data.data ? (
        <Loading error={data.error} />
      ) : tab === 'orders' ? (
        <LiquidCard>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-sand-100">
              <thead>
                <tr className="border-b border-white/[0.08]">
                  <th className={th}># ORDEN</th>
                  <th className={th}>PROVEEDOR</th>
                  <th className={th}>ITEMS & PRESENTACIÓN</th>
                  <th className={th}>FECHA</th>
                  <th className={th}>ESTADO</th>
                  <th className={`${th} text-right`}>TOTAL</th>
                  <th className={`${th} text-right`}>ACCIONES</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {filteredOrders.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-sm text-sand-200/40">
                      No hay órdenes de compra registradas. Haz clic en "Nueva Orden de Compra" para registrar una.
                    </td>
                  </tr>
                ) : (
                  filteredOrders.map((o) => {
                    const isDraft = o.status === 'draft'
                    const isOrdered = o.status === 'ordered'
                    const isReceived = o.status === 'received'

                    const itemsCount = o.items?.length || 0

                    return (
                      <tr key={o.id} className="hover:bg-white/[0.02] transition">
                        <td className={`${td} font-mono font-bold text-sand-50`}>#{o.order_number}</td>
                        <td className={td}>
                          <p className="font-semibold text-sand-50">{o.supplier?.name || 'Compra Directa / Proveedor General'}</p>
                          {o.invoice_number && (
                            <p className="text-[11px] font-mono text-emerald-400 font-medium">Factura: {o.invoice_number}</p>
                          )}
                        </td>
                        <td className={td}>
                          {itemsCount > 0 ? (
                            <div className="space-y-0.5 max-w-xs">
                              {o.items.slice(0, 2).map((it: any, idx: number) => (
                                <p key={idx} className="text-xs text-sand-200/80 truncate">
                                  <span className="font-semibold text-sand-50">{it.quantity}x</span> [{it.size || '100ml'}] {it.productName || it.product?.name || 'Fragancia'}
                                </p>
                              ))}
                              {itemsCount > 2 && (
                                <span className="text-[10px] text-sand-200/50 block font-medium">
                                  + {itemsCount - 2} productos más...
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-sand-200/40 italic">Renglones generales</span>
                          )}
                        </td>
                        <td className={`${td} text-xs text-sand-200/60`}>
                          {new Date(o.created_at).toLocaleDateString('es-DO', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </td>
                        <td className={td}>
                          {isReceived ? (
                            <Badge tone="green">Recibida</Badge>
                          ) : isOrdered ? (
                            <Badge tone="blue">En Camino</Badge>
                          ) : (
                            <Badge tone="amber">Por Confirmar</Badge>
                          )}
                        </td>
                        <td className={`${td} text-right font-mono font-bold text-sand-50`}>
                          {money(o.total)}
                          {(o.handling_cost > 0 || o.shipping_cost > 0) && (
                            <span className="block text-[10px] text-sand-200/50 font-normal">
                              Inc. manejo y flete
                            </span>
                          )}
                        </td>
                        <td className={`${td} text-right`}>
                          <div className="flex items-center justify-end gap-1.5">
                            {/* BOTÓN VISTA PREVIA Y COMPARTIR */}
                            <button
                              type="button"
                              onClick={() => {
                                const targetStoreObj = stores.find((s) => s.id === o.store_id)
                                setPreviewOrder({
                                  ...o,
                                  storeName: targetStoreObj?.name || 'Tienda Principal',
                                })
                              }}
                              className="p-1.5 text-sand-200/60 hover:text-white hover:bg-white/10 rounded-lg transition"
                              title="Ver documento y compartir con proveedor"
                            >
                              <Eye size={15} />
                            </button>

                            {/* BOTÓN IMPRIMIR / PDF RÁPIDO */}
                            <button
                              type="button"
                              onClick={() => {
                                const targetStoreObj = stores.find((s) => s.id === o.store_id)
                                printPurchaseOrder({
                                  ...o,
                                  storeName: targetStoreObj?.name || 'Tienda Principal',
                                })
                              }}
                              className="p-1.5 text-sand-200/60 hover:text-white hover:bg-white/10 rounded-lg transition"
                              title="Imprimir o exportar orden a PDF formal"
                            >
                              <Printer size={15} />
                            </button>

                            {/* BOTÓN CONCLUIR / AJUSTAR (CUANDO RESPONDE EL SUPLIDOR) */}
                            {!isReceived && (
                              <button
                                type="button"
                                onClick={() => openConcludeModal(o)}
                                className="inline-flex items-center gap-1 rounded-xl border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-200 hover:bg-amber-500/20 transition cursor-pointer"
                                title="Ajustar precios, unidades, size y flete según la factura del suplidor"
                              >
                                <Edit3 size={12} /> Concluir
                              </button>
                            )}

                            {/* BOTÓN RECIBIR MERCANCÍA */}
                            {!isReceived && (
                              <button
                                type="button"
                                onClick={() => handleReceiveOrder(o)}
                                className="inline-flex items-center gap-1 rounded-xl border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 transition cursor-pointer"
                              >
                                <PackageCheck size={13} /> Recibir
                              </button>
                            )}

                            {/* BOTÓN ELIMINAR */}
                            <button
                              type="button"
                              onClick={() => handleDeleteOrder(o)}
                              className="p-1.5 text-sand-200/50 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition"
                              title="Eliminar orden de compra"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </LiquidCard>
      ) : (
        <LiquidCard>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-sand-100">
              <thead>
                <tr className="border-b border-white/[0.08]">
                  <th className={th}>PROVEEDOR</th>
                  <th className={th}>RNC / IDENTIFICACIÓN</th>
                  <th className={th}>CONTACTO</th>
                  <th className={th}>TELÉFONO</th>
                  <th className={th}>CORREO</th>
                  <th className={`${th} text-right`}>ACCIONES</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {filteredSuppliers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-sm text-sand-200/40">
                      No hay proveedores registrados en el directorio. Haz clic en "Nuevo Proveedor" para dar de alta uno.
                    </td>
                  </tr>
                ) : (
                  filteredSuppliers.map((s) => (
                    <tr key={s.id} className="hover:bg-white/[0.02] transition">
                      <td className={`${td} font-semibold text-sand-50`}>
                        {s.name}
                        {s.notes && <p className="text-[11px] text-sand-200/40 font-normal">{s.notes}</p>}
                      </td>
                      <td className={`${td} font-mono text-xs text-sand-200/70`}>{s.rnc || '—'}</td>
                      <td className={td}>{s.contact_name || '—'}</td>
                      <td className={td}>{s.phone || '—'}</td>
                      <td className={`${td} text-xs text-sand-200/60`}>{s.email || '—'}</td>
                      <td className={`${td} text-right`}>
                        <button
                          type="button"
                          onClick={() => setSupplierToDelete(s)}
                          className="p-1.5 text-sand-200/50 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition cursor-pointer"
                          title="Eliminar proveedor del directorio"
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </LiquidCard>
      )}

      {/* ================= MODAL NUEVO PROVEEDOR ================= */}
      {modalSupplier && (
        <Modal
          title="Registrar Nuevo Proveedor (Suplidor)"
          onClose={() => setModalSupplier(false)}
          footer={
            <div className="flex items-center justify-center gap-3 w-full">
              <button
                type="button"
                onClick={() => setModalSupplier(false)}
                className="rounded-full border border-white/10 px-4 py-2 text-xs font-semibold text-sand-200 hover:bg-white/10"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isSavingSupplier}
                onClick={handleSaveSupplier}
                className="btn-primary !px-5 !py-2 text-xs disabled:opacity-50"
              >
                {isSavingSupplier ? 'Guardando...' : 'Guardar Proveedor'}
              </button>
            </div>
          }
        >
          <form onSubmit={handleSaveSupplier} className="space-y-4">
            <Field label="Nombre Comercial / Razón Social *">
              <input
                type="text"
                required
                value={supplierForm.name}
                onChange={(e) => setSupplierForm({ ...supplierForm, name: e.target.value })}
                placeholder="Ej: Distribuidora Aromas del Caribe SRL"
                className="field !border-white/10 !bg-white/5 !text-sand-50 placeholder:text-sand-200/30"
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="RNC / Identificación Fiscal">
                <input
                  type="text"
                  value={supplierForm.rnc}
                  onChange={(e) => setSupplierForm({ ...supplierForm, rnc: e.target.value })}
                  placeholder="132-45678-9"
                  className="field !border-white/10 !bg-white/5 !text-sand-50 placeholder:text-sand-200/30"
                />
              </Field>
              <Field label="Persona de Contacto">
                <input
                  type="text"
                  value={supplierForm.contact_name}
                  onChange={(e) => setSupplierForm({ ...supplierForm, contact_name: e.target.value })}
                  placeholder="Ej: Lic. Ramírez"
                  className="field !border-white/10 !bg-white/5 !text-sand-50 placeholder:text-sand-200/30"
                />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Teléfono de Contacto">
                <input
                  type="tel"
                  value={supplierForm.phone}
                  onChange={(e) => setSupplierForm({ ...supplierForm, phone: e.target.value })}
                  placeholder="809-555-1234"
                  className="field !border-white/10 !bg-white/5 !text-sand-50 placeholder:text-sand-200/30"
                />
              </Field>
              <Field label="Correo Electrónico">
                <input
                  type="email"
                  value={supplierForm.email}
                  onChange={(e) => setSupplierForm({ ...supplierForm, email: e.target.value })}
                  placeholder="proveedor@email.com"
                  className="field !border-white/10 !bg-white/5 !text-sand-50 placeholder:text-sand-200/30"
                />
              </Field>
            </div>
            <Field label="Dirección Física">
              <input
                type="text"
                value={supplierForm.address}
                onChange={(e) => setSupplierForm({ ...supplierForm, address: e.target.value })}
                placeholder="Av. 27 de Febrero, Santo Domingo"
                className="field !border-white/10 !bg-white/5 !text-sand-50 placeholder:text-sand-200/30"
              />
            </Field>
            <Field label="Observaciones o Condiciones Comerciales">
              <input
                type="text"
                value={supplierForm.notes}
                onChange={(e) => setSupplierForm({ ...supplierForm, notes: e.target.value })}
                placeholder="Ej: Descuento 5% pronto pago, entrega en 48 horas..."
                className="field !border-white/10 !bg-white/5 !text-sand-50 placeholder:text-sand-200/30"
              />
            </Field>
          </form>
        </Modal>
      )}

      {/* ================= MODAL NUEVA ORDEN DE COMPRA ================= */}
      {modalOrder && (
        <Modal
          size="4xl"
          title={
            <div className="flex items-center gap-3">
              <div className="grid h-11 w-11 place-items-center rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 shrink-0 shadow-sm">
                <ShoppingCart size={22} />
              </div>
              <div>
                <h2 className="font-display text-2xl font-bold text-sand-50">Nueva Orden de Compra</h2>
                <p className="text-xs text-sand-200/60 font-sans font-normal mt-0.5">
                  Abastecimiento de inventario y pedidos a proveedores oficiales
                </p>
              </div>
            </div>
          }
          onClose={() => setModalOrder(false)}
          footer={
            <div className="flex flex-col sm:flex-row items-center justify-between w-full gap-4 px-2 sm:px-4">
              <div className="flex items-center gap-3">
                <span className="text-xs text-sand-200/60 uppercase tracking-wider font-semibold">Total Estimado:</span>
                <span className="font-display text-2xl sm:text-3xl font-extrabold text-emerald-400 font-mono tabular-nums">
                  {money(newOrderTotal)}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setModalOrder(false)}
                  className="rounded-2xl border border-white/10 bg-white/5 hover:bg-white/10 px-5 py-2.5 text-xs font-semibold text-sand-200 transition cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={isSavingOrder || orderItems.length === 0}
                  onClick={handleCreateOrder}
                  className="btn-primary !px-6 !py-2.5 text-xs font-bold shadow-lift flex items-center gap-2 cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
                >
                  <FileText size={15} />
                  <span>{isSavingOrder ? 'Emitiendo orden…' : 'Vista Previa & Emitir'}</span>
                </button>
              </div>
            </div>
          }
        >
          <form onSubmit={handleCreateOrder} className="space-y-6">
            {/* APARTADO: LECTOR AUTOMÁTICO DE FACTURAS Y LISTAS (PDF / EXCEL / CSV) */}
            <div className="rounded-2xl border border-dashed border-emerald-500/40 bg-emerald-950/20 p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-emerald-500/20 pb-3">
                <div className="flex items-center gap-3">
                  <div className="grid h-10 w-10 place-items-center rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 shrink-0">
                    <FileSpreadsheet size={20} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-bold text-sand-50 text-sm">
                        Cargar y Leer Factura del Suplidor Automáticamente
                      </h3>
                      <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300 border border-emerald-500/30">
                        PDF · Excel · CSV
                      </span>
                    </div>
                    <p className="text-xs text-sand-200/70 mt-0.5">
                      Sube el archivo de tu suplidor y el sistema leerá los renglones, cruzará contra tu catálogo y precargará la orden.
                    </p>
                  </div>
                </div>

                {/* Toggle Método: Archivo vs Texto */}
                <div className="flex items-center rounded-xl bg-black/40 border border-white/10 p-1 self-start sm:self-auto text-xs">
                  <button
                    type="button"
                    onClick={() => setParseMethod('file')}
                    className={`px-3 py-1 rounded-lg font-semibold transition cursor-pointer ${
                      parseMethod === 'file'
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-sand-200/60 hover:text-white'
                    }`}
                  >
                    <FileUp size={12} className="inline mr-1" /> Archivo
                  </button>
                  <button
                    type="button"
                    onClick={() => setParseMethod('text')}
                    className={`px-3 py-1 rounded-lg font-semibold transition cursor-pointer ${
                      parseMethod === 'text'
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-sand-200/60 hover:text-white'
                    }`}
                  >
                    <FileText size={12} className="inline mr-1" /> Pegar Texto
                  </button>
                </div>
              </div>

              {parseMethod === 'file' ? (
                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-4 rounded-xl border border-white/10 bg-white/[0.02] p-4">
                    <div className="flex items-center gap-3">
                      <div className="grid h-10 w-10 place-items-center rounded-xl bg-white/5 border border-white/10 text-sand-200/60">
                        <UploadCloud size={20} />
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-sand-100">
                          {uploadedFileName ? uploadedFileName : 'Seleccionar factura en PDF, Excel (.xlsx) o CSV'}
                        </p>
                        <p className="text-[11px] text-sand-200/40 mt-0.5">
                          Formatos soportados: Facturas PDF, hojas de cálculo Excel y listados CSV
                        </p>
                      </div>
                    </div>

                    <label className="btn-primary !py-2 !px-4 text-xs font-bold inline-flex items-center gap-2 cursor-pointer shadow-sm">
                      <FileUp size={14} />
                      <span>{isParsingInvoice ? 'Analizando archivo…' : 'Subir y Leer Factura'}</span>
                      <input
                        type="file"
                        accept=".pdf,.xlsx,.xls,.csv,.tsv,.txt"
                        disabled={isParsingInvoice}
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0]
                          if (f) handleParseInvoice(f)
                          e.currentTarget.value = ''
                        }}
                      />
                    </label>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <textarea
                    rows={3}
                    value={invoiceRawText}
                    onChange={(e) => setInvoiceRawText(e.target.value)}
                    placeholder="Pega aquí el texto de la factura, pedido o mensaje de WhatsApp (ej: Creed Aventus 100ml - Cant: 10 - Costo: 14500)..."
                    className="w-full rounded-xl border border-white/10 bg-black/40 p-3 text-xs text-sand-100 placeholder:text-sand-200/30 outline-none focus:border-emerald-500 font-mono"
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={isParsingInvoice || !invoiceRawText.trim()}
                      onClick={() => handleParseInvoice(null, invoiceRawText)}
                      className="btn-primary !py-2 !px-4 text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <Sparkles size={14} />
                      <span>{isParsingInvoice ? 'Analizando texto…' : 'Leer y Precargar Renglones'}</span>
                    </button>
                  </div>
                </div>
              )}

              {parseSuccessMsg && (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 font-medium">
                    <CheckCircle2 size={15} className="text-emerald-400 shrink-0" />
                    {parseSuccessMsg}
                  </span>
                  <button
                    type="button"
                    onClick={() => setParseSuccessMsg('')}
                    className="text-emerald-400/60 hover:text-emerald-300 cursor-pointer"
                  >
                    <X size={14} />
                  </button>
                </div>
              )}

              {parseErrorMsg && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 font-medium">
                    <AlertCircle size={15} className="text-rose-400 shrink-0" />
                    {parseErrorMsg}
                  </span>
                  <button
                    type="button"
                    onClick={() => setParseErrorMsg('')}
                    className="text-rose-400/60 hover:text-rose-300 cursor-pointer"
                  >
                    <X size={14} />
                  </button>
                </div>
              )}
            </div>

            {/* 1. SELECCIÓN DE PROVEEDOR Y SUCURSAL */}
            <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-white/5 pb-2.5">
                <span className="text-xs font-bold uppercase tracking-wider text-sand-200/80 flex items-center gap-2">
                  <Building2 size={14} className="text-emerald-400" />
                  1. Proveedor y Sucursal de Destino
                </span>
                <span className="text-[11px] text-sand-200/40">Campos obligatorios (*)</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <Field label="Proveedor (Suplidor) *">
                  <select
                    value={orderSupplierId}
                    onChange={(e) => setOrderSupplierId(e.target.value)}
                    className="field !border-white/10 !bg-white/5 !text-sand-50"
                  >
                    <option value="" className="bg-army-950 text-white">
                      Seleccionar proveedor...
                    </option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id} className="bg-army-950 text-white">
                        {s.name}
                      </option>
                    ))}
                  </select>
                </Field>

                <Field label="No. Factura / Referencia Suplidor">
                  <input
                    type="text"
                    placeholder="Ej: FAC-2026-8812"
                    value={orderInvoiceNumber}
                    onChange={(e) => setOrderInvoiceNumber(e.target.value)}
                    className="field !border-white/10 !bg-white/5 !text-sand-50"
                  />
                </Field>

                <Field label="Sucursal de Destino / Almacén *">
                  <select
                    value={orderStoreId || storeId}
                    onChange={(e) => setOrderStoreId(e.target.value)}
                    className="field !border-white/10 !bg-white/5 !text-sand-50"
                  >
                    {stores.map((s) => (
                      <option key={s.id} value={s.id} className="bg-army-950 text-white">
                        {s.name}
                      </option>
                    ))}
                  </select>
                </Field>

                <Field label="Estado Inicial">
                  <select
                    value={orderStatus}
                    onChange={(e) => setOrderStatus(e.target.value as 'ordered' | 'draft')}
                    className="field !border-white/10 !bg-white/5 !text-sand-50 font-semibold"
                  >
                    <option value="ordered" className="bg-army-950 text-white">
                      🚚 En Camino (Mercancía despachada)
                    </option>
                    <option value="draft" className="bg-army-950 text-white">
                      📝 Por Confirmar (Cotización / Borrador)
                    </option>
                  </select>
                </Field>
              </div>
            </div>

            {/* 2. BUSCADOR DE PRODUCTOS DEL CATÁLOGO */}
            <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-white/5 pb-2.5">
                <span className="text-xs font-bold uppercase tracking-wider text-sand-200/80 flex items-center gap-2">
                  <Search size={14} className="text-emerald-400" />
                  2. Buscar Fragancia para Agregar a la Orden
                </span>
                <span className="text-[11px] text-emerald-400 font-mono">
                  {filteredProductsToAdd.length > 0 ? `${filteredProductsToAdd.length} resultados encontrados` : 'Escribe para buscar'}
                </span>
              </div>
              <div className="relative">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-sand-200/40 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Escribe el nombre, marca o SKU de la fragancia..."
                  value={prodSearch}
                  onChange={(e) => setProdSearch(e.target.value)}
                  className="field !pl-10 !py-2.5 text-sm !border-white/10 !bg-white/5"
                />
              </div>

              {filteredProductsToAdd.length > 0 && (
                <div className="divide-y divide-white/5 rounded-2xl border border-white/10 bg-black/75 backdrop-blur-xl overflow-hidden shadow-lift max-h-56 overflow-y-auto">
                  {filteredProductsToAdd.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => addProductToOrder(p)}
                      className="w-full flex items-center justify-between p-3.5 text-left text-xs hover:bg-white/5 transition cursor-pointer"
                    >
                      <div>
                        <p className="font-semibold text-sand-50 text-sm">{p.name}</p>
                        <p className="text-[11px] text-sand-200/50 mt-0.5">{p.brand || p.sku || 'Catálogo'}</p>
                      </div>
                      <div className="text-right">
                        <span className="font-mono text-emerald-400 font-bold text-sm block">{money(p.suggestedCost)}</span>
                        <span className="text-[10px] text-sand-200/40 font-mono">Costo base</span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* 3. RENGLONES DE LA ORDEN CON SIZE, UNIDADES Y PRECIO */}
            <div className="space-y-3">
              <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                <span className="text-xs font-bold uppercase tracking-wider text-sand-200/80 flex items-center gap-2">
                  <Package size={14} className="text-emerald-400" />
                  3. Renglones de la Orden ({orderItems.length})
                </span>
                <span className="text-xs text-sand-200/50 font-mono">
                  Subtotal: <strong className="text-emerald-400 font-bold">{money(newOrderSubtotal)}</strong>
                </span>
              </div>

              {orderItems.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.01] p-10 text-center space-y-2">
                  <div className="grid h-12 w-12 place-items-center rounded-2xl bg-white/[0.04] text-sand-200/40 mx-auto border border-white/10">
                    <Package size={22} />
                  </div>
                  <p className="font-semibold text-sand-100 text-sm">No hay fragancias agregadas a la orden</p>
                  <p className="text-xs text-sand-200/50 max-w-md mx-auto">
                    Usa el buscador de arriba para agregar las fragancias que deseas pedir al suplidor.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                  {orderItems.map((it, idx) => {
                    const rowSubtotal = (Number(it.quantity) || 1) * (Number(it.unitCost) || 0)

                    return (
                      <div
                        key={idx}
                        className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:border-white/20 transition-all shadow-sm"
                      >
                        <div className="min-w-[180px] flex-1">
                          <p className="font-bold text-sand-50 text-sm leading-snug">{it.productName}</p>
                          <div className="flex items-center gap-2 mt-1">
                            <span className="text-[11px] font-semibold text-sand-200/50 uppercase tracking-wider">
                              {it.brand || 'Fragancia'}
                            </span>
                            {it.sku && (
                              <span className="text-[10px] font-mono text-sand-200/40 bg-white/5 px-2 py-0.5 rounded">
                                {it.sku}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* CONTROLES ALINEADOS */}
                        <div className="flex flex-wrap items-center gap-3.5">
                          {/* SELECTOR DE SIZE */}
                          <div className="w-28 text-center">
                            <label className="text-[10px] uppercase tracking-wider text-sand-200/50 block mb-1 font-semibold">
                              Presentación
                            </label>
                            <input
                              type="text"
                              list={`sizes-${idx}`}
                              value={it.size || '100ml'}
                              onChange={(e) => updateOrderItem(idx, { size: e.target.value })}
                              className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-center font-semibold text-sand-100 text-xs outline-none focus:border-emerald-500 transition"
                              placeholder="100ml"
                            />
                            <datalist id={`sizes-${idx}`}>
                              {COMMON_SIZES.map((sz) => (
                                <option key={sz} value={sz} />
                              ))}
                            </datalist>
                          </div>

                          {/* UNIDADES CON CONTADOR */}
                          <div className="w-32 text-center">
                            <label className="text-[10px] uppercase tracking-wider text-sand-200/50 block mb-1 font-semibold">
                              Cantidad
                            </label>
                            <div className="flex items-center rounded-xl border border-white/10 bg-white/5 overflow-hidden">
                              <button
                                type="button"
                                onClick={() => updateOrderItem(idx, { quantity: Math.max(1, it.quantity - 1) })}
                                className="px-2.5 py-1.5 text-sand-200/60 hover:text-white hover:bg-white/10 transition cursor-pointer"
                              >
                                <Minus size={12} />
                              </button>
                              <input
                                type="number"
                                min="1"
                                value={it.quantity}
                                onChange={(e) => updateOrderItem(idx, { quantity: Math.max(1, Number(e.target.value) || 1) })}
                                className="w-full bg-transparent text-center font-bold text-sand-50 text-xs outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => updateOrderItem(idx, { quantity: it.quantity + 1 })}
                                className="px-2.5 py-1.5 text-sand-200/60 hover:text-white hover:bg-white/10 transition cursor-pointer"
                              >
                                <Plus size={12} />
                              </button>
                            </div>
                          </div>

                          {/* COSTO UNITARIO RD$ */}
                          <div className="w-32 text-center">
                            <label className="text-[10px] uppercase tracking-wider text-sand-200/50 block mb-1 font-semibold">
                              Costo Unit.
                            </label>
                            <div className="relative">
                              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono text-sand-200/40">RD$</span>
                              <input
                                type="number"
                                step="any"
                                min="0"
                                value={it.unitCost}
                                onChange={(e) => updateOrderItem(idx, { unitCost: Math.max(0, Number(e.target.value) || 0) })}
                                className="w-full rounded-xl border border-white/10 bg-white/5 pl-8 pr-2.5 py-1.5 text-center font-mono font-semibold text-sand-50 text-xs outline-none focus:border-emerald-500 transition"
                              />
                            </div>
                          </div>

                          {/* SUBTOTAL DE FILA */}
                          <div className="w-28 text-center">
                            <label className="text-[10px] uppercase tracking-wider text-sand-200/50 block mb-1 font-semibold">
                              Subtotal
                            </label>
                            <span className="font-mono font-bold text-emerald-400 text-sm block py-1 tabular-nums">
                              {money(rowSubtotal)}
                            </span>
                          </div>

                          {/* ELIMINAR */}
                          <button
                            type="button"
                            onClick={() => removeOrderItem(idx)}
                            className="p-2 text-sand-200/40 hover:text-rose-400 hover:bg-rose-500/10 rounded-xl transition cursor-pointer self-center"
                            title="Eliminar renglón"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>

                        {/* BALANCE EN VIVO: COSTO PROMEDIO PONDERADO & NUEVO PVP */}
                        {(() => {
                          const catProd = catalogProducts.find((p) => p.id === it.productId)
                          const currentStock = catProd?.stock ?? 0
                          const prevCost = catProd?.currentCost ?? it.unitCost
                          const marginPct = catProd?.marginPct ?? 50
                          const qty = Number(it.quantity) || 1
                          const suppCost = Number(it.unitCost) || 0
                          const weightedCost =
                            currentStock > 0 && prevCost > 0 && suppCost > 0
                              ? Math.round((currentStock * prevCost + qty * suppCost) / (currentStock + qty))
                              : suppCost
                          const projectedPvp = Math.round(weightedCost * (1 + marginPct / 100))

                          return (
                            <div className="w-full pt-2.5 mt-1 border-t border-white/5 flex flex-wrap items-center justify-between gap-2 text-xs">
                              <div className="flex flex-wrap items-center gap-2 text-sand-200/60 font-mono text-[11px]">
                                <span>Stock en tienda: <strong className="text-sand-100 font-semibold">{currentStock} uds</strong></span>
                                <span>•</span>
                                <span>Costo anterior: <strong className="text-sand-100 font-semibold">{money(prevCost)}</strong></span>
                                <span>•</span>
                                <span>Margen: <strong className="text-emerald-400 font-bold">+{marginPct}%</strong></span>
                              </div>
                              <div className="flex items-center gap-2 font-mono">
                                <span className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 text-[11px] text-emerald-300 font-bold">
                                  ➜ Costo Promedio: {money(weightedCost)}
                                </span>
                                <span className="rounded-lg bg-blue-500/10 border border-blue-500/30 px-2 py-0.5 text-[11px] text-blue-300 font-bold">
                                  ➜ Nuevo PVP: {money(projectedPvp)}
                                </span>
                              </div>
                            </div>
                          )
                        })()}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            {/* 4. COSTOS ADICIONALES Y RESUMEN FINANCIERO */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-5 space-y-4">
                <span className="text-xs font-bold uppercase tracking-wider text-sand-200/80 flex items-center gap-2">
                  <Truck size={14} className="text-emerald-400" />
                  4. Gastos de Flete y Embalaje
                </span>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Manejo / Embalaje (RD$)">
                    <input
                      type="number"
                      min="0"
                      step="any"
                      placeholder="0.00"
                      value={orderHandling}
                      onChange={(e) => setOrderHandling(e.target.value)}
                      className="field !py-2.5 text-xs font-mono font-semibold !border-white/10 !bg-white/5"
                    />
                  </Field>
                  <Field label="Envío / Flete (RD$)">
                    <input
                      type="number"
                      min="0"
                      step="any"
                      placeholder="0.00"
                      value={orderShipping}
                      onChange={(e) => setOrderShipping(e.target.value)}
                      className="field !py-2.5 text-xs font-mono font-semibold !border-white/10 !bg-white/5"
                    />
                  </Field>
                </div>
                <Field label="Notas o Referencia preliminar">
                  <textarea
                    rows={2}
                    value={orderNotes}
                    onChange={(e) => setOrderNotes(e.target.value)}
                    placeholder="Condiciones de pago, plazo de entrega o notas especiales..."
                    className="field !border-white/10 !bg-white/5 !text-sand-50 text-xs py-2.5"
                  />
                </Field>
              </div>

              {/* RESUMEN FINAL DEL TOTAL */}
              <div className="rounded-2xl border border-emerald-500/25 bg-emerald-950/20 p-5 flex flex-col justify-between space-y-4 backdrop-blur-md">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-2">
                  <FileText size={14} className="text-emerald-400" />
                  Liquidación de la Orden
                </span>
                <div className="space-y-2.5 text-xs">
                  <div className="flex justify-between text-sand-200/70">
                    <span>Subtotal Fragancias ({orderItems.length} renglones):</span>
                    <span className="font-mono font-semibold text-sand-100">{money(newOrderSubtotal)}</span>
                  </div>
                  {newOrderHandlingNum > 0 && (
                    <div className="flex justify-between text-amber-300/90">
                      <span>+ Costo de Manejo / Embalaje:</span>
                      <span className="font-mono font-semibold">+{money(newOrderHandlingNum)}</span>
                    </div>
                  )}
                  {newOrderShippingNum > 0 && (
                    <div className="flex justify-between text-amber-300/90">
                      <span>+ Costo de Envío / Flete:</span>
                      <span className="font-mono font-semibold">+{money(newOrderShippingNum)}</span>
                    </div>
                  )}
                  <div className="border-t border-white/10 pt-3 flex items-baseline justify-between">
                    <div>
                      <span className="font-display text-xs font-bold uppercase tracking-wider text-sand-100 block">
                        TOTAL ESTIMADO A PAGAR
                      </span>
                      <span className="text-[10px] text-emerald-400/70 font-mono">RD$ calculado</span>
                    </div>
                    <span className="font-display text-2xl sm:text-3xl font-extrabold text-emerald-400 tabular-nums">
                      {money(newOrderTotal)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </form>
        </Modal>
      )}
      {/* ================= MODAL VISTA PREVIA & COMPARTIR ================= */}
      {previewOrder && (
        <Modal
          size="4xl"
          title={`Vista Previa — Orden de Compra #${previewOrder.order_number || 'OC'}`}
          onClose={() => setPreviewOrder(null)}
          footer={
            <div className="flex flex-wrap items-center justify-between w-full gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleShareWhatsApp(previewOrder)}
                  className="rounded-full bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 shadow-md transition cursor-pointer"
                >
                  <MessageCircle size={14} /> Enviar por WhatsApp
                </button>
                <button
                  type="button"
                  onClick={() => handleCopyOrder(previewOrder)}
                  className="rounded-full border border-white/15 bg-white/5 hover:bg-white/10 text-sand-100 px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Copy size={13} /> Copiar Texto
                </button>
                <button
                  type="button"
                  onClick={() => printPurchaseOrder(previewOrder)}
                  className="rounded-full border border-white/15 bg-white/5 hover:bg-white/10 text-sand-100 px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Printer size={13} /> Imprimir / PDF
                </button>
              </div>

              <button
                type="button"
                onClick={() => setPreviewOrder(null)}
                className="rounded-full border border-white/10 px-4 py-2 text-xs font-semibold text-sand-200 hover:bg-white/10"
              >
                Cerrar
              </button>
            </div>
          }
        >
          <div className="space-y-4 max-h-[75vh] overflow-y-auto pr-1 text-sand-100 text-xs">
            {/* ENCABEZADO FORMAL */}
            <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 flex flex-wrap justify-between items-start gap-4">
              <div>
                <h4 className="font-display text-lg font-bold text-sand-50">INFINITE SMELLS SRL</h4>
                <p className="text-sand-200/60 text-[11px]">RNC: 132-45678-9</p>
                <p className="text-sand-200/60 text-[11px]">Santo Domingo, República Dominicana</p>
              </div>
              <div className="text-right">
                <span className="font-mono font-bold text-sm text-emerald-400 block">
                  ORDEN DE COMPRA #{previewOrder.order_number || 'OC'}
                </span>
                <span className="text-[11px] text-sand-200/50 block">
                  Fecha: {new Date(previewOrder.created_at || Date.now()).toLocaleDateString('es-DO', {
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  })}
                </span>
                <span className="inline-block mt-1">
                  {previewOrder.status === 'received' ? (
                    <Badge tone="green">Recibida</Badge>
                  ) : previewOrder.status === 'ordered' ? (
                    <Badge tone="blue">En Camino</Badge>
                  ) : (
                    <Badge tone="amber">Por Confirmar (En Espera)</Badge>
                  )}
                </span>
              </div>
            </div>

            {/* DATOS PROVEEDOR Y ALMACÉN */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-2xl border border-white/10 bg-white/[0.02] p-3">
              <div>
                <span className="text-[10px] uppercase font-bold text-sand-200/50 block">Proveedor (Suplidor):</span>
                <p className="font-semibold text-sand-50 text-sm mt-0.5">{previewOrder.supplier?.name || 'Compra Directa'}</p>
                {previewOrder.supplier?.rnc && <p className="text-[11px] text-sand-200/60 font-mono">RNC: {previewOrder.supplier.rnc}</p>}
                {previewOrder.supplier?.phone && <p className="text-[11px] text-sand-200/60">Tel: {previewOrder.supplier.phone}</p>}
                {previewOrder.supplier?.email && <p className="text-[11px] text-sand-200/60">Correo: {previewOrder.supplier.email}</p>}
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-sand-200/50 block">Destino de Recepción:</span>
                <p className="font-semibold text-sand-50 mt-0.5">{previewOrder.storeName || 'Almacén Central / Tienda Principal'}</p>
                {previewOrder.invoice_number && (
                  <p className="text-[11px] text-emerald-400 font-mono mt-1 font-semibold">
                    Factura Suplidor: {previewOrder.invoice_number}
                  </p>
                )}
              </div>
            </div>

            {/* TABLA FORMAL DE ÍTEMS CON SIZE */}
            <div className="rounded-2xl border border-white/10 bg-black/40 overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-white/5 border-b border-white/10 text-sand-200/70 font-semibold">
                  <tr>
                    <th className="p-2.5">CANT.</th>
                    <th className="p-2.5">SIZE</th>
                    <th className="p-2.5">DESCRIPCIÓN</th>
                    <th className="p-2.5 text-right">COSTO UNIT.</th>
                    <th className="p-2.5 text-right">SUBTOTAL</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {(previewOrder.items || []).map((it: any, idx: number) => {
                    const rowSub = (Number(it.quantity) || 1) * (Number(it.unitCost || it.unit_cost) || 0)

                    return (
                      <tr key={idx} className="hover:bg-white/[0.02]">
                        <td className="p-2.5 font-bold font-mono text-sand-50">{it.quantity}x</td>
                        <td className="p-2.5 font-semibold text-amber-300 font-mono">{it.size || '100ml'}</td>
                        <td className="p-2.5 font-medium text-sand-50">{it.productName || it.product?.name || 'Fragancia'}</td>
                        <td className="p-2.5 text-right font-mono text-sand-200/70">{money(it.unitCost || it.unit_cost || 0)}</td>
                        <td className="p-2.5 text-right font-mono font-bold text-sand-50">{money(rowSub)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {/* LIQUIDACIÓN FINANCIERA */}
            <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-3.5 space-y-1.5">
              <div className="flex justify-between text-xs text-sand-200/70">
                <span>Subtotal Fragancias:</span>
                <span className="font-mono text-sand-100">{money(previewOrder.subtotal_products || previewOrder.subtotal || 0)}</span>
              </div>
              {Number(previewOrder.handling_cost || 0) > 0 && (
                <div className="flex justify-between text-xs text-sand-200/70">
                  <span>+ Costo de Manejo / Preparación:</span>
                  <span className="font-mono text-amber-300">+{money(previewOrder.handling_cost)}</span>
                </div>
              )}
              {Number(previewOrder.shipping_cost || 0) > 0 && (
                <div className="flex justify-between text-xs text-sand-200/70">
                  <span>+ Envío / Flete:</span>
                  <span className="font-mono text-amber-300">+{money(previewOrder.shipping_cost)}</span>
                </div>
              )}
              <div className="border-t border-white/10 pt-2 flex justify-between items-center font-bold text-sand-50 text-sm">
                <span>TOTAL DE LA ORDEN:</span>
                <span className="font-mono font-extrabold text-emerald-400 text-base">{money(previewOrder.total || 0)}</span>
              </div>
            </div>

            {previewOrder.notes && (
              <div className="rounded-xl border border-white/5 bg-white/[0.01] p-2.5 text-xs text-sand-200/60">
                <span className="font-semibold text-sand-200/80 block mb-0.5">Notas / Términos:</span>
                {previewOrder.notes.replace(/\[OC_DATA:[^\]]+\]/g, '').replace(/\[OC_ITEMS:[^\]]+\]/g, '').replace(/\[FACTURA:[^\]]+\]/g, '').trim()}
              </div>
            )}
          </div>
        </Modal>
      )}

      {/* ================= MODAL CONCLUIR / AJUSTAR ORDEN (AL RECIBIR FACTURA) ================= */}
      {modalConclude && concludeOrder && (
        <Modal
          size="4xl"
          title={`Concluir Orden #${concludeOrder.order_number} — Ajuste según Factura de Suplidor`}
          onClose={() => setModalConclude(false)}
          footer={
            <div className="flex items-center justify-between w-full">
              <div className="text-xs text-sand-200/60 font-mono">
                Total Final: <strong className="text-emerald-400 font-display text-sm">{money(concludeTotal)}</strong>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setModalConclude(false)}
                  className="rounded-full border border-white/10 px-4 py-2 text-xs font-semibold text-sand-200 hover:bg-white/10"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={isSavingConclude || concludeItems.length === 0}
                  onClick={handleSaveConclude}
                  className="btn-primary !px-5 !py-2 text-xs disabled:opacity-50"
                >
                  {isSavingConclude ? 'Guardando...' : '✓ Guardar y Poner En Camino'}
                </button>
              </div>
            </div>
          }
        >
          <form onSubmit={handleSaveConclude} className="space-y-4 max-h-[75vh] overflow-y-auto pr-1">
            <div className="rounded-2xl border border-amber-500/30 bg-amber-950/20 p-3 text-xs text-amber-200/90 flex items-center gap-2">
              <AlertCircle size={16} className="text-amber-400 shrink-0" />
              <span>
                Edita los precios reales, ajusta las unidades disponibles o modifica el <strong>Size</strong> según la cotización/factura que te entregó el suplidor.
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="No. Factura / Comprobante Fiscal del Suplidor">
                <input
                  type="text"
                  placeholder="Ej: B010003429 / Fact: 98124"
                  value={concludeInvoice}
                  onChange={(e) => setConcludeInvoice(e.target.value)}
                  className="field !h-9 text-xs font-mono !border-white/10 !bg-white/5"
                />
              </Field>
              <Field label="Proveedor">
                <input
                  type="text"
                  disabled
                  value={concludeOrder.supplier?.name || 'Compra Directa'}
                  className="field !h-9 text-xs opacity-75 !border-white/10 !bg-white/5 cursor-not-allowed"
                />
              </Field>
            </div>

            {/* BUSCADOR PARA AGREGAR PRODUCTO SUSTITUTO SI HACE FALTA */}
            <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-3 space-y-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-sand-200/70 block">
                ¿El suplidor ofreció otra fragancia sustituta? Agrégala aquí
              </span>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-sand-200/40" />
                <input
                  type="text"
                  placeholder="Buscar producto adicional para agregar..."
                  value={concludeProdSearch}
                  onChange={(e) => setConcludeProdSearch(e.target.value)}
                  className="field !pl-9 !h-9 text-xs !border-white/10 !bg-white/5"
                />
              </div>

              {filteredProductsToAddConclude.length > 0 && (
                <div className="divide-y divide-white/5 rounded-xl border border-white/10 bg-black/60 backdrop-blur-xl overflow-hidden shadow-lift">
                  {filteredProductsToAddConclude.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => addProductToConclude(p)}
                      className="w-full flex items-center justify-between p-2.5 text-left text-xs hover:bg-white/5 transition"
                    >
                      <div>
                        <p className="font-semibold text-sand-50">{p.name}</p>
                        <p className="text-[10px] text-sand-200/50">{p.brand || p.sku || 'Catálogo'}</p>
                      </div>
                      <span className="font-mono text-emerald-400 font-semibold">{money(p.suggestedCost)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* TABLA DE EDICIÓN DE ITEMS CON SIZE, UNIDADES Y PRECIO REAL */}
            <div className="space-y-2">
              <span className="text-xs font-bold uppercase tracking-wider text-sand-200/70 block">
                Fragancias de la Orden ({concludeItems.length})
              </span>

              {concludeItems.length === 0 ? (
                <div className="rounded-xl border border-dashed border-rose-500/20 p-4 text-center text-xs text-rose-300">
                  No quedan fragancias en la orden. Agrega al menos una fragancia sustituta.
                </div>
              ) : (
                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {concludeItems.map((it, idx) => {
                    const rowSubtotal = (Number(it.quantity) || 1) * (Number(it.unitCost) || 0)

                    return (
                      <div
                        key={idx}
                        className="rounded-xl border border-white/10 bg-white/[0.02] p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-[140px] flex-1">
                          <p className="font-semibold text-sand-50 leading-tight">{it.productName}</p>
                          <p className="text-[10px] text-sand-200/50">{it.brand || it.sku || 'Fragancia'}</p>
                        </div>

                        {/* SIZE EDITABLE */}
                        <div className="w-24">
                          <label className="text-[9px] uppercase tracking-wider text-sand-200/40 block mb-0.5">Size</label>
                          <input
                            type="text"
                            list={`conclude-sizes-${idx}`}
                            value={it.size || '100ml'}
                            onChange={(e) => updateConcludeItem(idx, { size: e.target.value })}
                            className="w-full rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-center font-semibold text-sand-100 text-xs outline-none focus:border-amber-500"
                            placeholder="100ml"
                          />
                          <datalist id={`conclude-sizes-${idx}`}>
                            {COMMON_SIZES.map((sz) => (
                              <option key={sz} value={sz} />
                            ))}
                          </datalist>
                        </div>

                        {/* UNIDADES REALES */}
                        <div className="w-24">
                          <label className="text-[9px] uppercase tracking-wider text-sand-200/40 block mb-0.5 text-center">Unidades</label>
                          <div className="flex items-center rounded-lg border border-white/10 bg-white/5 overflow-hidden">
                            <button
                              type="button"
                              onClick={() => updateConcludeItem(idx, { quantity: Math.max(1, it.quantity - 1) })}
                              className="px-1.5 py-1 text-sand-200/60 hover:text-white hover:bg-white/10"
                            >
                              <Minus size={10} />
                            </button>
                            <input
                              type="number"
                              min="1"
                              value={it.quantity}
                              onChange={(e) => updateConcludeItem(idx, { quantity: Math.max(1, Number(e.target.value) || 1) })}
                              className="w-full bg-transparent text-center font-bold text-sand-50 text-xs outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => updateConcludeItem(idx, { quantity: it.quantity + 1 })}
                              className="px-1.5 py-1 text-sand-200/60 hover:text-white hover:bg-white/10"
                            >
                              <Plus size={10} />
                            </button>
                          </div>
                        </div>

                        {/* PRECIO REAL FACTURADO */}
                        <div className="w-24">
                          <label className="text-[9px] uppercase tracking-wider text-sand-200/40 block mb-0.5 text-right">Precio Real</label>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            value={it.unitCost}
                            onChange={(e) => updateConcludeItem(idx, { unitCost: Math.max(0, Number(e.target.value) || 0) })}
                            className="w-full rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-right font-mono text-sand-50 text-xs outline-none focus:border-amber-500"
                          />
                        </div>

                        {/* SUBTOTAL DE FILA */}
                        <div className="w-24 text-right">
                          <label className="text-[9px] uppercase tracking-wider text-sand-200/40 block mb-0.5">Subtotal</label>
                          <span className="font-mono font-bold text-emerald-400 text-xs">
                            {money(rowSubtotal)}
                          </span>
                        </div>

                        {/* ELIMINAR RENGLÓN AGOTADO EN EL SUPLIDOR */}
                        <button
                          type="button"
                          onClick={() => removeConcludeItem(idx)}
                          className="p-1 text-sand-200/40 hover:text-rose-400 hover:bg-rose-500/10 rounded transition"
                          title="Eliminar porque no estaba disponible"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            {/* COSTOS REALES DE MANEJO Y ENVÍO */}
            <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-3 space-y-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-sand-200/70 block">
                Manejo y Flete Facturado por el Suplidor
              </span>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Costo de Manejo Real (RD$)">
                  <input
                    type="number"
                    min="0"
                    step="any"
                    placeholder="0.00"
                    value={concludeHandling}
                    onChange={(e) => setConcludeHandling(e.target.value)}
                    className="field !h-9 text-xs font-mono !border-white/10 !bg-white/5"
                  />
                </Field>
                <Field label="Envío / Flete Real Facturado (RD$)">
                  <input
                    type="number"
                    min="0"
                    step="any"
                    placeholder="0.00"
                    value={concludeShipping}
                    onChange={(e) => setConcludeShipping(e.target.value)}
                    className="field !h-9 text-xs font-mono !border-white/10 !bg-white/5"
                  />
                </Field>
              </div>

              {/* LIQUIDACIÓN FINAL */}
              <div className="pt-2 border-t border-white/10 space-y-1 text-xs">
                <div className="flex justify-between text-sand-200/60">
                  <span>Subtotal Fragancias Confirmadas:</span>
                  <span className="font-mono">{money(concludeSubtotal)}</span>
                </div>
                {concludeHandlingNum > 0 && (
                  <div className="flex justify-between text-sand-200/60">
                    <span>+ Manejo:</span>
                    <span className="font-mono text-amber-300">+{money(concludeHandlingNum)}</span>
                  </div>
                )}
                {concludeShippingNum > 0 && (
                  <div className="flex justify-between text-sand-200/60">
                    <span>+ Envío / Flete:</span>
                    <span className="font-mono text-amber-300">+{money(concludeShippingNum)}</span>
                  </div>
                )}
                <div className="flex justify-between items-center pt-1 font-bold text-sand-50 text-sm">
                  <span>TOTAL FINAL CONFIRMADO:</span>
                  <span className="font-display font-extrabold text-emerald-400 text-lg font-mono">
                    {money(concludeTotal)}
                  </span>
                </div>
              </div>
            </div>

            <Field label="Observaciones o Notas de Facturación">
              <textarea
                rows={2}
                value={concludeNotes}
                onChange={(e) => setConcludeNotes(e.target.value)}
                placeholder="Detalle sobre entregas parciales, crédito acordado, etc..."
                className="field !border-white/10 !bg-white/5 !text-sand-50 text-xs"
              />
            </Field>
          </form>
        </Modal>
      )}

      {/* ================= MODAL RECEPCIÓN DE MERCANCÍA & BALANCE DE PRECIOS ================= */}
      {modalReceiveOrder && (
        <Modal
          size="4xl"
          title={
            <div className="flex items-center gap-3">
              <div className="grid h-11 w-11 place-items-center rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 shrink-0 shadow-sm">
                <PackageCheck size={22} />
              </div>
              <div>
                <h2 className="font-display text-2xl font-bold text-sand-50">
                  Recepción de Mercancía · Orden #{modalReceiveOrder.order_number}
                </h2>
                <p className="text-xs text-sand-200/60 font-sans font-normal mt-0.5">
                  Ingreso a inventario y cálculo de costo promedio ponderado y precios de venta
                </p>
              </div>
            </div>
          }
          onClose={() => setModalReceiveOrder(null)}
          footer={
            <div className="flex flex-col sm:flex-row items-center justify-between w-full gap-4 px-2 sm:px-4">
              <div className="flex items-center gap-2 text-xs text-sand-200/60">
                <span>Factura total a cuenta por pagar:</span>
                <span className="font-mono font-bold text-emerald-400 text-lg tabular-nums">
                  {money(modalReceiveOrder.total)}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setModalReceiveOrder(null)}
                  className="rounded-2xl border border-white/10 bg-white/5 hover:bg-white/10 px-5 py-2.5 text-xs font-semibold text-sand-200 transition cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={isReceivingOrder}
                  onClick={executeConfirmReceive}
                  className="btn-primary !px-6 !py-2.5 text-xs font-bold shadow-lift flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <PackageCheck size={16} />
                  <span>{isReceivingOrder ? 'Procesando recepción…' : 'Confirmar e Ingresar a Inventario'}</span>
                </button>
              </div>
            </div>
          }
        >
          <div className="space-y-5">
            {/* BANNER INFORMATIVO */}
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/20 p-4 text-xs text-emerald-200 flex items-start gap-3">
              <CheckCircle2 size={18} className="text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold text-emerald-300 text-sm">
                  Recepción y Balance Automático de Inventario & Precios
                </p>
                <p className="text-emerald-200/80 leading-relaxed">
                  Al confirmar, el sistema sumará las unidades al inventario de{' '}
                  <strong className="text-white font-semibold">
                    {stores.find((s) => s.id === modalReceiveOrder.store_id)?.name || 'Sucursal destino'}
                  </strong>
                  , calculará de forma 100% individual el costo promedio ponderado para cada producto según lo que había en existencia y actualizará su PVP de venta manteniendo intacto su margen porcentual previamente configurado.
                </p>
              </div>
            </div>

            {/* METADATA RÁPIDA */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl border border-white/5 bg-white/[0.02] p-3 text-xs">
                <span className="text-sand-200/50 block text-[10px] uppercase font-bold">Proveedor</span>
                <span className="font-semibold text-sand-50 mt-0.5 block truncate">
                  {modalReceiveOrder.supplier?.name || 'Suplidor General'}
                </span>
              </div>
              <div className="rounded-xl border border-white/5 bg-white/[0.02] p-3 text-xs">
                <span className="text-sand-200/50 block text-[10px] uppercase font-bold">No. Factura</span>
                <span className="font-mono font-bold text-emerald-400 mt-0.5 block">
                  {modalReceiveOrder.invoice_number || 'S/N'}
                </span>
              </div>
              <div className="rounded-xl border border-white/5 bg-white/[0.02] p-3 text-xs">
                <span className="text-sand-200/50 block text-[10px] uppercase font-bold">Total Referencias</span>
                <span className="font-mono font-bold text-sand-50 mt-0.5 block">
                  {modalReceiveOrder.items?.length || 0} productos
                </span>
              </div>
              <div className="rounded-xl border border-white/5 bg-white/[0.02] p-3 text-xs">
                <span className="text-sand-200/50 block text-[10px] uppercase font-bold">Total Factura</span>
                <span className="font-mono font-bold text-emerald-400 mt-0.5 block">
                  {money(modalReceiveOrder.total)}
                </span>
              </div>
            </div>

            {/* TABLA DE RENGLONES CON PROYECCIÓN INDIVIDUAL */}
            <div className="overflow-x-auto rounded-2xl border border-white/10 bg-white/[0.01]">
              <table className="w-full text-left text-xs text-sand-100">
                <thead>
                  <tr className="border-b border-white/10 bg-white/[0.02]">
                    <th className="px-3.5 py-2.5 font-bold uppercase tracking-wider text-sand-200/60">PRODUCTO / REFERENCIA</th>
                    <th className="px-3.5 py-2.5 text-center font-bold uppercase tracking-wider text-sand-200/60">CANTIDAD</th>
                    <th className="px-3.5 py-2.5 text-right font-bold uppercase tracking-wider text-sand-200/60">COSTO SUPLIDOR</th>
                    <th className="px-3.5 py-2.5 text-right font-bold uppercase tracking-wider text-emerald-400">COSTO PROMEDIO PROY.</th>
                    <th className="px-3.5 py-2.5 text-right font-bold uppercase tracking-wider text-blue-400">NUEVO PVP VENTA</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {(modalReceiveOrder.items || []).map((it: any, idx: number) => {
                    const catProd = catalogProducts.find((p) => p.id === it.productId)
                    const currentStock = catProd?.stock ?? 0
                    const prevCost = catProd?.currentCost ?? it.unitCost
                    const marginPct = catProd?.marginPct ?? 50
                    const qty = Number(it.quantity) || 1
                    const suppCost = Number(it.unitCost) || 0
                    const weightedCost =
                      currentStock > 0 && prevCost > 0 && suppCost > 0
                        ? Math.round((currentStock * prevCost + qty * suppCost) / (currentStock + qty))
                        : suppCost
                    const newPvp = Math.round(weightedCost * (1 + marginPct / 100))

                    return (
                      <tr key={idx} className="hover:bg-white/[0.02]">
                        <td className="px-3.5 py-2.5">
                          <p className="font-bold text-sand-50">{it.productName || it.product?.name || 'Fragancia'}</p>
                          <p className="text-[10px] text-sand-200/50">
                            Stock previo: <strong className="text-sand-100">{currentStock} uds</strong> · Costo anterior: {money(prevCost)}
                          </p>
                        </td>
                        <td className="px-3.5 py-2.5 text-center font-mono font-bold text-emerald-400">
                          +{qty} uds
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono text-sand-50">
                          {money(suppCost)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono font-bold text-emerald-300">
                          {money(weightedCost)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono font-bold text-blue-300">
                          {money(newPvp)}
                          <span className="block text-[10px] text-sand-200/40 font-normal">
                            (+{marginPct}% margen)
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </Modal>
      )}

      {/* Modal de confirmación para eliminar proveedor */}
      {supplierToDelete && (
        <Modal
          title="Confirmar eliminación"
          onClose={() => setSupplierToDelete(null)}
          footer={
            <>
              <button
                type="button"
                className="btn-ghost btn-sm"
                onClick={() => setSupplierToDelete(null)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn-danger btn-sm font-bold shadow-lift cursor-pointer"
                onClick={confirmDeleteSupplier}
              >
                Eliminar
              </button>
            </>
          }
        >
          <p className="text-sm text-sand-200">
            ¿Seguro que quieres eliminar este registro? Esta acción no se puede deshacer.
          </p>
        </Modal>
      )}
    </div>
  )
}
