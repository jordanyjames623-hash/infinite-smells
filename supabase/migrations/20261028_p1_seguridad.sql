-- ==============================================================================
-- INFINITE SMELLS — P1 SEGURIDAD (SEC-013 / SEC-016 / SEC-037)
-- Fecha: 2026-10-28 — Rama fix/auditoria-seguridad-2026-10-28
-- Ejecutar en el SQL Editor de Supabase (proyecto fmfcepxbpkrbpyivguni).
-- Idempotente: se puede re-ejecutar sin duplicar objetos.
-- ==============================================================================

-- --------------------------------------------------------------------------
-- A. audit_logs.company_id (SEC-016/037b: aislamiento por empresa)
-- --------------------------------------------------------------------------
ALTER TABLE public.audit_logs
  ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_audit_logs_company_id ON public.audit_logs (company_id);

-- --------------------------------------------------------------------------
-- B. SELECT de auditoría por empresa (reemplaza la política sin filtro).
--    El Centro de Auditoría usa el cliente del usuario (RLS), así que cada
--    admin ve solo los eventos de sus empresas. El historial sin empresa
--    (company_id NULL, anterior a esta migración) solo lo ve super-admin.
-- --------------------------------------------------------------------------
DROP POLICY IF EXISTS "Authenticated can select audit_logs" ON public.audit_logs;
CREATE POLICY "Authenticated can select audit_logs" ON public.audit_logs
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid()
              AND p.active = true
              AND p.is_super_admin = true
        )
        OR (
            EXISTS (
                SELECT 1 FROM public.profiles p
                WHERE p.id = auth.uid()
                  AND p.active = true
                  AND p.role IN ('admin', 'manager')
            )
            AND company_id IN (
                SELECT default_company_id FROM public.profiles WHERE id = auth.uid()
                UNION
                SELECT company_id FROM public.user_company_access WHERE user_id = auth.uid() AND active = true
            )
        )
    );

-- --------------------------------------------------------------------------
-- C. INSERT de auditoría solo service_role (SEC-016).
--    Sin política para authenticated, el acceso directo por API ya no puede
--    escribir en el log; el servidor sigue insertando vía cliente admin
--    (service_role bypassa RLS).
-- --------------------------------------------------------------------------
DROP POLICY IF EXISTS "Authenticated can insert audit_logs" ON public.audit_logs;

-- --------------------------------------------------------------------------
-- D. Bucket receipts privado (SEC-013).
--    Sin política de lectura pública, los comprobantes solo se sirven con
--    URLs firmadas generadas por el servidor (uploadOrderReceiptAction y
--    getReceiptSignedUrlAction). Las URLs públicas antiguas dejan de abrir.
-- --------------------------------------------------------------------------
DROP POLICY IF EXISTS "receipts_public_read" ON storage.objects;

-- --------------------------------------------------------------------------
-- E. Aislamiento estricto con suspensión aplicada (SEC-037a).
--    Re-ejecución de 20261003_strict_rls_tenant_isolation.sql con el
--    predicado `active = true` añadido: un usuario suspendido pierde
--    también el acceso directo por API (antes conservaba su
--    default_company_id y pasaba la política).
--    CORRECCIÓN 2026-10-28: cada tabla se aplica solo si existe
--    (accounts_payable y otras pueden no estar creadas en este proyecto).
--    Si una tabla falta, se avisa y se sigue con las demás.
-- --------------------------------------------------------------------------
-- Parte E/B (P1): aislamiento estricto, tolerante a tablas ausentes.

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
            SELECT default_company_id FROM public.profiles WHERE id = auth.uid() AND active = true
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
            SELECT default_company_id FROM public.profiles WHERE id = auth.uid() AND active = true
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
            SELECT default_company_id FROM public.profiles WHERE id = auth.uid() AND active = true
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
                    SELECT default_company_id FROM public.profiles WHERE id = auth.uid() AND active = true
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
                    SELECT default_company_id FROM public.profiles WHERE id = auth.uid() AND active = true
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
                    SELECT default_company_id FROM public.profiles WHERE id = auth.uid() AND active = true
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
            SELECT default_company_id FROM public.profiles WHERE id = auth.uid() AND active = true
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
            SELECT default_company_id FROM public.profiles WHERE id = auth.uid() AND active = true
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
            SELECT default_company_id FROM public.profiles WHERE id = auth.uid() AND active = true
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
            SELECT default_company_id FROM public.profiles WHERE id = auth.uid() AND active = true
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
            SELECT default_company_id FROM public.profiles WHERE id = auth.uid() AND active = true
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
            SELECT default_company_id FROM public.profiles WHERE id = auth.uid() AND active = true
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
            SELECT default_company_id FROM public.profiles WHERE id = auth.uid() AND active = true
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
                    SELECT default_company_id FROM public.profiles WHERE id = auth.uid() AND active = true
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
                    SELECT default_company_id FROM public.profiles WHERE id = auth.uid() AND active = true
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
            SELECT default_company_id FROM public.profiles WHERE id = auth.uid() AND active = true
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
            SELECT default_company_id FROM public.profiles WHERE id = auth.uid() AND active = true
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
            SELECT default_company_id FROM public.profiles WHERE id = auth.uid() AND active = true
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
            SELECT default_company_id FROM public.profiles WHERE id = auth.uid() AND active = true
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
            SELECT default_company_id FROM public.profiles WHERE id = auth.uid() AND active = true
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
                    SELECT default_company_id FROM public.profiles WHERE id = auth.uid() AND active = true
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
