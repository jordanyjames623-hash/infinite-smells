'use client'

import { useEffect, useState } from 'react'
import { useAdmin } from '@/components/admin/AdminContext'
import { Field, Loading, PageTitle } from '@/components/admin/ui'
import { rows, useLoad } from '@/components/admin/hooks'
import { waNumber } from '@/lib/format'
import Link from 'next/link'
import { AlertTriangle, Trash2, Lock, X, FileSpreadsheet, Layers } from 'lucide-react'
import { saveSettingsAction, resetSalesAndHistoryAction } from '@/actions/settings'

export default function ConfiguracionPage() {
  const { supabase, toast } = useAdmin()
  const [name, setName] = useState('')
  const [wa, setWa] = useState('')
  const [feeDelivery, setFeeDelivery] = useState('150')
  const [feeSfm, setFeeSfm] = useState('200')
  const [feeOtherCity, setFeeOtherCity] = useState('300')
  const [busy, setBusy] = useState(false)

  const [showResetModal, setShowResetModal] = useState(false)
  const [resetPassword, setResetPassword] = useState('')
  const [resetting, setResetting] = useState(false)

  const data = useLoad(() => rows<{ key: string; value: unknown }>(supabase.from('settings').select('key,value')), [])

  useEffect(() => {
    if (!data.data) return
    const m = new Map(data.data.map((r) => [r.key, r.value]))
    setName(String(m.get('business_name') ?? 'Infinite Smells'))
    setWa(String(m.get('whatsapp_number') ?? ''))
    const baseFee = String(m.get('shipping_fee') ?? '150')
    setFeeDelivery(String(m.get('shipping_fee_delivery') ?? baseFee))
    setFeeSfm(String(m.get('shipping_fee_sfm') ?? '200'))
    setFeeOtherCity(String(m.get('shipping_fee_other_city') ?? m.get('shipping_fee_otra_ciudad') ?? '300'))
  }, [data.data])

  async function save() {
    const number = wa.trim() ? waNumber(wa) : ''
    if (number && number.length < 10) return toast('El número de WhatsApp parece incompleto', 'err')
    setBusy(true)
    try {
      const res = await saveSettingsAction({
        businessName: name.trim() || 'Infinite Smells',
        whatsappNumber: number,
        shippingFeeDelivery: Number(feeDelivery) || 0,
        shippingFeeSfm: Number(feeSfm) || 0,
        shippingFeeOtherCity: Number(feeOtherCity) || 0,
      })
      if (!res.success) {
        return toast(res.error || 'Error al guardar configuración', 'err')
      }
      setWa(number)
      toast('Configuración guardada exitosamente')
      data.reload()
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : (e as { message?: string })?.message || String(e)
      toast(msg, 'err')
    } finally {
      setBusy(false)
    }
  }

  async function handleResetHistory() {
    if (!resetPassword.trim()) {
      return toast('Debes ingresar la contraseña de seguridad', 'err')
    }
    if (resetPassword !== 'James161423') {
      return toast('Contraseña incorrecta. Acción denegada.', 'err')
    }

    setResetting(true)
    try {
      const res = await resetSalesAndHistoryAction(resetPassword)
      if (!res.success) {
        throw new Error(res.error || 'Error al ejecutar en la base de datos')
      }

      toast(res.message || 'Historial de ventas, pedidos y movimientos eliminado con éxito')
      setShowResetModal(false)
      setResetPassword('')
      data.reload()
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : (e as { message?: string })?.message || 'Error al eliminar historial'
      toast(msg, 'err')
    } finally {
      setResetting(false)
    }
  }

  return (
    <>
      <PageTitle title="Configuración" sub="Ajustes generales de la tienda y mantenimiento del sistema" />
      {data.loading && !data.data ? (
        <Loading error={data.error} />
      ) : (
        <div className="max-w-xl space-y-8">
          <div className="card space-y-5 p-6">
            <Field label="Nombre del negocio">
              <input className="field" value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field label="WhatsApp que recibe los pedidos" hint="Con código de país, solo dígitos. Si escribes 10 dígitos se agrega el +1 (RD). Ej: 18095551234">
              <input className="field" inputMode="tel" value={wa} onChange={(e) => setWa(e.target.value)} placeholder="18095551234" />
            </Field>
            {/* SECCIÓN DE TARIFAS DE ENVÍO */}
            <div className="space-y-4 pt-3 border-t border-white/10">
              <div>
                <h3 className="font-semibold text-sm text-sand-50">Tarifas de envío según zona</h3>
                <p className="text-xs text-sand-200/50">
                  Asigna el precio de envío para cada zona. El cliente seleccionará su zona en el carrito de compras.
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Delivery (RD$)" hint="Urbano / Motor local">
                  <input
                    className="field font-mono font-semibold"
                    type="number"
                    min="0"
                    step="1"
                    value={feeDelivery}
                    onChange={(e) => setFeeDelivery(e.target.value)}
                  />
                </Field>

                <Field label="SFM (RD$)" hint="San Francisco de Macorís">
                  <input
                    className="field font-mono font-semibold"
                    type="number"
                    min="0"
                    step="1"
                    value={feeSfm}
                    onChange={(e) => setFeeSfm(e.target.value)}
                  />
                </Field>

                <Field label="Otra ciudad (RD$)" hint="Envío nacional / Provincias">
                  <input
                    className="field font-mono font-semibold"
                    type="number"
                    min="0"
                    step="1"
                    value={feeOtherCity}
                    onChange={(e) => setFeeOtherCity(e.target.value)}
                  />
                </Field>
              </div>
            </div>
            <button type="button" className="btn-primary" disabled={busy} onClick={save}>
              {busy ? 'Guardando…' : 'Guardar configuración'}
            </button>
          </div>

          {/* SECCIÓN: IMPORTAR & EXPORTAR CATÁLOGO Y DATOS */}
          <div className="card space-y-4 p-6 border border-emerald-500/30 bg-emerald-950/10">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-400">
                  Herramientas de datos
                </span>
                <h3 className="font-display text-lg font-bold text-sand-50">
                  Importar y Exportar Catálogo
                </h3>
                <p className="text-xs text-sand-200/60 mt-0.5">
                  Copia tu catálogo desde Excel/CSV o utiliza nuestra galería rápida de fragancias.
                </p>
              </div>
              <Link
                href="/admin/datos"
                className="self-start rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-bold text-white shadow transition active:scale-95 shrink-0"
              >
                Abrir Centro de Datos →
              </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <Link
                href="/admin/datos"
                className="flex items-center gap-3 p-3.5 rounded-2xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.06] transition group"
              >
                <div className="grid h-10 w-10 place-items-center rounded-xl bg-amber-500/10 text-amber-300 border border-amber-500/20">
                  <FileSpreadsheet size={18} />
                </div>
                <div>
                  <span className="text-[10px] font-mono font-bold text-amber-400 block uppercase">Traes un Excel</span>
                  <span className="text-xs font-bold text-sand-50 group-hover:text-amber-200 transition">Subir archivo .csv/.xlsx</span>
                </div>
              </Link>

              <Link
                href="/admin/datos"
                className="flex items-center gap-3 p-3.5 rounded-2xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.06] transition group"
              >
                <div className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                  <Layers size={18} />
                </div>
                <div>
                  <span className="text-[10px] font-mono font-bold text-emerald-400 block uppercase">Lo más rápido</span>
                  <span className="text-xs font-bold text-sand-50 group-hover:text-emerald-200 transition">Copiar desde el catálogo</span>
                </div>
              </Link>
            </div>
          </div>

          {/* SECCIÓN: ZONA DE PELIGRO ARMONIZADA Y LEGIBLE */}
          <div className="rounded-3xl border border-rose-500/30 bg-gradient-to-br from-rose-950/20 via-black/40 to-black/60 p-6 space-y-4 backdrop-blur-xl shadow-lift">
            <div className="flex items-center gap-2.5 text-rose-400">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              <h2 className="font-display text-lg font-bold text-sand-50">Zona de peligro</h2>
            </div>
            <p className="text-xs leading-relaxed text-sand-200/70">
              Esta acción borra permanentemente todos los pedidos, las ventas de mostrador (POS), el historial de cambios de estados y los registros de movimientos de inventario. Tu catálogo de productos, existencias actuales y clientes se mantendrán intactos.
            </p>
            <div>
              <button
                type="button"
                onClick={() => {
                  setResetPassword('')
                  setShowResetModal(true)
                }}
                className="inline-flex items-center gap-2 rounded-2xl border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 px-4 py-2.5 text-xs font-bold text-rose-300 shadow-sm transition active:scale-95 cursor-pointer"
              >
                <Trash2 className="h-4 w-4 text-rose-400" />
                Borrar historial de ventas y pedidos
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE CONFIRMACIÓN ARMONIZADO CON EL TEMA OSCURO */}
      {showResetModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md animate-fade-in">
          <div
            className="w-full max-w-md rounded-3xl border border-rose-500/30 bg-[#0e1711] p-6 shadow-2xl space-y-5 text-sand-50 animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-white/10 pb-4">
              <div className="flex items-center gap-3">
                <div className="grid h-11 w-11 place-items-center rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-400 shrink-0 shadow-sm">
                  <Lock className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-display text-lg font-bold text-sand-50">Confirmar eliminación</h3>
                  <p className="text-xs text-rose-300/70 mt-0.5">Esta acción no se puede deshacer</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowResetModal(false)}
                className="grid h-8 w-8 place-items-center rounded-full text-sand-200/60 hover:text-white hover:bg-white/10 transition cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-2xl border border-rose-500/25 bg-rose-950/25 p-3.5 text-xs leading-relaxed text-rose-200">
              Para confirmar el borrado total de ventas, pedidos y movimientos de inventario, ingresa la contraseña de autorización maestra:
            </div>

            <Field label="Contraseña de autorización">
              <input
                type="password"
                className="field !border-white/15 !bg-black/50 !text-sand-50 placeholder:text-sand-200/30 focus:!border-rose-500 py-2.5 text-sm"
                placeholder="Ingresa la contraseña..."
                autoFocus
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleResetHistory()
                }}
              />
            </Field>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setShowResetModal(false)}
                disabled={resetting}
                className="rounded-2xl border border-white/10 bg-white/5 hover:bg-white/10 px-4 py-2.5 text-xs font-semibold text-sand-200 transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleResetHistory}
                disabled={resetting || !resetPassword}
                className="inline-flex items-center gap-2 rounded-2xl bg-rose-600 hover:bg-rose-500 px-5 py-2.5 text-xs font-bold text-white shadow-lift transition disabled:opacity-40 disabled:pointer-events-none active:scale-95 cursor-pointer"
              >
                {resetting ? (
                  'Eliminando…'
                ) : (
                  <>
                    <Trash2 className="h-4 w-4" />
                    Confirmar y borrar todo
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
