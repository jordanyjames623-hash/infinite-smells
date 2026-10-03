import { redirect } from 'next/navigation'

export default function TiendaRedirectPage({ params }: { params: { slug: string } }) {
  redirect(`/catalogo/${params.slug}`)
}
