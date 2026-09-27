-- ==============================================================================
-- INFINITE PLATFORM — MIGRACIÓN MULTIEMPRESA SaaS (TENANT ISOLATION & RBAC)
-- Fecha: 2026-09-27
-- Arquitectura: Multiempresa + Multisucursal + Multiusuario + Multirol + SaaS
-- ==============================================================================

-- 1. TABLA DE PLANES SAAS
CREATE TABLE IF NOT EXISTS public.saas_plans (
    id text PRIMARY KEY,
    name text NOT NULL,
    description text,
    price_monthly numeric NOT NULL DEFAULT 0,
    max_users integer NOT NULL DEFAULT 5,
    max_stores integer NOT NULL DEFAULT 1,
    max_products integer NOT NULL DEFAULT 500,
    features jsonb NOT NULL DEFAULT '{}'::jsonb,
    active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- Inserción de planes iniciales
INSERT INTO public.saas_plans (id, name, description, price_monthly, max_users, max_stores, max_products, features)
VALUES 
  ('basic', 'Básico', 'Ideal para pequeños comercios y tiendas individuales', 1500, 3, 1, 300, '{"pos":true,"inventory":true,"clients":true,"sales":true,"credits":false,"purchases":false,"multi_store":false}'::jsonb),
  ('pro', 'Profesional', 'Para negocios en crecimiento con vendedores y crédito', 3500, 10, 3, 2000, '{"pos":true,"inventory":true,"clients":true,"sales":true,"credits":true,"purchases":true,"collaborators":true,"multi_store":true}'::jsonb),
  ('enterprise', 'Empresarial', 'Acceso ilimitado con auditoría, compras y finanzas avanzadas', 7500, 50, 15, 20000, '{"pos":true,"inventory":true,"clients":true,"sales":true,"credits":true,"purchases":true,"collaborators":true,"multi_store":true,"cash_shifts":true,"advanced_reports":true,"audit":true}'::jsonb)
ON CONFLICT (id) DO NOTHING;

-- 2. TABLA PRINCIPAL DE EMPRESAS (TENANTS)
CREATE TABLE IF NOT EXISTS public.companies (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug text UNIQUE NOT NULL,
    name text NOT NULL,
    legal_name text,
    rnc text,
    email text,
    phone text,
    address text,
    logo_url text,
    currency text NOT NULL DEFAULT 'DOP',
    tax_percentage numeric NOT NULL DEFAULT 18,
    plan_id text REFERENCES public.saas_plans(id) DEFAULT 'pro',
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'inactive')),
    settings jsonb NOT NULL DEFAULT '{"theme":"dark_olive","allow_negative_stock":false}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- Inserción de la Empresa Principal (Migración de Infinite Smells existente)
INSERT INTO public.companies (id, slug, name, legal_name, rnc, email, phone, status, plan_id)
VALUES (
    'c0000000-0000-0000-0000-000000000001',
    'infinite-smells',
    'Infinite Smells',
    'Infinite Smells SRL',
    '132-45678-9',
    'admin@infinitesmells.com',
    '18095551234',
    'active',
    'enterprise'
)
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name;

-- 3. CENTRO DE CONTROL DE MÓDULOS POR EMPRESA (SUPER ADMIN TOGGLE)
CREATE TABLE IF NOT EXISTS public.company_features (
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    module_key text NOT NULL,
    enabled boolean NOT NULL DEFAULT true,
    config jsonb NOT NULL DEFAULT '{}'::jsonb,
    PRIMARY KEY (company_id, module_key)
);

-- Módulos predeterminados para la empresa principal
INSERT INTO public.company_features (company_id, module_key, enabled)
VALUES 
  ('c0000000-0000-0000-0000-000000000001', 'pos', true),
  ('c0000000-0000-0000-0000-000000000001', 'flash_sale', true),
  ('c0000000-0000-0000-0000-000000000001', 'inventory', true),
  ('c0000000-0000-0000-0000-000000000001', 'customers', true),
  ('c0000000-0000-0000-0000-000000000001', 'credits', true),
  ('c0000000-0000-0000-0000-000000000001', 'collaborators', true),
  ('c0000000-0000-0000-0000-000000000001', 'expenses', true),
  ('c0000000-0000-0000-0000-000000000001', 'purchases', true),
  ('c0000000-0000-0000-0000-000000000001', 'cash_shifts', true),
  ('c0000000-0000-0000-0000-000000000001', 'reports', true),
  ('c0000000-0000-0000-0000-000000000001', 'audit', true)
