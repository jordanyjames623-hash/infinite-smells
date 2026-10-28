import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, x-nextex-key',
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: CORS_HEADERS,
  })
}

export async function GET(req: Request) {
  try {
    // 1. Auth: Validar header x-nextex-key
    const apiKey = req.headers.get('x-nextex-key')?.trim()
    if (!apiKey) {
      return NextResponse.json(
        { error: 'No autorizado: header x-nextex-key ausente' },
        { status: 401, headers: CORS_HEADERS }
      )
    }

    const admin = getAdminClient()

    // 2. Buscar cliente por nextex_api_key
    const { data: customer, error: custErr } = await admin
      .from('customers')
      .select('*')
      .eq('nextex_api_key', apiKey)
      .maybeSingle()

    if (custErr || !customer) {
      return NextResponse.json(
        { error: 'No autorizado: API key inválida' },
        { status: 401, headers: CORS_HEADERS }
      )
    }

    // 3. Obtener parámetro action
    const { searchParams } = new URL(req.url)
    const action = searchParams.get('action')?.trim().toLowerCase()

    if (!action || !['catalog', 'customer', 'orders'].includes(action)) {
      return NextResponse.json(
        {
          error:
            'Acción inválida o no especificada. Acciones permitidas: catalog, customer, orders',
        },
        { status: 400, headers: CORS_HEADERS }
      )
    }

    // 4. Procesar según la acción solicitada
    if (action === 'catalog') {
      // Lista de productos: [{ id, name, price, stock, category }]
      const companyId = customer.company_id
      const isMaster = !companyId || companyId === 'c0000000-0000-0000-0000-000000000001'

      let prodsQuery = admin
        .from('products')
        .select('id, name, price, category_id, active')
        .eq('active', true)
        .order('name')

      let catsQuery = admin.from('categories').select('id, name')

      if (isMaster) {
        prodsQuery = prodsQuery.or(
          'company_id.eq.c0000000-0000-0000-0000-000000000001,company_id.is.null'
        )
        catsQuery = catsQuery.or(
          'company_id.eq.c0000000-0000-0000-0000-000000000001,company_id.is.null'
        )
      } else {
        prodsQuery = prodsQuery.eq('company_id', companyId)
        catsQuery = catsQuery.eq('company_id', companyId)
      }

      const [prodsRes, catsRes] = await Promise.all([prodsQuery, catsQuery])

      // SEC-022: genérico al cliente; el detalle queda en el log.
      if (prodsRes.error) {
        console.error('Error al consultar productos (nextex):', prodsRes.error)
        return NextResponse.json(
          { error: 'Error interno del servidor' },
          { status: 500, headers: CORS_HEADERS }
        )
      }

      // SEC-034: el inventario se acota a los productos del tenant (antes
      // se consultaba sin filtro y se sumaba por product_id; hoy sin fuga
      // práctica por los UUID, pero el descuido podía convertirse en fuga).
      const tenantProdIds = (prodsRes.data ?? []).map((p: any) => p.id).filter(Boolean)
      const { data: invData } = tenantProdIds.length > 0
        ? await admin.from('inventory').select('product_id, quantity').in('product_id', tenantProdIds)
        : { data: [] }
      const invRes = { data: invData }

      const categoryMap = new Map<string, string>()
      for (const cat of catsRes.data ?? []) {
        if (cat.id && cat.name) {
          categoryMap.set(cat.id, cat.name)
        }
      }

      const stockMap = new Map<string, number>()
      for (const inv of invRes.data ?? []) {
        const cur = stockMap.get(inv.product_id) ?? 0
        stockMap.set(inv.product_id, cur + Number(inv.quantity || 0))
      }

      const catalog = (prodsRes.data ?? []).map((p) => ({
        id: p.id,
        name: p.name,
        price: Number(p.price || 0),
        stock: stockMap.get(p.id) ?? 0,
        category: (p.category_id && categoryMap.get(p.category_id)) || null,
      }))

      return NextResponse.json(catalog, { status: 200, headers: CORS_HEADERS })
    }

    if (action === 'customer') {
      // Datos del cliente autenticado: { nextex_id, name, phone, credit_enabled, credit_limit }
      const isCreditEnabled = Boolean(
        customer.credit_enabled ||
        customer.notes?.includes('[CREDITO:HABILITADO]')
      )
      const creditLimit =
        customer.credit_limit !== null && customer.credit_limit !== undefined
          ? Number(customer.credit_limit)
          : null

      return NextResponse.json(
        {
          nextex_id: customer.nextex_id ?? null,
          name: customer.name,
          phone: customer.phone ?? null,
          credit_enabled: isCreditEnabled,
          credit_limit: creditLimit,
        },
        { status: 200, headers: CORS_HEADERS }
      )
    }

    if (action === 'orders') {
      // Últimos 10 pedidos del cliente: [{ id, total, status, created_at }]
      const { data: orders, error: ordersErr } = await admin
        .from('orders')
        .select('id, total, status, created_at')
        .eq('customer_id', customer.id)
        .order('created_at', { ascending: false })
        .limit(10)

      if (ordersErr) {
        console.error('Error al consultar pedidos (nextex):', ordersErr)
        return NextResponse.json(
          { error: 'Error interno del servidor' },
          { status: 500, headers: CORS_HEADERS }
        )
      }

      const formattedOrders = (orders ?? []).map((o) => ({
        id: o.id,
        total: Number(o.total || 0),
        status: o.status,
        created_at: o.created_at,
      }))

      return NextResponse.json(formattedOrders, {
        status: 200,
        headers: CORS_HEADERS,
      })
    }

    return NextResponse.json(
      { error: 'Acción no válida' },
      { status: 400, headers: CORS_HEADERS }
    )
  } catch (err: any) {
    console.error('Error en API /api/v1/nextex:', err)
    return NextResponse.json(
      { error: 'Error interno del servidor' },
      { status: 500, headers: CORS_HEADERS }
    )
  }
}

