'use client'

import { useState } from 'react'
import { useAdmin } from '@/components/admin/AdminContext'
import { Badge, Field, LiquidCard, Loading, Modal, PageTitle, Stat, td, th } from '@/components/admin/ui'
import { rows, run, useLoad } from '@/components/admin/hooks'
import { money } from '@/lib/format'
import { AlertCircle, ArrowDownRight, ArrowUpRight, CheckCircle2, Lock, Plus, Unlock, Wallet } from 'lucide-react'
import type { CashMovement, CashShift } from '@/lib/types'

export default function CajaPage() {
  const { supabase, companyId, storeId, stores, profile, toast } = useAdmin()

  // Modales
  const [modalOpenShift, setModalOpenShift] = useState(false)
  const [initialCash, setInitialCash] = useState('1000')

  const [modalCloseShift, setModalCloseShift] = useState(false)
  const [actualCash, setActualCash] = useState('')
  const [closeNotes, setCloseNotes] = useState('')

  const [modalMovement, setModalMovement] = useState(false)
  const [moveType, setMoveType] = useState<'in' | 'out'>('out')
  const [moveAmount, setMoveAmount] = useState('')
  const [moveReason, setMoveReason] = useState('')

  // Carga de turno activo e historial
  const data = useLoad(async () => {
    if (!storeId) return { activeShift: null, history: [], movements: [] }

    // Buscar turno abierto en la sucursal actual
    const activeShiftRows = await rows<CashShift>(
      supabase
        .from('cash_shifts')
        .select('*')
        .eq('company_id', companyId)
        .eq('store_id', storeId)
        .eq('status', 'open')
        .limit(1),
    )
    const activeShift = activeShiftRows[0] ?? null

    // Movimientos del turno activo
    let movements: CashMovement[] = []
    if (activeShift) {
      movements = await rows<CashMovement>(
        supabase
          .from('cash_movements')
          .select('*')
          .eq('shift_id', activeShift.id)
          .order('created_at', { ascending: false }),
      )
    }

    // Historial de turnos cerrados
    const history = await rows<CashShift>(
      supabase
        .from('cash_shifts')
        .select('*')
        .eq('company_id', companyId)
        .eq('store_id', storeId)
        .eq('status', 'closed')
        .order('closed_at', { ascending: false })
        .limit(10),
    )

    return { activeShift, history, movements }
  }, [companyId, storeId])

  const activeShift = data.data?.activeShift ?? null
  const movements = data.data?.movements ?? []
  const history = data.data?.history ?? []

  // Cálculos de caja
  const cashIn = movements.filter((m) => m.type === 'in').reduce((s, m) => s + Number(m.amount || 0), 0)
  const cashOut = movements.filter((m) => m.type === 'out').reduce((s, m) => s + Number(m.amount || 0), 0)
  const calculatedExpected = Number(activeShift?.initial_cash || 0) + cashIn - cashOut

  async function handleOpenShift(e: React.FormEvent) {
    e.preventDefault()
    if (!storeId) return toast('Selecciona una sucursal para abrir turno', 'err')
    const init = Number(initialCash) || 0

    try {
      await run(
        supabase.from('cash_shifts').insert({
          company_id: companyId,
          store_id: storeId,
          user_id: profile.id,
          initial_cash: init,
          expected_cash: init,
          status: 'open',
        }),
      )
      toast('Turno de caja abierto correctamente')
      setModalOpenShift(false)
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
      await run(
        supabase.from('cash_movements').insert({
          shift_id: activeShift.id,
          type: moveType,
          amount: amt,
          reason: moveReason.trim(),
        }),
      )

      // Actualizar expected_cash en el turno
      const newExpected = calculatedExpected + (moveType === 'in' ? amt : -amt)
      await run(supabase.from('cash_shifts').update({ expected_cash: newExpected }).eq('id', activeShift.id))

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
    const diff = actual - calculatedExpected

    try {
      await run(
        supabase
          .from('cash_shifts')
          .update({
            actual_cash: actual,
            expected_cash: calculatedExpected,
            difference: diff,
            status: 'closed',
            closed_at: new Date().toISOString(),
            notes: closeNotes.trim() || null,
          })
          .eq('id', activeShift.id),
      )

      toast(`Turno cerrado con éxito. Diferencia: ${money(diff)}`)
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
    <div className="space-y-8">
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
              className="btn-primary flex items-center gap-1.5"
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
                Abierto a las{' '}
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
            Abre el turno indicando el fondo inicial de cambio para comenzar a registrar ventas y cobros en el POS.
          </p>
          <button
            type="button"
            onClick={() => setModalOpenShift(true)}
            className="btn-primary mt-6 inline-flex items-center gap-2"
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

      {/* Modal Apertura de Turno */}
      {modalOpenShift && (
        <Modal
          title="Abrir Turno de Caja"
          onClose={() => setModalOpenShift(false)}
          footer={
            <div className="flex gap-2">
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
                className="rounded-full bg-army-700 px-5 py-2 text-xs font-semibold text-sand-50 shadow-md hover:bg-army-600"
              >
                Confirmar Apertura
              </button>
            </div>
          }
        >
          <form onSubmit={handleOpenShift} className="space-y-4">
            <Field label="Fondo Inicial en Efectivo (RD$) *" hint="Monto de cambio con el que arranca la gaveta">
              <input
                type="number"
                step="any"
                required
                value={initialCash}
                onChange={(e) => setInitialCash(e.target.value)}
                className="field !border-white/10 !bg-white/5 !text-sand-50 font-mono text-lg"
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
            <div className="flex gap-2">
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
                className="rounded-full bg-army-700 px-5 py-2 text-xs font-semibold text-sand-50 shadow-md hover:bg-army-600"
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
            <div className="flex gap-2">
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
