import type { SaaSPlan } from './types'

export interface ModuleItem {
  key: string
  label: string
  desc: string
  section: 'Principal' | 'Operaciones' | 'Comercial & Clientes' | 'Gestión & Empresa' | 'Tienda Web & Especiales'
}

// Todas las opciones disponibles en el panel lateral de la plataforma
export const ALL_MODULES: ModuleItem[] = [
  // --- PRINCIPAL ---
  { key: 'dashboard', label: 'Inicio', desc: 'Panel principal de resumen, accesos rápidos y métricas', section: 'Principal' },
  { key: 'portfolio', label: 'Cartera', desc: 'Visualización de clientes, historial de consumo y filtros', section: 'Principal' },
  { key: 'financials', label: 'Ganancia & Balance', desc: 'Estado de resultados, ingresos, costos y ganancia neta', section: 'Principal' },
  { key: 'pos', label: 'Crear venta / Gasto', desc: 'Punto de venta POS de mostrador y registro de gastos', section: 'Principal' },
  { key: 'quotations', label: 'Cotizaciones', desc: 'Presupuestos para clientes sin reservar ni alterar stock', section: 'Principal' },
  { key: 'orders', label: 'Pedidos', desc: 'Control de órdenes web, pickup y mostrador', section: 'Principal' },

  // --- OPERACIONES ---
  { key: 'inventory', label: 'Inventario', desc: 'Existencias físicas por sucursal, kardex y ajustes', section: 'Operaciones' },
  { key: 'products', label: 'Productos', desc: 'Catálogo de fragancias, marcas, precios y códigos de barras', section: 'Operaciones' },
  { key: 'decants', label: 'Decants & Mililitros', desc: 'Deducción en ml por frascos, mermas y viales fraccionados', section: 'Operaciones' },
  { key: 'price_health', label: 'Salud de Precios', desc: 'Alertas de margen mínimo, rentabilidad y costeo dinámico', section: 'Operaciones' },
  { key: 'purchases', label: 'Compras & Proveedores', desc: 'Órdenes de compra, recepción de mercancía y suplidores', section: 'Operaciones' },
  { key: 'shipments_containers', label: 'Cargas & Envíos', desc: 'Prorrateo de fletes marítimos/aéreos e importaciones', section: 'Operaciones' },
  { key: 'cash', label: 'Caja & Turnos', desc: 'Apertura de turno, gaveta de efectivo y movimientos', section: 'Operaciones' },

  // --- COMERCIAL & CLIENTES ---
  { key: 'customers', label: 'Clientes & CRM', desc: 'Directorio de clientes, números de WhatsApp y saldos', section: 'Comercial & Clientes' },
  { key: 'credits', label: 'Cuentas por Cobrar / Pagar', desc: 'Cobranza de créditos a clientes y deudas con proveedores', section: 'Comercial & Clientes' },
  { key: 'commissions', label: 'Comisiones', desc: 'Liquidación de comisiones a empleados sobre ventas', section: 'Comercial & Clientes' },
  { key: 'collaborators', label: 'Colaboradores & B2B', desc: 'Asignación de perfumes a vendedores externos y liquidación', section: 'Comercial & Clientes' },
  { key: 'promotions', label: 'Ofertas & Precios', desc: 'Descuentos por volumen, paquetes y promociones temporales', section: 'Comercial & Clientes' },
  { key: 'discounts', label: 'Cupones', desc: 'Generación de cupones de descuento para marketing', section: 'Comercial & Clientes' },
  { key: 'categories', label: 'Categorías', desc: 'Familias olfativas, marcas y clasificación de productos', section: 'Comercial & Clientes' },

  // --- GESTIÓN & EMPRESA ---
  { key: 'stores', label: 'Sucursales', desc: 'Creación y administración de locales físicos y online', section: 'Gestión & Empresa' },
  { key: 'users', label: 'Empleados', desc: 'Cuentas de acceso, asignación a sucursales y estados', section: 'Gestión & Empresa' },
  { key: 'roles', label: 'Roles & Permisos', desc: 'Matriz de privilegios granulares y restricción de costos', section: 'Gestión & Empresa' },
  { key: 'reports', label: 'Reportes Financieros', desc: 'Gráficos avanzados, ventas por vendedor y exportaciones', section: 'Gestión & Empresa' },
  { key: 'accounting_dgii', label: 'Panel de Contador', desc: 'Formatos 606/607, ITBIS fiscal y retenciones', section: 'Gestión & Empresa' },
  { key: 'audit', label: 'Centro de Auditoría', desc: 'Historial de actividades, logs y trazabilidad de cambios', section: 'Gestión & Empresa' },
  { key: 'data_export', label: 'Importar / Exportar', desc: 'Carga masiva por Excel/CSV y respaldo de información', section: 'Gestión & Empresa' },
  { key: 'settings', label: 'Configuración', desc: 'RNC, moneda, tarifas de delivery y datos fiscales', section: 'Gestión & Empresa' },
  { key: 'support', label: 'Soporte General', desc: 'Centro de ayuda, guías del sistema y tickets de asistencia', section: 'Gestión & Empresa' },

  // --- TIENDA WEB & ESPECIALES ---
  { key: 'catalog_web', label: 'Catálogo Web & Tienda Online', desc: 'Acceso a la tienda virtual pública para compradores', section: 'Tienda Web & Especiales' },
  { key: 'flash_sale', label: 'Modo Venta Flash', desc: 'Cobro rápido sin requerir inventario previo', section: 'Tienda Web & Especiales' },
]

