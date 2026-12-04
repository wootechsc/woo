-- ============================================================
-- 140_google_calendar_and_atomic_booking.sql
--
-- Per-professional Google Calendar connections, external event
-- linkage on bookings, and an atomic booking RPC so two Woo users can
-- never confirm the same slot.
--
-- Additive, idempotent and tenant-scoped.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Google Calendar connections (per account + professional)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.google_calendar_connections (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id            uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  staff_id              uuid REFERENCES public.scheduling_staff(id) ON DELETE CASCADE,
  user_id               uuid,
  calendar_id           text NOT NULL DEFAULT 'primary',
  calendar_summary      text,
  account_email         text,
  access_token_enc      text,
  refresh_token_enc     text,
  token_expires_at      timestamptz,
  scopes                text[] NOT NULL DEFAULT '{}',
  status                text NOT NULL DEFAULT 'connected'
                          CHECK (status IN ('connected', 'error', 'revoked', 'disconnected')),
  last_synced_at        timestamptz,
  last_error            text,
  connected_at          timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_google_cal_conn_account_staff
  ON public.google_calendar_connections(account_id, COALESCE(staff_id, '00000000-0000-0000-0000-000000000000'::uuid));

CREATE INDEX IF NOT EXISTS idx_google_cal_conn_account
  ON public.google_calendar_connections(account_id, status);

ALTER TABLE public.google_calendar_connections ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS google_calendar_connections_access ON public.google_calendar_connections;
CREATE POLICY google_calendar_connections_access ON public.google_calendar_connections FOR ALL
  USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));

DROP TRIGGER IF EXISTS set_google_calendar_connections_updated_at ON public.google_calendar_connections;
CREATE TRIGGER set_google_calendar_connections_updated_at BEFORE UPDATE ON public.google_calendar_connections
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ------------------------------------------------------------
-- 2. External event linkage on meetings
-- ------------------------------------------------------------
ALTER TABLE public.meetings
  ADD COLUMN IF NOT EXISTS google_connection_id uuid REFERENCES public.google_calendar_connections(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS google_calendar_id text,
  ADD COLUMN IF NOT EXISTS google_event_id text,
  ADD COLUMN IF NOT EXISTS google_sync_status text NOT NULL DEFAULT 'not_synced',
  ADD COLUMN IF NOT EXISTS google_synced_at timestamptz,
  ADD COLUMN IF NOT EXISTS google_sync_error text,
  ADD COLUMN IF NOT EXISTS external_updated_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_meetings_google_event
  ON public.meetings(google_connection_id, google_event_id);

-- ------------------------------------------------------------
-- 3. Atomic booking RPC
-- ------------------------------------------------------------
-- The advisory lock serializes bookings per account. The conflict check
-- and insert happen in one transaction, so concurrent requests from two
-- users cannot both pass the check.
CREATE OR REPLACE FUNCTION public.book_scheduling_meeting(
  p_account_id uuid,
  p_assigned_user_id uuid,
  p_contact_id uuid,
  p_service_id uuid,
  p_staff_id uuid,
  p_resource_id uuid,
  p_title text,
  p_start timestamptz,
  p_end timestamptz,
  p_status text,
  p_source text,
  p_price numeric,
  p_client_name text,
  p_client_phone text,
  p_notes text,
  p_custom_data jsonb,
  p_meeting_url text
)
RETURNS uuid AS $$
DECLARE
  v_id uuid;
BEGIN
  IF p_start IS NULL OR p_end IS NULL OR p_end <= p_start THEN
    RAISE EXCEPTION 'invalid_interval';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_account_id::text, 0));

  IF EXISTS (
    SELECT 1
      FROM public.meetings m
     WHERE m.account_id = p_account_id
       AND m.status IN ('scheduled', 'confirmed', 'in_progress')
       AND m.scheduled_start < p_end
       AND m.scheduled_end > p_start
       AND (
         (p_staff_id IS NOT NULL AND m.staff_id = p_staff_id)
         OR (p_resource_id IS NOT NULL AND m.resource_id = p_resource_id)
       )
  ) THEN
    RAISE EXCEPTION 'slot_taken';
  END IF;

  INSERT INTO public.meetings (
    account_id, assigned_user_id, contact_id, service_id, staff_id, resource_id,
    title, scheduled_start, scheduled_end, status, source, price,
    client_name, client_phone, notes, custom_data, meeting_url, provider
  ) VALUES (
    p_account_id, p_assigned_user_id, p_contact_id, p_service_id, p_staff_id, p_resource_id,
    p_title, p_start, p_end, COALESCE(p_status, 'scheduled'), COALESCE(p_source, 'manual'), p_price,
    p_client_name, p_client_phone, p_notes, COALESCE(p_custom_data, '{}'::jsonb), p_meeting_url, 'internal'
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.book_scheduling_meeting(
  uuid, uuid, uuid, uuid, uuid, uuid, text, timestamptz, timestamptz, text, text,
  numeric, text, text, text, jsonb, text
) TO service_role;

-- Reagendamento atomico (mantem a identidade do evento externo).
CREATE OR REPLACE FUNCTION public.reschedule_scheduling_meeting(
  p_account_id uuid,
  p_meeting_id uuid,
  p_start timestamptz,
  p_end timestamptz,
  p_staff_id uuid,
  p_resource_id uuid
)
RETURNS boolean AS $$
BEGIN
  IF p_start IS NULL OR p_end IS NULL OR p_end <= p_start THEN
    RAISE EXCEPTION 'invalid_interval';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_account_id::text, 0));

  IF EXISTS (
    SELECT 1
      FROM public.meetings m
     WHERE m.account_id = p_account_id
       AND m.id <> p_meeting_id
       AND m.status IN ('scheduled', 'confirmed', 'in_progress')
       AND m.scheduled_start < p_end
       AND m.scheduled_end > p_start
       AND (
         (p_staff_id IS NOT NULL AND m.staff_id = p_staff_id)
         OR (p_resource_id IS NOT NULL AND m.resource_id = p_resource_id)
       )
  ) THEN
    RAISE EXCEPTION 'slot_taken';
  END IF;

  UPDATE public.meetings
     SET scheduled_start = p_start,
         scheduled_end = p_end,
         staff_id = COALESCE(p_staff_id, staff_id),
         resource_id = COALESCE(p_resource_id, resource_id),
         google_sync_status = 'pending',
         updated_at = now()
   WHERE id = p_meeting_id
     AND account_id = p_account_id;

  RETURN FOUND;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.reschedule_scheduling_meeting(uuid, uuid, timestamptz, timestamptz, uuid, uuid) TO service_role;
