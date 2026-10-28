-- ==============================================================================
-- INFINITE SMELLS — P2 SEGURIDAD (SEC-006 / SEC-015 / SEC-023)
-- Fecha: 2026-10-28 — Rama fix/auditoria-seguridad-2026-10-28
-- Ejecutar en el SQL Editor de Supabase (proyecto fmfcepxbpkrbpyivguni).
-- Idempotente: se puede re-ejecutar sin duplicar objetos.
-- Requisito previo: migración P1 (20261028_p1_seguridad.sql).
-- ==============================================================================

-- --------------------------------------------------------------------------
-- A. Resolución de tenant por slug (SEC-023).
--    Función privilegiada que devuelve SOLO id/slug/nombre/estado de UNA
--    empresa. El middleware la llama con la llave anon; el SELECT directo
--    sobre companies sigue cerrado para anon (nunca abrirlo).
--    NUNCA devuelve settings (pueden traer datos internos como comisiones).
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.resolve_company_by_slug(p_slug text)
RETURNS TABLE (company_id uuid, slug text, name text, status text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.id, c.slug, c.name, c.status
  FROM public.companies c
  WHERE c.slug = p_slug
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.resolve_company_by_slug(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_company_by_slug(text) TO anon, authenticated;

-- --------------------------------------------------------------------------
-- B. default_company_id solo con fila de acceso activa (SEC-006).
--    Re-ejecución del aislamiento estricto (P1) con el default condicionado
--    a EXISTS (fila activa en user_company_access). Una revocación ya no
--    deja acceso residual por el default, ni en actions ni por API directa.
--    CORRECCIÓN 2026-10-28: igual tolerancia que P1 ante tablas ausentes.
-- --------------------------------------------------------------------------
-- Parte E/B (P2): aislamiento estricto, tolerante a tablas ausentes.

-- Cada tabla se aplica solo si existe; si falta, se avisa y se sigue.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'cash_shifts') THEN
-- ==============================================================================
-- INFINITE PLATFORM — MIGRACIÓN DE BLINDAJE RLS ESTRICTO (TENANT ISOLATION)
-- Fecha: 2026-10-03
-- Objetivo: Eliminar políticas USING (true) y restringir acceso multiempresa
-- ==============================================================================
-- 1. TURNOS DE CAJA (cash_shifts)
ALTER TABLE public.cash_shifts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can select cash_shifts" ON public.cash_shifts;
DROP POLICY IF EXISTS "Tenant users can select cash_shifts" ON public.cash_shifts;
CREATE POLICY "Tenant users can select cash_shifts" ON public.cash_shifts
    FOR SELECT TO authenticated
    USING (
        company_id IN (
            SELECT p.default_company_id FROM public.profiles p WHERE p.id = auth.uid() AND p.active = true AND EXISTS (SELECT 1 FROM public.user_company_access a WHERE a.user_id = auth.uid() AND a.company_id = p.default_company_id AND a.active = true)
            UNION
            SELECT company_id FROM public.user_company_access WHERE user_id = auth.uid() AND active = true
        )
        OR EXISTS (
            SELECT 1 FROM public.profiles WHERE id = auth.uid() AND active = true AND (is_super_admin = true OR email = 'admin@infinitesmells.com')
        )
    );
DROP POLICY IF EXISTS "Authenticated users can insert cash_shifts" ON public.cash_shifts;
DROP POLICY IF EXISTS "Tenant users can insert cash_shifts" ON public.cash_shifts;
CREATE POLICY "Tenant users can insert cash_shifts" ON public.cash_shifts
    FOR INSERT TO authenticated
    WITH CHECK (
        company_id IN (
            SELECT p.default_company_id FROM public.profiles p WHERE p.id = auth.uid() AND p.active = true AND EXISTS (SELECT 1 FROM public.user_company_access a WHERE a.user_id = auth.uid() AND a.company_id = p.default_company_id AND a.active = true)
            UNION
            SELECT company_id FROM public.user_company_access WHERE user_id = auth.uid() AND active = true
        )
        OR EXISTS (
            SELECT 1 FROM public.profiles WHERE id = auth.uid() AND active = true AND (is_super_admin = true OR email = 'admin@infinitesmells.com')
        )
    );
DROP POLICY IF EXISTS "Authenticated users can update cash_shifts" ON public.cash_shifts;
DROP POLICY IF EXISTS "Tenant users can update cash_shifts" ON public.cash_shifts;
CREATE POLICY "Tenant users can update cash_shifts" ON public.cash_shifts
    FOR UPDATE TO authenticated
    USING (
        company_id IN (
            SELECT p.default_company_id FROM public.profiles p WHERE p.id = auth.uid() AND p.active = true AND EXISTS (SELECT 1 FROM public.user_company_access a WHERE a.user_id = auth.uid() AND a.company_id = p.default_company_id AND a.active = true)
            UNION
            SELECT company_id FROM public.user_company_access WHERE user_id = auth.uid() AND active = true
        )
        OR EXISTS (
            SELECT 1 FROM public.profiles WHERE id = auth.uid() AND active = true AND (is_super_admin = true OR email = 'admin@infinitesmells.com')
        )
    );
  ELSE
    RAISE NOTICE 'Tabla public.cash_shifts no existe: se omiten sus políticas.';
  END IF;
END
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'cash_movements') THEN
-- 2. MOVIMIENTOS DE CAJA (cash_movements)
ALTER TABLE public.cash_movements ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can select cash_movements" ON public.cash_movements;
DROP POLICY IF EXISTS "Tenant users can select cash_movements" ON public.cash_movements;
CREATE POLICY "Tenant users can select cash_movements" ON public.cash_movements
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.cash_shifts s
            WHERE s.id = cash_movements.shift_id
              AND (
                s.company_id IN (
                    SELECT p.default_company_id FROM public.profiles p WHERE p.id = auth.uid() AND p.active = true AND EXISTS (SELECT 1 FROM public.user_company_access a WHERE a.user_id = auth.uid() AND a.company_id = p.default_company_id AND a.active = true)
                    UNION
                    SELECT company_id FROM public.user_company_access WHERE user_id = auth.uid() AND active = true
                )
                OR EXISTS (
                    SELECT 1 FROM public.profiles WHERE id = auth.uid() AND active = true AND (is_super_admin = true OR email = 'admin@infinitesmells.com')
                )
              )
        )
    );
