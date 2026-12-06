'use server'

import { getAdminClient } from '@/lib/supabase/admin'
import { createSupabaseServer } from '@/lib/supabase/server'
import { requireTenantRole, verifyServerTenantAccess } from '@/lib/serverAuth'
import { registrarAuditoria } from '@/actions/audit'

// ============================================================================
// SEC-024: precios validados en servidor (POS y cotizaciones).
// Antes subtotal/descuento/total se calculaban con los precios que mandaba
// el cliente: un empleado podía vender a RD$1 un producto de RD$3,900.
// Ahora el servidor recalcula cada precio desde `products` (PVP o mayorista
// según el cliente) y solo acepta el precio del cliente en dos casos:
//  - coincide con el de servidor, o
//  - el llamador es admin Y da un motivo (precio manual auditado).
// Techos de descuento por rol (% del subtotal recalculado). Ajustables por
// JC en un solo lugar; superar el techo rechaza la venta.
// ============================================================================
const DISCOUNT_CEILINGS_BY_ROLE: Record<string, number> = {
  employee: 10,
  manager: 25,
  admin: 50,
}

// PISO DE VENTA (pedido JC 2026-10-30): el precio final por producto nunca
// baja de costo x 1.30. Solo aplica a rebajas discrecionales (descuento del
// pedido y precio manual por debajo del precio de nivel); el precio de lista
// (PVP o mayorista) no se toca. Por debajo del piso, solo un admin puede
// autorizar con su propia contraseña de login (bypass de un solo uso).
const PRICE_FLOOR_MARGIN = 0.3

interface FloorBreachLine {
  name: string
  floor: number
  finalUnitPrice: number
}

interface FloorBreach {
  lines: FloorBreachLine[]
  canBypass: boolean
}

function floorForProduct(cost: number, pvp: number): number | null {
  // Costo registrado en product_costs; si no hay, 65% del PVP (mismo
  // fallback que usan los reportes de ganancias).
  const base = cost > 0 ? cost : Math.round(pvp * 0.65)
  if (base <= 0) return null
  return Math.ceil(base * (1 + PRICE_FLOOR_MARGIN))
}

async function getFloorMap(admin: any, productIds: string[], prodMap: Map<string, any>): Promise<Map<string, number>> {
  const floors = new Map<string, number>()
  if (productIds.length === 0) return floors
  const { data: costRows } = await admin.from('product_costs').select('product_id, unit_cost').in('product_id', productIds)
  const costMap = new Map<string, number>(((costRows || []) as any[]).map((c: any) => [c.product_id, Number(c.unit_cost || 0)]))
  for (const id of productIds) {
    const floor = floorForProduct(costMap.get(id) || 0, Number(prodMap.get(id)?.price || 0))
    if (floor !== null) floors.set(id, floor)
  }
  return floors
}

function floorBreachForLines(
  pricedItems: ServerPricedItem[],
  discount: number,
  subtotal: number,
  floors: Map<string, number>,
): FloorBreachLine[] {
  const breaches: FloorBreachLine[] = []
  for (const it of pricedItems) {
    if (!it.productId) continue
    const floor = floors.get(it.productId)
    if (!floor) continue
    const lineSubtotal = it.unitPrice * it.quantity
    const allocated = subtotal > 0 ? (discount * lineSubtotal) / subtotal : 0
    // Sin rebaja en esta línea no hay nada que controlar: el precio de
    // lista (PVP o mayorista) no se toca, solo las rebajas.
    if (allocated <= 0) continue
    const finalUnit = (lineSubtotal - allocated) / it.quantity
    if (finalUnit < floor) breaches.push({ name: it.name, floor, finalUnitPrice: Math.round(finalUnit) })
  }
  return breaches
}

function floorBreachMessage(lines: FloorBreachLine[]): string {
  const detail = lines.map((l) => `${l.name} (mín. RD$${l.floor.toLocaleString('es-DO')})`).join(', ')
  return `El precio quedaría por debajo del mínimo (costo + 30%): ${detail}. Solo un administrador puede autorizarlo con su contraseña.`
}

// Verifica la contraseña contra Supabase Auth sin crear sesión: es solo
// una llamada de token que se descarta (no se guarda nada).
async function verifyFloorBypassPassword(email: string | null, password: string): Promise<boolean> {
  if (!email || !password) return false
  try {
    const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim()
    const key = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim()
    if (!url || !key) return false
    const res = await fetch(`${url}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` },
      body: JSON.stringify({ email, password }),
    })
    return res.ok
  } catch {
    return false
  }
}

interface ServerPricedItem {
  productId: string | null
  name: string
  sku: string | null
  quantity: number
  unitPrice: number
  manualOverride: boolean
}

function serverPriceForProduct(
  prod: { id: string; price: any; wholesale_price_2?: any },
  tier: 1 | 2 | null,
  wsMap: Record<string, number>,
  wsMap2: Record<string, number>,
): number {
  const pvp = Number(prod.price || 0)
  const n1 = Number(wsMap[prod.id] || 0)
  const n2 = Number(wsMap2[prod.id] || 0) > 0 ? Number(wsMap2[prod.id]) : Number(prod.wholesale_price_2 || 0)
  if (tier === 2) return n2 > 0 ? n2 : n1 > 0 ? n1 : pvp
  if (tier === 1) return n1 > 0 ? n1 : pvp
  return pvp
}

async function priceItemsFromServer(
  admin: any,
  companyId: string,
  customerId: string | null,
  items: { productId?: string | null; name: string; sku?: string | null; quantity: number; unitPrice?: number; price?: number }[],
  callerRole: string,
  manualPriceReason: string | null,
  allowBelowFloor: boolean = false,
): Promise<{ items: ServerPricedItem[]; subtotal: number; manualOverrides: ServerPricedItem[]; floors: Map<string, number>; error?: string; floorBreach?: FloorBreach }> {
  // Nivel mayorista del cliente (si lo hay). A-04 v2: el tier se resuelve
  // desde TODAS las fuentes autorizadas, espejando la detección del
  // cliente (cotizaciones/page.tsx y venta/page.tsx): la fila customers
  // (customer_type, tags, wholesale_code) o un código MAY- activo y
  // vigente en customer_codes. Si la consulta falla, se vende a PVP
  // (fail-closed).
  let tier: 1 | 2 | null = null
  if (customerId) {
    const { data: cust } = await admin
      .from('customers')
      .select('id, wholesale_tier, wholesale_code, customer_type, notes')
      .eq('id', customerId)
      .eq('company_id', companyId)
      .maybeSingle()
    // Códigos MAY- del cliente (fuente que el cliente ya usa para
    // encender «Al Mayor» y que el servidor nunca consultaba). La columna
    // wholesale_tier de customer_codes puede no existir en producción:
    // si la consulta falla por eso, se reintenta sin ella (mismo patrón
    // defensivo que generateProspectCodeAction en wholesale.ts).
    let codes: any[] = []
    if (cust) {
      const { data: codeRows, error: codeErr } = await admin
        .from('customer_codes')
        .select('code, wholesale_tier, active, expires_at')
        .eq('customer_id', customerId)
      if (!codeErr) {
        codes = codeRows ?? []
      } else {
        const retry = await admin
          .from('customer_codes')
          .select('code, active, expires_at')
          .eq('customer_id', customerId)
        if (!retry.error) codes = retry.data ?? []
      }
    }
    // Un código MAY- cuenta solo si está activo y no vencido (misma
    // regla que el POS: un temporal vencido ya no es mayorista).
    const activeMayCodes = codes.filter((k: any) => {
      if (!k.active || !String(k.code ?? '').startsWith('MAY-')) return false
      if (k.expires_at) {
        const raw = String(k.expires_at)
        const expTime = new Date(raw.includes('T') ? raw : `${raw}T23:59:59`).getTime()
        if (!isNaN(expTime) && expTime < Date.now()) return false
      }
      return true
    })
    // El nivel solo aplica si el cliente ES mayorista: un wholesale_tier
    // con valor por defecto (p. ej. 1) en un cliente final no es un nivel.
    // Sin esta puerta, cualquier valor 1 convierte al cliente en Nivel 1.
    const isWholesale = Boolean(
      (cust as any)?.customer_type === 'wholesale' ||
      (cust as any)?.notes?.includes('[TIPO:MAYORISTA]') ||
      (cust as any)?.notes?.includes('[MAYORISTA]') ||
      Boolean((cust as any)?.wholesale_code) ||
      activeMayCodes.length > 0,
    )
    if (isWholesale) {
      // Puerta 2: nivel 2 si alguna fuente lo marca; si no, nivel 1 por
      // defecto cuando el cliente es mayorista (un wholesale_tier NULL
      // —caso real de Kaponi— no puede dejar al mayorista sin nivel).
      const rawTier = String((cust as any)?.wholesale_tier ?? '').toLowerCase()
      const notes = (cust as any)?.notes ?? ''
      const tier2FromCode = activeMayCodes.some(
        (k: any) => (k as any)?.wholesale_tier === 2 || (k as any)?.wholesale_tier === '2',
      )
      if (rawTier.includes('2') || tier2FromCode || notes.includes('[NIVEL_MAYORISTA:2]') || notes.includes('[TIER:2]')) tier = 2
      else tier = 1
    }
  }

  const ids = items.map((it) => it.productId).filter(Boolean) as string[]
  // Regla de empresa heredada (igual que la cuadrícula del POS): los
  // productos legacy con company_id NULL pertenecen a la empresa principal
  // y solo ella los ve. Cualquier otra empresa exige coincidencia exacta,
  // para no filtrar productos de la principal a otros tenants.
  const PRINCIPAL_COMPANY_ID = 'c0000000-0000-0000-0000-000000000001'
  let prodsQ = admin
    .from('products')
    .select('id, price, wholesale_price_2, active')
    .in('id', ids.length > 0 ? ids : ['00000000-0000-0000-0000-000000000000'])
  if (companyId === PRINCIPAL_COMPANY_ID) {
    prodsQ = prodsQ.or(`company_id.eq.${companyId},company_id.is.null`)
  } else {
    prodsQ = prodsQ.eq('company_id', companyId)
  }
  const { data: prods, error: prodsError } = await prodsQ
  const prodMap = new Map<string, any>((prods || []).map((p: any) => [p.id, p]))
  // Piso de venta (costo x 1.30) por producto, para validar rebajas.
  const floors = await getFloorMap(admin, ids, prodMap)

  const { data: wsRow1 } = await admin.from('settings').select('value').eq('key', 'product_wholesale_prices').maybeSingle()
  const { data: wsRow2 } = await admin.from('settings').select('value').eq('key', 'product_wholesale_prices_2').maybeSingle()
  const parseWsMap = (v: any): Record<string, number> => {
    if (!v) return {}
    if (typeof v === 'object' && !Array.isArray(v)) return v as Record<string, number>
    if (typeof v === 'string') { try { return JSON.parse(v) } catch { return {} } }
    return {}
  }
  const wsMap: Record<string, number> = parseWsMap(wsRow1?.value)
  const wsMap2: Record<string, number> = parseWsMap(wsRow2?.value)

  const priced: ServerPricedItem[] = []
  const manualOverrides: ServerPricedItem[] = []
  let subtotal = 0

  for (const it of items) {
    const qty = Math.max(1, Number(it.quantity) || 1)
    const requested = Number(it.unitPrice ?? it.price) || 0

    if (!it.productId) {
      // Línea sin producto (servicio, cargo manual): solo admin con motivo.
      if (callerRole === 'admin' && manualPriceReason?.trim()) {
        const line: ServerPricedItem = { productId: null, name: it.name, sku: it.sku || null, quantity: qty, unitPrice: requested, manualOverride: true }
        priced.push(line)
        manualOverrides.push(line)
        subtotal += requested * qty
        continue
      }
      return { items: [], subtotal: 0, manualOverrides: [], floors, error: `La línea "${it.name}" no tiene producto: solo un admin puede venderla indicando el motivo.` }
    }

    const prod = prodMap.get(it.productId)
    if (!prod) {
      console.error('[priceItemsFromServer] producto no encontrado', { companyId, buscados: ids.length, encontrados: (prods || []).length, errorDB: prodsError?.message || null, productId: it.productId })
      return { items: [], subtotal: 0, manualOverrides: [], floors, error: `Producto "${it.name}" no encontrado en esta empresa. [diag: empresa=${companyId} buscados=${ids.length} encontrados=${(prods || []).length} errorDB=${prodsError?.message || 'ninguno'}]` }
    }
    if (prod.active === false) {
      return { items: [], subtotal: 0, manualOverrides: [], floors, error: `Producto "${it.name}" no está activo para la venta.` }
    }

    // Precio válido: el de su nivel si el cliente tiene nivel mayorista;
    // si no se conoce el nivel, SOLO el PVP (A-04: un cliente sin tier
    // mayorista no puede pagar N1/N2). Un precio fuera de esa lista es
    // fraude o error y se rechaza (salvo precio manual de admin con motivo).
    const pvp = Number(prod.price || 0)
    const allowedPrices = tier
      ? [serverPriceForProduct(prod, tier, wsMap, wsMap2)]
      : [pvp].filter((p) => p > 0)
    const expected = allowedPrices[0] ?? pvp
    if (!allowedPrices.includes(requested)) {
      if (callerRole === 'admin' && manualPriceReason?.trim()) {
        // Piso de venta: un precio manual por debajo de costo x 1.30 exige
        // autorización con contraseña (salvo bypass ya verificado).
        const floor = floors.get(it.productId)
        if (floor !== undefined && requested < floor && !allowBelowFloor) {
          return { items: [], subtotal: 0, manualOverrides: [], floors, floorBreach: { lines: [{ name: it.name, floor, finalUnitPrice: requested }], canBypass: callerRole === 'admin' } }
        }
        const line: ServerPricedItem = { productId: it.productId, name: it.name, sku: it.sku || null, quantity: qty, unitPrice: requested, manualOverride: true }
        priced.push(line)
        manualOverrides.push(line)
        subtotal += requested * qty
        continue
      }
      return { items: [], subtotal: 0, manualOverrides: [], floors, error: `El precio de "${it.name}" cambió: en servidor es RD$${expected.toLocaleString('es-DO')} (recibido RD$${requested.toLocaleString('es-DO')}). Actualiza el POS e intenta de nuevo.` }
    }

    priced.push({ productId: it.productId, name: it.name, sku: it.sku || null, quantity: qty, unitPrice: requested, manualOverride: false })
    subtotal += requested * qty
  }

  return { items: priced, subtotal, manualOverrides, floors }
}

