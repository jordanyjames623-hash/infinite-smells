import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/supabase/admin'
import { verifyServerTenantAccess, companyScopeOr } from '@/lib/serverAuth'

export const dynamic = 'force-dynamic'

// 1. Declaración de herramientas para Function Calling en Gemini
const TOOL_DEFINITIONS = [
  {
    name: 'getSalesSummary',
    description: 'Obtiene el resumen de ventas (total facturado en RD$, cantidad de pedidos y ticket promedio) para un período dado.',
    parameters: {
      type: 'OBJECT',
      properties: {
        periodo: {
          type: 'STRING',
          enum: ['hoy', 'semana', 'mes'],
          description: 'Período a consultar: hoy, semana (últimos 7 días) o mes (últimos 30 días).',
        },
      },
      required: ['periodo'],
    },
  },
  {
    name: 'getLowStock',
    description: 'Consulta los productos con existencia o stock más bajo o agotados.',
    parameters: {
      type: 'OBJECT',
      properties: {
        limit: {
          type: 'INTEGER',
          description: 'Cantidad máxima de productos a listar (por defecto 10).',
        },
      },
    },
  },
  {
    name: 'getTopProducts',
    description: 'Obtiene los productos más vendidos en un período determinado.',
    parameters: {
      type: 'OBJECT',
      properties: {
        periodo: {
          type: 'STRING',
          enum: ['hoy', 'semana', 'mes'],
          description: 'Período a evaluar.',
        },
        limit: {
          type: 'INTEGER',
          description: 'Cantidad de productos más vendidos a retornar (por defecto 5).',
        },
      },
      required: ['periodo'],
    },
  },
  {
    name: 'getCustomerInfo',
    description: 'Busca el perfil y los últimos pedidos de un cliente por su nombre o teléfono.',
    parameters: {
      type: 'OBJECT',
      properties: {
        phone: {
          type: 'STRING',
          description: 'Teléfono o celular del cliente a buscar.',
        },
        name: {
          type: 'STRING',
          description: 'Nombre o parte del nombre del cliente.',
        },
      },
    },
  },
  {
    name: 'getPendingCredits',
    description: 'Obtiene la lista de clientes con créditos y deudas pendientes de cobro y los montos totales.',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
]

// 2. Implementaciones con Supabase (getAdminClient)
async function executeGetSalesSummary(companyId?: string | null, periodo = 'hoy') {
  const admin = getAdminClient()
  const now = new Date()
  let startDate: Date

  if (periodo === 'hoy') {
    startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0)
  } else if (periodo === 'semana') {
    startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
  } else {
    // mes
    startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
  }

  if (!companyId) {
    return { error: 'No se pudo resolver la empresa.' }
  }

  let query = admin
    .from('orders')
    .select('id, total, status, created_at')
    .gte('created_at', startDate.toISOString())
    .neq('status', 'cancelled')

  const scope = companyScopeOr(companyId)
  if (scope) {
    query = query.or(scope)
  } else {
    query = query.eq('company_id', companyId)
  }

  const { data: orders, error } = await query

  if (error) {
    return { error: error.message }
  }

  const validOrders = orders ?? []
  const total_ventas = validOrders.reduce((sum, o) => sum + Number(o.total || 0), 0)
  const num_pedidos = validOrders.length
  const ticket_promedio = num_pedidos > 0 ? Math.round(total_ventas / num_pedidos) : 0

  return {
    periodo,
    total_ventas_rd: total_ventas,
    num_pedidos,
    ticket_promedio_rd: ticket_promedio,
  }
}

