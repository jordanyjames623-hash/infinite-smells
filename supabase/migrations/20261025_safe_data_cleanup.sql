-- ==============================================================================
-- INFINITE SMELLS — LIMPIEZA SEGURA DE DATOS (PARTE 1: PUNTOS 1, 2 y 5)
-- Fecha: 2026-10-25
-- ==============================================================================

-- 1. Corregir errata «PREMMIUM» -> «PREMIUM» en la descripción de plantillas (LEIAN PERFUMES)
UPDATE public.templates
SET description = REPLACE(REPLACE(description, 'PREMMIUM', 'PREMIUM'), 'premmium', 'premium'),
    updated_at = NOW()
WHERE description ILIKE '%premmium%';

-- 2. Ordenar secuencialmente las categorías (1, 2, 3, 4...) por empresa para que no compartan sort_order = 1
WITH ranked_categories AS (
  SELECT
    id,
    ROW_NUMBER() OVER (
      PARTITION BY COALESCE(company_id, 'c0000000-0000-0000-0000-000000000001'::uuid)
      ORDER BY
        CASE
          WHEN LOWER(slug) IN ('perfumes', 'fragancias') THEN 1
          WHEN LOWER(slug) IN ('mujer', 'damas') THEN 2
          WHEN LOWER(slug) IN ('hombre', 'caballeros') THEN 3
          WHEN LOWER(slug) IN ('unisex', 'arabes') THEN 4
          WHEN LOWER(slug) IN ('decants', 'decant') THEN 5
          ELSE 10
        END,
        sort_order ASC,
        name ASC
    ) AS new_sort_order
  FROM public.categories
)
UPDATE public.categories c
SET sort_order = r.new_sort_order
FROM ranked_categories r
WHERE c.id = r.id;

-- 5. Eliminar fila de prueba de la sonda de seguridad en audit_logs
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'audit_logs' AND column_name = 'table_name'
  ) THEN
    EXECUTE $q$DELETE FROM public.audit_logs WHERE table_name = 'security_probe'$q$;
  END IF;

  DELETE FROM public.audit_logs
  WHERE module = 'security_probe' OR action = 'security_probe' OR entity_id = 'security_probe';
END $$;
