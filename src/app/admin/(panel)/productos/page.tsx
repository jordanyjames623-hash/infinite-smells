
'use client'

import { useMemo, useState } from 'react'
import { ImageOff, Plus, Search, Trash2 } from 'lucide-react'
import { useAdmin } from '@/components/admin/AdminContext'
import { Badge, Field, Loading, Modal, PageTitle, th, td } from '@/components/admin/ui'
import { errMsg, one, rows, run, useLoad } from '@/components/admin/hooks'
import { money, slugify } from '@/lib/format'
import type { Category, Product } from '@/lib/types'

interface Editing {
  notes: string
  id?: string
  name: string
  brand: string
  sku: string
  slug: string
  description: string
  category_id: string
  price: string
  cost: string
  active: boolean
  featured: boolean
  image_url: string
  initialStock: string
  file: File | null
  preview: string
}

const blank = (): Editing => ({
    notes: '',
  name: '',
  brand: '',
  sku: '',
  slug: '',
  description: '',
  category_id: '',
  price: '',
  cost: '',
  active: true,
  featured: false,
  image_url: '',
  initialStock: '',
  file: null,
  preview: '',
})

export default function ProductosPage() {
  const { supabase, isManager, isAdmin, storeId, toast } = useAdmin()
  const [q, setQ] = useState('')
  const [edit, setEdit] = useState<Editing | null>(null)
  const [busy, setBusy] = useState(false)

  const data = useLoad(async () => {
    const products = await rows<Product>(supabase.from('products').select('*').order('name'))
    const categories = await rows<Category>(supabase.from('categories').select('*').order('sort_order'))
    const costs = isManager ? await rows<{ product_id: string; unit_cost: number }>(supabase.from('product_costs').select('*')) : []
    const inv = storeId
      ? await rows<{ product_id: string; quantity: number }>(supabase.from('inventory').select('product_id,quantity').eq('store_id', storeId))
      : []
    return { products, categories, costs, inv }
  }, [storeId, isManager])

  const costOf = useMemo(() => new Map((data.data?.costs ?? []).map((c) => [c.product_id, Number(c.unit_cost)])), [data.data])
  const stockOf = useMemo(() => new Map((data.data?.inv ?? []).map((i) => [i.product_id, i.quantity])), [data.data])
  const catName = (id: string | null) => data.data?.categories.find((c) => c.id === id)?.name ?? '—'

  const list = (data.data?.products ?? []).filter((p) => {
    const t = q.trim().toLowerCase()
    return !t || [p.name, p.brand ?? '', p.sku].some((s) => s.toLowerCase().includes(t))
  })

  function open(p?: Product) {
    if (!isManager) return
    if (!p) return setEdit(blank())
    setEdit({
      id: p.id,
      notes: p.notes ?? '',
      name: p.name,
      brand: p.brand ?? '',
      sku: p.sku,
      slug: p.slug,
      description: p.description ?? '',
      category_id: p.category_id ?? '',
      price: String(p.price),
      cost: costOf.has(p.id) ? String(costOf.get(p.id)) : '',
      active: p.active,
      featured: p.featured,
      image_url: p.image_url ?? '',
      initialStock: '',
      file: null,
      preview: p.image_url ?? '',
    })
  }

  function set<K extends keyof Editing>(k: K, v: Editing[K]) {
    setEdit((e) => (e ? { ...e, [k]: v } : e))
  }

  async function save() {
    if (!edit) return
    if (!edit.name.trim()) return toast('Escribe el nombre del producto', 'err')
    if (edit.price === '' || Number(edit.price) < 0) return toast('Escribe un precio válido', 'err')
    setBusy(true)
    try {
      const payload = {
        name: edit.name.trim(),
        brand: edit.brand.trim() || null,
        sku: edit.sku.trim() || slugify(edit.name).toUpperCase(),
        slug: edit.slug.trim() || slugify(edit.name),
        description: edit.description.trim() || null,
      notes: edit.notes.trim() || null,
        category_id: edit.category_id || null,
        price: Number(edit.price),
        active: edit.active,
        featured: edit.featured,
      }
      let id = edit.id
      if (id) await run(supabase.from('products').update(payload).eq('id', id))
      else id = (await one<{ id: string }>(supabase.from('products').insert(payload).select('id').single())).id

      if (edit.file && id) {
        const ext = (edit.file.name.split('.').pop() || 'jpg').toLowerCase()
        const path = `${id}/${Date.now()}.${ext}`
        const up = await supabase.storage.from('product-images').upload(path, edit.file, { contentType: edit.file.type, upsert: true })
        if (up.error) throw new Error(up.error.message)
        const { data: pub } = supabase.storage.from('product-images').getPublicUrl(path)
        await run(supabase.from('products').update({ image_url: pub.publicUrl }).eq('id', id))
      }
      if (isManager && edit.cost !== '' && id) {
        await run(supabase.from('product_costs').upsert({ product_id: id, unit_cost: Number(edit.cost) }))
      }
      if (!edit.id && Number(edit.initialStock) > 0 && storeId && id) {
        await run(
          supabase.rpc('adjust_inventory', {
            p_product: id,
            p_store: storeId,
            p_delta: Math.round(Number(edit.initialStock)),
            p_reason: 'restock',
            p_note: 'Existencia inicial',
          }),
        )
      }
      toast('Producto guardado')
      setEdit(null)
      data.reload()
    } catch (e) {
      toast(errMsg(e), 'err')
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!edit?.id || !isAdmin) return
    if (!window.confirm('¿Eliminar este producto? Los pedidos anteriores se conservan. Para ocultarlo sin borrarlo, desactívalo.')) return
    try {
      await run(supabase.from('products').delete().eq('id', edit.id))
      toast('Producto eliminado')
      setEdit(null)
      data.reload()
    } catch (e) {
      toast(errMsg(e), 'err')
    }
  }

  return (
    <>
      <PageTitle
        title="Productos"
        sub="Los cambios se reflejan en el catálogo público"
        actions={
          isManager && (
            <button type="button" className="btn-primary btn-sm" onClick={() => open()}>
              <Plus size={15} /> Nuevo producto
            </button>
          )
        }
      />

      <div className="relative mb-4 max-w-md">
        <Search size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-black/35" />
        <input className="field !pl-10" placeholder="Buscar producto, marca o SKU…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      {data.loading && !data.data ? (
        <Loading error={data.error} />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-black/5">
                <th className={th}>Producto</th>
                <th className={th}>Categoría</th>
                <th className={`${th} text-right`}>Precio</th>
                {isManager && <th className={`${th} text-right`}>Costo</th>}
                <th className={`${th} text-right`}>Existencia</th>
                <th className={th}>Estado</th>
              </tr>
            </thead>
            <tbody>
              {list.map((p) => {
                const stock = stockOf.get(p.id) ?? 0
                return (
                  <tr
                    key={p.id}
                    onClick={() => open(p)}
                    className={`border-b border-white/[0.05] last:border-0 ${isManager ? 'cursor-pointer hover:bg-white/[0.02] transition' : ''}`}
                  >
                    <td className={td}>
                      <div className="flex items-center gap-3">
                        <div className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-xl bg-sand-100 text-army-700/40">
                          {p.image_url ? <img src={p.image_url} alt="" className="h-full w-full object-cover" /> : <ImageOff size={18} />}
                        </div>
                        <div>
                          <p className="font-medium">{p.name}</p>
                          <p className="text-xs text-black/45">
                            {p.brand ? `${p.brand} · ` : ''}
                            {p.sku}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className={td}>{catName(p.category_id)}</td>
                    <td className={`${td} text-right tabular-nums`}>{money(p.price)}</td>
                    {isManager && <td className={`${td} text-right tabular-nums text-black/55`}>{costOf.has(p.id) ? money(costOf.get(p.id)) : '—'}</td>}
                    <td className={`${td} text-right tabular-nums`}>
                      <Badge tone={stock === 0 ? 'red' : stock <= 3 ? 'amber' : 'green'}>{stock}</Badge>
                    </td>
                    <td className={td}>
                      <div className="flex gap-1">
                        <Badge tone={p.active ? 'green' : 'gray'}>{p.active ? 'Activo' : 'Oculto'}</Badge>
                        {p.featured && <Badge tone="blue">Destacado</Badge>}
                      </div>
                    </td>
                  </tr>
                )
              })}
              {list.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-black/40">
                    No hay productos
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {edit && (
        <Modal
          title={edit.id ? 'Editar producto' : 'Nuevo producto'}
          onClose={() => setEdit(null)}
          wide
          footer={
            <>
              {edit.id && isAdmin && (
                <button type="button" className="btn-danger btn-sm mr-auto" onClick={remove}>
                  <Trash2 size={14} /> Eliminar
                </button>
              )}
              <button type="button" className="btn-ghost btn-sm" onClick={() => setEdit(null)}>
                Cancelar
              </button>
              <button type="button" className="btn-primary btn-sm" disabled={busy} onClick={save}>
                {busy ? 'Guardando…' : 'Guardar'}
              </button>
            </>
          }
        >
          <div className="grid gap-4 sm:grid-cols-[150px_1fr]">
            <div>
              <div className="grid aspect-[4/5] place-items-center overflow-hidden rounded-2xl bg-sand-100 text-army-700/40">
                {edit.preview ? <img src={edit.preview} alt="" className="h-full w-full object-cover" /> : <ImageOff size={28} />}
              </div>
              <label className="btn-ghost btn-sm mt-2 w-full cursor-pointer">
                Cambiar foto
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (f) setEdit((x) => (x ? { ...x, file: f, preview: URL.createObjectURL(f) } : x))
                  }}
                />
              </label>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nombre" className="sm:col-span-2">
                <input
                  className="field"
                  value={edit.name}
                  onChange={(e) => {
                    const v = e.target.value
                    setEdit((x) => (x ? { ...x, name: v, slug: x.id || x.slug !== slugify(x.name) ? x.slug : slugify(v) } : x))
                  }}
                />
              </Field>
              <Field label="Marca">
                <input className="field" value={edit.brand} onChange={(e) => set('brand', e.target.value)} />
              </Field>
              <Field label="Categoría">
                <select className="field" value={edit.category_id} onChange={(e) => set('category_id', e.target.value)}>
                  <option value="">Sin categoría</option>
                  {(data.data?.categories ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Precio de venta (RD$)">
                <input className="field" type="number" min="0" step="0.01" inputMode="decimal" value={edit.price} onChange={(e) => set('price', e.target.value)} />
              </Field>
              <Field label="Costo (RD$)" hint="Solo lo ven administradores y gerentes">
                <input className="field" type="number" min="0" step="0.01" inputMode="decimal" value={edit.cost} onChange={(e) => set('cost', e.target.value)} />
              </Field>
              <Field label="SKU">
                <input className="field" value={edit.sku} onChange={(e) => set('sku', e.target.value)} placeholder="Automático si lo dejas vacío" />
              </Field>
              <Field label="Enlace (slug)">
                <input className="field" value={edit.slug} onChange={(e) => set('slug', slugify(e.target.value))} />
              </Field>
              {!edit.id && (
                <Field label="Existencia inicial" hint="En el punto de venta seleccionado arriba" className="sm:col-span-2">
                  <input className="field" type="number" min="0" step="1" inputMode="numeric" value={edit.initialStock} onChange={(e) => set('initialStock', e.target.value)} />
                </Field>
              )}
              <Field label="Descripción" className="sm:col-span-2">
            <textarea className="field" rows={3} value={edit.description} onChange={(e) => set('description', e.target.value)} />
          </Field>
                    <Field label="Notas del perfume (Opcional)" className="sm:col-span-2">
            <textarea
              className="field"
              rows={2}
              placeholder="Ej: Salida: Bergamota, Manzana | Corazón: Jazmín | Fondo: Ámbar, Vainilla"
              value={edit.notes}
              onChange={(e) => set("notes", e.target.value)}
            />
          </Field>
<label className="flex items-center gap-2 text-sm">
                <input type="checkbox" className="h-4 w-4 accent-army-700" checked={edit.active} onChange={(e) => set('active', e.target.checked)} />
                Visible en el catálogo
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" className="h-4 w-4 accent-army-700" checked={edit.featured} onChange={(e) => set('featured', e.target.checked)} />
                Producto destacado
              </label>
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}
