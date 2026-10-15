-- ==============================================================================
-- INFINITE SMELLS — MIGRACIÓN AUDITORÍA INTEGRAL Y SANEAMIENTO (RONDA 5)
-- Fecha: 2026-10-15
-- ==============================================================================

-- 1. Asegurar estructura de tabla public.audit_logs y columnas bilingües
CREATE TABLE IF NOT EXISTS public.audit_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    usuario_id uuid,
    usuario_email text,
    user_id uuid,
    store_id uuid,
    action text NOT NULL,
    accion text,
    module text NOT NULL,
    modulo text,
    entity_id text,
    registro_id text,
    detalle jsonb,
    old_values jsonb,
    new_values jsonb,
    ip_address text
);

ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS usuario_id uuid;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS usuario_email text;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS accion text;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS modulo text;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS registro_id text;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS detalle jsonb;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS old_values jsonb;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS new_values jsonb;

-- 2. Habilitar RLS y políticas universales de lectura e inserción
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated can insert audit_logs" ON public.audit_logs;
CREATE POLICY "Authenticated can insert audit_logs" ON public.audit_logs
    FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated can select audit_logs" ON public.audit_logs;
CREATE POLICY "Authenticated can select audit_logs" ON public.audit_logs
    FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Anon can insert audit_logs" ON public.audit_logs;
CREATE POLICY "Anon can insert audit_logs" ON public.audit_logs
    FOR INSERT TO anon WITH CHECK (true);

DROP POLICY IF EXISTS "Anon can select audit_logs" ON public.audit_logs;
CREATE POLICY "Anon can select audit_logs" ON public.audit_logs
    FOR SELECT TO anon USING (true);

GRANT ALL ON public.audit_logs TO authenticated, anon;

-- 3. Función de trigger universal para registrar auditoría automática en BD
CREATE OR REPLACE FUNCTION public.fn_audit_generic_logger()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_company_id uuid;
    v_user_id uuid;
    v_entity_id text;
    v_old jsonb := NULL;
    v_new jsonb := NULL;
    v_op text := TG_OP;
    v_module text := TG_TABLE_NAME;
BEGIN
    -- Mapear nombre del módulo en español amigable
    IF v_module = 'products' THEN v_module := 'productos';
    ELSIF v_module = 'suppliers' THEN v_module := 'proveedores';
    ELSIF v_module = 'customers' THEN v_module := 'clientes';
    ELSIF v_module = 'categories' THEN v_module := 'categorias';
    ELSIF v_module = 'orders' THEN v_module := 'orders';
    END IF;

    -- Extraer ID y company_id garantizado
    IF TG_OP = 'DELETE' THEN
        v_entity_id := OLD.id::text;
        BEGIN
            v_company_id := OLD.company_id;
        EXCEPTION WHEN OTHERS THEN
            v_company_id := NULL;
        END;
        v_old := to_jsonb(OLD);
    ELSE
        v_entity_id := NEW.id::text;
        BEGIN
            v_company_id := NEW.company_id;
        EXCEPTION WHEN OTHERS THEN
            v_company_id := NULL;
        END;
        v_new := to_jsonb(NEW);
        IF TG_OP = 'UPDATE' THEN
            v_old := to_jsonb(OLD);
        END IF;
    END IF;

    -- Si company_id es nulo, asignar el id principal de Infinite Smells para no violar NOT NULL
    v_company_id := COALESCE(v_company_id, 'c0000000-0000-0000-0000-000000000001'::uuid);

    -- Obtener usuario autenticado si existe en el contexto
    BEGIN
        v_user_id := auth.uid();
    EXCEPTION WHEN OTHERS THEN
        v_user_id := NULL;
    END;

    -- Insertar log de auditoría (intenta primero con columnas bilingües y luego estándar)
    BEGIN
        INSERT INTO public.audit_logs (
            company_id,
            user_id,
            usuario_id,
            action,
            accion,
            module,
            modulo,
            entity_id,
            registro_id,
            old_values,
            new_values,
            detalle
        ) VALUES (
            v_company_id,
            v_user_id,
            v_user_id,
            v_op,
            v_op,
            v_module,
            v_module,
            v_entity_id,
            v_entity_id,
            v_old,
            COALESCE(v_new, v_old),
            COALESCE(v_new, v_old)
        );
    EXCEPTION WHEN OTHERS THEN
        INSERT INTO public.audit_logs (
            company_id,
            user_id,
            action,
            module,
            entity_id,
            old_values,
            new_values
        ) VALUES (
            v_company_id,
            v_user_id,
            v_op,
            v_module,
            v_entity_id,
            v_old,
            COALESCE(v_new, v_old)
        );
    END;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    ELSE
        RETURN NEW;
    END IF;
EXCEPTION WHEN OTHERS THEN
    -- Nunca bloquear la operación transaccional principal si el trigger de auditoría falla
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    ELSE
        RETURN NEW;
    END IF;
END;
$$;

-- 4. Triggers en productos, proveedores, clientes y categorías
DROP TRIGGER IF EXISTS trg_audit_products ON public.products;
CREATE TRIGGER trg_audit_products
AFTER INSERT OR UPDATE OR DELETE ON public.products
FOR EACH ROW EXECUTE FUNCTION public.fn_audit_generic_logger();

DROP TRIGGER IF EXISTS trg_audit_suppliers ON public.suppliers;
CREATE TRIGGER trg_audit_suppliers
AFTER INSERT OR UPDATE OR DELETE ON public.suppliers
FOR EACH ROW EXECUTE FUNCTION public.fn_audit_generic_logger();

DROP TRIGGER IF EXISTS trg_audit_customers ON public.customers;
CREATE TRIGGER trg_audit_customers
AFTER INSERT OR UPDATE OR DELETE ON public.customers
FOR EACH ROW EXECUTE FUNCTION public.fn_audit_generic_logger();

DROP TRIGGER IF EXISTS trg_audit_categories ON public.categories;
CREATE TRIGGER trg_audit_categories
AFTER INSERT OR UPDATE OR DELETE ON public.categories
FOR EACH ROW EXECUTE FUNCTION public.fn_audit_generic_logger();

-- 5. Saneamiento de datos QA: producto basura y registros de prueba
DELETE FROM inventory
WHERE product_id IN (
    SELECT id FROM products WHERE sku IN ('JHGFGHJKL', 'PRUEBA-QA2', 'PRUEBA QA') OR name ILIKE '%jhgfghjkl%' OR name ILIKE '%VERIF QA5%'
);

DELETE FROM product_costs
WHERE product_id IN (
    SELECT id FROM products WHERE sku IN ('JHGFGHJKL', 'PRUEBA-QA2', 'PRUEBA QA') OR name ILIKE '%jhgfghjkl%' OR name ILIKE '%VERIF QA5%'
);

DELETE FROM products
WHERE sku IN ('JHGFGHJKL', 'PRUEBA-QA2', 'PRUEBA QA') OR name ILIKE '%jhgfghjkl%' OR name ILIKE '%VERIF QA5%';