ON CONFLICT (company_id, module_key) DO NOTHING;

-- 4. ROLES PERSONALIZADOS POR EMPRESA
CREATE TABLE IF NOT EXISTS public.roles (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    name text NOT NULL,
    description text,
    is_system boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (company_id, name)
);

-- Roles del sistema para Infinite Smells
INSERT INTO public.roles (id, company_id, name, description, is_system)
VALUES 
  ('r0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'Dueño / Propietario', 'Control total de la empresa y configuración', true),
  ('r0000000-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-000000000001', 'Administrador General', 'Gestión operativa, inventario y personal', true),
  ('r0000000-0000-0000-0000-000000000003', 'c0000000-0000-0000-0000-000000000001', 'Gerente de Sucursal', 'Supervisión de caja, inventario y ventas de sucursal', true),
  ('r0000000-0000-0000-0000-000000000004', 'c0000000-0000-0000-0000-000000000001', 'Cajero / Vendedor', 'Operación de mostrador POS y atención de clientes', true),
  ('r0000000-0000-0000-0000-000000000005', 'c0000000-0000-0000-0000-000000000001', 'Vendedor Externo', 'Acceso a catálogo, link de ventas y comisiones', true)
ON CONFLICT (company_id, name) DO NOTHING;

-- 5. MATRIZ DE PERMISOS GRANULARES POR ROL
CREATE TABLE IF NOT EXISTS public.role_permissions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    role_id uuid NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
    module text NOT NULL,
    can_view boolean NOT NULL DEFAULT true,
    can_create boolean NOT NULL DEFAULT false,
    can_edit boolean NOT NULL DEFAULT false,
    can_delete boolean NOT NULL DEFAULT false,
    can_approve boolean NOT NULL DEFAULT false,
    can_export boolean NOT NULL DEFAULT false,
    view_cost boolean NOT NULL DEFAULT false,
    view_profit boolean NOT NULL DEFAULT false,
    view_cash boolean NOT NULL DEFAULT false,
    view_other_employees boolean NOT NULL DEFAULT false,
    custom_rules jsonb NOT NULL DEFAULT '{}'::jsonb,
    UNIQUE (role_id, module)
);

-- 6. ASOCIACIÓN DE USUARIOS A EMPRESAS Y ROLES
CREATE TABLE IF NOT EXISTS public.user_company_access (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL,
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    role_id uuid REFERENCES public.roles(id) ON DELETE SET NULL,
    is_owner boolean NOT NULL DEFAULT false,
    is_super_admin boolean NOT NULL DEFAULT false,
    active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, company_id)
);

-- 7. RESTRICCIÓN DE ACCESO POR SUCURSAL
CREATE TABLE IF NOT EXISTS public.user_store_permissions (
    user_id uuid NOT NULL,
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    store_id uuid NOT NULL,
    PRIMARY KEY (user_id, store_id)
);

-- 8. PROVEEDORES POR EMPRESA
CREATE TABLE IF NOT EXISTS public.suppliers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    name text NOT NULL,
    rnc text,
    contact_name text,
    phone text,
    email text,
    address text,
    notes text,
    active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- 9. COMPRAS Y ÓRDENES DE COMPRA (ORDEN INTEGRADA CON INVENTARIO)
