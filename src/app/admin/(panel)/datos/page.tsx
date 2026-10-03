'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
  FileSpreadsheet,
  Layers,
  UploadCloud,
  Download,
  CheckCircle2,
  Package,
  Users,
  TrendingDown,
  ShoppingCart,
  Sparkles,
  X,
} from 'lucide-react'
import { useAdmin } from '@/components/admin/AdminContext'

// Catálogo pre-cargado para la opción rápida "Desde el catálogo"
const PRESET_PERFUMES = [
  {
    name: '212 VIP Black',
    brand: 'Carolina Herrera',
    category: 'Diseñador',
    suggestedPrice: 6350,
    suggestedCost: 4500,
    sku: 'CH-212VIP-100',
    description: 'Eau de Parfum 100ml. Aromático fougère con notas de absenta, lavanda y vainilla.',
  },
  {
    name: 'Bad Boy Cobalt Elixir',
    brand: 'Carolina Herrera',
    category: 'Diseñador',
    suggestedPrice: 7400,
    suggestedCost: 5200,
    sku: 'CH-BBC-100',
    description: 'Eau de Parfum 100ml. Trufa negra, pimienta rosa y madera de cedro.',
  },
  {
    name: 'Supremacy In Oud',
    brand: 'Afnan',
    category: 'Árabes',
    suggestedPrice: 3800,
    suggestedCost: 2400,
    sku: 'AFN-SIO-100',
    description: 'Extrait de Parfum 100ml. Azafrán, lavanda, nuez moscada y madera de oud.',
  },
  {
    name: 'Yara & Yara Candy',
    brand: 'Lattafa',
    category: 'Árabes',
    suggestedPrice: 3500,
    suggestedCost: 2100,
    sku: 'LAT-YARA-100',
    description: 'Eau de Parfum 100ml. Dulce gourmand con notas tropicales, vainilla y caramelo.',
  },
  {
    name: 'Khamrah Qahwa',
    brand: 'Lattafa',
    category: 'Árabes',
    suggestedPrice: 3950,
    suggestedCost: 2600,
    sku: 'LAT-KHMQ-100',
    description: 'Eau de Parfum 100ml. Canela, cardamomo, café tostado y praliné.',
  },
  {
    name: 'Club de Nuit Intense Man',
    brand: 'Armaf',
    category: 'Árabes',
    suggestedPrice: 3200,
    suggestedCost: 2000,
    sku: 'ARM-CDNIM-105',
    description: 'Eau de Toilette 105ml. Limón, grosellas negras, abedul y ámbar gris.',
  },
  {
    name: 'Sauvage Elixir',
    brand: 'Dior',
    category: 'Diseñador',
    suggestedPrice: 11500,
    suggestedCost: 8500,
    sku: 'DIOR-SE-60',
    description: 'Elixir concentrado 60ml. Nuez moscada, canela, lavanda de Nyons y maderas ricas.',
  },
  {
    name: 'Aventus',
    brand: 'Creed',
    category: 'Nicho',
    suggestedPrice: 24500,
    suggestedCost: 18000,
    sku: 'CRD-AV-100',
    description: 'Eau de Parfum 100ml. Piña, bergamota, abedul y musgo de roble.',
  },
]

type ActiveTab = 'catalogo' | 'clientes' | 'ventas_gastos'

