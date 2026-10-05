-- Migración para control de habilitación de crédito por cliente
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS credit_enabled boolean DEFAULT false;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS credit_limit numeric(12,2) DEFAULT NULL;
