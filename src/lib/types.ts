export type Role = 'admin' | 'manager' | 'employee'
export type OrderStatus = 'pending' | 'confirmed' | 'preparing' | 'shipped' | 'delivered' | 'cancelled'

export type SensitivePermission =
  | 'VIEW_COST'
  | 'VIEW_PROFIT'
  | 'VIEW_FINANCIALS'
  | 'VIEW_EXPENSES'
  | 'VIEW_CASH'
  | 'VIEW_COMMISSIONS'
  | 'VIEW_EMPLOYEE_DATA'

export interface Company {
  id: string
  slug: string
  name: string
  legal_name?: string | null
  rnc?: string | null
  email?: string | null
  phone?: string | null
  address?: string | null
  logo_url?: string | null
  currency: string
  tax_percentage: number
  plan_id?: string | null
  status: 'active' | 'suspended' | 'inactive'
  settings?: Record<string, unknown>
  active_template_id?: string | null
  active_template?: VisualTemplate | null
  created_at: string
  updated_at?: string
}

export interface VisualTemplate {
  id: string
  name: string
  description?: string | null
  logo_url?: string | null
  primary_color: string
  secondary_color?: string | null
  accent_color?: string | null
  font_family?: string | null
  banner_url?: string | null
  preview_url?: string | null
  is_active: boolean
  created_at?: string
  updated_at?: string
}

export interface CompanyTemplate {
  company_id: string
  template_id: string
  created_at?: string
  template?: VisualTemplate
}

export interface SaaSPlan {
  id: string
  name: string
  description?: string | null
  price_monthly: number
  max_users: number
  max_stores: number
  max_products: number
  features: Record<string, boolean>
  active: boolean
}

export interface CompanyFeature {
  company_id: string
  module_key: string
  enabled: boolean
  config?: Record<string, unknown>
}

export interface CustomRole {
  id: string
  company_id: string
  name: string
  description?: string | null
  is_system: boolean
  created_at: string
  permissions?: RolePermission[]
}

export interface RolePermission {
  id: string
  role_id: string
  module: string
  can_view: boolean
  can_create: boolean
  can_edit: boolean
  can_delete: boolean
  can_approve: boolean
  can_export: boolean
  view_cost?: boolean
  view_profit?: boolean
  view_cash?: boolean
  view_other_employees?: boolean
  custom_rules?: Record<string, unknown>
}

export interface UserCompanyAccess {
  id: string
  user_id: string
  company_id: string
  role_id?: string | null
  is_owner: boolean
  is_super_admin: boolean
  active: boolean
  created_at: string
  company?: Company
  role?: CustomRole
}

export interface Profile {
  id: string
  email: string | null
  full_name: string | null
  role: Role
  active: boolean
  default_company_id?: string | null
  is_super_admin?: boolean
}

export interface Store {
  id: string
  company_id?: string | null
  name: string
  slug: string
  is_online: boolean
  active: boolean
}

export interface Category {
  id: string
  company_id?: string | null
  name: string
  slug: string
  sort_order: number
  active: boolean
}

export interface DecantOption {
  size: '5ml' | '10ml'
  price: number
  productId: string
  availableQty: number
}

export interface CatalogProduct {
  id: string
  company_id?: string | null
  sku: string
  slug: string
  name: string
  brand: string | null
  description: string | null
  notes?: string | null
  image_url: string | null
  price: number
  wholesale_price?: number | null
  wholesale_price_2?: number | null
  original_price?: number | null
  discount_percent?: number | null
  featured: boolean
  category_id: string | null
  category_slug: string | null
  category_name: string | null
  in_stock: boolean
  availability: 'in' | 'low' | 'out'
  has_decants?: boolean
  remaining_ml?: number
  decants?: {
    size5ml?: DecantOption
    size10ml?: DecantOption
  }
  size_type?: 'liquid' | 'superior' | 'inferior' | null
  size_value?: string | null
  parent_id?: string | null
  variants?: CatalogProduct[]
  variant_count?: number
}

export interface Product {
  id: string
  company_id?: string | null
  sku: string
  slug: string
  name: string
  brand: string | null
  description: string | null
  notes?: string | null
  category_id: string | null
  price: number
  wholesale_price?: number | null
  wholesale_price_2?: number | null
  original_price?: number | null
  discount_percent?: number | null
  image_url: string | null
  active: boolean
  featured: boolean
  size_type?: 'liquid' | 'superior' | 'inferior' | null
  size_value?: string | null
  parent_id?: string | null
  variants?: Product[]
  variant_count?: number
}

export function formatProductSize(size_type?: string | null, size_value?: string | null): string | null {
  if (!size_type || !size_value) return null
  const val = String(size_value).trim()
  if (!val) return null
  if (size_type === 'liquid') {
    return `${val} ml`
  }
  if (size_type === 'superior') {
    return `Talla ${val}`
  }
  if (size_type === 'inferior') {
    return `Talla ${val}`
  }
  return val
}

export interface Customer {
  id: string
  company_id?: string | null
  name: string
  phone: string | null
  notes: string | null
  customer_type?: 'final' | 'wholesale'
  wholesale_code?: string | null
  wholesale_tier?: 1 | 2 | null
  discount_percent?: number | null
  credit_enabled?: boolean
  credit_limit?: number | null
  nextex_id?: string | null
  nextex_api_key?: string | null
  nextex_key_prefix?: string | null
  active: boolean
  created_at: string
}

export interface CustomerCode {
  id: string
  company_id?: string | null
  customer_id: string
  code: string
  code_norm: string
  wholesale_tier?: 1 | 2 | null
  discount_percent: number
  discount_fixed: number
  active: boolean
  expires_at: string | null
}

