-- ============================================================
-- 139_inbox_ai_batching_and_control.sql
--
-- Durable inbound AI batching (survives restarts / multiple replicas),
-- per-conversation AI pause/resume with audit trail, and reviewable
-- cadence follow-up drafts.
--
-- Additive, idempotent and tenant-scoped.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Per-conversation AI control
-- ------------------------------------------------------------
ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS ai_pause_reason text,
  ADD COLUMN IF NOT EXISTS ai_paused_at timestamptz,
  ADD COLUMN IF NOT EXISTS ai_paused_by_user_id uuid,
  ADD COLUMN IF NOT EXISTS ai_pause_source text,
  ADD COLUMN IF NOT EXISTS ai_resumed_at timestamptz,
  ADD COLUMN IF NOT EXISTS ai_resumed_by_user_id uuid;

CREATE INDEX IF NOT EXISTS idx_conversations_ai_paused
  ON public.conversations(account_id, ai_paused_at)
  WHERE ai_paused_at IS NOT NULL;

-- Audit of every pause / resume / handoff action.
CREATE TABLE IF NOT EXISTS public.conversation_ai_events (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id      uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  event_type      text NOT NULL CHECK (event_type IN ('paused', 'resumed', 'handoff')),
  source          text NOT NULL DEFAULT 'inbox',
  actor_user_id   uuid,
  reason          text,
  metadata        jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_conversation_ai_events_conv
  ON public.conversation_ai_events(conversation_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversation_ai_events_account
  ON public.conversation_ai_events(account_id, created_at DESC);

ALTER TABLE public.conversation_ai_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS conversation_ai_events_access ON public.conversation_ai_events;
CREATE POLICY conversation_ai_events_access ON public.conversation_ai_events FOR ALL
  USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));

-- ------------------------------------------------------------
-- 2. Durable inbound AI reply batches
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ai_inbound_batches (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id            uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  conversation_id       uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  contact_id            uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  channel_id            uuid,
  config_owner_user_id  uuid,
  status                text NOT NULL DEFAULT 'pending'
                          CHECK (status IN ('pending', 'processing', 'sent', 'cancelled', 'failed')),
  eligible_message_ids  jsonb NOT NULL DEFAULT '[]'::jsonb,
  first_message_at      timestamptz NOT NULL DEFAULT now(),
  last_message_at       timestamptz NOT NULL DEFAULT now(),
  scheduled_for         timestamptz NOT NULL DEFAULT now(),
  claimed_at            timestamptz,
  claimed_by            text,
  attempts              integer NOT NULL DEFAULT 0,
  last_error            text,
  cancel_reason         text,
  response_message_id   uuid,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);

-- At most one open batch per conversation; this is what makes concurrent
-- webhook deliveries converge on the same batch instead of duplicating.
CREATE UNIQUE INDEX IF NOT EXISTS idx_ai_batches_pending_conversation
  ON public.ai_inbound_batches(conversation_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_ai_batches_due
  ON public.ai_inbound_batches(status, scheduled_for);
CREATE INDEX IF NOT EXISTS idx_ai_batches_account
  ON public.ai_inbound_batches(account_id, created_at DESC);

ALTER TABLE public.ai_inbound_batches ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ai_inbound_batches_access ON public.ai_inbound_batches;
CREATE POLICY ai_inbound_batches_access ON public.ai_inbound_batches FOR ALL
  USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));

-- Link outbound auto-replies back to the batch that produced them so
-- duplicate processing can be detected and audited.
ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS ai_batch_id uuid REFERENCES public.ai_inbound_batches(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_messages_ai_batch ON public.messages(ai_batch_id);

-- ------------------------------------------------------------
-- 3. Atomic enqueue / claim / cancel RPCs
-- ------------------------------------------------------------

-- Append an eligible inbound message to the open batch for a conversation.
-- Creates the batch when none is open. Never extends the scheduled time
-- beyond `first_message_at + max_wait`, so a chatty customer cannot delay
-- the reply forever.
CREATE OR REPLACE FUNCTION public.enqueue_ai_inbound_batch(
  p_account_id uuid,
  p_conversation_id uuid,
  p_contact_id uuid,
  p_channel_id uuid,
  p_config_owner_user_id uuid,
  p_message_id text,
  p_debounce_ms integer,
  p_max_wait_ms integer
)
RETURNS uuid AS $$
DECLARE
  v_batch_id uuid;
  v_existing_id uuid;
  v_first timestamptz;
  v_now timestamptz := now();
  v_debounce integer := GREATEST(1000, COALESCE(p_debounce_ms, 8000));
  v_max_wait integer := GREATEST(1000, COALESCE(p_max_wait_ms, 20000));
BEGIN
  -- Serialize enqueue per conversation.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_conversation_id::text, 0));

  SELECT id, first_message_at
    INTO v_existing_id, v_first
    FROM public.ai_inbound_batches
   WHERE conversation_id = p_conversation_id
     AND status = 'pending'
   LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    UPDATE public.ai_inbound_batches
       SET eligible_message_ids =
             CASE
               WHEN p_message_id IS NULL THEN eligible_message_ids
               WHEN eligible_message_ids ? p_message_id THEN eligible_message_ids
               ELSE eligible_message_ids || to_jsonb(p_message_id)
             END,
           last_message_at = v_now,
           scheduled_for = LEAST(
             v_now + make_interval(secs => v_debounce / 1000.0),
             v_first + make_interval(secs => v_max_wait / 1000.0)
           ),
           updated_at = v_now
     WHERE id = v_existing_id;
    RETURN v_existing_id;
  END IF;

  INSERT INTO public.ai_inbound_batches (
    account_id, conversation_id, contact_id, channel_id, config_owner_user_id,
    status, eligible_message_ids, first_message_at, last_message_at, scheduled_for
  ) VALUES (
    p_account_id, p_conversation_id, p_contact_id, p_channel_id, p_config_owner_user_id,
    'pending',
    CASE WHEN p_message_id IS NULL THEN '[]'::jsonb ELSE to_jsonb(ARRAY[p_message_id]) END,
    v_now, v_now, v_now + make_interval(secs => v_debounce / 1000.0)
  )
  RETURNING id INTO v_batch_id;

  RETURN v_batch_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Atomically claim a due batch. Exactly one worker can transition a
