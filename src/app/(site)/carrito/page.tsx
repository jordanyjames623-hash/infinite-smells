import type { Metadata } from 'next'
import { getPublicSettings } from '@/lib/data'
import { CartView } from '@/components/site/CartView'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Carrito de Compras' }

export default async function CartPage({
  searchParams,
}: {
  searchParams: { empresa?: string; c?: string }
}) {
  const companySlug = searchParams?.empresa || searchParams?.c
  const settings = await getPublicSettings(companySlug)
  return (
    <div className="mx-auto max-w-6xl px-6 pb-24 pt-32 sm:pt-36">
      <p className="eyebrow">Tu pedido</p>
      <h1 className="mb-8 mt-3 font-display text-5xl font-semibold text-army-950 sm:text-6xl">Carrito</h1>
      <CartView
        whatsapp={settings.whatsapp}
        business={settings.name}
        shippingRates={settings.shippingRates}
        bankAccounts={settings.bankAccounts}
      />
    </div>
  )
}
