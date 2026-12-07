'use client'

import { useState } from 'react'
import { useAdmin } from '@/components/admin/AdminContext'
import { createExpenseRecord } from '@/actions/sales'
import { deleteCollaboratorAction } from '@/actions/collaborators'
import { acceptRegistrationAction, deleteRegistrationAction } from '@/actions/collaboratorRegistration'
import { Field, Loading, Modal, PageTitle, td, th } from '@/components/admin/ui'
import { rows, run, useLoad } from '@/components/admin/hooks'
import { money } from '@/lib/format'
import {
  Boxes,
  CheckCircle2,
  ClipboardList,
  Clock,
  CreditCard,
  Edit2,
  History,
  PackagePlus,
  Plus,
  Tag,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react'

interface Collaborator {
  id: string
  name: string
  code: string | null
  discount_percent: number | null
  commission_percent: number | null
  phone: string | null
  notes: string | null
  active: boolean
  created_at: string
}

interface CollabItem {
  id: string
  collaborator_id: string
  product_id: string
  quantity: number
  custom_price: number
  commission_type: 'percent' | 'fixed'
  commission_value: number
  commission_amount: number
  total_sold: number
  products: {
    id: string
    name: string
    brand: string | null
    sku: string | null
    price: number
  }
}

interface SaleRecord {
  id: string
  collaborator_id: string
  product_id: string | null
  quantity: number
  unit_price: number
  total_amount: number
  commission_per_unit: number
  total_commission: number
  notes: string | null
  created_at: string
  products?: {
    name: string
    brand: string | null
  }
}

interface PayoutRecord {
  id: string
  collaborator_id: string
  amount: number
  notes: string | null
  created_at: string
}

interface SimpleProduct {
  id: string
  name: string
  brand: string | null
  sku: string | null
  price: number
}

// Solicitud de auto-registro desde el catálogo (tabla collaborator_registrations).
interface Registration {
  id: string
  company_id: string | null
  name: string
  phone: string
  status: 'pending' | 'active' | 'rejected'
  token: string
  order_number: number | null
  collaborator_id: string | null
  code: string | null
  activated_via: 'auto' | 'manual' | null
  created_at: string
  activated_at: string | null
}

interface LinkedOrder {
  id: string
  order_number: number
  status: string
  notes: string | null
}

export default function ColaboradoresPage() {
  const { supabase, storeId, stores, companyId, toast } = useAdmin()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<'inventory' | 'history' | 'commissions'>('inventory')

  // Modales
  const [modalCollab, setModalCollab] = useState<{
    open: boolean
    id?: string
    name: string
    code: string
    discount_percent: string
    commission_percent: string
    phone: string
    notes: string
  }>({
    open: false,
    name: '',
    code: '',
    discount_percent: '10',
    commission_percent: '10',
    phone: '',
    notes: '',
  })

  const [modalAssign, setModalAssign] = useState<{
    open: boolean
    productId: string
    qty: string
    price: string
    commType: 'percent' | 'fixed'
    commVal: string
  }>({
    open: false,
    productId: '',
    qty: '1',
    price: '0',
    commType: 'percent',
    commVal: '15',
  })

  const [modalSell, setModalSell] = useState<{
    open: boolean
    item?: CollabItem
    qty: string
    note: string
  }>({
    open: false,
    qty: '1',
    note: '',
  })

  const [modalPayout, setModalPayout] = useState<{
    open: boolean
    amount: string
    note: string
  }>({
    open: false,
    amount: '',
    note: '',
  })

  const [confirmDelete, setConfirmDelete] = useState<{
    open: boolean
    collab: Collaborator | null
  }>({
    open: false,
    collab: null,
  })
  const [deleting, setDeleting] = useState(false)

  // Solicitudes de auto-registro: confirmación de eliminación + bloqueo de botones
  const [confirmRegDelete, setConfirmRegDelete] = useState<Registration | null>(null)
  const [regBusy, setRegBusy] = useState(false)

  // Carga de datos
  const data = useLoad(async () => {
    const collabs = await rows<Collaborator>(
      supabase.from('collaborators').select('*').order('created_at', { ascending: true })
    )
    const items = await rows<CollabItem>(
      supabase.from('collaborator_inventory').select('*, products(id, name, brand, sku, price)')
    )
    const prods = await rows<SimpleProduct>(
      supabase.from('products').select('id, name, brand, sku, price').eq('active', true).order('name')
    )
    const sales = await rows<SaleRecord>(
      supabase.from('collaborator_sales').select('*, products(name, brand)').order('created_at', { ascending: false })
    )
    const payouts = await rows<PayoutRecord>(
      supabase.from('collaborator_payouts').select('*').order('created_at', { ascending: false })
    )
    // Solicitudes de auto-registro + pedidos ligados por el marcador. Si la
    // tabla aún no existe (migración pendiente de aplicar en producción), la
    // sección queda vacía sin romper el resto de la página.
    let registrations: Registration[] = []
    let linkedOrders: LinkedOrder[] = []
    try {
      registrations = await rows<Registration>(
        supabase.from('collaborator_registrations').select('*').order('created_at', { ascending: false })
      )
      linkedOrders = await rows<LinkedOrder>(
        supabase.from('orders').select('id, order_number, status, notes').like('notes', '%[REGISTRO-COLABORADOR:%')
      )
    } catch (e) {
      console.warn('Solicitudes de auto-registro no disponibles:', e)
    }
    return { collabs, items, prods, sales, payouts, registrations, linkedOrders }
  }, [])

  const collabs = data.data?.collabs ?? []
  const items = data.data?.items ?? []
  const prods = data.data?.prods ?? []
  const sales = data.data?.sales ?? []
  const payouts = data.data?.payouts ?? []
  const registrations = data.data?.registrations ?? []
  const linkedOrders = data.data?.linkedOrders ?? []

  const pendingRegs = registrations.filter((r) => r.status === 'pending')
  const activeRegByCollab = new Map(
    registrations
      .filter((r) => r.status === 'active' && r.collaborator_id)
      .map((r) => [r.collaborator_id as string, r]),
  )
  const linkedOrderFor = (reg: Registration) =>
    linkedOrders.find((o) => (o.notes || '').includes(`[REGISTRO-COLABORADOR: ${reg.id}]`)) || null

  const activeCollab = collabs.find((c) => c.id === (selectedId ?? collabs[0]?.id))
  const activeItems = items.filter((it) => it.collaborator_id === activeCollab?.id)
  const activeSales = sales.filter((s) => s.collaborator_id === activeCollab?.id)
  const activePayouts = payouts.filter((p) => p.collaborator_id === activeCollab?.id)

  // Cálculos financieros del colaborador seleccionado
  const collabEarnedCommission = activeSales.reduce((acc, s) => acc + Number(s.total_commission || 0), 0)
  const collabPaidCommission = activePayouts.reduce((acc, p) => acc + Number(p.amount || 0), 0)
  const collabPendingCommission = Math.max(0, collabEarnedCommission - collabPaidCommission)

  // Regla de seguridad de eliminación: 0 mercancía asignada y RD$0 en comisiones pendientes
  const assignedUnitsInHand = activeItems.reduce((acc, it) => acc + Math.max(0, Number(it.quantity || 0)), 0)
  const hasAssignedStock = assignedUnitsInHand > 0
  const hasPendingCommissions = collabPendingCommission > 0
  const isDeleteBlocked = hasAssignedStock || hasPendingCommissions
  const deleteBlockReason =
    hasAssignedStock && hasPendingCommissions
      ? `Tiene ${assignedUnitsInHand} ud(s) de mercancía asignada y ${money(collabPendingCommission)} de comisiones pendientes`
      : hasAssignedStock
      ? `Tiene ${assignedUnitsInHand} ud(s) de mercancía asignada en mano`
      : hasPendingCommissions
      ? `Tiene ${money(collabPendingCommission)} de comisiones pendientes por pagar`
      : null

  function requestDelete(c?: Collaborator | null) {
    const target = c || activeCollab
    if (!target) return

    const cItems = items.filter((it) => it.collaborator_id === target.id)
    const stock = cItems.reduce((acc, it) => acc + Math.max(0, Number(it.quantity || 0)), 0)

    const cSales = sales.filter((s) => s.collaborator_id === target.id)
    const cPayouts = payouts.filter((p) => p.collaborator_id === target.id)
    const earned = cSales.reduce((sum, s) => sum + Number(s.total_commission || 0), 0)
    const paid = cPayouts.reduce((sum, p) => sum + Number(p.amount || 0), 0)
    const pending = Math.max(0, earned - paid)

    if (stock > 0 || pending > 0) {
      const reasons: string[] = []
      if (stock > 0) reasons.push(`${stock} ud(s) de mercancía asignada en la calle`)
      if (pending > 0) reasons.push(`${money(pending)} en comisiones pendientes de pago`)
      return toast(
        `No se puede eliminar a "${target.name}": ${reasons.join(' y ')}. Retira la mercancía o liquida las comisiones antes de eliminarlo.`,
        'err'
      )
    }

    setConfirmDelete({ open: true, collab: target })
  }

  async function handleConfirmDelete() {
    const target = confirmDelete.collab || activeCollab
    if (!target) return
    setDeleting(true)
    try {
      const res = await deleteCollaboratorAction(target.id, companyId)
      if (!res.success) {
        toast(res.error || 'Error al eliminar colaborador', 'err')
        return
      }
      toast(res.message || 'Colaborador eliminado con éxito')
      setConfirmDelete({ open: false, collab: null })
      setModalCollab((m) => ({ ...m, open: false }))

      const remaining = collabs.filter((c) => c.id !== target.id)
      if (selectedId === target.id) {
        setSelectedId(remaining[0]?.id || null)
      }
      data.reload()
    } catch (e: any) {
      toast(e?.message || 'Error al eliminar colaborador', 'err')
    } finally {
      setDeleting(false)
    }
  }

  // Auto-registro: aceptar la solicitud antes de la entrega (override manual
  // auditado) o eliminarla. La activación automática corre sola al entregar.
  async function handleAcceptReg(reg: Registration) {
    setRegBusy(true)
    try {
      const res = await acceptRegistrationAction(reg.id)
      if (!res.success) {
        toast(res.error || 'No se pudo aceptar la solicitud', 'err')
        return
      }
      toast(
        res.alreadyActive
          ? 'La solicitud ya estaba activa'
          : `Colaborador activado con código ${res.code}`,
      )
      data.reload()
    } catch (e: any) {
      toast(e?.message || 'No se pudo aceptar la solicitud', 'err')
    } finally {
      setRegBusy(false)
    }
  }

  async function handleConfirmRegDelete() {
    if (!confirmRegDelete) return
    setRegBusy(true)
    try {
      const res = await deleteRegistrationAction(confirmRegDelete.id)
      if (!res.success) {
        toast(res.error || 'No se pudo eliminar la solicitud', 'err')
        return
      }
      toast('Solicitud eliminada')
      setConfirmRegDelete(null)
      data.reload()
    } catch (e: any) {
      toast(e?.message || 'No se pudo eliminar la solicitud', 'err')
    } finally {
      setRegBusy(false)
    }
  }

  // Métricas globales
  const totalStockInStreet = items.reduce((acc, it) => acc + Number(it.quantity || 0), 0)
  const totalValueInStreet = items.reduce(
    (acc, it) => acc + Number(it.quantity || 0) * Number(it.custom_price || 0),
    0
  )
  const globalPendingCommission = collabs.reduce((acc, c) => {
    const cSales = sales.filter((s) => s.collaborator_id === c.id)
    const cPayouts = payouts.filter((p) => p.collaborator_id === c.id)
    const earned = cSales.reduce((sum, s) => sum + Number(s.total_commission || 0), 0)
    const paid = cPayouts.reduce((sum, p) => sum + Number(p.amount || 0), 0)
    return acc + Math.max(0, earned - paid)
  }, 0)

  // 1. Guardar colaborador
  async function saveCollaborator() {
    if (!modalCollab.name.trim()) return toast('El nombre del colaborador es obligatorio', 'err')
    try {
      const payload = {
        name: modalCollab.name.trim(),
        code: modalCollab.code.trim().toUpperCase() || null,
        discount_percent: Number(modalCollab.discount_percent) || 0,
        commission_percent: Number(modalCollab.commission_percent) || 0,
        phone: modalCollab.phone.trim() || null,
        notes: modalCollab.notes.trim() || null,
      }

      if (modalCollab.id) {
        await run(supabase.from('collaborators').update(payload).eq('id', modalCollab.id))
        toast('Colaborador actualizado')
      } else {
        const { data: newC, error } = await supabase.from('collaborators').insert(payload).select().single()
        if (error) throw error
        toast('Colaborador creado con éxito')
        if (newC) setSelectedId(newC.id)
      }
      setModalCollab({ open: false, name: '', code: '', discount_percent: '10', commission_percent: '10', phone: '', notes: '' })
      data.reload()
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Error al guardar colaborador'
      toast(msg, 'err')
    }
  }

  // 2. Asignar producto con precio y comisión
  async function assignProduct() {
    if (!activeCollab) return
    if (!modalAssign.productId) return toast('Selecciona un perfume', 'err')
    const qty = Number(modalAssign.qty) || 0
    const price = Number(modalAssign.price) || 0
    const commVal = Number(modalAssign.commVal) || 0

    if (qty <= 0) return toast('La cantidad debe ser mayor a 0', 'err')

    const targetStore = storeId || stores[0]?.id
    if (targetStore) {
      const { data: invRows } = await supabase
        .from('inventory')
        .select('quantity')
        .eq('store_id', targetStore)
        .eq('product_id', modalAssign.productId)
        .maybeSingle()

      const currentStoreStock = Number(invRows?.quantity || 0)
      if (currentStoreStock < qty) {
        return toast(`Stock insuficiente en sucursal: Solo hay ${currentStoreStock} unidad(es) disponible(s) en tienda para asignar`, 'err')
      }

      // Descontar del inventario físico de la tienda
      await run(
        supabase.rpc('adjust_inventory', {
          p_product: modalAssign.productId,
          p_store: targetStore,
          p_delta: -qty,
          p_reason: 'adjustment',
          p_note: `Asignado a colaborador: ${activeCollab.name}`,
        }),
      )
    }

    const commAmount =
      modalAssign.commType === 'percent'
        ? Math.round((price * commVal) / 100)
        : commVal

    try {
      const existing = activeItems.find((it) => it.product_id === modalAssign.productId)
      if (existing) {
        await run(
          supabase.from('collaborator_inventory').update({
            quantity: Number(existing.quantity) + qty,
            custom_price: price,
            commission_type: modalAssign.commType,
            commission_value: commVal,
            commission_amount: commAmount,
            updated_at: new Date().toISOString(),
          }).eq('id', existing.id)
        )
      } else {
        await run(
          supabase.from('collaborator_inventory').insert({
            collaborator_id: activeCollab.id,
            product_id: modalAssign.productId,
            quantity: qty,
            custom_price: price,
            commission_type: modalAssign.commType,
            commission_value: commVal,
            commission_amount: commAmount,
          })
        )
      }
      toast('Mercancía asignada con su precio y comisión')
      setModalAssign({ open: false, productId: '', qty: '1', price: '0', commType: 'percent', commVal: '15' })
      data.reload()
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Error al asignar producto'
      toast(msg, 'err')
    }
  }

  // 3. Marcar como vendido y registrar en historial
  async function confirmSell() {
    if (!modalSell.item || !activeCollab) return
    const soldQty = Number(modalSell.qty) || 0
    const currentQty = Number(modalSell.item.quantity) || 0

    if (soldQty <= 0) return toast('Ingresa una cantidad válida', 'err')
    if (soldQty > currentQty) return toast(`Solo tiene ${currentQty} disponible(s)`, 'err')

    const unitPrice = Number(modalSell.item.custom_price) || 0
    const commPerUnit = Number(modalSell.item.commission_amount) || 0
    const totalAmount = soldQty * unitPrice
    const totalComm = soldQty * commPerUnit

    try {
      await run(
        supabase.from('collaborator_sales').insert({
          collaborator_id: activeCollab.id,
          product_id: modalSell.item.product_id,
          quantity: soldQty,
          unit_price: unitPrice,
          total_amount: totalAmount,
          commission_per_unit: commPerUnit,
          total_commission: totalComm,
          notes: modalSell.note.trim() || null,
        })
      )

      await run(
        supabase.from('collaborator_inventory').update({
          quantity: currentQty - soldQty,
          total_sold: Number(modalSell.item.total_sold || 0) + soldQty,
          updated_at: new Date().toISOString(),
        }).eq('id', modalSell.item.id)
      )

      toast(`Venta registrada. Comisión acumulada: ${money(totalComm)}`)
      setModalSell({ open: false, qty: '1', note: '' })
      data.reload()
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Error al registrar venta'
      toast(msg, 'err')
    }
  }

  // 4. Eliminar venta del historial y restablecer inventario
  async function deleteSale(s: SaleRecord) {
    if (
      !confirm(
        `¿Deseas eliminar esta venta de ${s.quantity} unidad(es)? Se restablecerá la mercancía al inventario del colaborador.`
      )
    )
      return
    try {
      await run(supabase.from('collaborator_sales').delete().eq('id', s.id))

      if (s.product_id && s.collaborator_id) {
        const invItem = items.find(
          (it) => it.collaborator_id === s.collaborator_id && it.product_id === s.product_id
        )
        if (invItem) {
          await run(
            supabase
              .from('collaborator_inventory')
              .update({
                quantity: Number(invItem.quantity || 0) + Number(s.quantity || 0),
                total_sold: Math.max(0, Number(invItem.total_sold || 0) - Number(s.quantity || 0)),
                updated_at: new Date().toISOString(),
              })
              .eq('id', invItem.id)
          )
        }
      }

      toast('Venta eliminada y mercancía restablecida al inventario')
      data.reload()
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Error al eliminar venta'
      toast(msg, 'err')
    }
  }

  // 5. Registrar entrega / pago de comisiones
  async function handlePayout() {
    if (!activeCollab) return
    const amount = Number(modalPayout.amount) || 0
    if (amount <= 0) return toast('Ingresa un monto válido mayor a 0', 'err')

    try {
      await run(
        supabase.from('collaborator_payouts').insert({
          collaborator_id: activeCollab.id,
          amount,
          notes: modalPayout.note.trim() || null,
        })
      )

      // Registrar egreso operativo de comisiones en la empresa
      const targetStore = storeId || stores[0]?.id
      if (targetStore) {
        await createExpenseRecord({
          storeId: targetStore,
          companyId,
          concept: `Pago de comisiones: ${activeCollab.name}`,
          category: 'Sueldos / Comisiones',
          amount,
          paymentMethod: 'efectivo',
          beneficiary: activeCollab.name,
          notes: modalPayout.note.trim() || null,
        }).catch((e) => console.warn('Aviso registrando egreso de comisión:', e))
      }

      toast(`Pago de ${money(amount)} entregado a ${activeCollab.name} (egreso asentado)`)
      setModalPayout({ open: false, amount: '', note: '' })
      data.reload()
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Error al registrar pago'
      toast(msg, 'err')
    }
  }

  // 6. Eliminar registro de pago
  async function deletePayout(p: PayoutRecord) {
    if (!confirm(`¿Eliminar este registro de entrega de comisión de ${money(p.amount)}?`)) return
    try {
      await run(supabase.from('collaborator_payouts').delete().eq('id', p.id))
      toast('Registro de entrega eliminado')
      data.reload()
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Error al eliminar registro'
      toast(msg, 'err')
    }
  }

  // 7. Retirar perfume del inventario
  async function removeItem(itemId: string) {
    if (!confirm('¿Deseas retirar este perfume del inventario del colaborador? Las existencias restantes volverán al inventario de la tienda.')) return
    try {
      const itemToReturn = items.find((it) => it.id === itemId)
      const targetStore = storeId || stores[0]?.id
      if (itemToReturn && Number(itemToReturn.quantity) > 0 && targetStore) {
        // Devolver unidades a la tienda física
        await run(
          supabase.rpc('adjust_inventory', {
            p_product: itemToReturn.product_id,
            p_store: targetStore,
            p_delta: Number(itemToReturn.quantity),
            p_reason: 'adjustment',
            p_note: `Devolución de colaborador: ${activeCollab?.name || 'Afiliado'}`,
          }),
        )
      }
      await run(supabase.from('collaborator_inventory').delete().eq('id', itemId))
      toast('Perfume retirado y unidades devueltas al inventario de la tienda')
      data.reload()
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Error al retirar'
      toast(msg, 'err')
    }
  }

  return (
    <>
      <PageTitle
        title="Inventario por Colaborador"
        sub="Asignación con precios externos, comisiones y liquidación de pendientes"
        actions={
          <button
            type="button"
            className="btn-primary flex items-center gap-2"
            onClick={() =>
              setModalCollab({
                open: true,
                name: '',
                code: '',
                discount_percent: '10',
                commission_percent: '10',
                phone: '',
                notes: '',
              })
            }
          >
            <Plus size={16} /> Nuevo colaborador
          </button>
        }
      />

      {/* MÉTRICAS GLOBALES */}
      <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="card p-5">
          <div className="flex items-center gap-3 text-black/55">
            <Users size={18} />
            <span className="text-xs uppercase tracking-wider font-semibold">Colaboradores</span>
          </div>
          <p className="mt-2 text-2xl font-bold text-army-950 font-display">{collabs.length}</p>
        </div>
        <div className="card p-5">
          <div className="flex items-center gap-3 text-amber-700">
            <Boxes size={18} />
            <span className="text-xs uppercase tracking-wider font-semibold">Mercancía en la calle</span>
          </div>
          <p className="mt-2 text-2xl font-bold text-army-950 font-display">
            {totalStockInStreet} <span className="text-xs font-normal text-black/45">unidades</span>
          </p>
          <p className="text-xs text-black/45 mt-0.5">Valor asignado: {money(totalValueInStreet)}</p>
        </div>
        <div className="card p-5">
          <div className="flex items-center gap-3 text-red-700">
            <Clock size={18} />
            <span className="text-xs uppercase tracking-wider font-semibold">Comisiones por pagar (Global)</span>
          </div>
          <p className="mt-2 text-2xl font-bold text-red-800 font-display">{money(globalPendingCommission)}</p>
        </div>
      </div>

      {/* SOLICITUDES PENDIENTES DE AUTO-REGISTRO */}
      {pendingRegs.length > 0 && (
        <div className="card p-6 mb-6">
          <div className="flex items-center gap-2">
            <ClipboardList size={18} className="text-amber-700" />
            <h3 className="font-display text-lg font-bold text-army-950">
              Solicitudes pendientes de auto-registro
            </h3>
            <span className="rounded-full bg-amber-100 border border-amber-300 px-2 py-0.5 text-[11px] font-bold text-amber-900">
              {pendingRegs.length}
            </span>
          </div>
          <p className="text-xs text-black/55 mt-1 mb-4">
            Personas que se registraron desde el catálogo. El código se activa solo cuando su pedido
            de 2 piezas se marque como Entregado; también puedes aceptarlo antes con el botón Aceptar.
          </p>
          <div className="space-y-2">
            {pendingRegs.map((r) => {
              const linked = linkedOrderFor(r)
              return (
                <div
                  key={r.id}
                  className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-xl border border-black/5 bg-white/[0.03] p-3.5"
                >
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-sand-50 text-sm">{r.name}</p>
                    <p className="text-xs text-sand-200/70">
                      {r.phone} · {new Date(r.created_at).toLocaleDateString('es-DO')}
                    </p>
                    {linked && (
                      <p className="text-xs text-amber-300 mt-0.5">
                        Pedido #{linked.order_number} ·{' '}
                        {linked.status === 'delivered'
                          ? 'Entregado'
                          : linked.status === 'cancelled'
                          ? 'Cancelado'
                          : 'En curso'}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      className="btn-primary btn-sm"
                      disabled={regBusy}
                      onClick={() => void handleAcceptReg(r)}
                    >
                      Aceptar
                    </button>
                    <button
                      type="button"
                      className="btn-ghost btn-sm"
                      disabled={regBusy}
                      onClick={() => setConfirmRegDelete(r)}
                    >
                      Eliminar
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {data.loading && !data.data ? (
        <Loading error={data.error} />
      ) : collabs.length === 0 ? (
        <div className="card p-12 text-center">
          <UserCheck size={36} className="mx-auto text-black/30 mb-3" />
          <h3 className="font-display text-xl font-semibold text-army-950">Aún no tienes colaboradores</h3>
          <p className="text-sm text-black/55 mt-1 max-w-sm mx-auto">
            Crea un colaborador para asignarle inventario con precios externos y comisiones.
          </p>
          <button
            type="button"
            className="btn-primary mt-5 inline-flex items-center gap-2"
            onClick={() =>
              setModalCollab({
                open: true,
                name: '',
                code: '',
                discount_percent: '10',
                commission_percent: '10',
                phone: '',
                notes: '',
              })
            }
          >
            <Plus size={16} /> Crear primer colaborador
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[300px_1fr]">
          {/* LISTA DE COLABORADORES */}
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-black/40 px-1 mb-2">Colaboradores</p>
            {collabs.map((c) => {
              const isSelected = activeCollab?.id === c.id
              const cItems = items.filter((it) => it.collaborator_id === c.id)
              const count = cItems.reduce((acc, it) => acc + Number(it.quantity || 0), 0)
              const autoReg = activeRegByCollab.get(c.id)

              return (
                <div
                  key={c.id}
                  onClick={() => setSelectedId(c.id)}
                  className={`card cursor-pointer p-4 transition-all duration-200 ${
                    isSelected
                      ? 'border-emerald-500/40 bg-white/[0.08] ring-1 ring-emerald-500/30 shadow-lift'
                      : 'hover:bg-white/[0.04] opacity-85 hover:opacity-100'
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="font-semibold text-sand-50 text-sm">{c.name}</p>
                      {c.code && (
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 border border-emerald-500/25 px-1.5 py-0.5 text-[10px] font-mono font-bold text-emerald-300 mt-1">
                          🏷️ {c.code}
                        </span>
                      )}
                      {autoReg && (
                        <span className="inline-flex items-center gap-1 rounded bg-sky-500/15 border border-sky-500/25 px-1.5 py-0.5 text-[10px] font-bold text-sky-300 mt-1 ml-1">
                          Auto-registro{autoReg.order_number ? ` · Pedido #${autoReg.order_number}` : ''}
                        </span>
                      )}
                    </div>
                    <span className="rounded-full bg-white/10 border border-white/10 px-2 py-0.5 text-[11px] font-semibold text-sand-200">
                      {count} disp.
                    </span>
                  </div>
                  {c.phone && <p className="text-xs text-sand-200/70 mt-1">{c.phone}</p>}
                </div>
              )
            })}
          </div>

          {/* DETALLE Y GESTIÓN DEL COLABORADOR */}
          {activeCollab && (
            <div className="card p-6 space-y-6">
              {/* ENCABEZADO DEL COLABORADOR */}
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-black/5 pb-5">
                <div>
                  <div className="flex items-center gap-2.5">
                    <h2 className="font-display text-2xl font-bold text-army-950">{activeCollab.name}</h2>
                    <button
                      type="button"
                      onClick={() =>
                        setModalCollab({
                          open: true,
                          id: activeCollab.id,
                          name: activeCollab.name,
                          code: activeCollab.code || '',
                          discount_percent: String(activeCollab.discount_percent ?? '10'),
                          commission_percent: String(activeCollab.commission_percent ?? '10'),
                          phone: activeCollab.phone || '',
                          notes: activeCollab.notes || '',
                        })
                      }
                      className="p-1 text-black/40 hover:text-black rounded-lg transition"
                      title="Editar datos"
                    >
                      <Edit2 size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => requestDelete(activeCollab)}
                      className={`p-1 rounded-lg transition ${
                        isDeleteBlocked
                          ? 'text-black/30 hover:text-amber-600'
                          : 'text-black/40 hover:text-rose-600 hover:bg-rose-50'
                      }`}
                      title={isDeleteBlocked ? `Bloqueado: ${deleteBlockReason}` : 'Eliminar colaborador'}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 mt-1">
                    {activeCollab.code ? (
                      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 border border-emerald-300 px-2 py-0.5 text-xs font-mono font-bold text-emerald-900">
                        <Tag size={12} /> Código: {activeCollab.code} (Desc: {activeCollab.discount_percent ?? 0}% | Com: {activeCollab.commission_percent ?? 0}%)
                      </span>
                    ) : (
                      <span className="text-xs text-black/40 italic">Sin código asignado</span>
                    )}
                    {(() => {
                      const autoReg = activeRegByCollab.get(activeCollab.id)
                      return autoReg ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-sky-100 border border-sky-300 px-2 py-0.5 text-xs font-bold text-sky-900">
                          Auto-registro{autoReg.order_number ? ` · Pedido #${autoReg.order_number}` : ''} ·{' '}
                          {autoReg.activated_via === 'manual' ? 'Aceptado por admin' : 'Activado al entregar'}
                        </span>
                      ) : null
                    })()}
                    {activeCollab.phone && <span className="text-xs text-black/55">• {activeCollab.phone}</span>}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => requestDelete(activeCollab)}
                    className={`rounded-full border px-4 py-2 text-xs font-semibold shadow-sm backdrop-blur-xl transition active:scale-95 cursor-pointer inline-flex items-center gap-1.5 ${
                      isDeleteBlocked
                        ? 'border-amber-500/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
                        : 'border-rose-500/40 bg-rose-500/10 text-rose-200 hover:border-rose-500/60 hover:bg-rose-500/20 hover:text-white'
                    }`}
                    title={
                      isDeleteBlocked
                        ? `Bloqueado para eliminar: ${deleteBlockReason}`
                        : 'Eliminar colaborador'
                    }
                  >
                    <Trash2 size={14} className={isDeleteBlocked ? 'text-amber-400' : 'text-rose-400'} />
                    <span>
                      {isDeleteBlocked
                        ? `Eliminar (${assignedUnitsInHand > 0 ? `${assignedUnitsInHand} uds en calle` : 'Comisión pend.'})`
                        : 'Eliminar colaborador'}
                    </span>
                  </button>

                  <button
                    type="button"
                    className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs font-semibold text-emerald-200 shadow-sm backdrop-blur-xl transition hover:border-emerald-500/50 hover:bg-emerald-500/20 hover:text-white active:scale-95 cursor-pointer inline-flex items-center gap-1.5"
                    onClick={() => setModalPayout({ open: true, amount: String(collabPendingCommission), note: '' })}
                  >
                    <CreditCard size={14} className="text-emerald-400" />
                    <span>Entregar comisión</span>
                  </button>

                  <button
                    type="button"
                    className="btn-primary btn-sm inline-flex items-center gap-1.5 shadow-lift"
                    onClick={() =>
                      setModalAssign({
                        open: true,
                        productId: prods[0]?.id || '',
                        qty: '1',
                        price: String(prods[0]?.price || '0'),
                        commType: 'percent',
                        commVal: '15',
                      })
                    }
                  >
                    <PackagePlus size={14} /> <span>Asignar mercancía</span>
                  </button>
                </div>
              </div>

              {/* BALANCE FINANCIERO DEL COLABORADOR */}
              <div className="grid grid-cols-1 gap-3 rounded-2xl bg-white/[0.04] p-4 border border-white/10 sm:grid-cols-3">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-sand-200/75">Comisión Acumulada</span>
                  <p className="font-mono font-bold text-lg text-sand-50">{money(collabEarnedCommission)}</p>
                </div>
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">Comisión Entregada</span>
                  <p className="font-mono font-bold text-lg text-emerald-300">{money(collabPaidCommission)}</p>
                </div>
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-rose-400">Comisión Pendiente</span>
                  <p className="font-mono font-bold text-xl text-rose-300">{money(collabPendingCommission)}</p>
                </div>
              </div>

              {/* PESTAÑAS DE NAVEGACIÓN */}
              <div className="flex border-b border-white/10 gap-6 text-sm">
                <button
                  type="button"
                  onClick={() => setActiveTab('inventory')}
                  className={`pb-3 font-semibold transition ${
                    activeTab === 'inventory'
                      ? 'border-b-2 border-emerald-400 text-sand-50'
                      : 'text-sand-200/60 hover:text-sand-50'
                  }`}
                >
                  Mercancía en mano ({activeItems.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('history')}
                  className={`pb-3 font-semibold transition ${
                    activeTab === 'history'
                      ? 'border-b-2 border-emerald-400 text-sand-50'
                      : 'text-sand-200/60 hover:text-sand-50'
                  }`}
                >
                  Historial de ventas ({activeSales.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('commissions')}
                  className={`pb-3 font-semibold transition ${
                    activeTab === 'commissions'
                      ? 'border-b-2 border-emerald-400 text-sand-50'
                      : 'text-sand-200/60 hover:text-sand-50'
                  }`}
                >
                  Historial de pagos ({activePayouts.length})
                </button>
              </div>

              {/* CONTENIDO: MERCANCÍA EN MANO */}
              {activeTab === 'inventory' && (
                activeItems.length === 0 ? (
                  <div className="py-12 text-center text-black/40">
                    <Boxes size={32} className="mx-auto mb-2 opacity-50" />
                    <p className="text-sm font-medium">No tiene mercancía asignada actualmente.</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-black/10">
                          <th className={th}>Perfume</th>
                          <th className={`${th} text-center`}>En mano</th>
                          <th className={`${th} text-right`}>Precio venta</th>
                          <th className={`${th} text-right`}>Comisión fijada</th>
                          <th className={`${th} text-right`}>Subtotal</th>
                          <th className={`${th} text-center`}>Vendido</th>
                          <th className={`${th} text-right`}>Acción</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-black/5">
                        {activeItems.map((it) => {
                          const inStock = Number(it.quantity) > 0
                          const subtotal = Number(it.quantity) * Number(it.custom_price)

                          return (
                            <tr key={it.id} className="hover:bg-black/[0.02]">
                              <td className={td}>
                                <p className="font-semibold text-army-950">{it.products?.name}</p>
                                <p className="text-xs text-black/45">
                                  {it.products?.brand && `${it.products.brand} • `}
                                  {it.products?.sku && `SKU: ${it.products.sku}`}
                                </p>
                              </td>
                              <td className={`${td} text-center font-bold ${inStock ? 'text-army-900' : 'text-red-700'}`}>
                                {it.quantity}
                              </td>
                              <td className={`${td} text-right font-mono font-medium`}>
                                {money(it.custom_price)}
                              </td>
                              <td className={`${td} text-right font-mono text-emerald-800 font-semibold`}>
                                {money(it.commission_amount)}
                                <span className="block text-[10px] font-normal text-black/40">
                                  {it.commission_type === 'percent' ? `${it.commission_value}%` : 'Fija'}
                                </span>
                              </td>
                              <td className={`${td} text-right font-mono font-semibold text-army-950`}>
                                {money(subtotal)}
                              </td>
                              <td className={`${td} text-center`}>
                                <span className="rounded-full bg-black/5 px-2.5 py-0.5 text-xs font-semibold">
                                  {it.total_sold}
                                </span>
                              </td>
                              <td className={`${td} text-right`}>
                                <div className="flex items-center justify-end gap-2">
                                  <button
                                    type="button"
                                    disabled={!inStock}
                                    onClick={() => setModalSell({ open: true, item: it, qty: '1', note: '' })}
                                    className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-40 active:scale-95"
                                  >
                                    <CheckCircle2 size={13} /> Marcar vendido
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => removeItem(it.id)}
                                    className="p-1.5 text-black/30 hover:text-red-600 rounded-lg transition"
                                    title="Retirar perfume"
                                  >
                                    <Trash2 size={15} />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                )
              )}

              {/* CONTENIDO: HISTORIAL DE VENTAS */}
              {activeTab === 'history' && (
                activeSales.length === 0 ? (
                  <div className="py-12 text-center text-black/40">
                    <History size={32} className="mx-auto mb-2 opacity-50" />
                    <p className="text-sm font-medium">Aún no se han registrado ventas con este colaborador.</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-black/10">
                          <th className={th}>Fecha</th>
                          <th className={th}>Perfume</th>
                          <th className={`${th} text-center`}>Cant.</th>
                          <th className={`${th} text-right`}>Precio Venta</th>
                          <th className={`${th} text-right`}>Total Venta</th>
                          <th className={`${th} text-right`}>Comisión Generada</th>
                          <th className={th}>Nota / Referencia</th>
                          <th className={`${th} text-right`}>Acción</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-black/5">
                        {activeSales.map((s) => (
                          <tr key={s.id} className="hover:bg-black/[0.02]">
                            <td className={`${td} text-xs text-black/60`}>
                              {new Date(s.created_at).toLocaleDateString('es-DO', {
                                day: '2-digit',
                                month: 'short',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </td>
                            <td className={td}>
                              <p className="font-semibold text-army-950">{s.products?.name}</p>
                            </td>
                            <td className={`${td} text-center font-bold`}>{s.quantity}</td>
                            <td className={`${td} text-right font-mono`}>{money(s.unit_price)}</td>
                            <td className={`${td} text-right font-mono font-semibold`}>{money(s.total_amount)}</td>
                            <td className={`${td} text-right font-mono font-bold text-emerald-800`}>
                              +{money(s.total_commission)}
                            </td>
                            <td className={`${td} text-xs text-black/50 italic`}>{s.notes || '-'}</td>
                            <td className={`${td} text-right`}>
                              <button
                                type="button"
                                onClick={() => deleteSale(s)}
                                className="p-1.5 text-black/30 hover:text-red-600 rounded-lg transition"
                                title="Eliminar venta y restablecer inventario"
                              >
                                <Trash2 size={15} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              )}

              {/* CONTENIDO: HISTORIAL DE PAGOS / ENTREGAS */}
              {activeTab === 'commissions' && (
                activePayouts.length === 0 ? (
                  <div className="py-12 text-center text-black/40">
                    <CreditCard size={32} className="mx-auto mb-2 opacity-50" />
                    <p className="text-sm font-medium">No hay registros de pagos de comisiones entregados aún.</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-black/10">
                          <th className={th}>Fecha de entrega</th>
                          <th className={`${th} text-right`}>Monto entregado</th>
                          <th className={th}>Detalles / Referencia</th>
                          <th className={`${th} text-right`}>Acción</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-black/5">
                        {activePayouts.map((p) => (
                          <tr key={p.id} className="hover:bg-black/[0.02]">
                            <td className={`${td} text-xs text-black/60`}>
                              {new Date(p.created_at).toLocaleDateString('es-DO', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </td>
                            <td className={`${td} text-right font-mono font-bold text-emerald-800 text-base`}>
                              {money(p.amount)}
                            </td>
                            <td className={`${td} text-xs text-black/60`}>{p.notes || 'Liquidación de comisiones'}</td>
                            <td className={`${td} text-right`}>
                              <button
                                type="button"
                                onClick={() => deletePayout(p)}
                                className="p-1.5 text-black/30 hover:text-red-600 rounded-lg transition"
                                title="Eliminar entrega"
                              >
                                <Trash2 size={15} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              )}
            </div>
          )}
        </div>
      )}

      {/* MODAL CREAR / EDITAR COLABORADOR */}
      {modalCollab.open && (
        <Modal
          title={modalCollab.id ? 'Editar Colaborador' : 'Nuevo Colaborador'}
          onClose={() => setModalCollab((m) => ({ ...m, open: false }))}
          footer={
            <div className="flex items-center justify-between w-full">
              {modalCollab.id ? (
                <button
                  type="button"
                  className={`btn-sm font-semibold flex items-center gap-1.5 rounded-xl border transition cursor-pointer ${
                    isDeleteBlocked
                      ? 'border-amber-500/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
                      : 'border-rose-500/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25 hover:text-white active:scale-95'
                  }`}
                  onClick={() => {
                    const target = collabs.find((c) => c.id === modalCollab.id)
                    requestDelete(target)
                  }}
                  title={isDeleteBlocked ? `Bloqueado para eliminar: ${deleteBlockReason}` : 'Eliminar colaborador'}
                >
                  <Trash2 size={14} className={isDeleteBlocked ? 'text-amber-400' : 'text-rose-400'} />
                  <span>
                    {isDeleteBlocked
                      ? `Eliminar (${assignedUnitsInHand > 0 ? `${assignedUnitsInHand} uds en calle` : 'Comisión pend.'})`
                      : 'Eliminar colaborador'}
                  </span>
                </button>
              ) : (
                <div />
              )}
              <div className="flex items-center gap-3">
                <button type="button" className="btn-ghost btn-sm" onClick={() => setModalCollab((m) => ({ ...m, open: false }))}>
                  Cancelar
                </button>
                <button type="button" className="btn-primary btn-sm" onClick={saveCollaborator}>
                  Guardar colaborador
                </button>
              </div>
            </div>
          }
        >
          <div className="space-y-4">
            <Field label="Nombre del colaborador" hint="Ej: Carlos - Santiago, Laura Revendedora">
              <input
                className="field"
                value={modalCollab.name}
                onChange={(e) => setModalCollab((m) => ({ ...m, name: e.target.value }))}
                placeholder="Nombre o apodo"
                autoFocus
              />
            </Field>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Field label="Código único" hint="Ej: CARLOS10">
                <input
                  className="field uppercase font-mono tracking-wider"
                  value={modalCollab.code}
                  onChange={(e) => setModalCollab((m) => ({ ...m, code: e.target.value.toUpperCase() }))}
                  placeholder="CODIGO"
                />
              </Field>
              <Field label="Descuento cliente (%)" hint="% descuento en web">
                <input
                  type="number"
                  min="0"
                  max="100"
                  className="field font-mono"
                  value={modalCollab.discount_percent}
                  onChange={(e) => setModalCollab((m) => ({ ...m, discount_percent: e.target.value }))}
                />
              </Field>
              <Field label="Comisión colab. (%)" hint="% comisión que gana">
                <input
                  type="number"
                  min="0"
                  max="100"
                  className="field font-mono"
                  value={modalCollab.commission_percent}
                  onChange={(e) => setModalCollab((m) => ({ ...m, commission_percent: e.target.value }))}
                />
              </Field>
            </div>

            <Field label="Teléfono / WhatsApp (Opcional)">
              <input
                className="field"
                value={modalCollab.phone}
                onChange={(e) => setModalCollab((m) => ({ ...m, phone: e.target.value }))}
                placeholder="809-555-0000"
              />
            </Field>
            <Field label="Notas o condiciones del acuerdo (Opcional)">
              <textarea
                className="field min-h-[70px]"
                value={modalCollab.notes}
                onChange={(e) => setModalCollab((m) => ({ ...m, notes: e.target.value }))}
                placeholder="Detalles sobre el acuerdo, zona o condiciones..."
              />
            </Field>
          </div>
        </Modal>
      )}

      {/* MODAL ASIGNAR PRODUCTO CON PRECIO Y COMISIÓN */}
      {modalAssign.open && activeCollab && (
        <Modal
          title={`Asignar mercancía a ${activeCollab.name}`}
          onClose={() => setModalAssign((m) => ({ ...m, open: false }))}
          footer={
            <div className="flex items-center justify-center gap-3 w-full">
              <button type="button" className="btn-ghost btn-sm" onClick={() => setModalAssign((m) => ({ ...m, open: false }))}>
                Cancelar
              </button>
              <button type="button" className="btn-primary btn-sm" onClick={assignProduct}>
                Asignar al colaborador
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            <Field label="Selecciona el Perfume">
              <select
                className="field"
                value={modalAssign.productId}
                onChange={(e) => {
                  const id = e.target.value
                  const found = prods.find((p) => p.id === id)
                  setModalAssign((m) => ({ ...m, productId: id, price: String(found?.price || '0') }))
                }}
              >
                {prods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} {p.brand ? `(${p.brand})` : ''} - Regular: {money(p.price)}
                  </option>
                ))}
              </select>
            </Field>

            <div className="grid grid-cols-2 gap-4">
              <Field label="Cantidad a entregar" hint="Unidades físicas">
                <input
                  type="number"
                  min="1"
                  className="field"
                  value={modalAssign.qty}
                  onChange={(e) => setModalAssign((m) => ({ ...m, qty: e.target.value }))}
                />
              </Field>
              <Field label="Precio venta asignado (RD$)" hint="Precio para este colaborador">
                <input
                  type="number"
                  min="0"
                  step="1"
                  className="field font-mono"
                  value={modalAssign.price}
                  onChange={(e) => setModalAssign((m) => ({ ...m, price: e.target.value }))}
                />
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <Field label="Tipo de comisión">
                <select
                  className="field"
                  value={modalAssign.commType}
                  onChange={(e) =>
                    setModalAssign((m) => ({
                      ...m,
                      commType: e.target.value as 'percent' | 'fixed',
                      commVal: e.target.value === 'percent' ? '15' : '300',
                    }))
                  }
                >
                  <option value="percent">Porcentaje (%)</option>
                  <option value="fixed">Monto fijo (RD$)</option>
                </select>
              </Field>
              <Field
                label={modalAssign.commType === 'percent' ? 'Porcentaje (%)' : 'Monto fijo (RD$)'}
                hint="Ganancia por unidad"
              >
                <input
                  type="number"
                  min="0"
                  step="1"
                  className="field font-mono"
                  value={modalAssign.commVal}
                  onChange={(e) => setModalAssign((m) => ({ ...m, commVal: e.target.value }))}
                />
              </Field>
            </div>

            <div className="rounded-xl bg-army-50 p-3.5 border border-army-200/50 text-xs space-y-1">
              <div className="flex justify-between text-army-950">
                <span>Comisión estimada por unidad:</span>
                <span className="font-bold font-mono">
                  {money(
                    modalAssign.commType === 'percent'
                      ? Math.round((Number(modalAssign.price || 0) * Number(modalAssign.commVal || 0)) / 100)
                      : Number(modalAssign.commVal || 0)
                  )}
                </span>
              </div>
              <div className="flex justify-between text-army-900/70">
                <span>Tu ingreso neto por unidad:</span>
                <span className="font-mono">
                  {money(
                    Number(modalAssign.price || 0) -
                      (modalAssign.commType === 'percent'
                        ? Math.round((Number(modalAssign.price || 0) * Number(modalAssign.commVal || 0)) / 100)
                        : Number(modalAssign.commVal || 0))
                  )}
                </span>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* MODAL MARCAR VENTA */}
      {modalSell.open && modalSell.item && activeCollab && (
        <Modal
          title={`Marcar venta: ${modalSell.item.products?.name}`}
          onClose={() => setModalSell({ open: false, qty: '1', note: '' })}
          footer={
            <div className="flex items-center justify-center gap-3 w-full">
              <button
                type="button"
                className="btn-ghost btn-sm"
                onClick={() => setModalSell({ open: false, qty: '1', note: '' })}
              >
                Cancelar
              </button>
              <button type="button" className="btn-primary btn-sm" onClick={confirmSell}>
                Confirmar venta
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            <Field label="Cantidad vendida" hint={`Disponible en mano: ${modalSell.item.quantity}`}>
              <input
                type="number"
                min="1"
                max={modalSell.item.quantity}
                className="field"
                value={modalSell.qty}
                onChange={(e) => setModalSell((m) => ({ ...m, qty: e.target.value }))}
                autoFocus
              />
            </Field>

            <Field label="Nota o referencia (Opcional)" hint="Ej: Cliente de Instagram, pagó en efectivo...">
              <input
                className="field"
                value={modalSell.note}
                onChange={(e) => setModalSell((m) => ({ ...m, note: e.target.value }))}
                placeholder="Detalles de la venta..."
              />
            </Field>

            <div className="rounded-xl bg-sand-50/80 p-3.5 border border-black/5 text-xs space-y-1.5">
              <div className="flex justify-between text-black/70">
                <span>Total cobrado al cliente:</span>
                <span className="font-bold font-mono text-army-950">
                  {money(Number(modalSell.qty || 0) * Number(modalSell.item.custom_price || 0))}
                </span>
              </div>
              <div className="flex justify-between text-emerald-800">
                <span>Comisión para {activeCollab.name}:</span>
                <span className="font-bold font-mono">
                  +{money(Number(modalSell.qty || 0) * Number(modalSell.item.commission_amount || 0))}
                </span>
              </div>
              <div className="flex justify-between text-army-900 border-t border-black/5 pt-1.5 font-semibold">
                <span>Tu neto a recibir:</span>
                <span className="font-mono">
                  {money(
                    Number(modalSell.qty || 0) *
                      (Number(modalSell.item.custom_price || 0) - Number(modalSell.item.commission_amount || 0))
                  )}
                </span>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* MODAL CONFIRMAR ELIMINACIÓN DE COLABORADOR */}
      {confirmDelete.open && confirmDelete.collab && (
        <Modal
          title="Confirmar eliminación"
          onClose={() => !deleting && setConfirmDelete({ open: false, collab: null })}
          footer={
            <div className="flex items-center justify-end gap-3 w-full">
              <button
                type="button"
                className="btn-ghost btn-sm"
                onClick={() => setConfirmDelete({ open: false, collab: null })}
                disabled={deleting}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn-danger btn-sm font-bold shadow-lift cursor-pointer flex items-center gap-1.5"
                onClick={handleConfirmDelete}
                disabled={deleting}
              >
                <Trash2 size={14} />
                {deleting ? 'Eliminando…' : 'Eliminar colaborador'}
              </button>
            </div>
          }
        >
          <div className="space-y-3">
            <p className="text-sm text-sand-200">
              ¿Eliminar este colaborador? Esta acción no se puede deshacer.
            </p>
            <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3.5 text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-sand-50 text-sm">{confirmDelete.collab.name}</span>
                {confirmDelete.collab.code && (
                  <span className="font-mono text-emerald-400 font-bold bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                    🏷️ {confirmDelete.collab.code}
                  </span>
                )}
              </div>
              <p className="text-sand-200/60 pt-1 border-t border-white/5">
                Mercancía asignada en mano: <strong className="text-sand-50">0 unidades</strong> • Comisiones pendientes: <strong className="text-sand-50">RD$0</strong>
              </p>
            </div>
          </div>
        </Modal>
      )}

      {/* MODAL CONFIRMAR ELIMINACIÓN DE SOLICITUD DE AUTO-REGISTRO */}
      {confirmRegDelete && (
        <Modal
          title="Eliminar solicitud"
          onClose={() => !regBusy && setConfirmRegDelete(null)}
          footer={
            <div className="flex items-center justify-end gap-3 w-full">
              <button
                type="button"
                className="btn-ghost btn-sm"
                onClick={() => setConfirmRegDelete(null)}
                disabled={regBusy}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn-danger btn-sm font-bold shadow-lift cursor-pointer flex items-center gap-1.5"
                onClick={handleConfirmRegDelete}
                disabled={regBusy}
              >
                <Trash2 size={14} />
                {regBusy ? 'Eliminando…' : 'Eliminar solicitud'}
              </button>
            </div>
          }
        >
          <div className="space-y-3">
            <p className="text-sm text-sand-200">
              ¿Eliminar esta solicitud de auto-registro? La persona no recibirá código y tendrá que
              registrarse de nuevo.
            </p>
            <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3.5 text-xs space-y-1.5">
              <span className="font-semibold text-sand-50 text-sm">{confirmRegDelete.name}</span>
              <p className="text-sand-200/60">{confirmRegDelete.phone}</p>
            </div>
          </div>
        </Modal>
      )}

      {/* MODAL REGISTRAR ENTREGA DE COMISIÓN */}
      {modalPayout.open && activeCollab && (
        <Modal
          title={`Entregar comisión a ${activeCollab.name}`}
          onClose={() => setModalPayout({ open: false, amount: '', note: '' })}
          footer={
            <div className="flex items-center justify-center gap-3 w-full">
              <button
                type="button"
                className="btn-ghost btn-sm"
                onClick={() => setModalPayout({ open: false, amount: '', note: '' })}
              >
                Cancelar
              </button>
              <button type="button" className="btn-primary btn-sm" onClick={handlePayout}>
                Registrar entrega
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            <div className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900 border border-amber-200">
              Comisión pendiente calculada: <strong>{money(collabPendingCommission)}</strong>
            </div>

            <Field label="Monto a entregar (RD$)">
              <input
                type="number"
                min="1"
                step="1"
                className="field font-mono text-base"
                value={modalPayout.amount}
                onChange={(e) => setModalPayout((m) => ({ ...m, amount: e.target.value }))}
                autoFocus
              />
            </Field>

            <Field label="Nota / Comprobante (Opcional)" hint="Ej: Transferencia Banreservas, Efectivo...">
              <input
                className="field"
                value={modalPayout.note}
                onChange={(e) => setModalPayout((m) => ({ ...m, note: e.target.value }))}
                placeholder="Referencia de pago..."
              />
            </Field>
          </div>
        </Modal>
      )}
    </>
  )
}
