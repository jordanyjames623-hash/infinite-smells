'use client'

import { useState } from 'react'
import { Plus, Search, Wand2, Copy, MessageCircle, Crown, Clock } from 'lucide-react'
import { generateWholesaleCodeAction, generateProspectCodeAction, revokeProspectCodeAction } from '@/actions/wholesale'
import { ensureNextexId } from '@/actions/nextex'
import { deleteCustomerAction, createCustomerAction } from '@/actions/customers'
import { useAdmin } from '@/components/admin/AdminContext'
import { Badge, Field, LiquidCard, Loading, Modal, PageTitle, statusTone, th, td } from '@/components/admin/ui'
import { errMsg, rows, run, useLoad } from '@/components/admin/hooks'
import { fmtDate, money } from '@/lib/format'
import { STATUS_LABEL, type Customer, type CustomerCode, type OrderStatus } from '@/lib/types'
import { registrarAuditoria } from '@/lib/audit'

interface CodeRow {
  id?: string
  code: string
  percent: string
  fixed: string
  active: boolean
  expires: string
}

interface Editing {
  id?: string
  name: string
  phone: string
  notes: string
  active: boolean
  customer_type: 'final' | 'wholesale'
  wholesale_code: string
  wholesale_tier: 1 | 2
  discount_percent: string
  credit_enabled: boolean
  credit_limit: string
  codes: CodeRow[]
  tempCode: { id: string; code: string; expires_at: string } | null
  tempDays: 1 | 3 | 7 | 30
}

interface CustomerWithCodes extends Customer {
  customer_codes?: CustomerCode[]
}

interface Stats {
  customer_id: string
  orders_count: number
  total_spent: number
  discounts_used: number
}

interface HistOrder {
  id: string
  order_number: number
  total: number
  discount_amount: number
  status: OrderStatus
  created_at: string
}

const CODE_RE = /^[A-Za-z0-9-]{3,24}$/

