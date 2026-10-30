-- La columna customer_type (y posiblemente las de crédito) nunca se creó en
-- producción: las migraciones 20260929_wholesale_b2b y 20261005_customer_credit
-- no se aplicaron. Por eso CADA guardado de cliente caía en el fallback que
-- borra discount_percent (y el resto) y el descuento nunca persistía en la
-- columna — aunque la etiqueta [DESCUENTO:20%] sí quedaba en notas y el POS
-- la aplicaba (de ahí la contradicción ficha 0 / POS 20%).
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS customer_type text DEFAULT 'final' CHECK (customer_type IN ('final', 'wholesale'));
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS wholesale_code text DEFAULT NULL;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS credit_enabled boolean DEFAULT false;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS credit_limit numeric(12,2) DEFAULT NULL;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS discount_percent numeric(5,2) NOT NULL DEFAULT 0;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS wholesale_tier integer DEFAULT NULL;
-- Los mayoristas quedaron como 'final' por el DEFAULT: se corrigen por sus
-- propias marcas (etiqueta en notas o código mayorista).
UPDATE public.customers SET customer_type = 'wholesale' WHERE notes LIKE '%[TIPO:MAYORISTA]%' OR notes LIKE '%[MAYORISTA]%' OR wholesale_code IS NOT NULL;
