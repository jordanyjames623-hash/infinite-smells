-- Corrección urgente: la migración 20261030_customer_discount_columns creó
-- wholesale_tier con DEFAULT 1, y el servidor interpreta cualquier valor 1
-- como "mayorista Nivel 1" (priceItemsFromServer). Eso rompió las ventas y
-- cotizaciones con un cliente final seleccionado: el servidor exigía el
-- precio mayorista (RD$2,900) aunque el POS mostrara el PVP (RD$3,900).
-- El valor correcto para no-mayorista es NULL (así era antes, cuando la
-- columna no existía). Se devuelve todo a NULL; los próximos guardados
-- ponen el nivel solo a mayoristas (el formulario ya lo hace así).
ALTER TABLE public.customers ALTER COLUMN wholesale_tier DROP NOT NULL;
ALTER TABLE public.customers ALTER COLUMN wholesale_tier SET DEFAULT NULL;
UPDATE public.customers SET wholesale_tier = NULL;
