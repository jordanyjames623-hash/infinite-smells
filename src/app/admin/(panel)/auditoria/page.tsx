'use client'

import { useState } from 'react'
import { useAdmin } from '@/components/admin/AdminContext'
import { Badge, LiquidCard, Loading, Modal, PageTitle, Stat, td, th } from '@/components/admin/ui'
import { rows, useLoad } from '@/components/admin/hooks'
import { Activity, Eye, Filter, Lock, Search, ShieldCheck } from 'lucide-react'
import type { AuditLog } from '@/lib/types'

function getLogModule(log: any): string {
  if (log?.modulo && String(log.modulo).trim()) return log.modulo
  if (log?.module && String(log.module).trim()) return log.module
  if (log?.table_name) return log.table_name
  const act = (log?.accion || log?.action || '').toLowerCase()
  if (act.includes('producto') || act.includes('product')) return 'productos'
  if (act.includes('proveedor') || act.includes('supplier')) return 'proveedores'
  if (act.includes('cliente') || act.includes('customer')) return 'clientes'
  if (act.includes('categor') || act.includes('category')) return 'categorías'
  if (act.includes('cotiza') || act.includes('quote')) return 'cotizaciones'
  if (act.includes('orden') || act.includes('order')) return 'pedidos'
  if (act.includes('login') || act.includes('logout') || act.includes('auth')) return 'seguridad'
  const sample = log?.detalle || log?.new_values || log?.old_values
  if (sample) {
    if (sample.sku || sample.price || sample.brand) return 'productos'
    if (sample.rnc || sample.contact_name) return 'proveedores'
    if (sample.customer_name || sample.order_number) return 'cotizaciones'
  }
  return 'general'
}

function formatLogUser(log: any): string {
  if (log?.usuario_email && String(log.usuario_email).includes('@')) {
    return log.usuario_email
  }
  if (log?.changed_by && String(log.changed_by).includes('@')) {
    return log.changed_by
  }
  const u = log?.usuario_email || log?.changed_by || log?.usuario_id || log?.user_id
  if (!u) return 'Personal Admin'
  // Si es un UUID crudo de 36 caracteres, mostrar "Personal Admin"
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(u).trim())) {
    return 'Personal Admin'
  }
  return String(u)
}

function getLogOldValues(log: any): any {
  if (log?.old_data && typeof log.old_data === 'object' && Object.keys(log.old_data).length > 0) return log.old_data
  if (log?.old_values && typeof log.old_values === 'object' && Object.keys(log.old_values).length > 0) return log.old_values
  if (log?.detalle?.old_values) return log.detalle.old_values
  if (log?.detalle?.cambios) return log.detalle.cambios
  const act = (log?.action || log?.accion || '').toLowerCase()
  if (act.includes('delete') || act.includes('eliminar')) {
    return log?.old_data || log?.detalle || log?.old_values || null
  }
  return null
}

function getLogDetail(log: any): any {
  if (log?.new_data && typeof log.new_data === 'object' && Object.keys(log.new_data).length > 0) return log.new_data
  if (log?.detalle && typeof log.detalle === 'object' && Object.keys(log.detalle).length > 0) return log.detalle
  if (log?.new_values && typeof log.new_values === 'object' && Object.keys(log.new_values).length > 0) return log.new_values
  if (log?.old_data && typeof log.old_data === 'object' && Object.keys(log.old_data).length > 0) return log.old_data
  if (log?.old_values && typeof log.old_values === 'object' && Object.keys(log.old_values).length > 0) return log.old_values
  return null
}

