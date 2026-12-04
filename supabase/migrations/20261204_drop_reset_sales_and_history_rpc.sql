-- C-01: la RPC reset_sales_and_history ya no se usa desde el código
-- (src/actions/settings.ts ahora borra acotado por company_id sin RPC).
DROP FUNCTION IF EXISTS public.reset_sales_and_history(text);