export default function ClientesPage() {
  const { supabase, isManager, toast, companyId, company } = useAdmin()
  const [q, setQ] = useState('')
  const [edit, setEdit] = useState<Editing | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [generatingNextexId, setGeneratingNextexId] = useState<string | null>(null)

  const data = useLoad(async () => {
    let q = supabase.from('customers').select('*, customer_codes(*)').order('name')
    if (companyId) {
      // Hotfix Etapa 2: NULL legacy = empresa principal (espejo de venta/page.tsx).
      if (companyId === 'c0000000-0000-0000-0000-000000000001') q = q.or(`company_id.eq.${companyId},company_id.is.null`)
      else q = q.eq('company_id', companyId)
    }
    const customers = await rows<CustomerWithCodes>(q)
    const stats = await rows<Stats>(supabase.from('customer_stats').select('*'))
    return { customers, stats }
  }, [companyId])

  const hist = useLoad(
    async () =>
      edit?.id
        ? rows<HistOrder>(
            supabase
              .from('orders')
              .select('id,order_number,total,discount_amount,status,created_at')
              .eq('customer_id', edit.id)
              .order('created_at', { ascending: false })
              .limit(10),
          )
        : [],
    [edit?.id],
  )

  const stat = (id: string) => (data.data?.stats ?? []).find((s) => s.customer_id === id)
  const list = (data.data?.customers ?? []).filter((c) => {
    const t = q.trim().toLowerCase()
    if (!t) return true
    return (
      c.name.toLowerCase().includes(t) ||
      (c.phone ?? '').includes(t) ||
      (c.customer_codes ?? []).some((k) => k.code.toLowerCase().includes(t))
    )
  })

  function open(c?: CustomerWithCodes) {
    if (!c) {
      if (!isManager) return
      return setEdit({
        name: '',
        phone: '',
        notes: '',
        active: true,
        customer_type: 'final',
        wholesale_code: '',
        wholesale_tier: 1,
        discount_percent: '0',
        credit_enabled: false,
        credit_limit: '',
        codes: [],
        tempCode: null,
        tempDays: 7,
      })
    }
    // El código temporal (MAY- CON fecha de vencimiento) no convierte al
    // cliente en mayorista: solo el código permanente (sin vencimiento) lo hace.
    const tempCodeRow = (c.customer_codes ?? []).find(
      (k) => k.code.startsWith('MAY-') && k.active && k.expires_at,
    )
    const isWholesale = Boolean(
      c.notes?.includes('[TIPO:MAYORISTA]') ||
      c.notes?.includes('[MAYORISTA]') ||
      (c.customer_codes ?? []).some((k) => k.code.startsWith('MAY-') && !k.expires_at)
    )
    const wholesaleCode = (c.customer_codes ?? []).find((k) => k.code.startsWith('MAY-') && !k.expires_at)?.code || ''

    let tier: 1 | 2 = 1
    if (c.wholesale_tier === 2 || (c as any).wholesale_tier === '2') {
      tier = 2
    } else if ((c.customer_codes ?? []).some((k) => k.code.startsWith('MAY-') && ((k as any).wholesale_tier === 2 || (k as any).wholesale_tier === '2'))) {
      tier = 2
    } else if (c.notes?.includes('[NIVEL_MAYORISTA:2]') || c.notes?.includes('[TIER:2]')) {
      tier = 2
    }

    const isCredit = Boolean(c.credit_enabled || c.notes?.includes('[CREDITO:HABILITADO]'))
    const creditLimit = c.credit_limit ? String(c.credit_limit) : ''
    const discountVal =
      c.discount_percent !== undefined && c.discount_percent !== null && Number(c.discount_percent) > 0
        ? String(c.discount_percent)
        : (c.customer_codes?.find((k) => k.active && Number(k.discount_percent) > 0)?.discount_percent !== undefined
            ? String(c.customer_codes.find((k) => k.active && Number(k.discount_percent) > 0)?.discount_percent)
            : (c.notes?.match(/\[DESCUENTO:(\d+(?:\.\d+)?)%\]/)?.[1] || '0'))

    setEdit({
      id: c.id,
      name: c.name,
      phone: c.phone ?? '',
      notes: (c.notes ?? '')
        .replace(/\[TIPO:MAYORISTA\]/g, '')
        .replace(/\[MAYORISTA\]/g, '')
        .replace(/\[CREDITO:HABILITADO\]/g, '')
        .replace(/\[DESCUENTO:\d+(?:\.\d+)?%\]/g, '')
        .replace(/\[NIVEL_MAYORISTA:\d+\]/g, '')
        .replace(/\[TIER:\d+\]/g, '')
        .trim(),
      active: c.active,
      customer_type: isWholesale ? 'wholesale' : 'final',
      wholesale_code: wholesaleCode,
      wholesale_tier: tier,
      discount_percent: discountVal,
      credit_enabled: isCredit,
      credit_limit: creditLimit,
      tempCode: tempCodeRow ? { id: tempCodeRow.id, code: tempCodeRow.code, expires_at: tempCodeRow.expires_at! } : null,
      tempDays: 7,
      codes: (c.customer_codes ?? [])
        .filter((k) => !k.code.startsWith('MAY-'))
        .map((k) => ({
          id: k.id,
          code: k.code,
          percent: String(k.discount_percent),
          fixed: String(k.discount_fixed),
          active: k.active,
          expires: k.expires_at ? k.expires_at.slice(0, 10) : '',
        })),
    })
  }

  async function handleGenerateWholesaleCode() {
    setBusy(true)
    try {
      const res = await generateWholesaleCodeAction()
      if (res.success && res.code) {
        setEdit((e) => (e ? { ...e, wholesale_code: res.code! } : e))
        toast(`Código mayorista ${res.code} generado`)
      } else {
        toast(res.error || 'Error al generar código', 'err')
      }
    } catch (e: any) {
      toast(e?.message || 'Error al generar código', 'err')
    } finally {
      setBusy(false)
    }
  }

  async function handleGenerateTempCode() {
    if (!edit?.id) return
    setBusy(true)
    try {
      const res = await generateProspectCodeAction(edit.id, edit.wholesale_tier, edit.tempDays)
      if (res.success && res.code && res.expiresAt) {
        setEdit((e) => (e ? { ...e, tempCode: { id: res.codeId || '', code: res.code!, expires_at: res.expiresAt! } } : e))
        toast(`Código temporal ${res.code} generado`)
      } else {
        toast(res.error || 'Error al generar código temporal', 'err')
      }
    } catch (e: any) {
      toast(e?.message || 'Error al generar código temporal', 'err')
    } finally {
      setBusy(false)
    }
  }

  async function handleRevokeTempCode() {
    if (!edit?.id || !edit.tempCode?.id) return
    setBusy(true)
    try {
      const res = await revokeProspectCodeAction(edit.tempCode.id, edit.id)
      if (res.success) {
        setEdit((e) => (e ? { ...e, tempCode: null } : e))
        toast('Código temporal revocado')
      } else {
        toast(res.error || 'Error al revocar código temporal', 'err')
      }
    } catch (e: any) {
      toast(e?.message || 'Error al revocar código temporal', 'err')
    } finally {
      setBusy(false)
    }
  }

  function copyWholesaleLink(wCode: string) {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://infinitesmells.com'
    const companySlug = company?.slug && company.slug !== 'infinite-smells' ? company.slug : ''
    const catalogPath = companySlug ? `/catalogo/${companySlug}` : '/catalogo'
    const link = `${origin}${catalogPath}?mayorista=${wCode}`
    navigator.clipboard.writeText(link)
    toast('Enlace copiado al portapapeles')
  }

  function patchCode(i: number, patch: Partial<CodeRow>) {
    setEdit((e) => (e ? { ...e, codes: e.codes.map((c, k) => (k === i ? { ...c, ...patch } : c)) } : e))
  }

  async function generate(i?: number) {
    const { data: code, error } = await supabase.rpc('generate_customer_code', { p_prefix: 'IS' })
    if (error) return toast(errMsg(error), 'err')
    if (typeof i === 'number') patchCode(i, { code: String(code) })
    else setEdit((e) => (e ? { ...e, codes: [...e.codes, { code: String(code), percent: '10', fixed: '0', active: true, expires: '' }] } : e))
  }

  async function save() {
    if (!edit || !isManager) return
    if (!edit.name.trim()) return toast('Escribe el nombre del cliente', 'err')
    for (const c of edit.codes) {
      if (!CODE_RE.test(c.code.trim())) return toast(`Código no válido: "${c.code}". Usa 3 a 24 letras, números o guiones.`, 'err')
      const p = Number(c.percent)
      if (p < 0 || p > 100) return toast('El porcentaje debe estar entre 0 y 100', 'err')
    }
    setBusy(true)
    try {
      const discountNum = Math.max(0, Math.min(100, Number(edit.discount_percent) || 0))
      let cleanNotes = edit.notes
        .trim()
        .replace(/\[TIPO:MAYORISTA\]/g, '')
        .replace(/\[MAYORISTA\]/g, '')
        .replace(/\[CREDITO:HABILITADO\]/g, '')
        .replace(/\[DESCUENTO:\d+(?:\.\d+)?%\]/g, '')
        .replace(/\[NIVEL_MAYORISTA:\d+\]/g, '')
        .replace(/\[TIER:\d+\]/g, '')
        .trim()
      if (edit.customer_type === 'wholesale') {
        const tierTag = `[NIVEL_MAYORISTA:${edit.wholesale_tier}]`
        cleanNotes = cleanNotes ? `${cleanNotes} [TIPO:MAYORISTA] ${tierTag}` : `[TIPO:MAYORISTA] ${tierTag}`
      }
      if (edit.credit_enabled) {
        cleanNotes = cleanNotes ? `${cleanNotes} [CREDITO:HABILITADO]` : '[CREDITO:HABILITADO]'
      }
      if (discountNum > 0 && edit.customer_type !== 'wholesale') {
        cleanNotes = cleanNotes ? `${cleanNotes} [DESCUENTO:${discountNum}%]` : `[DESCUENTO:${discountNum}%]`
      }

      const payload: any = {
        company_id: companyId,
        name: edit.name.trim(),
        phone: edit.phone.trim() || null,
        notes: cleanNotes || null,
        active: edit.active,
        customer_type: edit.customer_type,
        // Si hay un código temporal activo, se conserva su nivel aunque el
        // cliente siga siendo final (si no, un guardado lo bajaría a Nivel 1).
        wholesale_tier: edit.customer_type === 'wholesale' ? edit.wholesale_tier : (edit.tempCode ? edit.wholesale_tier : null),
        discount_percent: discountNum,
        credit_enabled: edit.credit_enabled,
        credit_limit: edit.credit_limit.trim() ? Number(edit.credit_limit) : null,
      }
      let id = edit.id
      try {
        if (id) await run(supabase.from('customers').update(payload).eq('id', id))
        else {
          // Hotfix Etapa 2: la creación va por Server Action (admin); el
          // INSERT de navegador daba 42501 (sin política INSERT en RLS).
          const createRes = await createCustomerAction({
            companyId,
            name: payload.name,
            phone: payload.phone,
            notes: payload.notes,
            active: payload.active,
            customer_type: payload.customer_type,
            wholesale_tier: payload.wholesale_tier,
            discount_percent: payload.discount_percent,
            credit_enabled: payload.credit_enabled,
            credit_limit: payload.credit_limit,
          })
          if (!createRes.ok) throw new Error(createRes.error || 'Error al crear cliente')
          id = createRes.id
        }
      } catch (err: any) {
        const msg = errMsg(err)
        if (
          msg.includes('credit_enabled') ||
          msg.includes('credit_limit') ||
          msg.includes('discount_percent') ||
          msg.includes('customer_type') ||
          msg.includes('wholesale_tier') ||
          msg.includes('column')
        ) {
          delete payload.credit_enabled
          delete payload.credit_limit
          delete payload.discount_percent
          delete payload.customer_type
          delete payload.wholesale_tier
          // La base de datos no tiene las columnas nuevas: se guarda sin
          // esos campos, pero se avisa en vez de callar (antes el descuento
          // se perdía y el aviso decía "Cliente guardado").
          toast('Aviso: faltan columnas nuevas en la base de datos; el descuento, el tipo y el crédito no se guardaron.', 'err')
          if (id) await run(supabase.from('customers').update(payload).eq('id', id))
          else {
            const retryRes = await createCustomerAction({
              companyId,
              name: payload.name,
              phone: payload.phone,
              notes: payload.notes,
              active: payload.active,
            })
            if (!retryRes.ok) throw new Error(retryRes.error || 'Error al crear cliente')
            id = retryRes.id
          }
        } else {
          throw err
        }
      }

      // Si es mayorista, asegurar que tenga su código MAY- asignado y activo en customer_codes
      if (edit.customer_type === 'wholesale') {
        let wCode = edit.wholesale_code.trim()
        if (!wCode) {
          const gen = await generateWholesaleCodeAction()
          if (gen.code) wCode = gen.code
        }
        if (wCode) {
          // Solo se borran los códigos permanentes; los temporales se conservan.
          await supabase.from('customer_codes').delete().eq('customer_id', id).ilike('code', 'MAY-%').is('expires_at', null)
          const codePayload: any = {
            company_id: companyId,
            customer_id: id,
            code: wCode.toUpperCase(),
            wholesale_tier: edit.wholesale_tier,
            discount_percent: 0,
            discount_fixed: 0,
            active: true,
          }
          const { error: codeErr } = await supabase.from('customer_codes').insert(codePayload)
          if (codeErr && codeErr.message?.includes('wholesale_tier')) {
            delete codePayload.wholesale_tier
            await supabase.from('customer_codes').insert(codePayload)
          }
        }
      } else {
        // Solo se borran los códigos permanentes; los temporales se conservan.
        await supabase.from('customer_codes').delete().eq('customer_id', id).ilike('code', 'MAY-%').is('expires_at', null)
      }

      for (const c of edit.codes) {
        const row = {
          company_id: companyId,
          customer_id: id,
          code: c.code.trim().toUpperCase(),
          discount_percent: Number(c.percent) || 0,
          discount_fixed: Number(c.fixed) || 0,
          active: c.active,
          expires_at: c.expires ? new Date(`${c.expires}T23:59:59`).toISOString() : null,
        }
        if (c.id) await run(supabase.from('customer_codes').update(row).eq('id', c.id))
        else await run(supabase.from('customer_codes').insert(row))
      }
      if (edit.id) {
        await registrarAuditoria({
          companyId,
          modulo: 'clientes',
          accion: 'UPDATE',
          registro_id: id,
          detalle: {
            id,
            nombre: edit.name,
            telefono: edit.phone,
            credit_enabled: edit.credit_enabled,
          },
        })
      } else {
        await registrarAuditoria({
          companyId,
          modulo: 'clientes',
          accion: 'CREATE',
          registro_id: id,
          detalle: {
            id,
            nombre: edit.name,
            telefono: edit.phone,
            credit_enabled: edit.credit_enabled,
          },
        })
      }
      toast('Cliente guardado')
      setEdit(null)
      data.reload()
    } catch (e) {
      const m = errMsg(e)
      toast(m.includes('customer_codes_norm_uidx') ? 'Ese código ya está en uso por otro cliente' : m, 'err')
    } finally {
      setBusy(false)
    }
  }

  async function handleConfirmDelete() {
    if (!edit?.id) return
    const targetCustomer = {
      id: edit.id,
      nombre: edit.name,
      telefono: edit.phone,
    }
    setBusy(true)
    try {
      // C-03: el borrado va por Server Action guardada (admin + empresa del registro).
      const delRes = await deleteCustomerAction(targetCustomer.id)
      if (!delRes.success) {
        toast(delRes.error || 'Error al eliminar cliente', 'err')
        setConfirmDelete(false)
        return
      }
      await registrarAuditoria({
        companyId,
        modulo: 'clientes',
        accion: 'DELETE',
        registro_id: targetCustomer.id,
        detalle: targetCustomer,
      })
      toast('Cliente eliminado')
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

  const ro = !isManager

  return (
    <div className="space-y-8">
      <PageTitle
        title="Clientes & CRM"
        sub="Los clientes no tienen cuenta: se identifican con su código único de comprador"
        actions={
          isManager && (
            <button type="button" className="btn-primary flex items-center gap-2" onClick={() => open()}>
              <Plus size={16} /> Nuevo cliente
            </button>
          )
        }
      />

      <div className="relative max-w-md">
        <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sand-200/40" />
        <input
          className="w-full rounded-xl border border-white/10 bg-white/[0.03] pl-9 pr-3 py-2 text-xs text-sand-100 placeholder:text-sand-200/30 outline-none focus:border-white/20"
          placeholder="Buscar nombre, teléfono o código…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>

      {data.loading && !data.data ? (
        <Loading error={data.error} />
      ) : (
        <LiquidCard>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-sand-100">
              <thead>
                <tr className="border-b border-white/[0.08]">
                  <th className={th}>CLIENTE</th>
                  <th className={th}>CONEXIÓN NEXTEX</th>
                  <th className={th}>CÓDIGO</th>
                  <th className={th}>DESCUENTO</th>
                  <th className={`${th} text-right`}>PEDIDOS</th>
                  <th className={`${th} text-right`}>TOTAL COMPRADO</th>
                  <th className={`${th} text-right`}>DESC. USADOS</th>
                  <th className={th}>ESTADO</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {list.map((c) => {
                  const s = stat(c.id)
                  const k = (c.customer_codes ?? []).find((x) => x.active) ?? (c.customer_codes ?? [])[0]
                  const isKExpired = Boolean(
                    k?.expires_at &&
                      !isNaN(new Date(k.expires_at.includes('T') ? k.expires_at : `${k.expires_at}T23:59:59`).getTime()) &&
                      new Date(k.expires_at.includes('T') ? k.expires_at : `${k.expires_at}T23:59:59`).getTime() < Date.now(),
                  )
                  return (
                    <tr
                      key={c.id}
                      onClick={() => open(c)}
                      className="cursor-pointer hover:bg-white/[0.02] transition"
                    >
                      <td className={td}>
                        <div className="flex items-center gap-2">
                          <p className="font-semibold text-sand-50">{c.name}</p>
                          {(c.notes?.includes('[TIPO:MAYORISTA]') || (c.customer_codes ?? []).some((k) => k.code.startsWith('MAY-') && !k.expires_at)) ? (
                            <span className="rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30 px-2 py-0.5 text-[10px] font-bold flex items-center gap-1 shrink-0">
                              <Crown size={10} />{' '}
                              {c.wholesale_tier === 2 || (c as any).wholesale_tier === '2' || c.notes?.includes('[NIVEL_MAYORISTA:2]') || (c.customer_codes ?? []).some((k) => k.code.startsWith('MAY-') && ((k as any).wholesale_tier === 2 || (k as any).wholesale_tier === '2'))
                                ? 'Mayorista (Nivel 2)'
                                : 'Al Mayor (Nivel 1)'}
                            </span>
                          ) : (c.customer_codes ?? []).some((k) => k.code.startsWith('MAY-') && k.active && k.expires_at) ? (
                            <span className="rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 px-2 py-0.5 text-[10px] font-bold flex items-center gap-1 shrink-0">
                              <Clock size={10} /> Temporal
                            </span>
                          ) : (
                            <span className="rounded-full bg-white/5 text-sand-200/50 border border-white/10 px-2 py-0.5 text-[10px] shrink-0">
                              Final
                            </span>
                          )}
                          {(c.credit_enabled || c.notes?.includes('[CREDITO:HABILITADO]')) && (
                            <span className="rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-bold flex items-center gap-1 shrink-0">
                              ✓ Crédito
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-sand-200/50">{c.phone ?? 'Sin teléfono'}</p>
                      </td>
                      <td className={td}>
                        {c.nextex_id ? (
                          <div>
                            <span className="font-mono text-xs font-bold text-emerald-400 block">{c.nextex_id}</span>
                            {c.nextex_key_prefix && (
                              <span className="font-mono text-[10px] text-sand-200/50 block">{c.nextex_key_prefix}…</span>
                            )}
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={async (e) => {
                              e.stopPropagation()
                              setGeneratingNextexId(c.id)
                              try {
                                const res = await ensureNextexId(c.id)
                                if (res.success && res.customer) {
                                  toast(`NexTex ID ${res.customer.nextex_id} generado`)
                                  data.reload()
                                } else {
                                  toast(res.error || 'Error al generar NexTex ID', 'err')
                                }
                              } catch (err: any) {
                                toast(err?.message || 'Error al generar NexTex ID', 'err')
                              } finally {
                                setGeneratingNextexId(null)
                              }
                            }}
                            disabled={generatingNextexId === c.id}
                            className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 px-2.5 py-1 text-[11px] font-bold transition active:scale-95 cursor-pointer disabled:opacity-50"
                          >
                            {generatingNextexId === c.id ? 'Generando…' : 'Generar'}
                          </button>
                        )}
                      </td>
                      <td className={`${td} font-mono text-xs text-sand-200/70`}>{k?.code ?? '—'}</td>
                      <td className={td}>
                        {k ? (
                          isKExpired ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2 py-0.5 text-xs font-semibold">
                              Vencido
                            </span>
                          ) : (
                            `${Number(k.discount_percent)}%${Number(k.discount_fixed) > 0 ? ` + ${money(k.discount_fixed)}` : ''}`
                          )
                        ) : '—'}
                      </td>
                      <td className={`${td} text-right tabular-nums font-mono text-sand-200/70`}>
                        {s?.orders_count ?? 0}
                      </td>
                      <td className={`${td} text-right tabular-nums font-mono font-medium text-sand-50`}>
                        {money(s?.total_spent ?? 0)}
                      </td>
                      <td className={`${td} text-right tabular-nums font-mono text-sand-200/60`}>
                        {money(s?.discounts_used ?? 0)}
                      </td>
                      <td className={td}>
                        <Badge tone={c.active ? 'green' : 'gray'}>{c.active ? 'Activo' : 'Inactivo'}</Badge>
                      </td>
                    </tr>
                  )
                })}
                {list.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-12 text-center text-sand-200/40">
                      No hay clientes registrados con este criterio.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </LiquidCard>
      )}

      {edit && (
        <Modal
          title={edit.id ? edit.name || 'Cliente' : 'Nuevo cliente'}
          onClose={() => setEdit(null)}
          wide
          footer={
            <div className="flex items-center justify-between w-full">
              {edit.id && !ro ? (
                <button
                  type="button"
                  className="btn-danger btn-sm font-bold shadow-lift cursor-pointer"
                  onClick={() => setConfirmDelete(true)}
                  disabled={busy}
                >
                  Eliminar cliente
                </button>
              ) : (
                <div />
              )}
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  className="rounded-full border border-white/10 px-4 py-2 text-xs font-semibold text-sand-200 hover:bg-white/10"
                  onClick={() => setEdit(null)}
                  disabled={busy}
                >
                  {ro ? 'Cerrar' : 'Cancelar'}
                </button>
                {!ro && (
                  <button
                    type="button"
                    className="rounded-full bg-army-700 px-5 py-2 text-xs font-semibold text-sand-50 shadow-md hover:bg-army-600"
                    disabled={busy}
                    onClick={save}
                  >
                    {busy ? 'Guardando…' : 'Guardar Cliente'}
                  </button>
                )}
              </div>
            </div>
          }
        >
          <div className="grid gap-4 sm:grid-cols-2">
            {/* SELECTOR TIPO DE CLIENTE */}
            <div className="sm:col-span-2 rounded-2xl border border-white/10 bg-white/[0.02] p-4">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-sand-200/70 mb-2.5">
                Tipo de Cliente
              </label>
              <div className="flex flex-wrap items-center gap-5">
                <label className="flex items-center gap-2 text-xs font-semibold text-sand-100 cursor-pointer">
                  <input
                    type="radio"
                    name="customer_type"
                    value="final"
                    checked={edit.customer_type !== 'wholesale'}
                    onChange={() => setEdit({ ...edit, customer_type: 'final' })}
                    className="accent-emerald-500 h-4 w-4"
                  />
                  <span>🛍️ Cliente Final (Venta al detalle)</span>
                </label>
                <label className="flex items-center gap-2 text-xs font-bold text-purple-900 dark:text-purple-300 cursor-pointer">
                  <input
                    type="radio"
                    name="customer_type"
                    value="wholesale"
                    checked={edit.customer_type === 'wholesale'}
                    onChange={() => setEdit({ ...edit, customer_type: 'wholesale' })}
                    className="accent-purple-600 h-4 w-4"
                  />
                  <span>👑 Cliente Mayorista (Venta al por mayor / B2B)</span>
                </label>
              </div>

              {/* SECCIÓN MAYORISTA CON GENERACIÓN DE CÓDIGO ÚNICO */}
              {edit.customer_type === 'wholesale' && (
                <div className="customer-wholesale-card mt-4 pt-3.5 border-t border-purple-200 dark:border-purple-500/25 rounded-2xl bg-purple-50/90 dark:bg-purple-950/20 p-4 space-y-3.5 border dark:border-0 shadow-sm dark:shadow-none">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <span className="text-xs font-extrabold uppercase tracking-wider text-purple-900 dark:text-purple-300 flex items-center gap-1.5">
                        <Crown size={14} className="text-purple-700 dark:text-purple-400" /> Código Único de Mayorista
                      </span>
                      <p className="text-[11px] text-purple-800/85 dark:text-purple-200/70 mt-0.5 font-medium">
                        Generado exclusivamente por la app. Desbloquea los precios al por mayor en el catálogo.
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleGenerateWholesaleCode}
                      className="btn-generate-wholesale-code rounded-xl border border-purple-700 dark:border-purple-500/40 bg-purple-700 hover:bg-purple-800 text-white font-bold px-3.5 py-1.5 text-xs shadow-sm transition flex items-center gap-1.5 shrink-0 cursor-pointer active:scale-95"
                    >
                      <Wand2 size={13} className="text-amber-300 shrink-0" />
                      <span className="text-white font-bold">{edit.wholesale_code ? 'Regenerar código' : 'Generar código único'}</span>
                    </button>
                  </div>

                  {edit.wholesale_code ? (
                    <div className="space-y-2.5 pt-1 border-t border-purple-200 dark:border-purple-500/15">
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="rounded-xl border border-purple-300 dark:border-purple-500/40 bg-white dark:bg-black/50 px-3.5 py-1.5 font-mono font-extrabold text-sm text-purple-950 dark:text-purple-300 tracking-wider shadow-sm">
                          {edit.wholesale_code}
                        </div>
                        <button
                          type="button"
                          onClick={() => copyWholesaleLink(edit.wholesale_code)}
                          className="rounded-xl border border-purple-200 bg-white hover:bg-purple-100/70 text-purple-900 dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10 dark:text-sand-100 px-3 py-1.5 text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer shadow-sm"
                        >
                          <Copy size={13} /> Copiar link de catálogo
                        </button>
                        {edit.phone && (() => {
                          const origin = typeof window !== 'undefined' ? window.location.origin : 'https://infinitesmells.com'
                          const companySlug = company?.slug && company.slug !== 'infinite-smells' ? company.slug : ''
                          const catalogPath = companySlug ? `/catalogo/${companySlug}` : '/catalogo'
                          const businessName = company?.name || 'Infinite Smells'
                          const link = `${origin}${catalogPath}?mayorista=${edit.wholesale_code}`
                          return (
                            <a
                              target="_blank"
                              rel="noopener noreferrer"
                              href={`https://wa.me/${edit.phone.replace(/\D/g, '')}?text=${encodeURIComponent(`Hola ${edit.name}, aquí tienes tu acceso exclusivo al catálogo al por mayor de ${businessName} con tu código único ${edit.wholesale_code}: ${link}`)}`}
                              className="rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 py-1.5 text-xs font-semibold transition flex items-center gap-1.5 shadow-sm"
                            >
                              <MessageCircle size={13} /> Enviar por WhatsApp
                            </a>
                          )
                        })()}
                      </div>
                      {(() => {
                        const origin = typeof window !== 'undefined' ? window.location.origin : 'https://infinitesmells.com'
                        const companySlug = company?.slug && company.slug !== 'infinite-smells' ? company.slug : ''
                        const catalogPath = companySlug ? `/catalogo/${companySlug}` : '/catalogo'
                        return (
                          <p className="text-[11px] font-mono text-purple-900/80 dark:text-purple-300/80 truncate font-semibold">
                            Link directo: {origin}{catalogPath}?mayorista={edit.wholesale_code}
                          </p>
                        )
                      })()}
                    </div>
                  ) : (
                    <div className="rounded-xl border border-dashed border-purple-300 dark:border-purple-500/30 bg-white/70 dark:bg-transparent p-3 text-center text-xs text-purple-900 dark:text-purple-200/70 font-medium">
                      Haz clic en <strong className="text-purple-950 dark:text-white font-bold">"Generar código único"</strong> para asignarle su código mayorista.
                    </div>
                  )}

                  {/* SELECTOR DE NIVEL MAYORISTA */}
                  <div className="pt-2.5 border-t border-purple-200 dark:border-purple-500/20 space-y-2">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-purple-950 dark:text-purple-300">
                      Nivel de Precio Mayorista Asignado *
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setEdit({ ...edit, wholesale_tier: 1 })}
                        className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                          edit.wholesale_tier === 1
                            ? 'border-purple-700 bg-purple-700 text-white shadow-sm font-bold'
                            : 'border-purple-200 dark:border-white/10 bg-white dark:bg-white/5 text-purple-950 dark:text-sand-100 hover:bg-purple-100/50'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-extrabold">Nivel 1: Al Mayor</span>
                          <span className="text-[10px] font-mono opacity-80">Precio Al Mayor</span>
                        </div>
                        <p className="text-[10px] mt-1 opacity-80 leading-snug">
                          El cliente ve el <strong>Precio Al Mayor</strong> estándar del producto.
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => setEdit({ ...edit, wholesale_tier: 2 })}
                        className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                          edit.wholesale_tier === 2
                            ? 'border-purple-700 bg-purple-700 text-white shadow-sm font-bold'
                            : 'border-purple-200 dark:border-white/10 bg-white dark:bg-white/5 text-purple-950 dark:text-sand-100 hover:bg-purple-100/50'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-extrabold">Nivel 2: Mayorista</span>
                          <span className="text-[10px] font-mono opacity-80">Precio Mayorista</span>
                        </div>
                        <p className="text-[10px] mt-1 opacity-80 leading-snug">
                          El cliente ve el segundo <strong>Precio Mayorista</strong> (con respaldo en Al Mayor si está vacío).
                        </p>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* CÓDIGO TEMPORAL PARA PROSPECTO */}
              {edit.customer_type !== 'wholesale' && (
                <div className="mt-4 pt-3.5 border-t border-amber-200 dark:border-amber-500/25 rounded-2xl bg-amber-50/90 dark:bg-amber-950/20 p-4 space-y-3.5 border dark:border-0 shadow-sm dark:shadow-none">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <span className="text-xs font-extrabold uppercase tracking-wider text-amber-900 dark:text-amber-300 flex items-center gap-1.5">
                        <Clock size={14} className="text-amber-700 dark:text-amber-400" /> Código temporal para prospecto
                      </span>
                      <p className="text-[11px] text-amber-800/85 dark:text-amber-200/70 mt-0.5 font-medium">
                        Comparte el catálogo al por mayor con alguien que aún no es cliente. El código vence solo en la fecha elegida.
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={busy || !edit.id}
                      onClick={handleGenerateTempCode}
                      className="rounded-xl border border-amber-700 dark:border-amber-500/40 bg-amber-600 hover:bg-amber-700 text-white font-bold px-3.5 py-1.5 text-xs shadow-sm transition flex items-center gap-1.5 shrink-0 cursor-pointer active:scale-95 disabled:opacity-50"
                    >
                      <Wand2 size={13} className="text-amber-100 shrink-0" />
                      <span className="text-white font-bold">{edit.tempCode ? 'Generar uno nuevo' : 'Generar código temporal'}</span>
                    </button>
                  </div>

                  {!edit.id ? (
                    <div className="rounded-xl border border-dashed border-amber-300 dark:border-amber-500/30 bg-white/70 dark:bg-transparent p-3 text-center text-xs text-amber-900 dark:text-amber-200/70 font-medium">
                      Guarda el cliente primero para generar su código temporal.
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-amber-950 dark:text-amber-300">Vigencia</span>
                        {([1, 3, 7, 30] as const).map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => setEdit({ ...edit, tempDays: d })}
                            className={`rounded-full border px-3 py-1 text-xs font-bold transition cursor-pointer ${
                              edit.tempDays === d
                                ? 'border-amber-700 bg-amber-600 text-white shadow-sm'
                                : 'border-amber-200 dark:border-white/10 bg-white dark:bg-white/5 text-amber-950 dark:text-sand-100 hover:bg-amber-100/50'
                            }`}
                          >
                            {d === 1 ? '24 horas' : `${d} días`}
                          </button>
                        ))}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setEdit({ ...edit, wholesale_tier: 1 })}
                          className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                            edit.wholesale_tier === 1
                              ? 'border-amber-700 bg-amber-600 text-white shadow-sm font-bold'
                              : 'border-amber-200 dark:border-white/10 bg-white dark:bg-white/5 text-amber-950 dark:text-sand-100 hover:bg-amber-100/50'
                          }`}
                        >
                          <span className="text-xs font-extrabold">Nivel 1: Al Mayor</span>
                          <p className="text-[10px] mt-0.5 opacity-80 leading-snug">El prospecto ve el <strong>Precio Al Mayor</strong> estándar.</p>
                        </button>
                        <button
                          type="button"
                          onClick={() => setEdit({ ...edit, wholesale_tier: 2 })}
                          className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                            edit.wholesale_tier === 2
                              ? 'border-amber-700 bg-amber-600 text-white shadow-sm font-bold'
                              : 'border-amber-200 dark:border-white/10 bg-white dark:bg-white/5 text-amber-950 dark:text-sand-100 hover:bg-amber-100/50'
                          }`}
                        >
                          <span className="text-xs font-extrabold">Nivel 2: Mayorista</span>
                          <p className="text-[10px] mt-0.5 opacity-80 leading-snug">El prospecto ve el segundo <strong>Precio Mayorista</strong>.</p>
                        </button>
                      </div>

                      {edit.tempCode ? (
                        <div className="space-y-2.5 pt-1 border-t border-amber-200 dark:border-amber-500/15">
                          <div className="flex flex-wrap items-center gap-2">
                            <div className="rounded-xl border border-amber-300 dark:border-amber-500/40 bg-white dark:bg-black/50 px-3.5 py-1.5 font-mono font-extrabold text-sm text-amber-950 dark:text-amber-300 tracking-wider shadow-sm">
                              {edit.tempCode.code}
                            </div>
                            <span className="text-xs font-bold text-amber-900 dark:text-amber-200">
                              {new Date(edit.tempCode.expires_at).getTime() < Date.now()
                                ? `Venció el ${fmtDate(edit.tempCode.expires_at)}`
                                : `Vence: ${fmtDate(edit.tempCode.expires_at)}`}
                            </span>
                            <button
                              type="button"
                              onClick={() => copyWholesaleLink(edit.tempCode?.code || '')}
                              className="rounded-xl border border-amber-200 bg-white hover:bg-amber-100/70 text-amber-900 dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10 dark:text-sand-100 px-3 py-1.5 text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer shadow-sm"
                            >
                              <Copy size={13} /> Copiar link de catálogo
                            </button>
                            {edit.phone && edit.tempCode && (() => {
                              const origin = typeof window !== 'undefined' ? window.location.origin : 'https://infinitesmells.com'
                              const companySlug = company?.slug && company.slug !== 'infinite-smells' ? company.slug : ''
                              const catalogPath = companySlug ? `/catalogo/${companySlug}` : '/catalogo'
                              const businessName = company?.name || 'Infinite Smells'
                              const link = `${origin}${catalogPath}?mayorista=${edit.tempCode?.code || ''}`
                              return (
                                <a
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  href={`https://wa.me/${edit.phone.replace(/\D/g, '')}?text=${encodeURIComponent(`Hola ${edit.name}, te comparto el catálogo al por mayor de ${businessName} con tu código temporal ${edit.tempCode?.code || ''} (válido hasta ${fmtDate(edit.tempCode?.expires_at || '')}): ${link}`)}`}
                                  className="rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 py-1.5 text-xs font-semibold transition flex items-center gap-1.5 shadow-sm"
                                >
                                  <MessageCircle size={13} /> Enviar por WhatsApp
                                </a>
                              )
                            })()}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={handleRevokeTempCode}
                              className="rounded-xl border border-red-200 bg-white hover:bg-red-50 text-red-700 dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10 dark:text-red-300 px-3 py-1.5 text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer shadow-sm disabled:opacity-50"
                            >
                              Revocar
                            </button>
                          </div>
                          {(() => {
                            const origin = typeof window !== 'undefined' ? window.location.origin : 'https://infinitesmells.com'
                            const companySlug = company?.slug && company.slug !== 'infinite-smells' ? company.slug : ''
                            const catalogPath = companySlug ? `/catalogo/${companySlug}` : '/catalogo'
                            return (
                              <p className="text-[11px] font-mono text-amber-900/80 dark:text-amber-300/80 truncate font-semibold">
                                Link directo: {origin}{catalogPath}?mayorista={edit.tempCode?.code || ''}
                              </p>
                            )
                          })()}
                        </div>
                      ) : (
                        <div className="rounded-xl border border-dashed border-amber-300 dark:border-amber-500/30 bg-white/70 dark:bg-transparent p-3 text-center text-xs text-amber-900 dark:text-amber-200/70 font-medium">
                          Sin código temporal activo. Elige la vigencia y el nivel y genera uno.
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>

            <Field label="Nombre del Cliente *">
              <input
                className="field"
                disabled={ro}
                value={edit.name}
                onChange={(e) => setEdit({ ...edit, name: e.target.value })}
                placeholder="Ej: Laura Martínez"
              />
            </Field>
            <Field label="Teléfono de Contacto">
              <input
                className="field"
                disabled={ro}
                inputMode="tel"
                value={edit.phone}
                onChange={(e) => setEdit({ ...edit, phone: e.target.value })}
                placeholder="809-555-0000"
              />
            </Field>
            <Field label="Notas Internas" className="sm:col-span-2">
              <input
                className="field"
                disabled={ro}
                value={edit.notes}
                onChange={(e) => setEdit({ ...edit, notes: e.target.value })}
                placeholder="Preferencias aromáticas, cumpleaños..."
              />
            </Field>

            {/* DESCUENTO ASIGNADO AUTOMÁTICO (SOLO CLIENTES DETALLE / NO MAYORISTAS) */}
            {edit.customer_type !== 'wholesale' && (
              <Field label="Descuento automático asignado (%)" className="sm:col-span-2">
                <div className="relative">
                  <input
                    className="field !py-2 text-xs font-mono font-bold text-emerald-400"
                    type="number"
                    min="0"
                    max="100"
                    step="1"
                    disabled={ro}
                    value={edit.discount_percent}
                    onChange={(e) => setEdit({ ...edit, discount_percent: e.target.value })}
                    placeholder="0"
                  />
                  <span className="absolute right-3.5 top-2 text-xs font-bold text-sand-200/50 pointer-events-none">
                    %
                  </span>
                </div>
                <p className="text-[10px] text-sand-200/50 mt-1">
                  Se aplicará automáticamente sobre el total de la venta o cotización al seleccionar a este cliente.
                </p>
              </Field>
            )}

            {/* OPCIONES DE CRÉDITO Y FIADO */}
            <div className="sm:col-span-2 rounded-2xl border border-white/10 bg-white/[0.02] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <span className="block text-xs font-bold text-sand-50">
                    Habilitar crédito / fiado para este cliente
                  </span>
                  <p className="text-[11px] text-sand-200/50 mt-0.5">
                    Permite seleccionar a este cliente en ventas a crédito en el POS. Si se deshabilita más adelante, todas sus deudas y cuentas por cobrar históricas se conservarán intactas.
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0 ml-3">
                  <input
                    type="checkbox"
                    disabled={ro}
                    checked={edit.credit_enabled}
                    onChange={(e) => setEdit({ ...edit, credit_enabled: e.target.checked })}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-white/10 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
                </label>
              </div>

              {edit.credit_enabled && (
                <div className="pt-2 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field label="Límite de crédito opcional (RD$)">
                    <input
                      className="field !py-2 text-xs"
                      type="number"
                      disabled={ro}
                      value={edit.credit_limit}
                      onChange={(e) => setEdit({ ...edit, credit_limit: e.target.value })}
                      placeholder="Sin límite"
                    />
                  </Field>
                </div>
              )}
            </div>

            <label className="flex items-center gap-2 text-xs text-sand-200/80 cursor-pointer pt-1">
              <input
                type="checkbox"
                className="h-4 w-4 rounded accent-army-600"
                disabled={ro}
                checked={edit.active}
                onChange={(e) => setEdit({ ...edit, active: e.target.checked })}
              />
              <span>Cliente activo</span>
            </label>
          </div>

          {isManager && (
            <div className="mt-6 border-t border-white/[0.08] pt-6">
              <div className="mb-3 flex items-center justify-between">
                <p className="text-[11px] font-bold uppercase tracking-wider text-sand-200/50">
                  Códigos de Descuento Asignados
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs text-stone-700 hover:bg-stone-50 transition flex items-center gap-1 dark:border-white/10 dark:bg-white/[0.03] dark:text-sand-200 dark:hover:bg-white/10 font-bold shadow-sm"
                    onClick={() =>
                      setEdit({
                        ...edit,
                        codes: [...edit.codes, { code: '', percent: '10', fixed: '0', active: true, expires: '' }],
                      })
                    }
                  >
                    <Plus size={13} /> Código manual
                  </button>
                  <button
                    type="button"
                    className="rounded-xl border border-emerald-600 bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs text-white transition flex items-center gap-1 shadow-sm font-bold active:scale-95"
                    onClick={() => generate()}
                  >
                    <Wand2 size={13} /> Generar código
                  </button>
                </div>
              </div>
              {edit.codes.length === 0 && (
                <p className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 text-xs text-sand-200/40">
                  Este cliente aún no tiene un código de descuento asignado.
                </p>
              )}
              <div className="space-y-3">
                {edit.codes.map((c, i) => (
                  <div
                    key={c.id ?? `new-${i}`}
                    className="grid gap-3 rounded-2xl border border-white/10 bg-white/[0.02] p-4 sm:grid-cols-[1.3fr_.7fr_.9fr_1fr_auto] sm:items-end"
                  >
                    <Field label="Código">
                      <div className="flex gap-1.5">
                        <input
                          className="field !border-white/10 !bg-white/5 !text-sand-50 !py-2 font-mono uppercase text-xs"
                          value={c.code}
                          onChange={(e) => patchCode(i, { code: e.target.value })}
                        />
                        <button
                          type="button"
                          className="rounded-xl border border-white/10 bg-white/[0.04] px-2.5 text-sand-200 hover:bg-white/10"
                          onClick={() => generate(i)}
                          aria-label="Generar código nuevo"
                        >
                          <Wand2 size={13} />
                        </button>
                      </div>
                    </Field>
                    <Field label="% Descuento">
                      <input
                        className="field !border-white/10 !bg-white/5 !text-sand-50 !py-2 text-xs"
                        type="number"
                        min="0"
                        max="100"
                        step="0.5"
                        value={c.percent}
                        onChange={(e) => patchCode(i, { percent: e.target.value })}
                      />
                    </Field>
                    <Field label="Fijo (RD$)">
                      <input
                        className="field !border-white/10 !bg-white/5 !text-sand-50 !py-2 text-xs"
                        type="number"
                        min="0"
                        step="1"
                        value={c.fixed}
                        onChange={(e) => patchCode(i, { fixed: e.target.value })}
                      />
                    </Field>
                    <Field label="Vence (opcional)">
                      <input
                        className="field !border-white/10 !bg-white/5 !text-sand-50 !py-2 text-xs"
                        type="date"
                        value={c.expires}
                        onChange={(e) => patchCode(i, { expires: e.target.value })}
                      />
                    </Field>
                    <label className="flex items-center gap-2 pb-2.5 text-xs text-sand-200/80 cursor-pointer">
                      <input
                        type="checkbox"
                        className="h-4 w-4 rounded accent-army-600"
                        checked={c.active}
                        onChange={(e) => patchCode(i, { active: e.target.checked })}
                      />
                      {c.expires && !isNaN(new Date(`${c.expires}T23:59:59`).getTime()) && new Date(`${c.expires}T23:59:59`).getTime() < Date.now() ? (
                        <span className="font-bold text-amber-300 bg-amber-500/20 border border-amber-500/30 px-2 py-0.5 rounded-full text-[10px]">Vencido</span>
                      ) : (
                        <span>{c.active ? 'Activo' : 'Inactivo'}</span>
                      )}
                    </label>
                  </div>
                ))}
              </div>
            </div>
          )}

          {edit.id && (hist.data ?? []).length > 0 && (
            <div className="mt-6 border-t border-white/[0.08] pt-6">
              <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-sand-200/50">Últimos Pedidos</p>
              <ul className="space-y-2 text-xs">
                {(hist.data ?? []).map((o) => (
                  <li
                    key={o.id}
                    className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.02] p-2.5"
                  >
                    <span>
                      #{o.order_number} · <span className="text-sand-200/50">{fmtDate(o.created_at)}</span>
                    </span>
                    <span className="flex items-center gap-2">
                      <Badge tone={statusTone(o.status)}>{STATUS_LABEL[o.status]}</Badge>
                      <span className="tabular-nums font-mono font-bold text-sand-50">{money(o.total)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Modal>
      )}

      {/* MODAL DE CONFIRMACIÓN DE ELIMINACIÓN DE CLIENTE */}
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
                className="btn-danger btn-sm font-bold shadow-lift cursor-pointer"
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
    </div>
  )
}
