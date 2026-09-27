'use client'

import { useState } from 'react'
import { useAdmin } from '@/components/admin/AdminContext'
import { Badge, Field, LiquidCard, Loading, Modal, PageTitle, Stat, td, th } from '@/components/admin/ui'
import { rows, run, useLoad } from '@/components/admin/hooks'
import { money } from '@/lib/format'
import { CheckCircle2, Clock, PackageCheck, Plus, Search, Truck, Users } from 'lucide-react'
import type { PurchaseOrder, Supplier } from '@/lib/types'

export default function ComprasPage() {
  const { supabase, companyId, storeId, stores, toast } = useAdmin()
  const [tab, setTab] = useState<'orders' | 'suppliers'>('orders')
  const [search, setSearch] = useState('')

  // Modales
  const [modalSupplier, setModalSupplier] = useState(false)
  const [supplierForm, setSupplierForm] = useState({
    name: '',
    rnc: '',
    contact_name: '',
    phone: '',
    email: '',
    address: '',
  })

  const [modalOrder, setModalOrder] = useState(false)
  const [orderForm, setOrderForm] = useState({
    supplier_id: '',
    store_id: storeId || '',
    total: '',
    notes: '',
  })

  // Carga de datos
  const data = useLoad(async () => {
    const suppliers = await rows<Supplier>(
      supabase.from('suppliers').select('*').eq('company_id', companyId).order('name'),
    )
    const orders = await rows<PurchaseOrder>(
      supabase
        .from('purchase_orders')
        .select('*, supplier:suppliers(name)')
        .eq('company_id', companyId)
        .order('created_at', { ascending: false }),
    )
    return { suppliers, orders }
  }, [companyId])

  const suppliers = data.data?.suppliers ?? []
  const orders = data.data?.orders ?? []

  // Métricas
  const totalPurchases = orders.reduce((sum, o) => sum + Number(o.total || 0), 0)
  const pendingOrders = orders.filter((o) => o.status === 'draft' || o.status === 'ordered').length
  const receivedOrders = orders.filter((o) => o.status === 'received').length

  async function handleSaveSupplier(e: React.FormEvent) {
    e.preventDefault()
    if (!supplierForm.name.trim()) return toast('El nombre del proveedor es obligatorio', 'err')

    try {
      await run(
        supabase.from('suppliers').insert({
          company_id: companyId,
          name: supplierForm.name.trim(),
          rnc: supplierForm.rnc.trim() || null,
          contact_name: supplierForm.contact_name.trim() || null,
          phone: supplierForm.phone.trim() || null,
          email: supplierForm.email.trim() || null,
          address: supplierForm.address.trim() || null,
          active: true,
        }),
      )
      toast('Proveedor registrado con éxito')
      setModalSupplier(false)
      setSupplierForm({ name: '', rnc: '', contact_name: '', phone: '', email: '', address: '' })
      data.reload()
    } catch (e: any) {
      toast(e?.message || 'Error al guardar proveedor', 'err')
    }
  }

  async function handleCreateOrder(e: React.FormEvent) {
    e.preventDefault()
    const targetStore = orderForm.store_id || storeId || stores[0]?.id
    if (!targetStore) return toast('Selecciona una sucursal para la recepción', 'err')
    const tot = Number(orderForm.total) || 0
    if (tot <= 0) return toast('El total estimado debe ser mayor a 0', 'err')

    try {
      await run(
        supabase.from('purchase_orders').insert({
          company_id: companyId,
          store_id: targetStore,
          supplier_id: orderForm.supplier_id || null,
          total: tot,
          subtotal: tot,
          status: 'ordered',
          notes: orderForm.notes.trim() || null,
        }),
      )
      toast('Orden de compra emitida')
      setModalOrder(false)
      setOrderForm({ supplier_id: '', store_id: '', total: '', notes: '' })
      data.reload()
    } catch (e: any) {
      toast(e?.message || 'Error al emitir orden de compra', 'err')
    }
  }

  async function handleReceiveOrder(order: PurchaseOrder) {
    if (!confirm(`¿Confirmar recepción de mercancía para la orden #${order.order_number}?`)) return

    try {
      await run(
        supabase
          .from('purchase_orders')
          .update({
            status: 'received',
            received_at: new Date().toISOString(),
          })
          .eq('id', order.id),
      )
      toast('Mercancía marcada como recibida')
      data.reload()
    } catch (e: any) {
      toast(e?.message || 'Error al recibir orden', 'err')
    }
  }

  const filteredOrders = orders.filter(
    (o) =>
      o.supplier?.name?.toLowerCase().includes(search.toLowerCase()) ||
      String(o.order_number).includes(search) ||
      o.notes?.toLowerCase().includes(search.toLowerCase()),
  )

  const filteredSuppliers = suppliers.filter(
    (s) =>
      s.name.toLowerCase().includes(search.toLowerCase()) ||
      (s.rnc && s.rnc.includes(search)) ||
      (s.phone && s.phone.includes(search)),
  )

  return (
    <div className="space-y-8">
      <PageTitle
        title="Compras & Proveedores"
        sub="Cadena de suministro, órdenes de compra, control de costos y recepción de mercancía"
        actions={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setModalSupplier(true)}
              className="rounded-full border border-white/15 bg-white/[0.04] px-4 py-2 text-xs font-semibold text-sand-200 hover:bg-white/10 transition"
            >
              <Plus size={14} className="inline mr-1" /> Nuevo Proveedor
            </button>
            <button
              type="button"
              onClick={() => setModalOrder(true)}
              className="btn-primary flex items-center gap-1.5"
            >
              <Truck size={15} /> Nueva Orden de Compra
            </button>
          </div>
        }
      />

      {/* Tarjetas KPI Liquid Glass */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Stat label="Total Compras" value={money(totalPurchases)} sub="volumen total registrado" />
        <Stat label="Órdenes en Tránsito" value={pendingOrders} sub="pendientes de recepción" />
        <Stat label="Proveedores Activos" value={suppliers.length} sub="en directorio comercial" />
      </div>

      {/* Pestañas y Buscador */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.02] p-2 backdrop-blur-xl">
        <div className="flex gap-1">
          <button
            type="button"
            onClick={() => setTab('orders')}
            className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${
              tab === 'orders' ? 'bg-army-800 text-sand-50' : 'text-sand-200/60 hover:text-white'
            }`}
          >
            Órdenes de Compra ({orders.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('suppliers')}
            className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${
              tab === 'suppliers' ? 'bg-army-800 text-sand-50' : 'text-sand-200/60 hover:text-white'
            }`}
          >
            Directorio de Proveedores ({suppliers.length})
          </button>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-sand-200/40" />
          <input
            type="text"
            placeholder="Buscar..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-xl border border-white/10 bg-white/[0.03] pl-9 pr-3 py-1.5 text-xs text-sand-100 placeholder:text-sand-200/30 outline-none focus:border-white/20"
          />
        </div>
      </div>

      {/* Contenido según Pestaña */}
      {data.loading && !data.data ? (
        <Loading error={data.error} />
      ) : tab === 'orders' ? (
        <LiquidCard>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-sand-100">
              <thead>
                <tr className="border-b border-white/[0.08]">
                  <th className={th}># ORDEN</th>
                  <th className={th}>PROVEEDOR</th>
                  <th className={th}>FECHA</th>
                  <th className={th}>ESTADO</th>
                  <th className={`${th} text-right`}>TOTAL</th>
                  <th className={`${th} text-right`}>ACCIONES</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {filteredOrders.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-sm text-sand-200/40">
                      No hay órdenes de compra registradas.
                    </td>
                  </tr>
                ) : (
                  filteredOrders.map((o) => (
                    <tr key={o.id} className="hover:bg-white/[0.02] transition">
                      <td className={`${td} font-mono font-bold text-sand-50`}>#{o.order_number}</td>
                      <td className={td}>
                        <p className="font-semibold text-sand-50">{o.supplier?.name || 'Proveedor General'}</p>
                        {o.notes && <p className="text-xs text-sand-200/50 truncate max-w-xs">{o.notes}</p>}
                      </td>
                      <td className={`${td} text-xs text-sand-200/60`}>
                        {new Date(o.created_at).toLocaleDateString('es-DO', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </td>
                      <td className={td}>
                        {o.status === 'received' ? (
                          <Badge tone="green">Recibida</Badge>
                        ) : o.status === 'ordered' ? (
                          <Badge tone="amber">En Camino</Badge>
                        ) : (
                          <Badge tone="gray">Borrador</Badge>
                        )}
                      </td>
                      <td className={`${td} text-right font-mono font-bold text-sand-50`}>{money(o.total)}</td>
                      <td className={`${td} text-right`}>
                        {o.status !== 'received' && (
                          <button
                            type="button"
                            onClick={() => handleReceiveOrder(o)}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/20 transition"
                          >
                            <PackageCheck size={13} /> Recibir mercancía
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </LiquidCard>
      ) : (
        <LiquidCard>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-sand-100">
              <thead>
                <tr className="border-b border-white/[0.08]">
                  <th className={th}>PROVEEDOR</th>
                  <th className={th}>RNC</th>
                  <th className={th}>CONTACTO</th>
                  <th className={th}>TELÉFONO</th>
                  <th className={th}>CORREO</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {filteredSuppliers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-sm text-sand-200/40">
                      No hay proveedores registrados en el directorio.
                    </td>
                  </tr>
                ) : (
                  filteredSuppliers.map((s) => (
                    <tr key={s.id} className="hover:bg-white/[0.02] transition">
                      <td className={`${td} font-semibold text-sand-50`}>{s.name}</td>
                      <td className={`${td} font-mono text-xs text-sand-200/70`}>{s.rnc || '—'}</td>
                      <td className={td}>{s.contact_name || '—'}</td>
                      <td className={td}>{s.phone || '—'}</td>
                      <td className={`${td} text-xs text-sand-200/60`}>{s.email || '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </LiquidCard>
      )}

      {/* Modal Nuevo Proveedor */}
      {modalSupplier && (
        <Modal
          title="Registrar Nuevo Proveedor"
          onClose={() => setModalSupplier(false)}
          footer={
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setModalSupplier(false)}
                className="rounded-full border border-white/10 px-4 py-2 text-xs font-semibold text-sand-200 hover:bg-white/10"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveSupplier}
                className="rounded-full bg-army-700 px-5 py-2 text-xs font-semibold text-sand-50 shadow-md hover:bg-army-600"
              >
                Guardar Proveedor
              </button>
            </div>
          }
        >
          <form onSubmit={handleSaveSupplier} className="space-y-4">
            <Field label="Nombre Comercial / Razón Social *">
              <input
                type="text"
                required
                value={supplierForm.name}
                onChange={(e) => setSupplierForm({ ...supplierForm, name: e.target.value })}
                placeholder="Ej: Distribuidora Aromas del Caribe"
                className="field !border-white/10 !bg-white/5 !text-sand-50 placeholder:text-sand-200/30"
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="RNC / Identificación Fiscal">
                <input
                  type="text"
                  value={supplierForm.rnc}
                  onChange={(e) => setSupplierForm({ ...supplierForm, rnc: e.target.value })}
                  placeholder="132-45678-9"
                  className="field !border-white/10 !bg-white/5 !text-sand-50 placeholder:text-sand-200/30"
                />
              </Field>
              <Field label="Persona de Contacto">
                <input
                  type="text"
                  value={supplierForm.contact_name}
                  onChange={(e) => setSupplierForm({ ...supplierForm, contact_name: e.target.value })}
                  placeholder="Ej: Lic. Ramírez"
                  className="field !border-white/10 !bg-white/5 !text-sand-50 placeholder:text-sand-200/30"
                />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Teléfono de Contacto">
                <input
                  type="tel"
                  value={supplierForm.phone}
                  onChange={(e) => setSupplierForm({ ...supplierForm, phone: e.target.value })}
                  placeholder="809-555-1234"
                  className="field !border-white/10 !bg-white/5 !text-sand-50 placeholder:text-sand-200/30"
                />
              </Field>
              <Field label="Correo Electrónico">
                <input
                  type="email"
                  value={supplierForm.email}
                  onChange={(e) => setSupplierForm({ ...supplierForm, email: e.target.value })}
                  placeholder="proveedor@email.com"
                  className="field !border-white/10 !bg-white/5 !text-sand-50 placeholder:text-sand-200/30"
                />
              </Field>
            </div>
            <Field label="Dirección Física">
              <input
                type="text"
                value={supplierForm.address}
                onChange={(e) => setSupplierForm({ ...supplierForm, address: e.target.value })}
                placeholder="Av. 27 de Febrero, Santo Domingo"
                className="field !border-white/10 !bg-white/5 !text-sand-50 placeholder:text-sand-200/30"
              />
            </Field>
          </form>
        </Modal>
      )}

      {/* Modal Nueva Orden de Compra */}
      {modalOrder && (
        <Modal
          title="Nueva Orden de Compra"
          onClose={() => setModalOrder(false)}
          footer={
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setModalOrder(false)}
                className="rounded-full border border-white/10 px-4 py-2 text-xs font-semibold text-sand-200 hover:bg-white/10"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleCreateOrder}
                className="rounded-full bg-army-700 px-5 py-2 text-xs font-semibold text-sand-50 shadow-md hover:bg-army-600"
              >
                Emitir Orden
              </button>
            </div>
          }
        >
          <form onSubmit={handleCreateOrder} className="space-y-4">
            <Field label="Proveedor">
              <select
                value={orderForm.supplier_id}
                onChange={(e) => setOrderForm({ ...orderForm, supplier_id: e.target.value })}
                className="field !border-white/10 !bg-white/5 !text-sand-50"
              >
                <option value="" className="bg-army-950 text-white">
                  Seleccionar proveedor...
                </option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id} className="bg-army-950 text-white">
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Sucursal de Destino / Almacén">
              <select
                value={orderForm.store_id || storeId}
                onChange={(e) => setOrderForm({ ...orderForm, store_id: e.target.value })}
                className="field !border-white/10 !bg-white/5 !text-sand-50"
              >
                {stores.map((s) => (
                  <option key={s.id} value={s.id} className="bg-army-950 text-white">
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Monto Total Estimado (RD$) *">
              <input
                type="number"
                step="any"
                required
                value={orderForm.total}
                onChange={(e) => setOrderForm({ ...orderForm, total: e.target.value })}
                placeholder="0.00"
                className="field !border-white/10 !bg-white/5 !text-sand-50 font-mono"
              />
            </Field>

            <Field label="Notas / Referencia de Factura">
              <textarea
                rows={2}
                value={orderForm.notes}
                onChange={(e) => setOrderForm({ ...orderForm, notes: e.target.value })}
                placeholder="Detalle de fragancias o condición comercial..."
                className="field !border-white/10 !bg-white/5 !text-sand-50"
              />
            </Field>
          </form>
        </Modal>
      )}
    </div>
  )
}
