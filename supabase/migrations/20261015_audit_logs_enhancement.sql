-- ==============================================================================
-- MIGRACIÓN: ENRIQUECIMIENTO Y RLS PARA TABLA AUDIT_LOGS
-- Fecha: 2026-10-15
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.audit_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    usuario_id uuid,
    usuario_email text,
    accion text NOT NULL,
    modulo text NOT NULL,
    registro_id text,
    detalle jsonb,
    user_id uuid,
    store_id uuid,
    action text,
    module text,
    entity_id text,
    ip_address text,
    old_values jsonb,
    new_values jsonb
);

-- Asegurar columnas si la tabla ya existía
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS usuario_id uuid;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS usuario_email text;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS accion text;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS modulo text;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS registro_id text;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS detalle jsonb;

-- RLS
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
