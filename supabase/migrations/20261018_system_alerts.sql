-- Migración: Tabla system_alerts para Monitoreo Automático del Negocio (ADMIN-AI-2)

CREATE TABLE IF NOT EXISTS public.system_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID REFERENCES public.companies(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('duplicate_order', 'stuck_order', 'negative_stock', 'error_spike', 'anomalous_sales')),
  severity TEXT NOT NULL CHECK (severity IN ('info', 'warning', 'critical')),
  title TEXT NOT NULL,
  detail JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_read BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Índices de rendimiento
CREATE INDEX IF NOT EXISTS idx_system_alerts_company_created ON public.system_alerts(company_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_system_alerts_unread ON public.system_alerts(company_id, is_read) WHERE is_read = false;
CREATE INDEX IF NOT EXISTS idx_system_alerts_type ON public.system_alerts(type);

-- Habilitar Row Level Security (RLS)
ALTER TABLE public.system_alerts ENABLE ROW LEVEL SECURITY;

-- Política de lectura para personal administrativo y gerencial
CREATE POLICY "Admins and managers can view company alerts"
ON public.system_alerts
FOR SELECT
TO authenticated
USING (
  company_id IS NULL OR
  EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
    AND p.active = true
    AND (
      p.is_super_admin = true
      OR p.role IN ('admin', 'manager')
      OR p.default_company_id = system_alerts.company_id
    )
  )
);

-- Política de actualización (marcar leída)
CREATE POLICY "Admins and managers can update alert read status"
ON public.system_alerts
FOR UPDATE
TO authenticated
USING (
  company_id IS NULL OR
  EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
    AND p.active = true
    AND (
      p.is_super_admin = true
      OR p.role IN ('admin', 'manager')
      OR p.default_company_id = system_alerts.company_id
    )
  )
)
WITH CHECK (
  company_id IS NULL OR
  EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
    AND p.active = true
    AND (
      p.is_super_admin = true
      OR p.role IN ('admin', 'manager')
      OR p.default_company_id = system_alerts.company_id
    )
  )
);

-- Política de servicio (Service Role puede insertar y gestionar todo)
CREATE POLICY "Service role full access on system_alerts"
ON public.system_alerts
FOR ALL
TO service_role
USING (true)
WITH CHECK (true);
