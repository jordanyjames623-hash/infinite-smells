-- Migración: Sistema de Plantillas Visuales Multi-Tenant (Infinite Platform)

-- 1. Tabla de Plantillas
CREATE TABLE IF NOT EXISTS public.templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT,
  logo_url TEXT,
  primary_color TEXT NOT NULL,
  secondary_color TEXT,
  accent_color TEXT,
  font_family TEXT,
  banner_url TEXT,
  preview_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Tabla de relación Muchos a Muchos: Asignación de Plantillas a Empresas
CREATE TABLE IF NOT EXISTS public.company_templates (
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  template_id UUID NOT NULL REFERENCES public.templates(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, template_id)
);

-- 3. Columna de plantilla activa en la tabla companies
ALTER TABLE public.companies 
ADD COLUMN IF NOT EXISTS active_template_id UUID REFERENCES public.templates(id) ON DELETE SET NULL;

-- Índices de búsqueda y rendimiento
CREATE INDEX IF NOT EXISTS idx_company_templates_company_id ON public.company_templates(company_id);
CREATE INDEX IF NOT EXISTS idx_company_templates_template_id ON public.company_templates(template_id);
CREATE INDEX IF NOT EXISTS idx_companies_active_template_id ON public.companies(active_template_id);
CREATE INDEX IF NOT EXISTS idx_templates_is_active ON public.templates(is_active);

-- Habilitar Row Level Security (RLS)
ALTER TABLE public.templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_templates ENABLE ROW LEVEL SECURITY;

-- POLÍTICAS RLS EN public.templates
DROP POLICY IF EXISTS "Super-admin full access on templates" ON public.templates;
CREATE POLICY "Super-admin full access on templates"
ON public.templates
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

DROP POLICY IF EXISTS "Public read active template of companies" ON public.templates;
CREATE POLICY "Public read active template of companies"
ON public.templates
FOR SELECT
TO anon, authenticated
USING (
  is_active = true
  AND (
    id IN (SELECT active_template_id FROM public.companies WHERE active_template_id IS NOT NULL)
  )
);

DROP POLICY IF EXISTS "Client read assigned templates" ON public.templates;
CREATE POLICY "Client read assigned templates"
ON public.templates
FOR SELECT
TO authenticated
USING (
  is_active = true
  AND (
    id IN (
      SELECT ct.template_id
      FROM public.company_templates ct
      JOIN public.user_company_access uca ON uca.company_id = ct.company_id
      WHERE uca.user_id = auth.uid() AND uca.active = true
      UNION
      SELECT ct.template_id
      FROM public.company_templates ct
      JOIN public.profiles p ON p.default_company_id = ct.company_id
      WHERE p.id = auth.uid()
    )
  )
);

DROP POLICY IF EXISTS "Service role full access on templates" ON public.templates;
CREATE POLICY "Service role full access on templates"
ON public.templates
FOR ALL
TO service_role
USING (true)
WITH CHECK (true);


-- POLÍTICAS RLS EN public.company_templates
DROP POLICY IF EXISTS "Super-admin full access on company_templates" ON public.company_templates;
CREATE POLICY "Super-admin full access on company_templates"
ON public.company_templates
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

DROP POLICY IF EXISTS "Client read own company templates" ON public.company_templates;
CREATE POLICY "Client read own company templates"
ON public.company_templates
FOR SELECT
TO authenticated
USING (
  company_id IN (
    SELECT uca.company_id FROM public.user_company_access uca WHERE uca.user_id = auth.uid() AND uca.active = true
    UNION
    SELECT p.default_company_id FROM public.profiles p WHERE p.id = auth.uid()
  )
);

DROP POLICY IF EXISTS "Service role full access on company_templates" ON public.company_templates;
CREATE POLICY "Service role full access on company_templates"
ON public.company_templates
FOR ALL
TO service_role
USING (true)
WITH CHECK (true);


-- SEED INICIAL: Plantillas profesionales de inicio
INSERT INTO public.templates (id, name, description, primary_color, secondary_color, accent_color, font_family, is_active)
VALUES
  ('t0000000-0000-0000-0000-000000000001', 'Esmeralda Imperial', 'Estética insignia de perfumería de nicho en verde bosque profundo y detalles dorados.', '#0d381e', '#1b5e20', '#d4af37', 'Cormorant Garamond', true),
  ('t0000000-0000-0000-0000-000000000002', 'Noir Platino', 'Diseño moderno y minimalista en negro mate profundo con acentos de plata y ámbar.', '#111315', '#24292e', '#f59e0b', 'Inter', true),
  ('t0000000-0000-0000-0000-000000000003', 'Rose Gold Luxury', 'Ambiente cálido y lujoso en tonos oro rosado, crema suave y detalles en bronce.', '#8b4b56', '#b76e79', '#cd7f32', 'Playfair Display', true)
ON CONFLICT (id) DO NOTHING;

-- Asignar plantillas iniciales a la empresa principal
INSERT INTO public.company_templates (company_id, template_id)
VALUES
  ('c0000000-0000-0000-0000-000000000001', 't0000000-0000-0000-0000-000000000001'),
  ('c0000000-0000-0000-0000-000000000001', 't0000000-0000-0000-0000-000000000002'),
  ('c0000000-0000-0000-0000-000000000001', 't0000000-0000-0000-0000-000000000003')
ON CONFLICT (company_id, template_id) DO NOTHING;