export default function DatosImportExportPage() {
  const { supabase, toast, storeId, companyId, planLimits, planName, isSuperAdmin } = useAdmin()
  const [activeTab, setActiveTab] = useState<ActiveTab>('catalogo')

  // Estado para Importación de Excel / CSV
  const [parsedRows, setParsedRows] = useState<Record<string, string>[]>([])
  const [detectedColumns, setDetectedColumns] = useState<string[]>([])
  const [showFilePreview, setShowFilePreview] = useState(false)
  const [isSavingFile, setIsSavingFile] = useState(false)

  // Estado para Catálogo Rápido
  const [showPresetModal, setShowPresetModal] = useState(false)
  const [selectedPresets, setSelectedPresets] = useState<Record<string, boolean>>({})
  const [presetPrices, setPresetPrices] = useState<Record<string, { price: number; cost: number; stock: number }>>({})
  const [isSavingPresets, setIsSavingPresets] = useState(false)

  // Exportador a CSV / Excel con UTF-8 BOM
  const exportToCSV = (filename: string, headers: string[], rowsData: (string | number)[][]) => {
    const csvContent =
      '\uFEFF' +
      [
        headers.join(','),
        ...rowsData.map((row) =>
          row
            .map((val) => {
              const str = String(val ?? '').replace(/"/g, '""')
              return `"${str}"`
            })
            .join(','),
        ),
      ].join('\r\n')

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.setAttribute('download', `${filename}_${new Date().toISOString().split('T')[0]}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    toast(`Archivo ${filename}.csv descargado`)
  }

  // 1. Exportar Catálogo Actual
  const handleExportProducts = async () => {
    try {
      const { data, error } = await supabase.from('products').select('*').order('name')
      if (error) throw error
      if (!data || data.length === 0) return toast('No hay productos para exportar', 'err')

      const headers = ['SKU', 'Nombre', 'Marca', 'Precio', 'Descripción', 'Activo']
      const rows = data.map((p: any) => [
        p.sku || '',
        p.name || '',
        p.brand || '',
        p.price || 0,
        p.description || '',
        p.active ? 'SI' : 'NO',
      ])
      exportToCSV('Catalogo_Productos', headers, rows)
    } catch (e: any) {
      toast(e.message || 'Error al exportar productos', 'err')
    }
  }

  // 2. Exportar Clientes
  const handleExportCustomers = async () => {
    try {
      const { data, error } = await supabase.from('customers').select('*').order('name')
      if (error) throw error
      if (!data || data.length === 0) return toast('No hay clientes para exportar', 'err')

      const headers = ['Nombre', 'Teléfono', 'Notas', 'Fecha de Registro']
      const rows = data.map((c: any) => [c.name || '', c.phone || '', c.notes || '', c.created_at?.split('T')[0] || ''])
      exportToCSV('Clientes_CRM', headers, rows)
    } catch (e: any) {
      toast(e.message || 'Error al exportar clientes', 'err')
    }
  }

  // 3. Exportar Ventas
  const handleExportOrders = async () => {
    try {
      const { data, error } = await supabase
        .from('orders')
        .select('order_number, created_at, customer_name, total, status, source, payment_method')
        .order('created_at', { ascending: false })
      if (error) throw error
      if (!data || data.length === 0) return toast('No hay ventas registradas', 'err')

      const headers = ['No. Orden', 'Fecha', 'Cliente', 'Total (RD$)', 'Estado', 'Canal', 'Método Pago']
      const rows = data.map((o: any) => [
        o.order_number,
        o.created_at?.split('T')[0] || '',
        o.customer_name || 'Consumidor Final',
        o.total || 0,
        o.status || '',
        o.source === 'catalog' ? 'Web' : 'Punto de Venta',
        o.payment_method || 'Efectivo',
      ])
      exportToCSV('Reporte_Ventas', headers, rows)
    } catch (e: any) {
      toast(e.message || 'Error al exportar ventas', 'err')
    }
  }

  // 4. Exportar Gastos
  const handleExportExpenses = async () => {
    try {
      const { data, error } = await supabase.from('expenses').select('*').order('created_at', { ascending: false })
      if (error) throw error
      if (!data || data.length === 0) return toast('No hay gastos registrados', 'err')

      const headers = ['Fecha', 'Categoría', 'Monto (RD$)', 'Descripción']
      const rows = data.map((ex: any) => [ex.created_at?.split('T')[0] || '', ex.category || 'General', ex.amount || 0, ex.concept || ex.notes || ''])
      exportToCSV('Reporte_Gastos', headers, rows)
    } catch (e: any) {
      toast(e.message || 'Error al exportar gastos', 'err')
    }
  }

  // Procesar archivo subido (.csv)
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = (evt) => {
      const text = evt.target?.result as string
      if (!text) return

      const lines = text.split(/\r?\n/).filter((l) => l.trim() !== '')
      if (lines.length < 2) {
        return toast('El archivo está vacío o no contiene encabezados', 'err')
      }

      const headers = lines[0].split(',').map((h) => h.replace(/^["']|["']$/g, '').trim())
      setDetectedColumns(headers)

      const items = lines.slice(1).map((line, idx) => {
        const values = line.split(',').map((v) => v.replace(/^["']|["']$/g, '').trim())
        const rowObj: Record<string, string> = { _id: String(idx) }
        headers.forEach((h, i) => {
          rowObj[h] = values[i] || ''
        })
        return rowObj
      })

      setParsedRows(items)
      setShowFilePreview(true)
    }
    reader.readAsText(file)
  }

  // Guardar archivo Excel / CSV procesado en la base de datos
  const handleSaveParsedProducts = async () => {
    if (parsedRows.length === 0) return

    // Validar límite del Plan SaaS de productos
    let prodsQ = supabase.from('products').select('*', { count: 'exact', head: true })
    if (companyId === 'c0000000-0000-0000-0000-000000000001') {
      prodsQ = prodsQ.or(`company_id.eq.${companyId},company_id.is.null`)
    } else if (companyId) {
      prodsQ = prodsQ.eq('company_id', companyId)
    }
    const { count: currentTotal } = await prodsQ
    const currentCount = currentTotal ?? 0
    const availableSlots = Math.max(0, planLimits.max_products - currentCount)

    if (!isSuperAdmin && parsedRows.length > availableSlots) {
      return toast(
        `No puedes importar ${parsedRows.length} productos. Tu ${planName} solo tiene ${availableSlots} cupo(s) disponible(s) (límite: ${planLimits.max_products} productos). Actualiza tu plan para importar catálogos más grandes.`,
        'err',
      )
    }

    setIsSavingFile(true)
    try {
      let savedCount = 0
      for (const row of parsedRows) {
        const nameKey = Object.keys(row).find((k) => /nombre|name|producto|perfume/i.test(k))
        const nameVal = nameKey ? row[nameKey] : Object.values(row)[0]
        if (!nameVal) continue

        const priceKey = Object.keys(row).find((k) => /precio|price|pvp/i.test(k))
        const priceVal = priceKey ? Number(row[priceKey]) || 0 : 0

        const brandKey = Object.keys(row).find((k) => /marca|brand/i.test(k))
        const brandVal = brandKey ? row[brandKey] : 'Infinite Smells'

        const skuKey = Object.keys(row).find((k) => /sku|código|codigo/i.test(k))
        const skuVal = skuKey ? row[skuKey] : `IS-${Math.random().toString(36).substring(2, 7).toUpperCase()}`

        const slug = String(nameVal)
          .toLowerCase()
          .replace(/[^\w\s-]/g, '')
          .replace(/[\s_-]+/g, '-')

        await supabase.from('products').upsert(
          {
            company_id: companyId,
            name: nameVal,
            brand: brandVal,
            price: priceVal,
            sku: skuVal,
            slug,
            active: true,
          },
          { onConflict: 'slug' },
        )
        savedCount++
      }

      toast(`¡Éxito! Se importaron ${savedCount} productos al catálogo.`)
      setShowFilePreview(false)
      setParsedRows([])
    } catch (e: any) {
      toast(e.message || 'Error al guardar los productos', 'err')
    } finally {
      setIsSavingFile(false)
    }
  }

  // Guardar perfumes seleccionados del catálogo rápido
  const handleSavePresets = async () => {
    const selectedKeys = Object.keys(selectedPresets).filter((k) => selectedPresets[k])
    if (selectedKeys.length === 0) {
      return toast('Selecciona al menos un perfume para importar', 'err')
    }

    // Validar límite del Plan SaaS de productos
    let prodsQ = supabase.from('products').select('*', { count: 'exact', head: true })
    if (companyId === 'c0000000-0000-0000-0000-000000000001') {
      prodsQ = prodsQ.or(`company_id.eq.${companyId},company_id.is.null`)
    } else if (companyId) {
      prodsQ = prodsQ.eq('company_id', companyId)
    }
    const { count: currentTotal } = await prodsQ
    const currentCount = currentTotal ?? 0
    const availableSlots = Math.max(0, planLimits.max_products - currentCount)

    if (!isSuperAdmin && selectedKeys.length > availableSlots) {
      return toast(
        `No puedes agregar ${selectedKeys.length} perfumes. Tu ${planName} solo tiene ${availableSlots} cupo(s) disponible(s) (límite: ${planLimits.max_products} productos).`,
        'err',
      )
    }

    setIsSavingPresets(true)
    try {
      let imported = 0
      for (const key of selectedKeys) {
        const item = PRESET_PERFUMES.find((p) => p.sku === key)
        if (!item) continue

        const custom = presetPrices[key] || {
          price: item.suggestedPrice,
          cost: item.suggestedCost,
          stock: 5,
        }

        const slug = item.name
          .toLowerCase()
          .replace(/[^\w\s-]/g, '')
          .replace(/[\s_-]+/g, '-')

        const { data: prodData } = await supabase
          .from('products')
          .upsert(
            {
              company_id: companyId,
              name: item.name,
              brand: item.brand,
              price: custom.price,
              sku: item.sku,
              slug,
              description: item.description,
              active: true,
            },
            { onConflict: 'slug' },
          )
          .select('id')
          .single()

        if (prodData?.id && storeId) {
          await supabase.from('inventory').upsert(
            {
              product_id: prodData.id,
              store_id: storeId,
              stock: custom.stock,
              unit_cost: custom.cost,
            },
            { onConflict: 'product_id,store_id' },
          )
        }
        imported++
      }

      toast(`¡Listo! ${imported} perfumes agregados con su precio e inventario.`)
      setShowPresetModal(false)
      setSelectedPresets({})
    } catch (e: any) {
      toast(e.message || 'Error al importar catálogo', 'err')
    } finally {
      setIsSavingPresets(false)
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-20 animate-fade-in">
      {/* CABECERA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <span className="text-xs font-mono font-bold uppercase tracking-wider text-emerald-400">
            Catálogo / Importar & Exportar
          </span>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-sand-50 mt-1">
            Importar y Exportar Datos
          </h1>
          <p className="text-xs sm:text-sm text-sand-200/60 mt-1">
            Trae tu inventario como prefieras o descarga copias de seguridad de tus clientes y finanzas.
          </p>
        </div>

        <Link
          href="/admin/configuracion"
          className="self-start rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-sand-200 hover:bg-white/10 transition"
        >
          ← Volver a Configuración
        </Link>
      </div>

      {/* PESTAÑAS */}
      <div className="flex items-center gap-2 overflow-x-auto border-b border-white/10 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('catalogo')}
          className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
            activeTab === 'catalogo'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
              : 'text-sand-200/60 hover:text-white hover:bg-white/[0.04]'
          }`}
        >
          <Package size={15} /> Catálogo & Inventario
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('clientes')}
          className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
            activeTab === 'clientes'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
              : 'text-sand-200/60 hover:text-white hover:bg-white/[0.04]'
          }`}
        >
          <Users size={15} /> Clientes & CRM
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('ventas_gastos')}
          className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
            activeTab === 'ventas_gastos'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
              : 'text-sand-200/60 hover:text-white hover:bg-white/[0.04]'
          }`}
        >
          <TrendingDown size={15} /> Ventas & Gastos
        </button>
      </div>

      {/* CONTENIDO: 1. CATÁLOGO */}
      {activeTab === 'catalogo' && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2">
            {/* TARJETA 1: DESDE ARCHIVO (EXCEL/CSV) */}
            <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur-xl shadow-lift hover:border-white/20 transition-all flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-3">
                  <div className="grid h-12 w-12 place-items-center rounded-2xl bg-amber-500/10 text-amber-300 border border-amber-500/25">
                    <FileSpreadsheet size={24} />
                  </div>
                  <div>
                    <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-amber-400">
                      TRAES UN EXCEL
                    </span>
                    <h2 className="font-display text-lg font-bold text-sand-50">Desde archivo</h2>
                  </div>
                </div>

                <p className="mt-4 text-xs text-sand-200/70 leading-relaxed">
                  Sube tu archivo <strong>.xlsx</strong> o <strong>.csv</strong>. Revisamos las columnas detectadas y confirmas antes de guardar en tu catálogo.
                </p>
              </div>

              <div className="mt-6 flex flex-col sm:flex-row items-center gap-3">
                <label className="flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-600 hover:bg-amber-500 text-black font-bold px-4 py-3 text-xs cursor-pointer shadow transition active:scale-95">
                  <UploadCloud size={16} />
                  <span>Subir archivo &gt;</span>
                  <input type="file" accept=".csv,.txt" className="hidden" onChange={handleFileUpload} />
                </label>

                <button
                  type="button"
                  onClick={() => {
                    const headers = ['SKU', 'Nombre', 'Marca', 'Precio', 'Costo', 'Stock', 'Descripcion']
                    const demo = [
                      ['IS-001', 'Dior Sauvage EDP 100ml', 'Dior', '7500', '5200', '10', 'Fragancia clásica'],
                      ['IS-002', 'Lattafa Yara 100ml', 'Lattafa', '3500', '2100', '15', 'Fragancia dulce'],
                    ]
                    exportToCSV('Plantilla_Catalogo', headers, demo)
                  }}
                  className="w-full text-center text-xs text-sand-200/60 hover:text-white underline py-1"
                >
                  Descargar plantilla (.csv)
                </button>
              </div>
            </div>

            {/* TARJETA 2: DESDE EL CATÁLOGO RÁPIDO */}
            <div className="relative overflow-hidden rounded-3xl border border-emerald-500/30 bg-gradient-to-br from-emerald-950/30 via-white/[0.03] to-white/[0.01] p-6 backdrop-blur-xl shadow-lift hover:border-emerald-500/50 transition-all flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-3">
                  <div className="grid h-12 w-12 place-items-center rounded-2xl bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                    <Layers size={24} />
                  </div>
                  <div>
                    <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-emerald-400">
                      LO MÁS RÁPIDO
                    </span>
                    <h2 className="font-display text-lg font-bold text-sand-50">Desde el catálogo</h2>
                  </div>
                </div>

                <p className="mt-4 text-xs text-sand-200/70 leading-relaxed">
                  Marca lo que vendes en nuestra galería de perfumes populares, define tus precios de venta y agrégalos a tu inventario al instante.
                </p>
              </div>

              <div className="mt-6">
                <button
                  type="button"
                  onClick={() => setShowPresetModal(true)}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-4 py-3 text-xs shadow transition active:scale-95"
                >
                  <Sparkles size={16} />
                  <span>Abrir el catálogo &gt;</span>
                </button>
              </div>
            </div>
          </div>

          {/* EXPORTAR CATÁLOGO */}
          <div className="rounded-3xl border border-white/10 bg-white/[0.02] p-5 backdrop-blur-xl flex flex-col sm:flex-row items-center justify-between gap-4">
            <div>
              <h3 className="font-display text-base font-bold text-sand-50">Exportar Catálogo Actual</h3>
              <p className="text-xs text-sand-200/60 mt-0.5">
                Descarga un reporte de todos tus productos activos con sus precios, SKU y marcas en formato Excel (.csv).
              </p>
            </div>
            <button
              type="button"
              onClick={handleExportProducts}
              className="flex items-center gap-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.12] px-4 py-2.5 text-xs font-bold text-sand-50 border border-white/15 transition active:scale-95 shrink-0"
            >
              <Download size={15} />
              <span>Exportar Catálogo (.csv)</span>
            </button>
          </div>
        </div>
      )}

      {/* CONTENIDO: 2. CLIENTES */}
      {activeTab === 'clientes' && (
        <div className="space-y-4">
          <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur-xl flex flex-col sm:flex-row items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-bold text-sand-50">Base de Datos de Clientes</h2>
              <p className="text-xs text-sand-200/60 mt-1 max-w-md">
                Descarga una copia completa de tus clientes con sus teléfonos para campañas de WhatsApp o impórtalos masivamente.
              </p>
            </div>
            <button
              type="button"
              onClick={handleExportCustomers}
              className="flex items-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-5 py-3 text-xs shadow transition active:scale-95"
            >
              <Download size={16} />
              <span>Exportar Clientes a Excel</span>
            </button>
          </div>
        </div>
      )}

      {/* CONTENIDO: 3. VENTAS Y GASTOS */}
      {activeTab === 'ventas_gastos' && (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur-xl flex flex-col justify-between">
            <div>
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-500/10 text-emerald-400 mb-3 border border-emerald-500/20">
                <ShoppingCart size={20} />
              </div>
              <h2 className="font-display text-lg font-bold text-sand-50">Historial de Ventas</h2>
              <p className="text-xs text-sand-200/60 mt-1">
                Descarga todos los tickets, pedidos del catálogo web y transacciones del punto de venta con sus totales y métodos de pago.
              </p>
            </div>
            <button
              type="button"
              onClick={handleExportOrders}
              className="mt-6 flex items-center justify-center gap-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-sand-50 font-bold py-2.5 text-xs border border-white/15 transition active:scale-95"
            >
              <Download size={15} />
              <span>Exportar Ventas (.csv)</span>
            </button>
          </div>

          <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur-xl flex flex-col justify-between">
            <div>
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-rose-500/10 text-rose-400 mb-3 border border-rose-500/20">
                <TrendingDown size={20} />
              </div>
              <h2 className="font-display text-lg font-bold text-sand-50">Registro de Gastos</h2>
              <p className="text-xs text-sand-200/60 mt-1">
                Descarga los egresos organizados por fecha y categoría para tu cuadre contable mensual.
              </p>
            </div>
            <button
              type="button"
              onClick={handleExportExpenses}
              className="mt-6 flex items-center justify-center gap-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-sand-50 font-bold py-2.5 text-xs border border-white/15 transition active:scale-95"
            >
              <Download size={15} />
              <span>Exportar Gastos (.csv)</span>
            </button>
          </div>
        </div>
      )}

      {/* MODAL: PREVISUALIZACIÓN DE ARCHIVO EXCEL/CSV */}
      {showFilePreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-2xl rounded-3xl border border-white/15 bg-[#0c150e] p-6 shadow-2xl space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <h3 className="font-display text-lg font-bold text-sand-50">Revisa las columnas detectadas</h3>
                <p className="text-xs text-sand-200/60">
                  Se detectaron {parsedRows.length} registros. Nada se guarda hasta que confirmes.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowFilePreview(false)}
                className="grid h-8 w-8 place-items-center rounded-full text-sand-200 hover:bg-white/10"
              >
                <X size={16} />
              </button>
            </div>

            <div className="overflow-x-auto flex-1 border border-white/10 rounded-2xl bg-black/30">
              <table className="w-full text-xs text-left">
                <thead className="bg-white/[0.04] border-b border-white/10 text-sand-200/70 font-semibold">
                  <tr>
                    {detectedColumns.map((c) => (
                      <th key={c} className="p-3 whitespace-nowrap">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {parsedRows.slice(0, 8).map((row) => (
                    <tr key={row._id} className="hover:bg-white/[0.02]">
                      {detectedColumns.map((c) => (
                        <td key={c} className="p-3 text-sand-100 whitespace-nowrap">
                          {row[c]}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-white/10">
              <span className="text-xs text-sand-200/50">
                Mostrando los primeros {Math.min(8, parsedRows.length)} de {parsedRows.length} productos
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowFilePreview(false)}
                  className="rounded-xl px-4 py-2 text-xs font-semibold text-sand-200 hover:bg-white/10"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={isSavingFile}
                  onClick={handleSaveParsedProducts}
                  className="flex items-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-bold px-4 py-2 text-xs shadow active:scale-95"
                >
                  <CheckCircle2 size={15} />
                  <span>{isSavingFile ? 'Guardando…' : `Confirmar y Guardar (${parsedRows.length})`}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: GALERÍA DE CATÁLOGO RÁPIDO */}
      {showPresetModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-3xl rounded-3xl border border-white/15 bg-[#0c150e] p-6 shadow-2xl space-y-4 max-h-[88vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-emerald-400">
                  Galería Rápida de Fragancias
                </span>
                <h3 className="font-display text-lg font-bold text-sand-50">Marca lo que vendes y ponles precio</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPresetModal(false)}
                className="grid h-8 w-8 place-items-center rounded-full text-sand-200 hover:bg-white/10"
              >
                <X size={16} />
              </button>
            </div>

            <div className="overflow-y-auto flex-1 space-y-2.5 pr-1">
              {PRESET_PERFUMES.map((perfume) => {
                const isChecked = Boolean(selectedPresets[perfume.sku])
                const custom = presetPrices[perfume.sku] || {
                  price: perfume.suggestedPrice,
                  cost: perfume.suggestedCost,
                  stock: 5,
                }

                return (
                  <div
                    key={perfume.sku}
                    className={`rounded-2xl border p-3.5 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      isChecked
                        ? 'border-emerald-500/50 bg-emerald-950/20'
                        : 'border-white/10 bg-white/[0.02] hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={(e) =>
                          setSelectedPresets((prev) => ({
                            ...prev,
                            [perfume.sku]: e.target.checked,
                          }))
                        }
                        className="mt-1 h-4 w-4 rounded accent-emerald-500 cursor-pointer"
                      />
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-sand-200/50">
                          {perfume.brand} · {perfume.category}
                        </span>
                        <h4 className="text-sm font-bold text-sand-50">{perfume.name}</h4>
                        <span className="text-[11px] text-sand-200/50 line-clamp-1">{perfume.description}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pl-7 sm:pl-0">
                      <div>
                        <span className="text-[9px] text-sand-200/50 block font-mono">PVP (RD$)</span>
                        <input
                          type="number"
                          value={custom.price}
                          onChange={(e) =>
                            setPresetPrices((prev) => ({
                              ...prev,
                              [perfume.sku]: { ...custom, price: Number(e.target.value) || 0 },
                            }))
                          }
                          className="w-24 rounded-lg border border-white/10 bg-black/40 px-2 py-1 text-xs font-mono font-bold text-emerald-300"
                        />
                      </div>

                      <div>
                        <span className="text-[9px] text-sand-200/50 block font-mono">Costo (RD$)</span>
                        <input
                          type="number"
                          value={custom.cost}
                          onChange={(e) =>
                            setPresetPrices((prev) => ({
                              ...prev,
                              [perfume.sku]: { ...custom, cost: Number(e.target.value) || 0 },
                            }))
                          }
                          className="w-24 rounded-lg border border-white/10 bg-black/40 px-2 py-1 text-xs font-mono text-sand-200/80"
                        />
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-white/10">
              <span className="text-xs text-sand-200/60 font-medium">
                {Object.values(selectedPresets).filter(Boolean).length} seleccionados
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowPresetModal(false)}
                  className="rounded-xl px-4 py-2 text-xs font-semibold text-sand-200 hover:bg-white/10"
                >
                  Cerrar
                </button>
                <button
                  type="button"
                  disabled={isSavingPresets}
                  onClick={handleSavePresets}
                  className="flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-5 py-2 text-xs shadow active:scale-95"
                >
                  <CheckCircle2 size={15} />
                  <span>
                    {isSavingPresets
                      ? 'Guardando…'
                      : `Importar seleccionados (${Object.values(selectedPresets).filter(Boolean).length})`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
