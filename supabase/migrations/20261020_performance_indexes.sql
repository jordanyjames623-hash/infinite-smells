-- Migración: Índices de rendimiento y optimización de velocidad (Infinite Platform)
-- Bloque 1, 2 y 3: Elimina escaneos secuenciales, lag en panel/catálogo y mantiene peso mínimo de almacenamiento

-- 1. Facturas: Búsqueda rápida por movimiento y ordenamiento de consecutivo
CREATE INDEX IF NOT EXISTS idx_invoices_company_movement ON public.invoices(company_id, movement_id);
CREATE INDEX IF NOT EXISTS idx_invoices_company_type_created ON public.invoices(company_id, type, created_at DESC);

-- 2. Empresas y Tenants: Búsqueda instantánea por slug
CREATE INDEX IF NOT EXISTS idx_companies_slug ON public.companies(slug);

-- 3. Órdenes y Movimientos: Filtros por empresa, sucursal y fecha
CREATE INDEX IF NOT EXISTS idx_orders_company_created ON public.orders(company_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_store_created ON public.orders(store_id, created_at DESC);

-- 4. Productos: Filtrado por empresa, activos, slug y variantes padre/hijo
CREATE INDEX IF NOT EXISTS idx_products_company_active ON public.products(company_id, active);
CREATE INDEX IF NOT EXISTS idx_products_company_parent ON public.products(company_id, parent_id);
CREATE INDEX IF NOT EXISTS idx_products_slug ON public.products(slug);

-- 5. Inventario: Búsqueda de stock por sucursal y producto
CREATE INDEX IF NOT EXISTS idx_inventory_store_product ON public.inventory(store_id, product_id);

-- 6. Auditoría y Logs: Búsqueda por empresa y fecha
CREATE INDEX IF NOT EXISTS idx_audit_logs_company_created ON public.audit_logs(company_id, created_at DESC);

-- 7. Plantillas visuales: Búsqueda por ID activa y asignaciones
CREATE INDEX IF NOT EXISTS idx_templates_active ON public.templates(id) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_company_templates_comp ON public.company_templates(company_id, template_id);

-- 8. Política de retención (Bloque 3): Conservar 90 días en audit_logs para peso mínimo de BD
DELETE FROM public.audit_logs WHERE created_at < NOW() - INTERVAL '90 days';
