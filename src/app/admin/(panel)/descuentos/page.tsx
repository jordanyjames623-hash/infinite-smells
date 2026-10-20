
'use client'

import { useEffect, useState } from 'react'
import { useAdmin } from '@/components/admin/AdminContext'
import { Badge, Loading, PageTitle, th, td } from '@/components/admin/ui'
import { errMsg, rows, run, useLoad } from '@/components/admin/hooks'
import type { CustomerCode } from '@/lib/types'
import { registrarAuditoria } from '@/lib/audit'

interface CodeWithCustomer extends CustomerCode {
  customers: { name: string; active: boolean } | null
}
interface Draft {
  percent: string
  fixed: string
  active: boolean
  expires: string
}

const toDraft = (c: CodeWithCustomer): Draft => ({
  percent: String(c.discount_percent),
  fixed: String(c.discount_fixed),
  active: c.active,
  expires: c.expires_at ? c.expires_at.slice(0, 10) : '',
})

export default function DescuentosPage() {
  const { supabase, toast, companyId } = useAdmin()
  const [draft, setDraft] = useState<Record<string, Draft>>({})
  const [saving, setSaving] = useState('')

  const data = useLoad(
    () => {
      let q = supabase.from('customer_codes').select('*, customers(name,active)').order('created_at', { ascending: false })
      if (companyId) {
        if (companyId === 'c0000000-0000-0000-0000-000000000001') {
          q = q.or(`company_id.eq.${companyId},company_id.is.null`)
        } else {
          q = q.eq('company_id', companyId)
        }
      }
      return rows<CodeWithCustomer>(q)
    },
    [companyId],
  )

  useEffect(() => {
    if (!data.data) return
    const d: Record<string, Draft> = {}
    data.data.forEach((c) => {
      d[c.id] = toDraft(c)
    })
    setDraft(d)
  }, [data.data])

  function patch(id: string, p: Partial<Draft>) {
    setDraft((d) => ({ ...d, [id]: { ...d[id], ...p } }))
  }

  const changed = (c: CodeWithCustomer) => {
    const d = draft[c.id]
    if (!d) return false
    const o = toDraft(c)
    return d.percent !== o.percent || d.fixed !== o.fixed || d.active !== o.active || d.expires !== o.expires
  }

  async function save(c: CodeWithCustomer) {
    const d = draft[c.id]
    const pct = Number(d.percent)
    if (isNaN(pct) || pct < 0 || pct > 100) return toast('El porcentaje debe estar entre 0 y 100', 'err')
    setSaving(c.id)
    try {
      await run(
        supabase
          .from('customer_codes')
          .update({
            discount_percent: pct,
            discount_fixed: Number(d.fixed) || 0,
            active: d.active,
            expires_at: d.expires ? new Date(`${d.expires}T23:59:59`).toISOString() : null,
          })
          .eq('id', c.id),
      )
      await registrarAuditoria({
        companyId,
        modulo: 'cupones',
        accion: 'UPDATE',
        registro_id: c.id,
        detalle: { id: c.id, codigo: c.code, porcentaje: pct, fijo: Number(d.fixed) || 0, activo: d.active },
      })
      toast('Descuento actualizado')
      data.reload()
    } catch (e) {
      toast(errMsg(e), 'err')
    } finally {
      setSaving('')
    }
  }

  return (
    <>
      <PageTitle title="Descuentos" sub="Porcentaje o monto fijo por código de cliente. Para crear códigos nuevos, entra a Clientes." />
      {data.loading && !data.data ? (
        <Loading error={data.error} />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-black/5">
                <th className={th}>Cliente</th>
                <th className={th}>Código</th>
                <th className={th}>% descuento</th>
                <th className={th}>Fijo (RD$)</th>
                <th className={th}>Vence</th>
                <th className={th}>Estado</th>
                <th className={th} />
              </tr>
            </thead>
            <tbody>
              {(data.data ?? []).map((c) => {
                const d = draft[c.id]
                if (!d) return null
                const isExpired = Boolean(
                  d.expires &&
                    !isNaN(new Date(`${d.expires}T23:59:59`).getTime()) &&
                    new Date(`${d.expires}T23:59:59`).getTime() < Date.now(),
                )
                return (
                  <tr key={c.id} className="border-b border-black/5 last:border-0">
                    <td className={td}>
                      <span className="font-semibold text-sand-50">{c.customers?.name ?? '—'}</span>{' '}
                      {c.customers && !c.customers.active && <Badge tone="red">Inactivo</Badge>}
                    </td>
                    <td className={td}>
                      <span className="font-mono text-xs font-bold text-sand-50 bg-white/10 px-2.5 py-1 rounded-lg border border-white/10">
                        {c.code}
                      </span>
                    </td>
                    <td className={td}>
                      <input className="field !w-24 !py-1.5 font-mono text-center font-bold text-sand-50" type="number" min="0" max="100" step="0.5" value={d.percent} onChange={(e) => patch(c.id, { percent: e.target.value })} />
                    </td>
                    <td className={td}>
                      <input className="field !w-28 !py-1.5 font-mono text-right font-bold text-sand-50" type="number" min="0" step="1" value={d.fixed} onChange={(e) => patch(c.id, { fixed: e.target.value })} />
                    </td>
                    <td className={td}>
                      <input className="field !w-40 !py-1.5 font-mono text-xs text-sand-50" type="date" value={d.expires} onChange={(e) => patch(c.id, { expires: e.target.value })} />
                    </td>
                    <td className={td}>
                      {isExpired ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            className="h-4 w-4 accent-amber-500 rounded cursor-pointer opacity-70"
                            checked={d.active}
                            onChange={(e) => patch(c.id, { active: e.target.checked })}
                            title="Habilitado en sistema (pero vencido por fecha)"
                          />
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2.5 py-0.5 text-xs font-semibold">
                            Vencido
                          </span>
                        </div>
                      ) : (
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input type="checkbox" className="h-4 w-4 accent-emerald-500 rounded cursor-pointer" checked={d.active} onChange={(e) => patch(c.id, { active: e.target.checked })} />
                          {d.active ? <span className="text-xs font-semibold text-emerald-300">Activo</span> : <span className="text-xs font-semibold text-rose-300">Inactivo</span>}
                        </label>
                      )}
                    </td>
                    <td className={`${td} text-right`}>
                      <button type="button" className="btn-primary btn-sm" disabled={!changed(c) || saving === c.id} onClick={() => save(c)}>
                        {saving === c.id ? 'Guardando…' : 'Guardar'}
                      </button>
                    </td>
                  </tr>
                )
              })}
              {(data.data ?? []).length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-black/40">
                    Aún no hay códigos de cliente
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
