-- ==============================================================================
-- MIGRACIÓN: POLÍTICAS RLS PARA ROLES Y PERMISOS
-- Fecha: 2026-09-27
-- Resuelve permisos y operaciones de roles en la plataforma
-- ==============================================================================

-- 1. Habilitar RLS en roles y role_permissions
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;

-- 2. Políticas para Roles (roles)
DROP POLICY IF EXISTS "Authenticated users can select roles" ON public.roles;
CREATE POLICY "Authenticated users can select roles" ON public.roles
    FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Authenticated users can insert roles" ON public.roles;
CREATE POLICY "Authenticated users can insert roles" ON public.roles
    FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated users can update roles" ON public.roles;
CREATE POLICY "Authenticated users can update roles" ON public.roles
    FOR UPDATE TO authenticated USING (true);

DROP POLICY IF EXISTS "Authenticated users can delete roles" ON public.roles;
CREATE POLICY "Authenticated users can delete roles" ON public.roles
    FOR DELETE TO authenticated USING (true);

-- 3. Políticas para Permisos de Roles (role_permissions)
DROP POLICY IF EXISTS "Authenticated users can select role_permissions" ON public.role_permissions;
CREATE POLICY "Authenticated users can select role_permissions" ON public.role_permissions
    FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Authenticated users can insert role_permissions" ON public.role_permissions;
CREATE POLICY "Authenticated users can insert role_permissions" ON public.role_permissions
    FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated users can update role_permissions" ON public.role_permissions;
CREATE POLICY "Authenticated users can update role_permissions" ON public.role_permissions
    FOR UPDATE TO authenticated USING (true);

DROP POLICY IF EXISTS "Authenticated users can delete role_permissions" ON public.role_permissions;
CREATE POLICY "Authenticated users can delete role_permissions" ON public.role_permissions
    FOR DELETE TO authenticated USING (true);
