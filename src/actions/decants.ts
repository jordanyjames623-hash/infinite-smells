'use server'

import { getAdminClient } from '@/lib/supabase/admin'
import { createSupabaseServer } from '@/lib/supabase/server'
import { requireTenantRole } from '@/lib/serverAuth'
import { slugify } from '@/lib/format'
import { checkCompanyPlanLimit } from './saas'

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
    // C-05: solo admin/manager del tenant; el costo del frasco es dato
    // sensible y se oculta a cualquier rol fuera de admin/manager.
    const auth = await requireTenantRole(['admin', 'manager'])
    const showCost = auth.role === 'admin' || auth.role === 'manager'
    const hideCost = (list: MotherBottle[]) =>
      showCost ? list : list.map((b) => ({ ...b, bottleCost: 0 }))
    const admin = getAdminClient()
    const { data, error } = await admin
      .from('settings')
      .select('value')
      .eq('key', 'active_mother_bottles')
      .maybeSingle()

    if (error) {
      console.warn('Aviso leyendo active_mother_bottles con admin:', error.message)
      const userClient = createSupabaseServer()
      const userRes = await userClient
        .from('settings')
        .select('value')
        .eq('key', 'active_mother_bottles')
        .maybeSingle()

      if (!userRes.data || !userRes.data.value) {
        return { success: true, bottles: [] }
      }
      return { success: true, bottles: hideCost(parseBottles(userRes.data.value)) }
    }

    if (!data || !data.value) {
      return { success: true, bottles: [] }
    }

    return { success: true, bottles: hideCost(parseBottles(data.value)) }
  } catch (err: any) {
    console.error('Error en fetchMotherBottlesAction:', err)
    return { success: false, bottles: [], error: err?.message || 'Error al cargar frascos de decants' }
  }
}

