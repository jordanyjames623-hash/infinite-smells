-- ==============================================================================
-- MIGRACIÓN: POLÍTICAS RLS PARA TURNOS DE CAJA Y MOVIMIENTOS
-- Fecha: 2026-09-27
-- Resuelve: "new row violates row-level security policy for table 'cash_shifts'"
-- ==============================================================================

-- 1. Habilitar RLS en cash_shifts y cash_movements
ALTER TABLE public.cash_shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_movements ENABLE ROW LEVEL SECURITY;

-- 2. Políticas para Turnos de Caja (cash_shifts)
DROP POLICY IF EXISTS "Authenticated users can select cash_shifts" ON public.cash_shifts;
CREATE POLICY "Authenticated users can select cash_shifts" ON public.cash_shifts
    FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Authenticated users can insert cash_shifts" ON public.cash_shifts;
CREATE POLICY "Authenticated users can insert cash_shifts" ON public.cash_shifts
    FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated users can update cash_shifts" ON public.cash_shifts;
CREATE POLICY "Authenticated users can update cash_shifts" ON public.cash_shifts
    FOR UPDATE TO authenticated USING (true);

-- 3. Políticas para Movimientos de Caja (cash_movements)
DROP POLICY IF EXISTS "Authenticated users can select cash_movements" ON public.cash_movements;
CREATE POLICY "Authenticated users can select cash_movements" ON public.cash_movements
    FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Authenticated users can insert cash_movements" ON public.cash_movements;
CREATE POLICY "Authenticated users can insert cash_movements" ON public.cash_movements
    FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated users can update cash_movements" ON public.cash_movements;
CREATE POLICY "Authenticated users can update cash_movements" ON public.cash_movements
    FOR UPDATE TO authenticated USING (true);
