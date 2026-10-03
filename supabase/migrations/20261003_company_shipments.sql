-- ==============================================================================
-- INFINITE PLATFORM — MIGRACIÓN DE ENVÍOS Y CARGAS EMPRESARIALES (TENANT ISOLATED)
-- Fecha: 2026-10-03
-- Objetivo: Almacenamiento seguro y centralizado de importaciones y cargas en Supabase DB
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.company_shipments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    tracking text NOT NULL,
    courier text NOT NULL,
    origin text,
    supplier text NOT NULL,
    weight_lbs numeric NOT NULL DEFAULT 0,
    freight_cost_usd numeric NOT NULL DEFAULT 0,
    customs_tax_dop numeric NOT NULL DEFAULT 0,
    units_count integer NOT NULL DEFAULT 1,
    status text NOT NULL DEFAULT 'in_transit' CHECK (status IN ('in_transit', 'customs', 'received')),
    estimated_arrival date,
    notes text,
    created_by uuid,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- Índices de alto rendimiento para consultas filtradas por empresa y estado
CREATE INDEX IF NOT EXISTS idx_company_shipments_company_id ON public.company_shipments(company_id);
CREATE INDEX IF NOT EXISTS idx_company_shipments_status ON public.company_shipments(company_id, status);

-- Habilitar Row Level Security (RLS)
ALTER TABLE public.company_shipments ENABLE ROW LEVEL SECURITY;

-- Políticas de seguridad RLS: Solo usuarios autorizados de la empresa pueden acceder
DROP POLICY IF EXISTS "Users can view shipments of their company" ON public.company_shipments;
CREATE POLICY "Users can view shipments of their company" ON public.company_shipments
    FOR SELECT TO authenticated
    USING (
        company_id IN (
            SELECT default_company_id FROM public.profiles WHERE id = auth.uid()
            UNION
            SELECT company_id FROM public.user_company_access WHERE user_id = auth.uid() AND active = true
        )
        OR EXISTS (
            SELECT 1 FROM public.profiles WHERE id = auth.uid() AND (is_super_admin = true OR email = 'admin@infinitesmells.com')
        )
    );

DROP POLICY IF EXISTS "Users can insert shipments in their company" ON public.company_shipments;
CREATE POLICY "Users can insert shipments in their company" ON public.company_shipments
    FOR INSERT TO authenticated
    WITH CHECK (
        company_id IN (
            SELECT default_company_id FROM public.profiles WHERE id = auth.uid()
            UNION
            SELECT company_id FROM public.user_company_access WHERE user_id = auth.uid() AND active = true
        )
        OR EXISTS (
            SELECT 1 FROM public.profiles WHERE id = auth.uid() AND (is_super_admin = true OR email = 'admin@infinitesmells.com')
        )
    );

DROP POLICY IF EXISTS "Users can update shipments of their company" ON public.company_shipments;
CREATE POLICY "Users can update shipments of their company" ON public.company_shipments
    FOR UPDATE TO authenticated
    USING (
        company_id IN (
            SELECT default_company_id FROM public.profiles WHERE id = auth.uid()
            UNION
            SELECT company_id FROM public.user_company_access WHERE user_id = auth.uid() AND active = true
        )
        OR EXISTS (
            SELECT 1 FROM public.profiles WHERE id = auth.uid() AND (is_super_admin = true OR email = 'admin@infinitesmells.com')
        )
    );

DROP POLICY IF EXISTS "Users can delete shipments of their company" ON public.company_shipments;
CREATE POLICY "Users can delete shipments of their company" ON public.company_shipments
    FOR DELETE TO authenticated
    USING (
        company_id IN (
            SELECT default_company_id FROM public.profiles WHERE id = auth.uid()
            UNION
            SELECT company_id FROM public.user_company_access WHERE user_id = auth.uid() AND active = true
        )
        OR EXISTS (
            SELECT 1 FROM public.profiles WHERE id = auth.uid() AND (is_super_admin = true OR email = 'admin@infinitesmells.com')
        )
    );
