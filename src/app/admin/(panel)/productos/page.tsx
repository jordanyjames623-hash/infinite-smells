'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  ImageOff,
  Plus,
  Search,
  Trash2,
  DollarSign,
  Percent,
  LayoutGrid,
  List,
  Rows3,
  ArrowUpDown,
  Filter,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  Lock,
  ArrowLeft,
  X,
  Layers,
} from 'lucide-react'
import { useAdmin } from '@/components/admin/AdminContext'
import { Badge, Field, Loading, Modal, PageTitle, th, td } from '@/components/admin/ui'
import { errMsg, one, rows, run, useLoad } from '@/components/admin/hooks'
import { money, slugify } from '@/lib/format'
import { compressImage, compressImageWithStats } from '@/lib/image'
import type { Category, Product } from '@/lib/types'
import { formatProductSize } from '@/lib/types'
import { saveProductWholesalePriceAction } from '@/actions/wholesale'
import { createProductAction, deleteProductAction, linkProductVariantAction, saveProductCostAction, unlinkProductVariantAction } from '@/actions/products'
import { uploadProductImageAction } from '@/actions/storage'
import { registrarAuditoria } from '@/lib/audit'

interface Editing {
  notes: string
  id?: string
  name: string
  brand: string
  sku: string
  slug: string
  description: string
  category_id: string
  price: string
  wholesale_price: string
  wholesale_price_2: string
  cost: string
  marginPct: string
  active: boolean
  featured: boolean
  image_url: string
  initialStock: string
  file: File | null
  preview: string
  size_type: '' | 'liquid' | 'superior' | 'inferior'
  size_value: string
  parent_id: string
}

const blank = (): Editing => ({
  notes: '',
  name: '',
  brand: '',
  sku: '',
  slug: '',
  description: '',
  category_id: '',
  price: '',
  wholesale_price: '',
  wholesale_price_2: '',
  cost: '',
  marginPct: '50',
  active: true,
  featured: false,
  image_url: '',
  initialStock: '',
  file: null,
  preview: '',
  size_type: '',
  size_value: '',
  parent_id: '',
})