async function executeGetLowStock(companyId?: string | null, limit = 10) {
  const admin = getAdminClient()

  if (!companyId) {
    return { error: 'No se pudo resolver la empresa.' }
  }

  let prodsQuery = admin.from('products').select('id, name, sku, price, active').eq('active', true)
  const prodsScope = companyScopeOr(companyId)
  if (prodsScope) {
    prodsQuery = prodsQuery.or(prodsScope)
  } else {
    prodsQuery = prodsQuery.eq('company_id', companyId)
  }

  // A-05: inventory no tiene company_id (clave por product_id + store_id);
  // se acota por las sucursales de la empresa (mismo patrón que data.ts).
  const storesScope = companyScopeOr(companyId)
  let storesQuery = admin.from('stores').select('id')
  storesQuery = storesScope ? storesQuery.or(storesScope) : storesQuery.eq('company_id', companyId)
  const { data: companyStores } = await storesQuery

  const storeIds = (companyStores ?? []).map((s) => s.id)

  let invRows: Array<{ product_id: string; quantity: number | null }> = []
  if (storeIds.length > 0) {
    const { data } = await admin
      .from('inventory')
      .select('product_id, quantity')
      .in('store_id', storeIds)
    invRows = data ?? []
  }

  const prodsRes = await prodsQuery
  if (prodsRes.error) return { error: prodsRes.error.message }

  const stockMap = new Map<string, number>()
  for (const inv of invRows) {
    const cur = stockMap.get(inv.product_id) ?? 0
    stockMap.set(inv.product_id, cur + Number(inv.quantity || 0))
  }

  const list = (prodsRes.data ?? []).map((p) => ({
    name: p.name,
    sku: p.sku,
    stock: stockMap.get(p.id) ?? 0,
    price_rd: Number(p.price || 0),
  }))

  list.sort((a, b) => a.stock - b.stock)

  return {
    productos_bajo_stock: list.slice(0, Math.max(1, limit)),
  }
}

async function executeGetTopProducts(companyId?: string | null, periodo = 'semana', limit = 5) {
  const admin = getAdminClient()
  const now = new Date()
  let startDate: Date

  if (periodo === 'hoy') {
    startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0)
  } else if (periodo === 'semana') {
    startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
  } else {
    startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
  }

  if (!companyId) {
    return { error: 'No se pudo resolver la empresa.' }
  }

  let ordersQuery = admin
    .from('orders')
    .select('id, created_at, status')
    .gte('created_at', startDate.toISOString())
    .neq('status', 'cancelled')

  const scope = companyScopeOr(companyId)
  if (scope) {
    ordersQuery = ordersQuery.or(scope)
  } else {
    ordersQuery = ordersQuery.eq('company_id', companyId)
  }

  const { data: orders, error: ordersErr } = await ordersQuery
  if (ordersErr) return { error: ordersErr.message }

  const orderIds = (orders ?? []).map((o) => o.id)
  if (orderIds.length === 0) {
    return { periodo, top_productos: [] }
  }

  const { data: items, error: itemsErr } = await admin
    .from('order_items')
    .select('product_name, quantity, unit_price')
    .in('order_id', orderIds)

  if (itemsErr) return { error: itemsErr.message }

  const aggregates = new Map<string, { quantity: number; total_amount: number }>()

  for (const item of items ?? []) {
    const name = item.product_name || 'Sin nombre'
    const cur = aggregates.get(name) ?? { quantity: 0, total_amount: 0 }
    cur.quantity += Number(item.quantity || 1)
    cur.total_amount += Number(item.quantity || 1) * Number(item.unit_price || 0)
    aggregates.set(name, cur)
  }

  const sorted = Array.from(aggregates.entries())
    .map(([name, data]) => ({
      name,
      unidades_vendidas: data.quantity,
      monto_facturado_rd: data.total_amount,
    }))
    .sort((a, b) => b.unidades_vendidas - a.unidades_vendidas)
    .slice(0, Math.max(1, limit))

  return {
    periodo,
    top_productos: sorted,
  }
}

