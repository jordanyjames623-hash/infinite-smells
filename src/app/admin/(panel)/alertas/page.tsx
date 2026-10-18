'use client'

import { useState } from 'react'
import { useAdmin } from '@/components/admin/AdminContext'
import { LiquidCard, Loading, PageTitle, Stat } from '@/components/admin/ui'
import { useLoad } from '@/components/admin/hooks'
import {
  AlertTriangle,
  AlertOctagon,
  Info,
  Check,
  CheckCheck,
  RefreshCw,
  Clock,
  Package,
  Layers,
  Filter,
  Activity,
  Play,
  Copy,
} from 'lucide-react'
import {
  getSystemAlertsAction,
  markAlertReadAction,
  markAllAlertsReadAction,
  type SystemAlert,
} from '@/actions/alerts'

export default function AlertasPage() {
  const { toast } = useAdmin()
  const [filterSeverity, setFilterSeverity] = useState<string>('all')
  const [filterStatus, setFilterStatus] = useState<'unread' | 'all'>('unread')
  const [runningCheck, setRunningCheck] = useState(false)
  const [markingAll, setMarkingAll] = useState(false)
  const [markingId, setMarkingId] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const data = useLoad(async () => {
    const res = await getSystemAlertsAction(100)
    if (!res.success) throw new Error(res.error || 'Error al cargar alertas')
    return res.alerts
  }, [])

  const alerts = data.data ?? []

  const unreadCount = alerts.filter((a) => !a.is_read).length
  const criticalCount = alerts.filter((a) => a.severity === 'critical' && !a.is_read).length
  const warningCount = alerts.filter((a) => a.severity === 'warning' && !a.is_read).length

  const filteredAlerts = alerts.filter((a) => {
    if (filterStatus === 'unread' && a.is_read) return false
    if (filterSeverity !== 'all' && a.severity !== filterSeverity) return false
    return true
  })

  async function handleMarkRead(id: string) {
    setMarkingId(id)
    try {
      const res = await markAlertReadAction(id)
      if (res.success) {
        toast('Alerta marcada como leída', 'ok')
        data.reload()
      } else {
        toast(res.error || 'No se pudo actualizar la alerta', 'err')
      }
    } catch {
      toast('Error al marcar alerta', 'err')
    } finally {
      setMarkingId(null)
    }
  }

  async function handleMarkAllRead() {
    setMarkingAll(true)
    try {
      const res = await markAllAlertsReadAction()
      if (res.success) {
        toast('Todas las alertas marcadas como leídas', 'ok')
        data.reload()
      } else {
        toast(res.error || 'Error al marcar alertas', 'err')
      }
    } catch {
      toast('Error al actualizar alertas', 'err')
    } finally {
      setMarkingAll(false)
    }
  }

  async function handleRunHealthCheck() {
    setRunningCheck(true)
    try {
      const res = await fetch('/api/admin/health-check', { method: 'POST' })
      const json = await res.json()
      if (res.ok) {
        toast(
          `Revisión completada. ${json.alerts_created > 0 ? `${json.alerts_created} nueva(s) alerta(s) creada(s)` : 'Todo en orden sin novedades'}.`,
          'ok',
        )
        data.reload()
      } else {
        toast(json.error || 'Error en revisión de salud', 'err')
      }
    } catch {
      toast('Error al ejecutar health-check', 'err')
    } finally {
      setRunningCheck(false)
    }
  }

  function handleCopy(id: string, text: string) {
    navigator.clipboard.writeText(text)
    setCopiedId(id)
    setTimeout(() => setCopiedId(null), 2000)
  }

  return (
    <div className="space-y-8 animate-fade-in pb-12">
      <PageTitle
        title="Alertas & Monitoreo del Negocio"
        sub="Detección preventiva de pedidos duplicados, órdenes trabadas, stock negativo y anomalías de ventas"
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={runningCheck}
              onClick={handleRunHealthCheck}
              className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 px-3.5 py-2 text-xs font-semibold text-emerald-300 transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {runningCheck ? <RefreshCw size={13} className="animate-spin" /> : <Play size={13} />}
              <span>{runningCheck ? 'Analizando…' : 'Ejecutar revisión ahora'}</span>
            </button>
            {unreadCount > 0 && (
              <button
                type="button"
                disabled={markingAll}
                onClick={handleMarkAllRead}
                className="rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/10 px-3.5 py-2 text-xs font-semibold text-sand-200 hover:text-white transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <CheckCheck size={14} />
                <span>Marcar todas como leídas</span>
              </button>
            )}
          </div>
        }
      />

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <Stat
          label="Alertas No Leídas"
          value={unreadCount}
          sub={unreadCount === 0 ? 'Sin alertas pendientes' : 'Requieren atención'}
        />
        <Stat
          label="Críticas (Peligro)"
          value={criticalCount}
          sub="Stock negativo o errores graves"
        />
        <Stat
          label="Advertencias"
          value={warningCount}
          sub="Pedidos trabados o duplicados"
        />
        <Stat
          label="Frecuencia Cron"
          value="30 min"
          sub="Monitoreo en segundo plano"
        />
      </div>

      {/* Filtros */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.02] p-3 backdrop-blur-xl">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-xl bg-black/40 p-1 border border-white/10 text-xs">
            <button
              type="button"
              onClick={() => setFilterStatus('unread')}
              className={`rounded-lg px-3 py-1 font-semibold transition ${
                filterStatus === 'unread'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                  : 'text-sand-200/60 hover:text-white'
              }`}
            >
              No leídas ({unreadCount})
            </button>
            <button
              type="button"
              onClick={() => setFilterStatus('all')}
              className={`rounded-lg px-3 py-1 font-semibold transition ${
                filterStatus === 'all'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                  : 'text-sand-200/60 hover:text-white'
              }`}
            >
              Todas ({alerts.length})
            </button>
          </div>

          <div className="flex items-center gap-2 pl-2">
            <Filter size={14} className="text-sand-200/40" />
            <select
              value={filterSeverity}
              onChange={(e) => setFilterSeverity(e.target.value)}
              className="rounded-xl border border-white/10 bg-black/40 px-3 py-1.5 text-xs text-sand-100 outline-none"
            >
              <option value="all" className="bg-army-950 text-white">Todas las severidades</option>
              <option value="critical" className="bg-army-950 text-white">Solo Críticas</option>
              <option value="warning" className="bg-army-950 text-white">Solo Advertencias</option>
              <option value="info" className="bg-army-950 text-white">Solo Informativas</option>
            </select>
          </div>
        </div>

        <button
          type="button"
          onClick={() => data.reload()}
          className="text-xs text-sand-200/60 hover:text-white transition flex items-center gap-1.5 self-end sm:self-auto cursor-pointer"
        >
          <RefreshCw size={12} className={data.loading ? 'animate-spin' : ''} />
          <span>Actualizar lista</span>
        </button>
      </div>

      {/* Lista de Alertas */}
      {data.loading && !data.data ? (
        <Loading error={data.error} />
      ) : filteredAlerts.length === 0 ? (
        <LiquidCard className="text-center py-16 space-y-3">
          <div className="grid h-12 w-12 place-items-center rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 mx-auto">
            <Check size={24} />
          </div>
          <h3 className="font-display text-lg font-bold text-sand-50">
            {filterStatus === 'unread' ? '¡Todo limpio y bajo control!' : 'No hay alertas registradas'}
          </h3>
          <p className="text-xs text-sand-200/60 max-w-md mx-auto">
            {filterStatus === 'unread'
              ? 'No tienes alertas pendientes de revisión. El sistema ejecuta health-checks automáticos cada 30 minutos.'
              : 'El sistema no ha generado alertas con los filtros seleccionados.'}
          </p>
        </LiquidCard>
      ) : (
        <div className="space-y-3">
          {filteredAlerts.map((alert) => {
            const isCritical = alert.severity === 'critical'
            const isWarning = alert.severity === 'warning'

            return (
              <div
                key={alert.id}
                className={`group relative overflow-hidden rounded-2xl border p-4 sm:p-5 transition-all backdrop-blur-xl ${
                  alert.is_read
                    ? 'border-white/[0.06] bg-white/[0.01] opacity-75'
                    : isCritical
                    ? 'border-red-500/30 bg-red-950/20 shadow-lg shadow-red-950/10'
                    : isWarning
                    ? 'border-amber-500/30 bg-amber-950/20 shadow-lg shadow-amber-950/10'
                    : 'border-blue-500/30 bg-blue-950/20'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="flex items-start gap-3.5">
                    {/* Icono de Severidad */}
                    <div
                      className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl border ${
                        isCritical
                          ? 'border-red-500/40 bg-red-500/20 text-red-400'
                          : isWarning
                          ? 'border-amber-500/40 bg-amber-500/20 text-amber-400'
                          : 'border-blue-500/40 bg-blue-500/20 text-blue-400'
                      }`}
                    >
                      {isCritical ? (
                        <AlertOctagon size={20} />
                      ) : isWarning ? (
                        <AlertTriangle size={20} />
                      ) : (
                        <Info size={20} />
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        {/* Badge de severidad */}
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wider border ${
                            isCritical
                              ? 'border-red-500/40 bg-red-500/20 text-red-300'
                              : isWarning
                              ? 'border-amber-500/40 bg-amber-500/20 text-amber-300'
                              : 'border-blue-500/40 bg-blue-500/20 text-blue-300'
                          }`}
                        >
                          {alert.severity}
                        </span>

                        {/* Tipo de evento */}
                        <span className="rounded-full bg-white/[0.04] border border-white/10 px-2.5 py-0.5 text-[10px] font-mono text-sand-200/70">
                          {alert.type}
                        </span>

                        {alert.is_read && (
                          <span className="text-[10px] text-sand-200/40 italic">
                            (Leída)
                          </span>
                        )}
                      </div>

                      <h4 className="font-semibold text-sm text-sand-50 leading-snug">
                        {alert.title}
                      </h4>

                      {/* Detalles en formato amigable */}
                      {alert.detail && Object.keys(alert.detail).length > 0 && (
                        <div className="mt-2 rounded-xl bg-black/40 p-2.5 border border-white/[0.08] text-xs font-mono text-sand-200/80 space-y-1">
                          {Object.entries(alert.detail).map(([k, v]) => (
                            <div key={k} className="flex flex-wrap items-baseline gap-2">
                              <span className="text-sand-200/40 uppercase text-[10px] font-bold tracking-wider">{k}:</span>
                              <span className="text-sand-100 font-semibold">{typeof v === 'object' ? JSON.stringify(v) : String(v)}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      <span className="block text-[11px] text-sand-200/40 font-mono pt-1">
                        {new Date(alert.created_at).toLocaleString('es-DO', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </span>
                    </div>
                  </div>

                  {/* Acciones */}
                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-start pt-2 sm:pt-0">
                    {!alert.is_read && (
                      <button
                        type="button"
                        disabled={markingId === alert.id}
                        onClick={() => handleMarkRead(alert.id)}
                        className="rounded-xl border border-white/15 bg-white/[0.04] hover:bg-white/10 px-3 py-1.5 text-xs text-sand-100 hover:text-white transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Check size={13} className="text-emerald-400" />
                        <span>Marcar leída</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleCopy(alert.id, JSON.stringify(alert, null, 2))}
                      className="rounded-xl border border-white/10 bg-white/[0.02] hover:bg-white/[0.06] p-1.5 text-sand-200/50 hover:text-sand-50 transition cursor-pointer"
                      title="Copiar JSON de alerta"
                    >
                      {copiedId === alert.id ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
