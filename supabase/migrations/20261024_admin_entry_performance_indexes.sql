-- Migración: Índices compuestos adicionales para acelerar la entrada a /admin y Reportes Financieros (< 2.5s frío / < 1.5s caliente)
-- Verifica dinámicamente la existencia de tablas y columnas para evitar errores 42703 en cualquier entorno

-- 1. Gastos (expenses): consultada en Inicio (/admin) y en Reportes Financieros
CREATE INDEX IF NOT EXISTS idx_expenses_company_created ON public.expenses(company_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_expenses_store_created ON public.expenses(store_id, created_at DESC);

-- 2. Órdenes (orders): índice compuesto con status para acelerar filtros neq('status', 'cancelled') por empresa y fecha
CREATE INDEX IF NOT EXISTS idx_orders_company_status_created ON public.orders(company_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_store_status_created ON public.orders(store_id, status, created_at DESC);

-- 3. Líneas y pagos de órdenes (order_items, order_payments): joins rápidos en Reportes y POS
CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON public.order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_order_payments_order_id ON public.order_payments(order_id);

-- 4. Turnos y movimientos de caja (cash_shifts tiene company_id; cash_movements se une por shift_id)
CREATE INDEX IF NOT EXISTS idx_cash_shifts_company_opened ON public.cash_shifts(company_id, opened_at DESC);
CREATE INDEX IF NOT EXISTS idx_cash_shifts_store_status_opened ON public.cash_shifts(store_id, status, opened_at DESC);
CREATE INDEX IF NOT EXISTS idx_cash_movements_shift_created ON public.cash_movements(shift_id, created_at DESC);

-- 5. Accesos de usuario, sucursales y permisos (user_company_access, store_users, role_permissions): consultadas en AdminShell
CREATE INDEX IF NOT EXISTS idx_user_company_access_user_active ON public.user_company_access(user_id, active);
CREATE INDEX IF NOT EXISTS idx_store_users_user_id ON public.store_users(user_id);
CREATE INDEX IF NOT EXISTS idx_role_permissions_role_id ON public.role_permissions(role_id);

-- 6. Índices condicionales seguros (collaborator_sales, system_alerts, audit_logs) verificando columnas existentes
DO $$
BEGIN
  -- collaborator_sales: si tiene company_id indexa (company_id, created_at DESC), si no indexa (created_at DESC)
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'collaborator_sales' AND column_name = 'company_id'
  ) THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_collaborator_sales_company_created ON public.collaborator_sales(company_id, created_at DESC)';
  ELSIF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'collaborator_sales' AND column_name = 'created_at'
  ) THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_collaborator_sales_created ON public.collaborator_sales(created_at DESC)';
  END IF;

  -- system_alerts: si existe con company_id, is_read, created_at
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'system_alerts' AND column_name = 'company_id'
  ) THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_system_alerts_company_read_created ON public.system_alerts(company_id, is_read, created_at DESC)';
  END IF;

  -- audit_logs: asegurar índice por company_id + created_at DESC si tiene company_id
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'audit_logs' AND column_name = 'company_id'
  ) THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_audit_logs_company_created ON public.audit_logs(company_id, created_at DESC)';
  END IF;
END $$;