DROP POLICY IF EXISTS "Authenticated users can insert cash_movements" ON public.cash_movements;
DROP POLICY IF EXISTS "Tenant users can insert cash_movements" ON public.cash_movements;
CREATE POLICY "Tenant users can insert cash_movements" ON public.cash_movements
    FOR INSERT TO authenticated
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.cash_shifts s
            WHERE s.id = cash_movements.shift_id
              AND (
                s.company_id IN (
                    SELECT p.default_company_id FROM public.profiles p WHERE p.id = auth.uid() AND p.active = true AND EXISTS (SELECT 1 FROM public.user_company_access a WHERE a.user_id = auth.uid() AND a.company_id = p.default_company_id AND a.active = true)
                    UNION
                    SELECT company_id FROM public.user_company_access WHERE user_id = auth.uid() AND active = true
                )
                OR EXISTS (
                    SELECT 1 FROM public.profiles WHERE id = auth.uid() AND active = true AND (is_super_admin = true OR email = 'admin@infinitesmells.com')
                )
              )
        )
    );
DROP POLICY IF EXISTS "Authenticated users can update cash_movements" ON public.cash_movements;
DROP POLICY IF EXISTS "Tenant users can update cash_movements" ON public.cash_movements;
CREATE POLICY "Tenant users can update cash_movements" ON public.cash_movements
    FOR UPDATE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.cash_shifts s
            WHERE s.id = cash_movements.shift_id
              AND (
                s.company_id IN (
                    SELECT p.default_company_id FROM public.profiles p WHERE p.id = auth.uid() AND p.active = true AND EXISTS (SELECT 1 FROM public.user_company_access a WHERE a.user_id = auth.uid() AND a.company_id = p.default_company_id AND a.active = true)
                    UNION
                    SELECT company_id FROM public.user_company_access WHERE user_id = auth.uid() AND active = true
                )
                OR EXISTS (
                    SELECT 1 FROM public.profiles WHERE id = auth.uid() AND active = true AND (is_super_admin = true OR email = 'admin@infinitesmells.com')
                )
              )
        )
    );
  ELSE
    RAISE NOTICE 'Tabla public.cash_movements no existe: se omiten sus políticas.';
  END IF;
