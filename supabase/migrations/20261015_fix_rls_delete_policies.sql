-- ==============================================================================
-- MIGRACIÓN: POLÍTICAS RLS DE ELIMINACIÓN (DELETE) PARA ADMIN EN INFINITE SMELLS
-- Fecha: 2026-10-15
-- ==============================================================================

-- 1. Políticas de eliminación para productos
DROP POLICY IF EXISTS "Authenticated users can delete products" ON public.products;
CREATE POLICY "Authenticated users can delete products" ON public.products
    FOR DELETE TO authenticated USING (true);

-- 2. Políticas de eliminación para categorías
DROP POLICY IF EXISTS "Authenticated users can delete categories" ON public.categories;
CREATE POLICY "Authenticated users can delete categories" ON public.categories
    FOR DELETE TO authenticated USING (true);

-- 3. Políticas de eliminación para proveedores
DROP POLICY IF EXISTS "Authenticated users can delete suppliers" ON public.suppliers;
CREATE POLICY "Authenticated users can delete suppliers" ON public.suppliers
    FOR DELETE TO authenticated USING (true);

-- 4. Políticas de eliminación para pedidos / cotizaciones
DROP POLICY IF EXISTS "Authenticated users can delete orders" ON public.orders;
CREATE POLICY "Authenticated users can delete orders" ON public.orders
    FOR DELETE TO authenticated USING (true);

-- 5. Políticas de eliminación para clientes
DROP POLICY IF EXISTS "Authenticated users can delete customers" ON public.customers;
CREATE POLICY "Authenticated users can delete customers" ON public.customers
    FOR DELETE TO authenticated USING (true);
