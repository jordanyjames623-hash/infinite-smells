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
  Users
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
  total_sold: number
  products: {
    id: string
    name: string
    brand: string | null
    sku: string | null
    price: number
  }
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

  const [modalCollab, setModalCollab] = useState<{ open: boolean; id?: string; name: string; phone: string; notes: string }>({
    open: false,
    name: '',
    phone: '',
    notes: '',
  })
  const [modalAssign, setModalAssign] = useState<{ open: boolean; productId: string; qty: string; price: string }>({
    open: false,
    productId: '',
    qty: '1',
    price: '0',
  })
  const [modalSell, setModalSell] = useState<{ open: boolean; item?: CollabItem; qty: string }>({
    open: false,
    qty: '1',
  })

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
    return { collabs, items, prods }
  }, [])

  const collabs = data.data?.collabs ?? []
  const items = data.data?.items ?? []
  const prods = data.data?.prods ?? []

  const activeCollab = collabs.find((c) => c.id === (selectedId ?? collabs[0]?.id))
  const activeItems = items.filter((it) => it.collaborator_id === activeCollab?.id)

  const totalStockInStreet = items.reduce((acc, it) => acc + Number(it.quantity || 0), 0)
  const totalValueInStreet = items.reduce((acc, it) => acc + Number(it.quantity || 0) * Number(it.custom_price || 0), 0)
  const totalRevenueSold = items.reduce((acc, it) => acc + Number(it.total_sold || 0) * Number(it.custom_price || 0), 0)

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

  async function assignProduct() {
    if (!activeCollab) return
    if (!modalAssign.productId) return toast('Selecciona un perfume', 'err')
    const qty = Number(modalAssign.qty) || 0
    const price = Number(modalAssign.price) || 0
    if (qty <= 0) return toast('La cantidad debe ser mayor a 0', 'err')

    try {
      const existing = activeItems.find((it) => it.product_id === modalAssign.productId)
      if (existing) {
        await run(
          supabase.from('collaborator_inventory').update({
            quantity: Number(existing.quantity) + qty,
            custom_price: price,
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
          })
        )
      }
      toast('Mercancía asignada correctamente')
      setModalAssign({ open: false, productId: '', qty: '1', price: '0' })
      data.reload()
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Error al asignar producto'
      toast(msg, 'err')
    }
  }

  async function confirmSell() {
    if (!modalSell.item) return
    const soldQty = Number(modalSell.qty) || 0
    const currentQty = Number(modalSell.item.quantity) || 0

    if (soldQty <= 0) return toast('Ingresa una cantidad válida', 'err')
    if (soldQty > currentQty) return toast(`Solo tiene ${currentQty} disponible(s) en mano`, 'err')

    try {
      await run(
        supabase.from('collaborator_inventory').update({
          quantity: currentQty - soldQty,
          total_sold: Number(modalSell.item.total_sold || 0) + soldQty,
          updated_at: new Date().toISOString(),
        }).eq('id', modalSell.item.id)
      )
      toast(`Venta registrada: ${soldQty} unidad(es) vendida(s)`)
      setModalSell({ open: false, qty: '1' })
      data.reload()
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Error al registrar venta'
      toast(msg, 'err')
    }
  }

  async function removeItem(itemId: string) {
    if (!confirm('¿Deseas remover este perfume del inventario del colaborador?')) return
    try {
      await run(supabase.from('collaborator_inventory').delete().eq('id', itemId))
      toast('Perfume retirado del colaborador')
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
        sub="Gestión de mercancía en consignación, precios pactados y liquidación de ventas"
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
            <span className="text-xs uppercase tracking-wider font-semibold">Piezas en la calle</span>
          </div>
          <p className="mt-2 text-2xl font-bold text-army-950 font-display">
            {totalStockInStreet} <span className="text-xs font-normal text-black/45">unidades</span>
          </p>
          <p className="text-xs text-black/45 mt-0.5">Valor asignado: {money(totalValueInStreet)}</p>
        </div>
        <div className="card p-5">
          <div className="flex items-center gap-3 text-emerald-700">
            <DollarSign size={18} />
            <span className="text-xs uppercase tracking-wider font-semibold">Total vendido</span>
          </div>
          <p className="mt-2 text-2xl font-bold text-emerald-800 font-display">{money(totalRevenueSold)}</p>
        </div>
      </div>

      {data.loading && !data.data ? (
        <Loading error={data.error} />
      ) : collabs.length === 0 ? (
        <div className="card p-12 text-center">
          <UserCheck size={36} className="mx-auto text-black/30 mb-3" />
          <h3 className="font-display text-xl font-semibold text-army-950">Aún no tienes colaboradores</h3>
          <p className="text-sm text-black/55 mt-1 max-w-sm mx-auto">
            Crea un colaborador para asignarle inventario secundario con precios externos personalizados.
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

          {activeCollab && (
            <div className="card p-6 space-y-6">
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

                <button
                  type="button"
                  className="btn-primary flex items-center gap-2 self-start sm:self-auto"
                  onClick={() => setModalAssign({ open: true, productId: prods[0]?.id || '', qty: '1', price: String(prods[0]?.price || '0') })}
                >
                  <PackagePlus size={16} /> Asignar mercancía
                </button>
              </div>

              {activeItems.length === 0 ? (
                <div className="py-12 text-center text-black/40">
                  <Boxes size={32} className="mx-auto mb-2 opacity-50" />
                  <p className="text-sm font-medium">Este colaborador no tiene mercancía asignada actualmente.</p>
                  <p className="text-xs mt-1">Haz clic en &ldquo;Asignar mercancía&rdquo; para entregarle perfumes.</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-black/10">
                        <th className={th}>Perfume</th>
                        <th className={`${th} text-center`}>En mano</th>
                        <th className={`${th} text-right`}>Precio asignado</th>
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
                            <td className={`${td} text-right font-mono font-medium text-black/80`}>
                              {money(it.custom_price)}
                            </td>
                            <td className={`${td} text-right font-mono font-semibold text-army-950`}>
                              {money(subtotal)}
                            </td>
                            <td className={`${td} text-center`}>
                              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                                {it.total_sold}
                              </span>
                            </td>
                            <td className={`${td} text-right`}>
                              <div className="flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  disabled={!inStock}
                                  onClick={() => setModalSell({ open: true, item: it, qty: '1' })}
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
              )}
            </div>
          )}
        </div>
      )}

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
            <Field label="Notas o condiciones del acuerdo (Opcional)" hint="Ej: Comisión del 15%, liquidación semanal">
              <textarea
                className="field min-h-[80px]"
                value={modalCollab.notes}
                onChange={(e) => setModalCollab((m) => ({ ...m, notes: e.target.value }))}
                placeholder="Detalles sobre el acuerdo o ubicación..."
              />
            </Field>
          </div>
        </Modal>
      )}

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
              <Field label="Precio externo asignado (RD$)" hint="Precio para este colaborador">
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
            <p className="text-xs text-black/50">
              Valor asignado de esta entrega:{' '}
              <strong className="font-mono text-army-950">
                {money((Number(modalAssign.qty) || 0) * (Number(modalAssign.price) || 0))}
              </strong>
            </p>
          </div>
        </Modal>
      )}

      {modalSell.open && modalSell.item && (
        <Modal
          title={`Registrar venta - ${modalSell.item.products?.name}`}
          onClose={() => setModalSell({ open: false, qty: '1' })}
          footer={
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-ghost btn-sm" onClick={() => setModalSell({ open: false, qty: '1' })}>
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
                <span>En su poder: <strong>{modalSell.item.quantity} unidades</strong></span>
                <span>Precio fijado: <strong className="font-mono">{money(modalSell.item.custom_price)}</strong></span>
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

            <div className="rounded-xl bg-black/5 p-3 text-xs flex justify-between items-center">
              <span className="text-black/60">Total a liquidar por esta venta:</span>
              <span className="font-mono font-bold text-base text-army-950">
                {money((Number(modalSell.qty) || 0) * Number(modalSell.item.custom_price))}
              </span>
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}