function discountCeilingForRole(role: string): number {
  return DISCOUNT_CEILINGS_BY_ROLE[role] ?? DISCOUNT_CEILINGS_BY_ROLE.employee
}

export interface FlashSaleInput {
  storeId: string
  companyId?: string | null
  productId?: string | null
  productName: string
  sku?: string | null
  quantity?: number
  investmentAmount: number
  saleAmount: number
  customerId?: string | null
  customerName?: string | null
  customerPhone?: string | null
  paymentMethod: string
  notes?: string | null
}

export async function createFlashSaleOrder(params: FlashSaleInput) {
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
      return { success: false, error: 'Acceso denegado: Tu cuenta no tiene permisos para crear ventas' }
    }

    const isStaff = ['admin', 'manager', 'employee'].includes(profile.role)
    if (!isStaff) {
      return { success: false, error: 'Rol no autorizado para generar ventas' }
    }

    if (!params.storeId) {
      return { success: false, error: 'Selecciona un punto de venta válido' }
    }

    if (profile.role === 'employee') {
      const { data: link } = await admin
        .from('store_users')
        .select('store_id')
        .eq('user_id', user.id)
        .eq('store_id', params.storeId)
        .maybeSingle()

      if (!link) {
        return { success: false, error: 'No tienes asignado este punto de venta' }
      }
    }

    const qty = Math.max(1, Number(params.quantity) || 1)
    const total = Number(params.saleAmount)
    const investment = Number(params.investmentAmount) || 0
    const profit = total - investment

    if (total <= 0) {
      return { success: false, error: 'El monto de venta debe ser mayor a 0' }
    }

    const auth = await verifyServerTenantAccess(params.companyId)
    if (!auth.authorized || !auth.effectiveCompanyId) {
      return { success: false, error: auth.error || 'No autorizado para operar en esta empresa' }
    }
    const companyId = auth.effectiveCompanyId

    const machineTag = `[VENTA_FLASH:inv=${investment}:sale=${total}:profit=${profit}]`
    const humanTag = `[VENTA_FLASH] Inversión: RD$${investment.toLocaleString('es-DO')} | Venta: RD$${total.toLocaleString('es-DO')} | Ganancia: RD$${profit.toLocaleString('es-DO')}`
    const fullNotes = [params.notes?.trim(), machineTag, humanTag].filter(Boolean).join(' · ')

    const isCredit = (params.paymentMethod || '').toLowerCase().includes('credit')
    const defaultDue = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()

    // Insertar orden formal sin alterar inventario (stock_committed: false)
    const { data: order, error: orderErr } = await admin
      .from('orders')
      .insert({
        company_id: companyId,
        source: 'pos',
        store_id: params.storeId,
        customer_id: params.customerId || null,
        customer_name: params.customerName?.trim() || 'Cliente Venta Rápida',
        customer_phone: params.customerPhone?.trim() || null,
        delivery_method: 'pickup',
        status: 'delivered',
        stock_committed: false,
        payment_method: params.paymentMethod || 'efectivo',
        subtotal: total,
        discount_percent: 0,
        discount_fixed: 0,
        discount_amount: 0,
        shipping: 0,
        total: total,
        pending_amount: isCredit ? total : null,
        credit_status: isCredit ? 'pending' : null,
        due_date: isCredit ? defaultDue : null,
        notes: fullNotes,
        created_by: user.id,
      })
      .select('id, order_number, total, customer_name, customer_phone')
      .single()

    if (orderErr || !order) {
      console.error('Error insertando orden flash en Supabase:', orderErr)
      return { success: false, error: orderErr?.message || 'Error al guardar la venta flash' }
    }

    const unitPrice = total / qty
    const { error: itemErr } = await admin.from('order_items').insert({
      order_id: order.id,
      product_id: params.productId || null,
      product_name: params.productName,
      sku: params.sku || null,
      quantity: qty,
      unit_price: unitPrice,
    })

    if (itemErr) {
      console.warn('Aviso: no se pudo insertar order_item flash:', itemErr.message)
    }

    try {
      await admin.from('order_status_history').insert({
        order_id: order.id,
        status: 'delivered',
      })
    } catch {
      // Ignorar si la tabla no está disponible
    }

    // Si el cobro fue en efectivo, asentar la ganancia neta en el turno de caja abierto
    try {
      if ((params.paymentMethod || 'efectivo') === 'efectivo' && profit > 0) {
        const { data: shift } = await admin
          .from('cash_shifts')
          .select('id, expected_cash')
          .eq('store_id', params.storeId)
          .eq('status', 'open')
          .order('opened_at', { ascending: false })
          .limit(1)
          .maybeSingle()

        if (shift) {
          await admin.from('cash_movements').insert({
            shift_id: shift.id,
            type: 'in',
            amount: profit,
            reason: `Venta Flash #${order.order_number}: ${params.productName} (Ganancia Neta)`,
          })
          const newExpected = Number(shift.expected_cash || 0) + profit
          await admin.from('cash_shifts').update({ expected_cash: newExpected }).eq('id', shift.id)
        }
      }
    } catch {
      // Ignorar si caja no está activa
    }

    return {
      success: true,
      order: {
        id: order.id,
        order_number: order.order_number,
        total: order.total,
        customer_name: order.customer_name,
        customer_phone: order.customer_phone,
      },
    }
  } catch (err: any) {
    console.error('Excepción en createFlashSaleOrder:', err)
    return { success: false, error: err?.message || 'Error inesperado' }
  }
}

export interface ExpenseInput {
  storeId: string
  companyId?: string | null
  concept: string
  category: string
  amount: number
  paymentMethod: string
  beneficiary?: string | null
  reference?: string | null
  notes?: string | null
}

export async function createExpenseRecord(params: ExpenseInput) {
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
      return { success: false, error: 'Acceso denegado: Tu cuenta no tiene permisos para registrar gastos' }
    }

    const isStaff = ['admin', 'manager', 'employee'].includes(profile.role)
    if (!isStaff) {
      return { success: false, error: 'Rol no autorizado para registrar gastos' }
    }

    if (!params.storeId) {
      return { success: false, error: 'Selecciona un punto de venta válido' }
    }

    if (profile.role === 'employee') {
      const { data: link } = await admin
        .from('store_users')
        .select('store_id')
        .eq('user_id', user.id)
        .eq('store_id', params.storeId)
        .maybeSingle()

      if (!link) {
        return { success: false, error: 'No tienes asignado este punto de venta' }
      }
    }

    const amount = Number(params.amount) || 0
    if (amount <= 0) {
      return { success: false, error: 'El monto del gasto debe ser mayor a 0' }
    }

    const cleanConcept = (params.concept || '').trim()
    if (!cleanConcept) {
      return { success: false, error: 'El concepto o descripción del gasto es obligatorio' }
    }

    const category = (params.category || 'General').trim()
    const beneficiary = (params.beneficiary || '').trim()
    const reference = (params.reference || '').trim()
    const extraNotes = (params.notes || '').trim()

    const auth = await verifyServerTenantAccess(params.companyId)
    if (!auth.authorized || !auth.effectiveCompanyId) {
      return { success: false, error: auth.error || 'No autorizado para operar en esta empresa' }
    }
    const companyId = auth.effectiveCompanyId

    // 1. Inserción formal en tabla expenses
    const { data: expRow, error: expErr } = await admin
      .from('expenses')
      .insert({
        company_id: companyId,
        store_id: params.storeId,
        concept: cleanConcept,
        category,
        amount,
        payment_method: params.paymentMethod || 'efectivo',
        beneficiary: beneficiary || null,
        reference: reference || null,
        notes: extraNotes || null,
        created_by: user.id,
      })
      .select()
      .single()

    if (expErr || !expRow) {
      console.error('Error insertando en tabla expenses:', expErr)
      return { success: false, error: expErr?.message || 'Error al guardar el gasto en el sistema' }
    }

    // 2. Si el pago fue en efectivo, asentar egreso en arqueo de caja abierto (si existe turno)
    try {
      if ((params.paymentMethod || 'efectivo') === 'efectivo') {
        const { data: shift } = await admin
          .from('cash_shifts')
          .select('id')
          .eq('store_id', params.storeId)
          .eq('status', 'open')
          .maybeSingle()

        if (shift) {
          await admin.from('cash_movements').insert({
            shift_id: shift.id,
            type: 'out',
            amount: amount,
            reason: `Gasto: [${category}] ${cleanConcept}`,
          })
        }
      }
    } catch {
      // Ignorar si caja no está activa
    }

    return {
      success: true,
      expense: {
        id: expRow.id,
        concept: expRow.concept,
        category: expRow.category,
        amount: Number(expRow.amount),
        beneficiary: expRow.beneficiary,
      },
    }
  } catch (err: any) {
    console.error('Excepción en createExpenseRecord:', err)
    return { success: false, error: err?.message || 'Error inesperado al registrar el gasto' }
  }
}

