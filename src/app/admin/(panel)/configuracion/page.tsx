'use client'

import { useEffect, useState } from 'react'
import { AlertTriangle, Trash2 } from 'lucide-react'
import { useAdmin } from '@/components/admin/AdminContext'
import { Field, Loading, PageTitle } from '@/components/admin/ui'
import { errMsg, rows, run, useLoad } from '@/components/admin/hooks'
import { waNumber } from '@/lib/format'

export default function ConfiguracionPage() {
  const { supabase, toast } = useAdmin()
  const [name, setName] = useState('')
  const [wa, setWa] = useState('')
  const [fee, setFee] = useState('0')
  const [busy, setBusy] = useState(false)

  const data = useLoad(() => rows<{ key: string; value: unknown }>(supabase.from('settings').select('key,value')), [])

  useEffect(() => {
    if (!data.data) return
    const m = new Map(data.data.map((r) => [r.key, r.value]))
    setName(String(m.get('business_name') ?? 'Infinite Smells'))
    setWa(String(m.get('whatsapp_number') ?? ''))
    setFee(String(m.get('shipping_fee') ?? '0'))
  }, [data.data])

  async function save() {
    const number = wa.trim() ? waNumber(wa) : ''
    if (number && number.length < 10) return toast('El número de WhatsApp parece incompleto', 'err')
    setBusy(true)
    try {
      await run(
        supabase.from('settings').upsert([
          { key: 'business_name', value: name.trim() || 'Infinite Smells', is_public: true },
          { key: 'whatsapp_number', value: number, is_public: true },
          { key: 'shipping_fee', value: Math.max(0, Number(fee) || 0), is_public: true },
        ]),
      )
      setWa(number)
      toast('Configuración guardada')
    } catch (e) {
      toast(errMsg(e), 'err')
    } finally {
      setBusy(false)
    }
  }

  const [clearing, setClearing] = useState(false)

  async function clearHistory() {
    if (!window.confirm('¿Seguro que deseas eliminar todos los pedidos y ventas? El contador se reiniciará para que el próximo pedido sea el #1.')) {
      return
    }
    setClearing(true)
    try {
      const { error } = await supabase.rpc('clear_sales_history')
      if (error) {
        await supabase.from('order_items').delete().neq('id', '00000000-0000-0000-0000-000000000000')
        await supabase.from('order_status_history').delete().neq('id', 0)
        await supabase.from('orders').delete().neq('id', '00000000-0000-0000-0000-000000000000')
        toast('Pedidos eliminados.')
      } else {
        toast('Historial eliminado. El próximo pedido será el #1.')
      }
    } catch (e) {
      toast(errMsg(e), 'err')
    } finally {
      setClearing(false)
    }
  }

  return (
    <>
      <PageTitle title="Configuración" sub="Estos datos se usan en todo el catálogo público" />
      {data.loading && !data.data ? (
        <Loading error={data.error} />
      ) : (
        <div className="space-y-6 max-w-xl">
          <div className="card space-y-5 p-6">
            <Field label="Nombre del negocio">
              <input className="field" value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field label="WhatsApp que recibe los pedidos" hint="Con código de país, solo dígitos. Si escribes 10 dígitos se agrega el +1 (RD). Ej: 18095551234">
              <input className="field" inputMode="tel" value={wa} onChange={(e) => setWa(e.target.value)} placeholder="18095551234" />
            </Field>
            <Field label="Costo de envío a domicilio (RD$)" hint="0 = “Por coordinar”. Se suma al total cuando el cliente elige envío.">
              <input className="field" type="number" min="0" step="1" value={fee} onChange={(e) => setFee(e.target.value)} />
            </Field>
            <button type="button" className="btn-primary" disabled={busy} onClick={save}>
              {busy ? 'Guardando…' : 'Guardar configuración'}
            </button>
          </div>

          <div className="card space-y-4 border border-red-500/20 bg-red-50/20 p-6">
            <div className="flex items-center gap-2 text-sm font-semibold text-red-900">
              <AlertTriangle size={18} className="text-red-600" />
              <span>Zona de peligro</span>
            </div>
            <p className="text-xs leading-relaxed text-black/65">
              Esta acción borra permanentemente todos los pedidos, las ventas de mostrador (POS), el historial de cambios de estados y los registros de movimientos de inventario. Tu catálogo de productos, existencias actuales y clientes se mantendrán intactos.
            </p>
            <div>
              <button
                type="button"
                disabled={clearing}
                onClick={clearHistory}
                className="inline-flex items-center gap-2 rounded-xl border border-red-300 bg-white px-4 py-2.5 text-xs font-semibold text-red-700 shadow-sm transition hover:bg-red-50 hover:text-red-800 active:scale-95 disabled:opacity-50"
              >
                <Trash2 size={14} />
                {clearing ? 'Borrando historial…' : 'Borrar historial de ventas y pedidos'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
