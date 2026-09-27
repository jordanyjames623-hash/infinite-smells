'use client'

import { useState } from 'react'
import { useAdmin } from '@/components/admin/AdminContext'
import { Badge, Field, LiquidCard, Loading, Modal, PageTitle, td, th } from '@/components/admin/ui'
import { rows, run, useLoad } from '@/components/admin/hooks'
import { Check, Edit2, Plus, Shield, Trash2, X } from 'lucide-react'
import type { CustomRole, RolePermission } from '@/lib/types'

const MODULES = [
  { key: 'sales', label: 'Ventas & POS' },
  { key: 'orders', label: 'Pedidos Omnicanal' },
  { key: 'inventory', label: 'Inventario & Stock' },
  { key: 'products', label: 'Catálogo de Productos' },
  { key: 'purchases', label: 'Compras & Proveedores' },
  { key: 'customers', label: 'Clientes & CRM' },
  { key: 'credits', label: 'Créditos & Cobranzas' },
  { key: 'collaborators', label: 'Colaboradores & B2B' },
  { key: 'cash', label: 'Caja & Turnos' },
  { key: 'reports', label: 'Reportes Financieros' },
  { key: 'users', label: 'Gestión de Personal' },
  { key: 'settings', label: 'Configuración de Empresa' },
]