export default function ProductosPage() {
  const { supabase, isManager, isAdmin, storeId, toast, companyId, planLimits, planName, isSuperAdmin } = useAdmin()
  const [q, setQ] = useState('')
  const [edit, setEdit] = useState<Editing | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  // Vistas y filtros de organización (Cuadros, En fila, Tabla)
  const [viewMode, setViewMode] = useState<'grid' | 'list' | 'table'>('grid')
  const [selectedCat, setSelectedCat] = useState('')
  const [selectedStatus, setSelectedStatus] = useState<'all' | 'in_stock' | 'out_of_stock' | 'featured' | 'hidden'>('all')
  const [selectedSizeType, setSelectedSizeType] = useState<'all' | 'liquid' | 'superior' | 'inferior'>('all')
  const [linkingProductId, setLinkingProductId] = useState('')
  const [sortBy, setSortBy] = useState<string>('name_asc')
  const [isDesktop, setIsDesktop] = useState(false)

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)')
    setIsDesktop(mq.matches)
    const handler = (e: MediaQueryListEvent) => setIsDesktop(e.matches)
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }, [])

  const data = useLoad(async () => {
    let prodsQ = supabase.from('products').select('*').order('name')
    if (companyId) {
      if (companyId === 'c0000000-0000-0000-0000-000000000001') {
        prodsQ = prodsQ.or(`company_id.eq.${companyId},company_id.is.null`)
      } else {
        prodsQ = prodsQ.eq('company_id', companyId)
      }
    }

    let catsQ = supabase.from('categories').select('*').order('sort_order')
    if (companyId) {
      if (companyId === 'c0000000-0000-0000-0000-000000000001') {
        catsQ = catsQ.or(`company_id.eq.${companyId},company_id.is.null`)
      } else {
        catsQ = catsQ.eq('company_id', companyId)
      }
    }

    const [products, categories, costs, inv, wholesaleRes, wholesaleRes2] = await Promise.all([
      rows<Product>(prodsQ),
      rows<Category>(catsQ),
      isManager ? rows<{ product_id: string; unit_cost: number }>(supabase.from('product_costs').select('*')) : Promise.resolve([]),
      storeId
        ? rows<{ product_id: string; quantity: number }>(supabase.from('inventory').select('product_id,quantity').eq('store_id', storeId))
        : Promise.resolve([]),
      supabase.from('settings').select('value').eq('key', 'product_wholesale_prices').maybeSingle(),
      supabase.from('settings').select('value').eq('key', 'product_wholesale_prices_2').maybeSingle(),
    ])
    let wholesalePrices: Record<string, number> = {}
    if (wholesaleRes.data?.value) {
      if (typeof wholesaleRes.data.value === 'object' && !Array.isArray(wholesaleRes.data.value)) {
        wholesalePrices = wholesaleRes.data.value as Record<string, number>
      } else if (typeof wholesaleRes.data.value === 'string') {
        try { wholesalePrices = JSON.parse(wholesaleRes.data.value) } catch {}
      }
    }
    let wholesalePrices2: Record<string, number> = {}
    if (wholesaleRes2.data?.value) {
      if (typeof wholesaleRes2.data.value === 'object' && !Array.isArray(wholesaleRes2.data.value)) {
        wholesalePrices2 = wholesaleRes2.data.value as Record<string, number>
      } else if (typeof wholesaleRes2.data.value === 'string') {
        try { wholesalePrices2 = JSON.parse(wholesaleRes2.data.value) } catch {}
      }
    }
    return { products, categories, costs, inv, wholesalePrices, wholesalePrices2 }
  }, [storeId, isManager, companyId])

  const costOf = useMemo(() => new Map((data.data?.costs ?? []).map((c) => [c.product_id, Number(c.unit_cost)])), [data.data])
  const stockOf = useMemo(() => new Map((data.data?.inv ?? []).map((i) => [i.product_id, i.quantity])), [data.data])
  const catName = (id: string | null) => data.data?.categories.find((c) => c.id === id)?.name ?? '—'

  const decantCount = useMemo(() => {
    const decantCatId = data.data?.categories.find((c) => c.slug === 'decants' || c.slug === 'decant')?.id
    return (data.data?.products ?? []).filter(
      (p) => (decantCatId && p.category_id === decantCatId) || p.sku?.startsWith('DEC') || p.name.toLowerCase().includes('decant'),
    ).length
  }, [data.data])

  // Lista filtrada y organizada por los criterios del administrador
  const filteredList = useMemo(() => {
    const term = q.trim().toLowerCase()

    let items = (data.data?.products ?? []).filter((p) => {
      // 1. Buscador por texto libre
      if (term) {
        const matches = [p.name, p.brand ?? '', p.sku ?? '', p.description ?? '', p.notes ?? ''].some((s) =>
          s.toLowerCase().includes(term),
        )
        if (!matches) return false
      }

      // 2. Filtro de Categoría
      if (selectedCat) {
        if (selectedCat === 'decants') {
          const decantCatId = data.data?.categories.find((c) => c.slug === 'decants' || c.slug === 'decant')?.id
          const isDecant = (decantCatId && p.category_id === decantCatId) || p.sku?.startsWith('DEC') || p.name.toLowerCase().includes('decant')
          if (!isDecant) return false
        } else if (p.category_id !== selectedCat) {
          return false
        }
      }

      // 3. Filtro de Estado / Stock
      const stock = stockOf.get(p.id) ?? 0
      if (selectedStatus === 'in_stock' && stock <= 0) return false
      if (selectedStatus === 'out_of_stock' && stock > 0) return false
      if (selectedStatus === 'featured' && !p.featured) return false
      if (selectedStatus === 'hidden' && p.active) return false

      // 4. Filtro por tipo de size (liquid, superior, inferior)
      if (selectedSizeType !== 'all' && p.size_type !== selectedSizeType) {
        return false
      }

      return true
    })

    // 4. Ordenamiento
    items = [...items].sort((a, b) => {
      const priceA = Number(a.price) || 0
      const priceB = Number(b.price) || 0
      const stockA = stockOf.get(a.id) ?? 0
      const stockB = stockOf.get(b.id) ?? 0
      const costA = costOf.get(a.id) ?? 0
      const costB = costOf.get(b.id) ?? 0
      const marginA = costA > 0 ? (priceA - costA) / costA : 0
      const marginB = costB > 0 ? (priceB - costB) / costB : 0

      switch (sortBy) {
        case 'name_asc':
          return (a.name || '').localeCompare(b.name || '')
        case 'name_desc':
          return (b.name || '').localeCompare(a.name || '')
        case 'price_desc':
          return priceB - priceA
        case 'price_asc':
          return priceA - priceB
        case 'stock_desc':
          return stockB - stockA
        case 'stock_asc':
          return stockA - stockB
        case 'margin_desc':
          return marginB - marginA
        case 'brand_asc':
          return (a.brand || '').localeCompare(b.brand || '')
        default:
          return 0
      }
    })

    return items
  }, [data.data, q, selectedCat, selectedStatus, selectedSizeType, sortBy, stockOf, costOf])

  const totalProductsCount = data.data?.products?.length ?? 0
  const isProductLimitReached = !isSuperAdmin && totalProductsCount >= planLimits.max_products

  function open(p?: Product, defaultParentId?: string) {
    if (!isManager) return
    if (!p && isProductLimitReached) {
      return toast(
        `Has alcanzado el límite de ${planLimits.max_products} productos de tu ${planName}. Actualiza tu plan para agregar más artículos.`,
        'err',
      )
    }
    if (!p) {
      return setEdit({
        ...blank(),
        parent_id: defaultParentId || '',
      })
    }
    const curCost = costOf.has(p.id) ? String(costOf.get(p.id)) : ''
    const cNum = Number(curCost) || 0
    const pNum = Number(p.price) || 0
    let mStr = '50'
    if (cNum > 0 && pNum > 0) {
      mStr = String(Math.round(((pNum - cNum) / cNum) * 100))
    }
    setEdit({
      id: p.id,
      notes: p.notes ?? '',
      name: p.name,
      brand: p.brand ?? '',
      sku: p.sku,
      slug: p.slug,
      description: p.description ?? '',
      category_id: p.category_id ?? '',
      price: String(p.price),
      wholesale_price:
        p.id && data.data?.wholesalePrices?.[p.id]
          ? String(data.data.wholesalePrices[p.id])
          : p.wholesale_price
          ? String(p.wholesale_price)
          : '',
      wholesale_price_2:
        p.id && data.data?.wholesalePrices2?.[p.id]
          ? String(data.data.wholesalePrices2[p.id])
          : (p as any).wholesale_price_2
          ? String((p as any).wholesale_price_2)
          : '',
      cost: curCost,
      marginPct: mStr,
      active: p.active,
      featured: p.featured,
      image_url: p.image_url ?? '',
      initialStock: '',
      file: null,
      preview: p.image_url ?? '',
      size_type: (p.size_type as any) ?? '',
      size_value: p.size_value ?? '',
      parent_id: p.parent_id ?? '',
    })
  }

  async function handleUnlinkVariant(variantId: string) {
    setBusy(true)
    try {
      const res = await unlinkProductVariantAction({ childId: variantId, companyId })
      if (!res.success) throw new Error(res.error)
      toast('Variante desvinculada')
      if (edit && edit.id === variantId) {
        set('parent_id', '')
      }
      data.reload()
    } catch (e) {
      toast(errMsg(e), 'err')
    } finally {
      setBusy(false)
    }
  }

  async function handleLinkVariant(parentId: string, childId: string) {
    if (!childId) return
    setBusy(true)
    try {
      const res = await linkProductVariantAction({ parentId, childId, companyId })
      if (!res.success) throw new Error(res.error)
      toast('Variante vinculada exitosamente')
      setLinkingProductId('')
      data.reload()
    } catch (e) {
      toast(errMsg(e), 'err')
    } finally {
      setBusy(false)
    }
  }

  function set<K extends keyof Editing>(k: K, v: Editing[K]) {
    setEdit((e) => (e ? { ...e, [k]: v } : e))
  }

  // Actualizar costo y calcular precio de venta en base al margen %
  function handleCostChange(cVal: string) {
    if (!edit) return
    const cNum = Number(cVal)
    const mNum = Number(edit.marginPct) || 0
    if (!isNaN(cNum) && cNum > 0 && mNum > 0) {
      const calcPrice = Math.max(50, Math.round((cNum * (1 + mNum / 100)) / 25) * 25)
      setEdit((e) => (e ? { ...e, cost: cVal, price: String(calcPrice) } : e))
    } else {
      setEdit((e) => (e ? { ...e, cost: cVal } : e))
    }
  }

  // Actualizar margen % y calcular precio de venta automáticamente
  function handleMarginChange(mVal: string) {
    if (!edit) return
    const mNum = Number(mVal)
    const cNum = Number(edit.cost) || 0
    if (!isNaN(mNum) && cNum > 0) {
      const calcPrice = Math.max(50, Math.round((cNum * (1 + mNum / 100)) / 25) * 25)
      setEdit((e) => (e ? { ...e, marginPct: mVal, price: String(calcPrice) } : e))
    } else {
      setEdit((e) => (e ? { ...e, marginPct: mVal } : e))
    }
  }

  // Actualizar precio de venta libremente y calcular el margen resultante sobre costo
  function handlePriceChange(pVal: string) {
    if (!edit) return
    const pNum = Number(pVal)
    const cNum = Number(edit.cost) || 0
    if (!isNaN(pNum) && cNum > 0 && pNum > 0) {
      const calcMarkup = String(Math.round(((pNum - cNum) / cNum) * 100))
      setEdit((e) => (e ? { ...e, price: pVal, marginPct: calcMarkup } : e))
    } else {
      setEdit((e) => (e ? { ...e, price: pVal } : e))
    }
  }

  async function save() {
    if (!edit) return
    if (!edit.name.trim()) return toast('Escribe el nombre del producto', 'err')
    if (edit.price === '' || Number(edit.price) < 0) return toast('Escribe un precio válido', 'err')

    if (edit.size_type === 'liquid') {
      const ml = Number(edit.size_value)
      if (!edit.size_value || isNaN(ml) || ml <= 0) return toast('El tamaño en ml debe ser un número mayor a 0', 'err')
    } else if (edit.size_type === 'superior') {
      const validSuperior = ['S', 'M', 'L', 'XL', 'XXL', 'Unitalla']
      if (!validSuperior.includes(edit.size_value)) return toast('Selecciona una talla superior válida (S, M, L, XL, XXL, Unitalla)', 'err')
    } else if (edit.size_type === 'inferior') {
      const num = parseInt(edit.size_value, 10)
      if (isNaN(num) || num < 26 || num > 51) return toast('La talla de calzado debe ser un número entero entre 26 y 51', 'err')
    }
    if (!edit.id && isProductLimitReached) {
      return toast(
        `Has alcanzado el límite de ${planLimits.max_products} productos de tu ${planName}.`,
        'err',
      )
    }
    setBusy(true)
    try {
      const payload = {
        company_id: companyId,
        name: edit.name.trim(),
        brand: edit.brand.trim() || null,
        sku: edit.sku.trim() || slugify(edit.name).toUpperCase(),
        slug: edit.slug.trim() || slugify(edit.name),
        description: edit.description.trim() || null,
        notes: edit.notes.trim() || null,
        category_id: edit.category_id || null,
        price: Number(edit.price),
        active: edit.active,
        featured: edit.featured,
        size_type: edit.size_type || null,
        size_value: edit.size_type && edit.size_value ? String(edit.size_value).trim() : null,
        parent_id: edit.parent_id || null,
      }
      let id = edit.id
      if (id) {
        await run(supabase.from('products').update(payload).eq('id', id))
        // Hotfix: el costo en edición va por Server Action (admin); el
        // upsert de navegador ya no corre aquí y sin esto se perdía en silencio.
        if (isManager && edit.cost !== '') {
          const costRes = await saveProductCostAction(id, Number(edit.cost))
          if (!costRes.success) throw new Error(costRes.error || 'Error al guardar el costo')
        }
      } else {
        const createRes = await createProductAction({
          companyId,
          name: payload.name,
          brand: payload.brand,
          sku: payload.sku,
          slug: payload.slug,
          description: payload.description,
          notes: payload.notes,
          category_id: payload.category_id,
          price: payload.price,
          active: payload.active,
          featured: payload.featured,
          size_type: payload.size_type,
          size_value: payload.size_value,
          parent_id: payload.parent_id,
          // Hotfix Etapa 2: el costo viaja dentro de la acción (admin); el
          // upsert de navegador daba 42501 y dejaba el producto sin costo.
          unit_cost: isManager && edit.cost !== '' ? Number(edit.cost) : undefined,
        })
        if (!createRes.success) throw new Error(createRes.error || 'Error al crear producto')
        id = createRes.id
      }

      if (edit.file && id) {
        const fileToUpload = await compressImage(edit.file, { maxWidth: 1200, maxHeight: 1200, quality: 0.82 })
        const formData = new FormData()
        formData.append('file', fileToUpload)
        formData.append('productId', id)
        const uploadRes = await uploadProductImageAction(formData)
        if (!uploadRes.success) {
          throw new Error(uploadRes.error || 'Error al subir imagen de producto')
        }
      }
      if (!edit.id && Number(edit.initialStock) > 0 && storeId && id) {
        await run(
          supabase.rpc('adjust_inventory', {
            p_product: id,
            p_store: storeId,
            p_delta: Math.round(Number(edit.initialStock)),
            p_reason: 'restock',
            p_note: 'Existencia inicial',
          }),
        )
      }
      if (id) {
        await saveProductWholesalePriceAction(id, edit.wholesale_price.trim() !== '' ? Number(edit.wholesale_price) : null, 1)
        await saveProductWholesalePriceAction(id, edit.wholesale_price_2.trim() !== '' ? Number(edit.wholesale_price_2) : null, 2)
      }
      if (edit.id) {
        try {
          await registrarAuditoria({
            companyId,
            modulo: 'productos',
            accion: 'UPDATE',
            registro_id: id,
            detalle: {
              id,
              nombre: payload.name,
              sku: payload.sku,
              cambios: {
                precio_anterior: edit.price,
                precio_nuevo: payload.price,
                activo: payload.active,
              },
            },
          })
        } catch (auditErr: any) {
          console.error('AUDIT FAILED:', auditErr)
        }
      } else {
        try {
          await registrarAuditoria({
            companyId,
            modulo: 'productos',
            accion: 'CREATE',
            registro_id: id,
            detalle: {
              id,
              nombre: payload.name,
              sku: payload.sku,
              precio: payload.price,
              marca: payload.brand,
            },
          })
        } catch (auditErr: any) {
          console.error('AUDIT FAILED:', auditErr)
        }
      }
      toast('Producto guardado')
      setEdit(null)
      data.reload()
    } catch (e) {
      toast(errMsg(e), 'err')
    } finally {
      setBusy(false)
    }
  }

  async function handleConfirmDelete() {
    if (!edit?.id) return
    const targetProduct = {
      id: edit.id,
      name: edit.name,
      sku: edit.sku,
      brand: edit.brand,
      price: edit.price,
    }
    setBusy(true)
    try {
      // C-03: el borrado va por Server Action guardada (admin + empresa del registro).
      const delRes = await deleteProductAction(targetProduct.id)
      if (!delRes.success) {
        toast(delRes.error || 'Error al eliminar producto', 'err')
        setConfirmDelete(false)
        return
      }
      let auditOk = false
      try {
        const auditRes = await registrarAuditoria({
          modulo: 'productos',
          accion: 'DELETE',
          registro_id: targetProduct.id,
          detalle: {
            id: targetProduct.id,
            nombre: targetProduct.name,
            sku: targetProduct.sku,
            precio: targetProduct.price,
            marca: targetProduct.brand,
          },
        })
        auditOk = Boolean(auditRes?.success)
      } catch (auditErr: any) {
        console.error('AUDIT FAILED:', auditErr)
      }
      toast(auditOk ? 'Producto eliminado (registrado en auditoría)' : 'Producto eliminado correctamente')
      setConfirmDelete(false)
      setEdit(null)
      data.reload()
    } catch (e: any) {
      toast(errMsg(e), 'err')
      setConfirmDelete(false)
    } finally {
      setBusy(false)
    }
  }


  function renderSizeFields() {
    if (!edit) return null
    return (
      <div className="rounded-2xl border border-white/10 bg-black/30 p-3.5 sm:p-4 space-y-3">
        <div className="flex items-center justify-between border-b border-white/5 pb-2">
          <span className="text-xs font-bold text-emerald-400 flex items-center gap-1.5 uppercase font-mono">
            📏 Tipo de Size / Talla
          </span>
          {edit.size_type && edit.size_value && (
            <span className="text-xs font-bold text-sand-50 bg-white/10 px-2 py-0.5 rounded-lg font-mono">
              {formatProductSize(edit.size_type, edit.size_value)}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
          <div>
            <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">
              Tipo de size
            </label>
            <select
              className="field !py-2 text-sm"
              value={edit.size_type}
              onChange={(e) => {
                const newType = e.target.value as Editing['size_type']
                setEdit((x) =>
                  x
                    ? {
                        ...x,
                        size_type: newType,
                        size_value: newType === 'superior' ? (x.size_value || 'M') : '',
                      }
                    : x,
                )
              }}
            >
              <option value="">Sin size</option>
              <option value="liquid">Liquid (Perfumes / Líquidos en ml)</option>
              <option value="superior">Superior (Ropa: S, M, L, XL, XXL, Unitalla)</option>
              <option value="inferior">Inferior (Calzado: 26 al 51)</option>
            </select>
          </div>

          {edit.size_type === 'liquid' && (
            <div>
              <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">
                Mililitros (ml) — Mayor a 0
              </label>
              <input
                type="number"
                min="1"
                step="1"
                placeholder="Ej. 50, 100"
                className="field !py-2 font-mono text-sm"
                value={edit.size_value}
                onChange={(e) => set('size_value', e.target.value)}
              />
            </div>
          )}

          {edit.size_type === 'superior' && (
            <div>
              <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">
                Talla de prenda
              </label>
              <select
                className="field !py-2 text-sm"
                value={edit.size_value}
                onChange={(e) => set('size_value', e.target.value)}
              >
                <option value="">Selecciona talla</option>
                {['S', 'M', 'L', 'XL', 'XXL', 'Unitalla'].map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
          )}

          {edit.size_type === 'inferior' && (
            <div>
              <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">
                Talla de calzado (26 al 51)
              </label>
              <input
                type="number"
                min="26"
                max="51"
                step="1"
                placeholder="Ej. 42"
                className="field !py-2 font-mono text-sm"
                value={edit.size_value}
                onChange={(e) => set('size_value', e.target.value)}
              />
            </div>
          )}
        </div>
      </div>
    )
  }

  function renderVariantsSection() {
    if (!edit) return null
    const parentProd = edit.parent_id ? data.data?.products.find((p) => p.id === edit.parent_id) : null
    const childVariants = edit.id ? (data.data?.products ?? []).filter((p) => p.parent_id === edit.id) : []

    return (
      <div className="rounded-2xl border border-white/10 bg-black/30 p-3.5 sm:p-4 space-y-3">
        <div className="flex items-center justify-between border-b border-white/5 pb-2">
          <span className="text-xs font-bold text-purple-400 flex items-center gap-1.5 uppercase font-mono">
            <Layers size={14} /> Variantes del Producto
          </span>
          {edit.id && !edit.parent_id && (
            <button
              type="button"
              onClick={() => open(undefined, edit.id)}
              className="px-2.5 py-1 text-[11px] font-bold rounded-lg bg-purple-500/20 text-purple-300 hover:bg-purple-500/30 border border-purple-500/30 transition flex items-center gap-1 cursor-pointer"
            >
              <Plus size={12} /> Crear variante
            </button>
          )}
        </div>

        {edit.parent_id ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl bg-purple-950/25 border border-purple-500/30 text-xs">
            <div>
              <span className="text-sand-200/70 block text-[10px]">Este producto es una variante de:</span>
              <span className="font-bold text-purple-200">{parentProd?.name || 'Producto Principal'}</span>
            </div>
            {edit.id && (
              <button
                type="button"
                disabled={busy}
                onClick={() => handleUnlinkVariant(edit.id!)}
                className="px-2.5 py-1 text-xs rounded-lg bg-rose-500/20 text-rose-300 hover:bg-rose-500/30 border border-rose-500/30 transition cursor-pointer self-start sm:self-auto"
              >
                Desvincular variante
              </button>
            )}
          </div>
        ) : edit.id ? (
          <div className="space-y-3">
            {childVariants.length === 0 ? (
              <p className="text-xs text-sand-200/60 italic">
                Este producto no tiene variantes asociadas. Puedes crear una nueva variante (con su propio precio, stock y size) o vincular un producto existente abajo.
              </p>
            ) : (
              <div className="space-y-2">
                <span className="text-[10px] text-sand-200/50 uppercase font-bold block">
                  Variantes asociadas ({childVariants.length}):
                </span>
                <div className="grid gap-2">
                  {childVariants.map((v) => (
                    <div
                      key={v.id}
                      className="flex items-center justify-between p-2.5 rounded-xl bg-white/[0.03] border border-white/5 text-xs hover:border-white/10 transition"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-medium text-sand-50 truncate">{v.name}</span>
                        {v.size_type && v.size_value && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-mono text-[10px] shrink-0">
                            {formatProductSize(v.size_type, v.size_value)}
                          </span>
                        )}
                        <span className="font-mono text-sand-200/60 text-[11px] shrink-0">{money(v.price)}</span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => open(v)}
                          className="px-2 py-0.5 text-[11px] rounded bg-white/10 text-sand-200 hover:bg-white/20 transition cursor-pointer"
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleUnlinkVariant(v.id)}
                          className="px-2 py-0.5 text-[11px] rounded bg-rose-500/20 text-rose-300 hover:bg-rose-500/30 transition cursor-pointer"
                        >
                          Desvincular
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Selector para vincular un producto existente */}
            <div className="pt-2 border-t border-white/5 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <select
                className="field !py-1.5 text-xs flex-1"
                value={linkingProductId}
                onChange={(e) => setLinkingProductId(e.target.value)}
              >
                <option value="">Vincular producto existente como variante…</option>
                {(data.data?.products ?? [])
                  .filter((p) => p.id !== edit.id && p.parent_id !== edit.id && !p.parent_id)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} {p.size_value ? `(${formatProductSize(p.size_type, p.size_value)})` : ''} — {money(p.price)}
                    </option>
                  ))}
              </select>
              <button
                type="button"
                disabled={busy || !linkingProductId}
                onClick={() => handleLinkVariant(edit.id!, linkingProductId)}
                className="btn-ghost btn-sm text-xs font-bold shrink-0 disabled:opacity-40"
              >
                Vincular
              </button>
            </div>
          </div>
        ) : (
          <p className="text-xs text-sand-200/50 italic">
            Guarda primero este producto para poder crearle o vincularle variantes.
          </p>
        )}
      </div>
    )
  }

  return (
    <>
      <PageTitle
        title="Productos"
        sub="Organiza, edita y gestiona el catálogo y los precios de tu tienda"
        actions={
          isManager && (
            <button
              type="button"
              className={`btn-sm shadow-lift inline-flex items-center gap-1.5 font-bold transition active:scale-95 cursor-pointer ${
                isProductLimitReached
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 hover:bg-amber-500/30'
                  : 'btn-primary'
              }`}
              onClick={() => open()}
              title={isProductLimitReached ? `Límite alcanzado (${totalProductsCount}/${planLimits.max_products} productos)` : 'Nuevo producto'}
            >
              {isProductLimitReached ? <Lock size={14} /> : <Plus size={15} />}
              <span>Nuevo producto</span>
            </button>
          )
        }
      />

      {/* AVISO DE LÍMITE DE PRODUCTOS DEL PLAN */}
      {isProductLimitReached && (
        <div className="mb-4 rounded-3xl border border-amber-500/30 bg-amber-950/25 p-4.5 backdrop-blur-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-200">
          <div className="flex items-start sm:items-center gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-amber-500/20 text-amber-400 border border-amber-500/30">
              <Lock size={18} />
            </div>
            <div>
              <p className="font-bold text-sm text-sand-50">
                Límite de catálogo alcanzado ({totalProductsCount} de {planLimits.max_products} productos en tu {planName})
              </p>
              <p className="text-sand-200/70 mt-0.5">
                Has alcanzado el límite máximo de productos permitido por tu suscripción actual. Para añadir más fragancias y artículos a tu catálogo, actualiza tu plan.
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

      {/* BARRA SUPERIOR DE BÚSQUEDA, ORDENACIÓN Y MODOS DE VISTA */}
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        {/* Buscador */}
        <div className="relative flex-1 max-w-md">
          <Search size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-sand-200/40" />
          <input
            className="field !pl-10 !py-2.5 text-sm"
            placeholder="Buscar por nombre, marca o SKU…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>

        {/* Controles de ordenación y vista */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Selector de ordenación */}
          <div className="flex items-center gap-1.5 rounded-2xl border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs text-sand-100">
            <ArrowUpDown size={14} className="text-emerald-400 shrink-0" />
            <span className="text-sand-200/50 hidden sm:inline">Ordenar:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="bg-transparent text-sand-50 outline-none cursor-pointer font-medium text-xs"
            >
              <option value="name_asc" className="bg-[#07130b]">Nombre (A - Z)</option>
              <option value="name_desc" className="bg-[#07130b]">Nombre (Z - A)</option>
              <option value="price_desc" className="bg-[#07130b]">Precio (Mayor a menor)</option>
              <option value="price_asc" className="bg-[#07130b]">Precio (Menor a mayor)</option>
              <option value="stock_desc" className="bg-[#07130b]">Mayor existencia</option>
              <option value="stock_asc" className="bg-[#07130b]">Menor existencia (Agotados primero)</option>
              <option value="brand_asc" className="bg-[#07130b]">Marca (A - Z)</option>
              {isManager && <option value="margin_desc" className="bg-[#07130b]">Mayor margen de ganancia</option>}
            </select>
          </div>

          {/* Selector de modos de visualización (Cuadros, En fila, Tabla) */}
          <div className="flex items-center gap-1 rounded-2xl border border-white/10 bg-black/40 p-1">
            <button
              type="button"
              title="Cuadros (Cuadrícula de tarjetas)"
              onClick={() => setViewMode('grid')}
              className={`flex items-center justify-center p-2 rounded-xl transition-all cursor-pointer ${
                viewMode === 'grid'
                  ? 'bg-emerald-600 text-white shadow-lift'
                  : 'text-sand-200/50 hover:text-sand-100 hover:bg-white/5'
              }`}
            >
              <LayoutGrid size={16} />
            </button>
            <button
              type="button"
              title="En fila (Tarjetas horizontales)"
              onClick={() => setViewMode('list')}
              className={`flex items-center justify-center p-2 rounded-xl transition-all cursor-pointer ${
                viewMode === 'list'
                  ? 'bg-emerald-600 text-white shadow-lift'
                  : 'text-sand-200/50 hover:text-sand-100 hover:bg-white/5'
              }`}
            >
              <List size={16} />
            </button>
            <button
              type="button"
              title="Tabla compacta"
              onClick={() => setViewMode('table')}
              className={`flex items-center justify-center p-2 rounded-xl transition-all cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-emerald-600 text-white shadow-lift'
                  : 'text-sand-200/50 hover:text-sand-100 hover:bg-white/5'
              }`}
            >
              <Rows3 size={16} />
            </button>
          </div>
        </div>
      </div>

      {/* PÍLDORAS DE CATEGORÍAS Y FILTROS RÁPIDOS */}
      <div className="-mx-4 mb-4 flex items-center gap-2 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
        <button
          type="button"
          onClick={() => { setSelectedCat(''); setSelectedStatus('all'); setSelectedSizeType('all'); }}
          className={`whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-semibold transition active:scale-95 border cursor-pointer ${
            selectedCat === '' && selectedStatus === 'all' && selectedSizeType === 'all'
              ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
              : 'border-white/10 bg-white/[0.03] text-sand-200/70 hover:bg-white/10 hover:text-white'
          }`}
        >
          Todos ({data.data?.products.length ?? 0})
        </button>

        {(data.data?.categories ?? [])
          .filter((c) => !c.name.toLowerCase().includes('decant') && !c.slug.toLowerCase().includes('decant'))
          .map((c) => {
          const count = (data.data?.products ?? []).filter((p) => p.category_id === c.id).length
          const isSelected = selectedCat === c.id
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => setSelectedCat(isSelected ? '' : c.id)}
              className={`whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-semibold transition active:scale-95 border cursor-pointer ${
                isSelected
                  ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
                  : 'border-white/10 bg-white/[0.03] text-sand-200/70 hover:bg-white/10 hover:text-white'
              }`}
            >
              {c.name} ({count})
            </button>
          )
        })}

        {/* Píldora Decants (Verde - única para decants) */}
        <button
          type="button"
          onClick={() => setSelectedCat(selectedCat === 'decants' ? '' : 'decants')}
          className={`whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-semibold transition active:scale-95 border inline-flex items-center gap-1.5 cursor-pointer ${
            selectedCat === 'decants'
              ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
              : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
          }`}
        >
          <span>🧪</span> Decants ({decantCount})
        </button>

        {/* Filtros de Stock y Estado */}
        <button
          type="button"
          onClick={() => setSelectedStatus(selectedStatus === 'in_stock' ? 'all' : 'in_stock')}
          className={`whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-semibold transition active:scale-95 border cursor-pointer ${
            selectedStatus === 'in_stock'
              ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
              : 'border-white/10 bg-white/[0.03] text-sand-200/70 hover:bg-white/10 hover:text-white'
          }`}
        >
          🟢 Con stock
        </button>

        <button
          type="button"
          onClick={() => setSelectedStatus(selectedStatus === 'out_of_stock' ? 'all' : 'out_of_stock')}
          className={`whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-semibold transition active:scale-95 border cursor-pointer ${
            selectedStatus === 'out_of_stock'
              ? 'bg-rose-600 text-white border-rose-500 shadow-sm'
              : 'border-rose-500/20 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20'
          }`}
        >
          🔴 Agotados
        </button>

        <button
          type="button"
          onClick={() => setSelectedStatus(selectedStatus === 'featured' ? 'all' : 'featured')}
          className={`whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-semibold transition active:scale-95 border cursor-pointer ${
            selectedStatus === 'featured'
              ? 'bg-sky-600 text-white border-sky-500 shadow-sm'
              : 'border-sky-500/20 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20'
          }`}
        >
          ⭐ Destacados
        </button>

        <button
          type="button"
          onClick={() => setSelectedStatus(selectedStatus === 'hidden' ? 'all' : 'hidden')}
          className={`whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-semibold transition active:scale-95 border cursor-pointer ${
            selectedStatus === 'hidden'
              ? 'bg-sand-300 text-black border-sand-400 shadow-sm'
              : 'border-white/10 bg-white/[0.03] text-sand-200/70 hover:bg-white/10 hover:text-white'
          }`}
        >
          👁️ Ocultos
        </button>

        {/* Filtros de Tipo de Talla / Size */}
        <button
          type="button"
          onClick={() => setSelectedSizeType(selectedSizeType === 'liquid' ? 'all' : 'liquid')}
          className={`whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-semibold transition active:scale-95 border cursor-pointer ${
            selectedSizeType === 'liquid'
              ? 'bg-blue-600 text-white border-blue-500 shadow-sm'
              : 'border-blue-500/20 bg-blue-500/10 text-blue-300 hover:bg-blue-500/20'
          }`}
        >
          💧 Liquid (ml)
        </button>

        <button
          type="button"
          onClick={() => setSelectedSizeType(selectedSizeType === 'superior' ? 'all' : 'superior')}
          className={`whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-semibold transition active:scale-95 border cursor-pointer ${
            selectedSizeType === 'superior'
              ? 'bg-indigo-600 text-white border-indigo-500 shadow-sm'
              : 'border-indigo-500/20 bg-indigo-500/10 text-indigo-300 hover:bg-indigo-500/20'
          }`}
        >
          👕 Superior
        </button>

        <button
          type="button"
          onClick={() => setSelectedSizeType(selectedSizeType === 'inferior' ? 'all' : 'inferior')}
          className={`whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-semibold transition active:scale-95 border cursor-pointer ${
            selectedSizeType === 'inferior'
              ? 'bg-amber-600 text-white border-amber-500 shadow-sm'
              : 'border-amber-500/20 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
          }`}
        >
          👟 Inferior
        </button>
      </div>

      {/* Contador de productos y aviso */}
      <div className="mb-4 flex items-center justify-between text-xs text-sand-200/60 font-medium">
        <span>
          Mostrando <strong className="text-sand-50">{filteredList.length}</strong> de {data.data?.products.length ?? 0} productos
        </span>
        {isManager && (
          <span className="text-[11px] font-mono text-emerald-400/90 hidden sm:inline">
            Toca o haz clic en cualquier producto para editarlo
          </span>
        )}
      </div>

      {data.loading && !data.data ? (
        <Loading error={data.error} />
      ) : filteredList.length === 0 ? (
        <div className="rounded-3xl border border-white/10 bg-white/[0.02] p-12 text-center text-sand-200/60 backdrop-blur-xl">
          <p className="font-display text-xl text-sand-50">No hay productos con estos filtros</p>
          <p className="mt-1 text-xs">Prueba con otra búsqueda, cambia de categoría o limpia los filtros.</p>
        </div>
      ) : viewMode === 'grid' ? (
        /* ================= VISTA 1: CUADROS (CUADRÍCULA DE TARJETAS) ================= */
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4">
          {filteredList.map((p) => {
            const stock = stockOf.get(p.id) ?? 0
            const cost = costOf.get(p.id)
            const price = Number(p.price) || 0
            const marginPct = cost && cost > 0 ? Math.round(((price - cost) / cost) * 100) : null
            const isDecant = p.sku?.startsWith('DEC') || p.name.toLowerCase().includes('decant')

            return (
              <div
                key={p.id}
                onClick={() => open(p)}
                className={`group relative flex flex-col justify-between overflow-hidden rounded-3xl border border-white/10 bg-white/[0.03] p-3.5 backdrop-blur-xl transition-all duration-300 hover:border-emerald-500/40 hover:bg-white/[0.05] shadow-lift ${
                  isManager ? 'cursor-pointer' : ''
                }`}
              >
                {/* Contenedor de Imagen y Badges */}
                <div className="relative aspect-square w-full overflow-hidden rounded-2xl bg-black/40 border border-white/5 flex items-center justify-center p-2">
                  {p.image_url ? (
                    <img
                      src={p.image_url}
                      alt={p.name}
                      className="h-full w-full object-contain transition duration-500 group-hover:scale-105"
                    />
                  ) : (
                    <ImageOff size={28} className="text-sand-200/20" />
                  )}

                  {/* Badges superiores */}
                  <div className="absolute left-2 top-2 flex flex-col gap-1 items-start">
                    {p.featured && (
                      <span className="rounded-full bg-sky-500/90 px-2 py-0.5 text-[9px] font-bold text-white shadow">
                        Destacado
                      </span>
                    )}
                    {isDecant && (
                      <span className="rounded-full bg-emerald-600/90 px-2 py-0.5 text-[9px] font-bold text-white shadow">
                        Decant
                      </span>
                    )}
                    {!p.active && (
                      <span className="rounded-full bg-black/75 px-2 py-0.5 text-[9px] font-bold text-sand-200/80 border border-white/10">
                        Oculto
                      </span>
                    )}
                    {p.size_type && p.size_value && (
                      <span className="rounded-full bg-emerald-950/90 text-emerald-300 border border-emerald-500/40 px-2 py-0.5 text-[9px] font-mono font-bold shadow">
                        {formatProductSize(p.size_type, p.size_value)}
                      </span>
                    )}
                    {p.parent_id && (
                      <span className="rounded-full bg-purple-950/90 text-purple-300 border border-purple-500/40 px-2 py-0.5 text-[9px] font-bold shadow">
                        Variante
                      </span>
                    )}
                    {(() => {
                      const vCount = (data.data?.products ?? []).filter((item) => item.parent_id === p.id).length
                      return vCount > 0 ? (
                        <span className="rounded-full bg-purple-600 px-2 py-0.5 text-[9px] font-bold text-white shadow">
                          {vCount + 1} variantes
                        </span>
                      ) : null
                    })()}
                  </div>

                  {/* Stock en esquina inferior */}
                  <div className="absolute right-2 bottom-2">
                    <Badge tone={stock === 0 ? 'red' : stock <= 3 ? 'amber' : 'green'}>
                      {stock === 0 ? 'Agotado' : `${stock} uds`}
                    </Badge>
                  </div>
                </div>

                {/* Info del producto */}
                <div className="mt-3 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-sand-200/50 truncate">
                        {p.brand || 'Infinite Smells'}
                      </span>
                      <span className="text-[10px] font-mono text-sand-200/40 shrink-0">
                        {catName(p.category_id)}
                      </span>
                    </div>
                    <h3 className="font-display text-sm sm:text-base font-bold text-sand-50 line-clamp-2 mt-0.5">
                      {p.name}
                    </h3>
                  </div>

                  {/* Precios y márgenes */}
                  <div className="mt-3 pt-2.5 border-t border-white/5 flex items-end justify-between">
                    <div>
                      <span className="text-[10px] text-sand-200/50 block">Precio PVP</span>
                      <span className="font-mono text-base font-bold text-emerald-400">
                        {money(p.price)}
                      </span>
                      {data.data?.wholesalePrices?.[p.id] ? (
                        <span className="text-[10px] font-mono text-purple-300 font-bold block">
                          👑 Al Mayor: {money(data.data.wholesalePrices[p.id])}
                        </span>
                      ) : (
                        <span className="text-[9px] text-sand-200/40 block">
                          Sin precio mayor
                        </span>
                      )}
                      {data.data?.wholesalePrices2?.[p.id] ? (
                        <span className="text-[10px] font-mono text-purple-200 font-bold block">
                          👑 Mayorista: {money(data.data.wholesalePrices2[p.id])}
                        </span>
                      ) : null}
                    </div>

                    {isManager && cost !== undefined && (
                      <div className="text-right">
                        <span className="text-[10px] text-sand-200/40 block">Costo: {money(cost)}</span>
                        {marginPct !== null && (
                          <span className="text-[10px] font-mono font-bold text-emerald-300">
                            +{marginPct}%
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      ) : viewMode === 'list' ? (
        /* ================= VISTA 2: EN FILA (TARJETAS HORIZONTALES) ================= */
        <div className="flex flex-col gap-3">
          {filteredList.map((p) => {
            const stock = stockOf.get(p.id) ?? 0
            const cost = costOf.get(p.id)
            const price = Number(p.price) || 0
            const marginPct = cost && cost > 0 ? Math.round(((price - cost) / cost) * 100) : null
            const isDecant = p.sku?.startsWith('DEC') || p.name.toLowerCase().includes('decant')

            return (
              <div
                key={p.id}
                onClick={() => open(p)}
                className={`group flex flex-col sm:flex-row items-center gap-4 rounded-3xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-xl transition-all duration-300 hover:border-emerald-500/40 hover:bg-white/[0.05] shadow-lift ${
                  isManager ? 'cursor-pointer' : ''
                }`}
              >
                {/* Imagen */}
                <div className="relative h-24 w-24 sm:h-28 sm:w-28 shrink-0 overflow-hidden rounded-2xl bg-black/40 border border-white/5 flex items-center justify-center p-2">
                  {p.image_url ? (
                    <img src={p.image_url} alt={p.name} className="h-full w-full object-contain" />
                  ) : (
                    <ImageOff size={24} className="text-sand-200/20" />
                  )}
                  {isDecant && (
                    <span className="absolute left-1.5 top-1.5 rounded-full bg-emerald-600/90 px-1.5 py-0.5 text-[8px] font-bold text-white shadow">
                      Decant
                    </span>
                  )}
                </div>

                {/* Datos centrales */}
                <div className="flex-1 min-w-0 text-center sm:text-left">
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-sand-200/50">
                      {p.brand || 'Infinite Smells'}
                    </span>
                    <span className="text-sand-200/20 hidden sm:inline">·</span>
                    <span className="text-[11px] text-sand-200/60 font-medium">
                      {catName(p.category_id)}
                    </span>
                    {p.sku && (
                      <span className="font-mono text-[10px] text-sand-200/40 bg-white/5 px-2 py-0.5 rounded">
                        SKU: {p.sku}
                      </span>
                    )}
                  </div>

                  <h3 className="font-display text-lg font-bold text-sand-50 mt-1">
                    {p.name}
                  </h3>

                  {p.description && (
                    <p className="text-xs text-sand-200/60 line-clamp-1 mt-1 max-w-xl">
                      {p.description}
                    </p>
                  )}

                  <div className="mt-2.5 flex flex-wrap items-center justify-center sm:justify-start gap-1.5">
                    <Badge tone={p.active ? 'green' : 'gray'}>{p.active ? 'Activo' : 'Oculto'}</Badge>
                    {p.featured && <Badge tone="blue">Destacado</Badge>}
                    <Badge tone={stock === 0 ? 'red' : stock <= 3 ? 'amber' : 'green'}>
                      {stock === 0 ? 'Agotado (0 uds)' : `${stock} en stock`}
                    </Badge>
                    {p.size_type && p.size_value && (
                      <Badge tone="green">{formatProductSize(p.size_type, p.size_value)}</Badge>
                    )}
                    {p.parent_id && <Badge tone="purple">Variante</Badge>}
                    {(() => {
                      const vCount = (data.data?.products ?? []).filter((item) => item.parent_id === p.id).length
                      return vCount > 0 ? <Badge tone="purple">{vCount + 1} variantes</Badge> : null
                    })()}
                  </div>
                </div>

                {/* Métricas financieras y botón de editar */}
                <div className="flex sm:flex-col items-center sm:items-end justify-between w-full sm:w-auto gap-3 pt-2 sm:pt-0 border-t sm:border-t-0 border-white/5 shrink-0">
                  <div className="text-left sm:text-right">
                    <span className="text-[10px] text-sand-200/50 block">Precio PVP</span>
                    <span className="font-mono text-xl font-bold text-emerald-400">{money(p.price)}</span>
                    {data.data?.wholesalePrices?.[p.id] ? (
                      <span className="text-[11px] font-mono text-purple-300 font-bold block">
                        👑 Al Mayor: {money(data.data.wholesalePrices[p.id])}
                      </span>
                    ) : (
                      <span className="text-[10px] text-sand-200/40 block">
                        Sin precio mayor
                      </span>
                    )}
                    {data.data?.wholesalePrices2?.[p.id] ? (
                      <span className="text-[11px] font-mono text-purple-200 font-bold block">
                        👑 Mayorista: {money(data.data.wholesalePrices2[p.id])}
                      </span>
                    ) : null}
                    {isManager && cost !== undefined && (
                      <p className="text-[11px] font-mono text-sand-200/50 mt-0.5">
                        Costo: {money(cost)} {marginPct !== null && <span className="text-emerald-300 font-bold">(+{marginPct}%)</span>}
                      </p>
                    )}
                  </div>

                  {isManager && (
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); open(p); }}
                      className="rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-sand-100 px-3.5 py-1.5 text-xs font-semibold transition"
                    >
                      Editar
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        /* ================= VISTA 3: TABLA COMPACTA ================= */
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-black/5">
                <th className={th}>Producto</th>
                <th className={th}>Categoría</th>
                <th className={`${th} text-right`}>PVP</th>
                {isManager && <th className={`${th} text-right`}>Costo</th>}
                <th className={`${th} text-right`}>Al Mayor</th>
                <th className={`${th} text-right`}>Mayorista</th>
                <th className={`${th} text-right`}>Existencia</th>
                <th className={th}>Estado</th>
              </tr>
            </thead>
            <tbody>
              {filteredList.map((p) => {
                const stock = stockOf.get(p.id) ?? 0
                const w1 = data.data?.wholesalePrices?.[p.id] || p.wholesale_price
                const w2 = data.data?.wholesalePrices2?.[p.id] || (p as any).wholesale_price_2
                return (
                  <tr
                    key={p.id}
                    onClick={() => open(p)}
                    className={`border-b border-white/[0.05] last:border-0 ${isManager ? 'cursor-pointer hover:bg-white/[0.02] transition' : ''}`}
                  >
                    <td className={td}>
                      <div className="flex items-center gap-3">
                        <div className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-xl bg-sand-100 text-army-700/40">
                          {p.image_url ? <img src={p.image_url} alt="" className="h-full w-full object-cover" /> : <ImageOff size={18} />}
                        </div>
                        <div>
                          <p className="font-medium text-sand-50">{p.name}</p>
                          <p className="text-xs text-sand-200/50">
                            {p.brand ? `${p.brand} · ` : ''}
                            {p.sku}
                            {p.size_type && p.size_value && (
                              <span className="ml-1.5 font-mono text-emerald-400 font-bold">
                                · {formatProductSize(p.size_type, p.size_value)}
                              </span>
                            )}
                          </p>
                          {p.parent_id && (
                            <span className="inline-block mt-0.5 text-[9px] font-bold text-purple-300 bg-purple-950/40 border border-purple-500/30 px-1.5 py-0.2 rounded mr-1">
                              Variante
                            </span>
                          )}
                          {(() => {
                            const vCount = (data.data?.products ?? []).filter((item) => item.parent_id === p.id).length
                            return vCount > 0 ? (
                              <span className="inline-block mt-0.5 text-[9px] font-bold text-purple-300 bg-purple-950/40 border border-purple-500/30 px-1.5 py-0.2 rounded">
                                {vCount + 1} variantes
                              </span>
                            ) : null
                          })()}
                        </div>
                      </div>
                    </td>
                    <td className={td}>{catName(p.category_id)}</td>
                    <td className={`${td} text-right tabular-nums font-mono text-emerald-400 font-bold`}>{money(p.price)}</td>
                    {isManager && <td className={`${td} text-right tabular-nums text-sand-200/55 font-mono`}>{costOf.has(p.id) ? money(costOf.get(p.id)) : '—'}</td>}
                    <td className={`${td} text-right tabular-nums text-purple-300 font-mono text-xs font-bold`}>
                      {w1 ? money(Number(w1)) : '—'}
                    </td>
                    <td className={`${td} text-right tabular-nums text-purple-200 font-mono text-xs font-bold`}>
                      {w2 ? money(Number(w2)) : (w1 ? `${money(Number(w1))} (Respaldo)` : '—')}
                    </td>
                    <td className={`${td} text-right tabular-nums`}>
                      <Badge tone={stock === 0 ? 'red' : stock <= 3 ? 'amber' : 'green'}>{stock}</Badge>
                    </td>
                    <td className={td}>
                      <div className="flex gap-1">
                        <Badge tone={p.active ? 'green' : 'gray'}>{p.active ? 'Activo' : 'Oculto'}</Badge>
                        {p.featured && <Badge tone="blue">Destacado</Badge>}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* MODAL DE EDICIÓN / CREACIÓN (ESCRITORIO: MODAL FLOTANTE CLÁSICO) */}
      {edit && isDesktop && (
        <Modal
          title={edit.id ? 'Editar producto' : 'Nuevo producto'}
          onClose={() => setEdit(null)}
          wide
          footer={
            <div className="flex items-center justify-between w-full gap-2">
              <div>
                {edit.id && (
                  <button
                    type="button"
                    className="btn-danger btn-sm"
                    onClick={() => setConfirmDelete(true)}
                    disabled={busy}
                  >
                    <Trash2 size={14} /> <span className="hidden sm:inline">Eliminar</span>
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button type="button" className="btn-ghost btn-sm" onClick={() => setEdit(null)}>
                  Cancelar
                </button>
                <button type="button" className="btn-primary btn-sm font-bold shadow-lift" disabled={busy} onClick={save}>
                  {busy ? 'Guardando…' : 'Guardar'}
                </button>
              </div>
            </div>
          }
        >
          <div className="grid gap-4 sm:grid-cols-[160px_1fr]">
            {/* Foto del Producto: Adaptativa para móvil y desktop */}
            <div className="flex sm:flex-col items-center gap-3 bg-white/[0.02] sm:bg-transparent p-3 sm:p-0 rounded-2xl border border-white/5 sm:border-0">
              <div className="relative h-24 w-24 sm:h-auto sm:w-full shrink-0 aspect-square sm:aspect-[4/5] grid place-items-center overflow-hidden rounded-2xl bg-black/40 border border-white/10 text-sand-200/40 shadow-inner">
                {edit.preview ? (
                  <img src={edit.preview} alt="" className="h-full w-full object-contain sm:object-cover" />
                ) : (
                  <ImageOff size={28} className="text-sand-200/30" />
                )}
              </div>
              <div className="flex-1 sm:w-full space-y-1">
                <label className="btn-ghost btn-sm w-full cursor-pointer justify-center text-center text-xs font-semibold py-2 block">
                  {edit.preview ? 'Cambiar foto' : 'Subir foto'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0]
                      if (!f) return
                      try {
                        const res = await compressImageWithStats(f, { maxWidth: 1200, maxHeight: 1200, quality: 0.82 })
                        setEdit((x) => (x ? { ...x, file: res.file, preview: URL.createObjectURL(res.file) } : x))
                        if (res.savedPercent > 5) {
                          const origFormatted = res.originalSize > 1024 * 1024
                            ? `${(res.originalSize / (1024 * 1024)).toFixed(1)}MB`
                            : `${Math.round(res.originalSize / 1024)}KB`
                          const compKb = `${Math.round(res.compressedSize / 1024)}KB`
                          toast(`Foto compactada: de ${origFormatted} a ${compKb} (-${res.savedPercent}% almacenamiento)`)
                        }
                      } catch {
                        setEdit((x) => (x ? { ...x, file: f, preview: URL.createObjectURL(f) } : x))
                      }
                    }}
                  />
                </label>
                <p className="text-[10px] text-sand-200/50 text-center hidden sm:block">JPG, PNG o WEBP</p>
              </div>
            </div>

            <div className="grid gap-3 sm:gap-4 sm:grid-cols-2">
              <Field label="Nombre" className="sm:col-span-2">
                <input
                  className="field"
                  placeholder="Ej. Baccarat Rouge 540 Extrait"
                  value={edit.name}
                  onChange={(e) => {
                    const v = e.target.value
                    setEdit((x) => (x ? { ...x, name: v, slug: x.id || x.slug !== slugify(x.name) ? x.slug : slugify(v) } : x))
                  }}
                />
              </Field>
              <Field label="Marca">
                <input className="field" placeholder="Ej. Maison Francis Kurkdjian" value={edit.brand} onChange={(e) => set('brand', e.target.value)} />
              </Field>
              <Field label="Categoría">
                <select className="field" value={edit.category_id} onChange={(e) => set('category_id', e.target.value)}>
                  <option value="">Sin categoría</option>
                  {(data.data?.categories ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </Field>

              {/* CALCULADORA DE COSTO, MARGEN DE GANANCIA & PRECIO DE VENTA */}
              <div className="sm:col-span-2 rounded-2xl border border-white/10 bg-black/30 p-3.5 sm:p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 border-b border-white/5 pb-2">
                  <span className="text-xs font-bold text-emerald-400 flex items-center gap-1.5 uppercase font-mono">
                    <DollarSign size={14} /> Costo, Margen & Precio
                  </span>
                  {Number(edit.cost) > 0 && Number(edit.price) > 0 && (
                    <span className="text-[11px] font-mono font-bold text-emerald-300">
                      Ganancia Neta: +{money(Number(edit.price) - Number(edit.cost))} / ud
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
                  {/* 1. Costo */}
                  <div>
                    <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">
                      Costo de Adquisición (RD$)
                    </label>
                    <input
                      className="field !py-2 font-mono text-sm"
                      type="number"
                      min="0"
                      step="1"
                      inputMode="decimal"
                      placeholder="Ej. 1800"
                      value={edit.cost}
                      onChange={(e) => handleCostChange(e.target.value)}
                    />
                  </div>

                  {/* 2. Margen de Ganancia % que le quiere ganar */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-semibold text-sand-200/70 block">
                        % Ganancia deseada
                      </label>
                      <span className="text-[10px] text-emerald-400/80 font-mono font-bold shrink-0">
                        Sobre costo
                      </span>
                    </div>
                    <div className="relative">
                      <input
                        className="field !py-2 !pr-7 font-mono text-sm font-bold text-emerald-300"
                        type="number"
                        min="0"
                        step="1"
                        placeholder="50"
                        value={edit.marginPct}
                        onChange={(e) => handleMarginChange(e.target.value)}
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-emerald-400 pointer-events-none">
                        %
                      </span>
                    </div>
                  </div>

                  {/* 3. Precio de Venta PVP resultante */}
                  <div>
                    <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">
                      Precio de Venta PVP (RD$)
                    </label>
                    <input
                      className="field !py-2 font-mono font-bold text-sm text-sand-50"
                      type="number"
                      min="0"
                      step="1"
                      inputMode="decimal"
                      placeholder="Ej. 2700"
                      value={edit.price}
                      onChange={(e) => handlePriceChange(e.target.value)}
                    />
                  </div>

                  {/* 4. Precio Al Mayor (Nivel 1) */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-semibold text-purple-300 block flex items-center gap-1">
                        <span>👑 Al Mayor (RD$)</span>
                      </label>
                      {Number(edit.wholesale_price) > 0 && Number(edit.cost) > 0 && (
                        <span className="text-[10px] font-mono text-purple-300 font-bold shrink-0">
                          +{Math.round(((Number(edit.wholesale_price) - Number(edit.cost)) / Number(edit.cost)) * 100)}%
                        </span>
                      )}
                    </div>
                    <input
                      className="field !py-2 font-mono font-bold text-sm text-purple-200 !border-purple-500/40 bg-purple-950/20 placeholder:text-sand-200/30"
                      type="number"
                      min="0"
                      step="1"
                      inputMode="decimal"
                      placeholder="Nivel 1"
                      value={edit.wholesale_price}
                      onChange={(e) => set('wholesale_price', e.target.value)}
                    />
                  </div>

                  {/* 5. Precio Mayorista (Nivel 2) */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-semibold text-purple-200 block flex items-center gap-1">
                        <span>👑 Mayorista (RD$)</span>
                      </label>
                      {Number(edit.wholesale_price_2) > 0 && Number(edit.cost) > 0 && (
                        <span className="text-[10px] font-mono text-purple-200 font-bold shrink-0">
                          +{Math.round(((Number(edit.wholesale_price_2) - Number(edit.cost)) / Number(edit.cost)) * 100)}%
                        </span>
                      )}
                    </div>
                    <input
                      className="field !py-2 font-mono font-bold text-sm text-purple-100 !border-purple-400/40 bg-purple-900/20 placeholder:text-sand-200/30"
                      type="number"
                      min="0"
                      step="1"
                      inputMode="decimal"
                      placeholder="Nivel 2 (Vacío = usa Al Mayor)"
                      value={edit.wholesale_price_2}
                      onChange={(e) => set('wholesale_price_2', e.target.value)}
                    />
                  </div>
                </div>

                <div className="rounded-xl border border-purple-500/20 bg-purple-950/15 p-2.5 text-[11px] text-purple-200/80 leading-relaxed">
                  ℹ️ <strong>Niveles Mayoristas B2B:</strong> Nivel 1 = <em>Precio Al Mayor</em>. Nivel 2 = <em>Precio Mayorista</em> (si se deja vacío, en nivel 2 se aplica automáticamente el Precio Al Mayor como respaldo).
                </div>

                {/* Presets rápidos de margen */}
                <div className="flex items-center gap-1.5 pt-1 overflow-x-auto pb-1 max-w-full no-scrollbar">
                  <span className="text-[10px] text-sand-200/50 uppercase font-bold shrink-0">
                    Ganancia rápida:
                  </span>
                  {[30, 40, 45, 50, 60, 75, 100].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => handleMarginChange(String(pct))}
                      className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold transition border shrink-0 ${
                        Number(edit.marginPct) === pct
                          ? 'bg-emerald-500 text-black border-emerald-400 shadow'
                          : 'bg-white/[0.04] text-sand-200/70 hover:text-white border-white/10'
                      }`}
                    >
                      +{pct}%
                    </button>
                  ))}
                </div>
              </div>

              <Field label="SKU">
                <input className="field" value={edit.sku} onChange={(e) => set('sku', e.target.value)} placeholder="Automático si lo dejas vacío" />
              </Field>
              <Field label="Enlace (slug)">
                <input className="field" value={edit.slug} onChange={(e) => set('slug', slugify(e.target.value))} />
              </Field>
              {!edit.id && (
                <Field label="Existencia inicial" hint="En el punto de venta seleccionado arriba" className="sm:col-span-2">
                  <input className="field" type="number" min="0" step="1" inputMode="numeric" value={edit.initialStock} onChange={(e) => set('initialStock', e.target.value)} />
                </Field>
              )}
              <Field label="Descripción" className="sm:col-span-2">
                <textarea className="field" rows={3} value={edit.description} onChange={(e) => set('description', e.target.value)} />
              </Field>
              <Field label="Notas del perfume (Opcional)" className="sm:col-span-2">
                <textarea
                  className="field"
                  rows={2}
                  placeholder="Ej: Salida: Bergamota, Manzana | Corazón: Jazmín | Fondo: Ámbar, Vainilla"
                  value={edit.notes}
                  onChange={(e) => set("notes", e.target.value)}
                />
              </Field>
              <div className="sm:col-span-2">
                {renderSizeFields()}
              </div>

              <div className="sm:col-span-2">
                {renderVariantsSection()}
              </div>

              <div className="sm:col-span-2 flex flex-wrap items-center gap-4 pt-1">
                <label className="flex items-center gap-2 text-xs sm:text-sm cursor-pointer select-none">
                  <input type="checkbox" className="h-4 w-4 accent-emerald-600 rounded" checked={edit.active} onChange={(e) => set('active', e.target.checked)} />
                  <span>Visible en catálogo</span>
                </label>
                <label className="flex items-center gap-2 text-xs sm:text-sm cursor-pointer select-none">
                  <input type="checkbox" className="h-4 w-4 accent-emerald-600 rounded" checked={edit.featured} onChange={(e) => set('featured', e.target.checked)} />
                  <span>Producto destacado</span>
                </label>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* VISTA MÓVIL DEDICADA: NUEVO / EDITAR PRODUCTO (PANTALLA NATIVA MÓVIL) */}
      {edit && !isDesktop && (
        <div className="fixed inset-0 z-[9999] bg-[#07130b] flex flex-col text-sand-50 overflow-hidden animate-fade-in">
          {/* Header Superior Móvil con Soporte de Safe Area */}
          <div className="shrink-0 flex items-center justify-between border-b border-white/10 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 bg-[#07130b]/95 backdrop-blur-2xl">
            <div className="flex items-center gap-2.5 min-w-0 pr-2">
              <button
                type="button"
                onClick={() => setEdit(null)}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/[0.08] border border-white/10 text-sand-200 active:scale-95 cursor-pointer"
                aria-label="Volver"
              >
                <ArrowLeft size={18} />
              </button>
              <div className="min-w-0">
                <h2 className="font-display text-base font-bold text-sand-50 truncate">
                  {edit.id ? 'Editar producto' : 'Nuevo producto'}
                </h2>
                <p className="text-[10px] text-sand-200/50 truncate">
                  {edit.id ? (edit.name || 'Sin nombre') : 'Completa los datos del producto'}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={save}
              className="btn-primary btn-sm px-4 py-2 text-xs font-bold shadow-lift cursor-pointer disabled:opacity-50 shrink-0"
            >
              {busy ? 'Guardando…' : 'Guardar'}
            </button>
          </div>

          {/* Cuerpo Deslizable con Scroll Suave */}
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 pb-28 text-sand-100 overscroll-contain">
            {/* 1. Foto del Producto */}
            <div className="p-3.5 rounded-2xl border border-white/10 bg-white/[0.02] flex items-center gap-3.5">
              <div className="relative h-20 w-20 shrink-0 aspect-square grid place-items-center overflow-hidden rounded-xl bg-black/50 border border-white/10 text-sand-200/40">
                {edit.preview ? (
                  <img src={edit.preview} alt="" className="h-full w-full object-cover" />
                ) : (
                  <ImageOff size={24} className="text-sand-200/30" />
                )}
              </div>
              <div className="flex-1 space-y-1.5">
                <label className="btn-ghost btn-sm w-full cursor-pointer justify-center text-center text-xs font-semibold py-2 block">
                  {edit.preview ? 'Cambiar foto' : 'Subir foto'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0]
                      if (!f) return
                      try {
                        const res = await compressImageWithStats(f, { maxWidth: 1200, maxHeight: 1200, quality: 0.82 })
                        setEdit((x) => (x ? { ...x, file: res.file, preview: URL.createObjectURL(res.file) } : x))
                      } catch {
                        setEdit((x) => (x ? { ...x, file: f, preview: URL.createObjectURL(f) } : x))
                      }
                    }}
                  />
                </label>
                <p className="text-[10px] text-sand-200/40">Formato JPG, PNG o WEBP</p>
              </div>
            </div>

            {/* 2. Información Básica */}
            <div className="p-3.5 rounded-2xl border border-white/10 bg-white/[0.02] space-y-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">Información básica</p>
              <Field label="Nombre">
                <input
                  className="field"
                  placeholder="Ej. Baccarat Rouge 540 Extrait"
                  value={edit.name}
                  onChange={(e) => {
                    const v = e.target.value
                    setEdit((x) => (x ? { ...x, name: v, slug: x.id || x.slug !== slugify(x.name) ? x.slug : slugify(v) } : x))
                  }}
                />
              </Field>
              <Field label="Marca">
                <input className="field" placeholder="Ej. Maison Francis Kurkdjian" value={edit.brand} onChange={(e) => set('brand', e.target.value)} />
              </Field>
              <Field label="Categoría">
                <select className="field" value={edit.category_id} onChange={(e) => set('category_id', e.target.value)}>
                  <option value="">Sin categoría</option>
                  {(data.data?.categories ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            {/* 3. Costo, Margen & Precio */}
            <div className="rounded-2xl border border-white/10 bg-black/30 p-3.5 space-y-3">
              <div className="flex items-center justify-between border-b border-white/5 pb-2">
                <span className="text-xs font-bold text-emerald-400 flex items-center gap-1.5 uppercase font-mono">
                  <DollarSign size={14} /> Costo, Margen & Precio
                </span>
                {Number(edit.cost) > 0 && Number(edit.price) > 0 && (
                  <span className="text-[10px] font-mono font-bold text-emerald-300">
                    Ganancia: +{money(Number(edit.price) - Number(edit.cost))}
                  </span>
                )}
              </div>

              <div className="space-y-3">
                <div>
                  <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">
                    Costo de Adquisición (RD$)
                  </label>
                  <input
                    className="field !py-2 font-mono text-sm"
                    type="number"
                    min="0"
                    step="1"
                    inputMode="decimal"
                    placeholder="Ej. 1800"
                    value={edit.cost}
                    onChange={(e) => handleCostChange(e.target.value)}
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-semibold text-sand-200/70 block">
                      % Ganancia deseada
                    </label>
                    <span className="text-[10px] text-emerald-400 font-mono font-bold">
                      Sobre costo
                    </span>
                  </div>
                  <div className="relative">
                    <input
                      className="field !py-2 !pr-7 font-mono text-sm font-bold text-emerald-300"
                      type="number"
                      min="0"
                      step="1"
                      placeholder="50"
                      value={edit.marginPct}
                      onChange={(e) => handleMarginChange(e.target.value)}
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-emerald-400 pointer-events-none">
                      %
                    </span>
                  </div>
                </div>

                {/* Presets rápidos */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                  {[30, 40, 45, 50, 60, 75, 100].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => handleMarginChange(String(pct))}
                      className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold transition border shrink-0 ${
                        Number(edit.marginPct) === pct
                          ? 'bg-emerald-500 text-black border-emerald-400 shadow'
                          : 'bg-white/[0.04] text-sand-200/70 hover:text-white border-white/10'
                      }`}
                    >
                      +{pct}%
                    </button>
                  ))}
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-sand-200/70 block mb-1">
                    Precio de Venta PVP (RD$)
                  </label>
                  <input
                    className="field !py-2 font-mono font-bold text-sm text-sand-50"
                    type="number"
                    min="0"
                    step="1"
                    inputMode="decimal"
                    placeholder="Ej. 2700"
                    value={edit.price}
                    onChange={(e) => handlePriceChange(e.target.value)}
                  />
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-purple-300 block mb-1">
                    👑 Al Mayor (Nivel 1) (RD$)
                  </label>
                  <input
                    className="field !py-2 font-mono font-bold text-sm text-purple-200 !border-purple-500/40 bg-purple-950/20 placeholder:text-sand-200/30"
                    type="number"
                    min="0"
                    step="1"
                    inputMode="decimal"
                    placeholder="Nivel 1 (Vacío = Oculto B2B)"
                    value={edit.wholesale_price}
                    onChange={(e) => set('wholesale_price', e.target.value)}
                  />
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-purple-200 block mb-1">
                    👑 Mayorista (Nivel 2) (RD$)
                  </label>
                  <input
                    className="field !py-2 font-mono font-bold text-sm text-purple-100 !border-purple-400/40 bg-purple-900/20 placeholder:text-sand-200/30"
                    type="number"
                    min="0"
                    step="1"
                    inputMode="decimal"
                    placeholder="Nivel 2 (Vacío = usa Al Mayor)"
                    value={edit.wholesale_price_2}
                    onChange={(e) => set('wholesale_price_2', e.target.value)}
                  />
                </div>
              </div>
            </div>

            {/* 4. Inventario & SKU */}
            <div className="p-3.5 rounded-2xl border border-white/10 bg-white/[0.02] space-y-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">Inventario & Códigos</p>
              {!edit.id && (
                <Field label="Existencia inicial">
                  <input className="field" type="number" min="0" step="1" inputMode="numeric" value={edit.initialStock} onChange={(e) => set('initialStock', e.target.value)} />
                </Field>
              )}
              <Field label="SKU">
                <input className="field" value={edit.sku} onChange={(e) => set('sku', e.target.value)} placeholder="Automático si lo dejas vacío" />
              </Field>
              <Field label="Enlace (slug)">
                <input className="field" value={edit.slug} onChange={(e) => set('slug', slugify(e.target.value))} />
              </Field>
            </div>

            {/* Tallas / Sizes */}
            {renderSizeFields()}

            {/* Variantes */}
            {renderVariantsSection()}

            {/* 5. Notas & Descripción */}
            <div className="p-3.5 rounded-2xl border border-white/10 bg-white/[0.02] space-y-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">Detalles</p>
              <Field label="Descripción">
                <textarea className="field" rows={2} value={edit.description} onChange={(e) => set('description', e.target.value)} />
              </Field>
              <Field label="Notas del perfume (Opcional)">
                <textarea
                  className="field"
                  rows={2}
                  placeholder="Ej: Salida: Bergamota | Corazón: Jazmín | Fondo: Ámbar"
                  value={edit.notes}
                  onChange={(e) => set("notes", e.target.value)}
                />
              </Field>
            </div>

            {/* 6. Visibilidad */}
            <div className="p-3.5 rounded-2xl border border-white/10 bg-white/[0.02] space-y-2.5">
              <label className="flex items-center justify-between text-xs cursor-pointer select-none">
                <span>Visible en catálogo</span>
                <input type="checkbox" className="h-4 w-4 accent-emerald-600 rounded" checked={edit.active} onChange={(e) => set('active', e.target.checked)} />
              </label>
              <label className="flex items-center justify-between text-xs cursor-pointer select-none pt-2 border-t border-white/5">
                <span>Producto destacado</span>
                <input type="checkbox" className="h-4 w-4 accent-emerald-600 rounded" checked={edit.featured} onChange={(e) => set('featured', e.target.checked)} />
              </label>
            </div>

            {edit.id && (
              <button
                type="button"
                className="w-full py-2.5 rounded-xl border border-rose-500/30 bg-rose-950/20 text-rose-300 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                onClick={() => setConfirmDelete(true)}
                disabled={busy}
              >
                <Trash2 size={14} /> Eliminar este producto
              </button>
            )}
          </div>

          {/* Barra Inferior Fija de Guardar / Cancelar */}
          <div className="sticky bottom-0 z-30 shrink-0 p-3.5 border-t border-white/10 bg-[#07130b]/98 backdrop-blur-2xl flex items-center gap-3 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl">
            <button
              type="button"
              className="flex-1 py-3 rounded-2xl border border-white/15 bg-white/[0.04] text-sand-200 text-xs font-bold hover:bg-white/10 active:scale-98 transition cursor-pointer"
              onClick={() => setEdit(null)}
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={save}
              className="flex-[2] py-3 rounded-2xl bg-gradient-to-r from-emerald-500 to-emerald-400 text-black text-xs font-extrabold shadow-lift active:scale-98 transition disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {busy ? 'Guardando…' : 'Guardar producto'}
            </button>
          </div>
        </div>
      )}

      {/* Modal de confirmación para eliminar producto */}
      {confirmDelete && (
        <Modal
          title="Confirmar eliminación"
          onClose={() => !busy && setConfirmDelete(false)}
          footer={
            <>
              <button
                type="button"
                className="btn-ghost btn-sm"
                onClick={() => setConfirmDelete(false)}
                disabled={busy}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn-danger btn-sm font-bold shadow-lift"
                disabled={busy}
                onClick={handleConfirmDelete}
              >
                {busy ? 'Eliminando…' : 'Eliminar'}
              </button>
            </>
          }
        >
          <p className="text-sm text-sand-200">
            ¿Seguro que quieres eliminar este registro? Esta acción no se puede deshacer.
          </p>
        </Modal>
      )}
    </>
  )
}