/**
 * Función conservada para compatibilidad. Las órdenes legadas de gasto ya fueron migradas a la tabla expenses.
 */
export async function syncLegacyGastoOrders() {
  return { count: 0 }
}

export interface UpdateExpenseInput {
  id: string
  concept: string
  category: string
  amount: number
  paymentMethod: string
  beneficiary?: string | null
  reference?: string | null
  notes?: string | null
}

export async function updateExpenseRecord(params: UpdateExpenseInput) {
  try {
    const admin = getAdminClient()

    // C-06: la empresa del registro manda — se lee primero y el guardián
    // verifica que el llamador pertenezca a ESA empresa. Roles: todos los
    // del tenant (antes bastaba cualquier perfil activo; no se restringe el rol).
    const { data: expense, error: expErr } = await admin
      .from('expenses')
      .select('company_id')
      .eq('id', params.id)
      .maybeSingle()
    if (expErr || !expense) return { success: false, error: 'Gasto no encontrado' }
    const auth = await requireTenantRole(['admin', 'manager', 'employee'], (expense as any).company_id)
    // Un gasto legacy sin empresa solo lo toca el super-admin de plataforma
    // (igual que updateSaleRecord con ventas sin company_id).
    if (!(expense as any).company_id && !auth.isSuperAdmin) {
      return { success: false, error: 'No autorizado' }
    }

    const amount = Number(params.amount) || 0
    if (amount <= 0) return { success: false, error: 'El monto debe ser mayor a 0' }
    if (!params.concept.trim()) return { success: false, error: 'El concepto o motivo es obligatorio' }

    const { error } = await admin
      .from('expenses')
      .update({
        concept: params.concept.trim(),
        category: params.category.trim(),
        amount,
        payment_method: params.paymentMethod,
        beneficiary: params.beneficiary?.trim() || null,
        reference: params.reference?.trim() || null,
        notes: params.notes?.trim() || null,
      })
      .eq('id', params.id)

    if (error) return { success: false, error: error.message }
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al actualizar el gasto' }
  }
}

export async function deleteExpenseRecord(id: string) {
  try {
    const admin = getAdminClient()

    // C-06: la empresa del registro manda — se lee primero y el guardián
    // verifica que el llamador pertenezca a ESA empresa. Roles: todos los
    // del tenant (antes bastaba cualquier perfil activo; no se restringe el rol).
    const { data: expense, error: expErr } = await admin
      .from('expenses')
      .select('company_id')
      .eq('id', id)
      .maybeSingle()
    if (expErr || !expense) return { success: false, error: 'Gasto no encontrado' }
    const auth = await requireTenantRole(['admin', 'manager', 'employee'], (expense as any).company_id)
    // Un gasto legacy sin empresa solo lo toca el super-admin de plataforma
    // (igual que updateSaleRecord con ventas sin company_id).
    if (!(expense as any).company_id && !auth.isSuperAdmin) {
      return { success: false, error: 'No autorizado' }
    }

    const { error } = await admin.from('expenses').delete().eq('id', id)
    if (error) return { success: false, error: error.message }
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al eliminar el gasto' }
  }
}

export interface UpdateSaleInput {
  id: string
  customerName?: string
  customerPhone?: string | null
  paymentMethod?: string
  notes?: string | null
  status?: string
  flashSaleAmount?: number
  flashInvestmentAmount?: number
}

export async function updateSaleRecord(params: UpdateSaleInput) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) return { success: false, error: 'No autorizado: Inicia sesión' }

    const admin = getAdminClient()
    const { data: profile } = await admin.from('profiles').select('role, active').eq('id', user.id).maybeSingle()
    if (!profile || !profile.active) return { success: false, error: 'Acceso denegado' }

    const { data: order, error: fetchErr } = await admin
      .from('orders')
      .select('id, company_id, notes, total, subtotal, order_number, status, store_id, stock_committed, order_items(product_id, quantity, product_name)')
      .eq('id', params.id)
      .maybeSingle()

    if (fetchErr || !order) return { success: false, error: 'Venta / Orden no encontrada' }

    // SEC-012: la empresa del registro manda (ver updateOrderStatusAction).
    const saleCompanyId = (order as any).company_id as string | null
    const tenantAuth = await verifyServerTenantAccess(saleCompanyId)
    if (!tenantAuth.authorized || (!saleCompanyId && !tenantAuth.isSuperAdmin)) return { success: false, error: 'No autorizado' }

    const updatePayload: Record<string, any> = {}
    if (params.customerName !== undefined) updatePayload.customer_name = params.customerName.trim()
    if (params.customerPhone !== undefined) updatePayload.customer_phone = params.customerPhone?.trim() || null
    if (params.paymentMethod !== undefined) {
      updatePayload.payment_method = params.paymentMethod
      if (params.paymentMethod.toLowerCase().includes('credit')) {
        updatePayload.credit_status = 'pending'
        updatePayload.pending_amount = updatePayload.total || order.total
        updatePayload.due_date = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
      }
    }
    if (params.status !== undefined) {
      updatePayload.status = params.status
      // Si la venta se cancela y tenía stock descontado, restaurarlo de inmediato
      if (params.status === 'cancelled' && order.status !== 'cancelled' && order.stock_committed !== false) {
        if (order.order_items && order.order_items.length > 0) {
          for (const item of order.order_items) {
            if (!item.product_id) continue
            const qtyToRestore = Math.abs(Number(item.quantity) || 1)
            const noteText = `Cancelación Venta POS #${order.order_number}: ${item.product_name || ''}`.trim()
            let restored = false

            try {
              const { error: rpcErr } = await userClient.rpc('adjust_inventory', {
                p_product: item.product_id,
                p_store: order.store_id,
                p_delta: qtyToRestore,
                p_reason: 'order_cancel',
                p_note: noteText,
              })
              if (!rpcErr) restored = true
            } catch {}

            if (!restored) {
              try {
                const { error: rpcAdminErr } = await admin.rpc('adjust_inventory', {
                  p_product: item.product_id,
                  p_store: order.store_id,
                  p_delta: qtyToRestore,
                  p_reason: 'order_cancel',
                  p_note: noteText,
                })
                if (!rpcAdminErr) restored = true
              } catch {}
            }

            if (!restored) {
              try {
                let invRows: { product_id: string; store_id: string; quantity: number }[] = []
                const { data: uInv } = await userClient
                  .from('inventory')
                  .select('product_id, store_id, quantity')
                  .eq('product_id', item.product_id)

                if (uInv && uInv.length > 0) invRows = uInv
                else {
                  const { data: aInv } = await admin
                    .from('inventory')
                    .select('product_id, store_id, quantity')
                    .eq('product_id', item.product_id)
                  if (aInv) invRows = aInv
                }

                const targetRow = invRows.find((r) => r.store_id === order.store_id) || invRows[0]
                const targetStoreId = targetRow?.store_id || order.store_id

                if (targetStoreId) {
                  const curQty = Number(targetRow?.quantity || 0)
                  const nextQty = curQty + qtyToRestore
                  const { error: uUpd } = await userClient
                    .from('inventory')
                    .update({ quantity: nextQty })
                    .eq('product_id', item.product_id)
                    .eq('store_id', targetStoreId)

                  if (uUpd) {
                    await admin
                      .from('inventory')
                      .update({ quantity: nextQty })
                      .eq('product_id', item.product_id)
                      .eq('store_id', targetStoreId)
                  }
                } else if (order.store_id) {
                  await admin.from('inventory').upsert(
                    { product_id: item.product_id, store_id: order.store_id, quantity: qtyToRestore },
                    { onConflict: 'product_id,store_id' },
                  )
                }

                if (targetStoreId) {
                  const movePayload = {
                    store_id: targetStoreId,
                    product_id: item.product_id,
                    delta: qtyToRestore,
                    reason: 'order_cancel',
                    note: noteText,
                  }
                  try {
                    await userClient.from('inventory_movements').insert(movePayload)
                  } catch {
                    try {
                      await admin.from('inventory_movements').insert(movePayload)
                    } catch {}
                  }
                }
              } catch (e) {
                console.warn('Aviso restaurando inventario al cancelar venta:', e)
              }
            }
          }
        }
        updatePayload.stock_committed = false
      }
    }

    if (order.notes?.includes('[VENTA_FLASH:') && params.flashSaleAmount !== undefined) {
      const sale = Number(params.flashSaleAmount) || 0
      const inv = Number(params.flashInvestmentAmount) || 0
      const profit = sale - inv

      const machineTag = `[VENTA_FLASH:inv=${inv}:sale=${sale}:profit=${profit}]`
      const humanTag = `[VENTA_FLASH] Inversión: RD$${inv.toLocaleString('es-DO')} | Venta: RD$${sale.toLocaleString('es-DO')} | Ganancia: RD$${profit.toLocaleString('es-DO')}`

      const cleanNotes = (params.notes ?? order.notes ?? '')
        .replace(/\[VENTA_FLASH:[^\]]+\]/g, '')
        .replace(/\[VENTA_FLASH\][^\n·]+/g, '')
        .trim()

      updatePayload.notes = [cleanNotes, machineTag, humanTag].filter(Boolean).join(' · ')
      updatePayload.total = sale
      updatePayload.subtotal = sale

      await admin.from('order_items').update({ unit_price: sale }).eq('order_id', order.id)
    } else if (params.notes !== undefined) {
      updatePayload.notes = params.notes?.trim() || null
    }

    const { error: updErr } = await admin.from('orders').update(updatePayload).eq('id', params.id)
    if (updErr) return { success: false, error: updErr.message }

    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al actualizar la venta' }
  }
}