function parseBottles(raw: unknown): MotherBottle[] {
  if (!raw) return []
  let list: any[] = []
  if (typeof raw === 'string') {
    try {
      list = JSON.parse(raw)
    } catch {
      list = []
    }
  } else if (Array.isArray(raw)) {
    list = raw
  }
  return list.map((b) => ({
    id: b.id || `mb_${b.productId || Date.now()}`,
    productId: b.productId || b.id,
    name: b.name || 'Perfume sin nombre',
    brand: b.brand || 'Infinite Smells',
    bottleVolumeMl: Number(b.bottleVolumeMl || 100),
    remainingMl: Number(b.remainingMl ?? b.bottleVolumeMl ?? 100),
    bottleCost: Number(b.bottleCost || 0),
    price5ml: Number(b.price5ml || 350),
    price10ml: Number(b.price10ml || 650),
    openedAt: b.openedAt || new Date().toISOString(),
    decant5Id: b.decant5Id,
    decant10Id: b.decant10Id,
  }))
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

    // Validar perfil
    let { data: profile } = await userClient
      .from('profiles')
      .select('id, role, active, default_company_id')
      .eq('id', user.id)
      .maybeSingle()

    if (!profile) {
      const adminProf = await admin
        .from('profiles')
        .select('id, role, active, default_company_id')
        .eq('id', user.id)
        .maybeSingle()
      profile = adminProf.data
    }

    if (!profile || !profile.active) {
      return { success: false, error: 'Acceso denegado: Tu cuenta no tiene permisos para gestionar decants' }
    }

    // 1. Validar producto matriz en catálogo (intentar con admin primero, luego userClient)
    let { data: motherProd, error: motherErr } = await admin
      .from('products')
      .select('id, name, brand, sku, slug, price, image_url, notes, description, company_id')
      .eq('id', params.productId)
      .maybeSingle()

    if (!motherProd) {
      const userProd = await userClient
        .from('products')
        .select('id, name, brand, sku, slug, price, image_url, notes, description, company_id')
        .eq('id', params.productId)
        .maybeSingle()
      motherProd = userProd.data
      motherErr = userProd.error
    }

    if (motherErr || !motherProd) {
      return { success: false, error: 'El perfume seleccionado no fue encontrado en el catálogo' }
    }

    const companyId = motherProd.company_id || profile.default_company_id || 'c0000000-0000-0000-0000-000000000001'

    // 2. Identificar sucursal con inventario para descontar 1 frasco completo
    let targetStoreId = params.storeId || null
    let targetInvRow: { id: string; store_id: string; quantity: number } | null = null

    // A. Si se pasó sucursal, verificar si tiene stock registrado mayor a 0 con admin
    if (targetStoreId) {
      let { data: invRow } = await admin
        .from('inventory')
        .select('id, store_id, quantity')
        .eq('product_id', params.productId)
        .eq('store_id', targetStoreId)
        .maybeSingle()

      if (!invRow) {
        const uInv = await userClient
          .from('inventory')
          .select('id, store_id, quantity')
          .eq('product_id', params.productId)
          .eq('store_id', targetStoreId)
          .maybeSingle()
        invRow = uInv.data
      }

      if (invRow && Number(invRow.quantity || 0) > 0) {
        targetInvRow = invRow
      }
    }

    // B. Si la sucursal actual no tiene stock, buscar en CUALQUIER sucursal que tenga existencias > 0
    if (!targetInvRow) {
      let { data: anyInv } = await admin
        .from('inventory')
        .select('id, store_id, quantity')
        .eq('product_id', params.productId)
        .gt('quantity', 0)
        .order('quantity', { ascending: false })
        .limit(1)

      if (!anyInv || anyInv.length === 0) {
        const userAny = await userClient
          .from('inventory')
          .select('id, store_id, quantity')
          .eq('product_id', params.productId)
          .gt('quantity', 0)
          .order('quantity', { ascending: false })
          .limit(1)
        anyInv = userAny.data
      }

      if (anyInv && anyInv.length > 0 && Number(anyInv[0].quantity || 0) > 0) {
        targetInvRow = anyInv[0]
        targetStoreId = anyInv[0].store_id
      }
    }

    // C. Si aún no hay targetStoreId definido, tomar la primera sucursal activa
    if (!targetStoreId) {
      let { data: firstStore } = await admin.from('stores').select('id').limit(1)
      if (!firstStore || firstStore.length === 0) {
        const userStore = await userClient.from('stores').select('id').limit(1)
        firstStore = userStore.data
      }
      if (firstStore && firstStore.length > 0) {
        targetStoreId = firstStore[0].id
      }
    }

    // 3. Descontar 1 frasco del stock físico si hay existencias disponibles
    let discounted = false
    const noteText = `Apertura Frasco Matriz Decants (${params.bottleVolumeMl}ml): ${motherProd.name}`

    if (targetInvRow && Number(targetInvRow.quantity || 0) > 0) {
      // Intentar primero RPC
      try {
        const { error: rpcErr } = await admin.rpc('adjust_inventory', {
          p_product: params.productId,
          p_store: targetInvRow.store_id,
          p_delta: -1,
          p_reason: 'adjustment',
          p_note: noteText,
        })
        if (!rpcErr) {
          discounted = true
        }
      } catch (e) {
        console.warn('adjust_inventory con admin falló:', e)
      }

      if (!discounted) {
        try {
          const { error: rpcUserErr } = await userClient.rpc('adjust_inventory', {
            p_product: params.productId,
            p_store: targetInvRow.store_id,
            p_delta: -1,
            p_reason: 'adjustment',
            p_note: noteText,
          })
          if (!rpcUserErr) {
            discounted = true
          }
        } catch (e) {
          console.warn('adjust_inventory con userClient falló:', e)
        }
      }

      // Fallback: actualización directa en tabla inventory
      if (!discounted) {
        const curStock = Number(targetInvRow.quantity || 0)
        const nextQty = Math.max(0, curStock - 1)
        const { error: aErr } = await admin
          .from('inventory')
          .update({ quantity: nextQty })
          .eq('id', targetInvRow.id)

        if (!aErr) {
          discounted = true
        } else {
          const { error: uErr } = await userClient
            .from('inventory')
            .update({ quantity: nextQty })
            .eq('id', targetInvRow.id)
          if (!uErr) discounted = true
        }

        if (discounted) {
          try {
            await admin.from('inventory_movements').insert({
              store_id: targetStoreId || targetInvRow.store_id,
              product_id: params.productId,
              delta: -1,
              reason: 'adjustment',
              note: noteText,
            })
          } catch {}
        }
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
      const limitCheck5 = await checkCompanyPlanLimit(companyId, 'products', 1)
      if (!limitCheck5.allowed) {
        return { success: false, error: limitCheck5.error }
      }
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
      const limitCheck10 = await checkCompanyPlanLimit(companyId, 'products', 1)
      if (!limitCheck10.allowed) {
        return { success: false, error: limitCheck10.error }
      }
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

    const updatedBottles = [newBottle, ...currentBottles.filter((b) => b.productId !== params.productId && b.id !== newBottle.id)]

    let { error: setErr } = await admin.from('settings').upsert({
      key: 'active_mother_bottles',
      value: updatedBottles,
      is_public: true,
    }, { onConflict: 'key' })

    if (setErr) {
      await userClient.from('settings').upsert({
        key: 'active_mother_bottles',
        value: updatedBottles,
        is_public: true,
      }, { onConflict: 'key' })
    }

    return {
      success: true,
      bottle: newBottle,
      bottles: updatedBottles,
      discounted,
      storeId: targetStoreId,
      message: discounted
        ? `¡Frasco de "${motherProd.name}" abierto exitosamente! Se descontó 1 unidad de stock y los decants de 5ml y 10ml ya están vinculados y a la venta en el catálogo.`
        : `¡Frasco de "${motherProd.name}" abierto! Decants vinculados al catálogo.`,
    }
  } catch (err: any) {
    console.error('Error en saveMotherBottleAction:', err)
    return { success: false, error: err?.message || 'Error inesperado al abrir frasco de decants' }
  }
}

// 3. Ajustar mililitros restantes tras decantar o vender
export async function updateBottleRemainingMlAction(bottleId: string, newRemainingMl: number) {
  try {
    // C-05: solo admin/manager del tenant.
    await requireTenantRole(['admin', 'manager'])
    const userClient = createSupabaseServer()
    const admin = getAdminClient()
    const { bottles } = await fetchMotherBottlesAction()

    const bottle = bottles.find((b) => b.id === bottleId || b.productId === bottleId)
    if (!bottle) return { success: false, error: 'Frasco no encontrado' }

    const validRemaining = Math.max(0, Math.min(bottle.bottleVolumeMl, newRemainingMl))
    const updatedBottles = bottles.map((b) =>
      b.id === bottleId || b.productId === bottleId ? { ...b, remainingMl: validRemaining } : b,
    )

    let { error: sErr } = await admin.from('settings').upsert({
      key: 'active_mother_bottles',
      value: updatedBottles,
      is_public: true,
    }, { onConflict: 'key' })

    if (sErr) {
      await userClient.from('settings').upsert({
        key: 'active_mother_bottles',
        value: updatedBottles,
        is_public: true,
      }, { onConflict: 'key' })
    }

    // Sincronizar existencias de los decants de 5ml y 10ml
    const av5 = Math.floor(validRemaining / 5)
    const av10 = Math.floor(validRemaining / 10)

    if (bottle.decant5Id) {
      const { error: err5 } = await admin
        .from('inventory')
        .update({ quantity: av5 })
        .eq('product_id', bottle.decant5Id)
      if (err5) {
        await userClient.from('inventory').update({ quantity: av5 }).eq('product_id', bottle.decant5Id)
      }
    }
    if (bottle.decant10Id) {
      const { error: err10 } = await admin
        .from('inventory')
        .update({ quantity: av10 })
        .eq('product_id', bottle.decant10Id)
      if (err10) {
        await userClient.from('inventory').update({ quantity: av10 }).eq('product_id', bottle.decant10Id)
      }
    }

    return { success: true, remainingMl: validRemaining, bottles: updatedBottles }
  } catch (err: any) {
    console.error('Error en updateBottleRemainingMlAction:', err)
    return { success: false, error: err?.message || 'Error al actualizar volumen de decants' }
  }
}

// 4. Retirar frasco madre del módulo y limpiar toda la rama vinculada ("algo colgado")
export async function deleteMotherBottleAction(bottleId: string) {
  try {
    // C-05: solo admin/manager del tenant.
    await requireTenantRole(['admin', 'manager'])
    const userClient = createSupabaseServer()
    const admin = getAdminClient()
    const { bottles } = await fetchMotherBottlesAction()

    // 1. Encontrar el frasco por id propio o por productId
    const bottle = bottles.find((b) => b.id === bottleId || b.productId === bottleId)

    // Filtrar de la lista de frascos activos
    const updatedBottles = bottles.filter((b) => b.id !== bottleId && b.productId !== bottleId)

    // 2. Persistir en settings tanto con admin como con userClient
    let { error: setErr } = await admin.from('settings').upsert({
      key: 'active_mother_bottles',
      value: updatedBottles,
      is_public: true,
    }, { onConflict: 'key' })

    if (setErr) {
      console.warn('Aviso: upsert con admin en deleteMotherBottle falló, usando userClient:', setErr.message)
      await userClient.from('settings').upsert({
        key: 'active_mother_bottles',
        value: updatedBottles,
        is_public: true,
      }, { onConflict: 'key' })
    }

    // Asegurar también con update directo
    await admin.from('settings').update({ value: updatedBottles }).eq('key', 'active_mother_bottles')
    await userClient.from('settings').update({ value: updatedBottles }).eq('key', 'active_mother_bottles')

    // 3. Evaluar y limpiar toda la rama dependiente ("evitar elementos colgados")
    const targetBottleName = bottle?.name || ''
    const decantIdsToClean: string[] = []

    if (bottle?.decant5Id) decantIdsToClean.push(bottle.decant5Id)
    if (bottle?.decant10Id) decantIdsToClean.push(bottle.decant10Id)

    // Buscar si existen productos decants colgados por SKU o Nombre
    if (targetBottleName) {
      const { data: hangingProds } = await admin
        .from('products')
        .select('id, name, sku')
        .or(`name.ilike.%${targetBottleName}%(Decant%,sku.ilike.DEC5-%,sku.ilike.DEC10-%`)

      if (hangingProds && hangingProds.length > 0) {
        for (const hp of hangingProds) {
          if (hp.name.toLowerCase().includes(targetBottleName.toLowerCase())) {
            decantIdsToClean.push(hp.id)
          }
        }
      }
    }

    // Desactivar productos decants y dejar su stock en 0 para que no cuelguen en el catálogo
    const uniqueIds = Array.from(new Set(decantIdsToClean))
    for (const did of uniqueIds) {
      await admin.from('products').update({ active: false }).eq('id', did)
      await userClient.from('products').update({ active: false }).eq('id', did)

      await admin.from('inventory').update({ quantity: 0 }).eq('product_id', did)
      await userClient.from('inventory').update({ quantity: 0 }).eq('product_id', did)
    }

    return {
      success: true,
      bottles: updatedBottles,
      message: `Frasco ${targetBottleName || 'matriz'} y sus dependencias retirados exitosamente.`,
    }
  } catch (err: any) {
    console.error('Error en deleteMotherBottleAction:', err)
    return { success: false, error: err?.message || 'Error al retirar frasco' }
  }
}