export interface Supplier {
  id: string
  company_id: string
  name: string
  rnc?: string | null
  contact_name?: string | null
  phone?: string | null
  email?: string | null
  address?: string | null
  notes?: string | null
  active: boolean
  created_at: string
}

export interface PurchaseOrder {
  id: string
  company_id: string
  store_id: string
  supplier_id?: string | null
  order_number: number
  status: 'draft' | 'ordered' | 'received' | 'cancelled'
  subtotal: number
  tax: number
  total: number
  notes?: string | null
  created_by?: string | null
  created_at: string
  received_at?: string | null
  items?: PurchaseOrderItem[]
  supplier?: Supplier
}

export interface PurchaseOrderItem {
  id: string
  purchase_id: string
  product_id: string
  quantity_ordered: number
  quantity_received: number
  unit_cost: number
  subtotal: number
  product?: {
    name: string
    sku: string | null
    brand: string | null
  }
}

export interface Expense {
  id: string
  company_id: string
  store_id: string
  category: string
  concept: string
  amount: number
  payment_method: string
  beneficiary?: string | null
  reference?: string | null
  receipt_url?: string | null
  notes?: string | null
  created_by?: string | null
  created_at: string
}

export interface CashShift {
  id: string
  company_id: string
  store_id: string
  user_id: string
  initial_cash: number
  expected_cash: number
  actual_cash?: number | null
  difference?: number | null
  status: 'open' | 'closed'
  opened_at: string
  closed_at?: string | null
  notes?: string | null
  movements?: CashMovement[]
}

export interface CashMovement {
  id: string
  shift_id: string
  type: 'in' | 'out'
  amount: number
  reason: string
  created_at: string
}

export interface AuditLog {
  id: string
  company_id: string
  user_id?: string | null
  store_id?: string | null
  action: string
  module: string
  entity_id?: string | null
  ip_address?: string | null
  old_values?: Record<string, unknown> | null
  new_values?: Record<string, unknown> | null
  created_at: string
}

export interface OrderItem {
  id: string
  order_id: string
  product_id: string | null
  product_name: string
  sku: string | null
  unit_price: number
  quantity: number
}

export interface Order {
  id: string
  company_id?: string | null
  order_number: number
  source: 'catalog' | 'pos'
  store_id: string
  customer_id: string | null
  code_used: string | null
  customer_name: string
  customer_phone: string | null
  delivery_method: 'pickup' | 'delivery'
  address: string | null
  notes: string | null
  payment_method: string | null
  payment_reference?: string | null
  receipt_url?: string | null
  subtotal: number
  discount_percent: number
  discount_fixed: number
  discount_amount: number
  shipping: number
  total: number
  status: OrderStatus
  stock_committed: boolean
  whatsapp_number: string | null
  created_by: string | null
  created_at: string
  order_items?: OrderItem[]
}

export interface PricedLine {
  product_id: string
  name: string
  sku: string | null
  unit_price: number
  quantity: number
  line_total: number
}

export interface Priced {
  ok: boolean
  error?: string
  lines: PricedLine[]
  issues: { product_id: string; name: string; available: number }[]
  subtotal: number
  discount_percent: number
  discount_fixed: number
  discount_amount: number
  shipping: number
  total: number
}

export interface ShippingRates {
  delivery: number
  otherCity: number
  sfm?: number
}

export interface BankAccount {
  id: string
  bank: string
  type: string
  account: string
  holder: string
  cedula: string
}

export interface TemplateBranding {
  id: string
  name: string
  logoUrl?: string | null
  primaryColor: string
  secondaryColor?: string | null
  accentColor?: string | null
  fontFamily?: string | null
  bannerUrl?: string | null
}

export interface PublicSettings {
  name: string
  whatsapp: string
  logoUrl?: string
  slogan?: string
  instagramUrl?: string
  tiktokUrl?: string
  facebookUrl?: string
  shippingFee: number
  shippingRates: ShippingRates
  wholesaleMinUnits?: number
  wholesaleMinAmount?: number
  wholesaleEnabled?: boolean
  bankAccounts?: BankAccount[]
  template?: TemplateBranding | null
}

export const STATUS_LABEL: Record<OrderStatus, string> = {
  pending: 'Pendiente',
  preparing: 'Preparando',
  shipped: 'Enviado',
  delivered: 'Entregado',
  cancelled: 'Cancelado',
  confirmed: 'Confirmado',
}

// Las 5 opciones principales de estado del pedido solicitadas
export const STATUS_ORDER: OrderStatus[] = ['pending', 'preparing', 'shipped', 'delivered', 'cancelled']

// Opciones de transición sugeridas entre estados
export const NEXT_STATUS: Record<OrderStatus, OrderStatus[]> = {
  pending: ['preparing', 'shipped', 'delivered', 'cancelled'],
  confirmed: ['preparing', 'shipped', 'delivered', 'cancelled'],
  preparing: ['shipped', 'delivered', 'cancelled', 'pending'],
  shipped: ['delivered', 'cancelled', 'preparing'],
  delivered: ['cancelled', 'shipped'],
  cancelled: ['pending', 'preparing'],
}

export interface InvoiceLine {
  description: string
  quantity: number
  unit_price: number
  amount: number
  sku?: string | null
}

export interface InvoiceData {
  company: {
    name: string
    logo_url?: string | null
    phone?: string | null
    address?: string | null
    rnc?: string | null
  }
  customer: {
    name: string
    phone?: string | null
  }
  lines: InvoiceLine[]
  subtotal: number
  discount: number
  total: number
  payment_method?: string | null
  notes?: string | null
  validity_note?: string | null
}

export interface Invoice {
  id: string
  company_id: string
  movement_id: string
  type: 'venta' | 'cotizacion'
  number: string
  issued_at: string
  data: InvoiceData
  created_at?: string
}