async function executeGetCustomerInfo(companyId?: string | null, phone?: string, name?: string) {
  const admin = getAdminClient()
  if (!companyId) {
    return { error: 'No se pudo resolver la empresa.' }
  }

  // A-05: select explícito — nunca asterisco sobre customers.
  let query = admin.from('customers').select('id, name, phone, credit_enabled, credit_limit, nextex_id')

  const scope = companyScopeOr(companyId)
  if (scope) {
    query = query.or(scope)
  } else {
    query = query.eq('company_id', companyId)
  }

  if (phone) {
    query = query.ilike('phone', `%${phone.trim()}%`)
  } else if (name) {
    query = query.ilike('name', `%${name.trim()}%`)
  } else {
    return { error: 'Debes proporcionar un nombre o un teléfono para buscar.' }
  }

  const { data: customers, error } = await query.limit(3)
  if (error) return { error: error.message }
  if (!customers || customers.length === 0) {
    return { encontrado: false, mensaje: 'No se encontró ningún cliente con ese criterio.' }
  }

  const customer = customers[0]

  // Últimos 5 pedidos
  const { data: orders } = await admin
    .from('orders')
    .select('id, order_number, total, status, created_at, delivery_method')
    .eq('customer_id', customer.id)
    .order('created_at', { ascending: false })
    .limit(5)

  return {
    encontrado: true,
    cliente: {
      nombre: customer.name,
      telefono: customer.phone,
      credito_habilitado: customer.credit_enabled,
      limite_credito_rd: customer.credit_limit,
      nextex_id: customer.nextex_id,
      ultimos_pedidos: (orders ?? []).map((o) => ({
        numero_orden: o.order_number,
        total_rd: o.total,
        estado: o.status,
        fecha: o.created_at,
      })),
    },
  }
}

async function executeGetPendingCredits(companyId?: string | null) {
  const admin = getAdminClient()

  if (!companyId) {
    return { error: 'No se pudo resolver la empresa.' }
  }

  let query = admin
    .from('orders')
    .select('id, order_number, customer_name, customer_phone, total, pending_amount, due_date, status, credit_status')
    .or('payment_method.ilike.%credit%,credit_status.eq.pending,credit_status.eq.partial')
    .neq('status', 'cancelled')
    .order('created_at', { ascending: false })

  const scope = companyScopeOr(companyId)
  if (scope) {
    query = query.or(scope)
  } else {
    query = query.eq('company_id', companyId)
  }

  const { data: orders, error } = await query
  if (error) return { error: error.message }

  const pendingList = (orders ?? [])
    .filter((o) => {
      const p = o.pending_amount !== null && o.pending_amount !== undefined ? Number(o.pending_amount) : Number(o.total || 0)
      return p > 0 && o.credit_status !== 'paid'
    })
    .map((o) => ({
      cliente: o.customer_name || 'Sin nombre',
      telefono: o.customer_phone || 'Sin teléfono',
      numero_orden: o.order_number,
      monto_pendiente_rd: o.pending_amount !== null ? Number(o.pending_amount) : Number(o.total),
      vencimiento: o.due_date,
    }))

  const deuda_total_rd = pendingList.reduce((sum, item) => sum + item.monto_pendiente_rd, 0)

  return {
    total_deudas_pendientes_rd: deuda_total_rd,
    cantidad_creditos_pendientes: pendingList.length,
    creditos: pendingList.slice(0, 15),
  }
}

// 3. Dispatcher de herramientas
async function callTool(name: string, args: Record<string, any>, companyId?: string | null) {
  switch (name) {
    case 'getSalesSummary':
      return await executeGetSalesSummary(companyId, args.periodo)
    case 'getLowStock':
      return await executeGetLowStock(companyId, args.limit)
    case 'getTopProducts':
      return await executeGetTopProducts(companyId, args.periodo, args.limit)
    case 'getCustomerInfo':
      return await executeGetCustomerInfo(companyId, args.phone, args.name)
    case 'getPendingCredits':
      return await executeGetPendingCredits(companyId)
    default:
      return { error: `Herramienta desconocida: ${name}` }
  }
}

