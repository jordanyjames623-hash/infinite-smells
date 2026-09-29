'use server'

import { getAdminClient } from '@/lib/supabase/admin'
import { createSupabaseServer } from '@/lib/supabase/server'
import { slugify } from '@/lib/format'

export interface MotherBottle {
  id: string
  productId: string
  name: string
  brand: string
  bottleVolumeMl: number
  remainingMl: number
  bottleCost: number
  price5ml: number
  price10ml: number
  openedAt: string
  decant5Id?: string
  decant10Id?: string
}

export interface SaveMotherBottleParams {
  storeId?: string | null
  productId: string
  name: string
  brand?: string | null
  bottleVolumeMl: number
  bottleCost: number
  price5ml: number
  price10ml: number
}

// 1. Obtener frascos madre activos desde settings en Supabase
export async function fetchMotherBottlesAction(): Promise<{
  success: boolean
  bottles: MotherBottle[]
  error?: string
}> {
  try {
    const admin = getAdminClient()
    const { data, error } = await admin
      .from('settings')
      .select('value')
      .eq('key', 'active_mother_bottles')
      .maybeSingle()

    if (error) {
      console.warn('Aviso leyendo active_mother_bottles:', error.message)
      return { success: true, bottles: [] }
    }

    if (!data || !data.value) {
      return { success: true, bottles: [] }
    }

    let parsed: MotherBottle[] = []
    if (typeof data.value === 'string') {
      try {
        parsed = JSON.parse(data.value)
      } catch {
        parsed = []
      }
    } else if (Array.isArray(data.value)) {
      parsed = data.value
    }

    return { success: true, bottles: parsed }
  } catch (err: any) {
    console.error('Error en fetchMotherBottlesAction:', err)
    return { success: false, bottles: [], error: err?.message || 'Error al cargar frascos de decants' }
  }
}