import crypto from 'crypto'

export async function POST(req: Request) {
  try {
    const signature = req.headers.get('x-nextex-signature') || req.headers.get('x-signature-256') || req.headers.get('x-hub-signature-256')
    // SEC-033: fail-closed. Sin NEXTEX_WEBHOOK_SECRET dedicado, el webhook
    // no se verifica (nunca la llave pública del widget ni cadena vacía).
    const secret = process.env.NEXTEX_WEBHOOK_SECRET
    if (!secret) {
      return NextResponse.json(
        { error: 'Webhook no configurado en el servidor' },
        { status: 500, headers: CORS_HEADERS },
      )
    }

    if (!signature) {
      return NextResponse.json(
        { error: 'No autorizado: firma HMAC ausente' },
        { status: 401, headers: CORS_HEADERS }
      )
    }

    const rawBody = await req.text()
    const cleanSig = signature.replace(/^sha256=/i, '').trim()
    const hmac = crypto.createHmac('sha256', secret).update(rawBody).digest('hex')

    // Longitudes distintas no son comparables (timingSafeEqual lanzaría).
    const cleanBuf = Buffer.from(cleanSig, 'hex')
    const hmacBuf = Buffer.from(hmac, 'hex')
    if (cleanBuf.length !== hmacBuf.length || !crypto.timingSafeEqual(cleanBuf, hmacBuf)) {
      return NextResponse.json(
        { error: 'No autorizado: firma HMAC no coincide' },
        { status: 401, headers: CORS_HEADERS }
      )
    }

    let payload: any = {}
    try {
      payload = JSON.parse(rawBody)
    } catch {
      return NextResponse.json({ error: 'Cuerpo de webhook inválido' }, { status: 400, headers: CORS_HEADERS })
    }

    // Procesar evento del webhook autenticado
    return NextResponse.json({ success: true, received: true, event: payload.event || 'generic' }, { status: 200, headers: CORS_HEADERS })
  } catch (err: any) {
    console.error('Error procesando webhook de NexTex:', err)
    return NextResponse.json(
      { error: 'Error interno del servidor' },
      { status: 500, headers: CORS_HEADERS }
    )
  }
}
