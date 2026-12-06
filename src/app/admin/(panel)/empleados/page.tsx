'use client'

import { useState, useMemo, useEffect } from 'react'
import { useAdmin } from '@/components/admin/AdminContext'
import { Badge, Field, LiquidCard, Loading, Modal, PageTitle, td, th } from '@/components/admin/ui'
import { useLoad } from '@/components/admin/hooks'
import {
  Check,
  CheckCircle2,
  Copy,
  Edit2,
  KeyRound,
  Lock,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  Store,
  Trash2,
  User,
  UserCheck,
  UserCog,
  Users,
  UserX,
  X,
} from 'lucide-react'
import {
  fetchEmployeesAction,
  generateUniqueEmployeeCodeAction,
  checkEmployeeCodeAvailabilityAction,
  createEmployeeAction,
  updateEmployeeAction,
  toggleEmployeeStatusAction,
  type CreateEmployeeInput,
} from '@/actions/employees'

export default function EmpleadosPage() {
  const { companyId, company, profile, stores, toast, planLimits, planName, isSuperAdmin } = useAdmin()

  const [q, setQ] = useState('')
  const [filterStatus, setFilterStatus] = useState<'all' | 'active' | 'inactive'>('all')

  // Modales
  const [modalNew, setModalNew] = useState(false)
  const [modalEdit, setModalEdit] = useState<any | null>(null)
  const [modalCredentials, setModalCredentials] = useState<any | null>(null)
  const [confirmToggleEmp, setConfirmToggleEmp] = useState<any | null>(null)
  const [copied, setCopied] = useState(false)

  // Estados Formulario Nuevo Empleado
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [identificationId, setIdentificationId] = useState('')
  const [emailContact, setEmailContact] = useState('')
  const [employeeCode, setEmployeeCode] = useState('')
  const [codeAvailable, setCodeAvailable] = useState<boolean | null>(null)
  const [isCheckingCode, setIsCheckingCode] = useState(false)
  const [password, setPassword] = useState('')
  const [selectedRoleId, setSelectedRoleId] = useState('')
  const [selectedStoreIds, setSelectedStoreIds] = useState<string[]>([])
  const [isCreating, setIsCreating] = useState(false)

  // Estados Formulario Editar Empleado
  const [editFullName, setEditFullName] = useState('')
  const [editPhone, setEditPhone] = useState('')
  const [editIdentificationId, setEditIdentificationId] = useState('')
  const [editRoleId, setEditRoleId] = useState('')
  const [editStoreIds, setEditStoreIds] = useState<string[]>([])
  const [editNewPassword, setEditNewPassword] = useState('')
  const [isUpdating, setIsUpdating] = useState(false)

  // Carga de empleados, roles y sucursales
  const data = useLoad(async () => {
    return fetchEmployeesAction(companyId)
  }, [companyId])

  const employees = data.data?.employees ?? []
  const roles = data.data?.roles ?? []
  const availableStores = data.data?.stores ?? stores ?? []
  const companyCode = data.data?.companyCode || 'IS'

  const isEmployeeLimitReached = !isSuperAdmin && employees.length >= planLimits.max_users

  // Generar ID único automáticamente al abrir el modal de nuevo empleado
  const handleOpenNewModal = async () => {
    if (isEmployeeLimitReached) {
      return toast(
        `Has alcanzado el límite de ${planLimits.max_users} empleado(s) permitido en tu ${planName}. Actualiza tu plan para registrar más personal.`,
        'err',
      )
    }
    setFullName('')
    setPhone('')
    setIdentificationId('')
    setEmailContact('')
    setPassword('')
    setSelectedRoleId(roles[0]?.id || '')
    setSelectedStoreIds(availableStores.map((s: any) => s.id))
    setCodeAvailable(null)
    setModalNew(true)

    // Generar código de empleado verificado en base de datos
    const res = await generateUniqueEmployeeCodeAction(companyId)
    if (res.success && res.employeeCode) {
      setEmployeeCode(res.employeeCode)
      setCodeAvailable(true)
    }
  }

  // Regenerar ID único si el usuario lo solicita
  const handleRegenerateCode = async () => {
    setIsCheckingCode(true)
    const res = await generateUniqueEmployeeCodeAction(companyId)
    setIsCheckingCode(false)
    if (res.success && res.employeeCode) {
      setEmployeeCode(res.employeeCode)
      setCodeAvailable(true)
    }
  }

  // Comprobar manualmente disponibilidad si el usuario edita el código
  const handleCheckCode = async (code: string) => {
    setEmployeeCode(code)
    if (!code.trim()) {
      setCodeAvailable(null)
      return
    }
    setIsCheckingCode(true)
    const res = await checkEmployeeCodeAvailabilityAction(code)
    setIsCheckingCode(false)
    setCodeAvailable(res.available)
  }

  // Generar contraseña aleatoria segura y fácil
  const handleGeneratePassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%&'
    let pass = ''
    for (let i = 0; i < 8; i++) {
      pass += chars.charAt(Math.floor(Math.random() * chars.length))
    }
    setPassword(pass)
  }

  // Guardar nuevo empleado
  const handleCreateEmployee = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isEmployeeLimitReached) {
      return toast(
        `Has alcanzado el límite de ${planLimits.max_users} empleado(s) permitido en tu ${planName}. Actualiza tu plan para registrar más personal.`,
        'err',
      )
    }
    if (!fullName.trim()) return toast('El nombre del empleado es obligatorio', 'err')
    if (!employeeCode.trim()) return toast('El código único de empleado es obligatorio', 'err')
    if (codeAvailable === false) return toast('El código ingresado ya está en uso', 'err')
    if (!password || password.length < 6) return toast('La contraseña debe tener mínimo 6 caracteres', 'err')
    if (selectedStoreIds.length === 0) return toast('Selecciona al menos una sucursal autorizada', 'err')

    setIsCreating(true)
    try {
      const res = await createEmployeeAction({
        companyId,
        fullName: fullName.trim(),
        phone: phone.trim() || null,
        identificationId: identificationId.trim() || null,
        emailContact: emailContact.trim() || null,
        employeeCode: employeeCode.trim().toUpperCase(),
        password,
        customRoleId: selectedRoleId || null,
        storeIds: selectedStoreIds,
      })

      if (!res.success) {
        return toast(res.error || 'Error al crear empleado', 'err')
      }

      toast(res.message || '¡Empleado creado con éxito!')
      setModalNew(false)
      data.reload()

      // Mostrar ficha de credenciales generadas
      if (res.employee) {
        setModalCredentials(res.employee)
      }
    } catch (err: any) {
      toast(err.message || 'Error inesperado al crear empleado', 'err')
    } finally {
      setIsCreating(false)
    }
  }

  // Abrir modal de edición
  const handleOpenEdit = (emp: any) => {
    setModalEdit(emp)
    setEditFullName(emp.fullName)
    setEditPhone(emp.phone || '')
    setEditIdentificationId(emp.identificationId || '')
    setEditRoleId(emp.roleId || '')
    setEditStoreIds(emp.storeIds || [])
    setEditNewPassword('')
  }

  // Guardar edición
  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!modalEdit) return
    if (!editFullName.trim()) return toast('El nombre es obligatorio', 'err')
    if (editStoreIds.length === 0) return toast('Selecciona al menos una sucursal', 'err')

    setIsUpdating(true)
    try {
      const res = await updateEmployeeAction({
        userId: modalEdit.id,
        companyId,
        fullName: editFullName.trim(),
        phone: editPhone.trim() || null,
        identificationId: editIdentificationId.trim() || null,
        customRoleId: editRoleId || null,
        storeIds: editStoreIds,
        newPassword: editNewPassword.trim() || null,
      })

      if (!res.success) {
        return toast(res.error || 'Error al actualizar empleado', 'err')
      }

      toast('Empleado actualizado correctamente')
      setModalEdit(null)
      data.reload()
    } catch (err: any) {
      toast(err.message || 'Error al actualizar empleado', 'err')
    } finally {
      setIsUpdating(false)
    }
  }

  // Alternar estado activo / inactivo
  const handleToggleStatus = async (emp: any) => {
    if (emp.isOwner) {
      return toast('La cuenta del propietario / administrador principal no puede ser desactivada', 'err')
    }
    const nextState = !emp.active

    try {
      const res = await toggleEmployeeStatusAction(emp.id, companyId, nextState)
      if (!res.success) throw new Error(res.error)
      toast(nextState ? `Empleado ${emp.fullName} activado` : `Empleado ${emp.fullName} suspendido`)
      data.reload()
    } catch (e: any) {
      toast(e.message || 'Error al cambiar estado', 'err')
    }
  }

  // Copiar credenciales al portapapeles
  const handleCopyCredentials = async () => {
    if (!modalCredentials) return
    const text = `*INFINITE PLATFORM — CREDENCIALES DE ACCESO*\n` +
      `🏢 Empresa: ${modalCredentials.companyName}\n` +
      `👤 Empleado: ${modalCredentials.fullName}\n` +
      `🔑 ID de Usuario: ${modalCredentials.employeeCode}\n` +
      `🔒 Contraseña: ${modalCredentials.password}\n` +
      `💼 Puesto: ${modalCredentials.roleName}\n` +
      `📍 Sucursal(es): ${modalCredentials.storeNames}\n` +
      `🌐 Acceso: ${window.location.origin}/admin/login`

    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
      toast('¡Credenciales copiadas al portapapeles!')
    } catch {
      toast('No se pudo copiar', 'err')
    }
  }

  // Enviar credenciales por WhatsApp
  const handleShareWhatsApp = () => {
    if (!modalCredentials) return
    const text = `*INFINITE PLATFORM — CREDENCIALES DE ACCESO*\n` +
      `🏢 Empresa: ${modalCredentials.companyName}\n` +
      `👤 Empleado: ${modalCredentials.fullName}\n` +
      `🔑 ID de Usuario: ${modalCredentials.employeeCode}\n` +
      `🔒 Contraseña: ${modalCredentials.password}\n` +
      `💼 Puesto: ${modalCredentials.roleName}\n` +
      `📍 Sucursal(es): ${modalCredentials.storeNames}\n` +
      `🌐 Acceso: ${window.location.origin}/admin/login`

    const cleanPhone = (modalCredentials.phone || '').replace(/[^0-9]/g, '')
    const url = cleanPhone
      ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`
      : `https://wa.me/?text=${encodeURIComponent(text)}`
    window.open(url, '_blank')
  }

  // Filtrado de lista
  const filteredEmployees = useMemo(() => {
    return employees.filter((e) => {
      if (filterStatus === 'active' && !e.active) return false
      if (filterStatus === 'inactive' && e.active) return false
      if (!q.trim()) return true
      const term = q.toLowerCase().trim()
      return (
        e.fullName.toLowerCase().includes(term) ||
        (e.employeeCode && e.employeeCode.toLowerCase().includes(term)) ||
        (e.roleName && e.roleName.toLowerCase().includes(term)) ||
        (e.phone && e.phone.includes(term)) ||
        (e.email && e.email.toLowerCase().includes(term))
      )
    })
  }, [employees, filterStatus, q])

  const activeCount = employees.filter((e) => e.active).length
  const inactiveCount = employees.filter((e) => !e.active).length

  return (
    <div className="space-y-6 animate-fade-in pb-20">
      {/* CABECERA PRINCIPAL */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <span className="text-xs font-mono font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
            <Users size={14} /> Gestión de Personal & Accesos
          </span>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-sand-50 mt-1">
            Empleados & Equipo
          </h1>
          <p className="text-xs sm:text-sm text-sand-200/60 mt-1">
            Da de alta a tus cajeros y colaboradores con su ID único de empresa ({companyCode}), contraseña y permisos exactos.
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenNewModal}
          className={`flex items-center gap-2 rounded-2xl font-bold px-4 py-2.5 text-xs shadow-lift transition active:scale-95 cursor-pointer shrink-0 ${
            isEmployeeLimitReached
              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 hover:bg-amber-500/30'
              : 'bg-emerald-600 hover:bg-emerald-500 text-white'
          }`}
          title={isEmployeeLimitReached ? `Límite alcanzado (${employees.length}/${planLimits.max_users} empleados)` : 'Crear nuevo empleado'}
        >
          {isEmployeeLimitReached ? <Lock size={15} /> : <Plus size={16} />}
          <span>+ Nuevo Empleado</span>
        </button>
      </div>

      {/* AVISO DE LÍMITE DE PLAN SAAS ALCANZADO */}
      {isEmployeeLimitReached && (
        <div className="rounded-3xl border border-amber-500/30 bg-amber-950/25 p-4.5 backdrop-blur-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-200">
          <div className="flex items-start sm:items-center gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-amber-500/20 text-amber-400 border border-amber-500/30">
              <Lock size={18} />
            </div>
            <div>
              <p className="font-bold text-sm text-sand-50">
                Límite de empleados alcanzado ({employees.length} de {planLimits.max_users} permitidos en tu {planName})
              </p>
              <p className="text-sand-200/70 mt-0.5">
                Tu plan actual ha llegado a su capacidad máxima de usuarios. Para registrar más empleados y cajeros, actualiza tu suscripción a un plan superior.
              </p>
            </div>
          </div>
          <a
            href="/super-admin"
            className="rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-bold px-4 py-2 text-xs text-center transition active:scale-95 shrink-0"
          >
            Actualizar Plan
          </a>
        </div>
      )}

      {/* TARJETAS DE MÉTRICAS RÁPIDAS */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-xl flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-sand-200/60 uppercase tracking-wider block">
              Equipo Total
            </span>
            <p className="font-display text-2xl font-bold text-sand-50 mt-1">
              {employees.length} <span className="text-xs font-normal text-sand-200/50">miembros</span>
            </p>
          </div>
          <div className="grid h-10 w-10 place-items-center rounded-2xl bg-white/5 border border-white/10 text-sand-200">
            <Users size={18} />
          </div>
        </div>

        <div className="rounded-3xl border border-emerald-500/25 bg-emerald-950/20 p-4 backdrop-blur-xl flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-emerald-300 uppercase tracking-wider block">
              Personal Activo
            </span>
            <p className="font-display text-2xl font-bold text-emerald-100 mt-1">
              {activeCount} <span className="text-xs font-normal text-emerald-300/60">con acceso</span>
            </p>
          </div>
          <div className="grid h-10 w-10 place-items-center rounded-2xl bg-emerald-500/20 border border-emerald-500/30 text-emerald-400">
            <UserCheck size={18} />
          </div>
        </div>

        <div className="rounded-3xl border border-amber-500/25 bg-amber-950/20 p-4 backdrop-blur-xl flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-amber-300 uppercase tracking-wider block">
              Suspendidos / Inactivos
            </span>
            <p className="font-display text-2xl font-bold text-amber-100 mt-1">
              {inactiveCount} <span className="text-xs font-normal text-amber-300/60">bloqueados</span>
            </p>
          </div>
          <div className="grid h-10 w-10 place-items-center rounded-2xl bg-amber-500/20 border border-amber-500/30 text-amber-400">
            <UserX size={18} />
          </div>
        </div>
      </div>

      {/* BARRA DE FILTROS Y BÚSQUEDA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sand-200/40" />
          <input
            className="field !pl-10 !py-2 text-xs"
            placeholder="Buscar por nombre, ID único (ej: IS-101) o rol..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>

        <div className="flex items-center gap-1.5 self-start sm:self-auto bg-white/[0.04] p-1 rounded-2xl border border-white/10 text-xs">
          <button
            type="button"
            onClick={() => setFilterStatus('all')}
            className={`px-3 py-1.5 rounded-xl font-bold transition cursor-pointer ${
              filterStatus === 'all'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-sand-200/60 hover:text-sand-50'
            }`}
          >
            Todos ({employees.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterStatus('active')}
            className={`px-3 py-1.5 rounded-xl font-bold transition cursor-pointer ${
              filterStatus === 'active'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-sand-200/60 hover:text-sand-50'
            }`}
          >
            Activos ({activeCount})
          </button>
          <button
            type="button"
            onClick={() => setFilterStatus('inactive')}
            className={`px-3 py-1.5 rounded-xl font-bold transition cursor-pointer ${
              filterStatus === 'inactive'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-sand-200/60 hover:text-sand-50'
            }`}
          >
            Inactivos ({inactiveCount})
          </button>
        </div>
      </div>

      {/* TABLA DE EMPLEADOS */}
      {data.loading && !data.data ? (
        <Loading error={data.error} />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-white/10 bg-white/[0.02]">
                <th className={`${th} text-left`}>Empleado</th>
                <th className={`${th} text-center w-36`}>ID de Acceso</th>
                <th className={`${th} text-center w-44`}>Puesto / Rol</th>
                <th className={`${th} text-left w-52`}>Sucursales Permitidas</th>
                <th className={`${th} text-center w-28`}>Estado</th>
                <th className={`${th} text-center w-32`}>Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {filteredEmployees.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-xs text-sand-200/40">
                    No se encontraron empleados que coincidan con la búsqueda.
                  </td>
                </tr>
              ) : (
                filteredEmployees.map((emp) => {
                  const isMe = emp.id === profile?.id
                  return (
                    <tr key={emp.id} className="hover:bg-white/[0.02] transition">
                      {/* EMPLEADO */}
                      <td className={td}>
                        <div className="flex items-center gap-3">
                          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-bold text-xs uppercase">
                            {emp.fullName.substring(0, 2)}
                          </div>
                          <div>
                            <div className="flex items-center gap-1.5">
                              <p className="font-semibold text-sand-50">{emp.fullName}</p>
                              {isMe && <Badge tone="blue">Tú</Badge>}
                              {emp.isOwner && <Badge tone="amber">Dueño</Badge>}
                            </div>
                            <div className="flex items-center gap-2 text-xs text-sand-200/50 mt-0.5">
                              {emp.phone && <span>{emp.phone}</span>}
                              {emp.identificationId && (
                                <span className="font-mono text-[11px]">ID: {emp.identificationId}</span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* ID DE ACCESO */}
                      <td className={`${td} text-center`}>
                        {emp.employeeCode ? (
                          <div className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-950/40 px-2.5 py-1 text-xs font-mono font-bold text-emerald-300">
                            <span>{emp.employeeCode}</span>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(emp.employeeCode)
                                toast(`ID \"${emp.employeeCode}\" copiado`)
                              }}
                              className="text-emerald-400/60 hover:text-emerald-200 cursor-pointer"
                              title="Copiar ID de usuario"
                            >
                              <Copy size={12} />
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-sand-200/40 font-mono">
                            {emp.email}
                          </span>
                        )}
                      </td>

                      {/* PUESTO / ROL */}
                      <td className={`${td} text-center`}>
                        <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-xs font-medium text-sand-100">
                          <Shield size={12} className="text-sand-200/60" />
                          <span>{emp.roleName}</span>
                        </span>
                      </td>

                      {/* SUCURSALES */}
                      <td className={td}>
                        {emp.isOwner ? (
                          <span className="text-xs text-sand-200/60 font-medium">
                            Acceso global a todas las tiendas
                          </span>
                        ) : emp.stores && emp.stores.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {emp.stores.map((st: any) => (
                              <span
                                key={st.id}
                                className="rounded-md border border-white/10 bg-white/[0.03] px-2 py-0.5 text-[11px] text-sand-200"
                              >
                                {st.name}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs text-amber-400/70 italic">Sin sucursal asignada</span>
                        )}
                      </td>

                      {/* ESTADO */}
                      <td className={`${td} text-center`}>
                        <button
                          type="button"
                          disabled={emp.isOwner || isMe}
                          onClick={() => setConfirmToggleEmp(emp)}
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                            emp.active
                              ? 'border border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                              : 'border border-rose-500/30 bg-rose-500/15 text-rose-300'
                          }`}
                          title={emp.isOwner ? 'Cuenta protegida' : emp.active ? 'Clic para suspender' : 'Clic para reactivar'}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${emp.active ? 'bg-emerald-400' : 'bg-rose-400'}`} />
                          <span>{emp.active ? 'Activo' : 'Inactivo'}</span>
                        </button>
                      </td>

                      {/* ACCIONES */}
                      <td className={`${td} text-center`}>
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(emp)}
                            className="rounded-xl border border-white/10 bg-white/[0.02] p-1.5 text-sand-200/70 hover:bg-white/10 hover:text-white transition cursor-pointer"
                            title="Editar datos y puesto"
                          >
                            <Edit2 size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setModalCredentials({
                                fullName: emp.fullName,
                                employeeCode: emp.employeeCode || emp.email,
                                password: '(Definida al crear o editar)',
                                roleName: emp.roleName,
                                storeNames: emp.stores?.map((s: any) => s.name).join(', ') || 'Todas las sucursales',
                                phone: emp.phone,
                                companyName: company?.name || 'Infinite Smells',
                              })
                            }}
                            className="rounded-xl border border-white/10 bg-white/[0.02] p-1.5 text-emerald-400/80 hover:bg-emerald-500/20 hover:text-emerald-300 transition cursor-pointer"
                            title="Ver credenciales de acceso"
                          >
                            <KeyRound size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* ================= MODAL NUEVO EMPLEADO ================= */}
      {modalNew && (
        <Modal
          title={
            <div>
              <span className="text-[10px] font-mono font-bold text-emerald-400 uppercase tracking-wider block">
                Empresa: {company?.name || 'Infinite Smells'} ({companyCode})
              </span>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-sand-50">
                Nuevo Empleado
              </h2>
            </div>
          }
          onClose={() => setModalNew(false)}
          size="2xl"
          footer={
            <div className="flex items-center justify-center gap-3 w-full">
              <button
                type="button"
                onClick={() => setModalNew(false)}
                className="rounded-full border border-white/10 px-5 py-2 text-xs font-semibold text-sand-200 hover:bg-white/10 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isCreating || !fullName.trim() || !password || codeAvailable === false}
                onClick={handleCreateEmployee}
                className="btn-primary !px-6 !py-2.5 text-xs font-bold shadow-lift cursor-pointer disabled:opacity-50"
              >
                {isCreating ? 'Creando Empleado...' : 'Crear Empleado'}
              </button>
            </div>
          }
        >
          <form onSubmit={handleCreateEmployee} className="space-y-5 text-xs text-sand-100">
            {/* SECCIÓN 1: DATOS PERSONALES */}
            <div className="space-y-3">
              <span className="text-[11px] font-bold uppercase tracking-wider text-sand-200/50 block">
                1. Datos Personales
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Nombre Completo *">
                  <input
                    type="text"
                    required
                    placeholder="Ej: Carlos Manuel Rosario"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="field !border-white/10 !bg-white/5 !text-sand-50"
                  />
                </Field>

                <Field label="Teléfono / WhatsApp *">
                  <input
                    type="text"
                    required
                    placeholder="809-555-0192"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="field !border-white/10 !bg-white/5 !text-sand-50"
                  />
                </Field>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Cédula / Documento (Opcional)">
                  <input
                    type="text"
                    placeholder="056-0012345-6"
                    value={identificationId}
                    onChange={(e) => setIdentificationId(e.target.value)}
                    className="field !border-white/10 !bg-white/5 !text-sand-50"
                  />
                </Field>

                <Field label="Correo de contacto personal (Opcional)">
                  <input
                    type="email"
                    placeholder="carlos@correo.com"
                    value={emailContact}
                    onChange={(e) => setEmailContact(e.target.value)}
                    className="field !border-white/10 !bg-white/5 !text-sand-50"
                  />
                </Field>
              </div>
            </div>

            {/* SECCIÓN 2: PUESTO, ROL Y SUCURSALES */}
            <div className="space-y-3 border-t border-white/10 pt-4">
              <span className="text-[11px] font-bold uppercase tracking-wider text-sand-200/50 block">
                2. Puesto y Puntos de Venta
              </span>

              <Field label="Rol en la Empresa * (Configurado en Roles & Permisos)">
                <select
                  value={selectedRoleId}
                  onChange={(e) => setSelectedRoleId(e.target.value)}
                  className="field !border-white/10 !bg-white/5 !text-sand-50 font-semibold cursor-pointer"
                >
                  {roles.map((r: any) => (
                    <option key={r.id} value={r.id} className="bg-army-950 text-white">
                      {r.name} {r.description ? `— ${r.description}` : ''}
                    </option>
                  ))}
                </select>
              </Field>

              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wider text-sand-200/70 block mb-1.5">
                  Sucursales Autorizadas para este Empleado *
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {availableStores.map((st: any) => {
                    const isSelected = selectedStoreIds.includes(st.id)
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => {
                          if (isSelected) {
                            setSelectedStoreIds(selectedStoreIds.filter((id) => id !== st.id))
                          } else {
                            setSelectedStoreIds([...selectedStoreIds, st.id])
                          }
                        }}
                        className={`p-2.5 rounded-xl border text-left text-xs transition cursor-pointer flex items-center justify-between ${
                          isSelected
                            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200 font-semibold shadow-sm'
                            : 'border-white/10 bg-white/[0.02] text-sand-200/60 hover:bg-white/5'
                        }`}
                      >
                        <span className="truncate">{st.name}</span>
                        {isSelected && <Check size={14} className="text-emerald-400 shrink-0" />}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>

            {/* SECCIÓN 3: CREDENCIALES DE ACCESO AL SISTEMA */}
            <div className="space-y-3 border-t border-white/10 pt-4">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400 block flex items-center gap-1.5">
                <Lock size={13} /> 3. Credenciales de Acceso al Sistema
              </span>

              {/* ID ÚNICO DEL EMPLEADO */}
              <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/20 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-sand-50 block">
                    ID Único de Empleado (Generado por el Sistema)
                  </label>
                  <button
                    type="button"
                    onClick={handleRegenerateCode}
                    className="flex items-center gap-1 text-[11px] text-emerald-400 hover:text-emerald-300 font-semibold cursor-pointer"
                  >
                    <RefreshCw size={12} className={isCheckingCode ? 'animate-spin' : ''} />
                    <span>Regenerar ID</span>
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    required
                    value={employeeCode}
                    onChange={(e) => handleCheckCode(e.target.value.toUpperCase())}
                    className="field !h-11 font-mono font-extrabold text-emerald-300 text-lg uppercase tracking-wider !border-emerald-500/40 !bg-black/50"
                  />
                  {codeAvailable === true && (
                    <span className="flex items-center gap-1 text-xs text-emerald-400 font-semibold shrink-0">
                      <CheckCircle2 size={16} /> Código Único Válido
                    </span>
                  )}
                  {codeAvailable === false && (
                    <span className="flex items-center gap-1 text-xs text-rose-400 font-semibold shrink-0">
                      <X size={16} /> Ya Ocupado
                    </span>
                  )}
                </div>
                <p className="text-[10px] text-sand-200/50">
                  El prefijo <strong>{companyCode}</strong> identifica a tu empresa en la plataforma. Ningún otro usuario en el sistema puede tener este ID.
                </p>
              </div>

              {/* CONTRASEÑA */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-sand-200/80 block">
                    Contraseña de Acceso *
                  </label>
                  <button
                    type="button"
                    onClick={handleGeneratePassword}
                    className="text-[11px] text-emerald-400 hover:underline cursor-pointer font-semibold"
                  >
                    Generar Contraseña Segura
                  </button>
                </div>
                <input
                  type="text"
                  required
                  placeholder="Mínimo 6 caracteres"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="field !border-white/10 !bg-white/5 !text-sand-50 font-mono text-sm"
                />
                <p className="text-[10px] text-sand-200/50">
                  El empleado utilizará este ID y contraseña en la pantalla de inicio de sesión (/login).
                </p>
              </div>
            </div>
          </form>
        </Modal>
      )}

      {/* ================= MODAL EDITAR EMPLEADO ================= */}
      {modalEdit && (
        <Modal
          title={`Editar Empleado · ${modalEdit.fullName}`}
          onClose={() => setModalEdit(null)}
          size="xl"
          footer={
            <div className="flex items-center justify-center gap-3 w-full">
              <button
                type="button"
                onClick={() => setModalEdit(null)}
                className="rounded-full border border-white/10 px-5 py-2 text-xs font-semibold text-sand-200 hover:bg-white/10 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isUpdating}
                onClick={handleSaveEdit}
                className="btn-primary !px-6 !py-2 text-xs font-bold cursor-pointer"
              >
                {isUpdating ? 'Guardando...' : 'Guardar Cambios'}
              </button>
            </div>
          }
        >
          <form onSubmit={handleSaveEdit} className="space-y-4 text-xs text-sand-100">
            <Field label="Nombre Completo *">
              <input
                type="text"
                required
                value={editFullName}
                onChange={(e) => setEditFullName(e.target.value)}
                className="field !border-white/10 !bg-white/5 !text-sand-50"
              />
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Teléfono / WhatsApp">
                <input
                  type="text"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="field !border-white/10 !bg-white/5 !text-sand-50"
                />
              </Field>

              <Field label="Cédula / Documento">
                <input
                  type="text"
                  value={editIdentificationId}
                  onChange={(e) => setEditIdentificationId(e.target.value)}
                  className="field !border-white/10 !bg-white/5 !text-sand-50"
                />
              </Field>
            </div>

            <Field label="Puesto / Rol Asignado">
              <select
                value={editRoleId}
                onChange={(e) => setEditRoleId(e.target.value)}
                className="field !border-white/10 !bg-white/5 !text-sand-50 font-semibold cursor-pointer"
              >
                {roles.map((r: any) => (
                  <option key={r.id} value={r.id} className="bg-army-950 text-white">
                    {r.name}
                  </option>
                ))}
              </select>
            </Field>

            <div>
              <label className="text-[11px] font-semibold uppercase tracking-wider text-sand-200/70 block mb-1.5">
                Sucursales Autorizadas
              </label>
              <div className="grid grid-cols-2 gap-2">
                {availableStores.map((st: any) => {
                  const isSelected = editStoreIds.includes(st.id)
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => {
                        if (isSelected) {
                          setEditStoreIds(editStoreIds.filter((id) => id !== st.id))
                        } else {
                          setEditStoreIds([...editStoreIds, st.id])
                        }
                      }}
                      className={`p-2.5 rounded-xl border text-left text-xs transition cursor-pointer flex items-center justify-between ${
                        isSelected
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200 font-semibold'
                          : 'border-white/10 bg-white/[0.02] text-sand-200/60'
                      }`}
                    >
                      <span className="truncate">{st.name}</span>
                      {isSelected && <Check size={14} className="text-emerald-400 shrink-0" />}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="border-t border-white/10 pt-3">
              <Field label="Nueva Contraseña (dejar vacío para mantener la actual)">
                <input
                  type="text"
                  placeholder="Escribe nueva contraseña (mínimo 6 caracteres)"
                  value={editNewPassword}
                  onChange={(e) => setEditNewPassword(e.target.value)}
                  className="field !border-white/10 !bg-white/5 !text-sand-50 font-mono"
                />
              </Field>
            </div>
          </form>
        </Modal>
      )}

      {/* ================= MODAL FICHA DE CREDENCIALES GENERADAS ================= */}
      {modalCredentials && (
        <Modal
          title={
            <div className="flex items-center gap-2 text-emerald-400">
              <CheckCircle2 size={22} />
              <h2 className="font-display text-xl font-bold text-sand-50">Credenciales de Acceso</h2>
            </div>
          }
          onClose={() => setModalCredentials(null)}
          size="md"
          footer={
            <div className="flex items-center justify-center gap-3 w-full">
              <button
                type="button"
                onClick={() => setModalCredentials(null)}
                className="rounded-full border border-white/10 px-5 py-2 text-xs font-semibold text-sand-200 hover:bg-white/10 cursor-pointer"
              >
                Cerrar
              </button>
              <button
                type="button"
                onClick={handleCopyCredentials}
                className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 hover:bg-emerald-500 px-5 py-2 text-xs font-bold text-white shadow-lift transition cursor-pointer"
              >
                <Copy size={13} />
                <span>{copied ? '¡Copiado!' : 'Copiar Credenciales'}</span>
              </button>
              {modalCredentials.phone && (
                <button
                  type="button"
                  onClick={handleShareWhatsApp}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#25D366] hover:bg-[#20ba59] px-4 py-2 text-xs font-bold text-white shadow-lift transition cursor-pointer"
                >
                  <MessageSquare size={13} />
                  <span>WhatsApp</span>
                </button>
              )}
            </div>
          }
        >
          <div className="space-y-4 text-xs text-sand-100">
            <p className="text-sand-200/70">
              Entrega estos datos de inicio de sesión al empleado para que ingrese al sistema desde cualquier dispositivo:
            </p>

            <div className="rounded-2xl border border-emerald-500/40 bg-black/60 p-4 space-y-3 font-mono">
              <div className="flex justify-between border-b border-white/10 pb-2">
                <span className="text-sand-200/60 font-sans">Empresa:</span>
                <strong className="text-sand-50 font-sans">{modalCredentials.companyName}</strong>
              </div>
              <div className="flex justify-between border-b border-white/10 pb-2">
                <span className="text-sand-200/60 font-sans">Empleado:</span>
                <span className="text-sand-50 font-bold">{modalCredentials.fullName}</span>
              </div>
              <div className="flex justify-between border-b border-white/10 pb-2">
                <span className="text-sand-200/60 font-sans">Puesto / Rol:</span>
                <span className="text-emerald-300 font-bold font-sans">{modalCredentials.roleName}</span>
              </div>
              <div className="flex justify-between border-b border-white/10 pb-2 bg-emerald-950/30 p-2 rounded-xl">
                <span className="text-emerald-300 font-sans font-bold">ID de Usuario:</span>
                <span className="text-emerald-300 font-extrabold text-base tracking-wider">
                  {modalCredentials.employeeCode}
                </span>
              </div>
              <div className="flex justify-between border-b border-white/10 pb-2 bg-white/5 p-2 rounded-xl">
                <span className="text-sand-200/60 font-sans">Contraseña:</span>
                <span className="text-sand-50 font-bold text-sm tracking-wider">
                  {modalCredentials.password}
                </span>
              </div>
              <div className="flex justify-between pt-1">
                <span className="text-sand-200/60 font-sans">Sucursales:</span>
                <span className="text-sand-200 text-right font-sans">{modalCredentials.storeNames}</span>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* ================= MODAL CONFIRMAR SUSPENDER / REACTIVAR EMPLEADO ================= */}
      {confirmToggleEmp && (
        <Modal
          title={confirmToggleEmp.active ? 'Suspender empleado' : 'Reactivar empleado'}
          onClose={() => setConfirmToggleEmp(null)}
          footer={
            <div className="flex gap-2 justify-end w-full">
              <button
                type="button"
                onClick={() => setConfirmToggleEmp(null)}
                className="btn-ghost btn-sm"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => { const emp = confirmToggleEmp; setConfirmToggleEmp(null); await handleToggleStatus(emp) }}
                className="btn-danger btn-sm"
              >
                {confirmToggleEmp.active ? 'Suspender' : 'Reactivar'}
              </button>
            </div>
          }
        >
          <p className="text-sm text-sand-200/80">
            {confirmToggleEmp.active
              ? `¿Suspender inmediatamente el acceso de ${confirmToggleEmp.fullName}? No podrá iniciar sesión ni cobrar en caja.`
              : `¿Reactivar el acceso de ${confirmToggleEmp.fullName}?`}
          </p>
        </Modal>
      )}
    </div>
  )
}
