-- ==============================================================================
-- MIGRACIÓN: CUENTAS POR PAGAR (SUPLIDORES, PRÉSTAMOS, TARJETAS, SERVICIOS)
-- Fecha: 2026-09-27
-- Módulo: Cuentas por Cobrar / Pagar
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.accounts_payable (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid NOT NULL DEFAULT 'c0000000-0000-0000-0000-000000000001',
    store_id uuid,
    supplier_id uuid REFERENCES public.suppliers(id) ON DELETE SET NULL,
    category text NOT NULL CHECK (category IN ('supplier', 'loan', 'credit_card', 'service', 'other')),
    creditor_name text NOT NULL,
    concept text NOT NULL,
    total_amount numeric NOT NULL DEFAULT 0,
    pending_amount numeric NOT NULL DEFAULT 0,
    due_date date,
    reference_number text,
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'partial', 'paid', 'cancelled')),
    payment_method text DEFAULT 'transferencia',
    notes text,
    created_by uuid,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.payable_payments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    payable_id uuid NOT NULL REFERENCES public.accounts_payable(id) ON DELETE CASCADE,
    amount numeric NOT NULL DEFAULT 0,
    payment_method text NOT NULL DEFAULT 'efectivo',
    payment_date timestamptz NOT NULL DEFAULT now(),
    reference text,
    notes text,
    created_by uuid,
    created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.accounts_payable ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payable_payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can select accounts_payable" ON public.accounts_payable;
CREATE POLICY "Authenticated users can select accounts_payable" ON public.accounts_payable FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Authenticated users can insert accounts_payable" ON public.accounts_payable;
CREATE POLICY "Authenticated users can insert accounts_payable" ON public.accounts_payable FOR INSERT TO authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "Authenticated users can update accounts_payable" ON public.accounts_payable;
CREATE POLICY "Authenticated users can update accounts_payable" ON public.accounts_payable FOR UPDATE TO authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "Authenticated users can delete accounts_payable" ON public.accounts_payable;
CREATE POLICY "Authenticated users can delete accounts_payable" ON public.accounts_payable FOR DELETE TO authenticated USING (true);

DROP POLICY IF EXISTS "Authenticated users can select payable_payments" ON public.payable_payments;
CREATE POLICY "Authenticated users can select payable_payments" ON public.payable_payments FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Authenticated users can insert payable_payments" ON public.payable_payments;
CREATE POLICY "Authenticated users can insert payable_payments" ON public.payable_payments FOR INSERT TO authenticated WITH CHECK (true);
