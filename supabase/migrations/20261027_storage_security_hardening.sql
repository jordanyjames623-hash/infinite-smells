-- ==============================================================================
-- MIGRACIÓN DE SEGURIDAD: BLINDAJE DE SUPABASE STORAGE (storage.objects)
-- Fecha: 2026-10-27
-- Objetivo: Cerrar vulnerabilidad de subida y borrado anónimo en 'product-images'
--           y en cualquier otro bucket.
--
-- Reglas:
-- 1. SELECT público en 'product-images' para que el catálogo cargue sin sesión.
-- 2. INSERT / UPDATE / DELETE en 'product-images' estrictamente para personal
--    autenticado ('admin', 'manager') o vía service_role del servidor.
-- 3. Cero permisos de escritura o borrado para el rol 'anon'.
-- ==============================================================================

-- 1. Asegurar que RLS esté activo en storage.objects
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

-- 2. Limpieza de políticas inseguras / permisivas previas en storage.objects
DO $$
DECLARE
    pol RECORD;
BEGIN
    FOR pol IN
        SELECT policyname
        FROM pg_policies
        WHERE schemaname = 'storage'
          AND tablename = 'objects'
    LOOP
        -- Eliminar cualquier política previa de inserción, actualización o borrado abierta
        IF pol.policyname ILIKE '%product-images%'
           OR pol.policyname ILIKE '%product_images%'
           OR pol.policyname ILIKE '%receipts%'
           OR pol.policyname ILIKE '%public%insert%'
           OR pol.policyname ILIKE '%public%update%'
           OR pol.policyname ILIKE '%public%delete%'
           OR pol.policyname ILIKE '%anon%insert%'
           OR pol.policyname ILIKE '%anon%update%'
           OR pol.policyname ILIKE '%anon%delete%'
           OR pol.policyname ILIKE '%anyone%'
           OR pol.policyname ILIKE '%give users access%'
        THEN
            EXECUTE format('DROP POLICY IF EXISTS %I ON storage.objects', pol.policyname);
        END IF;
    END LOOP;
END $$;

-- 3. POLÍTICAS FORMALES PARA EL BUCKET: product-images

-- 3.1. LECTURA PÚBLICA (Catálogo visible para visitantes sin sesión)
CREATE POLICY "product_images_public_read"
ON storage.objects FOR SELECT
TO public
USING (bucket_id = 'product-images');

-- 3.2. INSERCIÓN (SOLO usuarios autenticados con rol admin o manager en profiles)
CREATE POLICY "product_images_admin_insert"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
    bucket_id = 'product-images'
    AND EXISTS (
        SELECT 1 FROM public.profiles
        WHERE profiles.id = auth.uid()
          AND profiles.active = true
          AND profiles.role IN ('admin', 'manager')
    )
);

-- 3.3. ACTUALIZACIÓN (SOLO usuarios autenticados con rol admin o manager en profiles)
CREATE POLICY "product_images_admin_update"
ON storage.objects FOR UPDATE
TO authenticated
USING (
    bucket_id = 'product-images'
    AND EXISTS (
        SELECT 1 FROM public.profiles
        WHERE profiles.id = auth.uid()
          AND profiles.active = true
          AND profiles.role IN ('admin', 'manager')
    )
)
WITH CHECK (
    bucket_id = 'product-images'
    AND EXISTS (
        SELECT 1 FROM public.profiles
        WHERE profiles.id = auth.uid()
          AND profiles.active = true
          AND profiles.role IN ('admin', 'manager')
    )
);

-- 3.4. BORRADO (SOLO usuarios autenticados con rol admin o manager en profiles)
CREATE POLICY "product_images_admin_delete"
ON storage.objects FOR DELETE
TO authenticated
USING (
    bucket_id = 'product-images'
    AND EXISTS (
        SELECT 1 FROM public.profiles
        WHERE profiles.id = auth.uid()
          AND profiles.active = true
          AND profiles.role IN ('admin', 'manager')
    )
);

-- 4. POLÍTICAS FORMALES PARA EL BUCKET: receipts (Comprobantes)

-- 4.1. LECTURA (Visible vía URL pública generada o para personal autenticado)
CREATE POLICY "receipts_public_read"
ON storage.objects FOR SELECT
TO public
USING (bucket_id = 'receipts');

-- 4.2. MODIFICACIÓN Y BORRADO (SOLO administradores autenticados)
-- Nota: La subida de comprobantes desde el checkout ahora se procesa vía Server Action
-- en el servidor con service_role, por lo que anon NO requiere acceso directo a storage.objects.
CREATE POLICY "receipts_admin_modify"
ON storage.objects FOR ALL
TO authenticated
USING (
    bucket_id = 'receipts'
    AND EXISTS (
        SELECT 1 FROM public.profiles
        WHERE profiles.id = auth.uid()
          AND profiles.active = true
          AND profiles.role IN ('admin', 'manager')
    )
)
WITH CHECK (
    bucket_id = 'receipts'
    AND EXISTS (
        SELECT 1 FROM public.profiles
        WHERE profiles.id = auth.uid()
          AND profiles.active = true
          AND profiles.role IN ('admin', 'manager')
    )
);

-- 5. DEFENSA EN PROFUNDIDAD: Revocar permisos directos de escritura al rol anon
REVOKE INSERT, UPDATE, DELETE ON TABLE storage.objects FROM anon;