END
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'suppliers') THEN
-- 3. PROVEEDORES (suppliers)
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can select suppliers" ON public.suppliers;
DROP POLICY IF EXISTS "Tenant users can select suppliers" ON public.suppliers;
CREATE POLICY "Tenant users can select suppliers" ON public.suppliers
    FOR SELECT TO authenticated
    USING (
        company_id IN (
            SELECT p.default_company_id FROM public.profiles p WHERE p.id = auth.uid() AND p.active = true AND EXISTS (SELECT 1 FROM public.user_company_access a WHERE a.user_id = auth.uid() AND a.company_id = p.default_company_id AND a.active = true)
            UNION
            SELECT company_id FROM public.user_company_access WHERE user_id = auth.uid() AND active = true
        )
        OR EXISTS (
            SELECT 1 FROM public.profiles WHERE id = auth.uid() AND active = true AND (is_super_admin = true OR email = 'admin@infinitesmells.com')
        )
    );
DROP POLICY IF EXISTS "Authenticated users can insert suppliers" ON public.suppliers;
DROP POLICY IF EXISTS "Tenant users can insert suppliers" ON public.suppliers;
CREATE POLICY "Tenant users can insert suppliers" ON public.suppliers
    FOR INSERT TO authenticated
    WITH CHECK (
        company_id IN (
            SELECT p.default_company_id FROM public.profiles p WHERE p.id = auth.uid() AND p.active = true AND EXISTS (SELECT 1 FROM public.user_company_access a WHERE a.user_id = auth.uid() AND a.company_id = p.default_company_id AND a.active = true)
            UNION
            SELECT company_id FROM public.user_company_access WHERE user_id = auth.uid() AND active = true
        )
        OR EXISTS (
            SELECT 1 FROM public.profiles WHERE id = auth.uid() AND active = true AND (is_super_admin = true OR email = 'admin@infinitesmells.com')
        )
    );
DROP POLICY IF EXISTS "Authenticated users can update suppliers" ON public.suppliers;
DROP POLICY IF EXISTS "Tenant users can update suppliers" ON public.suppliers;
CREATE POLICY "Tenant users can update suppliers" ON public.suppliers
    FOR UPDATE TO authenticated
    USING (
        company_id IN (
            SELECT p.default_company_id FROM public.profiles p WHERE p.id = auth.uid() AND p.active = true AND EXISTS (SELECT 1 FROM public.user_company_access a WHERE a.user_id = auth.uid() AND a.company_id = p.default_company_id AND a.active = true)
            UNION
            SELECT company_id FROM public.user_company_access WHERE user_id = auth.uid() AND active = true
        )
        OR EXISTS (
            SELECT 1 FROM public.profiles WHERE id = auth.uid() AND active = true AND (is_super_admin = true OR email = 'admin@infinitesmells.com')
        )
    );
DROP POLICY IF EXISTS "Authenticated users can delete suppliers" ON public.suppliers;
DROP POLICY IF EXISTS "Tenant users can delete suppliers" ON public.suppliers;
CREATE POLICY "Tenant users can delete suppliers" ON public.suppliers
    FOR DELETE TO authenticated
    USING (
        company_id IN (
            SELECT p.default_company_id FROM public.profiles p WHERE p.id = auth.uid() AND p.active = true AND EXISTS (SELECT 1 FROM public.user_company_access a WHERE a.user_id = auth.uid() AND a.company_id = p.default_company_id AND a.active = true)
            UNION
            SELECT company_id FROM public.user_company_access WHERE user_id = auth.uid() AND active = true
        )
        OR EXISTS (
            SELECT 1 FROM public.profiles WHERE id = auth.uid() AND active = true AND (is_super_admin = true OR email = 'admin@infinitesmells.com')
        )
    );
  ELSE
    RAISE NOTICE 'Tabla public.suppliers no existe: se omiten sus políticas.';
  END IF;
