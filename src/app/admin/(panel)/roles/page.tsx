'use client'

import { useEffect, useMemo, useState } from 'react'
import { useAdmin } from '@/components/admin/AdminContext'
import { Badge, Field, LiquidCard, Loading, Modal, PageTitle, td, th } from '@/components/admin/ui'
import { rows, useLoad } from '@/components/admin/hooks'
import { Check, Edit2, Eye, Lock, Plus, Shield, Trash2, Unlock, X } from 'lucide-react'
import type { CustomRole, RolePermission } from '@/lib/types'
import {
  saveRoleAction,
  togglePermissionAction,
  toggleSensitivePermissionAction,
  bulkUpdateRolePermissionsAction,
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

type RoleWithPermissions = CustomRole & { permissions: RolePermission[] }

export default function RolesPage() {
  const { supabase, companyId, isOwner, toast } = useAdmin()
  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null)
  const [editingRole, setEditingRole] = useState<CustomRole | null>(null)
  const [localRoles, setLocalRoles] = useState<RoleWithPermissions[]>([])
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [roleName, setRoleName] = useState('')
  const [roleDesc, setRoleDesc] = useState('')
  const [isBulkBusy, setIsBulkBusy] = useState(false)

  // Carga de roles y permisos de la empresa con cliente seguro
  const data = useLoad(async () => {
    const res = await fetchRolesDataAction(companyId)
    if (res.success && res.roles) {
      return res.roles as RoleWithPermissions[]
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

    return fullRoles as RoleWithPermissions[]
  }, [companyId])

  // Sincronizar roles locales cuando los datos del servidor cambian
  useEffect(() => {
    if (data.data) {
      setLocalRoles(data.data)
    }
  }, [data.data])

  const activeRole = useMemo(() => {
    if (localRoles.length === 0) return null
    if (!selectedRoleId) return localRoles[0]
    return localRoles.find((r) => r.id === selectedRoleId) ?? localRoles[0]
  }, [localRoles, selectedRoleId])

  async function handleSaveRole(e: React.FormEvent) {
    e.preventDefault()
    if (!roleName.trim()) return toast('Escribe el nombre del rol antes de guardar (Ej: Supervisor, Contador)', 'err')

    try {
      const res = await saveRoleAction({
        roleId: editingRole ? editingRole.id : null,
        companyId,
        name: roleName.trim(),
        description: roleDesc.trim() || null,
      })

      if (!res.success) {
        return toast(res.error || 'Error al guardar el rol', 'err')
      }

      toast(editingRole ? 'Rol actualizado con éxito' : 'Nuevo rol creado con éxito')
      setIsModalOpen(false)
      setRoleName('')
      setRoleDesc('')
      if (res.role) setSelectedRoleId(res.role.id)
      data.reload()
    } catch (err: any) {
      toast(err?.message || 'Error al guardar el rol', 'err')
    }
  }

  // Actualización optimista instantánea (0ms lag): el botón cambia a verde inmediatamente
  async function togglePermission(
    roleId: string,
    moduleKey: string,
    actionKey: 'can_view' | 'can_create' | 'can_edit' | 'can_delete' | 'can_approve' | 'can_export',
    currentVal: boolean,
  ) {
    const newVal = !currentVal

    // 1. Actualizar estado local inmediatamente sin esperar la red
    setLocalRoles((prev) =>
      prev.map((r) => {
        if (r.id !== roleId) return r
        const existing = r.permissions ?? []
        const idx = existing.findIndex((p) => p.module === moduleKey)
        let updated: RolePermission[]
        if (idx >= 0) {
          updated = existing.map((p, i) => (i === idx ? { ...p, [actionKey]: newVal } : p))
        } else {
          updated = [
            ...existing,
            {
              id: `temp-${Date.now()}`,
              role_id: roleId,
              module: moduleKey,
              can_view: actionKey === 'can_view' ? newVal : true,
              can_create: actionKey === 'can_create' ? newVal : false,
              can_edit: actionKey === 'can_edit' ? newVal : false,
              can_delete: actionKey === 'can_delete' ? newVal : false,
              can_approve: actionKey === 'can_approve' ? newVal : false,
              can_export: actionKey === 'can_export' ? newVal : false,
            } as RolePermission,
          ]
        }
        return { ...r, permissions: updated }
      }),
    )

    // 2. Persistir en Supabase en segundo plano
    try {
      const res = await togglePermissionAction({
        roleId,
        moduleKey,
        actionKey,
        newValue: newVal,
      })
      if (!res.success) {
        // Si la base de datos rechaza la operación, revertir
        setLocalRoles((prev) =>
          prev.map((r) => {
            if (r.id !== roleId) return r
            const existing = r.permissions ?? []
            const idx = existing.findIndex((p) => p.module === moduleKey)
            if (idx >= 0) {
              const reverted = existing.map((p, i) => (i === idx ? { ...p, [actionKey]: currentVal } : p))
              return { ...r, permissions: reverted }
            }
            return r
          }),
        )
        return toast(res.error || 'Error al actualizar permiso', 'err')
      }
    } catch (e: any) {
      // Revertir en caso de excepción
      setLocalRoles((prev) =>
        prev.map((r) => {
          if (r.id !== roleId) return r
          const existing = r.permissions ?? []
          const idx = existing.findIndex((p) => p.module === moduleKey)
          if (idx >= 0) {
            const reverted = existing.map((p, i) => (i === idx ? { ...p, [actionKey]: currentVal } : p))
            return { ...r, permissions: reverted }
          }
          return r
        }),
      )
      toast(e?.message || 'Error al actualizar permiso', 'err')
    }
  }

  // Actualización optimista instantánea para banderas sensibles
  async function toggleSensitivePermission(
    roleId: string,
    flag: 'view_cost' | 'view_profit' | 'view_cash' | 'view_other_employees',
    currentVal: boolean,
  ) {
    const newVal = !currentVal
    const targetModule = flag === 'view_cash' ? 'cash' : 'financials'

    // 1. Cambio visual instantáneo
    setLocalRoles((prev) =>
      prev.map((r) => {
        if (r.id !== roleId) return r
        const existing = r.permissions ?? []
        const idx = existing.findIndex((p) => p.module === targetModule)
        let updated: RolePermission[]
        if (idx >= 0) {
          updated = existing.map((p, i) => (i === idx ? { ...p, [flag]: newVal } : p))
        } else {
          updated = [
            ...existing,
            {
              id: `temp-${Date.now()}`,
              role_id: roleId,
              module: targetModule,
              can_view: true,
              can_create: false,
              can_edit: false,
              can_delete: false,
              can_approve: false,
              can_export: false,
              [flag]: newVal,
            } as any,
          ]
        }
        return { ...r, permissions: updated }
      }),
    )

    // 2. Persistir en Supabase
    try {
      const res = await toggleSensitivePermissionAction({
        roleId,
        flag,
        newValue: newVal,
      })
      if (!res.success) {
        // Revertir
        setLocalRoles((prev) =>
          prev.map((r) => {
            if (r.id !== roleId) return r
            const existing = r.permissions ?? []
            const idx = existing.findIndex((p) => p.module === targetModule)
            if (idx >= 0) {
              const reverted = existing.map((p, i) => (i === idx ? { ...p, [flag]: currentVal } : p))
              return { ...r, permissions: reverted }
            }
            return r
          }),
        )
        return toast(res.error || 'Error al actualizar restricción', 'err')
      }
    } catch (e: any) {
      setLocalRoles((prev) =>
        prev.map((r) => {
          if (r.id !== roleId) return r
          const existing = r.permissions ?? []
          const idx = existing.findIndex((p) => p.module === targetModule)
          if (idx >= 0) {
            const reverted = existing.map((p, i) => (i === idx ? { ...p, [flag]: currentVal } : p))
            return { ...r, permissions: reverted }
          }
          return r
        }),
      )
      toast(e?.message || 'Error al actualizar restricción', 'err')
    }
  }

  // Acciones masivas optimistas
  async function handleBulkPermissions(mode: 'view_only' | 'all' | 'none') {
    if (!activeRole) return
    setIsBulkBusy(true)

    const backupPerms = activeRole.permissions

    // 1. Actualizar inmediatamente todos los módulos en pantalla
    const updatedPerms = MODULES.map((m) => ({
      role_id: activeRole.id,
      module: m.key,
      can_view: mode === 'all' || mode === 'view_only',
      can_create: mode === 'all',
      can_edit: mode === 'all',
      can_delete: mode === 'all',
      can_approve: mode === 'all',
      can_export: mode === 'all',
    })) as RolePermission[]

    setLocalRoles((prev) =>
      prev.map((r) => (r.id === activeRole.id ? { ...r, permissions: updatedPerms } : r)),
    )

    try {
      const res = await bulkUpdateRolePermissionsAction({
        roleId: activeRole.id,
        mode,
      })
      if (!res.success) throw new Error(res.error)
      toast(
        mode === 'all'
          ? 'Todos los permisos activados'
          : mode === 'view_only'
            ? 'Permisos ajustados a Solo Lectura'
            : 'Todos los permisos bloqueados',
      )
    } catch (err: any) {
      setLocalRoles((prev) =>
        prev.map((r) => (r.id === activeRole.id ? { ...r, permissions: backupPerms } : r)),
      )
      toast(err?.message || 'Error en acción masiva', 'err')
    } finally {
      setIsBulkBusy(false)
    }
  }

  async function handleDeleteRole(role: CustomRole) {
    if (role.is_system) return toast('Los roles del sistema no pueden eliminarse', 'err')
    if (!confirm(`¿Deseas eliminar el rol "${role.name}"? Los usuarios asociados perderán estos permisos.`)) return

    setLocalRoles((prev) => prev.filter((r) => r.id !== role.id))
    if (selectedRoleId === role.id) setSelectedRoleId(null)

    try {
      const res = await deleteRoleAction(role.id)
      if (!res.success) {
        toast(res.error || 'Error al eliminar rol', 'err')
        data.reload()
        return
      }
      toast('Rol eliminado')
      data.reload()
    } catch (e: any) {
      toast(e?.message || 'Error al eliminar rol', 'err')
      data.reload()
    }
  }

  const isInitialLoading = data.loading && localRoles.length === 0

  return (
    <div className="space-y-8 animate-fade-in pb-16">
      <PageTitle
        title="Roles & Matriz de Permisos"
        sub="Control de acceso empresarial, privilegios por módulo y restricciones de datos sensibles"
        actions={
          isOwner && (
            <button
              type="button"
              onClick={() => {
                setEditingRole(null)
                setRoleName('')
                setRoleDesc('')
                setIsModalOpen(true)
              }}
              className="btn-primary flex items-center gap-2 cursor-pointer shadow-lift"
            >
              <Plus size={16} /> Crear rol personalizado
            </button>
          )
        }
      />

      {isInitialLoading ? (
        <Loading error={data.error} />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[320px_1fr]">
          {/* Listado de Roles */}
          <div className="space-y-3">
            <p className="px-2 text-xs font-bold uppercase tracking-wider text-sand-200/40">Roles disponibles</p>
            {localRoles.map((r) => {
              const isSelected = activeRole?.id === r.id
              return (
                <div
                  key={r.id}
                  onClick={() => setSelectedRoleId(r.id)}
                  className={`cursor-pointer rounded-2xl border p-4 transition-all duration-200 backdrop-blur-xl ${
                    isSelected
                      ? 'border-emerald-500/40 bg-emerald-950/30 shadow-lift'
                      : 'border-white/[0.08] bg-army-950/30 hover:bg-army-950/50'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <p className={`font-semibold ${isSelected ? 'text-emerald-200' : 'text-sand-50'}`}>{r.name}</p>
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
              {/* CABECERA DEL ROL ACTIVO CON BOTÓN DE EDITAR */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.08] pb-5">
                <div>
                  <div className="flex items-center gap-3">
                    <Shield className="h-6 w-6 text-emerald-400" />
                    <h2 className="font-display text-2xl font-bold text-sand-50">{activeRole.name}</h2>
                    {activeRole.is_system ? (
                      <Badge tone="gray">Predeterminado</Badge>
                    ) : (
                      <Badge tone="green">Personalizado</Badge>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-sand-200/60 max-w-xl">
                    {activeRole.description || 'Configuración de permisos y privilegios operativos para este puesto.'}
                  </p>
                </div>

                {isOwner && (
                  <div className="flex items-center gap-2 shrink-0">
                    {/* BOTÓN VISIBLE Y CLARO PARA EDITAR EL ROL */}
                    <button
                      type="button"
                      onClick={() => {
                        setEditingRole(activeRole)
                        setRoleName(activeRole.name)
                        setRoleDesc(activeRole.description || '')
                        setIsModalOpen(true)
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 px-3.5 py-2 text-xs font-bold text-emerald-200 shadow-sm transition active:scale-95 cursor-pointer"
                      title="Editar nombre y funciones de este rol"
                    >
                      <Edit2 size={14} />
                      <span>Editar Rol</span>
                    </button>

                    {!activeRole.is_system && (
                      <button
                        type="button"
                        onClick={() => handleDeleteRole(activeRole)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/20 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 transition cursor-pointer"
                        title="Eliminar rol"
                      >
                        <Trash2 size={14} />
                        <span>Eliminar</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Restricciones de Información Sensible */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="block text-[11px] font-bold uppercase tracking-wider text-sand-200/50">
                    Control de Información Sensible (Protección Financiera)
                  </span>
                  <span className="text-[10px] text-sand-200/40">
                    Haz clic para activar o desactivar restricciones
                  </span>
                </div>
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
                        className={`flex items-center justify-between rounded-xl border p-3 transition-colors duration-150 cursor-pointer ${
                          isAllowed
                            ? 'border-emerald-500/40 bg-emerald-500/20 text-emerald-200 font-semibold shadow-sm'
                            : 'border-white/[0.08] bg-black/20 text-sand-200/40 hover:border-white/15'
                        }`}
                      >
                        <span className="truncate pr-2">{sens.label}</span>
                        {isAllowed ? <Check size={14} className="text-emerald-400 stroke-[2.5]" /> : <X size={14} />}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* BARRA DE ACCIONES RÁPIDAS SOBRE LA MATRIZ */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white/[0.02] p-3 rounded-2xl border border-white/10">
                <span className="text-xs font-semibold text-sand-200/70">
                  Matriz de Privilegios por Módulo
                </span>
                {isOwner && !(activeRole.is_system && activeRole.name.includes('Dueño')) && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isBulkBusy}
                      onClick={() => handleBulkPermissions('view_only')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 text-[11px] font-medium text-sand-200 transition cursor-pointer"
                    >
                      <Eye size={12} /> Solo Ver (Lectura)
                    </button>
                    <button
                      type="button"
                      disabled={isBulkBusy}
                      onClick={() => handleBulkPermissions('all')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-[11px] font-bold text-emerald-300 transition cursor-pointer"
                    >
                      <Unlock size={12} /> Permitir Todo
                    </button>
                    <button
                      type="button"
                      disabled={isBulkBusy}
                      onClick={() => handleBulkPermissions('none')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-[11px] font-semibold text-rose-300 transition cursor-pointer"
                    >
                      <Lock size={12} /> Bloquear Todo
                    </button>
                  </div>
                )}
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
                                    className={`inline-grid h-7 w-7 place-items-center rounded-lg border transition-colors duration-150 cursor-pointer ${
                                      checked
                                        ? 'border-emerald-500/40 bg-emerald-500/20 text-emerald-300 shadow-sm'
                                        : 'border-white/[0.08] bg-black/20 text-sand-200/20 hover:border-white/20'
                                    } disabled:opacity-40`}
                                    title={`Clic para ${checked ? 'quitar' : 'otorgar'} permiso`}
                                  >
                                    {checked ? <Check size={13} className="text-emerald-300 stroke-[2.5]" /> : <X size={13} />}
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
          title={editingRole ? `Editar Rol · ${editingRole.name}` : 'Nuevo Rol Personalizado'}
          onClose={() => setIsModalOpen(false)}
          footer={
            <div className="flex items-center justify-center gap-3 w-full">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="rounded-full border border-white/10 px-4 py-2 text-xs font-semibold text-sand-200 hover:bg-white/10 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveRole}
                className="btn-primary !px-5 !py-2 text-xs font-bold cursor-pointer"
              >
                Guardar Rol
              </button>
            </div>
          }
        >
          <form onSubmit={handleSaveRole} className="space-y-4 text-xs">
            <Field label="Nombre del Rol (Ej: Supervisor de ventas, Cajero Mostrador) *">
              <input
                type="text"
                required
                value={roleName}
                onChange={(e) => setRoleName(e.target.value)}
                placeholder="Escribe el nombre del rol aquí..."
                className="field !h-11 !text-sm !border-white/15 !bg-white/[0.06] !text-white placeholder:text-sand-200/40"
              />
            </Field>

            <Field label="Descripción de funciones y responsabilidades (opcional)">
              <textarea
                rows={3}
                value={roleDesc}
                onChange={(e) => setRoleDesc(e.target.value)}
                placeholder="Describe el alcance o responsabilidades de este puesto..."
                className="field !text-sm !border-white/15 !bg-white/[0.06] !text-white placeholder:text-sand-200/40"
              />
            </Field>

            {editingRole?.is_system && (
              <p className="text-[11px] text-sand-200/60 bg-white/5 p-3 rounded-xl border border-white/10">
                💡 Estás actualizando este rol en tu empresa. Los permisos que ajustes en la matriz aplicarán a todos los empleados asignados a este puesto.
              </p>
            )}
          </form>
        </Modal>
      )}
    </div>
  )
}
