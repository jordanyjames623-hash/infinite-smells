-- 2026-10-30: permitir que el inventario quede en 0 o en negativo (pedido de JC).
-- La función adjust_inventory convertía cualquier check_violation en
-- 'El inventario no puede quedar en negativo' y rechazaba el delta 0;
-- el piso real era el CHECK inventory_quantity_check (quantity >= 0).
-- Se quita el piso y el raise de delta 0. El resto de la función queda
-- intacto (is_manager_up, motivos válidos, auditoría de movimientos,
-- SECURITY DEFINER y search_path como en producción).
-- CORRER EN SUPABASE (SQL editor) ANTES de mergear la rama con el fix
-- del formulario de Ajustar; el archivo queda versionado aquí.

ALTER TABLE public.inventory DROP CONSTRAINT IF EXISTS inventory_quantity_check;

CREATE OR REPLACE FUNCTION public.adjust_inventory(p_product uuid, p_store uuid, p_delta integer, p_reason text DEFAULT 'adjustment'::text, p_note text DEFAULT NULL::text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_qty int;
begin
  if not public.is_manager_up() then raise exception 'No autorizado'; end if;
  if p_reason not in ('restock', 'adjustment') then raise exception 'Motivo no válido'; end if;

  begin
    insert into public.inventory as i (product_id, store_id, quantity)
    values (p_product, p_store, p_delta)
    on conflict (product_id, store_id) do update set quantity = i.quantity + p_delta, updated_at = now()
    returning i.quantity into v_qty;
  exception when check_violation then
    raise exception 'El inventario no puede quedar en negativo';
  end;

  insert into public.inventory_movements (product_id, store_id, delta, reason, user_id, note)
  values (p_product, p_store, p_delta, p_reason, auth.uid(), p_note);
  return v_qty;
end $function$;
