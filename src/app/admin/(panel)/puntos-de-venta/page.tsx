'use client'

import { useState } from 'react'
import { Plus, Trash2, Edit2, AlertTriangle } from 'lucide-react'
import { useAdmin } from '@/components/admin/AdminContext'
import { Badge, Field, Modal, PageTitle, th, td } from '@/components/admin/ui'
import { errMsg, run } from '@/components/admin/hooks'
import { slugify } from '@/lib/format'
import type { Store } from '@/lib/types'
import { deleteStoreAction } from '@/actions/stores'

interface Editing {
  id?: string
  name: string
  slug: string
  is_online: boolean
  active: boolean
}

export default function PuntosDeVentaPage() {
  const { supabase, stores, reloadStores, toast, companyId } = useAdmin()
  const [edit, setEdit] = useState<Editing | null>(null)
  const [busy, setBusy] = useState(false)
  const [deletingStore, setDeletingStore] = useState<Store | null>(null)
  const [reassignTargetId, setReassignTargetId] = useState<string>('')
  const [deleteErrorMessage, setDeleteErrorMessage] = useState<string>('')
  const [ordersConflict, setOrdersConflict] = useState<boolean>(false)

  function open(s?: Store) {
    setEdit(
      s
        ? { id: s.id, name: s.name, slug: s.slug, is_online: s.is_online, active: s.active }
        : { name: '', slug: '', is_online: false, active: true }
    )
  }

  async function save() {
    if (!edit) return
    if (!edit.name.trim()) return toast('Escribe el nombre', 'err')
    setBusy(true)
    try {
      const payload = {
        company_id: companyId,
        name: edit.name.trim(),
        slug: edit.slug.trim() || slugify(edit.name),
        is_online: edit.is_online,
        active: edit.active,
      }
      if (edit.id) await run(supabase.from('stores').update(payload).eq('id', edit.id))
      else await run(supabase.from('stores').insert(payload))
      toast('Punto de venta guardado')
      setEdit(null)
      reloadStores()
    } catch (e) {
      const m = errMsg(e)
      toast(
        m.includes('stores_single_online')
          ? 'Solo un punto de venta puede ser el "Online". Desmarca el otro primero.'
          : m,
        'err'
      )
    } finally {
      setBusy(false)
    }
  }

  function startDelete(s: Store, e?: React.MouseEvent) {
    if (e) e.stopPropagation()
    setDeletingStore(s)
    setDeleteErrorMessage('')
    setOrdersConflict(false)
    const otherStores = stores.filter((st) => st.id !== s.id)
    setReassignTargetId(otherStores[0]?.id || '')
  }

  async function confirmDelete(forceReassign = false) {
    if (!deletingStore) return
    setBusy(true)
    setDeleteErrorMessage('')
    try {
      const res = await deleteStoreAction(deletingStore.id, {
        forceReassignToStoreId: forceReassign && reassignTargetId ? reassignTargetId : undefined,
      })

      if (!res.success) {
        if (res.hasOrders) {
          setOrdersConflict(true)
          setDeleteErrorMessage(res.error || 'Esta sucursal tiene pedidos asociados.')
        } else {
          toast(res.error || 'No se pudo eliminar el punto de venta', 'err')
          setDeleteErrorMessage(res.error || '')
        }
        return
      }

      toast('Punto de venta eliminado con éxito')
      setDeletingStore(null)
      if (edit?.id === deletingStore.id) setEdit(null)
      reloadStores()
    } catch (e: any) {
      toast(e.message || 'Error al eliminar', 'err')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageTitle
        title="Puntos de venta"
        sub="Cada venta y pedido queda asociado a un punto de venta. El punto “Online” recibe los pedidos del catálogo."
        actions={
          <button type="button" className="btn-primary btn-sm" onClick={() => open()}>
            <Plus size={15} /> Nuevo punto de venta
          </button>
        }
      />
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-black/5">
              <th className={th}>Nombre</th>
              <th className={th}>Identificador</th>
              <th className={th}>Tipo</th>
              <th className={th}>Estado</th>
              <th className={`${th} text-right`}>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {stores.map((s) => (
              <tr
                key={s.id}
                onClick={() => open(s)}
                className="cursor-pointer border-b border-white/[0.05] last:border-0 hover:bg-white/[0.02] transition"
              >
                <td className={`${td} font-medium`}>{s.name}</td>
                <td className={`${td} font-mono text-xs text-sand-200/50`}>{s.slug}</td>
                <td className={td}>
                  {s.is_online ? <Badge tone="blue">Online (catálogo)</Badge> : <Badge>Físico</Badge>}
                </td>
                <td className={td}>
                  <Badge tone={s.active ? 'green' : 'gray'}>{s.active ? 'Activo' : 'Inactivo'}</Badge>
                </td>
                <td className={`${td} text-right`}>
                  <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => open(s)}
                      className="p-1.5 rounded-lg text-sand-200/60 hover:text-sand-50 hover:bg-white/10 transition"
                      title="Editar sucursal"
                    >
                      <Edit2 size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => startDelete(s, e)}
                      className="p-1.5 rounded-lg text-rose-400/80 hover:text-rose-300 hover:bg-rose-500/10 transition"
                      title="Eliminar sucursal"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* MODAL DE EDICIÓN / CREACIÓN */}
      {edit && (
        <Modal
          title={edit.id ? 'Editar punto de venta' : 'Nuevo punto de venta'}
          onClose={() => setEdit(null)}
          footer={
            <div className="flex w-full items-center justify-between">
              {edit.id ? (
                <button
                  type="button"
                  className="text-xs font-semibold text-rose-400 hover:text-rose-300 transition flex items-center gap-1 cursor-pointer"
                  onClick={() => {
                    const st = stores.find((s) => s.id === edit.id)
                    if (st) startDelete(st)
                  }}
                >
                  <Trash2 size={14} /> Eliminar sucursal
                </button>
              ) : (
                <div />
              )}
              <div className="flex items-center gap-2">
                <button type="button" className="btn-ghost btn-sm" onClick={() => setEdit(null)}>
                  Cancelar
                </button>
                <button type="button" className="btn-primary btn-sm" disabled={busy} onClick={save}>
                  Guardar
                </button>
              </div>
            </div>
          }
        >
          <div className="space-y-4">
            <Field label="Nombre">
              <input
                className="field"
                value={edit.name}
                onChange={(e) =>
                  setEdit({
                    ...edit,
                    name: e.target.value,
                    slug: edit.id ? edit.slug : slugify(e.target.value),
                  })
                }
                placeholder="Ej. Sucursal 1"
              />
            </Field>
            <Field label="Identificador">
              <input
                className="field"
                value={edit.slug}
                onChange={(e) => setEdit({ ...edit, slug: slugify(e.target.value) })}
              />
            </Field>
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                className="h-4 w-4 accent-army-700"
                checked={edit.is_online}
                onChange={(e) => setEdit({ ...edit, is_online: e.target.checked })}
              />
              Es el punto “Online” (recibe los pedidos del catálogo y define la disponibilidad pública)
            </label>
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                className="h-4 w-4 accent-army-700"
                checked={edit.active}
                onChange={(e) => setEdit({ ...edit, active: e.target.checked })}
              />
              Activo
            </label>
          </div>
        </Modal>
      )}

      {/* MODAL DE CONFIRMACIÓN DE ELIMINACIÓN */}
      {deletingStore && (
        <Modal
          title={`¿Eliminar punto de venta?`}
          onClose={() => setDeletingStore(null)}
          footer={
            <div className="flex w-full items-center justify-end gap-2">
              <button
                type="button"
                className="btn-ghost btn-sm"
                onClick={() => setDeletingStore(null)}
                disabled={busy}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="rounded-2xl bg-rose-600 hover:bg-rose-500 text-white font-bold px-4 py-2 text-xs shadow-lift transition active:scale-95 disabled:opacity-50 cursor-pointer flex items-center gap-1.5"
                disabled={busy}
                onClick={() => confirmDelete(ordersConflict)}
              >
                <Trash2 size={14} />
                <span>{ordersConflict ? 'Reasignar y Eliminar' : 'Eliminar definitivamente'}</span>
              </button>
            </div>
          }
        >
          <div className="space-y-4 text-xs">
            <div className="flex items-start gap-3 rounded-2xl border border-rose-500/30 bg-rose-950/20 p-4 text-rose-200">
              <AlertTriangle size={20} className="shrink-0 text-rose-400 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold text-sm text-sand-50">
                  Estás a punto de eliminar: <strong className="text-white">{deletingStore.name}</strong> ({deletingStore.slug})
                </p>
                <p className="text-sand-200/70 leading-relaxed">
                  Esta acción desvinculará este punto de venta y su configuración. Esta operación es permanente.
                </p>
              </div>
            </div>

            {deleteErrorMessage && (
              <div className="rounded-2xl border border-amber-500/30 bg-amber-950/20 p-3.5 text-amber-200 space-y-2">
                <p className="font-medium">{deleteErrorMessage}</p>
                {ordersConflict && (
                  <div className="space-y-2 pt-2 border-t border-amber-500/20">
                    <label className="block text-[11px] font-semibold text-sand-200/80">
                      Selecciona a qué sucursal reasignar el historial de ventas:
                    </label>
                    <select
                      className="field !py-2 text-xs w-full bg-black/50"
                      value={reassignTargetId}
                      onChange={(e) => setReassignTargetId(e.target.value)}
                    >
                      {stores
                        .filter((st) => st.id !== deletingStore.id)
                        .map((st) => (
                          <option key={st.id} value={st.id}>
                            {st.name} ({st.is_online ? 'Online' : 'Físico'})
                          </option>
                        ))}
                    </select>
                  </div>
                )}
              </div>
            )}
          </div>
        </Modal>
      )}
    </>
  )
}
