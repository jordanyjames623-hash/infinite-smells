-- Migración: Registro persistente de Facturas y Cotizaciones (Infinite Platform)
-- Base para facturación electrónica futura (DGII e-CF) con foto completa en JSONB

CREATE TABLE IF NOT EXISTS public.invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  movement_id UUID NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('venta', 'cotizacion')),
  number TEXT NOT NULL,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  data JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_invoices_movement UNIQUE (company_id, movement_id, type),
  CONSTRAINT uq_invoices_company_number UNIQUE (company_id, type, number)
);

-- Índices de búsqueda y rendimiento
CREATE INDEX IF NOT EXISTS idx_invoices_company_movement ON public.invoices(company_id, movement_id);
CREATE INDEX IF NOT EXISTS idx_invoices_company_type ON public.invoices(company_id, type);
CREATE INDEX IF NOT EXISTS idx_invoices_issued_at ON public.invoices(issued_at DESC);

-- Habilitar Row Level Security (RLS)
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;

-- 1. Acceso total para Super-admin
DROP POLICY IF EXISTS "Super-admin full access on invoices" ON public.invoices;
CREATE POLICY "Super-admin full access on invoices"
ON public.invoices
FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
    AND p.active = true
    AND (
      p.is_super_admin = true
      OR p.email IN ('jordanyjames623@gmail.com', 'admin@infinitesmells.com')
    )
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
    AND p.active = true
    AND (
      p.is_super_admin = true
      OR p.email IN ('jordanyjames623@gmail.com', 'admin@infinitesmells.com')
    )
  )
);

-- 2. Acceso por empresa para clientes y personal autorizado
DROP POLICY IF EXISTS "Client full access on own company invoices" ON public.invoices;
CREATE POLICY "Client full access on own company invoices"
ON public.invoices
FOR ALL
TO authenticated
USING (
  company_id IN (
    SELECT uca.company_id FROM public.user_company_access uca WHERE uca.user_id = auth.uid() AND uca.active = true
    UNION
    SELECT p.default_company_id FROM public.profiles p WHERE p.id = auth.uid()
  )
)
WITH CHECK (
  company_id IN (
    SELECT uca.company_id FROM public.user_company_access uca WHERE uca.user_id = auth.uid() AND uca.active = true
    UNION
    SELECT p.default_company_id FROM public.profiles p WHERE p.id = auth.uid()
  )
);

-- 3. Acceso service_role para Server Actions y procesos backend
DROP POLICY IF EXISTS "Service role full access on invoices" ON public.invoices;
CREATE POLICY "Service role full access on invoices"
ON public.invoices
FOR ALL
TO service_role
USING (true)
WITH CHECK (true);
