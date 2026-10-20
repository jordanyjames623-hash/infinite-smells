'use client'

import { createContext, useContext } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Company, Profile, Role, RolePermission, Store } from '@/lib/types'

export interface AdminCtx {
  supabase: SupabaseClient
  profile: Profile
  role: Role
  isManager: boolean
  isAdmin: boolean
  isSuperAdmin: boolean
  isOwner: boolean
  company: Company | null
  companies: Company[]
  companyId: string
  setCompanyId: (id: string) => void
  stores: Store[]
  myStores: Store[]
  storeId: string
  setStoreId: (id: string) => void
  reloadStores: () => void
  reloadCompany: () => void
  toast: (msg: string, kind?: 'ok' | 'err') => void
  can: (module: string, action?: 'view' | 'create' | 'edit' | 'delete' | 'approve' | 'export') => boolean
  canViewCost: boolean
  canViewProfit: boolean
  canViewCash: boolean
  canViewFinancials: boolean
  planId: string
  planName: string
  planLimits: {
    max_users: number
    max_stores: number
    max_products: number
  }
  planFeatures: Record<string, boolean>
  permissions: Record<string, RolePermission>
  activeTemplate?: import('@/lib/types').VisualTemplate | null
}

export const AdminContext = createContext<AdminCtx | null>(null)

export function useAdmin(): AdminCtx {
  const c = useContext(AdminContext)
  if (!c) throw new Error('useAdmin debe usarse dentro del panel')
  return c
}
