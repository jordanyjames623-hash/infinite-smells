import { NextResponse, type NextRequest } from 'next/server'
import { getAdminClient } from '@/lib/supabase/admin'
import { verifyServerTenantAccess } from '@/lib/serverAuth'
import { apiServerError } from '@/lib/apiError'

export const dynamic = 'force-dynamic'

interface CheckedOrder {
  id: string
  company_id: string | null
  customer_id: string | null
  customer_name: string | null
  total: number | string
  created_at: string
  status: string
}

/**
 * Endpoint de monitoreo automático del negocio (ADMIN-AI-2)
 * Ejecuta revisiones automáticas y registra alertas en public.system_alerts.
 * Protegido mediante CRON_SECRET de Vercel o sesión administrativa activa.
 */
export async function GET(req: NextRequest) {
  return handleHealthCheck(req)
}

export async function POST(req: NextRequest) {
  return handleHealthCheck(req)
}

async function handleHealthCheck(req: NextRequest) {
  try {
    // 1. Verificación de autorización (Vercel Cron o Administrador autenticado)
    // SEC-029: SOLO Bearer. El parámetro ?secret= se eliminó: las URLs con
    // secreto quedan en logs de Vercel/proxies. El cron de Vercel ya envía
    // `Authorization: Bearer $CRON_SECRET` automáticamente (vercel.json no
    // pasa secreto en la URL, así que el cron sigue funcionando).
    const authHeader = req.headers.get('authorization')
    const cronSecret = process.env.CRON_SECRET

    let isAuthorized = false
    if (cronSecret && authHeader === `Bearer ${cronSecret}`) {
      isAuthorized = true
    } else {
      const serverAuth = await verifyServerTenantAccess()
      if (serverAuth.authorized) {
        const role = serverAuth.role || serverAuth.profile?.role
        if (serverAuth.isSuperAdmin || role === 'admin' || role === 'manager') {
          isAuthorized = true
        }
      }
    }

    if (!isAuthorized) {
      return NextResponse.json({ error: 'Acceso no autorizado al monitoreo del sistema.' }, { status: 401 })
    }

    const admin = getAdminClient()
    const now = new Date()
    const newAlerts: any[] = []

    // -------------------------------------------------------------
    // a) PEDIDOS DUPLICADOS (mismo customer_id + mismo total + <10 min en últimas 24h) → warning
    // -------------------------------------------------------------
    const last24h = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString()
    const { data: recentOrders } = await admin
      .from('orders')
      .select('id, company_id, customer_id, customer_name, total, created_at, status')
      .gte('created_at', last24h)
      .neq('status', 'cancelled')
      .not('customer_id', 'is', null)
      .order('created_at', { ascending: true })

    const validOrders: CheckedOrder[] = ((recentOrders ?? []) as unknown) as CheckedOrder[]
    const ordersByCustomer = new Map<string, CheckedOrder[]>()
    for (const ord of validOrders) {
      if (!ord.customer_id) continue
      const list = ordersByCustomer.get(ord.customer_id) ?? []
      list.push(ord)
      ordersByCustomer.set(ord.customer_id, list)
    }

    for (const [custId, ords] of ordersByCustomer.entries()) {
      if (!ords || ords.length < 2) continue
      for (let i = 0; i < ords.length; i++) {
        for (let j = i + 1; j < ords.length; j++) {
          const o1 = ords[i]
          const o2 = ords[j]
          if (!o1 || !o2) continue
          if (Number(o1.total) === Number(o2.total)) {
            const timeDiffMs = Math.abs(new Date(o2.created_at).getTime() - new Date(o1.created_at).getTime())
            if (timeDiffMs <= 10 * 60 * 1000) {
              // Comprobar si ya existe una alerta activa para este par
              const { data: existingAlert } = await admin
                .from('system_alerts')
                .select('id')
                .eq('type', 'duplicate_order')
                .eq('is_read', false)
                .contains('detail', { order_ids: [o1.id, o2.id] })
                .maybeSingle()

              if (!existingAlert) {
                newAlerts.push({
                  company_id: o1.company_id,
                  type: 'duplicate_order',
                  severity: 'warning',
                  title: `Posible pedido duplicado de ${o1.customer_name || 'Cliente'} (RD$ ${Number(o1.total).toLocaleString('es-DO')})`,
                  detail: {
                    customer_id: custId,
                    customer_name: o1.customer_name,
                    order_ids: [o1.id, o2.id],
                    total: Number(o1.total),
                    difference_minutes: Math.round(timeDiffMs / (60 * 1000)),
                  },
                })
              }
            }
          }
        }
      }
    }

    // -------------------------------------------------------------
    // b) PEDIDOS TRABADOS (estado 'pending' o 'processing' con >6 horas) → warning
    // -------------------------------------------------------------
    const sixHoursAgo = new Date(now.getTime() - 6 * 60 * 60 * 1000).toISOString()
    const { data: stuckOrders } = await admin
      .from('orders')
      .select('id, company_id, order_number, customer_name, total, status, created_at, updated_at')
      .in('status', ['pending', 'processing'])
      .lt('created_at', sixHoursAgo)

    for (const o of (stuckOrders ?? []) as any[]) {
      if (!o) continue
      const lastChange = o.updated_at ? new Date(o.updated_at) : new Date(o.created_at)
      if (lastChange.getTime() < now.getTime() - 6 * 60 * 60 * 1000) {
        const { data: existingAlert } = await admin
          .from('system_alerts')
          .select('id')
          .eq('type', 'stuck_order')
          .eq('is_read', false)
          .contains('detail', { order_id: o.id })
          .maybeSingle()

        if (!existingAlert) {
          const hoursStuck = Math.round((now.getTime() - lastChange.getTime()) / (60 * 60 * 1000))
          newAlerts.push({
            company_id: o.company_id,
            type: 'stuck_order',
            severity: 'warning',
            title: `Pedido #${o.order_number || o.id.slice(0, 8)} lleva ${hoursStuck}h en estado "${o.status}"`,
            detail: {
              order_id: o.id,
              order_number: o.order_number,
              customer_name: o.customer_name,
              total: Number(o.total || 0),
              status: o.status,
              hours_stuck: hoursStuck,
              created_at: o.created_at,
            },
          })
        }
      }
    }

    // -------------------------------------------------------------
    // c) STOCK NEGATIVO (productos con existencia < 0) → critical
    // -------------------------------------------------------------
    const { data: invRows } = await admin
      .from('inventory')
      .select('product_id, quantity, company_id')

    const stockTotals = new Map<string, { total: number; company_id: string | null }>()
    for (const row of (invRows ?? []) as any[]) {
      if (!row || !row.product_id) continue
      const cur = stockTotals.get(row.product_id) ?? { total: 0, company_id: row.company_id }
      cur.total += Number(row.quantity || 0)
      stockTotals.set(row.product_id, cur)
    }

    const negativeProductIds: string[] = []
    for (const [prodId, data] of stockTotals.entries()) {
      if (data.total < 0) {
        negativeProductIds.push(prodId)
      }
    }

    if (negativeProductIds.length > 0) {
      const { data: negProds } = await admin
        .from('products')
        .select('id, name, sku, company_id')
        .in('id', negativeProductIds)

      for (const p of (negProds ?? []) as any[]) {
        if (!p) continue
        const stockQty = stockTotals.get(p.id)?.total ?? -1
        const { data: existingAlert } = await admin
          .from('system_alerts')
          .select('id')
          .eq('type', 'negative_stock')
          .eq('is_read', false)
          .contains('detail', { product_id: p.id })
          .maybeSingle()

        if (!existingAlert) {
          newAlerts.push({
            company_id: p.company_id,
            type: 'negative_stock',
            severity: 'critical',
            title: `Stock negativo en producto: "${p.name}" (${stockQty} uds)`,
            detail: {
              product_id: p.id,
              product_name: p.name,
              sku: p.sku,
              current_stock: stockQty,
            },
          })
        }
      }
    }

    // -------------------------------------------------------------
    // d) VENTAS ANÓMALAS (ventas de hoy < 50% del promedio de los últimos 7 días) → info
    // -------------------------------------------------------------
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0)
    const sevenDaysAgoStart = new Date(todayStart.getTime() - 7 * 24 * 60 * 60 * 1000)

    const [todayOrdersRes, past7DaysOrdersRes] = await Promise.all([
      admin
        .from('orders')
        .select('total, company_id')
        .gte('created_at', todayStart.toISOString())
        .neq('status', 'cancelled'),
      admin
        .from('orders')
        .select('total, company_id')
        .gte('created_at', sevenDaysAgoStart.toISOString())
        .lt('created_at', todayStart.toISOString())
        .neq('status', 'cancelled'),
    ])

    const todaySales = ((todayOrdersRes.data ?? []) as any[]).reduce((acc, o) => acc + Number(o?.total || 0), 0)
    const past7DaysTotal = ((past7DaysOrdersRes.data ?? []) as any[]).reduce((acc, o) => acc + Number(o?.total || 0), 0)
    const avgDailySales = past7DaysTotal / 7

    // Solo se evalúa después de las 14:00 (2:00 PM) para evitar falsas alarmas en la madrugada o primera hora
    if (now.getHours() >= 14 && avgDailySales > 1000 && todaySales < avgDailySales * 0.5) {
      const todayDateKey = todayStart.toISOString().split('T')[0]
      const { data: existingAlert } = await admin
        .from('system_alerts')
        .select('id')
        .eq('type', 'anomalous_sales')
        .contains('detail', { date: todayDateKey })
        .maybeSingle()

      if (!existingAlert) {
        newAlerts.push({
          company_id: null,
          type: 'anomalous_sales',
          severity: 'info',
          title: `Ventas de hoy (RD$ ${todaySales.toLocaleString('es-DO')}) < 50% del promedio diario (RD$ ${Math.round(avgDailySales).toLocaleString('es-DO')})`,
          detail: {
            date: todayDateKey,
            today_sales_rd: todaySales,
            avg_daily_sales_rd: Math.round(avgDailySales),
            percentage_of_avg: Math.round((todaySales / avgDailySales) * 100),
            recommendation: 'Revisar si algo se trabó en la pasarela de pagos o en el catálogo.',
          },
        })
      }
    }

    // -------------------------------------------------------------
    // Guardar las nuevas alertas en system_alerts
    // -------------------------------------------------------------
    if (newAlerts.length > 0) {
      const { error: insertErr } = await admin.from('system_alerts').insert(newAlerts)
      if (insertErr) {
        console.error('[HEALTH-CHECK] Error insertando alertas:', insertErr)
      }
    }

    return NextResponse.json({
      success: true,
      timestamp: now.toISOString(),
      checks: {
        duplicate_orders_evaluated: validOrders.length,
        stuck_orders_evaluated: stuckOrders?.length ?? 0,
        negative_stock_items: negativeProductIds.length,
        today_sales_rd: todaySales,
        avg_7days_daily_rd: Math.round(avgDailySales),
      },
      alerts_created: newAlerts.length,
    })
  } catch (err: any) {
    // SEC-022: genérico al cliente; el detalle queda en el log.
    return apiServerError('[HEALTH-CHECK EXCEPTION]', err)
  }
}