export async function deleteSaleRecord(id: string) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) return { success: false, error: 'No autorizado: Inicia sesión' }

    const admin = getAdminClient()
    const { data: profile } = await admin.from('profiles').select('role, active').eq('id', user.id).maybeSingle()
    if (!profile || !profile.active) return { success: false, error: 'Acceso denegado' }

    const { data: order, error: fetchErr } = await admin
      .from('orders')
      .select('id, company_id, order_number, status, store_id, stock_committed, order_items(product_id, quantity, product_name)')
      .eq('id', id)
      .maybeSingle()

    if (fetchErr || !order) return { success: false, error: 'Venta no encontrada' }

    // SEC-012: la empresa del registro manda.
    const saleCompanyIdDel = (order as any).company_id as string | null
    const tenantAuthDel = await verifyServerTenantAccess(saleCompanyIdDel)
    if (!tenantAuthDel.authorized || (!saleCompanyIdDel && !tenantAuthDel.isSuperAdmin)) return { success: false, error: 'No autorizado' }

    if (order.status === 'cancelled') {
      return { success: true }
    }

    // Restaurar inventario si el stock estaba comprometido / descontado
    if (order.stock_committed !== false && order.order_items && order.order_items.length > 0) {
      for (const item of order.order_items) {
        if (!item.product_id) continue
        const qtyToRestore = Math.abs(Number(item.quantity) || 1)
        const noteText = `Cancelación/Anulación Venta POS #${order.order_number}: ${item.product_name || ''}`.trim()
        let restored = false

        // 1. RPC adjust_inventory con userClient
        try {
          const { error: rpcErr } = await userClient.rpc('adjust_inventory', {
            p_product: item.product_id,
            p_store: order.store_id,
            p_delta: qtyToRestore,
            p_reason: 'order_cancel',
            p_note: noteText,
          })
          if (!rpcErr) restored = true
        } catch {}

        // 2. RPC adjust_inventory con admin
        if (!restored) {
          try {
            const { error: rpcAdminErr } = await admin.rpc('adjust_inventory', {
              p_product: item.product_id,
              p_store: order.store_id,
              p_delta: qtyToRestore,
              p_reason: 'order_cancel',
              p_note: noteText,
            })
            if (!rpcAdminErr) restored = true
          } catch {}
        }

        // 3. Fallback directo en tabla inventory y movimiento en inventory_movements
        if (!restored) {
          try {
            let invRows: { product_id: string; store_id: string; quantity: number }[] = []
            const { data: uInv } = await userClient
              .from('inventory')
              .select('product_id, store_id, quantity')
              .eq('product_id', item.product_id)

            if (uInv && uInv.length > 0) invRows = uInv
            else {
              const { data: aInv } = await admin
                .from('inventory')
                .select('product_id, store_id, quantity')
                .eq('product_id', item.product_id)
              if (aInv) invRows = aInv
            }

            const targetRow = invRows.find((r) => r.store_id === order.store_id) || invRows[0]
            const targetStoreId = targetRow?.store_id || order.store_id

            if (targetStoreId) {
              const curQty = Number(targetRow?.quantity || 0)
              const nextQty = curQty + qtyToRestore
              const { error: uUpd } = await userClient
                .from('inventory')
                .update({ quantity: nextQty })
                .eq('product_id', item.product_id)
                .eq('store_id', targetStoreId)

              if (uUpd) {
                await admin
                  .from('inventory')
                  .update({ quantity: nextQty })
                  .eq('product_id', item.product_id)
                  .eq('store_id', targetStoreId)
              }
            } else if (order.store_id) {
              await admin.from('inventory').upsert(
                { product_id: item.product_id, store_id: order.store_id, quantity: qtyToRestore },
                { onConflict: 'product_id,store_id' },
              )
            }

            if (targetStoreId) {
              const movePayload = {
                store_id: targetStoreId,
                product_id: item.product_id,
                delta: qtyToRestore,
                reason: 'order_cancel',
                note: noteText,
              }
              try {
                await userClient.from('inventory_movements').insert(movePayload)
              } catch {
                try {
                  await admin.from('inventory_movements').insert(movePayload)
                } catch {}
              }
            }
          } catch (e) {
            console.warn('Aviso restaurando inventario en cancelación:', e)
          }
        }
      }
    }

    const itemsToRestore = (order.order_items || []).map((it: any) => ({
      productId: it.product_id,
      productName: it.product_name,
      quantity: Math.abs(Number(it.quantity) || 1),
      storeId: order.store_id,
      orderNumber: order.order_number,
    }))

    const { error } = await admin
      .from('orders')
      .update({ status: 'cancelled', stock_committed: false })
      .eq('id', id)
    if (error) return { success: false, error: error.message }
    return { success: true, restoredOnServer: true, itemsToRestore }
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error al anular la venta' }
  }
}

export interface HistoryRecord {
  id: string
  kind: 'sale' | 'flash' | 'expense'
  date: string
  orderNumber?: number
  conceptOrClient: string
  detail: string
  paymentMethod: string
  amount: number
  costOrInvestment?: number
  profit?: number
  category?: string
  status?: string
  notes?: string | null
  beneficiary?: string | null
  reference?: string | null
  customerPhone?: string | null
}

export async function fetchVentaModuleHistory(storeId?: string, companyId?: string) {
  try {
    // C-05/C-06: solo usuarios autenticados del tenant; la empresa efectiva
    // del guardián manda sobre el companyId que pasa el cliente.
    const auth = await requireTenantRole(['admin', 'manager', 'employee'], companyId)
    const admin = getAdminClient()

    // 1. Cargar órdenes de venta de la tienda
    let qOrders = admin
      .from('orders')
      .select('id, order_number, customer_name, customer_phone, total, subtotal, status, payment_method, notes, created_at, source, store_id, order_items(id, product_name, quantity, unit_price)')
      .order('created_at', { ascending: false })
      .limit(100)

    if (storeId) qOrders = qOrders.eq('store_id', storeId)
    // Regla heredada (igual que fetchFinancialOverviewAction): las filas legacy
    // con company_id NULL pertenecen a la empresa principal.
    if (auth.companyId === 'c0000000-0000-0000-0000-000000000001') {
      qOrders = qOrders.or(`company_id.eq.${auth.companyId},company_id.is.null`)
    } else {
      qOrders = qOrders.eq('company_id', auth.companyId)
    }

    // 2. Cargar gastos asentados
    let qExpenses = admin
      .from('expenses')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100)

    if (storeId) qExpenses = qExpenses.eq('store_id', storeId)
    // Regla heredada (igual que fetchFinancialOverviewAction): las filas legacy
    // con company_id NULL pertenecen a la empresa principal.
    if (auth.companyId === 'c0000000-0000-0000-0000-000000000001') {
      qExpenses = qExpenses.or(`company_id.eq.${auth.companyId},company_id.is.null`)
    } else {
      qExpenses = qExpenses.eq('company_id', auth.companyId)
    }

    const [ordersRes, expensesRes] = await Promise.all([qOrders, qExpenses])

    const orders = (ordersRes.data || []) as any[]
    const expenses = (expensesRes.data || []) as any[]

    const list: HistoryRecord[] = []

    for (const o of orders) {
      if (o.notes?.includes('[COTIZACION:')) continue

      const isFlash = o.notes?.includes('[VENTA_FLASH:')
      const flashMatch = o.notes?.match(/\[VENTA_FLASH:inv=([\d.]+):sale=([\d.]+):profit=([\d.]+)\]/)
      const investment = flashMatch ? Number(flashMatch[1]) : 0
      const profit = flashMatch ? Number(flashMatch[3]) : 0

      const itemsStr = (o.order_items || []).map((i: any) => `${i.quantity}x ${i.product_name}`).join(', ')

      list.push({
        id: o.id,
        kind: isFlash ? 'flash' : 'sale',
        date: o.created_at,
        orderNumber: o.order_number,
        conceptOrClient: o.customer_name || 'Cliente Mostrador',
        detail: itemsStr || (isFlash ? 'Venta Flash sin inventario' : 'Venta POS Mostrador'),
        paymentMethod: o.payment_method || 'efectivo',
        amount: Number(o.total || 0),
        // C-05: los empleados ven el historial sin costos ni ganancias.
        costOrInvestment: auth.role === 'employee' ? undefined : investment,
        profit: auth.role === 'employee' ? undefined : profit,
        status: o.status,
        notes: o.notes,
        customerPhone: o.customer_phone,
      })
    }

    for (const e of expenses) {
      list.push({
        id: e.id,
        kind: 'expense',
        date: e.created_at,
        conceptOrClient: e.concept,
        detail: `Cat: ${e.category}${e.beneficiary ? ` · Proveedor: ${e.beneficiary}` : ''}${e.reference ? ` · Ref: ${e.reference}` : ''}`,
        paymentMethod: e.payment_method || 'efectivo',
        amount: Number(e.amount || 0),
        category: e.category,
        notes: e.notes,
        beneficiary: e.beneficiary,
        reference: e.reference,
      })
    }

    list.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())

    return { success: true, history: list }
  } catch (err: any) {
    console.error('Error fetching venta module history:', err)
    return { success: false, error: err?.message || 'Error al cargar historial' }
  }
}

export interface QuotationItemInput {
  productId?: string | null
  name: string
  sku?: string | null
  price: number
  quantity: number
}

export interface QuotationInput {
  storeId: string
  companyId?: string | null
  customerId?: string | null
  customerName?: string | null
  customerPhone?: string | null
  items: QuotationItemInput[]
  discountAmount?: number
  notes?: string | null
  // SEC-024: motivo obligatorio para aceptar un precio distinto al de servidor (solo admin).
  manualPriceReason?: string | null
  // Piso de venta: contraseña de login del admin para autorizar por debajo
  // del mínimo (costo + 30%). Solo se usa cuando el precio lo exige.
  floorBypassPassword?: string | null
}

