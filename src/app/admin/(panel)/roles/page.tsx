'use client'

import { useState } from 'react'
import { useAdmin } from '@/components/admin/AdminContext'
import { Badge, Field, LiquidCard, Loading, Modal, PageTitle, td, th } from '@/components/admin/ui'
import { rows, run, useLoad } from '@/components/admin/hooks'
import { Check, Edit2, Plus, Shield, Trash2, X } from 'lucide-react'
import type { CustomRole, RolePermission } from '@/lib/types'
import {
  saveRoleAction,
  togglePermissionAction,
  toggleSensitivePermissionAction,
  deleteRoleAction,
  fetchRolesDataAction,
} from '@/actions/roles'

const MODULES = [
  { key: 'sales', label: 'Ventas & POS' },
  { key: 'orders', label: 'Pedidos Omnicanal' },
  { key: 'inventory', label: 'Inventario & Stock' },
  { key: 'products', label: 'Catálogo de Productos' },
  { key: 'decants', label: 'Decants & Mililitros' },
  { key: 'price_health', label: 'Salud de Precios' },
  { key: 'purchases', label: 'Compras & Proveedores' },
  { key: 'shipments', label: 'Cargas & Envíos' },
  { key: 'cash', label: 'Caja & Turnos' },
  { key: 'customers', label: 'Clientes & CRM' },
  { key: 'credits', label: 'Cuentas por Cobrar / Pagar' },
  { key: 'commissions', label: 'Comisiones de Personal' },
  { key: 'collaborators', label: 'Colaboradores & B2B' },
  { key: 'promotions', label: 'Ofertas & Precios' },
  { key: 'discounts', label: 'Cupones & Descuentos' },
  { key: 'categories', label: 'Categorías' },
  { key: 'stores', label: 'Sucursales (Puntos de Venta)' },
  { key: 'users', label: 'Gestión de Personal' },
  { key: 'roles', label: 'Roles & Permisos' },
  { key: 'reports', label: 'Reportes Financieros' },
  { key: 'accounting', label: 'Panel Contador & DGII' },
  { key: 'audit', label: 'Centro de Auditoría' },
  { key: 'data_export', label: 'Importar / Exportar Datos' },
  { key: 'settings', label: 'Configuración de Empresa' },
  { key: 'support', label: 'Soporte General' },
]

export default function RolesPage() {
  const { supabase, companyId, isOwner, toast } = useAdmin()
  const [selectedRole, setSelectedRole] = useState<CustomRole | null>(null)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [roleName, setRoleName] = useState('')
  const [roleDesc, setRoleDesc] = useState('')

  // Carga de roles y permisos de la empresa con cliente seguro
  const data = useLoad(async () => {
    const res = await fetchRolesDataAction(companyId)
    if (res.success && res.roles) {
      return res.roles as (CustomRole & { permissions: RolePermission[] })[]
    }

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
    if (!roleName.trim()) return toast('Escribe el nombre del rol antes de guardar (Ej: Supervisor, Contador)', 'err')

    try {
      const res = await saveRoleAction({
        roleId: selectedRole && !selectedRole.is_system ? selectedRole.id : null,
        companyId,
        name: roleName.trim(),
        description: roleDesc.trim() || null,
      })

      if (!res.success) {
        return toast(res.error || 'Error al guardar el rol', 'err')
      }

      toast(selectedRole && !selectedRole.is_system ? 'Rol actualizado con éxito' : 'Nuevo rol creado con éxito')
      setIsModalOpen(false)
      setRoleName('')
      setRoleDesc('')
      if (res.role) setSelectedRole(res.role as CustomRole)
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
      const res = await togglePermissionAction({
        roleId,
        moduleKey,
        actionKey,
        newValue: !currentVal,
      })
      if (!res.success) {
        return toast(res.error || 'Error al actualizar permiso', 'err')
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
      const res = await toggleSensitivePermissionAction({
        roleId,
        flag,
        newValue: !currentVal,
      })
      if (!res.success) {
        return toast(res.error || 'Error al actualizar restricción', 'err')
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
      const res = await deleteRoleAction(role.id)
      if (!res.success) {
        return toast(res.error || 'Error al eliminar rol', 'err')
      }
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
            <div className="flex items-center justify-center gap-3 w-full">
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
                className="btn-primary !px-5 !py-2 text-xs"
              >
                Guardar Rol
              </button>
            </div>
          }
        >
          <form onSubmit={handleSaveRole} className="space-y-4">
            <Field label="Nombre del Rol (Ej: Supervisor de ventas, Contador) *">
              <input
                type="text"
                required
                value={roleName}
                onChange={(e) => setRoleName(e.target.value)}
                placeholder="Escribe el nombre del rol aquí..."
                className="field !h-11 !text-sm !border-white/15 !bg-white/[0.06] !text-white placeholder:text-sand-200/40"
              />
            </Field>

            <Field label="Descripción de funciones (opcional)">
              <textarea
                rows={3}
                value={roleDesc}
                onChange={(e) => setRoleDesc(e.target.value)}
                placeholder="Describe el alcance o responsabilidades de este rol..."
                className="field !text-sm !border-white/15 !bg-white/[0.06] !text-white placeholder:text-sand-200/40"
              />
            </Field>
          </form>
        </Modal>
      )}
    </div>
  )
}
