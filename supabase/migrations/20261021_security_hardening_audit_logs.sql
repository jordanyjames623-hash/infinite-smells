-- ==============================================================================
-- INFINITE SMELLS — BLINDAJE DE SEGURIDAD AUDIT_LOGS (REVOCACIÓN ROL ANON)
-- Fecha: 2026-10-21
-- ==============================================================================

-- 1. Revocar terminantemente todo privilegio de lectura, inserción, actualización y borrado a anon y public
REVOKE ALL ON public.audit_logs FROM anon;
REVOKE ALL ON public.audit_logs FROM public;

-- 2. Eliminar cualquier política RLS permisiva que otorgaba acceso a anon
DROP POLICY IF EXISTS "Anon can insert audit_logs" ON public.audit_logs;
DROP POLICY IF EXISTS "Anon can select audit_logs" ON public.audit_logs;
DROP POLICY IF EXISTS "Anon can update audit_logs" ON public.audit_logs;
DROP POLICY IF EXISTS "Anon can delete audit_logs" ON public.audit_logs;

-- 3. Asegurar Row Level Security activo de manera estricta
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- 4. Reemplazar políticas de authenticated: solo administradores y gerentes activos pueden consultar logs
DROP POLICY IF EXISTS "Authenticated can select audit_logs" ON public.audit_logs;
CREATE POLICY "Authenticated can select audit_logs" ON public.audit_logs
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid()
              AND p.active = true
              AND (
                  p.is_super_admin = true
                  OR p.role IN ('admin', 'manager')
              )
        )
    );

-- 5. Inserción permitida únicamente para usuarios autenticados mediante el backend/servidor
DROP POLICY IF EXISTS "Authenticated can insert audit_logs" ON public.audit_logs;
CREATE POLICY "Authenticated can insert audit_logs" ON public.audit_logs
    FOR INSERT TO authenticated
    WITH CHECK (auth.uid() IS NOT NULL);

-- 6. Limpieza inmediata de la fila de sondeo de seguridad realizada en la auditoría
DELETE FROM public.audit_logs
WHERE module = 'security_probe'
   OR modulo = 'security_probe'
   OR action = 'security_probe'
   OR entity_id = 'security_probe'
   OR registro_id = 'security_probe'
   OR detalle::text ILIKE '%security_probe%';