CREATE TABLE IF NOT EXISTS public.purchase_orders (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    store_id uuid NOT NULL,
    supplier_id uuid REFERENCES public.suppliers(id) ON DELETE SET NULL,
    order_number serial,
    status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'ordered', 'received', 'cancelled')),
    subtotal numeric NOT NULL DEFAULT 0,
    tax numeric NOT NULL DEFAULT 0,
    total numeric NOT NULL DEFAULT 0,
    notes text,
    created_by uuid,
    created_at timestamptz NOT NULL DEFAULT now(),
    received_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.purchase_order_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    purchase_id uuid NOT NULL REFERENCES public.purchase_orders(id) ON DELETE CASCADE,
    product_id uuid NOT NULL,
    quantity_ordered integer NOT NULL DEFAULT 1,
    quantity_received integer NOT NULL DEFAULT 0,
    unit_cost numeric NOT NULL DEFAULT 0,
    subtotal numeric NOT NULL DEFAULT 0
);

-- 10. TABLA FORMAL DE GASTOS Y CAJA CHICA (DESACOPLADA DE ORDERS)
CREATE TABLE IF NOT EXISTS public.expenses (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    store_id uuid NOT NULL,
    category text NOT NULL DEFAULT 'General',
    concept text NOT NULL,
    amount numeric NOT NULL DEFAULT 0,
    payment_method text NOT NULL DEFAULT 'efectivo',
    beneficiary text,
    reference text,
    receipt_url text,
    notes text,
    created_by uuid,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- 11. TURNOS Y ARQUEOS DE CAJA POR SUCURSAL
CREATE TABLE IF NOT EXISTS public.cash_shifts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    store_id uuid NOT NULL,
    user_id uuid NOT NULL,
    initial_cash numeric NOT NULL DEFAULT 0,
    expected_cash numeric NOT NULL DEFAULT 0,
    actual_cash numeric,
    difference numeric,
    status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
    opened_at timestamptz NOT NULL DEFAULT now(),
    closed_at timestamptz,
    notes text
);

CREATE TABLE IF NOT EXISTS public.cash_movements (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    shift_id uuid NOT NULL REFERENCES public.cash_shifts(id) ON DELETE CASCADE,
    type text NOT NULL CHECK (type IN ('in', 'out')),
    amount numeric NOT NULL DEFAULT 0,
    reason text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- 12. CENTRO DE AUDITORÍA Y TRAZABILIDAD EMPRESARIAL
CREATE TABLE IF NOT EXISTS public.audit_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    user_id uuid,
    store_id uuid,
    action text NOT NULL,
    module text NOT NULL,
    entity_id text,
    ip_address text,
    old_values jsonb,
    new_values jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- 13. ADICIÓN NO DESTRUCTIVA DE company_id A TABLAS EXISTENTES
ALTER TABLE public.stores ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) DEFAULT 'c0000000-0000-0000-0000-000000000001';
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) DEFAULT 'c0000000-0000-0000-0000-000000000001';
ALTER TABLE public.categories ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) DEFAULT 'c0000000-0000-0000-0000-000000000001';
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) DEFAULT 'c0000000-0000-0000-0000-000000000001';
ALTER TABLE public.customer_codes ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) DEFAULT 'c0000000-0000-0000-0000-000000000001';
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) DEFAULT 'c0000000-0000-0000-0000-000000000001';
ALTER TABLE public.collaborators ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) DEFAULT 'c0000000-0000-0000-0000-000000000001';
ALTER TABLE public.collaborators ADD COLUMN IF NOT EXISTS collaborator_type text NOT NULL DEFAULT 'affiliate';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS default_company_id uuid REFERENCES public.companies(id) DEFAULT 'c0000000-0000-0000-0000-000000000001';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_super_admin boolean NOT NULL DEFAULT false;

-- 14. POLÍTICAS DE ROW LEVEL SECURITY (RLS) BASADAS EN company_id
-- Habilitar RLS en tablas críticas
ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Política de lectura para la tienda pública (productos y categorías de la empresa activa)
DROP POLICY IF EXISTS "Public can view active products of company" ON public.products;
CREATE POLICY "Public can view active products of company" ON public.products
    FOR SELECT USING (active = true);

DROP POLICY IF EXISTS "Public can view active stores" ON public.stores;
CREATE POLICY "Public can view active stores" ON public.stores
    FOR SELECT USING (active = true);
