-- Auto-registro de colaborador (tanda dic-2026).
-- La tabla guarda SOLICITUDES pendientes. El registro público NUNCA inserta
-- en `collaborators`: el colaborador solo se crea en servidor cuando el
-- pedido calificante (mínimo 2 piezas) se marca como Entregado, o cuando el
-- admin acepta la solicitud manualmente desde Colaboradores.
CREATE TABLE IF NOT EXISTS public.collaborator_registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL DEFAULT 'c0000000-0000-0000-0000-000000000001',
  name text NOT NULL,
  phone text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'rejected')),
  token text NOT NULL UNIQUE,
  order_number integer NULL,
  collaborator_id uuid NULL REFERENCES public.collaborators(id),
  code text NULL,
  activated_via text NULL CHECK (activated_via IN ('auto', 'manual')),
  created_at timestamptz NOT NULL DEFAULT now(),
  activated_at timestamptz NULL
);

-- Un teléfono = una solicitud pendiente. La regla "un teléfono, un
-- colaborador" vive aquí + chequeo en servidor: `collaborators` no tiene
-- unicidad sobre phone (verificado en vivo, Q1/Q2).
CREATE UNIQUE INDEX IF NOT EXISTS uq_collab_reg_phone_pending
  ON public.collaborator_registrations (company_id, phone) WHERE status = 'pending';

ALTER TABLE public.collaborator_registrations ENABLE ROW LEVEL SECURITY;

-- Solo personal de la empresa (misma política staff que `collaborators`).
-- Sin políticas para anon: el registro público va por Server Action con
-- cliente admin, y el seguimiento por token también pasa por servidor.
DROP POLICY IF EXISTS "Staff manage collaborator registrations" ON public.collaborator_registrations;
CREATE POLICY "Staff manage collaborator registrations"
  ON public.collaborator_registrations
  FOR ALL TO authenticated
  USING (is_manager_up() AND same_company(company_id))
  WITH CHECK (is_manager_up() AND same_company(company_id));
