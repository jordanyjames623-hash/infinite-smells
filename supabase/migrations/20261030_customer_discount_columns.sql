-- El descuento automático del cliente nunca persistía: la columna
-- discount_percent no existía en producción y el guardado caía en un
-- fallback silencioso que la descartaba (junto con wholesale_tier y el
-- crédito). Se crean las dos columnas que el panel ya lee y escribe.
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS discount_percent numeric(5,2) NOT NULL DEFAULT 0;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS wholesale_tier integer NOT NULL DEFAULT 1;
