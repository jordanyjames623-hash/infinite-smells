'use client'

import { useState } from 'react'
import { useAdmin } from '@/components/admin/AdminContext'
import { Field, Loading, Modal, PageTitle, td, th } from '@/components/admin/ui'
import { rows, run, useLoad } from '@/components/admin/hooks'
import { money } from '@/lib/format'
import {
  Boxes,
  CheckCircle2,
  DollarSign,
  Edit2,
  PackagePlus,
  Plus,
  Trash2,
  UserCheck,
  Users,
  History,
  CreditCard,
  Clock
} from 'lucide-react'

interface Collaborator {
  id: string
  name: string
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

export default function ColaboradoresPage() {
  const { supabase, toast } = useAdmin()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<'inventory' | 'history' | 'commissions'>('inventory')

  // Modales
  const [modalCollab, setModalCollab] = useState<{ open: boolean; id?: string; name: string; phone: string; notes: string }>({
    open: false,
    name: '',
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
  const [modalSell, setModalSell] = useState<{ open: boolean; item?: CollabItem; qty: string; note: string }>({
    open: false,
    qty: '1',
    note: '',
  })
  const [modalPayout, setModalPayout] = useState<{ open: boolean; amount: string; note: string }>({
    open: false,
    amount: '',
    note: '',
  })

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
    return { collabs, items, prods, sales, payouts }
  }, [])

  const collabs = data.data?.collabs ?? []
  const items = data.data?.items ?? []
  const prods = data.data?.prods ?? []
  const sales = data.data?.sales ?? []
  const payouts = data.data?.payouts ?? []

  const activeCollab = collabs.find((c) => c.id === (selectedId ?? collabs[0]?.id))
  const activeItems = items.filter((it) => it.collaborator_id === activeCollab?.id)
  const activeSales = sales.filter((s) => s.collaborator_id === activeCollab?.id)
  const activePayouts = payouts.filter((p) => p.collaborator_id === activeCollab?.id)

  // Cálculos financieros del colaborador seleccionado
  const collabEarnedCommission = activeSales.reduce((acc, s) => acc + Number(s.total_commission || 0), 0)
  const collabPaidCommission = activePayouts.reduce((acc, p) => acc + Number(p.amount || 0), 0)
  const collabPendingCommission = Math.max(0, collabEarnedCommission - collabPaidCommission)

  // Métricas globales
  const totalStockInStreet = items.reduce((acc, it) => acc + Number(it.quantity || 0), 0)
  const totalValueInStreet = items.reduce((acc, it) => acc + Number(it.quantity || 0) * Number(it.custom_price || 0), 0)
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
      if (modalCollab.id) {
        await run(
          supabase.from('collaborators').update({
            name: modalCollab.name.trim(),
            phone: modalCollab.phone.trim() || null,
            notes: modalCollab.notes.trim() || null,
          }).eq('id', modalCollab.id)
        )
        toast('Colaborador actualizado')
      } else {
        const { data: newC, error } = await supabase.from('collaborators').insert({
          name: modalCollab.name.trim(),
          phone: modalCollab.phone.trim() || null,
          notes: modalCollab.notes.trim() || null,
        }).select().single()
        if (error) throw error
        toast('Colaborador creado con éxito')
        if (newC) setSelectedId(newC.id)
      }
      setModalCollab({ open: false, name: '', phone: '', notes: '' })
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

    // Calcular monto exacto de comisión unitaria en pesos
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
      // Registrar en historial de ventas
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

      // Actualizar stock en mano del colaborador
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

  // 4. Registrar entrega / pago de comisiones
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
      toast(`Pago de ${money(amount)} entregado a ${activeCollab.name}`)
      setModalPayout({ open: false, amount: '', note: '' })
      data.reload()
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Error al registrar pago'
      toast(msg, 'err')
    }
  }

  async function removeItem(itemId: string) {
    if (!confirm('¿Deseas retirar este perfume del inventario del colaborador?')) return
    try {
      await run(supabase.from('collaborator_inventory').delete().eq('id', itemId))
      toast('Perfume retirado')
      data.reload()
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Error al retirar'
      toast(msg, 'err')
    }
  }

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


  return (
    <>
      <PageTitle
        title="Inventario por Colaborador"
        sub="Asignación con precios externos, comisiones y liquidación de pendientes"
        actions={
          <button
            type="button"
            className="btn-primary flex items-center gap-2"
            onClick={() => setModalCollab({ open: true, name: '', phone: '', notes: '' })}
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
            onClick={() => setModalCollab({ open: true, name: '', phone: '', notes: '' })}
          >
            <Plus size={16} /> Crear primer colaborador
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[280px_1fr]">
          {/* LISTA DE COLABORADORES */}
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-black/40 px-1 mb-2">Colaboradores</p>
            {collabs.map((c) => {
              const isSelected = activeCollab?.id === c.id
              const cItems = items.filter((it) => it.collaborator_id === c.id)
              const count = cItems.reduce((acc, it) => acc + Number(it.quantity || 0), 0)

              return (
                <div
                  key={c.id}
                  onClick={() => setSelectedId(c.id)}
                  className={`card cursor-pointer p-4 transition-all duration-200 ${
                    isSelected
                      ? 'border-army-800/40 bg-white ring-2 ring-army-800/10 shadow-md'
                      : 'hover:bg-white/80 opacity-80 hover:opacity-100'
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="font-semibold text-army-950 text-sm">{c.name}</p>
                      {c.phone && <p className="text-xs text-black/50 mt-0.5">{c.phone}</p>}
                    </div>
                    <span className="rounded-full bg-army-100 px-2 py-0.5 text-[11px] font-semibold text-army-800">
                      {count} disp.
                    </span>
                  </div>
                  {c.notes && <p className="text-xs text-black/60 mt-2 line-clamp-1 italic">{c.notes}</p>}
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
                          phone: activeCollab.phone || '',
                          notes: activeCollab.notes || '',
                        })
                      }
                      className="p-1 text-black/40 hover:text-black rounded-lg transition"
                      title="Editar datos"
                    >
                      <Edit2 size={14} />
                    </button>
                  </div>
                  <p className="text-xs text-black/55 mt-0.5">
                    {activeCollab.phone ? `Contacto: ${activeCollab.phone}` : 'Sin teléfono'}{' '}
                    {activeCollab.notes && `• ${activeCollab.notes}`}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 shadow-sm transition hover:bg-emerald-100 active:scale-95"
                    onClick={() => setModalPayout({ open: true, amount: String(collabPendingCommission), note: '' })}
                  >
                    <CreditCard size={15} /> Entregar comisión
                  </button>

                  <button
                    type="button"
                    className="btn-primary flex items-center gap-2"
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
                    <PackagePlus size={16} /> Asignar mercancía
                  </button>
                </div>
              </div>

              {/* BALANCE FINANCIERO DEL COLABORADOR */}
              <div className="grid grid-cols-1 gap-3 rounded-2xl bg-sand-50/60 p-4 border border-black/5 sm:grid-cols-3">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-black/45">Comisión Acumulada</span>
                  <p className="font-mono font-bold text-lg text-black/80">{money(collabEarnedCommission)}</p>
                </div>
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">Comisión Entregada</span>
                  <p className="font-mono font-bold text-lg text-emerald-800">{money(collabPaidCommission)}</p>
                </div>
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-red-700">Comisión Pendiente</span>
                  <p className="font-mono font-bold text-xl text-red-800">{money(collabPendingCommission)}</p>
                </div>
              </div>

              {/* PESTAÑAS DE NAVEGACIÓN */}
              <div className="flex border-b border-black/10 gap-6 text-sm">
                <button
                  type="button"
                  onClick={() => setActiveTab('inventory')}
                  className={`pb-3 font-semibold transition ${
                    activeTab === 'inventory'
                      ? 'border-b-2 border-army-900 text-army-950'
                      : 'text-black/45 hover:text-black'
                  }`}
                >
                  Mercancía en mano ({activeItems.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('history')}
                  className={`pb-3 font-semibold transition ${
                    activeTab === 'history'
                      ? 'border-b-2 border-army-900 text-army-950'
                      : 'text-black/45 hover:text-black'
                  }`}
                >
                  Historial de ventas ({activeSales.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('commissions')}
                  className={`pb-3 font-semibold transition ${
                    activeTab === 'commissions'
                      ? 'border-b-2 border-army-900 text-army-950'
                      : 'text-black/45 hover:text-black'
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
                          <th className={th}>Nota / Referencia</th>\n                    <th className={`${th} text-right`}>Acción</th>\n                  </tr>\n                </thead>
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
                            <td className={`${td} text-xs text-black/50 italic`}>{s.notes || '-'}</td>\n                      <td className={`${td} text-right`}>\n                        <button\n                          type="button"\n                          onClick={() => deleteSale(s)}\n                          className="p-1.5 text-black/30 hover:text-red-600 rounded-lg transition"\n                          title="Eliminar venta y restablecer mercancía"\n                        >\n                          <Trash2 size={15} />\n                        </button>\n                      </td>\n                    </tr>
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
                          <th className={th}>Detalles / Referencia</th>\n                    <th className={`${th} text-right`}>Acción</th>\n                  </tr>\n                </thead>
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
                            <td className={`${td} text-xs text-black/60`}>{p.notes || 'Liquidación de comisiones'}</td>\n                      <td className={`${td} text-right`}>\n                        <button\n                          type="button"\n                          onClick={() => deletePayout(p)}\n                          className="p-1.5 text-black/30 hover:text-red-600 rounded-lg transition"\n                          title="Eliminar registro de pago"\n                        >\n                          <Trash2 size={15} />\n                        </button>\n                      </td>\n                    </tr>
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
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-ghost btn-sm" onClick={() => setModalCollab((m) => ({ ...m, open: false }))}>
                Cancelar
              </button>
              <button type="button" className="btn-primary btn-sm" onClick={saveCollaborator}>
                Guardar colaborador
              </button>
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
                className="field min-h-[80px]"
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
            <div className="flex justify-end gap-2">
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

            {/* CONFIGURACIÓN DE COMISIÓN (% O FIJA) */}
            <div className="rounded-2xl border border-black/5 bg-sand-50/70 p-4 space-y-3">
              <span className="text-xs font-bold uppercase tracking-wider text-black/60 block">
                Comisión del Colaborador
              </span>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Tipo de comisión">
                  <select
                    className="field"
                    value={modalAssign.commType}
                    onChange={(e) =>
                      setModalAssign((m) => ({ ...m, commType: e.target.value as 'percent' | 'fixed' }))
                    }
                  >
                    <option value="percent">Porcentaje (%)</option>
                    <option value="fixed">Monto Fijo (RD$)</option>
                  </select>
                </Field>
                <Field
                  label={modalAssign.commType === 'percent' ? 'Porcentaje (%)' : 'Monto Fijo (RD$)'}
                  hint={modalAssign.commType === 'percent' ? 'Ej: 15 para 15%' : 'Ej: 300 pesos'}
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

              <div className="border-t border-black/5 pt-2 flex justify-between items-center text-xs">
                <span className="text-black/50">Comisión calculada por perfume:</span>
                <span className="font-mono font-bold text-emerald-800">
                  {money(
                    modalAssign.commType === 'percent'
                      ? Math.round(((Number(modalAssign.price) || 0) * (Number(modalAssign.commVal) || 0)) / 100)
                      : Number(modalAssign.commVal) || 0
                  )}{' '}
                  / unidad
                </span>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* MODAL MARCAR VENDIDO */}
      {modalSell.open && modalSell.item && (
        <Modal
          title={`Registrar venta - ${modalSell.item.products?.name}`}
          onClose={() => setModalSell({ open: false, qty: '1', note: '' })}
          footer={
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-ghost btn-sm" onClick={() => setModalSell({ open: false, qty: '1', note: '' })}>
                Cancelar
              </button>
              <button type="button" className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-md transition hover:bg-emerald-700" onClick={confirmSell}>
                <CheckCircle2 size={15} /> Confirmar venta
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            <div className="rounded-2xl bg-emerald-50/60 p-4 border border-emerald-200/60">
              <p className="text-xs text-emerald-900 font-medium">Colaborador: {activeCollab?.name}</p>
              <p className="text-sm font-bold text-emerald-950 mt-1">{modalSell.item.products?.name}</p>
              <div className="flex justify-between items-center mt-2 text-xs text-emerald-800">
                <span>Disponible: <strong>{modalSell.item.quantity} unidades</strong></span>
                <span>Comisión: <strong className="font-mono">{money(modalSell.item.commission_amount)} / ud</strong></span>
              </div>
            </div>

            <Field label="¿Cuántas unidades vendió el colaborador?">
              <input
                type="number"
                min="1"
                max={modalSell.item.quantity}
                className="field text-lg font-bold"
                value={modalSell.qty}
                onChange={(e) => setModalSell((m) => ({ ...m, qty: e.target.value }))}
                autoFocus
              />
            </Field>

            <Field label="Nota / Referencia de la venta (Opcional)" hint="Ej: Cliente María, Pago en efectivo">
              <input
                className="field"
                placeholder="Detalle o referencia..."
                value={modalSell.note}
                onChange={(e) => setModalSell((m) => ({ ...m, note: e.target.value }))}
              />
            </Field>

            <div className="rounded-xl bg-black/5 p-3 text-xs space-y-1">
              <div className="flex justify-between items-center">
                <span className="text-black/60">Venta total generada:</span>
                <span className="font-mono font-bold text-army-950">
                  {money((Number(modalSell.qty) || 0) * Number(modalSell.item.custom_price))}
                </span>
              </div>
              <div className="flex justify-between items-center text-emerald-800 font-semibold">
                <span>Comisión ganada por el colaborador:</span>
                <span className="font-mono">
                  +{money((Number(modalSell.qty) || 0) * Number(modalSell.item.commission_amount))}
                </span>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* MODAL ENTREGAR / PAGAR COMISIÓN */}
      {modalPayout.open && activeCollab && (
        <Modal
          title={`Registrar entrega de comisión a ${activeCollab.name}`}
          onClose={() => setModalPayout({ open: false, amount: '', note: '' })}
          footer={
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-ghost btn-sm" onClick={() => setModalPayout({ open: false, amount: '', note: '' })}>
                Cancelar
              </button>
              <button type="button" className="btn-primary btn-sm" onClick={handlePayout}>
                Registrar pago
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            <div className="rounded-2xl bg-amber-50/70 p-4 border border-amber-200/60">
              <span className="text-xs text-amber-900 font-semibold uppercase tracking-wider block">
                Comisión Pendiente Actual
              </span>
              <p className="font-mono text-2xl font-bold text-amber-950 mt-1">
                {money(collabPendingCommission)}
              </p>
              <p className="text-xs text-amber-800 mt-1">
                Puedes liquidar el monto completo o registrar un pago parcial.
              </p>
            </div>

            <Field label="Monto entregado / pagado (RD$)">
              <input
                type="number"
                min="1"
                step="1"
                className="field text-lg font-bold font-mono"
                value={modalPayout.amount}
                onChange={(e) => setModalPayout((m) => ({ ...m, amount: e.target.value }))}
                placeholder="RD$ 0"
                autoFocus
              />
            </Field>

            <Field label="Nota / Comprobante (Opcional)" hint="Ej: Transferencia Popular, Efectivo en mano">
              <input
                className="field"
                placeholder="Detalles de la entrega..."
                value={modalPayout.note}
                onChange={(e) => setModalPayout((m) => ({ ...m, note: e.target.value }))}
              />
            </Field>
          </div>
        </Modal>
      )}
    </>
  )
}
