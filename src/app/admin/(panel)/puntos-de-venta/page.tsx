export const dynamic = 'force-dynamic'

'use client'

import { useState } from 'react'
import { Plus } from 'lucide-react'
import { useAdmin } from '@/components/admin/AdminContext'
import { Badge, Field, Modal, PageTitle, th, td } from '@/components/admin/ui'
import { errMsg, run } from '@/components/admin/hooks'
import { slugify } from '@/lib/format'
import type { Store } from '@/lib/types'

interface Editing {
  id?: string
  name: string
  slug: string
  is_online: boolean
  active: boolean
}

export default function PuntosDeVentaPage() {
  const { supabase, stores, reloadStores, toast } = useAdmin()
  const [edit, setEdit] = useState<Editing | null>(null)
  const [busy, setBusy] = useState(false)

  function open(s?: Store) {
    setEdit(s ? { id: s.id, name: s.name, slug: s.slug, is_online: s.is_online, active: s.active } : { name: '', slug: '', is_online: false, active: true })
  }

  async function save() {
    if (!edit) return
    if (!edit.name.trim()) return toast('Escribe el nombre', 'err')
    setBusy(true)
    try {
      const payload = { name: edit.name.trim(), slug: edit.slug.trim() || slugify(edit.name), is_online: edit.is_online, active: edit.active }
      if (edit.id) await run(supabase.from('stores').update(payload).eq('id', edit.id))
      else await run(supabase.from('stores').insert(payload))
      toast('Punto de venta guardado')
      setEdit(null)
      reloadStores()
    } catch (e) {
      const m = errMsg(e)
      toast(m.includes('stores_single_online') ? 'Solo un punto de venta puede ser el "Online". Desmarca el otro primero.' : m, 'err')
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
            </tr>
          </thead>
          <tbody>
            {stores.map((s) => (
              <tr key={s.id} onClick={() => open(s)} className="cursor-pointer border-b border-black/5 last:border-0 hover:bg-white/70">
                <td className={`${td} font-medium`}>{s.name}</td>
                <td className={`${td} font-mono text-xs text-black/50`}>{s.slug}</td>
                <td className={td}>{s.is_online ? <Badge tone="blue">Online (catálogo)</Badge> : <Badge>Físico</Badge>}</td>
                <td className={td}>
                  <Badge tone={s.active ? 'green' : 'gray'}>{s.active ? 'Activo' : 'Inactivo'}</Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {edit && (
        <Modal
          title={edit.id ? 'Editar punto de venta' : 'Nuevo punto de venta'}
          onClose={() => setEdit(null)}
          footer={
            <>
              <button type="button" className="btn-ghost btn-sm" onClick={() => setEdit(null)}>
                Cancelar
              </button>
              <button type="button" className="btn-primary btn-sm" disabled={busy} onClick={save}>
                Guardar
              </button>
            </>
          }
        >
          <div className="space-y-4">
            <Field label="Nombre">
              <input className="field" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value, slug: edit.id ? edit.slug : slugify(e.target.value) })} placeholder="Ej. Sucursal 1" />
            </Field>
            <Field label="Identificador">
              <input className="field" value={edit.slug} onChange={(e) => setEdit({ ...edit, slug: slugify(e.target.value) })} />
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="h-4 w-4 accent-army-700" checked={edit.is_online} onChange={(e) => setEdit({ ...edit, is_online: e.target.checked })} />
              Es el punto “Online” (recibe los pedidos del catálogo y define la disponibilidad pública)
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="h-4 w-4 accent-army-700" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} />
              Activo
            </label>
          </div>
        </Modal>
      )}
    </>
  )
}
