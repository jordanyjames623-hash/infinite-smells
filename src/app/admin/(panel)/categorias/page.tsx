'use client'

import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { useAdmin } from '@/components/admin/AdminContext'
import { Badge, Field, Loading, Modal, PageTitle, th, td } from '@/components/admin/ui'
import { errMsg, rows, run, useLoad } from '@/components/admin/hooks'
import { slugify } from '@/lib/format'
import { registrarAuditoria } from '@/lib/audit'
import { deleteCategoryAction, createCategoryAction } from '@/actions/categories'
import type { Category } from '@/lib/types'

interface Editing {
  id?: string
  name: string
  slug: string
  sort_order: string
  active: boolean
}

export default function CategoriasPage() {
  const { supabase, isAdmin, toast, companyId } = useAdmin()
  const [edit, setEdit] = useState<Editing | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const data = useLoad(() => {
    let q = supabase.from('categories').select('*').order('sort_order')
    if (companyId) {
      // Hotfix Etapa 2: NULL legacy = empresa principal (espejo de venta/page.tsx).
      if (companyId === 'c0000000-0000-0000-0000-000000000001') q = q.or(`company_id.eq.${companyId},company_id.is.null`)
      else q = q.eq('company_id', companyId)
    }
    return rows<Category>(q)
  }, [companyId])

  function open(c?: Category) {
    setEdit(c ? { id: c.id, name: c.name, slug: c.slug, sort_order: String(c.sort_order), active: c.active } : { name: '', slug: '', sort_order: String((data.data?.length ?? 0) + 1), active: true })
  }

  async function save() {
    if (!edit) return
    if (!edit.name.trim()) return toast('Escribe el nombre', 'err')
    setBusy(true)
    try {
      const payload = { company_id: companyId, name: edit.name.trim(), slug: edit.slug.trim() || slugify(edit.name), sort_order: Number(edit.sort_order) || 0, active: edit.active }
      let catId = edit.id
      if (catId) {
        await run(supabase.from('categories').update(payload).eq('id', catId))
      } else {
        // Hotfix Etapa 2: la creación va por Server Action (admin); el
        // INSERT de navegador daba 42501 y el error nunca se leía (éxito falso).
        const createRes = await createCategoryAction({
          companyId,
          name: payload.name,
          slug: payload.slug,
          sort_order: payload.sort_order,
          active: payload.active,
        })
        if (!createRes.ok) {
          toast(createRes.error || 'Error al crear categoría', 'err')
          return
        }
        catId = createRes.id
      }
      if (edit.id) {
        await registrarAuditoria({
          companyId,
          modulo: 'categorias',
          accion: 'UPDATE',
          registro_id: catId,
          detalle: { id: catId, nombre: payload.name, slug: payload.slug },
        })
      } else {
        await registrarAuditoria({
          companyId,
          modulo: 'categorias',
          accion: 'CREATE',
          registro_id: catId,
          detalle: { id: catId, nombre: payload.name, slug: payload.slug },
        })
      }
      toast('Categoría guardada')
      setEdit(null)
      data.reload()
    } catch (e) {
      toast(errMsg(e), 'err')
    } finally {
      setBusy(false)
    }
  }

  async function handleConfirmDelete() {
    if (!edit?.id) return
    const targetCat = { id: edit.id, name: edit.name, slug: edit.slug }
    setBusy(true)
    try {
      // C-03: el borrado va por Server Action guardada (admin + empresa del registro).
      const delRes = await deleteCategoryAction(targetCat.id)
      if (!delRes.success) {
        toast(delRes.error || 'Error al eliminar categoría', 'err')
        setConfirmDelete(false)
        return
      }
      await registrarAuditoria({
        companyId,
        modulo: 'categorias',
        accion: 'DELETE',
        registro_id: targetCat.id,
        detalle: { id: targetCat.id, nombre: targetCat.name, slug: targetCat.slug },
      })
      toast('Categoría eliminada')
      setConfirmDelete(false)
      setEdit(null)
      data.reload()
    } catch (e: any) {
      toast(errMsg(e), 'err')
      setConfirmDelete(false)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageTitle
        title="Categorías"
        sub="Se muestran como filtros y colecciones en el catálogo"
        actions={
          <button type="button" className="btn-primary btn-sm" onClick={() => open()}>
            <Plus size={15} /> Nueva categoría
          </button>
        }
      />
      {data.loading && !data.data ? (
        <Loading error={data.error} />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-black/5">
                <th className={th}>Orden</th>
                <th className={th}>Nombre</th>
                <th className={th}>Identificador</th>
                <th className={th}>Estado</th>
              </tr>
            </thead>
            <tbody>
              {(data.data ?? []).map((c) => (
                <tr key={c.id} onClick={() => open(c)} className="cursor-pointer border-b border-white/[0.05] last:border-0 hover:bg-white/[0.02] transition">
                  <td className={`${td} tabular-nums`}>{c.sort_order}</td>
                  <td className={`${td} font-medium`}>{c.name}</td>
                  <td className={`${td} font-mono text-xs text-black/50`}>{c.slug}</td>
                  <td className={td}>
                    <Badge tone={c.active ? 'green' : 'gray'}>{c.active ? 'Visible' : 'Oculta'}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {edit && (
        <Modal
          title={edit.id ? 'Editar categoría' : 'Nueva categoría'}
          onClose={() => setEdit(null)}
          footer={
            <>
              {edit.id && (
                <button
                  type="button"
                  className="btn-danger btn-sm mr-auto"
                  onClick={() => setConfirmDelete(true)}
                  disabled={busy}
                >
                  <Trash2 size={14} /> Eliminar
                </button>
              )}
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
              <input className="field" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value, slug: edit.id ? edit.slug : slugify(e.target.value) })} />
            </Field>
            <Field label="Identificador (enlace)">
              <input className="field" value={edit.slug} onChange={(e) => setEdit({ ...edit, slug: slugify(e.target.value) })} />
            </Field>
            <Field label="Orden">
              <input className="field" type="number" value={edit.sort_order} onChange={(e) => setEdit({ ...edit, sort_order: e.target.value })} />
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="h-4 w-4 accent-army-700" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} />
              Visible en el catálogo
            </label>
          </div>
        </Modal>
      )}

      {/* Modal de confirmación para eliminar categoría */}
      {confirmDelete && (
        <Modal
          title="Confirmar eliminación"
          onClose={() => !busy && setConfirmDelete(false)}
          footer={
            <>
              <button
                type="button"
                className="btn-ghost btn-sm"
                onClick={() => setConfirmDelete(false)}
                disabled={busy}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn-danger btn-sm font-bold shadow-lift"
                disabled={busy}
                onClick={handleConfirmDelete}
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
    </>
  )
}
