import { redirect } from 'next/navigation'

export default function CierreDiaRedirectPage() {
  redirect('/admin/caja?tab=cierre_z')
}
