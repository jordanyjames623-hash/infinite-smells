-- Migración: Sizes (Tallas) y Variantes de Producto (Infinite Smells)

-- 1. Agregar columnas size_type, size_value y parent_id a la tabla products
ALTER TABLE public.products
ADD COLUMN IF NOT EXISTS size_type TEXT CHECK (size_type IN ('liquid', 'superior', 'inferior')),
ADD COLUMN IF NOT EXISTS size_value TEXT,
ADD COLUMN IF NOT EXISTS parent_id UUID REFERENCES public.products(id) ON DELETE SET NULL;

-- 2. Índices de rendimiento
CREATE INDEX IF NOT EXISTS idx_products_size_type ON public.products(size_type);
CREATE INDEX IF NOT EXISTS idx_products_parent_id ON public.products(parent_id);

-- 3. Si catalog_products es una vista, asegurar que exponga las nuevas columnas
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_views WHERE schemaname = 'public' AND viewname = 'catalog_products'
  ) THEN
    EXECUTE 'CREATE OR REPLACE VIEW public.catalog_products AS SELECT p.*, c.name AS category_name, c.slug AS category_slug FROM public.products p LEFT JOIN public.categories c ON p.category_id = c.id';
  END IF;
END $$;