END
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'purchase_orders') THEN
-- 4. ÓRDENES DE COMPRA (purchase_orders y purchase_order_items)
ALTER TABLE public.purchase_orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can select purchase_orders" ON public.purchase_orders;
DROP POLICY IF EXISTS "Tenant users can select purchase_orders" ON public.purchase_orders;
CREATE POLICY "Tenant users can select purchase_orders" ON public.purchase_orders
    FOR SELECT TO authenticated
    USING (
        company_id IN (
            SELECT p.default_company_id FROM public.profiles p WHERE p.id = auth.uid() AND p.active = true AND EXISTS (SELECT 1 FROM public.user_company_access a WHERE a.user_id = auth.uid() AND a.company_id = p.default_company_id AND a.active = true)
            UNION
            SELECT company_id FROM public.user_company_access WHERE user_id = auth.uid() AND active = true
        )
        OR EXISTS (
            SELECT 1 FROM public.profiles WHERE id = auth.uid() AND active = true AND (is_super_admin = true OR email = 'admin@infinitesmells.com')
        )
    );
DROP POLICY IF EXISTS "Authenticated users can insert purchase_orders" ON public.purchase_orders;
DROP POLICY IF EXISTS "Tenant users can insert purchase_orders" ON public.purchase_orders;
CREATE POLICY "Tenant users can insert purchase_orders" ON public.purchase_orders
    FOR INSERT TO authenticated
    WITH CHECK (
        company_id IN (
            SELECT p.default_company_id FROM public.profiles p WHERE p.id = auth.uid() AND p.active = true AND EXISTS (SELECT 1 FROM public.user_company_access a WHERE a.user_id = auth.uid() AND a.company_id = p.default_company_id AND a.active = true)
            UNION
            SELECT company_id FROM public.user_company_access WHERE user_id = auth.uid() AND active = true
        )
        OR EXISTS (
            SELECT 1 FROM public.profiles WHERE id = auth.uid() AND active = true AND (is_super_admin = true OR email = 'admin@infinitesmells.com')
        )
    );
DROP POLICY IF EXISTS "Authenticated users can update purchase_orders" ON public.purchase_orders;
DROP POLICY IF EXISTS "Tenant users can update purchase_orders" ON public.purchase_orders;
CREATE POLICY "Tenant users can update purchase_orders" ON public.purchase_orders
    FOR UPDATE TO authenticated
    USING (
        company_id IN (
            SELECT p.default_company_id FROM public.profiles p WHERE p.id = auth.uid() AND p.active = true AND EXISTS (SELECT 1 FROM public.user_company_access a WHERE a.user_id = auth.uid() AND a.company_id = p.default_company_id AND a.active = true)
            UNION
            SELECT company_id FROM public.user_company_access WHERE user_id = auth.uid() AND active = true
        )
        OR EXISTS (
            SELECT 1 FROM public.profiles WHERE id = auth.uid() AND active = true AND (is_super_admin = true OR email = 'admin@infinitesmells.com')
        )
    );
  ELSE
    RAISE NOTICE 'Tabla public.purchase_orders no existe: se omiten sus políticas.';
  END IF;
END
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'purchase_order_items') THEN
ALTER TABLE public.purchase_order_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can select purchase_order_items" ON public.purchase_order_items;
DROP POLICY IF EXISTS "Tenant users can select purchase_order_items" ON public.purchase_order_items;
CREATE POLICY "Tenant users can select purchase_order_items" ON public.purchase_order_items
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.purchase_orders p
            WHERE p.id = purchase_order_items.purchase_id
              AND (
                p.company_id IN (
                    SELECT p.default_company_id FROM public.profiles p WHERE p.id = auth.uid() AND p.active = true AND EXISTS (SELECT 1 FROM public.user_company_access a WHERE a.user_id = auth.uid() AND a.company_id = p.default_company_id AND a.active = true)
                    UNION
                    SELECT company_id FROM public.user_company_access WHERE user_id = auth.uid() AND active = true
                )
                OR EXISTS (
                    SELECT 1 FROM public.profiles WHERE id = auth.uid() AND active = true AND (is_super_admin = true OR email = 'admin@infinitesmells.com')
                )
              )
        )
    );
