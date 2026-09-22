export const dynamic = 'force-dynamic'

'use client'

import { useAdmin } from '@/components/admin/AdminContext'
import { Badge, Loading, PageTitle, th, td } from '@/components/admin/ui'
import { errMsg, rows, run, useLoad } from '@/components/admin/hooks'
import type { Profile, Role } from '@/lib/types'

const ROLE_LABEL: Record<Role, string> = { admin: 'Administrador', manager: 'Gerente', employee: 'Empleado' }

export default function UsuariosPage() {
  const { supabase, profile, stores, toast } = useAdmin()

  const data = useLoad(async () => {
    const profiles = await rows<Profile & { created_at: string }>(supabase.from('profiles').select('*').order('created_at'))
    const links = await rows<{ store_id: string; user_id: string }>(supabase.from('store_users').select('*'))
    return { profiles, links }
  }, [])

  async function act(fn: () => PromiseLike<{ error: { message: string } | null }>, ok: string) {
    try {
      await run(fn())
      toast(ok)
      data.reload()
    } catch (e) {
      toast(errMsg(e), 'err')
    }
  }

  const linked = (uid: string, sid: string) => (data.data?.links ?? []).some((l) => l.user_id === uid && l.store_id === sid)

  return (
    <>
      <PageTitle
        title="Usuarios"
        sub="Quien inicia sesión con Google, Apple o correo aparece aquí como inactivo. Actívalo y asígnale su rol y sus puntos de venta."
      />
      {data.loading && !data.data ? (
        <Loading error={data.error} />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-black/5">
                <th className={th}>Usuario</th>
                <th className={th}>Rol</th>
                <th className={th}>Acceso</th>
                <th className={th}>Puntos de venta (empleados)</th>
              </tr>
            </thead>
            <tbody>
              {(data.data?.profiles ?? []).map((p) => {
                const me = p.id === profile.id
                return (
                  <tr key={p.id} className="border-b border-black/5 align-top last:border-0">
                    <td className={td}>
                      <p className="font-medium">
                        {p.full_name || p.email} {me && <Badge tone="blue">Tú</Badge>}
                      </p>
                      <p className="text-xs text-black/45">{p.email}</p>
                    </td>
                    <td className={td}>
                      <select
                        className="field !w-auto !py-1.5"
                        value={p.role}
                        disabled={me}
                        onChange={(e) => act(() => supabase.from('profiles').update({ role: e.target.value }).eq('id', p.id), 'Rol actualizado')}
                      >
                        {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
                          <option key={r} value={r}>
                            {ROLE_LABEL[r]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className={td}>
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          className="h-4 w-4 accent-army-700"
                          checked={p.active}
                          disabled={me}
                          onChange={(e) => act(() => supabase.from('profiles').update({ active: e.target.checked }).eq('id', p.id), e.target.checked ? 'Usuario activado' : 'Usuario desactivado')}
                        />
                        {p.active ? 'Activo' : 'Pendiente / inactivo'}
                      </label>
                    </td>
                    <td className={td}>
                      {p.role === 'employee' ? (
                        <div className="flex flex-wrap gap-1.5">
                          {stores.map((s) => {
                            const on = linked(p.id, s.id)
                            return (
                              <button
                                key={s.id}
                                type="button"
                                onClick={() =>
                                  act(
                                    () =>
                                      on
                                        ? supabase.from('store_users').delete().eq('store_id', s.id).eq('user_id', p.id)
                                        : supabase.from('store_users').insert({ store_id: s.id, user_id: p.id }),
                                    'Asignación actualizada',
                                  )
                                }
                                className={`rounded-full px-3 py-1.5 text-xs transition ${on ? 'bg-army-800 text-sand-50' : 'bg-black/5 text-black/55 hover:bg-black/10'}`}
                              >
                                {s.name}
                              </button>
                            )
                          })}
                        </div>
                      ) : (
                        <span className="text-xs text-black/40">Acceso a todos los puntos de venta</span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
