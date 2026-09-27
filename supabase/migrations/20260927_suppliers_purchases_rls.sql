-- ==============================================================================
-- MIGRACIÓN: POLÍTICAS RLS PARA PROVEEDORES Y ÓRDENES DE COMPRA
-- Fecha: 2026-09-27
-- Resuelve: "new row violates row-level security policy for table 'suppliers'"
-- ==============================================================================

-- 1. Habilitar RLS en tablas de compras si no están habilitadas
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_order_items ENABLE ROW LEVEL SECURITY;

-- 2. Políticas para Proveedores (suppliers)
DROP POLICY IF EXISTS "Authenticated users can select suppliers" ON public.suppliers;
CREATE POLICY "Authenticated users can select suppliers" ON public.suppliers
    FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Authenticated users can insert suppliers" ON public.suppliers;
CREATE POLICY "Authenticated users can insert suppliers" ON public.suppliers
    FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated users can update suppliers" ON public.suppliers;
CREATE POLICY "Authenticated users can update suppliers" ON public.suppliers
    FOR UPDATE TO authenticated USING (true);

DROP POLICY IF EXISTS "Authenticated users can delete suppliers" ON public.suppliers;
CREATE POLICY "Authenticated users can delete suppliers" ON public.suppliers
    FOR DELETE TO authenticated USING (true);

-- 3. Políticas para Órdenes de Compra (purchase_orders)
DROP POLICY IF EXISTS "Authenticated users can select purchase_orders" ON public.purchase_orders;
CREATE POLICY "Authenticated users can select purchase_orders" ON public.purchase_orders
    FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Authenticated users can insert purchase_orders" ON public.purchase_orders;
CREATE POLICY "Authenticated users can insert purchase_orders" ON public.purchase_orders
    FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated users can update purchase_orders" ON public.purchase_orders;
CREATE POLICY "Authenticated users can update purchase_orders" ON public.purchase_orders
    FOR UPDATE TO authenticated USING (true);

-- 4. Políticas para Líneas de Órdenes de Compra (purchase_order_items)
DROP POLICY IF EXISTS "Authenticated users can select purchase_order_items" ON public.purchase_order_items;
CREATE POLICY "Authenticated users can select purchase_order_items" ON public.purchase_order_items
    FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Authenticated users can insert purchase_order_items" ON public.purchase_order_items;
CREATE POLICY "Authenticated users can insert purchase_order_items" ON public.purchase_order_items
    FOR INSERT TO authenticated WITH CHECK (true);
