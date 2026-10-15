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

-- 4. Políticas de eliminación para pedidos / cotizaciones y renglones dependientes
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can delete orders" ON public.orders;
CREATE POLICY "Authenticated users can delete orders" ON public.orders
    FOR DELETE TO authenticated USING (true);

DROP POLICY IF EXISTS "Authenticated users can delete order_items" ON public.order_items;
CREATE POLICY "Authenticated users can delete order_items" ON public.order_items
    FOR DELETE TO authenticated USING (true);

DROP POLICY IF EXISTS "Anon can delete orders" ON public.orders;
CREATE POLICY "Anon can delete orders" ON public.orders
    FOR DELETE TO anon USING (true);

DROP POLICY IF EXISTS "Anon can delete order_items" ON public.order_items;
CREATE POLICY "Anon can delete order_items" ON public.order_items
    FOR DELETE TO anon USING (true);

GRANT DELETE ON public.orders TO authenticated, anon;
GRANT DELETE ON public.order_items TO authenticated, anon;

-- 5. Políticas de eliminación para clientes
DROP POLICY IF EXISTS "Authenticated users can delete customers" ON public.customers;
CREATE POLICY "Authenticated users can delete customers" ON public.customers
    FOR DELETE TO authenticated USING (true);

GRANT DELETE ON public.products TO authenticated, anon;
GRANT DELETE ON public.categories TO authenticated, anon;
GRANT DELETE ON public.suppliers TO authenticated, anon;
GRANT DELETE ON public.customers TO authenticated, anon;
