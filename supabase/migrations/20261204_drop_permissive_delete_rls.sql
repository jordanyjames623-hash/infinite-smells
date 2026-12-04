-- Etapa 3 (C-03, P0 dic-2026): eliminar las políticas DELETE abiertas USING (true)
-- y revocar el privilegio DELETE de anon/authenticated.
--
-- Estado real en producción (verificado por JC en Supabase, 2026-12-04):
--   - USING (true), qual=true: admin_delete_order_items, anon_delete_order_items,
--     admin_delete_orders, anon_delete_orders.
--   - Ya acotadas y PRESERVADAS por esta migración: categories_delete,
--     customers_delete, products_delete (is_admin() AND same_company(company_id))
--     y "Tenant users can delete suppliers" (P1).
--   - Sin política DELETE y con RLS activado (denegado por defecto): roles, role_permissions.
--
-- Los borrados legítimos van por Server Actions guardadas con service_role
-- (deleteCustomerAction, deleteProductAction, deleteCategoryAction,
-- deleteSupplierAction), así que el REVOKE no rompe el panel.
--
-- SECUENCIA: ejecutar este archivo DESPUÉS de fusionar el PR de la Etapa 3
-- y de fusionar + re-verificar en vivo el hotfix de listas legacy
-- (company_id NULL). El REVOKE rompe los borrados directos desde el navegador,
-- que la Etapa 3 ya eliminó del código.

-- 1. Revocar DELETE de anon
REVOKE DELETE ON public.orders FROM anon;
REVOKE DELETE ON public.order_items FROM anon;
REVOKE DELETE ON public.products FROM anon;
REVOKE DELETE ON public.categories FROM anon;
REVOKE DELETE ON public.customers FROM anon;
REVOKE DELETE ON public.roles FROM anon;
REVOKE DELETE ON public.role_permissions FROM anon;
REVOKE ALL ON public.suppliers FROM anon;

-- 2. Revocar DELETE de authenticated
REVOKE DELETE ON public.orders FROM authenticated;
REVOKE DELETE ON public.order_items FROM authenticated;
REVOKE DELETE ON public.products FROM authenticated;
REVOKE DELETE ON public.categories FROM authenticated;
REVOKE DELETE ON public.customers FROM authenticated;
REVOKE DELETE ON public.roles FROM authenticated;
REVOKE DELETE ON public.role_permissions FROM authenticated;

-- 3. Eliminar las políticas DELETE abiertas confirmadas en producción
DROP POLICY IF EXISTS "admin_delete_order_items" ON public.order_items;
DROP POLICY IF EXISTS "anon_delete_order_items" ON public.order_items;
DROP POLICY IF EXISTS "admin_delete_orders" ON public.orders;
DROP POLICY IF EXISTS "anon_delete_orders" ON public.orders;

-- 4. Eliminar (si existieran) las políticas del documento original de auditoría
DROP POLICY IF EXISTS "Anon can delete orders" ON public.orders;
DROP POLICY IF EXISTS "Anon can delete order_items" ON public.order_items;
DROP POLICY IF EXISTS "Anon can delete suppliers" ON public.suppliers;
DROP POLICY IF EXISTS "Authenticated can delete suppliers" ON public.suppliers;
DROP POLICY IF EXISTS "Authenticated users can delete orders" ON public.orders;
DROP POLICY IF EXISTS "Authenticated users can delete order_items" ON public.order_items;
DROP POLICY IF EXISTS "Authenticated users can delete products" ON public.products;
DROP POLICY IF EXISTS "Authenticated users can delete categories" ON public.categories;
DROP POLICY IF EXISTS "Authenticated users can delete customers" ON public.customers;
DROP POLICY IF EXISTS "Authenticated users can delete roles" ON public.roles;
DROP POLICY IF EXISTS "Authenticated users can delete role_permissions" ON public.role_permissions;