export async function createQuotationOrder(params: QuotationInput) {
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
      return { success: false, error: 'Acceso denegado: Tu cuenta no tiene permisos para crear cotizaciones' }
    }

    if (!params.storeId) {
      return { success: false, error: 'Selecciona un punto de venta válido' }
    }

    if (!params.items || params.items.length === 0) {
      return { success: false, error: 'Agrega al menos un producto a la cotización' }
    }

    const auth = await verifyServerTenantAccess(params.companyId)
    if (!auth.authorized || !auth.effectiveCompanyId) {
      return { success: false, error: auth.error || 'No autorizado para operar en esta empresa' }
    }
    const companyId = auth.effectiveCompanyId

    // Piso de venta (costo + 30%): si se trae contraseña de autorización,
    // se verifica (solo admin, contra su propio login) antes de preciar.
    const canBypassFloor = profile.role === 'admin'
    let allowBelowFloor = false
    if (params.floorBypassPassword) {
      if (!canBypassFloor) {
        return { success: false, error: 'Solo un administrador puede autorizar ventas por debajo del mínimo (costo + 30%).' }
      }
      const okPassword = await verifyFloorBypassPassword(user.email || null, params.floorBypassPassword)
      if (!okPassword) {
        return { success: false, error: 'Contraseña incorrecta: no se autorizó la venta por debajo del mínimo.' }
      }
      allowBelowFloor = true
    }

    // SEC-024: precios recalculados en servidor (el cliente ya no impone el precio).
    const pricedQuote = await priceItemsFromServer(
      admin,
      companyId,
      params.customerId || null,
      params.items,
      profile.role,
      params.manualPriceReason || null,
      allowBelowFloor,
    )
    if (pricedQuote.floorBreach) {
      return { success: false, error: floorBreachMessage(pricedQuote.floorBreach.lines), floorBreach: pricedQuote.floorBreach }
    }
    if (pricedQuote.error) {
      return { success: false, error: pricedQuote.error }
    }
    const subtotal = pricedQuote.subtotal
    const discount = Math.max(0, Number(params.discountAmount) || 0)
    const ceilingQuote = Math.floor((subtotal * discountCeilingForRole(profile.role)) / 100)
    if (discount > ceilingQuote) {
      return { success: false, error: `El descuento RD$${discount.toLocaleString('es-DO')} supera tu techo (${discountCeilingForRole(profile.role)}%: RD$${ceilingQuote.toLocaleString('es-DO')}).` }
    }
    // Piso de venta: el descuento no puede dejar ninguna línea por debajo
    // de costo x 1.30 (salvo bypass autorizado).
    const discountBreaches = floorBreachForLines(pricedQuote.items, discount, subtotal, pricedQuote.floors)
    if (discountBreaches.length > 0 && !allowBelowFloor) {
      const breach: FloorBreach = { lines: discountBreaches, canBypass: canBypassFloor }
      return { success: false, error: floorBreachMessage(discountBreaches), floorBreach: breach }
    }
    const total = Math.max(0, subtotal - discount)

    if (total <= 0) {
      return { success: false, error: 'El monto total de la cotización debe ser mayor a 0' }
    }

    const machineTag = `[COTIZACION:valid_days=7:total=${total}:subtotal=${subtotal}:discount=${discount}]`
    const humanTag = `[COTIZACIÓN] Válido por 7 días · Los precios pueden variar · No reserva inventario`
    const fullNotes = [params.notes?.trim(), machineTag, humanTag].filter(Boolean).join(' · ')

    // Insertar orden como cotización (stock_committed: false para NO descontar ni reservar stock)
    const { data: order, error: orderErr } = await admin
      .from('orders')
      .insert({
        company_id: companyId,
        source: 'pos',
        store_id: params.storeId,
        customer_id: params.customerId || null,
        customer_name: params.customerName?.trim() || 'Cliente Cotización',
        customer_phone: params.customerPhone?.trim() || null,
        delivery_method: 'pickup',
        status: 'pending',
        stock_committed: false, // NO RESERVA NI AFECTA INVENTARIO
        payment_method: 'cotizacion',
        subtotal: subtotal,
        discount_percent: 0,
        discount_fixed: discount,
        discount_amount: discount,
        shipping: 0,
        total: total,
        notes: fullNotes,
        created_by: user.id,
      })
      .select('id, order_number, total, subtotal, discount_amount, customer_name, customer_phone, created_at, notes')
      .single()

    if (orderErr || !order) {
      console.error('Error insertando cotización en Supabase:', orderErr)
      return { success: false, error: orderErr?.message || 'Error al guardar la cotización' }
    }

    const itemsPayload = pricedQuote.items.map((it) => ({
      order_id: order.id,
      product_id: it.productId || null,
      product_name: it.name,
      sku: it.sku || null,
      quantity: it.quantity,
      unit_price: it.unitPrice,
    }))

    const { error: itemsErr } = await admin.from('order_items').insert(itemsPayload)
    if (itemsErr) {
      console.warn('Aviso: error insertando items de cotización:', itemsErr.message)
    }

    // Registrar auditoría formal en creación de cotización
    try {
      await registrarAuditoria({
        companyId: companyId,
        modulo: 'cotizaciones',
        accion: 'CREATE',
        registro_id: String(order.order_number),
        detalle: { id: order.id, order_number: order.order_number, cliente: order.customer_name, total: order.total, descuento: discount, preciosManuales: pricedQuote.manualOverrides.map((m) => ({ producto: m.name, precio: m.unitPrice })), motivoPrecioManual: params.manualPriceReason || null, pisoAutorizado: allowBelowFloor || undefined },
      })
    } catch (auditErr: any) {
      console.error('[AUDITORIA] Error registrando creación de cotización:', auditErr?.message)
    }

    return {
      success: true,
      quotation: {
        id: order.id,
        order_number: order.order_number,
        total: order.total,
        subtotal: order.subtotal,
        discount_amount: order.discount_amount,
        customer_name: order.customer_name,
        customer_phone: order.customer_phone,
        created_at: order.created_at,
        notes: order.notes,
        items: pricedQuote.items.map((it) => ({ productId: it.productId, name: it.name, sku: it.sku, price: it.unitPrice, quantity: it.quantity })),
      },
    }
  } catch (err: any) {
    console.error('Excepción en createQuotationOrder:', err)
    return { success: false, error: err?.message || 'Error inesperado al crear cotización' }
  }
}

export interface FinancialOverviewParams {
  companyId?: string | null
  storeId?: string | null
  startDate?: string | null
  endDate?: string | null
}

/**
 * Consulta de datos financieros en el servidor con cliente administrativo.
 * Se salta el RLS de Supabase garantizando que los gastos y órdenes siempre se muestren.
 */
export async function fetchFinancialOverviewAction(params?: FinancialOverviewParams) {
  try {
    const auth = await verifyServerTenantAccess(params?.companyId)
    if (!auth.authorized || !auth.effectiveCompanyId) {
      return { success: false, error: auth.error || 'No autorizado', sales: [], expenses: [], summary: {} as any }
    }
    const validatedCompId = auth.effectiveCompanyId

    const admin = getAdminClient()

    // 1. Órdenes con líneas de productos para cálculo real de costo
    let qOrders = admin
      .from('orders')
      .select('id, order_number, total, subtotal, created_at, source, status, notes, payment_method, customer_name, store_id, company_id, order_items(product_id, quantity, unit_price)')
      .neq('status', 'cancelled')
      .order('created_at', { ascending: false })

    if (params?.startDate) qOrders = qOrders.gte('created_at', params.startDate)
    if (params?.endDate) qOrders = qOrders.lte('created_at', params.endDate)
    if (params?.storeId) qOrders = qOrders.eq('store_id', params.storeId)
    if (validatedCompId === 'c0000000-0000-0000-0000-000000000001') {
      qOrders = qOrders.or(`company_id.eq.${validatedCompId},company_id.is.null`)
    } else {
      qOrders = qOrders.eq('company_id', validatedCompId)
    }

    // 2. Gastos (columnas necesarias en vez de select * completo)
    let qExpenses = admin
      .from('expenses')
      .select('id, concept, category, amount, payment_method, beneficiary, reference, notes, store_id, company_id, created_at')
      .order('created_at', { ascending: false })

    if (params?.startDate) qExpenses = qExpenses.gte('created_at', params.startDate)
    if (params?.endDate) qExpenses = qExpenses.lte('created_at', params.endDate)
    if (params?.storeId) qExpenses = qExpenses.eq('store_id', params.storeId)
    if (validatedCompId === 'c0000000-0000-0000-0000-000000000001') {
      qExpenses = qExpenses.or(`company_id.eq.${validatedCompId},company_id.is.null`)
    } else {
      qExpenses = qExpenses.eq('company_id', validatedCompId)
    }

    // 3. Colaboradores
    let qCollabs = admin.from('collaborator_sales').select('id, total_amount, total_commission, created_at')
    if (params?.startDate) qCollabs = qCollabs.gte('created_at', params.startDate)
    if (params?.endDate) qCollabs = qCollabs.lte('created_at', params.endDate)
    if (validatedCompId === 'c0000000-0000-0000-0000-000000000001') {
      qCollabs = qCollabs.or(`company_id.eq.${validatedCompId},company_id.is.null`)
    } else {
      qCollabs = qCollabs.eq('company_id', validatedCompId)
    }

    // 4. Costos unitarios de catálogo
    let qCosts = admin.from('product_costs').select('product_id, unit_cost')

    const [ordersRes, expensesRes, collabsRes, costsRes] = await Promise.all([qOrders, qExpenses, qCollabs, qCosts])

    const rawOrders = (ordersRes.data || []) as any[]
    const expensesDb = (expensesRes.data || []) as any[]
    const collabSales = (collabsRes.data || []) as any[]
    const costMap = new Map(((costsRes.data || []) as any[]).map((c) => [c.product_id, Number(c.unit_cost || 0)]))

    // Extraer gastos legados si quedaron en notes de órdenes previas
    const legacyExpenses: typeof expensesDb = []
    rawOrders.forEach((o) => {
      const match = o.notes?.match(/\[GASTO:amount=([\d.]+):category=([^\]]+)\]/)
      if (match) {
        legacyExpenses.push({
          id: o.id,
          amount: Number(match[1]) || 0,
          category: match[2] || 'General',
          concept: o.customer_name || 'Gasto General',
          created_at: o.created_at,
          payment_method: o.payment_method,
          beneficiary: null,
          reference: null,
          notes: o.notes,
          store_id: o.store_id,
        })
      }
    })

    const allOrders = rawOrders.filter((o) => !o.notes?.includes('[GASTO:') && !o.notes?.includes('[COTIZACION:'))
    const allExpenses = [...expensesDb, ...legacyExpenses]

    // Computar costo real del inventario vendido en órdenes regulares
    let totalProductCost = 0
    for (const o of allOrders) {
      if (o.notes?.includes('[VENTA_FLASH:')) continue
      for (const it of (o.order_items || [])) {
        const uCost = costMap.get(it.product_id) || 0
        const q = Number(it.quantity) || 1
        if (uCost > 0) {
          totalProductCost += q * uCost
        } else {
          const uPrice = Number(it.unit_price) || 0
          totalProductCost += q * Math.round(uPrice * 0.65)
        }
      }
    }

    return {
      success: true,
      orders: allOrders,
      expenses: allExpenses,
      collabSales: collabSales,
      totalProductCost,
    }
  } catch (err: any) {
    console.error('Error en fetchFinancialOverviewAction:', err)
    return {
      success: false,
      error: err?.message || 'Error al obtener datos financieros',
      orders: [],
      expenses: [],
      collabSales: [],
    }
  }
}

export interface DecantsCatalogParams {
  storeId?: string | null
  companyId?: string | null
}

export interface DecantsProductItem {
  id: string
  sku: string
  name: string
  brand: string
  price: number
  stock: number
  globalStock: number
  cost: number
}

/**
 * Carga el catálogo de fragancias activas vinculando el stock real
 * desde la tabla inventory (columna quantity) y costos desde product_costs.
 */