DROP POLICY IF EXISTS "Authenticated users can insert purchase_order_items" ON public.purchase_order_items;
DROP POLICY IF EXISTS "Tenant users can insert purchase_order_items" ON public.purchase_order_items;
CREATE POLICY "Tenant users can insert purchase_order_items" ON public.purchase_order_items
    FOR INSERT TO authenticated
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.purchase_orders p
            WHERE p.id = purchase_order_items.purchase_id
              AND (
                p.company_id IN (
                    SELECT p.default_company_id FROM public.profiles p WHERE p.id = auth.uid() AND p.active = true AND EXISTS (SELECT 1 FROM public.user_company_access a WHERE a.user_id = auth.uid() AND a.company_id = p.default_company_id AND a.active = true)
                    UNION
                    SELECT company_id FROM public.user_company_access WHERE user_id = auth.uid() AND active = true
                )
                OR EXISTS (
                    SELECT 1 FROM public.profiles WHERE id = auth.uid() AND active = true AND (is_super_admin = true OR email = 'admin@infinitesmells.com')
                )
              )
        )
    );
  ELSE
    RAISE NOTICE 'Tabla public.purchase_order_items no existe: se omiten sus políticas.';
  END IF;
END
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'accounts_payable') THEN
-- 5. CUENTAS POR PAGAR (accounts_payable y payable_payments)
ALTER TABLE public.accounts_payable ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can select accounts_payable" ON public.accounts_payable;
DROP POLICY IF EXISTS "Tenant users can select accounts_payable" ON public.accounts_payable;
CREATE POLICY "Tenant users can select accounts_payable" ON public.accounts_payable
    FOR SELECT TO authenticated
    USING (
        company_id IN (
            SELECT p.default_company_id FROM public.profiles p WHERE p.id = auth.uid() AND p.active = true AND EXISTS (SELECT 1 FROM public.user_company_access a WHERE a.user_id = auth.uid() AND a.company_id = p.default_company_id AND a.active = true)
            UNION
            SELECT company_id FROM public.user_company_access WHERE user_id = auth.uid() AND active = true
        )
        OR EXISTS (
            SELECT 1 FROM public.profiles WHERE id = auth.uid() AND active = true AND (is_super_admin = true OR email = 'admin@infinitesmells.com')
        )
    );
DROP POLICY IF EXISTS "Authenticated users can insert accounts_payable" ON public.accounts_payable;
DROP POLICY IF EXISTS "Tenant users can insert accounts_payable" ON public.accounts_payable;
CREATE POLICY "Tenant users can insert accounts_payable" ON public.accounts_payable
    FOR INSERT TO authenticated
    WITH CHECK (
        company_id IN (
            SELECT p.default_company_id FROM public.profiles p WHERE p.id = auth.uid() AND p.active = true AND EXISTS (SELECT 1 FROM public.user_company_access a WHERE a.user_id = auth.uid() AND a.company_id = p.default_company_id AND a.active = true)
            UNION
            SELECT company_id FROM public.user_company_access WHERE user_id = auth.uid() AND active = true
        )
        OR EXISTS (
            SELECT 1 FROM public.profiles WHERE id = auth.uid() AND active = true AND (is_super_admin = true OR email = 'admin@infinitesmells.com')
        )
    );
DROP POLICY IF EXISTS "Authenticated users can update accounts_payable" ON public.accounts_payable;
DROP POLICY IF EXISTS "Tenant users can update accounts_payable" ON public.accounts_payable;
CREATE POLICY "Tenant users can update accounts_payable" ON public.accounts_payable
    FOR UPDATE TO authenticated
    USING (
        company_id IN (
            SELECT p.default_company_id FROM public.profiles p WHERE p.id = auth.uid() AND p.active = true AND EXISTS (SELECT 1 FROM public.user_company_access a WHERE a.user_id = auth.uid() AND a.company_id = p.default_company_id AND a.active = true)
            UNION
            SELECT company_id FROM public.user_company_access WHERE user_id = auth.uid() AND active = true
        )
        OR EXISTS (
            SELECT 1 FROM public.profiles WHERE id = auth.uid() AND active = true AND (is_super_admin = true OR email = 'admin@infinitesmells.com')
        )
    );
