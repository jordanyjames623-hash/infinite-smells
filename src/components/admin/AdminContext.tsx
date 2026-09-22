'use client'

import { createContext, useContext } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Profile, Role, Store } from '@/lib/types'

export interface AdminCtx {
  supabase: SupabaseClient
  profile: Profile
  role: Role
  isManager: boolean
  isAdmin: boolean
  stores: Store[]
  myStores: Store[]
  storeId: string
  setStoreId: (id: string) => void
  reloadStores: () => void
  toast: (msg: string, kind?: 'ok' | 'err') => void
}

export const AdminContext = createContext<AdminCtx | null>(null)

export function useAdmin(): AdminCtx {
  const c = useContext(AdminContext)
  if (!c) throw new Error('useAdmin debe usarse dentro del panel')
  return c
}