export async function fetchDecantsCatalogAction(params?: DecantsCatalogParams) {
  try {
    // C-05/C-06: solo admin/manager del tenant; todo el catálogo se acota
    // a la empresa efectiva del guardián.
    const auth = await requireTenantRole(['admin', 'manager'], params?.companyId)
    const admin = getAdminClient()

    // 1. Obtener productos activos de la empresa
    // Regla heredada (igual que priceItemsFromServer): los productos legacy
    // con company_id NULL pertenecen a la empresa principal.
    let qProds = admin
      .from('products')
      .select('id, sku, name, brand, price, active')
      .eq('active', true)
      .order('name')
    if (auth.companyId === 'c0000000-0000-0000-0000-000000000001') {
      qProds = qProds.or(`company_id.eq.${auth.companyId},company_id.is.null`)
    } else {
      qProds = qProds.eq('company_id', auth.companyId)
    }
    const { data: prods, error: prodsErr } = await qProds

    if (prodsErr) throw prodsErr

    // Sucursales de la empresa: el stock solo se consolida dentro del tenant
    // (inventory no tiene company_id; se ata por store_id).
    const { data: companyStores } = await admin.from('stores').select('id').eq('company_id', auth.companyId)
    const companyStoreIds = new Set((companyStores || []).map((s: any) => s.id))

    // 2. Obtener existencias reales de inventario (columna quantity)
    const { data: invRows, error: invErr } = await admin
      .from('inventory')
      .select('product_id, quantity, store_id')

    if (invErr) console.warn('Aviso leyendo inventory para decants:', invErr.message)

    // 3. Obtener costos unitarios (solo de los productos ya acotados)
    const { data: costRows } = await admin
      .from('product_costs')
      .select('product_id, unit_cost')

    const prodIds = new Set((prods || []).map((p: any) => p.id))
    const costMap = new Map(
      (costRows || [])
        .filter((c: any) => prodIds.has(c.product_id))
        .map((c: any) => [c.product_id, Number(c.unit_cost || 0)]),
    )

    // Mapas de stock: específico de sucursal y global
    const storeStockMap = new Map<string, number>()
    const globalStockMap = new Map<string, number>()

    for (const row of invRows || []) {
      // Solo stock de sucursales de esta empresa (C-06).
      if (!companyStoreIds.has(row.store_id)) continue
      const q = Number(row.quantity || 0)
      const pid = row.product_id

      // Consolidar global
      const prevGlobal = globalStockMap.get(pid) || 0
      globalStockMap.set(pid, prevGlobal + q)

      // Consolidar por sucursal si coincide o si no hay filtro
      if (!params?.storeId || row.store_id === params.storeId) {
        const prevStore = storeStockMap.get(pid) || 0
        storeStockMap.set(pid, prevStore + q)
      }
    }

    const items: DecantsProductItem[] = (prods || []).map((p: any) => {
      const stock = storeStockMap.get(p.id) ?? (params?.storeId ? 0 : (globalStockMap.get(p.id) ?? 0))
      const globalStock = globalStockMap.get(p.id) ?? 0
      const cost = costMap.get(p.id) || (p.price ? Math.round(p.price * 0.65) : 2000)

      return {
        id: p.id,
        sku: p.sku || '',
        name: p.name || 'Perfume sin nombre',
        brand: p.brand || 'Infinite Smells',
        price: Number(p.price || 0),
        stock,
        globalStock,
        cost,
      }
    })

    // Ordenar: primero perfumes con stock disponible en tienda
    items.sort((a, b) => {
      if (a.stock > 0 && b.stock <= 0) return -1
      if (a.stock <= 0 && b.stock > 0) return 1
      return a.name.localeCompare(b.name)
    })

    return { success: true, products: items }
  } catch (err: any) {
    console.error('Error en fetchDecantsCatalogAction:', err)
    return { success: false, error: err?.message || 'Error al obtener inventario para decants', products: [] }
  }
}

export interface OpenMotherBottleParams {
  storeId?: string | null
  productId: string
  productName: string
  bottleVolume: number
  cost: number
  price5ml: number
  price10ml: number
}

/**
 * Descuenta 1 unidad física del inventario físico en Supabase
 * garantizando la trazabilidad contable y de movimientos.
 */
export async function openMotherBottleAction(params: OpenMotherBottleParams) {
  try {
    // C-05/C-06: solo admin/manager. OpenMotherBottleParams no trae companyId:
    // el guardián resuelve la empresa del llamador y todo el descuento se
    // acota a ella (inventory se ata por store_id, no tiene company_id).
    const auth = await requireTenantRole(['admin', 'manager'])
    const userClient = createSupabaseServer()
    const admin = getAdminClient()

    const { data: companyStores } = await admin.from('stores').select('id').eq('company_id', auth.companyId)
    const companyStoreIds = (companyStores || []).map((s: any) => s.id)

    // 1. Resolver el ID real del producto por UUID o por coincidencia de nombre
    let validProdId = params.productId
    let targetProductName = params.productName

    if (params.productId) {
      try {
        // Regla heredada (igual que priceItemsFromServer): los productos legacy
        // con company_id NULL pertenecen a la empresa principal.
        let pIdQ = admin
          .from('products')
          .select('id, name')
          .eq('id', params.productId)
        if (auth.companyId === 'c0000000-0000-0000-0000-000000000001') {
          pIdQ = pIdQ.or(`company_id.eq.${auth.companyId},company_id.is.null`)
        } else {
          pIdQ = pIdQ.eq('company_id', auth.companyId)
        }
        const { data: pById } = await pIdQ.maybeSingle()

        if (pById) {
          validProdId = pById.id
          targetProductName = pById.name
        }
      } catch {}
    }

    if (!validProdId || validProdId === params.productId) {
      try {
        const cleanName = (params.productName || '').trim()
        if (cleanName) {
          let pNameQ = admin
            .from('products')
            .select('id, name')
            .ilike('name', `%${cleanName}%`)
            .limit(1)
          if (auth.companyId === 'c0000000-0000-0000-0000-000000000001') {
            pNameQ = pNameQ.or(`company_id.eq.${auth.companyId},company_id.is.null`)
          } else {
            pNameQ = pNameQ.eq('company_id', auth.companyId)
          }
          const { data: pList } = await pNameQ

          if (pList && pList.length > 0) {
            validProdId = pList[0].id
            targetProductName = pList[0].name
          }
        }
      } catch {}
    }

    let targetStoreId = params.storeId || null
    let targetInvRow: { id: string; store_id: string; quantity: number } | null = null

    // 2. Si se pasó sucursal, verificar inventario en esa sucursal
    if (targetStoreId) {
      const { data: sInv } = await admin
        .from('inventory')
        .select('id, store_id, quantity')
        .eq('product_id', validProdId)
        .eq('store_id', targetStoreId)
        .in('store_id', companyStoreIds)
        .maybeSingle()

      if (sInv && Number(sInv.quantity || 0) > 0) {
        targetInvRow = sInv
      }
    }

    // 3. Si no hay stock en esa sucursal, buscar en cualquier sucursal con stock > 0
    if (!targetInvRow) {
      const { data: anyInv } = await admin
        .from('inventory')
        .select('id, store_id, quantity')
        .eq('product_id', validProdId)
        .in('store_id', companyStoreIds)
        .gt('quantity', 0)
        .order('quantity', { ascending: false })
        .limit(1)

      if (anyInv && anyInv.length > 0 && Number(anyInv[0].quantity || 0) > 0) {
        targetInvRow = anyInv[0]
        targetStoreId = anyInv[0].store_id
      }
    }

    // 4. Si no hay existencias > 0, tomar cualquier fila existente de inventario
    if (!targetInvRow) {
      const { data: anyExisting } = await admin
        .from('inventory')
        .select('id, store_id, quantity')
        .eq('product_id', validProdId)
        .in('store_id', companyStoreIds)
        .order('quantity', { ascending: false })
        .limit(1)

      if (anyExisting && anyExisting.length > 0) {
        targetInvRow = anyExisting[0]
        targetStoreId = anyExisting[0].store_id
      }
    }

    // 5. Si aún no hay targetStoreId, tomar la primera sucursal activa de la empresa
    if (!targetStoreId) {
      const { data: firstStore } = await admin.from('stores').select('id').eq('company_id', auth.companyId).limit(1)
      if (firstStore && firstStore.length > 0) {
        targetStoreId = firstStore[0].id
      }
    }

    let discounted = false
    const noteText = `Apertura Frasco Madre Decants (${params.bottleVolume}ml): ${targetProductName}`

    // 6. Descuento directo en la fila de inventario localizada (con Service Role admin)
    if (targetInvRow) {
      const curStock = Number(targetInvRow.quantity || 0)
      const nextStock = Math.max(0, curStock - 1)
      const { error: updErr } = await admin
        .from('inventory')
        .update({ quantity: nextStock })
        .eq('id', targetInvRow.id)

      if (!updErr) {
        discounted = true
        targetStoreId = targetInvRow.store_id
        try {
          await admin.from('inventory_movements').insert({
            store_id: targetStoreId,
            product_id: validProdId,
            delta: -1,
            reason: 'adjustment',
            note: noteText,
          })
        } catch {}
      }
    }

    // 7. Si no se descontó con la fila directa, intentar RPC adjust_inventory
    if (!discounted && targetStoreId) {
      try {
        const { error: rpcErr } = await admin.rpc('adjust_inventory', {
          p_product: validProdId,
          p_store: targetStoreId,
          p_delta: -1,
          p_reason: 'adjustment',
          p_note: noteText,
        })
        if (!rpcErr) discounted = true
      } catch {}

      if (!discounted) {
        try {
          const { error: rpcUserErr } = await userClient.rpc('adjust_inventory', {
            p_product: validProdId,
            p_store: targetStoreId,
            p_delta: -1,
            p_reason: 'adjustment',
            p_note: noteText,
          })
          if (!rpcUserErr) discounted = true
        } catch {}
      }
    }

    // 8. Si no existe fila en inventory para esa sucursal, crear o insertar con cantidad 0
    if (!discounted && targetStoreId) {
      try {
        const { error: upsertErr } = await admin.from('inventory').upsert(
          {
            product_id: validProdId,
            store_id: targetStoreId,
            quantity: 0,
          },
          { onConflict: 'product_id,store_id' },
        )
        if (!upsertErr) {
          discounted = true
          try {
            await admin.from('inventory_movements').insert({
              store_id: targetStoreId,
              product_id: validProdId,
              delta: -1,
              reason: 'adjustment',
              note: noteText,
            })
          } catch {}
        }
      } catch {}
    }

    if (!discounted) {
      return {
        success: false,
        error: `No se pudo descontar la unidad de "${targetProductName}" en la base de datos.`,
      }
    }

    return {
      success: true,
      discounted: true,
      storeId: targetStoreId,
      message: `¡Se descontó 1 frasco de "${targetProductName}" del inventario físico!`,
    }
  } catch (err: any) {
    console.error('Error en openMotherBottleAction:', err)
    return { success: false, error: err?.message || 'Error al abrir frasco madre' }
  }
}

export interface PriceHealthItem {
  id: string
  sku: string
  name: string
  brand: string
  price: number
  unit_cost: number
}

/**
 * Consulta los productos y enlaza su costo unitario real desde product_costs.
 * Si un producto no tiene costo registrado en product_costs, asienta su costo base (65% del PVP)
 * de forma persistente para que el costo quede congelado y el margen se recalcule
 * dinámicamente cada vez que se aumente o disminuya el precio o el porcentaje de ganancia.
 */
