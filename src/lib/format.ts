const nf = new Intl.NumberFormat('es-DO', { minimumFractionDigits: 0, maximumFractionDigits: 2 })

export const money = (n: number | string | null | undefined) => `RD$${nf.format(Number(n ?? 0))}`

export const slugify = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

export const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString('es-DO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })

export const digits = (s: string) => s.replace(/\D/g, '')

// Números de 10 dígitos se asumen de República Dominicana / NANP (+1)
export function waNumber(raw: string) {
  const d = digits(raw)
  return d.length === 10 ? `1${d}` : d
}

export function waLink(raw: string, text: string) {
  return `https://wa.me/${waNumber(raw)}?text=${encodeURIComponent(text)}`
}

const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export const todayStr = () => ymd(new Date())

export const daysAgoStr = (n: number) => {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return ymd(d)
}