DROP POLICY IF EXISTS "Authenticated users can delete accounts_payable" ON public.accounts_payable;
DROP POLICY IF EXISTS "Tenant users can delete accounts_payable" ON public.accounts_payable;
CREATE POLICY "Tenant users can delete accounts_payable" ON public.accounts_payable
    FOR DELETE TO authenticated
    USING (
        company_id IN (
            SELECT p.default_company_id FROM public.profiles p WHERE p.id = auth.uid() AND p.active = true AND EXISTS (SELECT 1 FROM public.user_company_access a WHERE a.user_id = auth.uid() AND a.company_id = p.default_company_id AND a.active = true)
            UNION
            SELECT company_id FROM public.user_company_access WHERE user_id = auth.uid() AND active = true
        )
        OR EXISTS (
            SELECT 1 FROM public.profiles WHERE id = auth.uid() AND active = true AND (is_super_admin = true OR email = 'admin@infinitesmells.com')
        )
    );
  ELSE
    RAISE NOTICE 'Tabla public.accounts_payable no existe: se omiten sus políticas.';
  END IF;
END
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'payable_payments') THEN
ALTER TABLE public.payable_payments ENABLE ROW LEVEL SECURITY;
  ELSE
    RAISE NOTICE 'Tabla public.payable_payments no existe: se omiten sus políticas.';
  END IF;
END
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'roles') THEN
-- 6. ROLES Y PERMISOS (roles y role_permissions)
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can select roles" ON public.roles;
DROP POLICY IF EXISTS "Tenant users can select roles" ON public.roles;
CREATE POLICY "Tenant users can select roles" ON public.roles
    FOR SELECT TO authenticated
    USING (
        company_id IN (
            SELECT p.default_company_id FROM public.profiles p WHERE p.id = auth.uid() AND p.active = true AND EXISTS (SELECT 1 FROM public.user_company_access a WHERE a.user_id = auth.uid() AND a.company_id = p.default_company_id AND a.active = true)
            UNION
            SELECT company_id FROM public.user_company_access WHERE user_id = auth.uid() AND active = true
        )
        OR EXISTS (
            SELECT 1 FROM public.profiles WHERE id = auth.uid() AND active = true AND (is_super_admin = true OR email = 'admin@infinitesmells.com')
        )
    );
  ELSE
    RAISE NOTICE 'Tabla public.roles no existe: se omiten sus políticas.';
  END IF;
END
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'role_permissions') THEN
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can select role_permissions" ON public.role_permissions;
DROP POLICY IF EXISTS "Tenant users can select role_permissions" ON public.role_permissions;
CREATE POLICY "Tenant users can select role_permissions" ON public.role_permissions
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.roles r
            WHERE r.id = role_permissions.role_id
              AND (
                r.company_id IN (
                    SELECT p.default_company_id FROM public.profiles p WHERE p.id = auth.uid() AND p.active = true AND EXISTS (SELECT 1 FROM public.user_company_access a WHERE a.user_id = auth.uid() AND a.company_id = p.default_company_id AND a.active = true)
                    UNION
                    SELECT company_id FROM public.user_company_access WHERE user_id = auth.uid() AND active = true
                )
                OR EXISTS (
                    SELECT 1 FROM public.profiles WHERE id = auth.uid() AND active = true AND (is_super_admin = true OR email = 'admin@infinitesmells.com')
                )
              )
        )
    );
  ELSE
    RAISE NOTICE 'Tabla public.role_permissions no existe: se omiten sus políticas.';
  END IF;
END
$$;

-- --------------------------------------------------------------------------
-- C. Una sola comisión por pedido (SEC-015, idempotencia ante carreras).
--    El índice único solo se crea si todavía no hay duplicados; si los hay,
--    el aviso lo dice y JC debe limpiarlos antes de re-ejecutar esta parte.
-- --------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT order_id FROM public.collaborator_sales
    GROUP BY order_id HAVING COUNT(*) > 1
  ) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS uq_collaborator_sales_order
      ON public.collaborator_sales (order_id);
    RAISE NOTICE 'Índice único collaborator_sales(order_id) creado.';
  ELSE
    RAISE NOTICE 'Hay pedidos con más de una comisión: limpiar duplicados y re-ejecutar la sección C.';
  END IF;
END
$$;