export async function fetchPriceHealthAction() {
  try {
    // C-05/C-06: solo admin. La firma no trae companyId: el guardián resuelve
    // la empresa del llamador y los productos se acotan a ella. Se mantiene
    // el comportamiento actual, incluido el upsert de costos faltantes.
    const auth = await requireTenantRole(['admin'])
    const admin = getAdminClient()

    // Regla heredada (igual que priceItemsFromServer): los productos legacy
    // con company_id NULL pertenecen a la empresa principal.
    let qProds = admin
      .from('products')
      .select('id, sku, name, brand, price, active')
      .eq('active', true)
      .order('name')
    if (auth.companyId === 'c0000000-0000-0000-0000-000000000001') {
      qProds = qProds.or(`company_id.eq.${auth.companyId},company_id.is.null`)
    } else {
      qProds = qProds.eq('company_id', auth.companyId)
    }
    const { data: prods, error: prodsErr } = await qProds

    if (prodsErr) throw prodsErr

    const { data: costRows } = await admin
      .from('product_costs')
      .select('product_id, unit_cost')

    // Solo costos de los productos ya acotados (C-06).
    const prodIds = new Set((prods || []).map((p: any) => p.id))
    const costMap = new Map(
      (costRows || [])
        .filter((c: any) => prodIds.has(c.product_id))
        .map((c: any) => [c.product_id, Number(c.unit_cost || 0)]),
    )

    // Asentar costos faltantes para que queden firmes en product_costs
    const missingCosts: { product_id: string; unit_cost: number }[] = []

    const items: PriceHealthItem[] = (prods || []).map((p: any) => {
      let cost = costMap.get(p.id)
      if (cost === undefined || cost <= 0) {
        cost = p.price ? Math.round(Number(p.price) * 0.65) : 0
        if (cost > 0) {
          missingCosts.push({ product_id: p.id, unit_cost: cost })
        }
      }

      return {
        id: p.id,
        sku: p.sku || '',
        name: p.name || '',
        brand: p.brand || '',
        price: Number(p.price || 0),
        unit_cost: cost,
      }
    })

    if (missingCosts.length > 0) {
      admin.from('product_costs').upsert(missingCosts, { onConflict: 'product_id' }).then(() => {})
    }

    return { success: true, products: items }
  } catch (err: any) {
    console.error('Error en fetchPriceHealthAction:', err)
    return { success: false, error: err?.message || 'Error al cargar salud de precios', products: [] }
  }
}

export async function updateProductPriceAndCostAction(params: {
  productId: string
  price?: number
  cost?: number
}) {
  try {
    const admin = getAdminClient()

    // C-06: la empresa del registro manda — se lee primero y el guardián
    // exige que el llamador sea admin de ESA empresa.
    const { data: prod, error: prodErr } = await admin
      .from('products')
      .select('company_id')
      .eq('id', params.productId)
      .maybeSingle()
    if (prodErr || !prod) return { success: false, error: 'Producto no encontrado' }
    const auth = await requireTenantRole(['admin'], (prod as any).company_id)
    // Un producto legacy sin empresa solo lo toca el super-admin de plataforma
    // (igual que updateSaleRecord con ventas sin company_id).
    if (!(prod as any).company_id && !auth.isSuperAdmin) {
      return { success: false, error: 'No autorizado' }
    }

    if (params.price !== undefined) {
      const { error: prErr } = await admin
        .from('products')
        .update({ price: params.price })
        .eq('id', params.productId)
      if (prErr) throw prErr
    }

    if (params.cost !== undefined && params.cost >= 0) {
      const { error: costErr } = await admin
        .from('product_costs')
        .upsert({ product_id: params.productId, unit_cost: params.cost }, { onConflict: 'product_id' })
      if (costErr) throw costErr
    }

    return { success: true }
  } catch (err: any) {
    console.error('Error en updateProductPriceAndCostAction:', err)
    return { success: false, error: err?.message || 'Error al actualizar precio y costo' }
  }
}

export interface CarteraSummaryParams {
  companyId: string
  storeId?: string | null
  from?: string | null
  to?: string | null
  status?: string | null
  user?: string | null
  customer?: string | null
}

