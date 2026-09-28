'use client'

import { useState } from 'react'
import { useAdmin } from '@/components/admin/AdminContext'
import { Badge, Field, LiquidCard, Loading, Modal, PageTitle, Stat, td, th } from '@/components/admin/ui'
import { rows, run, useLoad } from '@/components/admin/hooks'
import { money } from '@/lib/format'
import { CheckCircle2, Clock, PackageCheck, Plus, Search, Truck, Users, AlertCircle, Trash2 } from 'lucide-react'
import type { PurchaseOrder, Supplier } from '@/lib/types'
import {
  createSupplierAction,
  createPurchaseOrderAction,
  receivePurchaseOrderAction,
  fetchPurchasesDataAction,
  deleteSupplierAction,
  deletePurchaseOrderAction,
} from '@/actions/purchases'

export default function ComprasPage() {
  const { supabase, companyId, storeId, stores, toast } = useAdmin()
  const [tab, setTab] = useState<'orders' | 'suppliers'>('orders')
  const [search, setSearch] = useState('')

  // Modales y estados de guardado
  const [modalSupplier, setModalSupplier] = useState(false)
  const [isSavingSupplier, setIsSavingSupplier] = useState(false)
  const [supplierForm, setSupplierForm] = useState({
    name: '',
    rnc: '',
    contact_name: '',
    phone: '',
    email: '',
    address: '',
    notes: '',
  })

  const [modalOrder, setModalOrder] = useState(false)
  const [isSavingOrder, setIsSavingOrder] = useState(false)
  const [orderForm, setOrderForm] = useState({
    supplier_id: '',
    store_id: storeId || '',
    total: '',
    notes: '',
  })

  // Carga de datos con acción en servidor para evitar bloqueos de RLS
  const data = useLoad(async () => {
    const res = await fetchPurchasesDataAction({ companyId })
    if (res.success) {
      return { suppliers: res.suppliers as Supplier[], orders: res.orders as PurchaseOrder[] }
    }

    // Fallback a cliente
    const suppliers = await rows<Supplier>(
      supabase.from('suppliers').select('*').order('name'),
    )
    const orders = await rows<PurchaseOrder>(
      supabase
        .from('purchase_orders')
        .select('*, supplier:suppliers(name)')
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

    setIsSavingSupplier(true)
    try {
      const res = await createSupplierAction({
        companyId,
        name: supplierForm.name.trim(),
        rnc: supplierForm.rnc.trim() || null,
        contactName: supplierForm.contact_name.trim() || null,
        phone: supplierForm.phone.trim() || null,
        email: supplierForm.email.trim() || null,
        address: supplierForm.address.trim() || null,
        notes: supplierForm.notes.trim() || null,
      })

      if (!res.success) {
        return toast(res.error || 'Error al guardar proveedor', 'err')
      }

      toast('Proveedor registrado con éxito')
      setModalSupplier(false)
      setSupplierForm({ name: '', rnc: '', contact_name: '', phone: '', email: '', address: '', notes: '' })
      data.reload()
    } catch (e: any) {
      toast(e?.message || 'Error al guardar proveedor', 'err')
    } finally {
      setIsSavingSupplier(false)
    }
  }

  async function handleCreateOrder(e: React.FormEvent) {
    e.preventDefault()
    const targetStore = orderForm.store_id || storeId || stores[0]?.id
    if (!targetStore) return toast('Selecciona una sucursal para la recepción', 'err')
    const tot = Number(orderForm.total) || 0
    if (tot <= 0) return toast('El total estimado debe ser mayor a 0', 'err')

    setIsSavingOrder(true)
    try {
      const res = await createPurchaseOrderAction({
        companyId,
        storeId: targetStore,
        supplierId: orderForm.supplier_id || null,
        total: tot,
        notes: orderForm.notes.trim() || null,
      })

      if (!res.success) {
        return toast(res.error || 'Error al emitir orden de compra', 'err')
      }

      toast('Orden de compra emitida y registrada exitosamente')
      setModalOrder(false)
      setOrderForm({ supplier_id: '', store_id: '', total: '', notes: '' })
      data.reload()
    } catch (e: any) {
      toast(e?.message || 'Error al emitir orden de compra', 'err')
    } finally {
      setIsSavingOrder(false)
    }
  }

  async function handleReceiveOrder(order: PurchaseOrder) {
    if (!confirm(`¿Confirmar recepción de mercancía para la orden #${order.order_number}?`)) return

    try {
      const res = await receivePurchaseOrderAction(order.id)
      if (!res.success) {
        return toast(res.error || 'Error al recibir orden', 'err')
      }
      toast('Mercancía marcada como recibida')
      data.reload()
    } catch (e: any) {
      toast(e?.message || 'Error al recibir orden', 'err')
    }
  }

  async function handleDeleteSupplier(supplier: Supplier) {
    if (!confirm(`¿Estás seguro de eliminar el proveedor "${supplier.name}" del directorio?`)) return
    try {
      const res = await deleteSupplierAction(supplier.id)
      if (!res.success) return toast(res.error || 'Error al eliminar proveedor', 'err')
      toast('Proveedor eliminado correctamente')
      data.reload()
    } catch (e: any) {
      toast(e?.message || 'Error al eliminar proveedor', 'err')
    }
  }

  async function handleDeleteOrder(order: PurchaseOrder) {
    if (!confirm(`¿Estás seguro de eliminar la orden de compra #${order.order_number}?`)) return
    try {
      const res = await deletePurchaseOrderAction(order.id)
      if (!res.success) return toast(res.error || 'Error al eliminar orden', 'err')
      toast('Orden de compra eliminada')
      data.reload()
    } catch (e: any) {
      toast(e?.message || 'Error al eliminar orden', 'err')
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
    <div className="space-y-8 animate-fade-in">
      <PageTitle
        title="Compras & Proveedores"
        sub="Cadena de suministro, órdenes de compra, control de costos y recepción de mercancía"
        actions={
          <div className="flex items-center gap-2.5">
            {/* BOTÓN PROVEEDOR EN AMARILLO CON EL MISMO ESTILO QUE LA ORDEN */}
            <button
              type="button"
              onClick={() => setModalSupplier(true)}
              className="inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold tracking-wide border border-amber-400/50 bg-gradient-to-r from-amber-500/25 to-amber-600/15 text-amber-200 hover:from-amber-500/35 hover:to-amber-600/25 hover:border-amber-400/70 shadow-[0_4px_16px_rgba(217,119,6,0.25)] transition duration-200 active:scale-95 cursor-pointer"
            >
              <Plus size={14} className="text-amber-300" />
              <span>Nuevo Proveedor</span>
            </button>

            {/* BOTÓN ORDEN DE COMPRA EN VERDE COMO LOS DEMÁS */}
            <button
              type="button"
              onClick={() => setModalOrder(true)}
              className="btn-primary btn-sm inline-flex items-center gap-1.5 shadow-lift"
            >
              <Truck size={14} />
              <span>Nueva Orden de Compra</span>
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
                      No hay órdenes de compra registradas. Haz clic en "Nueva Orden de Compra" para registrar una.
                    </td>
                  </tr>
                ) : (
                  filteredOrders.map((o) => (
                    <tr key={o.id} className="hover:bg-white/[0.02] transition">
                      <td className={`${td} font-mono font-bold text-sand-50`}>#{o.order_number}</td>
                      <td className={td}>
                        <p className="font-semibold text-sand-50">{o.supplier?.name || 'Compra Directa / Proveedor General'}</p>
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
                        <div className="flex items-center justify-end gap-1.5">
                          {o.status !== 'received' && (
                            <button
                              type="button"
                              onClick={() => handleReceiveOrder(o)}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/20 transition cursor-pointer"
                            >
                              <PackageCheck size={13} /> Recibir mercancía
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteOrder(o)}
                            className="p-1.5 text-sand-200/50 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition"
                            title="Eliminar orden de compra"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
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
                  <th className={th}>RNC / IDENTIFICACIÓN</th>
                  <th className={th}>CONTACTO</th>
                  <th className={th}>TELÉFONO</th>
                  <th className={th}>CORREO</th>
                  <th className={`${th} text-right`}>ACCIONES</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {filteredSuppliers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-sm text-sand-200/40">
                      No hay proveedores registrados en el directorio. Haz clic en "Nuevo Proveedor" para dar de alta uno.
                    </td>
                  </tr>
                ) : (
                  filteredSuppliers.map((s) => (
                    <tr key={s.id} className="hover:bg-white/[0.02] transition">
                      <td className={`${td} font-semibold text-sand-50`}>
                        {s.name}
                        {s.notes && <p className="text-[11px] text-sand-200/40 font-normal">{s.notes}</p>}
                      </td>
                      <td className={`${td} font-mono text-xs text-sand-200/70`}>{s.rnc || '—'}</td>
                      <td className={td}>{s.contact_name || '—'}</td>
                      <td className={td}>{s.phone || '—'}</td>
                      <td className={`${td} text-xs text-sand-200/60`}>{s.email || '—'}</td>
                      <td className={`${td} text-right`}>
                        <button
                          type="button"
                          onClick={() => handleDeleteSupplier(s)}
                          className="p-1.5 text-sand-200/50 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition"
                          title="Eliminar proveedor del directorio"
                        >
                          <Trash2 size={14} />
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

      {/* Modal Nuevo Proveedor */}
      {modalSupplier && (
        <Modal
          title="Registrar Nuevo Proveedor (Suplidor)"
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
                disabled={isSavingSupplier}
                onClick={handleSaveSupplier}
                className="inline-flex items-center justify-center gap-1.5 rounded-full px-5 py-2 text-xs font-semibold tracking-wide border border-amber-400/50 bg-gradient-to-r from-amber-500/35 to-amber-600/25 text-amber-100 hover:from-amber-500/45 hover:to-amber-600/35 shadow-md active:scale-95 disabled:opacity-50"
              >
                {isSavingSupplier ? 'Guardando...' : 'Guardar Proveedor'}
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
                placeholder="Ej: Distribuidora Aromas del Caribe SRL"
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
            <Field label="Observaciones o Condiciones Comerciales">
              <input
                type="text"
                value={supplierForm.notes}
                onChange={(e) => setSupplierForm({ ...supplierForm, notes: e.target.value })}
                placeholder="Ej: Descuento 5% pronto pago, entrega en 48 horas..."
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
                disabled={isSavingOrder}
                onClick={handleCreateOrder}
                className="btn-primary !px-5 !py-2 text-xs disabled:opacity-50"
              >
                {isSavingOrder ? 'Emitiendo...' : 'Emitir Orden'}
              </button>
            </div>
          }
        >
          <form onSubmit={handleCreateOrder} className="space-y-4">
            <Field label="Proveedor (Suplidor)">
              <select
                value={orderForm.supplier_id}
                onChange={(e) => setOrderForm({ ...orderForm, supplier_id: e.target.value })}
                className="field !border-white/10 !bg-white/5 !text-sand-50"
              >
                <option value="" className="bg-army-950 text-white">
                  {suppliers.length === 0 ? 'Sin proveedor asignado (Compra directa)' : 'Seleccionar proveedor (opcional)...'}
                </option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id} className="bg-army-950 text-white">
                    {s.name}
                  </option>
                ))}
              </select>
              {suppliers.length === 0 && (
                <p className="mt-1 text-[11px] text-amber-300/80">
                  Tip: Puedes crear un proveedor con el botón amarillo "+ Nuevo Proveedor".
                </p>
              )}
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
                placeholder="Detalle de fragancias, número de factura o condición comercial..."
                className="field !border-white/10 !bg-white/5 !text-sand-50"
              />
            </Field>
          </form>
        </Modal>
      )}
    </div>
  )
}