export const ALL_ENABLED_MAP: Record<string, boolean> = ALL_MODULES.reduce(
  (acc, m) => ({ ...acc, [m.key]: true }),
  {} as Record<string, boolean>,
)

export const DEFAULT_PLANS: Record<string, SaaSPlan> = {
  free: {
    id: 'free',
    name: 'Plan Free',
    description: 'Para emprendedores y tiendas pequeñas que inician',
    price_monthly: 0,
    max_users: 1,
    max_stores: 1,
    max_products: 25,
    features: {
      dashboard: true,
      portfolio: true,
      financials: false,
      pos: true,
      quotations: true,
      orders: true,
      inventory: true,
      products: true,
      decants: false,
      price_health: false,
      purchases: false,
      shipments_containers: false,
      cash: false,
      customers: true,
      credits: false,
      commissions: false,
      collaborators: false,
      promotions: false,
      discounts: false,
      categories: true,
      stores: false,
      users: false,
      roles: false,
      reports: false,
      accounting_dgii: false,
      audit: false,
      data_export: false,
      settings: false,
      support: true,
      catalog_web: true,
      flash_sale: false,
    },
    active: true,
  },
  pro: {
    id: 'pro',
    name: 'Plan Pro',
    description: 'Para perfumerías en crecimiento y tiendas con sucursales',
    price_monthly: 1950,
    max_users: 3,
    max_stores: 2,
    max_products: 400,
    features: {
      dashboard: true,
      portfolio: true,
      financials: true,
      pos: true,
      quotations: true,
      orders: true,
      inventory: true,
      products: true,
      decants: true,
      price_health: true,
      purchases: true,
      shipments_containers: false,
      cash: true,
      customers: true,
      credits: true,
      commissions: true,
      collaborators: true,
      promotions: true,
      discounts: true,
      categories: true,
      stores: true,
      users: true,
      roles: false,
      reports: true,
      accounting_dgii: false,
      audit: true,
      data_export: true,
      settings: true,
      support: true,
      catalog_web: true,
      flash_sale: true,
    },
    active: true,
  },
  enterprise: {
    id: 'enterprise',
    name: 'Plan Enterprise',
    description: 'Para mayoristas, cadenas de tiendas y operaciones fiscales',
    price_monthly: 3950,
    max_users: 999,
    max_stores: 999,
    max_products: 9999,
    features: { ...ALL_ENABLED_MAP },
    active: true,
  },
}
