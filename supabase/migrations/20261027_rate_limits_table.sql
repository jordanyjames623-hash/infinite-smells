-- ==============================================================================
-- TABLA DE RATE LIMITING DISTRIBUIDO (rate_limits)
-- Fecha: 2026-10-27
-- Objetivo: Almacenar ráfagas de intentos por IP/sesión para proteger endpoints
--           públicos de fuerza bruta de códigos mayoristas entre instancias.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.rate_limits (
    key text PRIMARY KEY,
    count integer NOT NULL DEFAULT 1,
    reset_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- RLS activo: restringido a service_role (el servidor)
ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;

-- Índice para consultas y limpiezas rápidas
CREATE INDEX IF NOT EXISTS idx_rate_limits_reset_at ON public.rate_limits (reset_at);
