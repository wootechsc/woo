-- ============================================================
-- 126_professional_multiniche_scheduling.sql
--
-- Agenda Profissional Multi-Nicho (Clínicas, Oficinas, Salões,
-- Barbearias, Veterinárias, Estética, Consultórios, etc.)
-- Adiciona configurações de nicho, terminologia dinâmica,
-- campos personalizados de triagem, recursos físicos (salas,
-- boxes/elevadores, cadeiras), regras de agendamento e
-- enriquecimento da tabela meetings.
--
-- Idempotente, não-destrutiva e com RLS restrito por tenant.
-- ============================================================

-- 1. Configurações de Agenda & Nicho por conta
CREATE TABLE IF NOT EXISTS public.scheduling_settings (
  account_id       uuid PRIMARY KEY REFERENCES public.accounts(id) ON DELETE CASCADE,
  niche_key        text NOT NULL DEFAULT 'general',
  niche_label      text NOT NULL DEFAULT 'Negócio Local',
  terminology      jsonb NOT NULL DEFAULT '{
    "clientLabel": "Cliente",
    "staffLabel": "Profissional",
    "resourceLabel": "Sala / Recurso",
    "serviceLabel": "Serviço",
    "appointmentLabel": "Agendamento"
  }'::jsonb,
  custom_fields    jsonb NOT NULL DEFAULT '[]'::jsonb,
  booking_rules    jsonb NOT NULL DEFAULT '{
    "slot_interval_minutes": 30,
    "min_advance_hours": 1,
    "max_advance_days": 60,
    "auto_confirm": true,
    "cancellation_hours": 12,
    "timezone": "America/Sao_Paulo"
  }'::jsonb,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS set_scheduling_settings_updated_at ON public.scheduling_settings;
CREATE TRIGGER set_scheduling_settings_updated_at BEFORE UPDATE ON public.scheduling_settings
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE public.scheduling_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS scheduling_settings_access ON public.scheduling_settings;
CREATE POLICY scheduling_settings_access ON public.scheduling_settings FOR ALL
  USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));

-- 2. Recursos físicos (Consultórios, Boxes/Elevadores, Cadeiras, Cabines, Equipamentos)
CREATE TABLE IF NOT EXISTS public.scheduling_resources (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id      uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  name            text NOT NULL,
  resource_type   text NOT NULL DEFAULT 'room',
  capacity        integer NOT NULL DEFAULT 1 CHECK (capacity >= 1),
  color           text NOT NULL DEFAULT '#6366f1',
  notes           text,
  is_active       boolean NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT scheduling_resources_account_name UNIQUE (account_id, name)
);

CREATE INDEX IF NOT EXISTS idx_sched_resources_account
  ON public.scheduling_resources(account_id, is_active);

DROP TRIGGER IF EXISTS set_scheduling_resources_updated_at ON public.scheduling_resources;
CREATE TRIGGER set_scheduling_resources_updated_at BEFORE UPDATE ON public.scheduling_resources
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE public.scheduling_resources ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS scheduling_resources_access ON public.scheduling_resources;
CREATE POLICY scheduling_resources_access ON public.scheduling_resources FOR ALL
  USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));

-- 3. Enriquecimento de scheduling_services
ALTER TABLE public.scheduling_services
  ADD COLUMN IF NOT EXISTS category text,
  ADD COLUMN IF NOT EXISTS color text NOT NULL DEFAULT '#3b82f6',
  ADD COLUMN IF NOT EXISTS requires_resource boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS preparation_notes text,
  ADD COLUMN IF NOT EXISTS deposit_amount numeric(12,2);

-- 4. Enriquecimento de scheduling_staff
ALTER TABLE public.scheduling_staff
  ADD COLUMN IF NOT EXISTS specialty text,
  ADD COLUMN IF NOT EXISTS color text NOT NULL DEFAULT '#10b981',
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS bio text;

-- 5. Enriquecimento de scheduling_booking_pages
ALTER TABLE public.scheduling_booking_pages
  ADD COLUMN IF NOT EXISTS subtitle text,
  ADD COLUMN IF NOT EXISTS welcome_message text,
  ADD COLUMN IF NOT EXISTS primary_color text NOT NULL DEFAULT '#2563eb',
  ADD COLUMN IF NOT EXISTS show_prices boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_staff_picker boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

-- 6. Enriquecimento de meetings para agenda multi-nicho
ALTER TABLE public.meetings
  ADD COLUMN IF NOT EXISTS resource_id uuid REFERENCES public.scheduling_resources(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS custom_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS price numeric(12,2),
  ADD COLUMN IF NOT EXISTS client_name text,
  ADD COLUMN IF NOT EXISTS client_phone text;

CREATE INDEX IF NOT EXISTS idx_meetings_account_staff_start
  ON public.meetings(account_id, staff_id, scheduled_start);

CREATE INDEX IF NOT EXISTS idx_meetings_account_resource_start
  ON public.meetings(account_id, resource_id, scheduled_start);

-- Expandir status permitidos em meetings sem perder dados existentes
ALTER TABLE public.meetings DROP CONSTRAINT IF EXISTS meetings_status_check;
ALTER TABLE public.meetings
  ADD CONSTRAINT meetings_status_check
  CHECK (status IN ('scheduled', 'confirmed', 'in_progress', 'completed', 'cancelled', 'no_show'));
