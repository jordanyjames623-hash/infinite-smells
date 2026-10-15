-- ==============================================================================
-- MIGRACIÓN RONDA 4: PERMISOS RLS AUDIT_LOGS, PROVEEDORES Y LIMPIEZA QA
-- Fecha: 2026-10-15
-- ==============================================================================

-- 1. Eliminar proveedores de prueba QA pendientes
DELETE FROM public.suppliers
WHERE name ILIKE '%VERIF QA4%'
   OR name ILIKE '%VERIF QA3%'
   OR name ILIKE '%PRUEBA QA2%';

-- 2. Asegurar columnas y permisos en audit_logs
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS usuario_id uuid;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS usuario_email text;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS accion text;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS modulo text;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS registro_id text;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS detalle jsonb;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS old_values jsonb;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS new_values jsonb;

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

-- 3. Asegurar permisos de eliminación en proveedores (suppliers)
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated can delete suppliers" ON public.suppliers;
CREATE POLICY "Authenticated can delete suppliers" ON public.suppliers
    FOR DELETE TO authenticated USING (true);

DROP POLICY IF EXISTS "Anon can delete suppliers" ON public.suppliers;
CREATE POLICY "Anon can delete suppliers" ON public.suppliers
    FOR DELETE TO anon USING (true);

GRANT ALL ON public.suppliers TO authenticated, anon;
