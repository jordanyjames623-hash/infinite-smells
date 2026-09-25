export type Role = 'admin' | 'manager' | 'employee'
export type OrderStatus = 'pending' | 'confirmed' | 'preparing' | 'shipped' | 'delivered' | 'cancelled'

export interface Profile {
  id: string
  email: string | null
  full_name: string | null
  role: Role
  active: boolean
}

export interface Store {
  id: string
  name: string
  slug: string
  is_online: boolean
  active: boolean
}

export interface Category {
  id: string
  name: string
  slug: string
  sort_order: number
  active: boolean
}

export interface CatalogProduct {
  id: string
  sku: string
  slug: string
  name: string
  brand: string | null
  description: string | null
  notes?: string | null
  image_url: string | null
  price: number
  original_price?: number | null
  discount_percent?: number | null
  featured: boolean
  category_id: string | null
  category_slug: string | null
  category_name: string | null
  in_stock: boolean
  availability: 'in' | 'low' | 'out'
}

export interface Product {
  id: string
  sku: string
  slug: string
  name: string
  brand: string | null
  description: string | null
  notes?: string | null
  category_id: string | null
  price: number
  original_price?: number | null
  discount_percent?: number | null
  image_url: string | null
  active: boolean
  featured: boolean
}

export interface Customer {
  id: string
  name: string
  phone: string | null
  notes: string | null
  active: boolean
  created_at: string
}

export interface CustomerCode {
  id: string
  customer_id: string
  code: string
  code_norm: string
  discount_percent: number
  discount_fixed: number
  active: boolean
  expires_at: string | null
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

export interface PublicSettings {
  name: string
  whatsapp: string
  shippingFee: number
}

export const STATUS_LABEL: Record<OrderStatus, string> = {
  pending: 'Pendiente',
  confirmed: 'Confirmado',
  preparing: 'Preparando',
  shipped: 'Enviado',
  delivered: 'Entregado',
  cancelled: 'Cancelado',
}

export const STATUS_ORDER: OrderStatus[] = ['pending', 'confirmed', 'preparing', 'shipped', 'delivered', 'cancelled']

// Refleja las reglas de la función set_order_status de la base de datos
export const NEXT_STATUS: Record<OrderStatus, OrderStatus[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['preparing', 'shipped', 'delivered', 'cancelled'],
  preparing: ['shipped', 'delivered', 'cancelled'],
  shipped: ['delivered', 'cancelled'],
  delivered: ['cancelled'],
  cancelled: [],
}