// 2. Abrir o guardar nuevo Frasco Madre, descontar stock de botella completa y sincronizar productos decant en catálogo
export async function saveMotherBottleAction(params: SaveMotherBottleParams) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) {
      return { success: false, error: 'No autorizado: Debes iniciar sesión como personal' }
    }

    const admin = getAdminClient()

    const { data: profile } = await admin
      .from('profiles')
      .select('id, role, active, default_company_id')
      .eq('id', user.id)
      .maybeSingle()

    if (!profile || !profile.active) {
      return { success: false, error: 'Acceso denegado: Tu cuenta no tiene permisos para gestionar decants' }
    }

    // 1. Validar producto matriz en catálogo
    const { data: motherProd, error: motherErr } = await admin
      .from('products')
      .select('id, name, brand, sku, slug, price, image_url, notes, description, company_id')
      .eq('id', params.productId)
      .maybeSingle()

    if (motherErr || !motherProd) {
      return { success: false, error: 'El perfume seleccionado no fue encontrado en el catálogo' }
    }

    const companyId = motherProd.company_id || profile.default_company_id || 'c0000000-0000-0000-0000-000000000001'

    // 2. Identificar sucursal con inventario para descontar 1 frasco completo
    let targetStoreId = params.storeId
    let targetInvRow: { id: string; store_id: string; quantity: number } | null = null

    if (targetStoreId) {
      const { data: invRow } = await admin
        .from('inventory')
        .select('id, store_id, quantity')
        .eq('product_id', params.productId)
        .eq('store_id', targetStoreId)
        .maybeSingle()

      if (invRow) {
        targetInvRow = invRow
      }
    }

    if (!targetInvRow) {
      const { data: anyInv } = await admin
        .from('inventory')
        .select('id, store_id, quantity')
        .eq('product_id', params.productId)
        .order('quantity', { ascending: false })
        .limit(1)

      if (anyInv && anyInv.length > 0) {
        targetInvRow = anyInv[0]
        targetStoreId = anyInv[0].store_id
      }
    }

    if (!targetStoreId) {
      const { data: firstStore } = await admin.from('stores').select('id').limit(1)
      if (firstStore && firstStore.length > 0) {
        targetStoreId = firstStore[0].id
      }
    }

    // 3. Descontar 1 frasco de la tienda física si hay stock registrado
    if (targetInvRow) {
      const curStock = Number(targetInvRow.quantity || 0)
      if (curStock > 0) {
        const nextQty = Math.max(0, curStock - 1)
        await admin.from('inventory').update({ quantity: nextQty }).eq('id', targetInvRow.id)

        try {
          await admin.from('inventory_movements').insert({
            store_id: targetStoreId || targetInvRow.store_id,
            product_id: params.productId,
            delta: -1,
            reason: 'adjustment',
            note: `Apertura Frasco Matriz Decants (${params.bottleVolumeMl}ml): ${motherProd.name}`,
          })
        } catch {}
      }
    }

    // 4. Asegurar que exista la categoría 'Decants' en Supabase
    let decantCatId: string | null = null
    const { data: catRows } = await admin
      .from('categories')
      .select('id, name, slug')
      .or('slug.eq.decants,slug.eq.decant,name.ilike.%decant%')
      .limit(1)

    if (catRows && catRows.length > 0) {
      decantCatId = catRows[0].id
    } else {
      const { data: newCat } = await admin
        .from('categories')
        .insert({
          company_id: companyId,
          name: 'Decants',
          slug: 'decants',
          sort_order: 1,
          active: true,
        })
        .select('id')
        .single()
      decantCatId = newCat?.id || null
    }

    // 5. Crear o actualizar productos de Decant 5ml y Decant 10ml en la tabla 'products'
    const available5ml = Math.floor(params.bottleVolumeMl / 5)
    const available10ml = Math.floor(params.bottleVolumeMl / 10)

    const baseSlug = motherProd.slug || slugify(motherProd.name)
    const slug5 = `${baseSlug}-decant-5ml`
    const slug10 = `${baseSlug}-decant-10ml`

    const sku5 = `DEC5-${motherProd.sku || baseSlug.toUpperCase()}`
    const sku10 = `DEC10-${motherProd.sku || baseSlug.toUpperCase()}`

    // Producto Decant 5ml
    let decant5Id: string | undefined
    const { data: existing5 } = await admin
      .from('products')
      .select('id')
      .or(`slug.eq.${slug5},sku.eq.${sku5}`)
      .limit(1)

    if (existing5 && existing5.length > 0) {
      decant5Id = existing5[0].id
      await admin
        .from('products')
        .update({
          name: `${motherProd.name} (Decant 5ml)`,
          brand: motherProd.brand || 'Infinite Smells',
          price: params.price5ml,
          active: true,
          category_id: decantCatId,
          image_url: motherProd.image_url,
          notes: motherProd.notes,
          description: `Decant oficial de 5ml (~75 atomizaciones) preparado del frasco original ${motherProd.name}. Envase de vidrio con atomizador fino.`,
        })
        .eq('id', decant5Id)
    } else {
      const { data: inserted5 } = await admin
        .from('products')
        .insert({
          company_id: companyId,
          name: `${motherProd.name} (Decant 5ml)`,
          brand: motherProd.brand || 'Infinite Smells',
          sku: sku5,
          slug: slug5,
          price: params.price5ml,
          active: true,
          featured: false,
          category_id: decantCatId,
          image_url: motherProd.image_url,
          notes: motherProd.notes,
          description: `Decant oficial de 5ml (~75 atomizaciones) preparado del frasco original ${motherProd.name}. Envase de vidrio con atomizador fino.`,
        })
        .select('id')
        .single()
      decant5Id = inserted5?.id
    }

    // Producto Decant 10ml
    let decant10Id: string | undefined
    const { data: existing10 } = await admin
      .from('products')
      .select('id')
      .or(`slug.eq.${slug10},sku.eq.${sku10}`)
      .limit(1)

    if (existing10 && existing10.length > 0) {
      decant10Id = existing10[0].id
      await admin
        .from('products')
        .update({
          name: `${motherProd.name} (Decant 10ml)`,
          brand: motherProd.brand || 'Infinite Smells',
          price: params.price10ml,
          active: true,
          category_id: decantCatId,
          image_url: motherProd.image_url,
          notes: motherProd.notes,
          description: `Decant oficial de 10ml (~150 atomizaciones) preparado del frasco original ${motherProd.name}. Envase de vidrio con atomizador fino.`,
        })
        .eq('id', decant10Id)
    } else {
      const { data: inserted10 } = await admin
        .from('products')
        .insert({
          company_id: companyId,
          name: `${motherProd.name} (Decant 10ml)`,
          brand: motherProd.brand || 'Infinite Smells',
          sku: sku10,
          slug: slug10,
          price: params.price10ml,
          active: true,
          featured: false,
          category_id: decantCatId,
          image_url: motherProd.image_url,
          notes: motherProd.notes,
          description: `Decant oficial de 10ml (~150 atomizaciones) preparado del frasco original ${motherProd.name}. Envase de vidrio con atomizador fino.`,
        })
        .select('id')
        .single()
      decant10Id = inserted10?.id
    }

    // 6. Asignar inventario disponible a los productos decant
    if (targetStoreId) {
      if (decant5Id) {
        await admin.from('inventory').upsert(
          {
            store_id: targetStoreId,
            product_id: decant5Id,
            quantity: available5ml,
          },
          { onConflict: 'store_id,product_id' },
        )
      }
      if (decant10Id) {
        await admin.from('inventory').upsert(
          {
            store_id: targetStoreId,
            product_id: decant10Id,
            quantity: available10ml,
          },
          { onConflict: 'store_id,product_id' },
        )
      }
    }

    // 7. Actualizar la lista de frascos madre en la configuración pública (settings)
    const { bottles: currentBottles } = await fetchMotherBottlesAction()

    const newBottle: MotherBottle = {
      id: `mb_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      productId: params.productId,
      name: motherProd.name,
      brand: motherProd.brand || 'Infinite Smells',
      bottleVolumeMl: params.bottleVolumeMl,
      remainingMl: params.bottleVolumeMl,
      bottleCost: params.bottleCost,
      price5ml: params.price5ml,
      price10ml: params.price10ml,
      openedAt: new Date().toISOString(),
      decant5Id,
      decant10Id,
    }

    const updatedBottles = [newBottle, ...currentBottles.filter((b) => b.productId !== params.productId)]

    await admin.from('settings').upsert({
      key: 'active_mother_bottles',
      value: updatedBottles,
      is_public: true,
    })

    return {
      success: true,
      bottle: newBottle,
      bottles: updatedBottles,
      message: `¡Frasco de "${motherProd.name}" abierto exitosamente! Se descontó 1 unidad de stock y los decants de 5ml y 10ml ya están vinculados y a la venta en el catálogo.`,
    }
  } catch (err: any) {
    console.error('Error en saveMotherBottleAction:', err)
    return { success: false, error: err?.message || 'Error inesperado al abrir frasco de decants' }
  }
}

// 3. Ajustar mililitros restantes tras decantar o vender
export async function updateBottleRemainingMlAction(bottleId: string, newRemainingMl: number) {
  try {
    const admin = getAdminClient()
    const { bottles } = await fetchMotherBottlesAction()

    const bottle = bottles.find((b) => b.id === bottleId)
    if (!bottle) return { success: false, error: 'Frasco no encontrado' }

    const validRemaining = Math.max(0, Math.min(bottle.bottleVolumeMl, newRemainingMl))
    const updatedBottles = bottles.map((b) => (b.id === bottleId ? { ...b, remainingMl: validRemaining } : b))

    await admin.from('settings').upsert({
      key: 'active_mother_bottles',
      value: updatedBottles,
      is_public: true,
    })

    // Sincronizar existencias de los decants de 5ml y 10ml
    const av5 = Math.floor(validRemaining / 5)
    const av10 = Math.floor(validRemaining / 10)

    if (bottle.decant5Id) {
      await admin
        .from('inventory')
        .update({ quantity: av5 })
        .eq('product_id', bottle.decant5Id)
    }
    if (bottle.decant10Id) {
      await admin
        .from('inventory')
        .update({ quantity: av10 })
        .eq('product_id', bottle.decant10Id)
    }

    return { success: true, remainingMl: validRemaining, bottles: updatedBottles }
  } catch (err: any) {
    console.error('Error en updateBottleRemainingMlAction:', err)
    return { success: false, error: err?.message || 'Error al actualizar volumen de decants' }
  }
}

// 4. Retirar frasco madre del módulo
export async function deleteMotherBottleAction(bottleId: string) {
  try {
    const admin = getAdminClient()
    const { bottles } = await fetchMotherBottlesAction()

    const bottle = bottles.find((b) => b.id === bottleId)
    if (!bottle) return { success: false, error: 'Frasco no encontrado' }

    const updatedBottles = bottles.filter((b) => b.id !== bottleId)

    await admin.from('settings').upsert({
      key: 'active_mother_bottles',
      value: updatedBottles,
      is_public: true,
    })

    // Desactivar temporalmente los productos decants asociados en el catálogo
    if (bottle.decant5Id) {
      await admin.from('products').update({ active: false }).eq('id', bottle.decant5Id)
    }
    if (bottle.decant10Id) {
      await admin.from('products').update({ active: false }).eq('id', bottle.decant10Id)
    }

    return { success: true, bottles: updatedBottles }
  } catch (err: any) {
    console.error('Error en deleteMotherBottleAction:', err)
    return { success: false, error: err?.message || 'Error al retirar frasco' }
  }
}
