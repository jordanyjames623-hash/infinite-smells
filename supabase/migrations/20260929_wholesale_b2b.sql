-- ==============================================================================
-- INFINITE PLATFORM — MIGRACIÓN VENTAS AL POR MAYOR & PORTAL B2B
-- Fecha: 2026-09-29
-- ==============================================================================

-- 1. PRECIO AL POR MAYOR EN PRODUCTOS (NULL POR DEFECTO PARA MERCANCÍA EXISTENTE)
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS wholesale_price numeric DEFAULT NULL;

-- 2. TIPO DE CLIENTE Y CÓDIGO MAYORISTA
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS customer_type text DEFAULT 'final' CHECK (customer_type IN ('final', 'wholesale'));
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS wholesale_code text DEFAULT NULL;