export default function AuditoriaPage() {
  const { supabase, companyId } = useAdmin()
  const [search, setSearch] = useState('')
  const [selectedModule, setSelectedModule] = useState('')
  const [selectedLog, setSelectedLog] = useState<AuditLog | null>(null)

  // Carga de logs de auditoría sin restricciones temporales (incluye hoy y todo el historial reciente)
  const data = useLoad(async () => {
    let q = supabase
      .from('audit_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200)

    const { data: logs, error } = await q
    if (error) {
      console.error('[AUDITORIA] Error consultando audit_logs:', error)
      throw new Error(error.message)
    }
    return logs || []
  }, [companyId])

  const logs = data.data ?? []

  const FIXED_MODULES = [
    'productos',
    'proveedores',
    'clientes',
    'categorias',
    'cotizaciones',
    'pedidos',
    'ofertas',
    'cupones',
    'empleados',
    'caja',
    'seguridad',
  ]

  const modules = Array.from(
    new Set([
      ...FIXED_MODULES,
      ...logs.map((l: any) => getLogModule(l)).filter(Boolean),
    ])
  ).sort()

  const filteredLogs = logs.filter((l: any) => {
    const act = (l.accion || l.action || '').toLowerCase()
    const mod = getLogModule(l).toLowerCase()
    const usr = formatLogUser(l).toLowerCase()
    const reg = (l.registro_id || l.entity_id || l.record_id || '').toLowerCase()
    const qTerm = search.toLowerCase()
    const matchesSearch = !qTerm || act.includes(qTerm) || mod.includes(qTerm) || usr.includes(qTerm) || reg.includes(qTerm)
    const matchesModule =
      !selectedModule ||
      mod === selectedModule.toLowerCase() ||
      (selectedModule.toLowerCase() === 'pedidos' && (mod === 'orders' || mod === 'pedido')) ||
      (selectedModule.toLowerCase() === 'cotizaciones' && (mod === 'orders' || mod === 'cotizacion')) ||
      (selectedModule.toLowerCase() === 'productos' && (mod === 'products' || mod === 'producto')) ||
      (selectedModule.toLowerCase() === 'proveedores' && (mod === 'suppliers' || mod === 'proveedor'))
    return matchesSearch && matchesModule
  })

  return (
    <div className="space-y-8">
      <PageTitle
        title="Centro de Auditoría & Trazabilidad"
        sub="Registro inmutable de acciones críticas, modificaciones de precios, permisos y eventos de seguridad"
      />

      {/* Tarjetas KPI */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Stat label="Eventos Auditados" value={logs.length} sub="últimos 100 registros en vivo" />
        <Stat label="Módulos con Actividad" value={modules.length} sub="áreas operativas auditadas" />
        <Stat label="Políticas de Integridad" value="Activas" sub="trazabilidad inmutable activada" />
      </div>

      {/* Filtros */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.02] p-3 backdrop-blur-xl">
        <div className="flex items-center gap-3">
          <Filter size={15} className="text-sand-200/50 ml-1" />
          <select
            value={selectedModule}
            onChange={(e) => setSelectedModule(e.target.value)}
            className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs text-sand-100 outline-none"
          >
            <option value="" className="bg-army-950 text-white">
              Todos los módulos
            </option>
            {modules.map((m) => (
              <option key={m} value={m} className="bg-army-950 text-white">
                {m}
              </option>
            ))}
          </select>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-sand-200/40" />
          <input
            type="text"
            placeholder="Buscar por acción o usuario..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-xl border border-white/10 bg-white/[0.03] pl-9 pr-3 py-1.5 text-xs text-sand-100 placeholder:text-sand-200/30 outline-none focus:border-white/20"
          />
        </div>
      </div>

      {/* Alerta visible si hay error en Supabase / RLS */}
      {data.error && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-950/40 p-4 text-xs text-rose-200 animate-fade-in">
          <p className="font-bold text-rose-300">Aviso de Auditoría en Supabase:</p>
          <p className="font-mono mt-1 text-[11px]">{data.error}</p>
          <p className="mt-2 text-sand-200/70">
            Ejecuta el script SQL de auditoría en el SQL Editor de tu proyecto Supabase para habilitar la tabla y sus permisos RLS.
          </p>
        </div>
      )}

      {/* Tabla de Logs */}
      {data.loading && !data.data ? (
        <Loading error={data.error} />
      ) : (
        <LiquidCard>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-sand-100">
              <thead>
                <tr className="border-b border-white/[0.08]">
                  <th className={th}>FECHA & HORA</th>
                  <th className={th}>USUARIO</th>
                  <th className={th}>MÓDULO</th>
                  <th className={th}>ACCIÓN REALIZADA</th>
                  <th className={`${th} text-right`}>DETALLE</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {filteredLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-sm text-sand-200/40">
                      No hay registros de auditoría registrados en este período.
                    </td>
                  </tr>
                ) : (
                  filteredLogs.map((log: any) => (
                    <tr key={log.id} className="hover:bg-white/[0.02] transition">
                      <td className={`${td} text-xs text-sand-200/60 font-mono`}>
                        {new Date(log.created_at).toLocaleDateString('es-DO', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </td>
                      <td className={`${td} text-xs font-mono text-sand-200/70 truncate max-w-[140px]`}>
                        {formatLogUser(log)}
                      </td>
                      <td className={td}>
                        <Badge tone="blue">{getLogModule(log)}</Badge>
                      </td>
                      <td className={`${td} font-medium text-sand-50`}>{log.accion || log.action || 'Evento'}</td>
                      <td className={`${td} text-right`}>
                        <button
                          type="button"
                          onClick={() => setSelectedLog(log)}
                          className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-1 text-xs text-sand-200/70 hover:bg-white/10 hover:text-white transition cursor-pointer"
                        >
                          <Eye size={12} /> Ver detalle
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </LiquidCard>
      )}

      {/* Modal Detalle de Auditoría */}
      {selectedLog && (
        <Modal
          title="Detalle del Evento de Auditoría"
          onClose={() => setSelectedLog(null)}
          wide
          footer={
            <button
              type="button"
              onClick={() => setSelectedLog(null)}
              className="rounded-full bg-white/10 px-5 py-2 text-xs font-semibold text-sand-50 hover:bg-white/20"
            >
              Cerrar
            </button>
          }
        >
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-3 gap-4 rounded-2xl border border-white/10 bg-white/[0.02] p-4">
              <div>
                <span className="text-sand-200/50 uppercase tracking-wider block font-semibold">Acción</span>
                <p className="text-sm font-bold text-sand-50 mt-0.5">{(selectedLog as any).accion || selectedLog.action || 'Evento'}</p>
              </div>
              <div>
                <span className="text-sand-200/50 uppercase tracking-wider block font-semibold">Módulo</span>
                <p className="text-sm font-bold text-sand-50 mt-0.5">{getLogModule(selectedLog)}</p>
              </div>
              <div>
                <span className="text-sand-200/50 uppercase tracking-wider block font-semibold">Usuario</span>
                <p className="text-sm font-mono text-sand-50 mt-0.5 truncate">{formatLogUser(selectedLog)}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Valores Anteriores */}
              <div className="rounded-2xl border border-white/10 bg-black/40 p-4">
                <span className="text-rose-300 font-semibold uppercase tracking-wider block mb-2">
                  Estado Anterior
                </span>
                <pre className="overflow-x-auto font-mono text-[11px] text-sand-200/70 p-2 rounded bg-black/30">
                  {getLogOldValues(selectedLog)
                    ? JSON.stringify(getLogOldValues(selectedLog), null, 2)
                    : '— Ninguno —'}
                </pre>
              </div>

              {/* Valores Nuevos / Detalle */}
              <div className="rounded-2xl border border-white/10 bg-black/40 p-4">
                <span className="text-emerald-300 font-semibold uppercase tracking-wider block mb-2">
                  Datos Nuevos / Detalle
                </span>
                <pre className="overflow-x-auto font-mono text-[11px] text-sand-200/70 p-2 rounded bg-black/30">
                  {getLogDetail(selectedLog)
                    ? JSON.stringify(getLogDetail(selectedLog), null, 2)
                    : '— Ninguno —'}
                </pre>
              </div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
