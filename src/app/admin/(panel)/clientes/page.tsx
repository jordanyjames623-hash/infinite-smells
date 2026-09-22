export const dynamic = 'force-dynamic'

'use client'

import { useState } from 'react'
import { Plus, Search, Wand2 } from 'lucide-react'
import { useAdmin } from '@/components/admin/AdminContext'
import { Badge, Field, Loading, Modal, PageTitle, statusTone, th, td } from '@/components/admin/ui'
import { errMsg, one, rows, run, useLoad } from '@/components/admin/hooks'
import { fmtDate, money } from '@/lib/format'
import { STATUS_LABEL, type Customer, type CustomerCode, type OrderStatus } from '@/lib/types'

interface CodeRow {
  id?: string
  code: string
  percent: string
  fixed: string
  active: boolean
  expires: string
}

interface Editing {
  id?: string
  name: string
  phone: string
  notes: string
  active: boolean
  codes: CodeRow[]
}

interface CustomerWithCodes extends Customer {
  customer_codes?: CustomerCode[]
}

interface Stats {
  customer_id: string
  orders_count: number
  total_spent: number
  discounts_used: number
}

interface HistOrder {
  id: string
  order_number: number
  total: number
  discount_amount: number
  status: OrderStatus
  created_at: string
}

const CODE_RE = /^[A-Za-z0-9-]{3,24}$/