// 4. Endpoint POST
export async function POST(req: Request) {
  try {
    // Verificación de autenticación de admin/manager
    const auth = await verifyServerTenantAccess()
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error || 'No autorizado' }, { status: 401 })
    }

    const role = auth.role || auth.profile?.role
    if (!auth.isSuperAdmin && role !== 'admin' && role !== 'manager') {
      return NextResponse.json({ error: 'Acceso restringido a administradores' }, { status: 403 })
    }

    const apiKey = process.env.GEMINI_API_KEY
    if (!apiKey) {
      return NextResponse.json(
        { error: 'GEMINI_API_KEY no está configurada en las variables de entorno del servidor.' },
        { status: 500 }
      )
    }

    const { message, history } = await req.json()
    if (!message || typeof message !== 'string') {
      return NextResponse.json({ error: 'Mensaje requerido' }, { status: 400 })
    }

    const effectiveCompanyId = auth.effectiveCompanyId

    // System prompt solicitado
    const SYSTEM_INSTRUCTION = {
      role: 'system',
      parts: [
        {
          text:
            'Eres el asistente del dueño de Infinite Smells (tienda de perfumes en RD). Respondes con datos reales usando las funciones disponibles. Hablas español dominicano, directo y breve.',
        },
      ],
    }

    // Armar contenidos de conversación
    const contents: any[] = []

    if (Array.isArray(history)) {
      for (const h of history) {
        if (h && (h.role === 'user' || h.role === 'model') && typeof h.content === 'string') {
          contents.push({
            role: h.role,
            parts: [{ text: h.content }],
          })
        }
      }
    }

    contents.push({
      role: 'user',
      parts: [{ text: message }],
    })

    // Modelo recomendado directamente por Google
    const MODEL_NAME = 'gemini-3.8-flash'
    const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL_NAME}:generateContent?key=${apiKey}`

    // Primer llamado a Gemini con tools
    const payload = {
      system_instruction: SYSTEM_INSTRUCTION,
      contents,
      tools: [
        {
          function_declarations: TOOL_DEFINITIONS,
        },
      ],
      generationConfig: {
        temperature: 0.2,
      },
    }

    const res1 = await fetch(GEMINI_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })

    if (!res1.ok) {
      const errText = await res1.text()
      console.error('[GEMINI API ERROR - STATUS]', res1.status, '[STATUS_TEXT]', res1.statusText, '[BODY]', errText)
      let parsedMessage = errText
      try {
        const jsonErr = JSON.parse(errText)
        parsedMessage = jsonErr.error?.message || jsonErr.message || errText
      } catch {}
      return NextResponse.json(
        { error: parsedMessage || `Error en la API de Gemini (${res1.status})` },
        { status: 502 }
      )
    }

    const data1 = await res1.json()
    const candidate = data1.candidates?.[0]
    const content = candidate?.content
    const parts = content?.parts ?? []

    // Verificar si Gemini decidió llamar una función
    const functionCallPart = parts.find((p: any) => p.functionCall)

    if (functionCallPart && functionCallPart.functionCall) {
      const { name, args } = functionCallPart.functionCall
      const toolResult = await callTool(name, args || {}, effectiveCompanyId)

      // Agregar respuesta del modelo y el resultado de la función al contexto con role: 'user'
      contents.push(content)
      contents.push({
        role: 'user',
        parts: [
          {
            functionResponse: {
              name,
              response: toolResult && typeof toolResult === 'object' ? toolResult : { result: toolResult },
            },
          },
        ],
      })

      // Segundo llamado a Gemini para que redacte la respuesta final con los datos
      const res2 = await fetch(GEMINI_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          system_instruction: SYSTEM_INSTRUCTION,
          contents,
          generationConfig: {
            temperature: 0.3,
          },
        }),
      })

      if (!res2.ok) {
        const errText = await res2.text()
        console.error('[GEMINI FUNCTION SYNTHESIS ERROR - STATUS]', res2.status, '[STATUS_TEXT]', res2.statusText, '[BODY]', errText)
        let parsedMessage = errText
        try {
          const jsonErr = JSON.parse(errText)
          parsedMessage = jsonErr.error?.message || jsonErr.message || errText
        } catch {}
        return NextResponse.json(
          { error: parsedMessage || `Error procesando datos en Gemini (${res2.status})` },
          { status: 502 }
        )
      }

      const data2 = await res2.json()
      const finalText =
        data2.candidates?.[0]?.content?.parts?.[0]?.text ||
        'Listo, pero no pude generar un resumen de texto.'

      // A-05: no se devuelve el toolResult crudo al navegador (los datos
      // ya van a Gemini como functionResponse; la UI solo usa toolCalled).
      return NextResponse.json({
        reply: finalText,
        toolCalled: name,
      })
    }

    // Si no llamó función, devolver respuesta de texto directa
    const directText = parts[0]?.text || 'No pude entender la consulta.'
    return NextResponse.json({ reply: directText })
  } catch (err: any) {
    console.error('[ADMIN ASSISTANT EXCEPTION]', err)
    return NextResponse.json(
      { error: err?.message || 'Error interno en el asistente.' },
      { status: 500 }
    )
  }
}
