import type { ReactNode } from 'react'
import { AdminShell } from '@/components/admin/AdminShell'

export const metadata = { title: 'Panel · Infinite Smells', robots: { index: false, follow: false } }

export default function PanelLayout({ children }: { children: ReactNode }) {
  return <AdminShell>{children}</AdminShell>
}