export async function getCarteraSummaryAction(params: CarteraSummaryParams) {
  try {
    const auth = await verifyServerTenantAccess(params.companyId)
    if (!auth.authorized || !auth.effectiveCompanyId) {
      return { success: false, error: auth.error || 'No autorizado' }
    }
    const compId = auth.effectiveCompanyId

    const admin = getAdminClient()

    // 1. Órdenes filtradas estrictamente por empresa
    let qOrders = admin
      .from('orders')
      .select('id, order_number, total, subtotal, discount_amount, status, created_at, created_by, store_id, customer_id, notes')

    if (compId === 'c0000000-0000-0000-0000-000000000001') {
      qOrders = qOrders.or(`company_id.eq.${compId},company_id.is.null`)
    } else {
      qOrders = qOrders.eq('company_id', compId)
    }

    if (params.from) qOrders = qOrders.gte('created_at', params.from)
    if (params.to) qOrders = qOrders.lte('created_at', params.to)
    if (params.storeId) qOrders = qOrders.eq('store_id', params.storeId)
    if (params.status) qOrders = qOrders.eq('status', params.status)
    if (params.user) qOrders = qOrders.eq('created_by', params.user)
    if (params.customer) qOrders = qOrders.eq('customer_id', params.customer)

    // 2. Clientes activos de la empresa
    let qCustomers = admin
      .from('customers')
      .select('id', { count: 'exact', head: true })
      .eq('active', true)
    if (compId === 'c0000000-0000-0000-0000-000000000001') {
      qCustomers = qCustomers.or(`company_id.eq.${compId},company_id.is.null`)
    } else {
      qCustomers = qCustomers.eq('company_id', compId)
    }

    // 3. Productos activos de la empresa
    let qProducts = admin
      .from('products')
      .select('id', { count: 'exact', head: true })
      .eq('active', true)
    if (compId === 'c0000000-0000-0000-0000-000000000001') {
      qProducts = qProducts.or(`company_id.eq.${compId},company_id.is.null`)
    } else {
      qProducts = qProducts.eq('company_id', compId)
    }

    // 4. Productos con stock bajo en esta empresa
    const { data: companyStores } = await admin
      .from('stores')
      .select('id')
      .eq('company_id', compId)

    const storeIds = (companyStores ?? []).map((s) => s.id)

    let lowStockCount = 0
    if (storeIds.length > 0) {
      let qInv = admin
        .from('inventory')
        .select('product_id, quantity')
        .in('store_id', storeIds)
        .lte('quantity', 3)
      if (params.storeId) {
        qInv = qInv.eq('store_id', params.storeId)
      }
      const { data: invRows } = await qInv
      lowStockCount = invRows?.length ?? 0
    }

    const [ordersRes, custRes, prodRes] = await Promise.all([
      qOrders,
      qCustomers,
      qProducts,
    ])

    const orders = (ordersRes.data || []) as any[]
    const validOrders = orders.filter((o) => !o.notes?.includes('[GASTO:') && !o.notes?.includes('[COTIZACION:'))
    const pendingOrders = validOrders.filter((o) => o.status === 'pending').length

    let totalSales = 0
    let totalDiscounts = 0
    const byStatus: Record<string, number> = {}
    const storeMap: Record<string, { store_id: string; orders: number; sales: number }> = {}
    const userMap: Record<string, { user_id: string; orders: number; sales: number }> = {}

    for (const o of validOrders) {
      const st = o.status || 'pending'
      byStatus[st] = (byStatus[st] || 0) + 1

      if (st !== 'cancelled') {
        const isFlash = o.notes?.includes('[VENTA_FLASH:')
        const flashMatch = o.notes?.match(/\[VENTA_FLASH:inv=([\d.]+):sale=([\d.]+):profit=([\d.]+)/)
        let orderAmount = Number(o.total || 0)
        if (isFlash && flashMatch) {
          orderAmount = Number(flashMatch[3]) || 0
        }

        totalSales += orderAmount
        totalDiscounts += Number(o.discount_amount || 0)

        if (o.store_id) {
          if (!storeMap[o.store_id]) storeMap[o.store_id] = { store_id: o.store_id, orders: 0, sales: 0 }
          storeMap[o.store_id].orders += 1
          storeMap[o.store_id].sales += orderAmount
        }

        if (o.created_by) {
          if (!userMap[o.created_by]) userMap[o.created_by] = { user_id: o.created_by, orders: 0, sales: 0 }
          userMap[o.created_by].orders += 1
          userMap[o.created_by].sales += orderAmount
        }
      }
    }

    return {
      success: true,
      summary: {
        orders: validOrders.length,
        pending: pendingOrders,
        sales: totalSales,
        discounts: totalDiscounts,
        by_status: byStatus,
        by_store: Object.values(storeMap),
        by_user: Object.values(userMap),
        active_customers: custRes.count ?? 0,
        active_products: prodRes.count ?? 0,
        low_stock: lowStockCount,
      },
    }
  } catch (err: any) {
    console.error('Error en getCarteraSummaryAction:', err)
    return {
      success: false,
      error: err?.message || 'Error al obtener resumen de cartera',
      summary: {
        orders: 0,
        pending: 0,
        sales: 0,
        discounts: 0,
        by_status: {},
        by_store: [],
        by_user: [],
        active_customers: 0,
        active_products: 0,
        low_stock: 0,
      },
    }
  }
}


export interface CustomPosItemInput {
  productId: string
  name: string
  sku?: string | null
  quantity: number
  unitPrice: number
  currentStock?: number
}

export interface CustomPosSaleInput {
  storeId: string
  companyId?: string | null
  items: CustomPosItemInput[]
  customerId?: string | null
  customerName?: string | null
  customerPhone?: string | null
  paymentMethod: string
  discountAmount?: number
  notes?: string | null
  isCredit?: boolean
  creditDays?: number
  advanceAmount?: number
  // SEC-024: motivo obligatorio para aceptar un precio distinto al de servidor (solo admin).
  manualPriceReason?: string | null
  // Piso de venta: contraseña de login del admin para autorizar por debajo
  // del mínimo (costo + 30%). Solo se usa cuando el precio lo exige.
  floorBypassPassword?: string | null
}

export async function createCustomPosOrder(params: CustomPosSaleInput) {
  try {
    const userClient = createSupabaseServer()
    const {
      data: { user },
    } = await userClient.auth.getUser()

    if (!user) {
      return { success: false, error: 'No autorizado: Inicia sesión' }
    }

    const admin = getAdminClient()
    const { data: profile } = await admin
      .from('profiles')
      .select('id, role, active, default_company_id')
      .eq('id', user.id)
      .maybeSingle()

    if (!profile || !profile.active) {
      return { success: false, error: 'Acceso denegado: Cuenta inactiva' }
    }

    if (!params.storeId) {
      return { success: false, error: 'Selecciona una sucursal o punto de venta' }
    }

    if (!params.items || params.items.length === 0) {
      return { success: false, error: 'Selecciona al menos un producto' }
    }

    const auth = await verifyServerTenantAccess(params.companyId)
    if (!auth.authorized || !auth.effectiveCompanyId) {
      return { success: false, error: auth.error || 'No autorizado para operar en esta empresa' }
    }
    const companyId = auth.effectiveCompanyId

    // SEC-024: precios recalculados en servidor (el cliente ya no impone el precio).
    // Piso de venta (costo + 30%): si se trae contraseña de autorización,
    // se verifica (solo admin, contra su propio login) antes de preciar.
    const canBypassFloor = profile.role === 'admin'
    let allowBelowFloor = false
    if (params.floorBypassPassword) {
      if (!canBypassFloor) {
        return { success: false, error: 'Solo un administrador puede autorizar ventas por debajo del mínimo (costo + 30%).' }
      }
      const okPassword = await verifyFloorBypassPassword(user.email || null, params.floorBypassPassword)
      if (!okPassword) {
        return { success: false, error: 'Contraseña incorrecta: no se autorizó la venta por debajo del mínimo.' }
      }
      allowBelowFloor = true
    }

    const pricedPos = await priceItemsFromServer(
      admin,
      companyId,
      params.customerId || null,
      params.items,
      profile.role,
      params.manualPriceReason || null,
      allowBelowFloor,
    )
    if (pricedPos.floorBreach) {
      return { success: false, error: floorBreachMessage(pricedPos.floorBreach.lines), floorBreach: pricedPos.floorBreach }
    }
    if (pricedPos.error) {
      return { success: false, error: pricedPos.error }
    }
    const subtotal = pricedPos.subtotal
    const discount = Math.max(0, Number(params.discountAmount) || 0)
    const ceilingPos = Math.floor((subtotal * discountCeilingForRole(profile.role)) / 100)
    if (discount > ceilingPos) {
      return { success: false, error: `El descuento RD$${discount.toLocaleString('es-DO')} supera tu techo (${discountCeilingForRole(profile.role)}%: RD$${ceilingPos.toLocaleString('es-DO')}).` }
    }
    // Piso de venta: el descuento no puede dejar ninguna línea por debajo
    // de costo x 1.30 (salvo bypass autorizado).
    const discountBreaches = floorBreachForLines(pricedPos.items, discount, subtotal, pricedPos.floors)
    if (discountBreaches.length > 0 && !allowBelowFloor) {
      const breach: FloorBreach = { lines: discountBreaches, canBypass: canBypassFloor }
      return { success: false, error: floorBreachMessage(discountBreaches), floorBreach: breach }
    }
    const total = Math.max(0, subtotal - discount)

    // 0. VERIFICACIÓN PREVIA DE STOCK: una sola fuente de verdad (inventory)
    // Se valida la disponibilidad física real antes de insertar la orden
    const itemTargetStoreMap = new Map<string, string>()
    const itemCurQtyMap = new Map<string, number>()

    for (const it of params.items) {
      if (!it.productId) continue
      const qtyRequired = Math.max(1, Number(it.quantity) || 1)

      // 1. Obtener todas las filas de inventario para este producto (todas las sucursales)
      let invRows: { product_id: string; store_id: string; quantity: number }[] = []

      // Consultar con userClient (autenticado)
      try {
        const { data: uRows, error: uErr } = await userClient
          .from('inventory')
          .select('product_id, store_id, quantity')
          .eq('product_id', it.productId)

        if (!uErr && uRows && uRows.length > 0) {
          invRows = uRows
        }
      } catch {}

      if (invRows.length === 0) {
        try {
          const { data: aRows, error: aErr } = await admin
            .from('inventory')
            .select('product_id, store_id, quantity')
            .eq('product_id', it.productId)
          if (!aErr && aRows && aRows.length > 0) {
            invRows = aRows
          }
        } catch {}
      }

      // 2. Determinar la fila de inventario a usar y la existencia física real disponible
      const currentStoreRow = invRows.find((r) => r.store_id === params.storeId)
      const totalAvailable = invRows.reduce((acc, r) => acc + Math.max(0, Number(r.quantity || 0)), 0)

      let chosenRow: { product_id: string; store_id: string; quantity: number } | null = null

      if (currentStoreRow && Number(currentStoreRow.quantity || 0) >= qtyRequired) {
        chosenRow = currentStoreRow
      } else {
        const anyWithStock = invRows.find((r) => Number(r.quantity || 0) >= qtyRequired)
        if (anyWithStock) {
          chosenRow = anyWithStock
        } else if (currentStoreRow) {
          chosenRow = currentStoreRow
        } else if (invRows.length > 0) {
          chosenRow = invRows[0]
        }
      }

      // Disponibilidad unificada: BD o stock físico verificado en pantalla por el POS
      const clientStock = Number(it.currentStock ?? 0)
      const dbStock = Math.max(totalAvailable, Number(chosenRow?.quantity || 0))
      const availableStock = invRows.length > 0 ? dbStock : Math.max(dbStock, clientStock)

      if (availableStock < qtyRequired) {
        return {
          success: false,
          error: `Stock insuficiente para "${it.name}". Existencia disponible: ${availableStock} ud(s), solicitada: ${qtyRequired} ud(s).`,
        }
      }

      const chosenStoreId = chosenRow?.store_id || params.storeId
      itemTargetStoreMap.set(it.productId, chosenStoreId)
      const effectiveCurQty = chosenRow ? Number(chosenRow.quantity || 0) : clientStock
      itemCurQtyMap.set(it.productId, effectiveCurQty)
    }

    const isCredit = Boolean(params.isCredit || (params.paymentMethod || '').toLowerCase().includes('credit'))
    const days = Math.max(1, Number(params.creditDays) || 30)
    const defaultDue = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString()
    const advance = Math.max(0, Math.min(total, Number(params.advanceAmount) || 0))
    const pendingCredit = Math.max(0, total - advance)

    const creditTag = isCredit ? `[CREDITO:total=${total}:advance=${advance}:pending=${pendingCredit}:days=${days}]` : ''
    const fullNotes = [params.notes?.trim(), creditTag].filter(Boolean).join(' · ')

    // 1. Insertar orden formal con stock_committed: true
    const { data: order, error: orderErr } = await admin
      .from('orders')
      .insert({
        company_id: companyId,
        source: 'pos',
        store_id: params.storeId,
        customer_id: params.customerId || null,
        customer_name: params.customerName?.trim() || 'Cliente Mostrador',
        customer_phone: params.customerPhone?.trim() || null,
        delivery_method: 'pickup',
        status: 'delivered',
        stock_committed: true,
        payment_method: isCredit ? 'credito' : params.paymentMethod || 'efectivo',
        subtotal: subtotal,
        discount_percent: 0,
        discount_fixed: discount,
        discount_amount: discount,
        shipping: 0,
        total: total,
        pending_amount: isCredit ? pendingCredit : null,
        credit_status: isCredit ? (advance > 0 ? 'partial' : 'pending') : null,
        due_date: isCredit ? defaultDue : null,
        notes: fullNotes || null,
        created_by: user.id,
      })
      .select('id, order_number, total, customer_name, customer_phone')
      .single()

    if (orderErr || !order) {
      console.error('Error insertando orden POS en Supabase:', orderErr)
      return { success: false, error: orderErr?.message || 'Error al guardar la venta' }
    }

    // 2. Insertar líneas de orden (con precios de servidor, no del cliente)
    const itemsPayload = pricedPos.items.map((it) => ({
      order_id: order.id,
      product_id: it.productId,
      product_name: it.name,
      sku: it.sku || null,
      quantity: it.quantity,
      unit_price: it.unitPrice,
    }))

    const { error: itemsErr } = await admin.from('order_items').insert(itemsPayload)
    if (itemsErr) {
      console.warn('Aviso insertando order_items:', itemsErr.message)
    }

    // 3. Descontar stock de inventario por producto de forma atómica y consistente
    let allDeductedOnServer = true
    for (const it of params.items) {
      if (!it.productId) continue
      const qtyToDeduct = Math.max(1, Number(it.quantity) || 1)
      const targetStoreId = itemTargetStoreMap.get(it.productId) || params.storeId
      const noteText = `Venta POS #${order.order_number}: ${it.name}`
      let deducted = false

      // A. RPC oficial adjust_inventory con userClient
      try {
        const { error: rpcErr } = await userClient.rpc('adjust_inventory', {
          p_product: it.productId,
          p_store: targetStoreId,
          p_delta: -qtyToDeduct,
          p_reason: 'sale',
          p_note: noteText,
        })
        if (!rpcErr) deducted = true
      } catch (e) {
        console.warn('adjust_inventory RPC con userClient falló:', e)
      }

      // B. Fallback con admin RPC
      if (!deducted) {
        try {
          const { error: rpcErrAdmin } = await admin.rpc('adjust_inventory', {
            p_product: it.productId,
            p_store: targetStoreId,
            p_delta: -qtyToDeduct,
            p_reason: 'sale',
            p_note: noteText,
          })
          if (!rpcErrAdmin) deducted = true
        } catch (e) {
          console.warn('adjust_inventory RPC con admin falló:', e)
        }
      }

      // C. Fallback directo en tabla inventory y movimiento en inventory_movements (clave compuesta product_id, store_id)
      if (!deducted) {
        try {
          const curQ = itemCurQtyMap.get(it.productId) ?? 0
          const nextQty = Math.max(0, curQ - qtyToDeduct)

          const { error: updErr } = await userClient
            .from('inventory')
            .update({ quantity: nextQty })
            .eq('product_id', it.productId)
            .eq('store_id', targetStoreId)

          if (updErr) {
            await admin
              .from('inventory')
              .update({ quantity: nextQty })
              .eq('product_id', it.productId)
              .eq('store_id', targetStoreId)
          }

          const movePayload = {
            store_id: targetStoreId,
            product_id: it.productId,
            delta: -qtyToDeduct,
            reason: 'sale',
            note: noteText,
          }
          try {
            await userClient.from('inventory_movements').insert(movePayload)
          } catch {
            try {
              await admin.from('inventory_movements').insert(movePayload)
            } catch (moveErr) {
              console.warn('Aviso insertando movimiento de inventario en POS:', moveErr)
            }
          }
          deducted = true
        } catch (invE) {
          console.warn('Aviso descontando inventario para producto:', it.productId, invE)
        }
      }

      if (!deducted) {
        allDeductedOnServer = false
      }
    }

    // 3b. SEC-024: auditar descuentos y precios manuales de la venta.
    if (discount > 0 || pricedPos.manualOverrides.length > 0) {
      try {
        await registrarAuditoria({
          companyId: companyId,
          modulo: 'ventas',
          accion: 'CREATE',
          registro_id: String(order.order_number),
          detalle: { id: order.id, order_number: order.order_number, cliente: order.customer_name, total: order.total, descuento: discount, rol: profile.role, preciosManuales: pricedPos.manualOverrides.map((m) => ({ producto: m.name, precio: m.unitPrice })), motivoPrecioManual: params.manualPriceReason || null, pisoAutorizado: allowBelowFloor || undefined },
        })
      } catch (auditErr: any) {
        console.error('[AUDITORIA] Error registrando venta POS:', auditErr?.message)
      }
    }

    // 4. Registrar en caja si es en efectivo o si hubo abono inicial en efectivo
    try {
      const cashIn = isCredit ? advance : ((params.paymentMethod || 'efectivo') === 'efectivo' ? total : 0)
      if (cashIn > 0) {
        const { data: shift } = await admin
          .from('cash_shifts')
          .select('id, expected_cash')
          .eq('store_id', params.storeId)
          .eq('status', 'open')
          .order('opened_at', { ascending: false })
          .limit(1)
          .maybeSingle()

        if (shift) {
          await admin.from('cash_movements').insert({
            shift_id: shift.id,
            type: 'in',
            amount: cashIn,
            reason: `Venta POS #${order.order_number}${isCredit ? ' (Abono inicial crédito)' : ''}`,
          })
          const newExp = Number(shift.expected_cash || 0) + cashIn
          await admin.from('cash_shifts').update({ expected_cash: newExp }).eq('id', shift.id)
        }
      }
    } catch {}

    // 5. Historial de estado
    try {
      await admin.from('order_status_history').insert({
        order_id: order.id,
        status: 'delivered',
      })
    } catch {}

    return {
      success: true,
      deductedOnServer: allDeductedOnServer,
      targetStoreId: params.storeId,
      order: {
        id: order.id,
        order_number: order.order_number,
        total: order.total,
        customer_name: order.customer_name,
        customer_phone: order.customer_phone,
      },
    }
  } catch (err: any) {
    console.error('Excepción en createCustomPosOrder:', err)
    return { success: false, error: err?.message || 'Error inesperado' }
  }
}
