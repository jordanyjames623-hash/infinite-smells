'use client'

import { useState, useMemo, useEffect } from 'react'
import { useAdmin } from '@/components/admin/AdminContext'
import { Badge, Field, LiquidCard, Loading, Modal, PageTitle, Stat, td, th } from '@/components/admin/ui'
import { useLoad } from '@/components/admin/hooks'
import { money } from '@/lib/format'
import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  Coins,
  CheckCircle2,
  Lock,
  Plus,
  Unlock,
  User,
  Users,
  Wallet,
} from 'lucide-react'
import type { CashMovement, CashShift } from '@/lib/types'
import {
  openCashShiftAction,
  addCashMovementAction,
  closeCashShiftAction,
  fetchCashShiftDataAction,
} from '@/actions/cash'

export default function CajaPage() {
  const { companyId, storeId, stores, profile, toast } = useAdmin()

  // Modales
  const [modalOpenShift, setModalOpenShift] = useState(false)
  const [modalCloseShift, setModalCloseShift] = useState(false)
  const [modalMovement, setModalMovement] = useState(false)

  // Estados de Apertura con desglose de billetes y cajero asignado
  const [assignedCashierId, setAssignedCashierId] = useState('')
  const [b2000, setB2000] = useState<string>('')
  const [b1000, setB1000] = useState<string>('')
  const [b500, setB500] = useState<string>('')
  const [b200, setB200] = useState<string>('')
  const [b100, setB100] = useState<string>('')
  const [b50, setB50] = useState<string>('')
  const [coins, setCoins] = useState<string>('')
  const [openNotes, setOpenNotes] = useState('')

  // Estados de Movimiento manual
  const [moveType, setMoveType] = useState<'in' | 'out'>('out')
  const [moveAmount, setMoveAmount] = useState('')
  const [moveReason, setMoveReason] = useState('')

  // Estados de Cierre de Caja
  const [actualCash, setActualCash] = useState('')
  const [closeNotes, setCloseNotes] = useState('')

  // Carga de datos con acción de servidor para bypass de RLS y garantía de visualización
  const data = useLoad(async () => {
    return fetchCashShiftDataAction({ storeId, companyId })
  }, [companyId, storeId])

  const activeShift = (data.data?.activeShift as CashShift | null) ?? null
  const movements = (data.data?.movements as CashMovement[]) ?? []
  const history = (data.data?.history as any[]) ?? []
  const profiles = (data.data?.profiles as any[]) ?? []

  // Inicializar cajero por defecto con el usuario actual logueado
  useEffect(() => {
    if (!assignedCashierId && profile?.id) {
      setAssignedCashierId(profile.id)
    }
  }, [profile, assignedCashierId])

  // Cálculo en tiempo real del fondo inicial según billetes y menudos
  const calculatedTotalFund = useMemo(() => {
    const q2000 = Number(b2000) || 0
    const q1000 = Number(b1000) || 0
    const q500 = Number(b500) || 0
    const q200 = Number(b200) || 0
    const q100 = Number(b100) || 0
    const q50 = Number(b50) || 0
    const qCoins = Number(coins) || 0

    return (
      q2000 * 2000 +
      q1000 * 1000 +
      q500 * 500 +
      q200 * 200 +
      q100 * 100 +
      q50 * 50 +
      qCoins
    )
  }, [b2000, b1000, b500, b200, b100, b50, coins])

  // Cálculos de balance del turno activo
  const cashIn = movements.filter((m) => m.type === 'in').reduce((s, m) => s + Number(m.amount || 0), 0)
  const cashOut = movements.filter((m) => m.type === 'out').reduce((s, m) => s + Number(m.amount || 0), 0)
  const calculatedExpected = Number(activeShift?.initial_cash || 0) + cashIn - cashOut

  // Extraer nombre del cajero responsable del turno
  const currentCashierName = useMemo(() => {
    if (!activeShift) return ''
    if ((activeShift as any).cashier?.full_name) return (activeShift as any).cashier.full_name
    const match = activeShift.notes?.match(/Cajero:\s*([^·\n]+)/)
    if (match) return match[1].trim()
    const prof = profiles.find((p) => p.id === activeShift.user_id)
    return prof?.full_name || prof?.email || 'Personal en Turno'
  }, [activeShift, profiles])

  async function handleOpenShift(e: React.FormEvent) {
    e.preventDefault()
    if (!storeId) return toast('Selecciona una sucursal para abrir turno', 'err')
    if (calculatedTotalFund <= 0) return toast('Ingresa al menos una cantidad de billetes o menudos para el fondo inicial', 'err')

    const cashier = profiles.find((p) => p.id === assignedCashierId) || profile

    try {
      const res = await openCashShiftAction({
        companyId,
        storeId,
        initialCash: calculatedTotalFund,
        userId: assignedCashierId || profile.id,
        cashierName: cashier?.full_name || cashier?.email || 'Cajero',
        notes: openNotes.trim() || null,
        denominations: {
          b2000: Number(b2000) || 0,
          b1000: Number(b1000) || 0,
          b500: Number(b500) || 0,
          b200: Number(b200) || 0,
          b100: Number(b100) || 0,
          b50: Number(b50) || 0,
          coins: Number(coins) || 0,
        },
      })

      if (!res.success) {
        return toast(res.error || 'Error al abrir caja', 'err')
      }

      toast('Turno de caja abierto correctamente con su arqueo inicial')
      setModalOpenShift(false)
      // Reset campos de apertura
      setB2000('')
      setB1000('')
      setB500('')
      setB200('')
      setB100('')
      setB50('')
      setCoins('')
      setOpenNotes('')
      data.reload()
    } catch (e: any) {
      toast(e?.message || 'Error al abrir caja', 'err')
    }
  }

  async function handleAddMovement(e: React.FormEvent) {
    e.preventDefault()
    if (!activeShift) return
    const amt = Number(moveAmount) || 0
    if (amt <= 0) return toast('El monto debe ser mayor a 0', 'err')
    if (!moveReason.trim()) return toast('Debes especificar el motivo del movimiento', 'err')

    try {
      const res = await addCashMovementAction({
        shiftId: activeShift.id,
        type: moveType,
        amount: amt,
        reason: moveReason.trim(),
      })
      if (!res.success) {
        return toast(res.error || 'Error al registrar movimiento', 'err')
      }
      toast('Movimiento de caja asentado')
      setModalMovement(false)
      setMoveAmount('')
      setMoveReason('')
      data.reload()
    } catch (e: any) {
      toast(e?.message || 'Error al registrar movimiento', 'err')
    }
  }

  async function handleCloseShift(e: React.FormEvent) {
    e.preventDefault()
    if (!activeShift) return
    const actual = Number(actualCash) || 0

    try {
      const res = await closeCashShiftAction({
        shiftId: activeShift.id,
        actualCash: actual,
        calculatedExpected,
        notes: closeNotes.trim() || null,
      })
      if (!res.success) {
        return toast(res.error || 'Error al cerrar caja', 'err')
      }
      toast(`Turno cerrado con éxito. Diferencia: ${money(res.difference ?? 0)}`)
      setModalCloseShift(false)
      setActualCash('')
      setCloseNotes('')
      data.reload()
    } catch (e: any) {
      toast(e?.message || 'Error al cerrar caja', 'err')
    }
  }

  const currentStoreName = stores.find((s) => s.id === storeId)?.name ?? 'Sucursal actual'

  return (
    <div className="space-y-8 animate-fade-in">
      <PageTitle
        title="Caja & Turnos de Mostrador"
        sub={`Control de efectivo, arqueos y movimientos de caja en ${currentStoreName}`}
        actions={
          activeShift ? (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setModalMovement(true)}
                className="rounded-full border border-white/15 bg-white/[0.04] px-4 py-2 text-xs font-semibold text-sand-200 hover:bg-white/10 transition"
              >
                <Plus size={14} className="inline mr-1" /> Entrada / Retiro
              </button>
              <button
                type="button"
                onClick={() => {
                  setActualCash(String(calculatedExpected))
                  setModalCloseShift(true)
                }}
                className="rounded-full border border-rose-500/30 bg-rose-500/15 px-4 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 transition"
              >
                <Lock size={14} className="inline mr-1" /> Arqueo & Cierre de Caja
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setModalOpenShift(true)}
              className="btn-primary flex items-center gap-1.5 shadow-lift"
            >
              <Unlock size={15} /> Abrir Turno de Caja
            </button>
          )
        }
      />

      {data.loading && !data.data ? (
        <Loading error={data.error} />
      ) : activeShift ? (
        <>
          {/* BANNER DEL TURNO ACTIVO CON CAJERO ASIGNADO */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-emerald-500/30 bg-emerald-950/25 p-5 backdrop-blur-xl shadow-lift">
            <div className="flex items-center gap-3.5">
              <div className="grid h-12 w-12 place-items-center rounded-2xl border border-emerald-500/40 bg-emerald-500/20 text-emerald-300">
                <Banknote size={24} />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-display text-xl font-bold text-sand-50">Turno de Caja Abierto</h2>
                  <span className="flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" /> Operando
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-sand-200/70 mt-1">
                  <span className="flex items-center gap-1 font-semibold text-emerald-300">
                    <User size={13} /> Cajero: {currentCashierName}
                  </span>
                  <span>•</span>
                  <span>Sucursal: <strong>{currentStoreName}</strong></span>
                  <span>•</span>
                  <span>
                    Apertura:{' '}
                    {new Date(activeShift.opened_at).toLocaleTimeString('es-DO', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setModalMovement(true)}
                className="rounded-2xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-sand-100 hover:bg-white/10 transition"
              >
                <Plus size={14} className="inline mr-1 text-emerald-400" /> Registrar Movimiento
              </button>
              <button
                type="button"
                onClick={() => {
                  setActualCash(String(calculatedExpected))
                  setModalCloseShift(true)
                }}
                className="rounded-2xl border border-rose-500/30 bg-rose-600/20 px-3.5 py-2 text-xs font-bold text-rose-200 hover:bg-rose-600/30 transition shadow-sm"
              >
                <Lock size={14} className="inline mr-1" /> Cerrar Caja
              </button>
            </div>
          </div>

          {/* Métricas del Turno Activo */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <Stat label="Fondo Inicial" value={money(activeShift.initial_cash)} sub="apertura de turno" />
            <Stat label="Ingresos Manuales" value={money(cashIn)} sub="aportes de cambio" />
            <Stat label="Retiros de Caja" value={money(cashOut)} sub="salidas / pagos" />
            <div className="relative isolate overflow-hidden rounded-3xl border border-emerald-500/30 bg-emerald-950/20 p-6 backdrop-blur-2xl shadow-lift">
              <p className="text-[11px] font-semibold uppercase tracking-widest text-emerald-300">
                Efectivo Esperado en Caja
              </p>
              <p className="mt-3 font-display text-3xl font-semibold tracking-tight text-emerald-100 sm:text-4xl tabular-nums">
                {money(calculatedExpected)}
              </p>
              <p className="mt-1.5 text-xs text-emerald-300/60">Balance calculado en tiempo real</p>
            </div>
          </div>

          {/* Movimientos del Turno */}
          <LiquidCard>
            <div className="mb-4 flex items-center justify-between border-b border-white/[0.08] pb-3">
              <h3 className="font-display text-xl font-semibold text-sand-50">Movimientos del Turno</h3>
              <span className="text-xs text-sand-200/50">
                Turno aperturado a las{' '}
                {new Date(activeShift.opened_at).toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm text-sand-100">
                <thead>
                  <tr className="border-b border-white/[0.08]">
                    <th className={th}>HORA</th>
                    <th className={th}>TIPO</th>
                    <th className={th}>MOTIVO</th>
                    <th className={`${th} text-right`}>MONTO</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04]">
                  {movements.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-sm text-sand-200/40">
                        No hay movimientos manuales registrados en este turno.
                      </td>
                    </tr>
                  ) : (
                    movements.map((m) => (
                      <tr key={m.id} className="hover:bg-white/[0.02] transition">
                        <td className={`${td} text-xs text-sand-200/60 font-mono`}>
                          {new Date(m.created_at).toLocaleTimeString('es-DO', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                        <td className={td}>
                          {m.type === 'in' ? (
                            <span className="inline-flex items-center gap-1 text-emerald-300 text-xs font-semibold">
                              <ArrowDownRight size={14} /> Entrada
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-rose-300 text-xs font-semibold">
                              <ArrowUpRight size={14} /> Retiro
                            </span>
                          )}
                        </td>
                        <td className={`${td} text-sand-50 font-medium`}>{m.reason}</td>
                        <td
                          className={`${td} text-right font-mono font-bold ${
                            m.type === 'in' ? 'text-emerald-300' : 'text-rose-300'
                          }`}
                        >
                          {m.type === 'in' ? '+' : '-'} {money(m.amount)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </LiquidCard>
        </>
      ) : (
        <LiquidCard className="text-center py-12">
          <Wallet className="mx-auto h-12 w-12 text-sand-200/40 mb-3" />
          <h2 className="font-display text-2xl font-semibold text-sand-50">Caja cerrada en esta sucursal</h2>
          <p className="mt-2 text-sm text-sand-200/60 max-w-sm mx-auto">
            Abre el turno indicando el fondo inicial con el desglose de billetes y asigna el cajero responsable para comenzar a facturar en el POS.
          </p>
          <button
            type="button"
            onClick={() => setModalOpenShift(true)}
            className="btn-primary mt-6 inline-flex items-center gap-2 shadow-lift"
          >
            <Unlock size={16} /> Abrir Turno de Caja
          </button>
        </LiquidCard>
      )}

      {/* Historial de Turnos Cerrados */}
      {history.length > 0 && (
        <LiquidCard>
          <h3 className="font-display text-xl font-semibold text-sand-50 mb-4 border-b border-white/[0.08] pb-3">
            Historial de Arqueos & Cortes Anteriores
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-sand-100">
              <thead>
                <tr className="border-b border-white/[0.08]">
                  <th className={th}>FECHA CIERRE</th>
                  <th className={th}>CAJERO</th>
                  <th className={`${th} text-right`}>FONDO INICIAL</th>
                  <th className={`${th} text-right`}>ESPERADO</th>
                  <th className={`${th} text-right`}>CONTADO REAL</th>
                  <th className={`${th} text-right`}>DIFERENCIA</th>
                  <th className={th}>ESTADO</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {history.map((h) => {
                  const diff = Number(h.difference || 0)
                  const isClean = diff === 0
                  const isPositive = diff > 0

                  const histCashier =
                    h.cashier?.full_name ||
                    profiles.find((p) => p.id === h.user_id)?.full_name ||
                    'Cajero'

                  return (
                    <tr key={h.id} className="hover:bg-white/[0.02] transition">
                      <td className={`${td} text-xs text-sand-200/60`}>
                        {h.closed_at
                          ? new Date(h.closed_at).toLocaleDateString('es-DO', {
                              day: '2-digit',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : '—'}
                      </td>
                      <td className={`${td} text-xs font-semibold text-sand-100`}>
                        {histCashier}
                      </td>
                      <td className={`${td} text-right font-mono text-sand-200/70`}>{money(h.initial_cash)}</td>
                      <td className={`${td} text-right font-mono text-sand-200/80`}>{money(h.expected_cash)}</td>
                      <td className={`${td} text-right font-mono font-bold text-sand-50`}>
                        {money(h.actual_cash ?? h.expected_cash)}
                      </td>
                      <td
                        className={`${td} text-right font-mono font-bold ${
                          isClean ? 'text-emerald-300' : isPositive ? 'text-sky-300' : 'text-rose-300'
                        }`}
                      >
                        {isClean ? 'RD$0.00' : isPositive ? `+${money(diff)}` : money(diff)}
                      </td>
                      <td className={td}>
                        {isClean ? (
                          <Badge tone="green">Cuadrada</Badge>
                        ) : (
                          <Badge tone={isPositive ? 'blue' : 'red'}>
                            {isPositive ? 'Sobrante' : 'Faltante'}
                          </Badge>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </LiquidCard>
      )}

      {/* MODAL APERTURA DE TURNO CON DESGLOSE DE BILLETES Y ASIGNACIÓN DE CAJERO */}
      {modalOpenShift && (
        <Modal
          title="Abrir Turno de Caja"
          onClose={() => setModalOpenShift(false)}
          footer={
            <div className="flex items-center justify-center gap-3 w-full">
              <button
                type="button"
                onClick={() => setModalOpenShift(false)}
                className="rounded-full border border-white/10 px-4 py-2 text-xs font-semibold text-sand-200 hover:bg-white/10"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleOpenShift}
                disabled={calculatedTotalFund <= 0}
                className="btn-primary !px-6 !py-2 text-xs disabled:opacity-50"
              >
                Confirmar Apertura ({money(calculatedTotalFund)})
              </button>
            </div>
          }
        >
          <form onSubmit={handleOpenShift} className="space-y-5">
            {/* SELECCIÓN DE EMPLEADO / CAJERO ASIGNADO */}
            <Field label="Empleado / Cajero Responsable *">
              <select
                value={assignedCashierId}
                onChange={(e) => setAssignedCashierId(e.target.value)}
                className="field !border-white/10 !bg-white/5 !text-sand-50 font-semibold cursor-pointer"
              >
                {profiles.map((p) => (
                  <option key={p.id} value={p.id} className="bg-army-950 text-white">
                    {p.full_name || p.email} ({p.role})
                  </option>
                ))}
              </select>
            </Field>

            {/* DESGLOSE DETALLADO DE BILLETES Y MENUDOS */}
            <div className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.02] p-4">
              <div className="flex items-center justify-between border-b border-white/10 pb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-sand-200/70 flex items-center gap-1.5">
                  <Banknote size={15} className="text-emerald-400" /> Desglose de Billetes y Monedas
                </span>
                <span className="text-[10px] text-sand-200/50">Digita la cantidad de cada denominación</span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {/* 2000 */}
                <div className="rounded-xl border border-white/5 bg-black/30 p-2.5 space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-bold text-sand-50">RD$ 2,000</span>
                    <span className="font-mono text-emerald-400 text-[11px]">
                      {money((Number(b2000) || 0) * 2000)}
                    </span>
                  </div>
                  <input
                    type="number"
                    min="0"
                    placeholder="Cantidad"
                    value={b2000}
                    onChange={(e) => setB2000(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-center font-mono font-bold text-sand-50 text-xs outline-none focus:border-emerald-500"
                  />
                </div>

                {/* 1000 */}
                <div className="rounded-xl border border-white/5 bg-black/30 p-2.5 space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-bold text-sand-50">RD$ 1,000</span>
                    <span className="font-mono text-emerald-400 text-[11px]">
                      {money((Number(b1000) || 0) * 1000)}
                    </span>
                  </div>
                  <input
                    type="number"
                    min="0"
                    placeholder="Cantidad"
                    value={b1000}
                    onChange={(e) => setB1000(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-center font-mono font-bold text-sand-50 text-xs outline-none focus:border-emerald-500"
                  />
                </div>

                {/* 500 */}
                <div className="rounded-xl border border-white/5 bg-black/30 p-2.5 space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-bold text-sand-50">RD$ 500</span>
                    <span className="font-mono text-emerald-400 text-[11px]">
                      {money((Number(b500) || 0) * 500)}
                    </span>
                  </div>
                  <input
                    type="number"
                    min="0"
                    placeholder="Cantidad"
                    value={b500}
                    onChange={(e) => setB500(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-center font-mono font-bold text-sand-50 text-xs outline-none focus:border-emerald-500"
                  />
                </div>

                {/* 200 */}
                <div className="rounded-xl border border-white/5 bg-black/30 p-2.5 space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-bold text-sand-50">RD$ 200</span>
                    <span className="font-mono text-emerald-400 text-[11px]">
                      {money((Number(b200) || 0) * 200)}
                    </span>
                  </div>
                  <input
                    type="number"
                    min="0"
                    placeholder="Cantidad"
                    value={b200}
                    onChange={(e) => setB200(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-center font-mono font-bold text-sand-50 text-xs outline-none focus:border-emerald-500"
                  />
                </div>

                {/* 100 */}
                <div className="rounded-xl border border-white/5 bg-black/30 p-2.5 space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-bold text-sand-50">RD$ 100</span>
                    <span className="font-mono text-emerald-400 text-[11px]">
                      {money((Number(b100) || 0) * 100)}
                    </span>
                  </div>
                  <input
                    type="number"
                    min="0"
                    placeholder="Cantidad"
                    value={b100}
                    onChange={(e) => setB100(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-center font-mono font-bold text-sand-50 text-xs outline-none focus:border-emerald-500"
                  />
                </div>

                {/* 50 */}
                <div className="rounded-xl border border-white/5 bg-black/30 p-2.5 space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-bold text-sand-50">RD$ 50</span>
                    <span className="font-mono text-emerald-400 text-[11px]">
                      {money((Number(b50) || 0) * 50)}
                    </span>
                  </div>
                  <input
                    type="number"
                    min="0"
                    placeholder="Cantidad"
                    value={b50}
                    onChange={(e) => setB50(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-center font-mono font-bold text-sand-50 text-xs outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              {/* MONEDAS / MENUDOS */}
              <div className="pt-2">
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-semibold text-sand-100 flex items-center gap-1">
                    <Coins size={13} className="text-amber-400" /> Monedas / Menudos (Monto en RD$)
                  </span>
                  <span className="font-mono text-amber-300 font-bold">
                    {money(Number(coins) || 0)}
                  </span>
                </div>
                <input
                  type="number"
                  min="0"
                  step="any"
                  placeholder="Ej: 350 (monto total en monedas)"
                  value={coins}
                  onChange={(e) => setCoins(e.target.value)}
                  className="field !h-10 text-xs font-mono !border-white/10 !bg-white/5"
                />
              </div>
            </div>

            {/* TOTAL CALCULADO DESTACADO AL FINAL */}
            <div className="rounded-2xl border border-emerald-500/40 bg-emerald-950/30 p-4 flex items-center justify-between shadow-lg">
              <div>
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-300 block">
                  Total Fondo Inicial Calculado
                </span>
                <span className="text-xs text-sand-200/60">
                  Monto de cambio para arrancar la gaveta
                </span>
              </div>
              <span className="font-display text-3xl font-extrabold text-emerald-300 font-mono tabular-nums">
                {money(calculatedTotalFund)}
              </span>
            </div>

            <Field label="Observaciones de Apertura (opcional)">
              <input
                type="text"
                value={openNotes}
                onChange={(e) => setOpenNotes(e.target.value)}
                placeholder="Ej: Apertura turno matutino, fondo entregado por gerencia..."
                className="field !border-white/10 !bg-white/5 !text-sand-50 text-xs"
              />
            </Field>
          </form>
        </Modal>
      )}

      {/* Modal Movimiento Manual */}
      {modalMovement && (
        <Modal
          title="Entrada / Retiro de Efectivo"
          onClose={() => setModalMovement(false)}
          footer={
            <div className="flex items-center justify-center gap-3 w-full">
              <button
                type="button"
                onClick={() => setModalMovement(false)}
                className="rounded-full border border-white/10 px-4 py-2 text-xs font-semibold text-sand-200 hover:bg-white/10"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleAddMovement}
                className="btn-primary !px-5 !py-2 text-xs"
              >
                Asentar Movimiento
              </button>
            </div>
          }
        >
          <form onSubmit={handleAddMovement} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setMoveType('out')}
                className={`rounded-2xl border p-3 text-xs font-semibold transition ${
                  moveType === 'out'
                    ? 'border-rose-500/40 bg-rose-500/20 text-rose-200'
                    : 'border-white/10 bg-black/20 text-sand-200/50'
                }`}
              >
                Retiro de Caja
              </button>
              <button
                type="button"
                onClick={() => setMoveType('in')}
                className={`rounded-2xl border p-3 text-xs font-semibold transition ${
                  moveType === 'in'
                    ? 'border-emerald-500/40 bg-emerald-500/20 text-emerald-200'
                    : 'border-white/10 bg-black/20 text-sand-200/50'
                }`}
              >
                Entrada / Aporte
              </button>
            </div>

            <Field label="Monto (RD$) *">
              <input
                type="number"
                step="any"
                required
                value={moveAmount}
                onChange={(e) => setMoveAmount(e.target.value)}
                placeholder="0.00"
                className="field !border-white/10 !bg-white/5 !text-sand-50 font-mono"
              />
            </Field>

            <Field label="Motivo del movimiento *">
              <input
                type="text"
                required
                value={moveReason}
                onChange={(e) => setMoveReason(e.target.value)}
                placeholder="Ej: Pago de almuerzo personal, Cambio de monedas..."
                className="field !border-white/10 !bg-white/5 !text-sand-50"
              />
            </Field>
          </form>
        </Modal>
      )}

      {/* Modal Arqueo y Cierre */}
      {modalCloseShift && (
        <Modal
          title="Arqueo y Cierre de Turno"
          onClose={() => setModalCloseShift(false)}
          footer={
            <div className="flex items-center justify-center gap-3 w-full">
              <button
                type="button"
                onClick={() => setModalCloseShift(false)}
                className="rounded-full border border-white/10 px-4 py-2 text-xs font-semibold text-sand-200 hover:bg-white/10"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleCloseShift}
                className="rounded-full bg-rose-700 px-5 py-2 text-xs font-semibold text-white shadow-md hover:bg-rose-600"
              >
                Efectuar Cierre de Caja
              </button>
            </div>
          }
        >
          <form onSubmit={handleCloseShift} className="space-y-4">
            <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 text-xs space-y-1">
              <p className="text-sand-200/50 uppercase tracking-wider font-semibold">Cálculo de Sistema</p>
              <p className="text-sand-100">
                Efectivo esperado según movimientos: <span className="font-bold text-sand-50 font-mono">{money(calculatedExpected)}</span>
              </p>
            </div>

            <Field label="Efectivo Real Contado en Gaveta (RD$) *" hint="Monto exacto físico contado al cerrar">
              <input
                type="number"
                step="any"
                required
                value={actualCash}
                onChange={(e) => setActualCash(e.target.value)}
                className="field !border-white/10 !bg-white/5 !text-sand-50 font-mono text-xl"
              />
            </Field>

            {actualCash !== '' && (
              <div
                className={`rounded-2xl border p-3 text-xs font-semibold flex items-center justify-between ${
                  Number(actualCash) - calculatedExpected === 0
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                    : 'border-amber-500/30 bg-amber-500/10 text-amber-200'
                }`}
              >
                <span>Diferencia estimada:</span>
                <span className="font-mono text-sm font-bold">
                  {money(Number(actualCash) - calculatedExpected)}
                </span>
              </div>
            )}

            <Field label="Observaciones o Notas de Cierre">
              <textarea
                rows={2}
                value={closeNotes}
                onChange={(e) => setCloseNotes(e.target.value)}
                placeholder="Detalle sobre diferencias o justificantes..."
                className="field !border-white/10 !bg-white/5 !text-sand-50"
              />
            </Field>
          </form>
        </Modal>
      )}
    </div>
  )
}
