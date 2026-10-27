-- ==============================================================================
-- BLINDAJE DE SUPABASE STORAGE (storage.objects)
-- Fecha: 2026-10-27
--
-- NOTA IMPORTANTE:
-- La tabla storage.objects pertenece al usuario interno 'supabase_storage_admin'
-- y ya tiene RLS activado por defecto. NO se debe ejecutar 'ALTER TABLE' ni 'REVOKE'
-- sobre storage.objects para evitar el error 42501 ("must be owner of table objects").
-- Solo se deben ejecutar DROP POLICY y CREATE POLICY.
-- ==============================================================================

-- 1. Limpieza de políticas permisivas previas en storage.objects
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

-- 2. POLÍTICAS PARA EL BUCKET: product-images

-- 2.1. LECTURA PÚBLICA (Catálogo visible para visitantes sin sesión)
DROP POLICY IF EXISTS "product_images_public_read" ON storage.objects;
CREATE POLICY "product_images_public_read"
ON storage.objects FOR SELECT
TO public
USING (bucket_id = 'product-images');

-- 2.2. INSERCIÓN (SOLO usuarios autenticados con rol admin o manager)
DROP POLICY IF EXISTS "product_images_admin_insert" ON storage.objects;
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

-- 2.3. ACTUALIZACIÓN (SOLO usuarios autenticados con rol admin o manager)
DROP POLICY IF EXISTS "product_images_admin_update" ON storage.objects;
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

-- 2.4. BORRADO (SOLO usuarios autenticados con rol admin o manager)
DROP POLICY IF EXISTS "product_images_admin_delete" ON storage.objects;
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

-- 3. POLÍTICAS PARA EL BUCKET: receipts (Comprobantes de transferencia)

-- 3.1. LECTURA (Visible vía URL pública o para personal)
DROP POLICY IF EXISTS "receipts_public_read" ON storage.objects;
CREATE POLICY "receipts_public_read"
ON storage.objects FOR SELECT
TO public
USING (bucket_id = 'receipts');

-- 3.2. GESTIÓN TOTAL (SOLO personal administrativo autenticado)
-- Nota: La subida de comprobantes desde el carrito ahora se procesa vía Server Action
-- en el servidor con service_role, por lo que anon NO requiere acceso directo a storage.objects.
DROP POLICY IF EXISTS "receipts_admin_modify" ON storage.objects;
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