export default function ClientesPage() {
  const { supabase, isManager, toast } = useAdmin()
  const [q, setQ] = useState('')
  const [edit, setEdit] = useState<Editing | null>(null)
  const [busy, setBusy] = useState(false)

  const data = useLoad(async () => {
    const customers = await rows<CustomerWithCodes>(supabase.from('customers').select('*, customer_codes(*)').order('name'))
    const stats = await rows<Stats>(supabase.from('customer_stats').select('*'))
    return { customers, stats }
  }, [])

  const hist = useLoad(
    async () =>
      edit?.id
        ? rows<HistOrder>(
            supabase
              .from('orders')
              .select('id,order_number,total,discount_amount,status,created_at')
              .eq('customer_id', edit.id)
              .order('created_at', { ascending: false })
              .limit(10),
          )
        : [],
    [edit?.id],
  )

  const stat = (id: string) => (data.data?.stats ?? []).find((s) => s.customer_id === id)
  const list = (data.data?.customers ?? []).filter((c) => {
    const t = q.trim().toLowerCase()
    if (!t) return true
    return (
      c.name.toLowerCase().includes(t) ||
      (c.phone ?? '').includes(t) ||
      (c.customer_codes ?? []).some((k) => k.code.toLowerCase().includes(t))
    )
  })

  function open(c?: CustomerWithCodes) {
    if (!c) {
      if (!isManager) return
      return setEdit({ name: '', phone: '', notes: '', active: true, codes: [] })
    }
    setEdit({
      id: c.id,
      name: c.name,
      phone: c.phone ?? '',
      notes: c.notes ?? '',
      active: c.active,
      codes: (c.customer_codes ?? []).map((k) => ({
        id: k.id,
        code: k.code,
        percent: String(k.discount_percent),
        fixed: String(k.discount_fixed),
        active: k.active,
        expires: k.expires_at ? k.expires_at.slice(0, 10) : '',
      })),
    })
  }

  function patchCode(i: number, patch: Partial<CodeRow>) {
    setEdit((e) => (e ? { ...e, codes: e.codes.map((c, k) => (k === i ? { ...c, ...patch } : c)) } : e))
  }

  async function generate(i?: number) {
    const { data: code, error } = await supabase.rpc('generate_customer_code', { p_prefix: 'IS' })
    if (error) return toast(errMsg(error), 'err')
    if (typeof i === 'number') patchCode(i, { code: String(code) })
    else setEdit((e) => (e ? { ...e, codes: [...e.codes, { code: String(code), percent: '10', fixed: '0', active: true, expires: '' }] } : e))
  }

  async function save() {
    if (!edit || !isManager) return
    if (!edit.name.trim()) return toast('Escribe el nombre del cliente', 'err')
    for (const c of edit.codes) {
      if (!CODE_RE.test(c.code.trim())) return toast(`Código no válido: "${c.code}". Usa 3 a 24 letras, números o guiones.`, 'err')
      const p = Number(c.percent)
      if (p < 0 || p > 100) return toast('El porcentaje debe estar entre 0 y 100', 'err')
    }
    setBusy(true)
    try {
      const payload = { name: edit.name.trim(), phone: edit.phone.trim() || null, notes: edit.notes.trim() || null, active: edit.active }
      let id = edit.id
      if (id) await run(supabase.from('customers').update(payload).eq('id', id))
      else id = (await one<{ id: string }>(supabase.from('customers').insert(payload).select('id').single())).id

      for (const c of edit.codes) {
        const row = {
          customer_id: id,
          code: c.code.trim().toUpperCase(),
          discount_percent: Number(c.percent) || 0,
          discount_fixed: Number(c.fixed) || 0,
          active: c.active,
          expires_at: c.expires ? new Date(`${c.expires}T23:59:59`).toISOString() : null,
        }
        if (c.id) await run(supabase.from('customer_codes').update(row).eq('id', c.id))
        else await run(supabase.from('customer_codes').insert(row))
      }
      toast('Cliente guardado')
      setEdit(null)
      data.reload()
    } catch (e) {
      const m = errMsg(e)
      toast(m.includes('customer_codes_norm_uidx') ? 'Ese código ya está en uso por otro cliente' : m, 'err')
    } finally {
      setBusy(false)
    }
  }

  const ro = !isManager

  return (
    <>
      <PageTitle
        title="Clientes"
        sub="Los clientes no tienen cuenta: se identifican con su código único"
        actions={
          isManager && (
            <button type="button" className="btn-primary btn-sm" onClick={() => open()}>
              <Plus size={15} /> Nuevo cliente
            </button>
          )
        }
      />

      <div className="relative mb-4 max-w-md">
        <Search size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-black/35" />
        <input className="field !pl-10" placeholder="Buscar nombre, teléfono o código…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      {data.loading && !data.data ? (
        <Loading error={data.error} />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-black/5">
                <th className={th}>Cliente</th>
                <th className={th}>Código</th>
                <th className={th}>Descuento</th>
                <th className={`${th} text-right`}>Pedidos</th>
                <th className={`${th} text-right`}>Total comprado</th>
                <th className={`${th} text-right`}>Desc. usados</th>
                <th className={th}>Estado</th>
              </tr>
            </thead>
            <tbody>
              {list.map((c) => {
                const s = stat(c.id)
                const k = (c.customer_codes ?? []).find((x) => x.active) ?? (c.customer_codes ?? [])[0]
                return (
                  <tr key={c.id} onClick={() => open(c)} className="cursor-pointer border-b border-black/5 last:border-0 hover:bg-white/70">
                    <td className={td}>
                      <p className="font-medium">{c.name}</p>
                      <p className="text-xs text-black/45">{c.phone ?? 'Sin teléfono'}</p>
                    </td>
                    <td className={`${td} font-mono text-xs`}>{k?.code ?? '—'}</td>
                    <td className={td}>
                      {k ? `${Number(k.discount_percent)}%${Number(k.discount_fixed) > 0 ? ` + ${money(k.discount_fixed)}` : ''}` : '—'}
                    </td>
                    <td className={`${td} text-right tabular-nums`}>{s?.orders_count ?? 0}</td>
                    <td className={`${td} text-right tabular-nums`}>{money(s?.total_spent ?? 0)}</td>
                    <td className={`${td} text-right tabular-nums`}>{money(s?.discounts_used ?? 0)}</td>
                    <td className={td}>
                      <Badge tone={c.active ? 'green' : 'gray'}>{c.active ? 'Activo' : 'Inactivo'}</Badge>
                    </td>
                  </tr>
                )
              })}
              {list.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-black/40">
                    No hay clientes
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {edit && (
        <Modal
          title={edit.id ? edit.name || 'Cliente' : 'Nuevo cliente'}
          onClose={() => setEdit(null)}
          wide
          footer={
            <>
              <button type="button" className="btn-ghost btn-sm" onClick={() => setEdit(null)}>
                {ro ? 'Cerrar' : 'Cancelar'}
              </button>
              {!ro && (
                <button type="button" className="btn-primary btn-sm" disabled={busy} onClick={save}>
                  {busy ? 'Guardando…' : 'Guardar'}
                </button>
              )}
            </>
          }
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nombre">
              <input className="field" disabled={ro} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
            </Field>
            <Field label="Teléfono">
              <input className="field" disabled={ro} inputMode="tel" value={edit.phone} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} />
            </Field>
            <Field label="Notas" className="sm:col-span-2">
              <input className="field" disabled={ro} value={edit.notes} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} />
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="h-4 w-4 accent-army-700" disabled={ro} checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} />
              Cliente activo
            </label>
          </div>

          {isManager && (
            <div className="mt-6">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-[11px] font-medium uppercase tracking-wider text-army-700">Códigos y descuentos</p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="btn-ghost btn-sm"
                    onClick={() => setEdit({ ...edit, codes: [...edit.codes, { code: '', percent: '10', fixed: '0', active: true, expires: '' }] })}
                  >
                    <Plus size={13} /> Código manual
                  </button>
                  <button type="button" className="btn-primary btn-sm" onClick={() => generate()}>
                    <Wand2 size={13} /> Generar código
                  </button>
                </div>
              </div>
              {edit.codes.length === 0 && <p className="rounded-2xl bg-white/70 p-4 text-sm text-black/45">Este cliente aún no tiene código.</p>}
              <div className="space-y-2">
                {edit.codes.map((c, i) => (
                  <div key={c.id ?? `new-${i}`} className="grid gap-2 rounded-2xl bg-white/70 p-3 sm:grid-cols-[1.3fr_.7fr_.9fr_1fr_auto] sm:items-end">
                    <Field label="Código">
                      <div className="flex gap-1">
                        <input className="field !py-2 font-mono uppercase" value={c.code} onChange={(e) => patchCode(i, { code: e.target.value })} />
                        <button type="button" className="btn-ghost btn-sm !px-3" onClick={() => generate(i)} aria-label="Generar código nuevo">
                          <Wand2 size={13} />
                        </button>
                      </div>
                    </Field>
                    <Field label="% desc.">
                      <input className="field !py-2" type="number" min="0" max="100" step="0.5" value={c.percent} onChange={(e) => patchCode(i, { percent: e.target.value })} />
                    </Field>
                    <Field label="Fijo (RD$)">
                      <input className="field !py-2" type="number" min="0" step="1" value={c.fixed} onChange={(e) => patchCode(i, { fixed: e.target.value })} />
                    </Field>
                    <Field label="Vence (opcional)">
                      <input className="field !py-2" type="date" value={c.expires} onChange={(e) => patchCode(i, { expires: e.target.value })} />
                    </Field>
                    <label className="flex items-center gap-2 pb-3 text-sm">
                      <input type="checkbox" className="h-4 w-4 accent-army-700" checked={c.active} onChange={(e) => patchCode(i, { active: e.target.checked })} />
                      Activo
                    </label>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-xs text-black/40">
                Los códigos como IS001 son fáciles de adivinar; los generados (IS-7K4Q9X) son más seguros. El descuento siempre lo calcula el servidor.
              </p>
            </div>
          )}

          {edit.id && (hist.data ?? []).length > 0 && (
            <div className="mt-6">
              <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-army-700">Últimos pedidos</p>
              <ul className="space-y-1.5 text-sm">
                {(hist.data ?? []).map((o) => (
                  <li key={o.id} className="flex items-center justify-between gap-3">
                    <span>
                      #{o.order_number} · <span className="text-black/50">{fmtDate(o.created_at)}</span>
                    </span>
                    <span className="flex items-center gap-2">
                      <Badge tone={statusTone(o.status)}>{STATUS_LABEL[o.status]}</Badge>
                      <span className="tabular-nums">{money(o.total)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Modal>
      )}
    </>
  )
}