-- batch from pending to processing, so concurrent workers cannot send
-- two replies for the same batch.
CREATE OR REPLACE FUNCTION public.claim_ai_inbound_batch(p_batch_id uuid)
RETURNS boolean AS $$
  WITH claimed AS (
    UPDATE public.ai_inbound_batches
       SET status = 'processing',
           claimed_at = now(),
           claimed_by = COALESCE(current_setting('application_name', true), 'worker'),
           attempts = attempts + 1,
           updated_at = now()
     WHERE id = p_batch_id
       AND status = 'pending'
       AND scheduled_for <= now()
    RETURNING 1
  )
  SELECT EXISTS (SELECT 1 FROM claimed);
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public;

-- Cancel every still-pending batch for a conversation (human stepped in).
CREATE OR REPLACE FUNCTION public.cancel_pending_ai_batches(
  p_conversation_id uuid,
  p_reason text
)
RETURNS integer AS $$
DECLARE
  v_count integer;
BEGIN
  WITH cancelled AS (
    UPDATE public.ai_inbound_batches
       SET status = 'cancelled',
           cancel_reason = COALESCE(p_reason, 'human_reply'),
           updated_at = now()
     WHERE conversation_id = p_conversation_id
       AND status IN ('pending', 'processing')
    RETURNING 1
  )
  SELECT COUNT(*) INTO v_count FROM cancelled;
  RETURN v_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.enqueue_ai_inbound_batch(uuid, uuid, uuid, uuid, uuid, text, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_ai_inbound_batch(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.cancel_pending_ai_batches(uuid, text) TO service_role;

-- ------------------------------------------------------------
-- 4. Reviewable cadence follow-up drafts
-- ------------------------------------------------------------
ALTER TABLE public.cadence_steps
  ADD COLUMN IF NOT EXISTS requires_human_review boolean NOT NULL DEFAULT false;
ALTER TABLE public.cadence_steps
  ADD COLUMN IF NOT EXISTS review_draft_enabled boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.cadence_followup_drafts (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id      uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  cadence_id      uuid REFERENCES public.cadences(id) ON DELETE SET NULL,
  enrollment_id   uuid REFERENCES public.cadence_enrollments(id) ON DELETE SET NULL,
  step_id         uuid REFERENCES public.cadence_steps(id) ON DELETE SET NULL,
  contact_id      uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  conversation_id uuid REFERENCES public.conversations(id) ON DELETE SET NULL,
  channel         text NOT NULL DEFAULT 'whatsapp',
  status          text NOT NULL DEFAULT 'draft'
                    CHECK (status IN ('draft', 'sent', 'discarded')),
  base_text       text NOT NULL DEFAULT '',
  draft_text      text NOT NULL DEFAULT '',
  ai_used         boolean NOT NULL DEFAULT false,
  created_by_user_id uuid,
  sent_message_id uuid REFERENCES public.messages(id) ON DELETE SET NULL,
  sent_at         timestamptz,
  discarded_at    timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cadence_followup_drafts_account
  ON public.cadence_followup_drafts(account_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cadence_followup_drafts_conversation
  ON public.cadence_followup_drafts(conversation_id, status);

ALTER TABLE public.cadence_followup_drafts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cadence_followup_drafts_access ON public.cadence_followup_drafts;
CREATE POLICY cadence_followup_drafts_access ON public.cadence_followup_drafts FOR ALL
  USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));

DROP TRIGGER IF EXISTS set_cadence_followup_drafts_updated_at ON public.cadence_followup_drafts;
CREATE TRIGGER set_cadence_followup_drafts_updated_at BEFORE UPDATE ON public.cadence_followup_drafts
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