export default function RolesPage() {
  const { supabase, companyId, isOwner, toast } = useAdmin()
  const [selectedRole, setSelectedRole] = useState<CustomRole | null>(null)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [roleName, setRoleName] = useState('')
  const [roleDesc, setRoleDesc] = useState('')

  // Carga de roles y permisos de la empresa
  const data = useLoad(async () => {
    const rList = await rows<CustomRole>(
      supabase
        .from('roles')
        .select('*')
        .or(`company_id.eq.${companyId},is_system.eq.true`)
        .order('created_at'),
    )

    const permList = await rows<RolePermission>(supabase.from('role_permissions').select('*'))

    // Mapear permisos a cada rol
    const fullRoles = rList.map((r) => ({
      ...r,
      permissions: permList.filter((p) => p.role_id === r.id),
    }))

    return fullRoles
  }, [companyId])

  const roles = data.data ?? []
  const activeRole = selectedRole ?? roles[0]

  async function handleSaveRole(e: React.FormEvent) {
    e.preventDefault()
    if (!roleName.trim()) return toast('El nombre del rol es obligatorio', 'err')

    try {
      if (selectedRole && !selectedRole.is_system) {
        await run(
          supabase
            .from('roles')
            .update({
              name: roleName.trim(),
              description: roleDesc.trim() || null,
            })
            .eq('id', selectedRole.id),
        )
        toast('Rol actualizado con éxito')
      } else {
        const { data: newR, error } = await supabase
          .from('roles')
          .insert({
            company_id: companyId,
            name: roleName.trim(),
            description: roleDesc.trim() || null,
            is_system: false,
          })
          .select()
          .single()

        if (error) throw error

        // Inicializar permisos por defecto para el nuevo rol
        const defaultPerms = MODULES.map((m) => ({
          role_id: newR.id,
          module: m.key,
          can_view: true,
          can_create: false,
          can_edit: false,
          can_delete: false,
          can_approve: false,
          can_export: false,
        }))

        await supabase.from('role_permissions').insert(defaultPerms)
        toast('Nuevo rol creado con éxito')
        if (newR) setSelectedRole(newR as CustomRole)
      }

      setIsModalOpen(false)
      setRoleName('')
      setRoleDesc('')
      data.reload()
    } catch (err: any) {
      toast(err?.message || 'Error al guardar el rol', 'err')
    }
  }

  async function togglePermission(
    roleId: string,
    moduleKey: string,
    actionKey: 'can_view' | 'can_create' | 'can_edit' | 'can_delete' | 'can_approve' | 'can_export',
    currentVal: boolean,
  ) {
    try {
      const existing = (activeRole?.permissions ?? []).find((p) => p.module === moduleKey)
      if (existing) {
        await run(
          supabase
            .from('role_permissions')
            .update({ [actionKey]: !currentVal })
            .eq('id', existing.id),
        )
      } else {
        await run(
          supabase.from('role_permissions').insert({
            role_id: roleId,
            module: moduleKey,
            can_view: actionKey === 'can_view' ? true : false,
            can_create: actionKey === 'can_create' ? true : false,
            can_edit: actionKey === 'can_edit' ? true : false,
            can_delete: actionKey === 'can_delete' ? true : false,
            can_approve: actionKey === 'can_approve' ? true : false,
            can_export: actionKey === 'can_export' ? true : false,
          }),
        )
      }
      toast('Permiso actualizado')
      data.reload()
    } catch (e: any) {
      toast(e?.message || 'Error al actualizar permiso', 'err')
    }
  }

  async function toggleSensitivePermission(
    roleId: string,
    flag: 'view_cost' | 'view_profit' | 'view_cash' | 'view_other_employees',
    currentVal: boolean,
  ) {
    try {
      // Aplicar bandera sobre el módulo 'financials' o 'sales'
      const targetModule = flag === 'view_cash' ? 'cash' : 'financials'
      const existing = (activeRole?.permissions ?? []).find((p) => p.module === targetModule)

      if (existing) {
        await run(
          supabase
            .from('role_permissions')
            .update({ [flag]: !currentVal })
            .eq('id', existing.id),
        )
      } else {
        await run(
          supabase.from('role_permissions').insert({
            role_id: roleId,
            module: targetModule,
            can_view: true,
            [flag]: !currentVal,
          }),
        )
      }
      toast('Restricción sensible actualizada')
      data.reload()
    } catch (e: any) {
      toast(e?.message || 'Error al actualizar restricción', 'err')
    }
  }

  async function handleDeleteRole(role: CustomRole) {
    if (role.is_system) return toast('Los roles del sistema no pueden eliminarse', 'err')
    if (!confirm(`¿Deseas eliminar el rol "${role.name}"? Los usuarios asociados perderán estos permisos.`)) return

    try {
      await run(supabase.from('roles').delete().eq('id', role.id))
      toast('Rol eliminado')
      setSelectedRole(null)
      data.reload()
    } catch (e: any) {
      toast(e?.message || 'Error al eliminar rol', 'err')
    }
  }

  return (
    <div className="space-y-8">
      <PageTitle
        title="Roles & Matriz de Permisos"
        sub="Control de acceso empresarial, privilegios por módulo y restricciones de datos sensibles"
        actions={
          isOwner && (
            <button
              type="button"
              onClick={() => {
                setSelectedRole(null)
                setRoleName('')
                setRoleDesc('')
                setIsModalOpen(true)
              }}
              className="btn-primary flex items-center gap-2"
            >
              <Plus size={16} /> Crear rol personalizado
            </button>
          )
        }
      />

      {data.loading && !data.data ? (
        <Loading error={data.error} />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[320px_1fr]">
          {/* Listado de Roles */}
          <div className="space-y-3">
            <p className="px-2 text-xs font-bold uppercase tracking-wider text-sand-200/40">Roles disponibles</p>
            {roles.map((r) => {
              const isSelected = activeRole?.id === r.id
              return (
                <div
                  key={r.id}
                  onClick={() => setSelectedRole(r)}
                  className={`cursor-pointer rounded-2xl border p-4 transition-all duration-200 backdrop-blur-xl ${
                    isSelected
                      ? 'border-white/25 bg-army-900/60 shadow-lift'
                      : 'border-white/[0.08] bg-army-950/30 hover:bg-army-950/50'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <p className="font-semibold text-sand-50">{r.name}</p>
                    {r.is_system ? (
                      <Badge tone="gray">Sistema</Badge>
                    ) : (
                      <Badge tone="green">Empresa</Badge>
                    )}
                  </div>
                  {r.description && <p className="mt-1.5 text-xs text-sand-200/50 line-clamp-2">{r.description}</p>}
                </div>
              )
            })}
          </div>

          {/* Matriz Visual de Permisos */}
          {activeRole && (
            <LiquidCard className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.08] pb-5">
                <div>
                  <div className="flex items-center gap-3">
                    <Shield className="h-6 w-6 text-sand-200/70" />
                    <h2 className="font-display text-2xl font-semibold text-sand-50">{activeRole.name}</h2>
                    {activeRole.is_system && <Badge tone="gray">Predeterminado</Badge>}
                  </div>
                  <p className="mt-1 text-xs text-sand-200/60">
                    {activeRole.description || 'Configuración de permisos y privilegios operativos.'}
                  </p>
                </div>

                {!activeRole.is_system && isOwner && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setRoleName(activeRole.name)
                        setRoleDesc(activeRole.description || '')
                        setIsModalOpen(true)
                      }}
                      className="rounded-xl border border-white/10 bg-white/[0.03] p-2 text-sand-200/70 hover:bg-white/10 hover:text-white transition"
                      title="Editar nombre"
                    >
                      <Edit2 size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteRole(activeRole)}
                      className="rounded-xl border border-rose-500/20 bg-rose-500/10 p-2 text-rose-300 hover:bg-rose-500/20 transition"
                      title="Eliminar rol"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                )}
              </div>

              {/* Restricciones de Información Sensible */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 space-y-3">
                <span className="block text-[11px] font-bold uppercase tracking-wider text-sand-200/50">
                  Control de Información Sensible (Protección Financiera)
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  {[
                    { key: 'view_cost', label: 'Ver Costo Real (Inversión)' },
                    { key: 'view_profit', label: 'Ver Margen & Ganancia' },
                    { key: 'view_cash', label: 'Ver Arqueo & Caja Chica' },
                    { key: 'view_other_employees', label: 'Ver Ventas de Otros' },
                  ].map((sens) => {
                    const perm = (activeRole.permissions ?? []).find(
                      (p) => (sens.key === 'view_cash' ? p.module === 'cash' : p.module === 'financials'),
                    )
                    const isAllowed = Boolean((perm as any)?.[sens.key])

                    return (
                      <button
                        key={sens.key}
                        type="button"
                        disabled={activeRole.is_system && activeRole.name.includes('Dueño')}
                        onClick={() => toggleSensitivePermission(activeRole.id, sens.key as any, isAllowed)}
                        className={`flex items-center justify-between rounded-xl border p-3 transition ${
                          isAllowed
                            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200 font-medium'
                            : 'border-white/[0.08] bg-black/20 text-sand-200/40 hover:border-white/15'
                        }`}
                      >
                        <span className="truncate pr-2">{sens.label}</span>
                        {isAllowed ? <Check size={14} /> : <X size={14} />}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Matriz por Módulos */}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm text-sand-100">
                  <thead>
                    <tr className="border-b border-white/[0.08]">
                      <th className={th}>MÓDULO</th>
                      <th className={`${th} text-center`}>VER</th>
                      <th className={`${th} text-center`}>CREAR</th>
                      <th className={`${th} text-center`}>EDITAR</th>
                      <th className={`${th} text-center`}>ELIMINAR</th>
                      <th className={`${th} text-center`}>APROBAR</th>
                      <th className={`${th} text-center`}>EXPORTAR</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.04]">
                    {MODULES.map((m) => {
                      const p = (activeRole.permissions ?? []).find((item) => item.module === m.key)

                      return (
                        <tr key={m.key} className="hover:bg-white/[0.02] transition">
                          <td className={`${td} font-medium text-sand-50`}>{m.label}</td>
                          {(['can_view', 'can_create', 'can_edit', 'can_delete', 'can_approve', 'can_export'] as const).map(
                            (act) => {
                              const checked = Boolean(p?.[act])
                              const disabled = activeRole.is_system && activeRole.name.includes('Dueño')

                              return (
                                <td key={act} className={`${td} text-center`}>
                                  <button
                                    type="button"
                                    disabled={disabled}
                                    onClick={() => togglePermission(activeRole.id, m.key, act, checked)}
                                    className={`inline-grid h-7 w-7 place-items-center rounded-lg border transition ${
                                      checked
                                        ? 'border-emerald-500/40 bg-emerald-500/20 text-emerald-300'
                                        : 'border-white/[0.08] bg-black/20 text-sand-200/20 hover:border-white/20'
                                    } disabled:opacity-40`}
                                  >
                                    {checked ? <Check size={13} /> : <X size={13} />}
                                  </button>
                                </td>
                              )
                            },
                          )}
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </LiquidCard>
          )}
        </div>
      )}

      {/* Modal Crear / Editar Rol */}
      {isModalOpen && (
        <Modal
          title={selectedRole ? 'Editar Rol' : 'Nuevo Rol Personalizado'}
          onClose={() => setIsModalOpen(false)}
          footer={
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="rounded-full border border-white/10 px-4 py-2 text-xs font-semibold text-sand-200 hover:bg-white/10"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveRole}
                className="rounded-full bg-army-700 px-5 py-2 text-xs font-semibold text-sand-50 shadow-md hover:bg-army-600"
              >
                Guardar Rol
              </button>
            </div>
          }
        >
          <form onSubmit={handleSaveRole} className="space-y-4">
            <Field label="Nombre del Rol (Ej: Supervisor de ventas, Contador)">
              <input
                type="text"
                required
                value={roleName}
                onChange={(e) => setRoleName(e.target.value)}
                placeholder="Nombre descriptivo del rol"
                className="field !border-white/10 !bg-white/5 !text-sand-50 placeholder:text-sand-200/30"
              />
            </Field>

            <Field label="Descripción de funciones">
              <textarea
                rows={3}
                value={roleDesc}
                onChange={(e) => setRoleDesc(e.target.value)}
                placeholder="Describe el alcance de este rol..."
                className="field !border-white/10 !bg-white/5 !text-sand-50 placeholder:text-sand-200/30"
              />
            </Field>
          </form>
        </Modal>
      )}
    </div>
  )
}
