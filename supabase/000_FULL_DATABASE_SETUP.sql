-- ============================================================
-- WOODESK COMERCIAL (WOOTECH) — SETUP COMPLETO DE BANCO DE DADOS
-- Gerado a partir das migrações 001 a 069+
-- Pode ser colado e executado diretamente no SQL Editor do Supabase
-- ============================================================

-- ------------------------------------------------------------
-- MIGRATION: 001_initial_schema.sql
-- ------------------------------------------------------------
-- ============================================================
-- Idempotent migration — safe to run multiple times.
-- Uses IF NOT EXISTS for tables/indexes and DROP IF EXISTS
-- for policies/triggers (Postgres has no CREATE POLICY IF NOT EXISTS).
-- ============================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================================
-- PROFILES
-- ============================================================
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  avatar_url TEXT,
  role TEXT DEFAULT 'user',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id)
);

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view own profile" ON profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON profiles;
DROP POLICY IF EXISTS "Users can insert own profile" ON profiles;
CREATE POLICY "Users can view own profile" ON profiles FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can update own profile" ON profiles FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own profile" ON profiles FOR INSERT WITH CHECK (auth.uid() = user_id);

-- ============================================================
-- CONTACTS
-- ============================================================
CREATE TABLE IF NOT EXISTS contacts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  phone TEXT NOT NULL,
  name TEXT,
  email TEXT,
  company TEXT,
  avatar_url TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_contacts_user_id ON contacts(user_id);
CREATE INDEX IF NOT EXISTS idx_contacts_phone ON contacts(phone);

ALTER TABLE contacts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can manage own contacts" ON contacts;
CREATE POLICY "Users can manage own contacts" ON contacts FOR ALL USING (auth.uid() = user_id);

-- ============================================================
-- TAGS
-- ============================================================
CREATE TABLE IF NOT EXISTS tags (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#3b82f6',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE tags ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can manage own tags" ON tags;
CREATE POLICY "Users can manage own tags" ON tags FOR ALL USING (auth.uid() = user_id);

-- ============================================================
-- CONTACT_TAGS (many-to-many)
-- ============================================================
CREATE TABLE IF NOT EXISTS contact_tags (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  tag_id UUID NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(contact_id, tag_id)
);

CREATE INDEX IF NOT EXISTS idx_contact_tags_contact ON contact_tags(contact_id);
CREATE INDEX IF NOT EXISTS idx_contact_tags_tag ON contact_tags(tag_id);

ALTER TABLE contact_tags ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can manage contact tags" ON contact_tags;
CREATE POLICY "Users can manage contact tags" ON contact_tags FOR ALL
  USING (EXISTS (SELECT 1 FROM contacts WHERE contacts.id = contact_tags.contact_id AND contacts.user_id = auth.uid()));

-- ============================================================
-- CUSTOM_FIELDS
-- ============================================================
CREATE TABLE IF NOT EXISTS custom_fields (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  field_name TEXT NOT NULL,
  field_type TEXT NOT NULL DEFAULT 'text',
  field_options JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE custom_fields ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can manage own custom fields" ON custom_fields;
CREATE POLICY "Users can manage own custom fields" ON custom_fields FOR ALL USING (auth.uid() = user_id);

-- ============================================================
-- CONTACT_CUSTOM_VALUES
-- ============================================================
CREATE TABLE IF NOT EXISTS contact_custom_values (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  custom_field_id UUID NOT NULL REFERENCES custom_fields(id) ON DELETE CASCADE,
  value TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(contact_id, custom_field_id)
);

ALTER TABLE contact_custom_values ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can manage custom values" ON contact_custom_values;
CREATE POLICY "Users can manage custom values" ON contact_custom_values FOR ALL
  USING (EXISTS (SELECT 1 FROM contacts WHERE contacts.id = contact_custom_values.contact_id AND contacts.user_id = auth.uid()));

-- ============================================================
-- CONTACT_NOTES
-- ============================================================
CREATE TABLE IF NOT EXISTS contact_notes (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  note_text TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE contact_notes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can manage own notes" ON contact_notes;
CREATE POLICY "Users can manage own notes" ON contact_notes FOR ALL USING (auth.uid() = user_id);

-- ============================================================
-- CONVERSATIONS
-- ============================================================
CREATE TABLE IF NOT EXISTS conversations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  contact_id UUID NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'pending', 'closed')),
  assigned_agent_id UUID,
  last_message_text TEXT,
  last_message_at TIMESTAMPTZ,
  unread_count INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_conversations_user_id ON conversations(user_id);
CREATE INDEX IF NOT EXISTS idx_conversations_contact_id ON conversations(contact_id);

ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can manage own conversations" ON conversations;
CREATE POLICY "Users can manage own conversations" ON conversations FOR ALL USING (auth.uid() = user_id);

-- ============================================================
-- MESSAGES
-- ============================================================
CREATE TABLE IF NOT EXISTS messages (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_type TEXT NOT NULL CHECK (sender_type IN ('customer', 'agent', 'bot')),
  sender_id UUID,
  content_type TEXT NOT NULL DEFAULT 'text' CHECK (content_type IN ('text', 'image', 'document', 'audio', 'video', 'location', 'template')),
  content_text TEXT,
  media_url TEXT,
  template_name TEXT,
  message_id TEXT,
  status TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('sending', 'sent', 'delivered', 'read', 'failed')),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id);
CREATE INDEX IF NOT EXISTS idx_messages_message_id ON messages(message_id);

ALTER TABLE messages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view own messages" ON messages;
DROP POLICY IF EXISTS "Service role can insert messages" ON messages;
CREATE POLICY "Users can view own messages" ON messages FOR ALL
  USING (EXISTS (SELECT 1 FROM conversations WHERE conversations.id = messages.conversation_id AND conversations.user_id = auth.uid()));
CREATE POLICY "Service role can insert messages" ON messages FOR INSERT WITH CHECK (true);

-- ============================================================
-- WHATSAPP_CONFIG
-- ============================================================
CREATE TABLE IF NOT EXISTS whatsapp_config (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  phone_number_id TEXT NOT NULL,
  waba_id TEXT,
  access_token TEXT NOT NULL,
  verify_token TEXT,
  status TEXT NOT NULL DEFAULT 'disconnected' CHECK (status IN ('connected', 'disconnected')),
  connected_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id)
);

ALTER TABLE whatsapp_config ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can manage own config" ON whatsapp_config;
CREATE POLICY "Users can manage own config" ON whatsapp_config FOR ALL USING (auth.uid() = user_id);

-- ============================================================
-- MESSAGE_TEMPLATES
-- ============================================================
CREATE TABLE IF NOT EXISTS message_templates (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Marketing' CHECK (category IN ('Marketing', 'Utility', 'Authentication')),
  language TEXT DEFAULT 'en_US',
  header_type TEXT CHECK (header_type IN ('text', 'image', 'video', 'document')),
  header_content TEXT,
  body_text TEXT NOT NULL,
  footer_text TEXT,
  buttons JSONB,
  status TEXT DEFAULT 'Draft' CHECK (status IN ('Draft', 'Pending', 'Approved', 'Rejected')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE message_templates ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can manage own templates" ON message_templates;
CREATE POLICY "Users can manage own templates" ON message_templates FOR ALL USING (auth.uid() = user_id);

-- ============================================================
-- PIPELINES
-- ============================================================
CREATE TABLE IF NOT EXISTS pipelines (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE pipelines ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can manage own pipelines" ON pipelines;
CREATE POLICY "Users can manage own pipelines" ON pipelines FOR ALL USING (auth.uid() = user_id);

-- ============================================================
-- PIPELINE_STAGES
-- ============================================================
CREATE TABLE IF NOT EXISTS pipeline_stages (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  pipeline_id UUID NOT NULL REFERENCES pipelines(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  color TEXT NOT NULL DEFAULT '#3b82f6',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pipeline_stages_pipeline ON pipeline_stages(pipeline_id);

ALTER TABLE pipeline_stages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can manage pipeline stages" ON pipeline_stages;
CREATE POLICY "Users can manage pipeline stages" ON pipeline_stages FOR ALL
  USING (EXISTS (SELECT 1 FROM pipelines WHERE pipelines.id = pipeline_stages.pipeline_id AND pipelines.user_id = auth.uid()));

-- ============================================================
-- DEALS
-- ============================================================
CREATE TABLE IF NOT EXISTS deals (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  pipeline_id UUID NOT NULL REFERENCES pipelines(id) ON DELETE CASCADE,
  stage_id UUID NOT NULL REFERENCES pipeline_stages(id),
  contact_id UUID NOT NULL REFERENCES contacts(id),
  conversation_id UUID REFERENCES conversations(id),
  title TEXT NOT NULL,
  value NUMERIC(12,2) NOT NULL DEFAULT 0,
  currency TEXT DEFAULT 'USD',
  notes TEXT,
  expected_close_date DATE,
  status TEXT DEFAULT 'active',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_deals_pipeline ON deals(pipeline_id);
CREATE INDEX IF NOT EXISTS idx_deals_stage ON deals(stage_id);

ALTER TABLE deals ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can manage own deals" ON deals;
CREATE POLICY "Users can manage own deals" ON deals FOR ALL USING (auth.uid() = user_id);

-- ============================================================
-- BROADCASTS
-- ============================================================
CREATE TABLE IF NOT EXISTS broadcasts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  template_name TEXT NOT NULL,
  template_language TEXT NOT NULL DEFAULT 'en_US',
  template_variables JSONB,
  audience_filter JSONB,
  scheduled_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'scheduled', 'sending', 'sent', 'failed')),
  total_recipients INTEGER DEFAULT 0,
  sent_count INTEGER DEFAULT 0,
  delivered_count INTEGER DEFAULT 0,
  read_count INTEGER DEFAULT 0,
  replied_count INTEGER DEFAULT 0,
  failed_count INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE broadcasts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can manage own broadcasts" ON broadcasts;
CREATE POLICY "Users can manage own broadcasts" ON broadcasts FOR ALL USING (auth.uid() = user_id);

-- ============================================================
-- BROADCAST_RECIPIENTS
-- ============================================================
CREATE TABLE IF NOT EXISTS broadcast_recipients (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  broadcast_id UUID NOT NULL REFERENCES broadcasts(id) ON DELETE CASCADE,
  contact_id UUID NOT NULL REFERENCES contacts(id),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'delivered', 'read', 'replied', 'failed')),
  sent_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  read_at TIMESTAMPTZ,
  replied_at TIMESTAMPTZ,
  error_message TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_broadcast_recipients_broadcast ON broadcast_recipients(broadcast_id);

ALTER TABLE broadcast_recipients ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can manage broadcast recipients" ON broadcast_recipients;
CREATE POLICY "Users can manage broadcast recipients" ON broadcast_recipients FOR ALL
  USING (EXISTS (SELECT 1 FROM broadcasts WHERE broadcasts.id = broadcast_recipients.broadcast_id AND broadcasts.user_id = auth.uid()));

-- ============================================================
-- UPDATED_AT TRIGGER FUNCTION
-- ============================================================
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply to tables with updated_at — drop existing triggers first to avoid conflicts
DROP TRIGGER IF EXISTS set_updated_at ON profiles;
DROP TRIGGER IF EXISTS set_updated_at ON contacts;
DROP TRIGGER IF EXISTS set_updated_at ON conversations;
DROP TRIGGER IF EXISTS set_updated_at ON whatsapp_config;
DROP TRIGGER IF EXISTS set_updated_at ON message_templates;
DROP TRIGGER IF EXISTS set_updated_at ON deals;
DROP TRIGGER IF EXISTS set_updated_at ON broadcasts;

CREATE TRIGGER set_updated_at BEFORE UPDATE ON profiles FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER set_updated_at BEFORE UPDATE ON contacts FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER set_updated_at BEFORE UPDATE ON conversations FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER set_updated_at BEFORE UPDATE ON whatsapp_config FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER set_updated_at BEFORE UPDATE ON message_templates FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER set_updated_at BEFORE UPDATE ON deals FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER set_updated_at BEFORE UPDATE ON broadcasts FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================================
-- AUTO-CREATE PROFILE ON USER SIGNUP
-- Uses SECURITY DEFINER with owner=postgres (bypasses RLS).
-- EXCEPTION block ensures signup still succeeds even if profile
-- insert fails — profile can be created later if needed.
-- ============================================================
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
DROP FUNCTION IF EXISTS public.handle_new_user();

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (user_id, full_name, email)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
    NEW.email
  );
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Failed to create profile for user %: %', NEW.id, SQLERRM;
  RETURN NEW;
END;
$$;

ALTER FUNCTION public.handle_new_user() OWNER TO postgres;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================================
-- ENABLE REALTIME for key tables (idempotent via DO block)
-- ============================================================
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'messages'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE messages;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'conversations'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE conversations;
  END IF;
END $$;


-- ------------------------------------------------------------
-- MIGRATION: 002_pipelines_enhancements.sql
-- ------------------------------------------------------------
-- ============================================================
-- Pipeline enhancements:
--   * deals.assigned_to — optional FK to profiles.id
--   * deals.status — CHECK constraint ('open', 'won', 'lost')
--     (replaces the old default 'active' with spec-compliant values)
--
-- Idempotent: safe to run multiple times.
-- ============================================================

-- Add assigned_to (nullable, FK to profiles)
ALTER TABLE deals
  ADD COLUMN IF NOT EXISTS assigned_to UUID REFERENCES profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_deals_assigned_to ON deals(assigned_to);

-- Normalize status values: any existing 'active' row becomes 'open'
UPDATE deals SET status = 'open' WHERE status = 'active' OR status IS NULL;

-- Replace the old default and enforce allowed values
ALTER TABLE deals ALTER COLUMN status SET DEFAULT 'open';

-- Drop prior CHECK if any (none in 001, but be idempotent)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'deals_status_check' AND conrelid = 'deals'::regclass
  ) THEN
    ALTER TABLE deals DROP CONSTRAINT deals_status_check;
  END IF;
END $$;

ALTER TABLE deals
  ADD CONSTRAINT deals_status_check CHECK (status IN ('open', 'won', 'lost'));


-- ------------------------------------------------------------
-- MIGRATION: 003_broadcast_recipient_wamid.sql
-- ------------------------------------------------------------
-- ============================================================
-- Broadcast recipient correlation + aggregate counts
--
-- Problem this solves:
--   * broadcast_recipients had no column to correlate with Meta's
--     message id, so webhook status updates (sent/delivered/read)
--     could not be mirrored into the recipient row and the broadcast
--     aggregate counts never advanced.
--   * aggregate counts on `broadcasts` (sent/delivered/read/replied/
--     failed) were updated ad-hoc by the sender, which drifted quickly
--     once webhooks arrived out of band.
--
-- This migration:
--   1. Adds whatsapp_message_id (+ unique index) so webhooks can find
--      a recipient given Meta's message id.
--   2. Adds a composite index on (broadcast_id, status) so the
--      aggregate trigger's COUNT(*) FILTER scans are fast.
--   3. Installs an AFTER INSERT/UPDATE/DELETE trigger on
--      broadcast_recipients that re-aggregates the parent broadcasts
--      row. Keeps writer code trivial — the webhook + hook only touch
--      the recipient row; counts stay consistent automatically.
--
-- Idempotent — safe to run multiple times.
-- ============================================================

ALTER TABLE broadcast_recipients
  ADD COLUMN IF NOT EXISTS whatsapp_message_id TEXT;

-- UNIQUE so webhook retries can't create duplicate correlations.
CREATE UNIQUE INDEX IF NOT EXISTS idx_broadcast_recipients_wamid
  ON broadcast_recipients (whatsapp_message_id)
  WHERE whatsapp_message_id IS NOT NULL;

-- Fast path for the aggregate trigger's COUNT(*) FILTER subqueries.
CREATE INDEX IF NOT EXISTS idx_broadcast_recipients_broadcast_status
  ON broadcast_recipients (broadcast_id, status);

-- ============================================================
-- Aggregate trigger
-- ============================================================
CREATE OR REPLACE FUNCTION public.recompute_broadcast_counts(bid UUID)
RETURNS VOID AS $$
BEGIN
  UPDATE broadcasts b SET
    sent_count      = agg.sent_count,
    delivered_count = agg.delivered_count,
    read_count      = agg.read_count,
    replied_count   = agg.replied_count,
    failed_count    = agg.failed_count,
    updated_at      = NOW()
  FROM (
    SELECT
      COUNT(*) FILTER (WHERE status IN ('sent','delivered','read','replied')) AS sent_count,
      COUNT(*) FILTER (WHERE status IN ('delivered','read','replied'))        AS delivered_count,
      COUNT(*) FILTER (WHERE status IN ('read','replied'))                    AS read_count,
      COUNT(*) FILTER (WHERE status = 'replied')                              AS replied_count,
      COUNT(*) FILTER (WHERE status = 'failed')                               AS failed_count
    FROM broadcast_recipients
    WHERE broadcast_id = bid
  ) agg
  WHERE b.id = bid;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.broadcast_recipient_aggregate_trigger()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public.recompute_broadcast_counts(OLD.broadcast_id);
    RETURN OLD;
  END IF;

  -- INSERT or UPDATE — only recompute when status changed (or on fresh insert)
  IF TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status THEN
    PERFORM public.recompute_broadcast_counts(NEW.broadcast_id);
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS broadcast_recipients_aggregate ON broadcast_recipients;
CREATE TRIGGER broadcast_recipients_aggregate
AFTER INSERT OR UPDATE OR DELETE ON broadcast_recipients
FOR EACH ROW EXECUTE FUNCTION public.broadcast_recipient_aggregate_trigger();


-- ------------------------------------------------------------
-- MIGRATION: 004_contact_delete_set_null.sql
-- ------------------------------------------------------------
-- ============================================================
-- Allow contact deletion without wiping history.
--
-- broadcast_recipients.contact_id and deals.contact_id were declared
-- NOT NULL REFERENCES contacts(id) with no ON DELETE action, so
-- Postgres defaults to NO ACTION. The first time a user tried to
-- delete a contact that had ever received a broadcast or been
-- attached to a deal, the delete failed with:
--
--   ERROR 23503: update or delete on table "contacts" violates
--   foreign key constraint ... on table <other>
--
-- CASCADE is the wrong fix — it would silently wipe historical
-- broadcast recipient rows (breaking audit + retroactively moving
-- broadcasts.sent_count / delivered_count / read_count etc. via the
-- aggregate trigger) and deal rows.
--
-- SET NULL is the right fix: history rows survive with a NULL
-- contact_id. The UI is already null-safe (contact?.name ?? 'Unknown',
-- contact?.phone, etc.).
--
-- Idempotent — safe to run multiple times.
-- ============================================================

-- ── broadcast_recipients.contact_id ────────────────────────────
ALTER TABLE broadcast_recipients
  ALTER COLUMN contact_id DROP NOT NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'broadcast_recipients_contact_id_fkey'
      AND conrelid = 'broadcast_recipients'::regclass
  ) THEN
    ALTER TABLE broadcast_recipients
      DROP CONSTRAINT broadcast_recipients_contact_id_fkey;
  END IF;
END $$;

ALTER TABLE broadcast_recipients
  ADD CONSTRAINT broadcast_recipients_contact_id_fkey
    FOREIGN KEY (contact_id) REFERENCES contacts(id)
    ON DELETE SET NULL;

-- ── deals.contact_id ───────────────────────────────────────────
ALTER TABLE deals
  ALTER COLUMN contact_id DROP NOT NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'deals_contact_id_fkey'
      AND conrelid = 'deals'::regclass
  ) THEN
    ALTER TABLE deals
      DROP CONSTRAINT deals_contact_id_fkey;
  END IF;
END $$;

ALTER TABLE deals
  ADD CONSTRAINT deals_contact_id_fkey
    FOREIGN KEY (contact_id) REFERENCES contacts(id)
    ON DELETE SET NULL;


-- ------------------------------------------------------------
-- MIGRATION: 005_broadcast_counts_incremental.sql
-- ------------------------------------------------------------
-- ============================================================
-- Incremental broadcast aggregate trigger.
--
-- Migration 003 installed a trigger that recomputed every counter
-- (sent/delivered/read/replied/failed) via COUNT(*) FILTER on every
-- row change. For a 10k-recipient broadcast, the send loop produces
-- 10k INSERTs + 10k UPDATEs = 20k full aggregate scans, each walking
-- the (broadcast_id, status) index. Workable at small scale, but
-- O(n²) overall.
--
-- This migration replaces that with an incremental trigger that
-- adjusts the parent broadcast's counts by ±1 based on the OLD →
-- NEW.status delta. O(1) per recipient change; no scans at all.
--
-- Semantic model (same as the lib/broadcast-status.ts "forward-only
-- ladder" in the webhook):
--   sent_count       = recipients whose status is at or past 'sent'
--   delivered_count  = ... at or past 'delivered'
--   read_count       = ... at or past 'read'
--   replied_count    = status = 'replied'
--   failed_count     = status = 'failed'
--
-- A webhook that advances a recipient pending → sent → delivered →
-- read → replied bumps every rung it crosses by 1. Going to 'failed'
-- only bumps failed_count (and can only happen from pending / sent,
-- enforced in the webhook).
--
-- Keeps the safety net: a public recompute_broadcast_counts() SQL
-- function is retained so ops can run it manually if counts ever
-- drift (e.g. after bulk DB surgery).
--
-- Idempotent — safe to run multiple times.
-- ============================================================

-- Delta a single column by +1 / -1.
CREATE OR REPLACE FUNCTION public._bcast_bump(bid UUID, col TEXT, delta INT)
RETURNS VOID AS $$
BEGIN
  EXECUTE format(
    'UPDATE broadcasts SET %I = GREATEST(0, %I + $1), updated_at = NOW() WHERE id = $2',
    col, col
  ) USING delta, bid;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Columns this recipient's status contributes to.
CREATE OR REPLACE FUNCTION public._bcast_cols_for_status(s TEXT)
RETURNS TEXT[] AS $$
BEGIN
  -- 'pending' contributes to nothing.
  IF s = 'pending' THEN RETURN ARRAY[]::TEXT[]; END IF;
  IF s = 'sent'      THEN RETURN ARRAY['sent_count']; END IF;
  IF s = 'delivered' THEN RETURN ARRAY['sent_count','delivered_count']; END IF;
  IF s = 'read'      THEN RETURN ARRAY['sent_count','delivered_count','read_count']; END IF;
  IF s = 'replied'   THEN RETURN ARRAY['sent_count','delivered_count','read_count','replied_count']; END IF;
  IF s = 'failed'    THEN RETURN ARRAY['failed_count']; END IF;
  RETURN ARRAY[]::TEXT[];
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- Replace the trigger body with the incremental version.
CREATE OR REPLACE FUNCTION public.broadcast_recipient_aggregate_trigger()
RETURNS TRIGGER AS $$
DECLARE
  old_cols TEXT[];
  new_cols TEXT[];
  c TEXT;
BEGIN
  IF TG_OP = 'INSERT' THEN
    new_cols := _bcast_cols_for_status(NEW.status);
    FOREACH c IN ARRAY new_cols LOOP
      PERFORM _bcast_bump(NEW.broadcast_id, c, 1);
    END LOOP;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    old_cols := _bcast_cols_for_status(OLD.status);
    FOREACH c IN ARRAY old_cols LOOP
      PERFORM _bcast_bump(OLD.broadcast_id, c, -1);
    END LOOP;
    RETURN OLD;
  END IF;

  -- UPDATE: only care if status changed.
  IF OLD.status IS DISTINCT FROM NEW.status THEN
    old_cols := _bcast_cols_for_status(OLD.status);
    new_cols := _bcast_cols_for_status(NEW.status);
    -- Subtract the old contributions, add the new.
    FOREACH c IN ARRAY old_cols LOOP
      PERFORM _bcast_bump(NEW.broadcast_id, c, -1);
    END LOOP;
    FOREACH c IN ARRAY new_cols LOOP
      PERFORM _bcast_bump(NEW.broadcast_id, c, 1);
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Trigger itself remains the same (INSERT/UPDATE/DELETE) — just its
-- body has been replaced.

-- Safety net — rebuild counts from scratch. Retained as-is so ops can
-- run it on demand if something ever drifts. Matches the incremental
-- trigger's semantic model exactly.
CREATE OR REPLACE FUNCTION public.recompute_broadcast_counts(bid UUID)
RETURNS VOID AS $$
BEGIN
  UPDATE broadcasts b SET
    sent_count      = agg.sent_count,
    delivered_count = agg.delivered_count,
    read_count      = agg.read_count,
    replied_count   = agg.replied_count,
    failed_count    = agg.failed_count,
    updated_at      = NOW()
  FROM (
    SELECT
      COUNT(*) FILTER (WHERE status IN ('sent','delivered','read','replied')) AS sent_count,
      COUNT(*) FILTER (WHERE status IN ('delivered','read','replied'))        AS delivered_count,
      COUNT(*) FILTER (WHERE status IN ('read','replied'))                    AS read_count,
      COUNT(*) FILTER (WHERE status = 'replied')                              AS replied_count,
      COUNT(*) FILTER (WHERE status = 'failed')                               AS failed_count
    FROM broadcast_recipients
    WHERE broadcast_id = bid
  ) agg
  WHERE b.id = bid;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;


-- ------------------------------------------------------------
-- MIGRATION: 006_automations.sql
-- ------------------------------------------------------------
-- ============================================================
-- 006_automations.sql — Automations feature
--
-- Idempotent migration — safe to run multiple times.
-- Follows the same conventions as 001_initial_schema.sql:
--   IF NOT EXISTS on tables/indexes, DROP IF EXISTS before
--   re-creating policies/triggers (Postgres has no
--   CREATE POLICY IF NOT EXISTS).
-- ============================================================

-- ============================================================
-- AUTOMATIONS
-- ============================================================
CREATE TABLE IF NOT EXISTS automations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  trigger_type TEXT NOT NULL,
  trigger_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  execution_count INTEGER NOT NULL DEFAULT 0,
  last_executed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_automations_user_id ON automations(user_id);
-- Partial index tuned for the engine's hot path: find active automations
-- whose trigger_type matches the fired event. RLS then narrows by user_id.
CREATE INDEX IF NOT EXISTS idx_automations_active_trigger
  ON automations(trigger_type) WHERE is_active = TRUE;

ALTER TABLE automations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can manage own automations" ON automations;
CREATE POLICY "Users can manage own automations" ON automations FOR ALL
  USING (auth.uid() = user_id);

DROP TRIGGER IF EXISTS set_updated_at ON automations;
CREATE TRIGGER set_updated_at BEFORE UPDATE ON automations
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================================
-- AUTOMATION_STEPS
--
-- `position`       — order within parent scope (root scope or a branch).
-- `parent_step_id` — NULL for root-level steps; set to the Condition
--                    step's id for steps that live inside one of its
--                    branches.
-- `branch`         — NULL for root steps. For children of a Condition,
--                    'yes' or 'no' identifying which path.
-- ============================================================
CREATE TABLE IF NOT EXISTS automation_steps (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  automation_id UUID NOT NULL REFERENCES automations(id) ON DELETE CASCADE,
  parent_step_id UUID REFERENCES automation_steps(id) ON DELETE CASCADE,
  branch TEXT CHECK (branch IN ('yes', 'no')),
  step_type TEXT NOT NULL,
  step_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  position INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_automation_steps_automation_id
  ON automation_steps(automation_id, position);
CREATE INDEX IF NOT EXISTS idx_automation_steps_parent
  ON automation_steps(parent_step_id) WHERE parent_step_id IS NOT NULL;

ALTER TABLE automation_steps ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can manage steps of own automations" ON automation_steps;
CREATE POLICY "Users can manage steps of own automations" ON automation_steps FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM automations a
      WHERE a.id = automation_steps.automation_id
        AND a.user_id = auth.uid()
    )
  );

-- ============================================================
-- AUTOMATION_LOGS
--
-- user_id is denormalized for simple RLS; contact_id is nullable so
-- history survives contact deletion (mirrors migration 004's pattern
-- on broadcast_recipients / deals).
-- ============================================================
CREATE TABLE IF NOT EXISTS automation_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  automation_id UUID NOT NULL REFERENCES automations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  contact_id UUID REFERENCES contacts(id) ON DELETE SET NULL,
  trigger_event TEXT NOT NULL,
  steps_executed JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL CHECK (status IN ('success', 'partial', 'failed')),
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_automation_logs_automation
  ON automation_logs(automation_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_automation_logs_user ON automation_logs(user_id);

ALTER TABLE automation_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view own automation logs" ON automation_logs;
CREATE POLICY "Users can view own automation logs" ON automation_logs FOR ALL
  USING (auth.uid() = user_id);

-- ============================================================
-- AUTOMATION_PENDING_EXECUTIONS
--
-- Queue row created when a running automation hits a `wait` step.
-- The cron endpoint drains rows where run_at <= now() and status =
-- 'pending', flips them to 'running', and resumes the automation
-- from `next_step_position` with the saved `context` jsonb.
--
-- Service-role only — writes never originate from the browser, and
-- the engine uses the service-role client. No user policy exposed.
-- ============================================================
CREATE TABLE IF NOT EXISTS automation_pending_executions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  automation_id UUID NOT NULL REFERENCES automations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  contact_id UUID REFERENCES contacts(id) ON DELETE SET NULL,
  log_id UUID REFERENCES automation_logs(id) ON DELETE CASCADE,
  parent_step_id UUID REFERENCES automation_steps(id) ON DELETE SET NULL,
  branch TEXT CHECK (branch IN ('yes', 'no')),
  next_step_position INTEGER NOT NULL,
  context JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'running', 'done', 'failed')),
  run_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_automation_pending_due
  ON automation_pending_executions(run_at) WHERE status = 'pending';

ALTER TABLE automation_pending_executions ENABLE ROW LEVEL SECURITY;
-- No SELECT/INSERT/UPDATE/DELETE policy for authenticated users — all
-- access is server-side via the service-role key.


-- ------------------------------------------------------------
-- MIGRATION: 007_automations_increment_counter.sql
-- ------------------------------------------------------------
-- ============================================================
-- 007_automations_increment_counter.sql
--
-- Atomic increment of automations.execution_count + refresh of
-- last_executed_at. Called via PostgREST RPC from the engine.
--
-- Before this, the engine did a read-modify-write:
--   UPDATE automations SET execution_count = <cached + 1> WHERE id = ...
-- so two concurrent dispatches (e.g. the same automation firing for
-- two different contacts in the same second) could both read N and
-- both write N+1, permanently losing one count.
--
-- Idempotent — safe to re-run.
-- ============================================================

CREATE OR REPLACE FUNCTION increment_automation_execution_count(p_automation_id UUID)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE automations
  SET
    execution_count = execution_count + 1,
    last_executed_at = NOW()
  WHERE id = p_automation_id;
$$;

-- Only the service role needs to call this (engine uses the
-- service-role client). Explicitly lock anon / authenticated out so
-- an authenticated user can't juice someone else's counter via RPC.
REVOKE ALL ON FUNCTION increment_automation_execution_count(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION increment_automation_execution_count(UUID) FROM anon;
REVOKE ALL ON FUNCTION increment_automation_execution_count(UUID) FROM authenticated;
GRANT EXECUTE ON FUNCTION increment_automation_execution_count(UUID) TO service_role;


-- ------------------------------------------------------------
-- MIGRATION: 008_profile_avatars_storage.sql
-- ------------------------------------------------------------
-- ============================================================
-- 008_profile_avatars_storage.sql
--
-- Creates the `avatars` Supabase Storage bucket and the RLS policies
-- that let each user manage only their own avatar file while letting
-- everyone read (so rendering <img> tags without signed URLs works).
--
-- File path convention used by the app:
--   avatars/{auth.uid()}/avatar-<timestamp>.<ext>
-- The policies rely on the first path segment matching auth.uid()::text.
--
-- Idempotent — safe to re-run.
-- ============================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'avatars',
  'avatars',
  TRUE,
  2097152, -- 2 MB
  ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Policies live on storage.objects. Drop-if-exists because Postgres
-- has no CREATE POLICY IF NOT EXISTS, and we want this migration to
-- re-run cleanly.
DROP POLICY IF EXISTS "Avatars are publicly readable" ON storage.objects;
CREATE POLICY "Avatars are publicly readable"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'avatars');

DROP POLICY IF EXISTS "Users can upload their own avatar" ON storage.objects;
CREATE POLICY "Users can upload their own avatar"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'avatars'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

DROP POLICY IF EXISTS "Users can update their own avatar" ON storage.objects;
CREATE POLICY "Users can update their own avatar"
  ON storage.objects FOR UPDATE
  USING (
    bucket_id = 'avatars'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

DROP POLICY IF EXISTS "Users can delete their own avatar" ON storage.objects;
CREATE POLICY "Users can delete their own avatar"
  ON storage.objects FOR DELETE
  USING (
    bucket_id = 'avatars'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );


-- ------------------------------------------------------------
-- MIGRATION: 009_message_actions.sql
-- ------------------------------------------------------------
-- ============================================================
-- Chat actions: reply linkage + reactions
--
-- Adds two things the chat UI now needs:
--
--   1. `messages.reply_to_message_id` — a self-FK so a message can
--      point at the message it replies to. We use the internal UUID
--      (not Meta's message_id text), because Meta IDs aren't unique
--      across phone numbers and can't be FK-constrained. The webhook
--      resolves `context.id` from Meta into our internal UUID before
--      writing. ON DELETE SET NULL — a deleted parent must not nuke
--      its replies (which today never happens, but the constraint
--      should match intent).
--
--   2. `message_reactions` table — one row per (message, actor).
--      Reactions arrive concurrently from agents (UI) and customers
--      (webhook). A row-level uniqueness constraint enforces "one
--      reaction per actor per message" without read-modify-write
--      games on a JSONB column.
--
--      `conversation_id` is denormalised purely so Supabase Realtime
--      can filter on it with a plain `eq`. Realtime can't join.
--
-- Idempotent — safe to run multiple times.
-- ============================================================

-- ============================================================
-- 1. Reply linkage on messages
-- ============================================================
ALTER TABLE messages
  ADD COLUMN IF NOT EXISTS reply_to_message_id UUID
  REFERENCES messages(id) ON DELETE SET NULL;

-- Partial index — most messages aren't replies, so skip nulls.
CREATE INDEX IF NOT EXISTS idx_messages_reply_to
  ON messages(reply_to_message_id)
  WHERE reply_to_message_id IS NOT NULL;

-- ============================================================
-- 2. message_reactions
-- ============================================================
CREATE TABLE IF NOT EXISTS message_reactions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  message_id UUID NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('customer', 'agent')),
  actor_id UUID,
  emoji TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (message_id, actor_type, actor_id)
);

CREATE INDEX IF NOT EXISTS idx_message_reactions_conversation
  ON message_reactions(conversation_id);

CREATE INDEX IF NOT EXISTS idx_message_reactions_message
  ON message_reactions(message_id);

ALTER TABLE message_reactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users see reactions on their conversations" ON message_reactions;
CREATE POLICY "Users see reactions on their conversations" ON message_reactions FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM conversations c
    WHERE c.id = message_reactions.conversation_id
      AND c.user_id = auth.uid()
  ));

DROP POLICY IF EXISTS "Users insert reactions on their conversations" ON message_reactions;
CREATE POLICY "Users insert reactions on their conversations" ON message_reactions FOR INSERT
  WITH CHECK (EXISTS (
    SELECT 1 FROM conversations c
    WHERE c.id = message_reactions.conversation_id
      AND c.user_id = auth.uid()
  ));

-- Agents may remove their own reactions. Customer reactions are managed
-- by the webhook (service-role bypass), not the UI.
DROP POLICY IF EXISTS "Users delete their own agent reactions" ON message_reactions;
CREATE POLICY "Users delete their own agent reactions" ON message_reactions FOR DELETE
  USING (
    actor_type = 'agent'
    AND actor_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM conversations c
      WHERE c.id = message_reactions.conversation_id
        AND c.user_id = auth.uid()
    )
  );

-- Agents may swap their own reaction emoji (UPDATE path is also used by
-- the upsert in /api/whatsapp/react).
DROP POLICY IF EXISTS "Users update their own agent reactions" ON message_reactions;
CREATE POLICY "Users update their own agent reactions" ON message_reactions FOR UPDATE
  USING (
    actor_type = 'agent'
    AND actor_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM conversations c
      WHERE c.id = message_reactions.conversation_id
        AND c.user_id = auth.uid()
    )
  );

-- Realtime — let the thread subscribe filtered by conversation_id.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'message_reactions'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE message_reactions;
  END IF;
END $$;


-- ------------------------------------------------------------
-- MIGRATION: 010_flows.sql
-- ------------------------------------------------------------
-- ============================================================
-- Conversational Flows: stateful, branching WhatsApp chatbot.
--
-- What this migration adds:
--
--   1. `flows` — the definition envelope (name, trigger config,
--      entry node, fallback policy, status). One row per authored bot.
--
--   2. `flow_nodes` — the graph rows. Edges live INSIDE each node's
--      `config` JSONB (e.g. each button row carries its own
--      `next_node_key`). Why edges-in-config rather than a separate
--      `flow_edges` table:
--        - The runner only ever asks "given current node X, where does
--          reply Y go?" — that's a single-row lookup with the JSON
--          already on the row. Splitting edges out forces a join per
--          inbound message.
--        - The builder's natural unit of edit is the node ("change this
--          button's label and target"); a side table would force
--          coordinated inserts/deletes on every save.
--      Cross-node integrity is enforced at save-time by the validator
--      (mirrors what `automation_steps`/`validate.ts` already does).
--
--      `node_key` is a STABLE STRING (e.g. "menu_existing"), not the
--      UUID. Edge targets reference node_key, which means:
--        - Cloning a flow doesn't require UUID rewriting in JSON edges.
--        - Templates ship with human-readable keys.
--        - Direct DB inspection is debuggable.
--      The (flow_id, node_key) UNIQUE constraint guarantees lookup
--      determinism.
--
--   3. `flow_runs` — per-contact runtime state machine. The linchpin
--      is the partial unique index `idx_one_active_run_per_contact`:
--      at most one ACTIVE run per (user_id, contact_id). Two concurrent
--      webhook deliveries trying to start a run both attempt INSERT;
--      the second fails with 23505 and the runner catches & exits.
--      No locking required.
--
--   4. `flow_run_events` — append-only audit. Used by the runner for
--      idempotency (refuses to advance twice on the same Meta
--      message_id) and by the future run-history viewer.
--
--   5. Widens `messages.content_type` CHECK to allow 'interactive', and
--      adds `messages.interactive_reply_id`. With this, button/list
--      taps become first-class message rows with a queryable reply id
--      instead of getting silently coerced into the "Unsupported
--      message type" fallback in parseMessageContent.
--
-- Idempotent — safe to run multiple times.
-- ============================================================

-- ============================================================
-- 1. Messages table — widen content_type, add interactive_reply_id
-- ============================================================

-- Drop & re-add the CHECK constraint to add 'interactive' as an allowed
-- value. Migration 001 named it `messages_content_type_check` (Postgres
-- default for an inline CHECK on a TEXT column).
ALTER TABLE messages
  DROP CONSTRAINT IF EXISTS messages_content_type_check;

ALTER TABLE messages
  ADD CONSTRAINT messages_content_type_check
  CHECK (content_type IN (
    'text', 'image', 'document', 'audio', 'video',
    'location', 'template', 'interactive'
  ));

-- Reply id of the button / list row the customer tapped. NULL for
-- everything that isn't an interactive reply. No FK — Meta button ids
-- are arbitrary user-chosen strings, not row references.
ALTER TABLE messages
  ADD COLUMN IF NOT EXISTS interactive_reply_id TEXT;

-- ============================================================
-- 2. flows
-- ============================================================
CREATE TABLE IF NOT EXISTS flows (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'active', 'archived')),
  trigger_type TEXT NOT NULL
    CHECK (trigger_type IN ('keyword', 'first_inbound_message', 'manual')),
  trigger_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  -- References `flow_nodes.node_key` (a string, not the UUID). NULL
  -- while the flow is being authored; required before activation
  -- (enforced by the validator, not at the DB level so drafts can save).
  entry_node_id TEXT,
  fallback_policy JSONB NOT NULL DEFAULT
    '{"on_unknown_reply":"reprompt","max_reprompts":2,"on_timeout_hours":24,"on_exhaust":"handoff"}'::jsonb,
  execution_count INTEGER NOT NULL DEFAULT 0,
  last_executed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Active-only lookups dominate the runner's hot path. Partial index
-- keeps it small even when archived flows accumulate.
CREATE INDEX IF NOT EXISTS idx_flows_active_trigger
  ON flows(user_id, trigger_type)
  WHERE status = 'active';

ALTER TABLE flows ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can manage own flows" ON flows;
CREATE POLICY "Users can manage own flows" ON flows FOR ALL
  USING (auth.uid() = user_id);

-- ============================================================
-- 3. flow_nodes
-- ============================================================
CREATE TABLE IF NOT EXISTS flow_nodes (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  flow_id UUID NOT NULL REFERENCES flows(id) ON DELETE CASCADE,
  node_key TEXT NOT NULL,
  node_type TEXT NOT NULL CHECK (node_type IN (
    'start',
    'send_buttons',
    'send_list',
    'send_message',
    'collect_input',
    'condition',
    'set_tag',
    'handoff',
    'http_fetch',
    'end'
  )),
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  -- Reserved for the v2 react-flow canvas. v1 list editor leaves both
  -- at 0; carrying the columns now avoids a follow-up migration when
  -- the canvas ships.
  position_x INTEGER NOT NULL DEFAULT 0,
  position_y INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (flow_id, node_key)
);

CREATE INDEX IF NOT EXISTS idx_flow_nodes_flow
  ON flow_nodes(flow_id);

ALTER TABLE flow_nodes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage nodes on their flows" ON flow_nodes;
CREATE POLICY "Users manage nodes on their flows" ON flow_nodes FOR ALL
  USING (EXISTS (
    SELECT 1 FROM flows f
    WHERE f.id = flow_nodes.flow_id
      AND f.user_id = auth.uid()
  ));

-- ============================================================
-- 4. flow_runs
-- ============================================================
CREATE TABLE IF NOT EXISTS flow_runs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  flow_id UUID NOT NULL REFERENCES flows(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  -- contact_id intentionally SET NULL on delete (matches the
  -- automation_logs / broadcast_recipients pattern in migration 004):
  -- deleting a contact must not erase the historical audit trail.
  contact_id UUID REFERENCES contacts(id) ON DELETE SET NULL,
  conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN (
    'active',           -- currently awaiting customer input
    'completed',        -- reached an end node naturally
    'handed_off',       -- ended via a handoff node
    'timed_out',        -- swept by the cron after fallback_policy.on_timeout_hours
    'paused_by_agent',  -- an agent manually replied; flow yielded
    'failed'            -- runner hit an unrecoverable error
  )),
  current_node_key TEXT,
  last_prompt_message_id UUID REFERENCES messages(id) ON DELETE SET NULL,
  -- Captured collect_input values + http_fetch responses. Interpolated
  -- into downstream node configs at advance time.
  vars JSONB NOT NULL DEFAULT '{}'::jsonb,
  reprompt_count INTEGER NOT NULL DEFAULT 0,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_advanced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ,
  end_reason TEXT
);

-- Linchpin of idempotency / concurrency safety. At most one active run
-- per (user_id, contact_id). Two concurrent webhook deliveries each
-- trying to start a run will collide on this index; the second INSERT
-- fails with 23505 and the runner catches & returns consumed:true.
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_run_per_contact
  ON flow_runs(user_id, contact_id)
  WHERE status = 'active';

-- Cron sweep query: "find active runs older than X hours" needs to be
-- index-supported so the sweeper stays cheap as flow volume grows.
CREATE INDEX IF NOT EXISTS idx_flow_runs_active_advanced
  ON flow_runs(last_advanced_at)
  WHERE status = 'active';

-- Detail / history page queries: "list runs for this flow, newest first".
CREATE INDEX IF NOT EXISTS idx_flow_runs_flow_started
  ON flow_runs(flow_id, started_at DESC);

ALTER TABLE flow_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users see own flow runs" ON flow_runs;
CREATE POLICY "Users see own flow runs" ON flow_runs FOR SELECT
  USING (auth.uid() = user_id);

-- The runner uses service_role for all writes; users never INSERT /
-- UPDATE / DELETE flow_runs from the client. Omitting those policies
-- keeps the surface tight (mirrors automation_pending_executions).

-- ============================================================
-- 5. flow_run_events
-- ============================================================
CREATE TABLE IF NOT EXISTS flow_run_events (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  flow_run_id UUID NOT NULL REFERENCES flow_runs(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN (
    'started',
    'node_entered',
    'message_sent',
    'reply_received',
    'fallback_fired',
    'handoff',
    'timeout',
    'error',
    'completed'
  )),
  node_key TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Idempotency check in the runner needs fast lookup by
-- (flow_run_id, event_type, payload->>'meta_message_id'). The runner
-- does the JSONB extraction client-side; index just needs the first
-- two columns to narrow.
CREATE INDEX IF NOT EXISTS idx_flow_run_events_run_type
  ON flow_run_events(flow_run_id, event_type);

-- History viewer: reverse-chronological scan per run.
CREATE INDEX IF NOT EXISTS idx_flow_run_events_run_time
  ON flow_run_events(flow_run_id, created_at DESC);

ALTER TABLE flow_run_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users see events on their runs" ON flow_run_events;
CREATE POLICY "Users see events on their runs" ON flow_run_events FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM flow_runs r
    WHERE r.id = flow_run_events.flow_run_id
      AND r.user_id = auth.uid()
  ));

-- ============================================================
-- 6. updated_at trigger on flows
-- ============================================================
-- Reuses update_updated_at_column() from migration 001. Trigger name
-- matches the convention used on every other table that has one
-- (see migration 001 lines 361-367).
DROP TRIGGER IF EXISTS set_updated_at ON flows;
CREATE TRIGGER set_updated_at BEFORE UPDATE ON flows
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================================
-- 7. Realtime publication
-- ============================================================
-- Add flow_runs so the inbox can render "this contact is in flow X at
-- node Y" live as the runner advances. Other flow tables don't need
-- realtime — the builder reads on demand, the runner is server-side.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'flow_runs'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE flow_runs;
  END IF;
END $$;


-- ------------------------------------------------------------
-- MIGRATION: 011_profile_beta_features.sql
-- ------------------------------------------------------------
-- ============================================================
-- Per-account beta feature flag column on `profiles`.
--
-- Adds an array of opted-in beta feature keys to each profile row.
-- Currently used to gate the Flows feature (`'flows'`); shape is
-- generic so subsequent betas (e.g. `'ai_replies'`, `'voice_notes'`)
-- can land in this column without another migration.
--
-- Why a per-account flag rather than a global env var:
--   - Self-hosted wacrm instances are multi-user (small teams, shared
--     workspaces). A global flag would force every account on the
--     instance to opt into a not-yet-stable feature simultaneously.
--   - The owner wanted to dogfood the feature on their own account
--     before exposing it to teammates. Flipping a column via
--     Supabase Studio (`UPDATE profiles SET beta_features = ...
--     WHERE user_id = '<theirs>'`) is the lowest-friction toggle.
--   - DB-managed flags survive env rotation, deploy-restart timing,
--     and (since beta_features is a TEXT[]) extend naturally to
--     additional features without further schema work.
--
-- Default is the empty array, so every existing profile row opts
-- out of every beta feature on apply. NOT NULL keeps callers from
-- having to defend against `beta_features == null` at every site.
--
-- Idempotent — safe to run multiple times.
-- ============================================================

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS beta_features TEXT[]
    NOT NULL
    DEFAULT ARRAY[]::TEXT[];

-- No new RLS policy needed: the existing `Users can view own profile` /
-- `Users can update own profile` policies (migration 001) already gate
-- access to this column. Server-side reads via service_role bypass RLS
-- as they do for every other column.
--
-- No index needed: the column is read on the login codepath (one row
-- lookup by primary key / user_id, both already indexed) and very
-- rarely written.


-- ------------------------------------------------------------
-- MIGRATION: 012_flows_increment_counter.sql
-- ------------------------------------------------------------
-- ============================================================
-- 012_flows_increment_counter.sql
--
-- Atomic increment of flows.execution_count + refresh of
-- last_executed_at. Called via PostgREST RPC from the engine.
--
-- Before this, startNewRun did a read-modify-write:
--   UPDATE flows SET execution_count = <cached + 1> WHERE id = ...
-- so two concurrent dispatches (e.g. two webhooks for the same flow
-- starting runs for different contacts in the same second) could both
-- read N and both write N+1, permanently losing one count.
--
-- Mirrors migration 007 for automations — same shape, same security
-- posture. Idempotent: safe to re-run.
-- ============================================================

CREATE OR REPLACE FUNCTION increment_flow_execution_count(p_flow_id UUID)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE flows
  SET
    execution_count = execution_count + 1,
    last_executed_at = NOW()
  WHERE id = p_flow_id;
$$;

-- Only the service role needs to call this (engine uses the
-- service-role client). Explicitly lock anon / authenticated out so
-- an authenticated user can't juice someone else's counter via RPC.
REVOKE ALL ON FUNCTION increment_flow_execution_count(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION increment_flow_execution_count(UUID) FROM anon;
REVOKE ALL ON FUNCTION increment_flow_execution_count(UUID) FROM authenticated;
GRANT EXECUTE ON FUNCTION increment_flow_execution_count(UUID) TO service_role;


-- ------------------------------------------------------------
-- MIGRATION: 013_whatsapp_config_phone_number_id_unique.sql
-- ------------------------------------------------------------
-- ============================================================
-- whatsapp_config: enforce one user per phone_number_id
--
-- The webhook routes inbound messages by `phone_number_id` and uses
-- `.single()` to find the owning config row. If two users have saved
-- the same `phone_number_id`, `.single()` errors PGRST116 ("multiple
-- rows returned") and the webhook silently drops every inbound
-- message — see issue #136.
--
-- wacrm is single-tenant per WhatsApp number by design (RLS on
-- conversations / messages is `auth.uid() = user_id`, so another user
-- physically cannot read a conversation routed to a different owner).
-- A UNIQUE constraint at the DB level makes that intent enforceable
-- and stops races between the app-level check and the insert.
--
-- ─── On existing data ───────────────────────────────────────────
-- If duplicates already exist in production, this migration FAILS
-- LOUDLY rather than silently dropping rows. Auto-deduping would
-- destroy user data (encrypted tokens, connection state) — the
-- operator has to choose which user keeps the number. To resolve:
--
--   SELECT phone_number_id, array_agg(user_id) AS owners
--   FROM whatsapp_config
--   GROUP BY phone_number_id
--   HAVING count(*) > 1;
--
-- Then DELETE the duplicate rows you don't want to keep and re-run
-- migrations.
--
-- Idempotent — safe to run multiple times once the constraint is in
-- place.
-- ============================================================

-- 1. Fail loudly if duplicates exist. Spelling out the conflicting
--    phone_number_id and the user_ids that own it gives the operator
--    a copy-pasteable starting point.
DO $$
DECLARE
  conflict_count INT;
  sample TEXT;
BEGIN
  SELECT count(*) INTO conflict_count
  FROM (
    SELECT phone_number_id
    FROM whatsapp_config
    GROUP BY phone_number_id
    HAVING count(*) > 1
  ) dupes;

  IF conflict_count > 0 THEN
    SELECT string_agg(
      phone_number_id || ' -> [' || array_to_string(owners, ', ') || ']',
      E'\n  '
    )
    INTO sample
    FROM (
      SELECT phone_number_id, array_agg(user_id::text) AS owners
      FROM whatsapp_config
      GROUP BY phone_number_id
      HAVING count(*) > 1
    ) dupe_detail;

    RAISE EXCEPTION
      E'Cannot add UNIQUE(phone_number_id) on whatsapp_config — % phone_number_id value(s) are claimed by more than one user:\n  %\nDelete the duplicate rows you do not want to keep (see migration comment), then re-run migrations.',
      conflict_count,
      sample;
  END IF;
END $$;

-- 2. Add the UNIQUE constraint. PostgreSQL has no "ADD CONSTRAINT IF
--    NOT EXISTS", so guard via pg_constraint.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'whatsapp_config_phone_number_id_key'
      AND conrelid = 'whatsapp_config'::regclass
  ) THEN
    ALTER TABLE whatsapp_config
      ADD CONSTRAINT whatsapp_config_phone_number_id_key
      UNIQUE (phone_number_id);
  END IF;
END $$;


-- ------------------------------------------------------------
-- MIGRATION: 014_message_templates_meta_integration.sql
-- ------------------------------------------------------------
-- ============================================================
-- message_templates: Meta-integration columns + raw-enum status
--
-- Why this exists:
--   The original schema (001) treated message_templates as a local
--   catalog with a TitleCase status ('Draft'|'Pending'|'Approved'|
--   'Rejected'). When the sync route imports from Meta, several of
--   Meta's real statuses (PAUSED, DISABLED, IN_APPEAL, PENDING_REVIEW)
--   got collapsed into the four-bucket TitleCase set — losing
--   information that the upcoming submit / edit / resubmit flows
--   need (e.g. a PAUSED template is recoverable; a DISABLED one is
--   gone for 30 days; an IN_APPEAL one shouldn't be edited).
--
--   This migration switches `status` to the raw Meta enum and adds
--   the columns the submit/webhook/edit flows need:
--
--     - sample_values    JSONB     {body: string[], header: string[]}
--                                  required by Meta for variable templates
--     - meta_template_id TEXT      Meta's id once the template is
--                                  submitted; used as hsm_id on edit/delete
--                                  so we scope to a single language
--     - rejection_reason TEXT      surfaced from webhook on REJECTED
--     - quality_score    TEXT      GREEN | YELLOW | RED, from webhook
--     - header_handle    TEXT      from Resumable Upload, for media headers
--     - header_media_url TEXT      URL fallback for media headers (v1 path)
--     - submission_error TEXT      last 4xx from Meta on submit, for retry
--     - last_submitted_at          rate-limit awareness (100 creates/hour)
--
--   Also adds a unique index on (user_id, name, language) so the sync
--   upsert can match on it instead of select-then-insert, and so users
--   can't create two local rows for the same Meta template variant.
--
--   Buttons CHECK enforces a shape guard (array of objects with a
--   recognised `type`) at the DB level — strict per-type validation
--   lives in the API layer so error messages can be specific.
--
-- Idempotent — safe to re-run.
-- ============================================================

-- 1. New columns. ADD COLUMN IF NOT EXISTS is idempotent.
ALTER TABLE message_templates
  ADD COLUMN IF NOT EXISTS sample_values JSONB,
  ADD COLUMN IF NOT EXISTS meta_template_id TEXT,
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS quality_score TEXT,
  ADD COLUMN IF NOT EXISTS header_handle TEXT,
  ADD COLUMN IF NOT EXISTS header_media_url TEXT,
  ADD COLUMN IF NOT EXISTS submission_error TEXT,
  ADD COLUMN IF NOT EXISTS last_submitted_at TIMESTAMPTZ;

-- 2. quality_score CHECK — GREEN / YELLOW / RED only (or NULL).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'message_templates_quality_score_check'
      AND conrelid = 'message_templates'::regclass
  ) THEN
    ALTER TABLE message_templates
      ADD CONSTRAINT message_templates_quality_score_check
      CHECK (quality_score IS NULL OR quality_score IN ('GREEN', 'YELLOW', 'RED'));
  END IF;
END $$;

-- 3. status: swap TitleCase enum for raw Meta enum.
--    Order: drop old check → backfill data → add new check → update default.
--    Doing it in this order means rows are momentarily check-free, but
--    the backfill is a single UPDATE so the window is microseconds.
DO $$
BEGIN
  -- Drop the legacy check by introspecting pg_constraint (the original
  -- constraint name from migration 001 is auto-generated; match by
  -- column + table).
  IF EXISTS (
    SELECT 1
    FROM pg_constraint c
    WHERE c.conrelid = 'message_templates'::regclass
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%status%Draft%Pending%Approved%Rejected%'
  ) THEN
    EXECUTE (
      SELECT 'ALTER TABLE message_templates DROP CONSTRAINT ' || quote_ident(conname)
      FROM pg_constraint c
      WHERE c.conrelid = 'message_templates'::regclass
        AND c.contype = 'c'
        AND pg_get_constraintdef(c.oid) ILIKE '%status%Draft%Pending%Approved%Rejected%'
      LIMIT 1
    );
  END IF;
END $$;

-- Backfill existing rows. Idempotent — already-uppercase rows are no-ops.
UPDATE message_templates SET status = 'DRAFT'    WHERE status = 'Draft';
UPDATE message_templates SET status = 'PENDING'  WHERE status = 'Pending';
UPDATE message_templates SET status = 'APPROVED' WHERE status = 'Approved';
UPDATE message_templates SET status = 'REJECTED' WHERE status = 'Rejected';

-- Add the raw-enum check.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'message_templates_status_meta_check'
      AND conrelid = 'message_templates'::regclass
  ) THEN
    ALTER TABLE message_templates
      ADD CONSTRAINT message_templates_status_meta_check
      CHECK (status IN (
        'DRAFT',
        'PENDING',
        'APPROVED',
        'REJECTED',
        'PAUSED',
        'DISABLED',
        'IN_APPEAL',
        'PENDING_DELETION'
      ));
  END IF;
END $$;

-- New default for fresh inserts.
ALTER TABLE message_templates ALTER COLUMN status SET DEFAULT 'DRAFT';

-- 4. buttons shape guard. Postgres disallows subqueries in CHECK
--    constraints, so we can only assert the outer shape here (is-array
--    + max length). Per-element type validation (recognised `type`
--    values, max counts per type, QUICK_REPLY-vs-CTA exclusivity, URL
--    example required when {{1}} is present) lives in the API
--    validators in src/lib/whatsapp/template-validators.ts — that's
--    where error messages can be specific to the offending button
--    anyway.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'message_templates_buttons_shape_check'
      AND conrelid = 'message_templates'::regclass
  ) THEN
    ALTER TABLE message_templates
      ADD CONSTRAINT message_templates_buttons_shape_check
      CHECK (
        buttons IS NULL
        OR (
          jsonb_typeof(buttons) = 'array'
          AND jsonb_array_length(buttons) <= 10
        )
      );
  END IF;
END $$;

-- 5. Unique index on (user_id, name, language). Fails loudly on
--    duplicates rather than dropping rows — the operator picks which
--    one to keep (same pattern as migration 013).
DO $$
DECLARE
  dupe_count INT;
  sample TEXT;
BEGIN
  SELECT count(*) INTO dupe_count
  FROM (
    SELECT user_id, name, language
    FROM message_templates
    GROUP BY user_id, name, language
    HAVING count(*) > 1
  ) dupes;

  IF dupe_count > 0 THEN
    SELECT string_agg(
      user_id::text || ' / ' || name || ' / ' || COALESCE(language, '(null)') ||
        ' (' || count || ' rows)',
      E'\n  '
    )
    INTO sample
    FROM (
      SELECT user_id, name, language, count(*) AS count
      FROM message_templates
      GROUP BY user_id, name, language
      HAVING count(*) > 1
    ) dupe_detail;

    RAISE EXCEPTION
      E'Cannot add UNIQUE(user_id, name, language) on message_templates — % duplicate combination(s):\n  %\nDelete the rows you do not want to keep, then re-run migrations.',
      dupe_count, sample;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS message_templates_user_name_language_key
  ON message_templates (user_id, name, language);

-- 6. Lookup index for the webhook handler — incoming events identify
--    templates by (waba_id, meta_template_id). meta_template_id is the
--    discriminator we'll match on.
CREATE INDEX IF NOT EXISTS idx_message_templates_meta_template_id
  ON message_templates (meta_template_id)
  WHERE meta_template_id IS NOT NULL;


-- ------------------------------------------------------------
-- MIGRATION: 015_whatsapp_config_registration.sql
-- ------------------------------------------------------------
-- ============================================================
-- whatsapp_config: track Meta Cloud API registration state
--
-- Why this exists:
--   Saving a row to whatsapp_config does NOT make a phone number
--   actually receive webhook events from Meta. Two extra Cloud API
--   calls are required:
--
--     POST /{phone_number_id}/register     — subscribes the number
--                                            with a 2FA PIN, makes
--                                            it routable to OUR app
--     POST /{waba_id}/subscribed_apps      — subscribes the WABA
--                                            (one-time per app, but
--                                            idempotent so we can
--                                            call on every save)
--
--   Until those two complete successfully, Meta routes inbound
--   events to whichever app last registered the number (often the
--   one that did Embedded Signup originally). Symptom: a second
--   wacrm user adds a second number under the same WABA, the UI
--   reports "Connected" because metadata verification succeeds,
--   but Meta's activity log shows zero events for that number.
--
--   These columns let the UI distinguish "credentials saved" from
--   "actually live" and let users retry registration without
--   re-entering everything.
--
-- Backfill: every column is nullable. Existing rows survive with
-- NULL values; the UI shows them as "registration status unknown —
-- click Verify Registration" and the diagnostic endpoint fills the
-- timestamps on the next probe.
--
-- Idempotent — safe to re-run.
-- ============================================================

ALTER TABLE whatsapp_config
  ADD COLUMN IF NOT EXISTS registered_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS subscribed_apps_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_registration_error TEXT;

-- Index supports the "find all numbers awaiting registration"
-- query a future admin dashboard might want; cheap to maintain.
CREATE INDEX IF NOT EXISTS idx_whatsapp_config_registered_at
  ON whatsapp_config (registered_at)
  WHERE registered_at IS NULL;


-- ------------------------------------------------------------
-- MIGRATION: 016_flow_media.sql
-- ------------------------------------------------------------
-- ============================================================
-- 016_flow_media.sql
--
-- Adds support for media nodes in conversational flows:
--
--   1. New 'send_media' value on `flow_nodes.node_type` CHECK
--      constraint. Mirrors the same drop-and-recreate pattern migration
--      010 used to land the original list. The node config lives in
--      JSONB and is shape-checked by the validator + TS types, not the
--      DB.
--
--   2. `flow-media` Supabase Storage bucket where the builder uploads
--      the file the customer will receive. Public bucket so Meta can
--      pull the URL without auth — same trade-off as the avatars
--      bucket (see migration 008). Per-user RLS on writes scopes the
--      bucket so one tenant can't read/overwrite another's media.
--
--      Path convention:
--        flow-media/{auth.uid()}/<timestamp>-<basename>.<ext>
--      First path segment must equal auth.uid()::text — same shape
--      migration 008 uses for avatars so the policy code reads the
--      same.
--
--      Size limit 16 MB — Meta's WhatsApp Cloud API caps documents at
--      100 MB but videos at 16 MB and images at 5 MB; we pick the
--      tightest universal cap that still works for the document case
--      that prompted this feature (PDF invoices / receipts).
--
-- Idempotent — safe to re-run.
-- ============================================================

-- ============================================================
-- 1. flow_nodes.node_type — add 'send_media'
-- ============================================================
ALTER TABLE flow_nodes
  DROP CONSTRAINT IF EXISTS flow_nodes_node_type_check;

ALTER TABLE flow_nodes
  ADD CONSTRAINT flow_nodes_node_type_check
  CHECK (node_type IN (
    'start',
    'send_buttons',
    'send_list',
    'send_message',
    'send_media',
    'collect_input',
    'condition',
    'set_tag',
    'handoff',
    'http_fetch',
    'end'
  ));

-- ============================================================
-- 2. flow-media storage bucket
-- ============================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'flow-media',
  'flow-media',
  TRUE,
  16777216, -- 16 MB (Meta video cap; documents/images fit under this)
  ARRAY[
    -- Images
    'image/png', 'image/jpeg', 'image/webp',
    -- Videos
    'video/mp4', 'video/3gpp',
    -- Documents
    'application/pdf',
    'application/vnd.ms-powerpoint',
    'application/msword',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/plain'
  ]
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Policies live on storage.objects. Same drop-then-create pattern as
-- migration 008 (no CREATE POLICY IF NOT EXISTS in Postgres).
DROP POLICY IF EXISTS "Flow media is publicly readable" ON storage.objects;
CREATE POLICY "Flow media is publicly readable"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'flow-media');

DROP POLICY IF EXISTS "Users can upload their own flow media" ON storage.objects;
CREATE POLICY "Users can upload their own flow media"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'flow-media'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

DROP POLICY IF EXISTS "Users can update their own flow media" ON storage.objects;
CREATE POLICY "Users can update their own flow media"
  ON storage.objects FOR UPDATE
  USING (
    bucket_id = 'flow-media'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

DROP POLICY IF EXISTS "Users can delete their own flow media" ON storage.objects;
CREATE POLICY "Users can delete their own flow media"
  ON storage.objects FOR DELETE
  USING (
    bucket_id = 'flow-media'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );


-- ------------------------------------------------------------
-- MIGRATION: 017_account_sharing.sql
-- ------------------------------------------------------------
-- ============================================================
-- 017_account_sharing.sql — Multi-user accounts (foundation)
--
-- Turns wacrm from single-tenant-per-user into multi-tenant-per-
-- account. Every existing user becomes the sole `owner` of a
-- freshly-created account; every existing row is backfilled with
-- that account's id. Post-apply behaviour is identical to before
-- *until* a teammate is invited (which lands in later PRs).
--
-- What this migration does
--   1. Introduces `account_role_enum` and tables `accounts` /
--      `account_invitations`.
--   2. Adds an `is_account_member(account_id, min_role)` SECURITY
--      DEFINER helper used by every policy below.
--   3. Adds `account_id` (+ `account_role` on `profiles`) to every
--      table that previously carried a `user_id` FK to auth.users.
--   4. Backfills one account per existing user and propagates
--      `account_id` to every domain row.
--   5. Drops the old `auth.uid() = user_id` policies and replaces
--      them with membership-checked equivalents. Viewers may read;
--      agents+ may write to operational data; admins+ may write to
--      settings-class tables.
--   6. Swaps `whatsapp_config.UNIQUE(user_id)` for
--      `UNIQUE(account_id)` — one WhatsApp number per account.
--   7. Swaps the `flow_runs` "one active run per (user_id, contact)"
--      unique index for `(account_id, contact_id)`.
--   8. Replaces `handle_new_user` so new signups receive a freshly-
--      created personal account *and* the `owner` role atomically.
--
-- What this migration does NOT touch
--   - `profiles.role TEXT` (legacy, unused) stays. Flag for removal
--     in a later cleanup.
--   - The `user_id` columns on domain tables stay too — they still
--     identify "the agent who owns this row" (assignment, audit).
--     They are *no longer* used for tenancy isolation.
--   - Storage buckets (avatars, flow-media) stay user-scoped. A
--     later migration will rescope flow-media to account paths.
--   - No user-facing UI changes — those are gated separately on
--     `profiles.beta_features` containing 'account_sharing' in the
--     follow-up PRs.
--
-- Idempotent — safe to run multiple times. New columns use
-- IF NOT EXISTS; policies / triggers / indexes are dropped before
-- recreate (Postgres has no CREATE POLICY IF NOT EXISTS).
-- ============================================================

-- ============================================================
-- TYPES
-- ============================================================
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'account_role_enum') THEN
    CREATE TYPE account_role_enum AS ENUM ('owner', 'admin', 'agent', 'viewer');
  END IF;
END $$;

-- ============================================================
-- ACCOUNTS
-- ============================================================
CREATE TABLE IF NOT EXISTS accounts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  -- owner_user_id is denormalised for fast "is this user the owner of
  -- their account" reads and for the one-account-per-user invariant
  -- below. The source of truth for membership is profiles.account_id.
  owner_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- One account per user (the locked design decision — single
-- membership). Drops automatically if we ever relax to many-to-many.
CREATE UNIQUE INDEX IF NOT EXISTS idx_accounts_one_per_owner
  ON accounts(owner_user_id);

ALTER TABLE accounts ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS set_updated_at ON accounts;
CREATE TRIGGER set_updated_at BEFORE UPDATE ON accounts
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================================
-- ACCOUNT_INVITATIONS
--
-- One row per outstanding invite link. We store `token_hash` (SHA-
-- 256) rather than the raw token so a leaked DB snapshot doesn't
-- yield a usable invite. The plaintext token is returned exactly
-- once by the POST endpoint at creation time and never persisted.
-- ============================================================
CREATE TABLE IF NOT EXISTS account_invitations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  role account_role_enum NOT NULL CHECK (role <> 'owner'),
  created_by_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  label TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  accepted_at TIMESTAMPTZ,
  accepted_by_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_account_invitations_account_pending
  ON account_invitations(account_id, expires_at)
  WHERE accepted_at IS NULL;

ALTER TABLE account_invitations ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- PROFILE EXTENSION
--
-- account_role lives on profiles (not a separate memberships table)
-- because the design is one-account-per-user; this keeps reads cheap
-- (one row, already loaded by the auth hook).
--
-- Added BEFORE the is_account_member helper below because LANGUAGE
-- sql functions resolve column references at CREATE time (unlike
-- plpgsql, which defers to call time).
-- ============================================================
ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS account_id UUID REFERENCES accounts(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS account_role account_role_enum;

CREATE INDEX IF NOT EXISTS idx_profiles_account_role
  ON profiles(account_id, account_role);

-- ============================================================
-- MEMBERSHIP HELPER
--
-- SECURITY DEFINER so the policy body can read `profiles` without
-- recursive RLS evaluation. Returns true iff `auth.uid()` is a
-- member of `target_account_id` with at least `min_role`.
--
-- Role hierarchy: owner > admin > agent > viewer.
-- ============================================================
CREATE OR REPLACE FUNCTION is_account_member(
  target_account_id UUID,
  min_role account_role_enum DEFAULT 'viewer'
) RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM profiles p
    WHERE p.user_id = auth.uid()
      AND p.account_id = target_account_id
      AND CASE p.account_role
            WHEN 'owner'  THEN 4
            WHEN 'admin'  THEN 3
            WHEN 'agent'  THEN 2
            WHEN 'viewer' THEN 1
          END
        >=
          CASE min_role
            WHEN 'owner'  THEN 4
            WHEN 'admin'  THEN 3
            WHEN 'agent'  THEN 2
            WHEN 'viewer' THEN 1
          END
  );
$$;

ALTER FUNCTION is_account_member(UUID, account_role_enum) OWNER TO postgres;
GRANT EXECUTE ON FUNCTION is_account_member(UUID, account_role_enum) TO authenticated, service_role;

-- ============================================================
-- ADD account_id TO EVERY PARENT TENANT TABLE
--
-- Nullable for now — backfill runs below, then NOT NULL applied at
-- the end. Indexes too: every "list mine" query becomes "list my
-- account's", so account_id is the new hot lookup key.
-- ============================================================
ALTER TABLE contacts                       ADD COLUMN IF NOT EXISTS account_id UUID REFERENCES accounts(id) ON DELETE CASCADE;
ALTER TABLE tags                           ADD COLUMN IF NOT EXISTS account_id UUID REFERENCES accounts(id) ON DELETE CASCADE;
ALTER TABLE custom_fields                  ADD COLUMN IF NOT EXISTS account_id UUID REFERENCES accounts(id) ON DELETE CASCADE;
ALTER TABLE contact_notes                  ADD COLUMN IF NOT EXISTS account_id UUID REFERENCES accounts(id) ON DELETE CASCADE;
ALTER TABLE conversations                  ADD COLUMN IF NOT EXISTS account_id UUID REFERENCES accounts(id) ON DELETE CASCADE;
ALTER TABLE whatsapp_config                ADD COLUMN IF NOT EXISTS account_id UUID REFERENCES accounts(id) ON DELETE CASCADE;
ALTER TABLE message_templates              ADD COLUMN IF NOT EXISTS account_id UUID REFERENCES accounts(id) ON DELETE CASCADE;
ALTER TABLE pipelines                      ADD COLUMN IF NOT EXISTS account_id UUID REFERENCES accounts(id) ON DELETE CASCADE;
ALTER TABLE deals                          ADD COLUMN IF NOT EXISTS account_id UUID REFERENCES accounts(id) ON DELETE CASCADE;
ALTER TABLE broadcasts                     ADD COLUMN IF NOT EXISTS account_id UUID REFERENCES accounts(id) ON DELETE CASCADE;
ALTER TABLE automations                    ADD COLUMN IF NOT EXISTS account_id UUID REFERENCES accounts(id) ON DELETE CASCADE;
ALTER TABLE automation_logs                ADD COLUMN IF NOT EXISTS account_id UUID REFERENCES accounts(id) ON DELETE CASCADE;
ALTER TABLE automation_pending_executions  ADD COLUMN IF NOT EXISTS account_id UUID REFERENCES accounts(id) ON DELETE CASCADE;
ALTER TABLE flows                          ADD COLUMN IF NOT EXISTS account_id UUID REFERENCES accounts(id) ON DELETE CASCADE;
ALTER TABLE flow_runs                      ADD COLUMN IF NOT EXISTS account_id UUID REFERENCES accounts(id) ON DELETE CASCADE;

-- ============================================================
-- BACKFILL
--
-- Order is load-bearing:
--   0. Heal orphaned auth.users that never got a profile row.
--   1. Create one account per existing profile (the existing user
--      is the owner).
--   2. Stamp profile.account_id / account_role from the row above.
--   3. Propagate account_id to every domain table via the profile.
--   4. Apply NOT NULL on every account_id column.
--
-- Wrapped in a DO block so a partially-applied migration (e.g.
-- accounts already exist but propagation didn't finish) re-converges
-- on re-run rather than duplicating accounts.
-- ============================================================
DO $$
DECLARE
  v_table TEXT;
  v_tables TEXT[] := ARRAY[
    'contacts', 'tags', 'custom_fields', 'contact_notes',
    'conversations', 'whatsapp_config', 'message_templates',
    'pipelines', 'deals', 'broadcasts',
    'automations', 'automation_logs', 'automation_pending_executions',
    'flows', 'flow_runs'
  ];
BEGIN
  -- (0) Heal orphaned users. The pre-017 signup trigger (migration
  -- 001) inserted the profile inside an `EXCEPTION WHEN OTHERS ...
  -- RAISE WARNING; RETURN NEW` block, so a signup could leave an
  -- auth.users row with no matching profiles row. Those orphans would
  -- be skipped by step (1) below, get no account, and — if they own
  -- any domain rows (pre-017 RLS only required auth.uid() = user_id,
  -- not a profile) — leave account_id NULL and abort the SET NOT NULL
  -- step. Backfilling the missing profile first keys the whole backfill
  -- off auth.users instead of profiles, so every authenticated user is
  -- migrated and no domain row can be left without an account.
  -- full_name / email are NOT NULL on profiles, hence the COALESCE.
  INSERT INTO public.profiles (user_id, full_name, email)
  SELECT u.id,
         COALESCE(u.raw_user_meta_data->>'full_name', ''),
         COALESCE(u.email, '')
  FROM auth.users u
  WHERE NOT EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.user_id = u.id
  );

  -- (1) Create one account per existing profile whose user does not
  -- yet own one. Idempotent: skips users that already have an account.
  INSERT INTO accounts (name, owner_user_id)
  SELECT COALESCE(NULLIF(p.full_name, ''), p.email, 'My account'),
         p.user_id
  FROM profiles p
  WHERE NOT EXISTS (
    SELECT 1 FROM accounts a WHERE a.owner_user_id = p.user_id
  );

  -- (2) Stamp profile.account_id / account_role for every profile that
  -- hasn't been linked yet.
  UPDATE profiles p
  SET account_id   = a.id,
      account_role = 'owner'
  FROM accounts a
  WHERE a.owner_user_id = p.user_id
    AND p.account_id IS NULL;

  -- (3) Propagate account_id to every domain table. Uses the row's
  -- existing user_id → profiles.user_id → profiles.account_id chain.
  -- Only updates rows where account_id IS NULL so a re-run is cheap.
  FOREACH v_table IN ARRAY v_tables LOOP
    EXECUTE format($f$
      UPDATE %I t
      SET account_id = p.account_id
      FROM profiles p
      WHERE t.user_id = p.user_id
        AND t.account_id IS NULL
    $f$, v_table);
  END LOOP;
END $$;

-- (4) NOT NULL — split out from the DO block so DDL changes happen
-- at the top transactional level. Idempotent: NOT NULL on an
-- already-NOT NULL column is a no-op error-free.
ALTER TABLE profiles                       ALTER COLUMN account_id   SET NOT NULL;
ALTER TABLE profiles                       ALTER COLUMN account_role SET NOT NULL;
ALTER TABLE contacts                       ALTER COLUMN account_id   SET NOT NULL;
ALTER TABLE tags                           ALTER COLUMN account_id   SET NOT NULL;
ALTER TABLE custom_fields                  ALTER COLUMN account_id   SET NOT NULL;
ALTER TABLE contact_notes                  ALTER COLUMN account_id   SET NOT NULL;
ALTER TABLE conversations                  ALTER COLUMN account_id   SET NOT NULL;
ALTER TABLE whatsapp_config                ALTER COLUMN account_id   SET NOT NULL;
ALTER TABLE message_templates              ALTER COLUMN account_id   SET NOT NULL;
ALTER TABLE pipelines                      ALTER COLUMN account_id   SET NOT NULL;
ALTER TABLE deals                          ALTER COLUMN account_id   SET NOT NULL;
ALTER TABLE broadcasts                     ALTER COLUMN account_id   SET NOT NULL;
ALTER TABLE automations                    ALTER COLUMN account_id   SET NOT NULL;
ALTER TABLE automation_logs                ALTER COLUMN account_id   SET NOT NULL;
ALTER TABLE automation_pending_executions  ALTER COLUMN account_id   SET NOT NULL;
ALTER TABLE flows                          ALTER COLUMN account_id   SET NOT NULL;
ALTER TABLE flow_runs                      ALTER COLUMN account_id   SET NOT NULL;

-- ============================================================
-- INDEXES ON account_id (every parent — these are the new hot keys)
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_contacts_account                ON contacts(account_id);
CREATE INDEX IF NOT EXISTS idx_tags_account                    ON tags(account_id);
CREATE INDEX IF NOT EXISTS idx_custom_fields_account           ON custom_fields(account_id);
CREATE INDEX IF NOT EXISTS idx_contact_notes_account           ON contact_notes(account_id);
CREATE INDEX IF NOT EXISTS idx_conversations_account           ON conversations(account_id);
CREATE INDEX IF NOT EXISTS idx_whatsapp_config_account         ON whatsapp_config(account_id);
CREATE INDEX IF NOT EXISTS idx_message_templates_account       ON message_templates(account_id);
CREATE INDEX IF NOT EXISTS idx_pipelines_account               ON pipelines(account_id);
CREATE INDEX IF NOT EXISTS idx_deals_account                   ON deals(account_id);
CREATE INDEX IF NOT EXISTS idx_broadcasts_account              ON broadcasts(account_id);
CREATE INDEX IF NOT EXISTS idx_automations_account             ON automations(account_id);
CREATE INDEX IF NOT EXISTS idx_automation_logs_account         ON automation_logs(account_id);
CREATE INDEX IF NOT EXISTS idx_automation_pending_account      ON automation_pending_executions(account_id);
CREATE INDEX IF NOT EXISTS idx_flows_account                   ON flows(account_id);
CREATE INDEX IF NOT EXISTS idx_flow_runs_account               ON flow_runs(account_id);

-- ============================================================
-- whatsapp_config: one WhatsApp number per ACCOUNT
--
-- Was UNIQUE(user_id). Same number cannot be configured by two
-- accounts; same account cannot register two numbers. If multi-
-- number-per-account is ever wanted, drop the unique and add a
-- "primary" boolean.
-- ============================================================
ALTER TABLE whatsapp_config DROP CONSTRAINT IF EXISTS whatsapp_config_user_id_key;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'whatsapp_config_account_id_key'
  ) THEN
    ALTER TABLE whatsapp_config ADD CONSTRAINT whatsapp_config_account_id_key UNIQUE (account_id);
  END IF;
END $$;

-- ============================================================
-- flow_runs: idempotency key swaps to (account_id, contact_id)
--
-- The "at most one active run per contact" invariant is per-account
-- now — two accounts that happen to share a contact phone number
-- must be able to run their own flows independently.
-- ============================================================
DROP INDEX IF EXISTS idx_one_active_run_per_contact;
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_run_per_contact
  ON flow_runs(account_id, contact_id)
  WHERE status = 'active';

-- ============================================================
-- RLS REWRITE — PARENT TABLES
--
-- Replaces every `auth.uid() = user_id` policy with the membership
-- check. Three policy tiers:
--   - viewer    : SELECT  (read-only)
--   - agent+    : SELECT + INSERT/UPDATE/DELETE (operational data)
--   - admin+    : same  + write paths on settings-class tables
--
-- The legacy `user_id` column stays on every row (still useful for
-- assignment + audit) but is no longer consulted for isolation.
-- ============================================================

-- Make the RLS rewrite re-runnable. CREATE POLICY has no IF NOT EXISTS
-- form, and the DROP statements below only name the *legacy* policies —
-- the new ones (contacts_select, …) would error with 42710 "policy
-- already exists" on a second run. 017 owns every policy on these tables
-- (no later migration adds others), so drop them all first, then the
-- CREATEs below re-establish the full set.
DO $$
DECLARE
  pol RECORD;
BEGIN
  FOR pol IN
    SELECT policyname, tablename
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = ANY (ARRAY[
        'contacts', 'tags', 'custom_fields', 'contact_notes',
        'conversations', 'whatsapp_config', 'message_templates',
        'pipelines', 'deals', 'broadcasts', 'automations',
        'automation_logs', 'flows', 'flow_runs', 'contact_tags',
        'contact_custom_values', 'messages', 'pipeline_stages',
        'broadcast_recipients', 'automation_steps', 'flow_nodes',
        'flow_run_events', 'message_reactions', 'profiles',
        'accounts', 'account_invitations'
      ])
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, pol.tablename);
  END LOOP;
END $$;

-- ---- contacts ---------------------------------------------------
DROP POLICY IF EXISTS "Users can manage own contacts" ON contacts;
CREATE POLICY contacts_select ON contacts FOR SELECT USING (is_account_member(account_id));
CREATE POLICY contacts_insert ON contacts FOR INSERT WITH CHECK (is_account_member(account_id, 'agent'));
CREATE POLICY contacts_update ON contacts FOR UPDATE USING (is_account_member(account_id, 'agent'));
CREATE POLICY contacts_delete ON contacts FOR DELETE USING (is_account_member(account_id, 'agent'));

-- ---- tags (settings-class) -------------------------------------
DROP POLICY IF EXISTS "Users can manage own tags" ON tags;
CREATE POLICY tags_select ON tags FOR SELECT USING (is_account_member(account_id));
CREATE POLICY tags_insert ON tags FOR INSERT WITH CHECK (is_account_member(account_id, 'admin'));
CREATE POLICY tags_update ON tags FOR UPDATE USING (is_account_member(account_id, 'admin'));
CREATE POLICY tags_delete ON tags FOR DELETE USING (is_account_member(account_id, 'admin'));

-- ---- custom_fields (settings-class) ----------------------------
DROP POLICY IF EXISTS "Users can manage own custom fields" ON custom_fields;
CREATE POLICY custom_fields_select ON custom_fields FOR SELECT USING (is_account_member(account_id));
CREATE POLICY custom_fields_insert ON custom_fields FOR INSERT WITH CHECK (is_account_member(account_id, 'admin'));
CREATE POLICY custom_fields_update ON custom_fields FOR UPDATE USING (is_account_member(account_id, 'admin'));
CREATE POLICY custom_fields_delete ON custom_fields FOR DELETE USING (is_account_member(account_id, 'admin'));

-- ---- contact_notes ---------------------------------------------
DROP POLICY IF EXISTS "Users can manage own notes" ON contact_notes;
CREATE POLICY contact_notes_select ON contact_notes FOR SELECT USING (is_account_member(account_id));
CREATE POLICY contact_notes_insert ON contact_notes FOR INSERT WITH CHECK (is_account_member(account_id, 'agent'));
CREATE POLICY contact_notes_update ON contact_notes FOR UPDATE USING (is_account_member(account_id, 'agent'));
CREATE POLICY contact_notes_delete ON contact_notes FOR DELETE USING (is_account_member(account_id, 'agent'));

-- ---- conversations ---------------------------------------------
DROP POLICY IF EXISTS "Users can manage own conversations" ON conversations;
CREATE POLICY conversations_select ON conversations FOR SELECT USING (is_account_member(account_id));
CREATE POLICY conversations_insert ON conversations FOR INSERT WITH CHECK (is_account_member(account_id, 'agent'));
CREATE POLICY conversations_update ON conversations FOR UPDATE USING (is_account_member(account_id, 'agent'));
CREATE POLICY conversations_delete ON conversations FOR DELETE USING (is_account_member(account_id, 'agent'));

-- ---- whatsapp_config (settings-class) --------------------------
DROP POLICY IF EXISTS "Users can manage own config" ON whatsapp_config;
CREATE POLICY whatsapp_config_select ON whatsapp_config FOR SELECT USING (is_account_member(account_id));
CREATE POLICY whatsapp_config_insert ON whatsapp_config FOR INSERT WITH CHECK (is_account_member(account_id, 'admin'));
CREATE POLICY whatsapp_config_update ON whatsapp_config FOR UPDATE USING (is_account_member(account_id, 'admin'));
CREATE POLICY whatsapp_config_delete ON whatsapp_config FOR DELETE USING (is_account_member(account_id, 'admin'));

-- ---- message_templates (settings-class) ------------------------
DROP POLICY IF EXISTS "Users can manage own templates" ON message_templates;
CREATE POLICY message_templates_select ON message_templates FOR SELECT USING (is_account_member(account_id));
CREATE POLICY message_templates_insert ON message_templates FOR INSERT WITH CHECK (is_account_member(account_id, 'admin'));
CREATE POLICY message_templates_update ON message_templates FOR UPDATE USING (is_account_member(account_id, 'admin'));
CREATE POLICY message_templates_delete ON message_templates FOR DELETE USING (is_account_member(account_id, 'admin'));

-- ---- pipelines (settings-class) --------------------------------
DROP POLICY IF EXISTS "Users can manage own pipelines" ON pipelines;
CREATE POLICY pipelines_select ON pipelines FOR SELECT USING (is_account_member(account_id));
CREATE POLICY pipelines_insert ON pipelines FOR INSERT WITH CHECK (is_account_member(account_id, 'admin'));
CREATE POLICY pipelines_update ON pipelines FOR UPDATE USING (is_account_member(account_id, 'admin'));
CREATE POLICY pipelines_delete ON pipelines FOR DELETE USING (is_account_member(account_id, 'admin'));

-- ---- deals ------------------------------------------------------
DROP POLICY IF EXISTS "Users can manage own deals" ON deals;
CREATE POLICY deals_select ON deals FOR SELECT USING (is_account_member(account_id));
CREATE POLICY deals_insert ON deals FOR INSERT WITH CHECK (is_account_member(account_id, 'agent'));
CREATE POLICY deals_update ON deals FOR UPDATE USING (is_account_member(account_id, 'agent'));
CREATE POLICY deals_delete ON deals FOR DELETE USING (is_account_member(account_id, 'agent'));

-- ---- broadcasts -------------------------------------------------
DROP POLICY IF EXISTS "Users can manage own broadcasts" ON broadcasts;
CREATE POLICY broadcasts_select ON broadcasts FOR SELECT USING (is_account_member(account_id));
CREATE POLICY broadcasts_insert ON broadcasts FOR INSERT WITH CHECK (is_account_member(account_id, 'agent'));
CREATE POLICY broadcasts_update ON broadcasts FOR UPDATE USING (is_account_member(account_id, 'agent'));
CREATE POLICY broadcasts_delete ON broadcasts FOR DELETE USING (is_account_member(account_id, 'agent'));

-- ---- automations ------------------------------------------------
DROP POLICY IF EXISTS "Users can manage own automations" ON automations;
CREATE POLICY automations_select ON automations FOR SELECT USING (is_account_member(account_id));
CREATE POLICY automations_insert ON automations FOR INSERT WITH CHECK (is_account_member(account_id, 'agent'));
CREATE POLICY automations_update ON automations FOR UPDATE USING (is_account_member(account_id, 'agent'));
CREATE POLICY automations_delete ON automations FOR DELETE USING (is_account_member(account_id, 'agent'));

-- ---- automation_logs -------------------------------------------
DROP POLICY IF EXISTS "Users can view own automation logs" ON automation_logs;
CREATE POLICY automation_logs_select ON automation_logs FOR SELECT USING (is_account_member(account_id));
-- Service role inserts logs; no INSERT/UPDATE/DELETE policy for clients.

-- ---- automation_pending_executions -----------------------------
-- Service-role only (no client policies). Account_id is on the row
-- for consistency and so the cron can route account-scoped queries.

-- ---- flows ------------------------------------------------------
DROP POLICY IF EXISTS "Users can manage own flows" ON flows;
CREATE POLICY flows_select ON flows FOR SELECT USING (is_account_member(account_id));
CREATE POLICY flows_insert ON flows FOR INSERT WITH CHECK (is_account_member(account_id, 'agent'));
CREATE POLICY flows_update ON flows FOR UPDATE USING (is_account_member(account_id, 'agent'));
CREATE POLICY flows_delete ON flows FOR DELETE USING (is_account_member(account_id, 'agent'));

-- ---- flow_runs --------------------------------------------------
DROP POLICY IF EXISTS "Users see own flow runs" ON flow_runs;
CREATE POLICY flow_runs_select ON flow_runs FOR SELECT USING (is_account_member(account_id));
-- Service-role driven; no client INSERT/UPDATE/DELETE.

-- ============================================================
-- RLS REWRITE — CHILD TABLES (parent-join semantics)
-- ============================================================

-- ---- contact_tags ----------------------------------------------
DROP POLICY IF EXISTS "Users can manage contact tags" ON contact_tags;
CREATE POLICY contact_tags_select ON contact_tags FOR SELECT USING (
  EXISTS (SELECT 1 FROM contacts c WHERE c.id = contact_tags.contact_id AND is_account_member(c.account_id))
);
CREATE POLICY contact_tags_modify ON contact_tags FOR ALL USING (
  EXISTS (SELECT 1 FROM contacts c WHERE c.id = contact_tags.contact_id AND is_account_member(c.account_id, 'agent'))
) WITH CHECK (
  EXISTS (SELECT 1 FROM contacts c WHERE c.id = contact_tags.contact_id AND is_account_member(c.account_id, 'agent'))
);

-- ---- contact_custom_values -------------------------------------
DROP POLICY IF EXISTS "Users can manage custom values" ON contact_custom_values;
CREATE POLICY contact_custom_values_select ON contact_custom_values FOR SELECT USING (
  EXISTS (SELECT 1 FROM contacts c WHERE c.id = contact_custom_values.contact_id AND is_account_member(c.account_id))
);
CREATE POLICY contact_custom_values_modify ON contact_custom_values FOR ALL USING (
  EXISTS (SELECT 1 FROM contacts c WHERE c.id = contact_custom_values.contact_id AND is_account_member(c.account_id, 'agent'))
) WITH CHECK (
  EXISTS (SELECT 1 FROM contacts c WHERE c.id = contact_custom_values.contact_id AND is_account_member(c.account_id, 'agent'))
);

-- ---- messages --------------------------------------------------
DROP POLICY IF EXISTS "Users can view own messages" ON messages;
DROP POLICY IF EXISTS "Service role can insert messages" ON messages;
CREATE POLICY messages_select ON messages FOR SELECT USING (
  EXISTS (SELECT 1 FROM conversations c WHERE c.id = messages.conversation_id AND is_account_member(c.account_id))
);
CREATE POLICY messages_modify ON messages FOR ALL USING (
  EXISTS (SELECT 1 FROM conversations c WHERE c.id = messages.conversation_id AND is_account_member(c.account_id, 'agent'))
) WITH CHECK (
  EXISTS (SELECT 1 FROM conversations c WHERE c.id = messages.conversation_id AND is_account_member(c.account_id, 'agent'))
);
-- Service-role webhook inserts (Meta deliveries) bypass RLS as before.

-- ---- pipeline_stages -------------------------------------------
DROP POLICY IF EXISTS "Users can manage pipeline stages" ON pipeline_stages;
CREATE POLICY pipeline_stages_select ON pipeline_stages FOR SELECT USING (
  EXISTS (SELECT 1 FROM pipelines p WHERE p.id = pipeline_stages.pipeline_id AND is_account_member(p.account_id))
);
CREATE POLICY pipeline_stages_modify ON pipeline_stages FOR ALL USING (
  EXISTS (SELECT 1 FROM pipelines p WHERE p.id = pipeline_stages.pipeline_id AND is_account_member(p.account_id, 'admin'))
) WITH CHECK (
  EXISTS (SELECT 1 FROM pipelines p WHERE p.id = pipeline_stages.pipeline_id AND is_account_member(p.account_id, 'admin'))
);

-- ---- broadcast_recipients --------------------------------------
DROP POLICY IF EXISTS "Users can manage broadcast recipients" ON broadcast_recipients;
CREATE POLICY broadcast_recipients_select ON broadcast_recipients FOR SELECT USING (
  EXISTS (SELECT 1 FROM broadcasts b WHERE b.id = broadcast_recipients.broadcast_id AND is_account_member(b.account_id))
);
CREATE POLICY broadcast_recipients_modify ON broadcast_recipients FOR ALL USING (
  EXISTS (SELECT 1 FROM broadcasts b WHERE b.id = broadcast_recipients.broadcast_id AND is_account_member(b.account_id, 'agent'))
) WITH CHECK (
  EXISTS (SELECT 1 FROM broadcasts b WHERE b.id = broadcast_recipients.broadcast_id AND is_account_member(b.account_id, 'agent'))
);

-- ---- automation_steps ------------------------------------------
DROP POLICY IF EXISTS "Users can manage steps of own automations" ON automation_steps;
CREATE POLICY automation_steps_select ON automation_steps FOR SELECT USING (
  EXISTS (SELECT 1 FROM automations a WHERE a.id = automation_steps.automation_id AND is_account_member(a.account_id))
);
CREATE POLICY automation_steps_modify ON automation_steps FOR ALL USING (
  EXISTS (SELECT 1 FROM automations a WHERE a.id = automation_steps.automation_id AND is_account_member(a.account_id, 'agent'))
) WITH CHECK (
  EXISTS (SELECT 1 FROM automations a WHERE a.id = automation_steps.automation_id AND is_account_member(a.account_id, 'agent'))
);

-- ---- flow_nodes ------------------------------------------------
DROP POLICY IF EXISTS "Users manage nodes on their flows" ON flow_nodes;
CREATE POLICY flow_nodes_select ON flow_nodes FOR SELECT USING (
  EXISTS (SELECT 1 FROM flows f WHERE f.id = flow_nodes.flow_id AND is_account_member(f.account_id))
);
CREATE POLICY flow_nodes_modify ON flow_nodes FOR ALL USING (
  EXISTS (SELECT 1 FROM flows f WHERE f.id = flow_nodes.flow_id AND is_account_member(f.account_id, 'agent'))
) WITH CHECK (
  EXISTS (SELECT 1 FROM flows f WHERE f.id = flow_nodes.flow_id AND is_account_member(f.account_id, 'agent'))
);

-- ---- flow_run_events -------------------------------------------
DROP POLICY IF EXISTS "Users see events on their runs" ON flow_run_events;
CREATE POLICY flow_run_events_select ON flow_run_events FOR SELECT USING (
  EXISTS (SELECT 1 FROM flow_runs r WHERE r.id = flow_run_events.flow_run_id AND is_account_member(r.account_id))
);

-- ---- message_reactions -----------------------------------------
DROP POLICY IF EXISTS "Users see reactions on their conversations" ON message_reactions;
DROP POLICY IF EXISTS "Users insert reactions on their conversations" ON message_reactions;
DROP POLICY IF EXISTS "Users delete their own agent reactions" ON message_reactions;
DROP POLICY IF EXISTS "Users update their own agent reactions" ON message_reactions;
CREATE POLICY message_reactions_select ON message_reactions FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM messages m
    JOIN conversations c ON c.id = m.conversation_id
    WHERE m.id = message_reactions.message_id
      AND is_account_member(c.account_id)
  )
);
CREATE POLICY message_reactions_modify ON message_reactions FOR ALL USING (
  EXISTS (
    SELECT 1 FROM messages m
    JOIN conversations c ON c.id = m.conversation_id
    WHERE m.id = message_reactions.message_id
      AND is_account_member(c.account_id, 'agent')
  )
) WITH CHECK (
  EXISTS (
    SELECT 1 FROM messages m
    JOIN conversations c ON c.id = m.conversation_id
    WHERE m.id = message_reactions.message_id
      AND is_account_member(c.account_id, 'agent')
  )
);

-- ============================================================
-- RLS — PROFILES (revised)
--
-- A profile row is readable by every member of its account so the
-- Members tab can render. It is only writable by the row's own
-- user (so an admin cannot edit a teammate's name/avatar — that's
-- the teammate's own settings). Role changes happen via the
-- separate /api/account/members endpoint (admin-only, server-side).
-- ============================================================
DROP POLICY IF EXISTS "Users can view own profile" ON profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON profiles;
DROP POLICY IF EXISTS "Users can insert own profile" ON profiles;
CREATE POLICY profiles_select ON profiles FOR SELECT
  USING (auth.uid() = user_id OR is_account_member(account_id));
CREATE POLICY profiles_update ON profiles FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
CREATE POLICY profiles_insert ON profiles FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- ============================================================
-- RLS — ACCOUNTS & ACCOUNT_INVITATIONS
--
-- accounts: members read; admins+ update; nobody inserts via
-- client (the signup trigger / redeem RPC own creation).
-- invitations: admins+ full control; everyone else has no
-- visibility. The /api/invitations/[token]/peek endpoint uses the
-- service role to look up by token_hash anonymously.
-- ============================================================
DROP POLICY IF EXISTS accounts_select ON accounts;
DROP POLICY IF EXISTS accounts_update ON accounts;
CREATE POLICY accounts_select ON accounts FOR SELECT
  USING (is_account_member(id));
CREATE POLICY accounts_update ON accounts FOR UPDATE
  USING (is_account_member(id, 'admin'))
  WITH CHECK (is_account_member(id, 'admin'));

DROP POLICY IF EXISTS account_invitations_select ON account_invitations;
DROP POLICY IF EXISTS account_invitations_modify ON account_invitations;
CREATE POLICY account_invitations_select ON account_invitations FOR SELECT
  USING (is_account_member(account_id, 'admin'));
CREATE POLICY account_invitations_modify ON account_invitations FOR ALL
  USING (is_account_member(account_id, 'admin'))
  WITH CHECK (is_account_member(account_id, 'admin'));

-- ============================================================
-- SIGNUP TRIGGER — replace to also create a personal account
--
-- Every new auth.users row now produces:
--   - a fresh `accounts` row owned by them
--   - a `profiles` row linked to that account with role = 'owner'
--
-- The invite-redemption RPC (later PR) will reassign profile.account_id
-- to the inviter's account and delete the orphan personal account if
-- it's still empty.
-- ============================================================
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
DROP FUNCTION IF EXISTS public.handle_new_user();

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_full_name TEXT;
  v_account_id UUID;
BEGIN
  v_full_name := COALESCE(NEW.raw_user_meta_data->>'full_name', '');

  INSERT INTO public.accounts (name, owner_user_id)
  VALUES (COALESCE(NULLIF(v_full_name, ''), NEW.email, 'My account'), NEW.id)
  RETURNING id INTO v_account_id;

  INSERT INTO public.profiles (user_id, full_name, email, account_id, account_role)
  VALUES (NEW.id, v_full_name, NEW.email, v_account_id, 'owner');

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Failed to bootstrap account/profile for user %: %', NEW.id, SQLERRM;
  RETURN NEW;
END;
$$;

ALTER FUNCTION public.handle_new_user() OWNER TO postgres;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();


-- ------------------------------------------------------------
-- MIGRATION: 018_account_member_rpcs.sql
-- ------------------------------------------------------------
-- ============================================================
-- 018_account_member_rpcs.sql — RPCs for member management
--
-- Why RPCs and not direct UPDATEs from the client
--
--   The `profiles_update` RLS policy from migration 017 only
--   allows a user to update their *own* profile row. That is
--   correct for self-service edits (name, avatar) but it would
--   block an admin from changing a teammate's role or moving
--   a removed member to a fresh personal account.
--
--   These three SECURITY DEFINER functions are the supervised
--   escape hatches: they bypass RLS to do exactly the writes the
--   matching API route needs, but every function self-checks the
--   caller's authority via `auth.uid()` first, so the privilege
--   bypass is scoped tightly.
--
-- Error contract
--
--   All functions raise Postgres exceptions with these SQLSTATEs:
--     42501 ("insufficient_privilege") — forbidden
--     22023 ("invalid_parameter_value") — bad input / 400
--   The `toErrorResponse` helper on the API side maps each to
--   the right HTTP status, with the RAISE message surfaced to
--   the caller.
--
-- Idempotent — safe to run multiple times.
-- ============================================================

-- ============================================================
-- set_member_role(p_user_id, p_new_role)
--
-- Admin+ changes another member's role within the caller's
-- account. Cannot promote to / demote from 'owner' (that is the
-- transfer endpoint). Cannot target self.
-- ============================================================
CREATE OR REPLACE FUNCTION public.set_member_role(
  p_user_id UUID,
  p_new_role account_role_enum
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_account_id UUID;
  v_caller_role account_role_enum;
  v_target_account_id UUID;
  v_target_role account_role_enum;
BEGIN
  -- Caller must be authenticated.
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  -- Resolve caller's account + role.
  SELECT account_id, account_role
  INTO v_caller_account_id, v_caller_role
  FROM profiles
  WHERE user_id = auth.uid();

  IF v_caller_account_id IS NULL THEN
    RAISE EXCEPTION 'Caller has no account' USING ERRCODE = '42501';
  END IF;

  -- Caller must be admin+.
  IF v_caller_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'This action requires the admin role or higher'
      USING ERRCODE = '42501';
  END IF;

  -- Can't change own role via this endpoint.
  IF p_user_id = auth.uid() THEN
    RAISE EXCEPTION 'Cannot change your own role'
      USING ERRCODE = '22023';
  END IF;

  -- Resolve target.
  SELECT account_id, account_role
  INTO v_target_account_id, v_target_role
  FROM profiles
  WHERE user_id = p_user_id;

  IF v_target_account_id IS NULL THEN
    RAISE EXCEPTION 'Target user not found' USING ERRCODE = '22023';
  END IF;

  -- Target must be in caller's account.
  IF v_target_account_id <> v_caller_account_id THEN
    RAISE EXCEPTION 'Target user is not a member of your account'
      USING ERRCODE = '42501';
  END IF;

  -- Owner role changes go through transfer_account_ownership.
  IF v_target_role = 'owner' THEN
    RAISE EXCEPTION 'Use transfer_account_ownership to demote an owner'
      USING ERRCODE = '22023';
  END IF;
  IF p_new_role = 'owner' THEN
    RAISE EXCEPTION 'Use transfer_account_ownership to promote to owner'
      USING ERRCODE = '22023';
  END IF;

  UPDATE profiles
  SET account_role = p_new_role
  WHERE user_id = p_user_id;
END;
$$;

ALTER FUNCTION public.set_member_role(UUID, account_role_enum) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.set_member_role(UUID, account_role_enum) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_member_role(UUID, account_role_enum) TO authenticated;

-- ============================================================
-- remove_account_member(p_user_id)
--
-- Admin+ removes another member from the caller's account. The
-- removed user is NOT deleted from auth.users — they keep their
-- login. Instead, a fresh personal account is created on the fly
-- and their profile is reassigned to it as 'owner'. This is the
-- mirror image of the signup trigger: the user effectively
-- "starts over" with an empty account, free to invite their own
-- teammates if they want.
--
-- Cannot target the owner. Cannot target self.
-- ============================================================
CREATE OR REPLACE FUNCTION public.remove_account_member(
  p_user_id UUID
) RETURNS UUID  -- the new personal account id
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_account_id UUID;
  v_caller_role account_role_enum;
  v_target_account_id UUID;
  v_target_role account_role_enum;
  v_target_name TEXT;
  v_target_email TEXT;
  v_new_account_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  SELECT account_id, account_role
  INTO v_caller_account_id, v_caller_role
  FROM profiles
  WHERE user_id = auth.uid();

  IF v_caller_account_id IS NULL THEN
    RAISE EXCEPTION 'Caller has no account' USING ERRCODE = '42501';
  END IF;

  IF v_caller_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'This action requires the admin role or higher'
      USING ERRCODE = '42501';
  END IF;

  IF p_user_id = auth.uid() THEN
    RAISE EXCEPTION 'Cannot remove yourself; transfer ownership or leave the account instead'
      USING ERRCODE = '22023';
  END IF;

  SELECT account_id, account_role, full_name, email
  INTO v_target_account_id, v_target_role, v_target_name, v_target_email
  FROM profiles
  WHERE user_id = p_user_id;

  IF v_target_account_id IS NULL THEN
    RAISE EXCEPTION 'Target user not found' USING ERRCODE = '22023';
  END IF;

  IF v_target_account_id <> v_caller_account_id THEN
    RAISE EXCEPTION 'Target user is not a member of your account'
      USING ERRCODE = '42501';
  END IF;

  IF v_target_role = 'owner' THEN
    RAISE EXCEPTION 'Cannot remove the account owner; transfer ownership first'
      USING ERRCODE = '22023';
  END IF;

  -- Spin up a fresh personal account for the removed user. Mirror
  -- of handle_new_user's logic — keep them whole, just relocated.
  INSERT INTO accounts (name, owner_user_id)
  VALUES (
    COALESCE(NULLIF(v_target_name, ''), v_target_email, 'My account'),
    p_user_id
  )
  RETURNING id INTO v_new_account_id;

  UPDATE profiles
  SET account_id = v_new_account_id,
      account_role = 'owner'
  WHERE user_id = p_user_id;

  RETURN v_new_account_id;
END;
$$;

ALTER FUNCTION public.remove_account_member(UUID) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.remove_account_member(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.remove_account_member(UUID) TO authenticated;

-- ============================================================
-- transfer_account_ownership(p_new_owner_user_id)
--
-- Owner only. Atomically:
--   - demotes the current owner to 'admin'
--   - promotes the target to 'owner'
--   - updates accounts.owner_user_id
--
-- Both writes happen in the same statement-level transaction.
-- ============================================================
CREATE OR REPLACE FUNCTION public.transfer_account_ownership(
  p_new_owner_user_id UUID
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_account_id UUID;
  v_caller_role account_role_enum;
  v_target_account_id UUID;
  v_target_role account_role_enum;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  SELECT account_id, account_role
  INTO v_caller_account_id, v_caller_role
  FROM profiles
  WHERE user_id = auth.uid();

  IF v_caller_account_id IS NULL THEN
    RAISE EXCEPTION 'Caller has no account' USING ERRCODE = '42501';
  END IF;

  IF v_caller_role <> 'owner' THEN
    RAISE EXCEPTION 'Only the account owner can transfer ownership'
      USING ERRCODE = '42501';
  END IF;

  IF p_new_owner_user_id = auth.uid() THEN
    RAISE EXCEPTION 'You are already the owner'
      USING ERRCODE = '22023';
  END IF;

  SELECT account_id, account_role
  INTO v_target_account_id, v_target_role
  FROM profiles
  WHERE user_id = p_new_owner_user_id;

  IF v_target_account_id IS NULL THEN
    RAISE EXCEPTION 'Target user not found' USING ERRCODE = '22023';
  END IF;

  IF v_target_account_id <> v_caller_account_id THEN
    RAISE EXCEPTION 'Target user is not a member of your account'
      USING ERRCODE = '42501';
  END IF;

  -- Demote current owner first so the temporary state where the
  -- account has zero owners is never visible — both writes happen
  -- in the same function transaction.
  UPDATE profiles SET account_role = 'admin'
  WHERE user_id = auth.uid();

  UPDATE profiles SET account_role = 'owner'
  WHERE user_id = p_new_owner_user_id;

  UPDATE accounts SET owner_user_id = p_new_owner_user_id
  WHERE id = v_caller_account_id;
END;
$$;

ALTER FUNCTION public.transfer_account_ownership(UUID) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.transfer_account_ownership(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.transfer_account_ownership(UUID) TO authenticated;


-- ------------------------------------------------------------
-- MIGRATION: 019_invitation_rpcs.sql
-- ------------------------------------------------------------
-- ============================================================
-- 019_invitation_rpcs.sql — peek + redeem invitation RPCs
--
-- The third and last server-side migration in the multi-user
-- accounts series. Both functions are SECURITY DEFINER for the
-- same reason as the member RPCs in 018: the writes they need to
-- do (or, for peek, the reads) cross RLS boundaries that the
-- regular client policies (correctly) deny.
--
-- peek_invitation   — anonymous read. The /join/<token> page
--   calls this to render "You're being invited to <Account> as
--   <Role>" before the visitor signs in. Returns a uniform
--   `{ ok, reason?, account_name?, role?, expires_at? }` JSON
--   so the API route doesn't have to interpret error rows.
--
-- redeem_invitation — authenticated. Atomically moves the caller
--   from their just-created personal account to the inviter's
--   account, cleans up the orphan personal account, and stamps
--   the invitation accepted. Refuses if the caller's current
--   account holds any domain data (to avoid silent data loss).
--
-- Idempotent — safe to run multiple times.
-- ============================================================

-- ============================================================
-- peek_invitation(p_token_hash text)
--
-- Anonymous read by token hash. The plaintext token never
-- reaches the DB; the route handler hashes it first.
--
-- Returns a JSON object with one of two shapes:
--   { "ok": true,  "account_name": "...", "role": "...",
--     "expires_at": "2026-..." }
--   { "ok": false, "reason": "not_found" | "expired" | "used" }
--
-- We could collapse all three failure cases to "not_found" to
-- harden against enumeration, but the join page needs the
-- distinction for UX ("This invite has expired — ask <name>
-- for a new one"). Tokens carry 256 bits of entropy, so the
-- enumeration risk is theoretical; rate-limiting the route on
-- the IP layer adds belt-and-braces.
-- ============================================================
CREATE OR REPLACE FUNCTION public.peek_invitation(
  p_token_hash TEXT
) RETURNS JSON
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inv account_invitations%ROWTYPE;
  v_account_name TEXT;
BEGIN
  SELECT * INTO v_inv
  FROM account_invitations
  WHERE token_hash = p_token_hash;

  IF NOT FOUND THEN
    RETURN json_build_object('ok', false, 'reason', 'not_found');
  END IF;

  IF v_inv.accepted_at IS NOT NULL THEN
    RETURN json_build_object('ok', false, 'reason', 'used');
  END IF;

  IF v_inv.expires_at <= NOW() THEN
    RETURN json_build_object('ok', false, 'reason', 'expired');
  END IF;

  SELECT name INTO v_account_name
  FROM accounts
  WHERE id = v_inv.account_id;

  RETURN json_build_object(
    'ok', true,
    'account_name', v_account_name,
    'role', v_inv.role,
    'expires_at', v_inv.expires_at
  );
END;
$$;

ALTER FUNCTION public.peek_invitation(TEXT) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.peek_invitation(TEXT) FROM PUBLIC;
-- `anon` so the /join/<token> page can call this before the user
-- signs in; `authenticated` so the same page works when already
-- signed in (e.g. existing user clicks a forwarded link).
GRANT EXECUTE ON FUNCTION public.peek_invitation(TEXT) TO anon, authenticated;

-- ============================================================
-- redeem_invitation(p_token_hash text)
--
-- Authenticated. The caller's auth.uid() is used both to scope
-- the move ("which profile am I editing?") and as the safety
-- check ("do you have any data we'd lose?").
--
-- Refusal codes (SQLSTATE):
--   22023 — invite invalid (not_found / used / expired)
--   42501 — caller not authenticated
--   23505 — caller's account has data (would be lost by joining)
--           NOTE: we reuse Postgres's "unique_violation" code here
--           rather than invent a custom SQLSTATE because there's
--           no proper standard SQLSTATE for "conflict"; the route
--           handler maps it to HTTP 409.
--
-- Order of operations
--   1. Lock the invite row (FOR UPDATE) so two concurrent redeems
--      of the same token can't both succeed.
--   2. Read caller's current account_id.
--   3. Verify caller is the sole owner of their current account
--      AND that the account has zero domain rows. (If the caller
--      already joined someone else's account once, their
--      profile.account_id points there, not to a personal account
--      they own — that case fails the "is owner" check and
--      surfaces as 23505.)
--   4. Move profile.account_id + account_role to invite's.
--   5. Mark invitation accepted (token_hash stays, so the same
--      token can't be re-used).
--   6. Delete the old personal account. The ON DELETE CASCADE on
--      `accounts(id) ← profiles.account_id` would normally try to
--      delete the caller's profile too, but step 4 already moved
--      them to the new account, so the cascade is a no-op.
-- ============================================================
CREATE OR REPLACE FUNCTION public.redeem_invitation(
  p_token_hash TEXT
) RETURNS UUID  -- the joined account_id
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_inv account_invitations%ROWTYPE;
  v_old_account_id UUID;
  v_old_account_owner UUID;
  v_has_data BOOLEAN;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_inv
  FROM account_invitations
  WHERE token_hash = p_token_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invitation not found' USING ERRCODE = '22023';
  END IF;
  IF v_inv.accepted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Invitation has already been redeemed'
      USING ERRCODE = '22023';
  END IF;
  IF v_inv.expires_at <= NOW() THEN
    RAISE EXCEPTION 'Invitation has expired' USING ERRCODE = '22023';
  END IF;

  -- Caller's current account + its owner.
  SELECT p.account_id, a.owner_user_id
  INTO v_old_account_id, v_old_account_owner
  FROM profiles p
  JOIN accounts a ON a.id = p.account_id
  WHERE p.user_id = v_caller_id;

  IF v_old_account_id IS NULL THEN
    -- Defensive — every authenticated user has a profile post-017.
    RAISE EXCEPTION 'Caller has no profile' USING ERRCODE = '42501';
  END IF;

  -- Edge case: the inviter sent themselves a link, or the
  -- caller is somehow already in the inviter's account.
  IF v_old_account_id = v_inv.account_id THEN
    RAISE EXCEPTION 'You are already a member of this account'
      USING ERRCODE = '23505';
  END IF;

  -- Safety: the caller must be the SOLE OWNER of their current
  -- account (i.e. their fresh personal account from signup or a
  -- prior removal). Any other state means they're either:
  --   - a member of another shared account (joining a second
  --     would silently orphan their access to the first), or
  --   - the owner of an account with teammates (they'd abandon
  --     their team to join the inviter's).
  -- Either way, the safe answer is "make a different login".
  IF v_old_account_owner <> v_caller_id THEN
    RAISE EXCEPTION 'You are already in a shared account; sign up with a different email to join this one'
      USING ERRCODE = '23505';
  END IF;

  -- Belt: even if they own their account, refuse if it has any
  -- domain data — joining would orphan their contacts, deals,
  -- broadcasts, automations, flows, templates, etc.
  SELECT EXISTS (
    SELECT 1 FROM contacts WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM conversations WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM broadcasts WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM automations WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM flows WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM pipelines WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM message_templates WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM tags WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM custom_fields WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM contact_notes WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM whatsapp_config WHERE account_id = v_old_account_id
    LIMIT 1
  ) INTO v_has_data;

  IF v_has_data THEN
    RAISE EXCEPTION 'Your account already contains data; sign up with a different email to join this one'
      USING ERRCODE = '23505';
  END IF;

  -- Move the profile first so the cascade-on-delete of the old
  -- account doesn't try to nuke this user's profile too.
  UPDATE profiles
  SET account_id = v_inv.account_id,
      account_role = v_inv.role
  WHERE user_id = v_caller_id;

  UPDATE account_invitations
  SET accepted_at = NOW(),
      accepted_by_user_id = v_caller_id
  WHERE id = v_inv.id;

  -- Clean up the orphan personal account. Empty by the checks
  -- above, so this is purely housekeeping — no cascades fire
  -- because no other rows reference it.
  DELETE FROM accounts WHERE id = v_old_account_id;

  RETURN v_inv.account_id;
END;
$$;

ALTER FUNCTION public.redeem_invitation(TEXT) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.redeem_invitation(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.redeem_invitation(TEXT) TO authenticated;


-- ------------------------------------------------------------
-- MIGRATION: 020_account_sharing_followups.sql
-- ------------------------------------------------------------
-- ============================================================
-- 020_account_sharing_followups.sql — review-board fixes for
-- the multi-user accounts series (#167-#177).
--
-- Two concerns this migration addresses:
--
--   1. Engine dispatch indexes — the per-inbound automations and
--      flows lookups now scope by `account_id + trigger_type/status
--      + is_active/status='active'`. The pre-017 partial indexes
--      (`idx_automations_active_trigger`, no flows equivalent) were
--      account-blind. For shared accounts with 100+ teammates each
--      authoring rules, the planner ends up post-filtering by
--      account_id. Composite partial indexes drop the post-filter
--      cost to zero on the hot path.
--
--   2. Flow-media storage scoping — migration 016 created the
--      `flow-media` bucket with per-user RLS policies keyed on
--      `auth.uid() = path[0]`. After the multi-user move, flows
--      are account-scoped but the storage paths remained user-
--      scoped: an agent who left the account would orphan every
--      flow node referencing media they had uploaded. This
--      migration switches the write policies to account-scoped
--      paths (`account-<account_id>/...`) while leaving the
--      legacy `<auth.uid()>/...` paths writable by their original
--      uploader for backward compatibility. The bucket is public,
--      so reads are unchanged.
--
-- Idempotent — safe to run multiple times.
-- ============================================================

-- ============================================================
-- COMPOSITE INDEXES — engine dispatch hot path
-- ============================================================

-- `runAutomationsForTrigger` queries
--   automations WHERE account_id = X AND trigger_type = Y AND is_active = TRUE
-- Migration 006 added a partial index on (trigger_type) WHERE is_active.
-- Composite + partial index lets the planner answer all three predicates
-- from one index lookup. The existing partial index can stay as belt-and-
-- braces for any code path that filters only by trigger_type.
CREATE INDEX IF NOT EXISTS idx_automations_account_active_trigger
  ON automations(account_id, trigger_type)
  WHERE is_active = TRUE;

-- `findEntryFlow` queries
--   flows WHERE account_id = X AND status = 'active'
-- Migration 017 only added `idx_flows_account`; this partial composite
-- is tuned for the engine's lookup and skips archived/draft rows.
CREATE INDEX IF NOT EXISTS idx_flows_account_active
  ON flows(account_id)
  WHERE status = 'active';

-- ============================================================
-- FLOW-MEDIA STORAGE — account-scoped writes
--
-- New path convention: `account-<uuid>/<timestamp>-<base>.<ext>`
-- Legacy path convention: `<uuid>/<timestamp>-<base>.<ext>` (where
-- the uuid is auth.uid() — preserved for back-compat).
--
-- Reads stay public (the bucket is public so Meta can fetch media
-- URLs without credentials). Only the write policies change.
--
-- Drop existing per-user policies and replace with account-aware
-- ones that accept either path convention.
-- ============================================================
DROP POLICY IF EXISTS "Users can upload their own flow media" ON storage.objects;
DROP POLICY IF EXISTS "Users can update their own flow media" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete their own flow media" ON storage.objects;

DROP POLICY IF EXISTS "Members can upload flow media" ON storage.objects;
CREATE POLICY "Members can upload flow media"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'flow-media'
    AND (
      -- New: any account member uploading under their account's folder.
      -- `'account-' || account_id` is how we namespace the folder, so
      -- two accounts that happen to be in the same Supabase project
      -- can never accidentally collide.
      EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = auth.uid()
          AND ('account-' || p.account_id::text) = (storage.foldername(name))[1]
      )
      -- Legacy: the original uploader keeps write access to files they
      -- already uploaded under the pre-020 path convention.
      OR auth.uid()::text = (storage.foldername(name))[1]
    )
  );

DROP POLICY IF EXISTS "Members can update flow media" ON storage.objects;
CREATE POLICY "Members can update flow media"
  ON storage.objects FOR UPDATE
  USING (
    bucket_id = 'flow-media'
    AND (
      EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = auth.uid()
          AND ('account-' || p.account_id::text) = (storage.foldername(name))[1]
      )
      OR auth.uid()::text = (storage.foldername(name))[1]
    )
  );

DROP POLICY IF EXISTS "Members can delete flow media" ON storage.objects;
CREATE POLICY "Members can delete flow media"
  ON storage.objects FOR DELETE
  USING (
    bucket_id = 'flow-media'
    AND (
      EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = auth.uid()
          AND ('account-' || p.account_id::text) = (storage.foldername(name))[1]
      )
      OR auth.uid()::text = (storage.foldername(name))[1]
    )
  );

-- Public read policy from 016 stays as-is; reads cross both path
-- conventions without modification.


-- ------------------------------------------------------------
-- MIGRATION: 021_account_default_currency.sql
-- ------------------------------------------------------------
-- ============================================================
-- 021_account_default_currency
--
-- Make the default deal currency configurable per account.
--
-- Before this, the app hardcoded USD everywhere — deal-value
-- formatters, the new-deal form, and automation-created deals all
-- assumed USD. wacrm is self-hostable and used globally, so a fixed
-- USD default made deal tracking unhelpful for non-US businesses
-- (issue #218).
--
-- We add a single `default_currency` column to `accounts`. New deals
-- and all aggregated totals (pipeline/dashboard) format in this
-- currency; existing deals keep their own saved `deals.currency`.
-- We enforce one currency per account (no FX conversion) — the
-- issue's recommended first pass.
--
-- RLS: no change needed. The existing `accounts_update` policy
-- (017) already restricts writes to admins+, which is exactly who
-- should change an account-wide setting.
-- ============================================================

ALTER TABLE accounts
  ADD COLUMN IF NOT EXISTS default_currency TEXT NOT NULL DEFAULT 'USD';

-- Keep the value an ISO-4217-shaped 3-letter uppercase code without
-- pinning to a fixed enum — forks can use any currency Intl supports.
ALTER TABLE accounts
  DROP CONSTRAINT IF EXISTS accounts_default_currency_format;
ALTER TABLE accounts
  ADD CONSTRAINT accounts_default_currency_format
  CHECK (default_currency ~ '^[A-Z]{3}$');


-- ------------------------------------------------------------
-- MIGRATION: 022_contact_phone_dedup.sql
-- ------------------------------------------------------------
-- ============================================================
-- 022_contact_phone_dedup
--
-- Prevent the same phone number from becoming multiple contacts
-- within one account (issue #212).
--
-- Until now `contacts.phone` had only a non-unique index, phone was
-- stored un-normalized ("+1 555-123-4567" vs "15551234567" are
-- distinct strings), and only the WhatsApp webhook de-duped. Manual
-- create and CSV import inserted freely, fragmenting conversations,
-- deals, and tags across duplicate rows.
--
-- This migration, in order:
--   1. adds a generated `phone_normalized` column (digits-only,
--      mirroring the app's normalizePhone) that can never drift;
--   2. merges existing duplicates into the oldest row, re-pointing
--      all child records first so nothing is lost;
--   3. adds a UNIQUE index on (account_id, phone_normalized) — the
--      authoritative guarantee that covers every write path.
--
-- Idempotent. **No data loss** — duplicate rows are merged, not
-- dropped: child rows (conversations, messages, deals, notes, tags,
-- custom values, broadcast recipients, automation/flow records) are
-- re-pointed to the surviving (oldest) contact before deletion.
-- ============================================================

-- 1) Normalized phone — STORED generated column, kept in lockstep
--    with `phone` by Postgres. Matches normalizePhone()
--    (src/lib/whatsapp/phone-utils.ts): strip every non-digit.
ALTER TABLE contacts
  ADD COLUMN IF NOT EXISTS phone_normalized TEXT
  GENERATED ALWAYS AS (regexp_replace(phone, '\D', '', 'g')) STORED;

-- 2) One-time (re-runnable) merge of existing duplicates.
--    SECURITY DEFINER so it can re-point rows across tables
--    regardless of the caller's RLS; it only ever collapses exact
--    normalized duplicates within the same account.
CREATE OR REPLACE FUNCTION public.merge_duplicate_contacts()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_group   RECORD;
  v_survivor UUID;
  v_losers   UUID[];
  v_merged   INTEGER := 0;
BEGIN
  FOR v_group IN
    SELECT account_id,
           phone_normalized,
           array_agg(id ORDER BY created_at ASC, id ASC) AS ids
    FROM contacts
    WHERE phone_normalized <> ''
    GROUP BY account_id, phone_normalized
    HAVING count(*) > 1
  LOOP
    v_survivor := v_group.ids[1];
    v_losers   := v_group.ids[2:array_length(v_group.ids, 1)];

    -- Plain re-point: these tables have no contact-scoped unique
    -- constraint. `conversations` is ON DELETE CASCADE, so this
    -- re-point is what saves its rows (and their messages) from
    -- being deleted with the loser contact.
    UPDATE conversations                 SET contact_id = v_survivor WHERE contact_id = ANY(v_losers);
    UPDATE contact_notes                 SET contact_id = v_survivor WHERE contact_id = ANY(v_losers);
    UPDATE deals                         SET contact_id = v_survivor WHERE contact_id = ANY(v_losers);
    UPDATE broadcast_recipients          SET contact_id = v_survivor WHERE contact_id = ANY(v_losers);
    UPDATE automation_logs               SET contact_id = v_survivor WHERE contact_id = ANY(v_losers);
    UPDATE automation_pending_executions SET contact_id = v_survivor WHERE contact_id = ANY(v_losers);

    -- Conflict-guarded re-point for UNIQUE(contact_id, tag_id):
    -- move only tags the survivor doesn't already have, drop the rest.
    UPDATE contact_tags ct SET contact_id = v_survivor
      WHERE ct.contact_id = ANY(v_losers)
        AND NOT EXISTS (
          SELECT 1 FROM contact_tags s
          WHERE s.contact_id = v_survivor AND s.tag_id = ct.tag_id
        );
    DELETE FROM contact_tags WHERE contact_id = ANY(v_losers);

    -- Same guard for UNIQUE(contact_id, custom_field_id). Survivor's
    -- own value wins on conflict.
    UPDATE contact_custom_values cv SET contact_id = v_survivor
      WHERE cv.contact_id = ANY(v_losers)
        AND NOT EXISTS (
          SELECT 1 FROM contact_custom_values s
          WHERE s.contact_id = v_survivor AND s.custom_field_id = cv.custom_field_id
        );
    DELETE FROM contact_custom_values WHERE contact_id = ANY(v_losers);

    -- flow_runs has a partial UNIQUE on active runs per contact.
    -- Re-point only NON-active runs (exempt from the partial index)
    -- to preserve history; any active loser run is left to be
    -- NULLed by its FK's ON DELETE SET NULL when the loser is
    -- removed below — avoids colliding with the survivor's active run.
    UPDATE flow_runs SET contact_id = v_survivor
      WHERE contact_id = ANY(v_losers) AND status <> 'active';

    DELETE FROM contacts WHERE id = ANY(v_losers);

    v_merged := v_merged + COALESCE(array_length(v_losers, 1), 0);
  END LOOP;

  RETURN v_merged;
END;
$$;

ALTER FUNCTION public.merge_duplicate_contacts() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.merge_duplicate_contacts() FROM PUBLIC;

-- Collapse whatever duplicates exist right now.
SELECT public.merge_duplicate_contacts();

-- 3) Authoritative guarantee. Partial index defends against any
--    empty normalized value (phone is NOT NULL, but belt-and-braces).
CREATE UNIQUE INDEX IF NOT EXISTS idx_contacts_account_phone_normalized
  ON contacts (account_id, phone_normalized)
  WHERE phone_normalized <> '';


-- ------------------------------------------------------------
-- MIGRATION: 023_chat_media.sql
-- ------------------------------------------------------------
-- ============================================================
-- 023_chat_media.sql
--
-- Adds the `chat-media` Supabase Storage bucket used when an agent
-- sends a photo / video / document / voice note from the inbox
-- composer (issue #213). Today media can only be RECEIVED from
-- customers or sent via the Flows `send_media` node — never typed
-- and sent live in a 1:1 thread.
--
-- Mirrors the `flow-media` bucket (migration 016) and its
-- account-scoped storage RLS (migration 020), with two differences:
--
--   1. A separate bucket so chat attachments and flow-builder media
--      stay conceptually distinct (and so a future per-bucket size /
--      retention policy can diverge without touching flows).
--
--   2. The allowed MIME list adds the audio types Meta accepts for
--      outbound voice notes — audio/ogg (Opus), audio/mpeg, audio/aac,
--      audio/mp4, audio/amr. Browser recordings (WebM/Opus) are
--      transcoded to audio/ogg BEFORE upload, so WebM never lands
--      here and isn't allow-listed.
--
-- Path convention (same as flow-media post-020):
--   chat-media/account-<account_id>/<timestamp>-<basename>.<ext>
-- The bucket is public so Meta can fetch the URL without auth; writes
-- are scoped to account members via the path's first segment.
--
-- Size limit 16 MB — Meta's tightest universal cap (video). Documents
-- can technically be 100 MB on Meta, but we hold the universal cap to
-- match flow-media and keep one limit to reason about.
--
-- Idempotent — safe to re-run.
-- ============================================================

-- ============================================================
-- 1. chat-media storage bucket
-- ============================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'chat-media',
  'chat-media',
  TRUE,
  16777216, -- 16 MB (Meta video cap; documents/images/audio fit under this)
  ARRAY[
    -- Images
    'image/png', 'image/jpeg', 'image/webp',
    -- Videos
    'video/mp4', 'video/3gpp',
    -- Documents
    'application/pdf',
    'application/vnd.ms-powerpoint',
    'application/msword',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/plain',
    -- Audio (voice notes) — only Meta-accepted outbound types. Browser
    -- WebM/Opus is transcoded to audio/ogg before upload.
    'audio/ogg',
    'audio/mpeg',
    'audio/aac',
    'audio/mp4',
    'audio/amr'
  ]
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- ============================================================
-- 2. Storage RLS — account-scoped writes, public reads
--
-- Same predicate shape as migration 020's flow-media policies:
-- writes are allowed when the path's first segment is
-- `account-<account_id>` for an account the caller belongs to.
-- Reads are public (the bucket is public so Meta can fetch links).
--
-- Drop-then-create (Postgres has no CREATE POLICY IF NOT EXISTS).
-- ============================================================
DROP POLICY IF EXISTS "Chat media is publicly readable" ON storage.objects;
CREATE POLICY "Chat media is publicly readable"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'chat-media');

DROP POLICY IF EXISTS "Members can upload chat media" ON storage.objects;
CREATE POLICY "Members can upload chat media"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'chat-media'
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid()
        AND ('account-' || p.account_id::text) = (storage.foldername(name))[1]
    )
  );

DROP POLICY IF EXISTS "Members can update chat media" ON storage.objects;
CREATE POLICY "Members can update chat media"
  ON storage.objects FOR UPDATE
  USING (
    bucket_id = 'chat-media'
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid()
        AND ('account-' || p.account_id::text) = (storage.foldername(name))[1]
    )
  );

DROP POLICY IF EXISTS "Members can delete chat media" ON storage.objects;
CREATE POLICY "Members can delete chat media"
  ON storage.objects FOR DELETE
  USING (
    bucket_id = 'chat-media'
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid()
        AND ('account-' || p.account_id::text) = (storage.foldername(name))[1]
    )
  );


-- ------------------------------------------------------------
-- MIGRATION: 024_member_presence.sql
-- ------------------------------------------------------------
-- ============================================================
-- 024_member_presence.sql — team member presence (online / away)
--
-- Adds a lightweight presence layer so the Team members roster (and
-- the inbox Assign dropdown) can show who is actively using the
-- dashboard, idle, or gone. Implements wacrm#269.
--
-- Design
--
--   The active client heartbeats its own row through the
--   `touch_presence` RPC roughly every 30s, storing only 'online'
--   or 'away'. "Offline" is NOT stored — viewers derive it from
--   staleness (`now() - last_seen_at` beyond a threshold), so a
--   closed tab / logout resolves to offline automatically without
--   relying on an unreliable unload write.
--
--   A dedicated table keeps the high-write heartbeat off the
--   otherwise-stable `profiles` row and scopes Realtime cleanly.
--
-- Visibility
--
--   Any account member can read presence for their account — the
--   same visibility as the read-only roster (`is_account_member`).
--   Writes go ONLY through the SECURITY DEFINER RPC, which derives
--   the account from the caller's profile (never client-supplied).
--
-- Idempotent — safe to run multiple times.
-- ============================================================

-- ---- table -------------------------------------------------
CREATE TABLE IF NOT EXISTS member_presence (
  user_id      UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  account_id   UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  status       TEXT NOT NULL DEFAULT 'online' CHECK (status IN ('online', 'away')),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS member_presence_account_idx
  ON member_presence(account_id);

-- ---- RLS ---------------------------------------------------
ALTER TABLE member_presence ENABLE ROW LEVEL SECURITY;

-- Account members may read every presence row for their account.
-- No client INSERT/UPDATE/DELETE policy exists: all writes flow
-- through touch_presence() below.
DROP POLICY IF EXISTS member_presence_select ON member_presence;
CREATE POLICY member_presence_select ON member_presence FOR SELECT
  USING (is_account_member(account_id));

-- ---- heartbeat RPC -----------------------------------------
-- Upserts the caller's presence row. SECURITY DEFINER so it can
-- write despite the absence of a client write policy; the account
-- is resolved from the caller's own profile, so a client can never
-- spoof which account it appears in.
CREATE OR REPLACE FUNCTION public.touch_presence(
  p_status TEXT DEFAULT 'online'
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_account_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  IF p_status NOT IN ('online', 'away') THEN
    RAISE EXCEPTION 'Invalid presence status: %', p_status
      USING ERRCODE = '22023';
  END IF;

  SELECT account_id INTO v_account_id
  FROM profiles
  WHERE user_id = auth.uid();

  IF v_account_id IS NULL THEN
    RAISE EXCEPTION 'No account for caller' USING ERRCODE = '22023';
  END IF;

  INSERT INTO member_presence (user_id, account_id, status, last_seen_at)
  VALUES (auth.uid(), v_account_id, p_status, now())
  ON CONFLICT (user_id) DO UPDATE
    SET status       = excluded.status,
        last_seen_at = now(),
        account_id   = excluded.account_id;
END;
$$;

-- ---- realtime ----------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'member_presence'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE member_presence;
  END IF;
END $$;


-- ------------------------------------------------------------
-- MIGRATION: 025_filter_contacts_by_tags.sql
-- ------------------------------------------------------------
-- ============================================================
-- 025_filter_contacts_by_tags.sql — server-side tag filter
--
-- Why an RPC
--
--   The Contacts page filters by tag by resolving the selected
--   tags to contact ids and paging the result. Doing that on the
--   client (SELECT contact_id FROM contact_tags WHERE tag_id IN …,
--   then .in('id', ids) on contacts) hits two PostgREST limits for
--   accounts where a tag covers many contacts:
--     - the unbounded contact_tags select is silently capped
--       (~1000 rows), dropping contacts from the filter, and
--     - the follow-up .in('id', ids) pushes every matching id into
--       one IN-clause (the ~1000-value cap the broadcast sender
--       already pages around) and bloats the request URL.
--
--   Both break the total count and pagination. This function does
--   the join, de-duplication (OR across tags), ordering, windowed
--   total count, and LIMIT/OFFSET in one query so the result is
--   always complete and correctly counted.
--
-- Security
--
--   SECURITY INVOKER (the default): the function runs as the
--   caller, so the existing RLS on `contacts` and `contact_tags`
--   (account membership, migration 017) scopes the result to the
--   caller's account. No privilege bypass — unlike the SECURITY
--   DEFINER member RPCs in 018/019.
--
-- Idempotent — safe to run multiple times.
-- ============================================================

CREATE OR REPLACE FUNCTION public.filter_contacts_by_tags(
  p_tag_ids UUID[],
  p_search TEXT DEFAULT NULL,
  p_limit INT DEFAULT 25,
  p_offset INT DEFAULT 0
)
RETURNS TABLE (contact contacts, total_count BIGINT)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  WITH matched AS (
    -- Distinct contacts having ANY of the selected tags (OR),
    -- narrowed by the same name/phone/email search as the list.
    SELECT DISTINCT c.id, c.created_at
    FROM contacts c
    JOIN contact_tags ct ON ct.contact_id = c.id
    WHERE ct.tag_id = ANY(p_tag_ids)
      AND (
        p_search IS NULL
        OR c.name ILIKE '%' || p_search || '%'
        OR c.phone ILIKE '%' || p_search || '%'
        OR c.email ILIKE '%' || p_search || '%'
      )
  ),
  page AS (
    -- count(*) OVER() is evaluated before LIMIT, so it is the full
    -- match total regardless of the page being returned.
    SELECT id, count(*) OVER() AS total_count
    FROM matched
    ORDER BY created_at DESC, id
    LIMIT p_limit OFFSET p_offset
  )
  SELECT c AS contact, page.total_count
  FROM page
  JOIN contacts c ON c.id = page.id
  ORDER BY c.created_at DESC, c.id;
$$;

ALTER FUNCTION public.filter_contacts_by_tags(UUID[], TEXT, INT, INT) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.filter_contacts_by_tags(UUID[], TEXT, INT, INT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.filter_contacts_by_tags(UUID[], TEXT, INT, INT) TO authenticated;


-- ------------------------------------------------------------
-- MIGRATION: 026_api_keys.sql
-- ------------------------------------------------------------
-- ============================================================
-- 026_api_keys.sql — Public API credentials (groundwork)
--
-- Adds the `api_keys` table backing the public REST API
-- (`/api/v1/*`). A key authenticates a *machine* caller (a script,
-- an n8n/Zapier-style automation, a cron) against one account, the
-- same way the cookie session authenticates a *human* in the
-- dashboard.
--
-- Design notes
--   - Account-scoped, never user-scoped. A key belongs to the
--     account; `created_by` only records who minted it (audit), and
--     is ON DELETE SET NULL so removing a teammate doesn't cascade-
--     delete the keys their automations still depend on.
--   - We store only the SHA-256 *hash* of the key, never plaintext.
--     A leaked DB snapshot (backup, log, support export) therefore
--     can't be replayed against the API — the caller would need the
--     original key, which is returned exactly once at creation. Same
--     pattern as `account_invitations.token_hash` (migration 017/019).
--   - `key_prefix` is a short, non-secret display string
--     (`wacrm_live_a1b2c3d4`) so the dashboard can show "which key
--     is this" in a list without ever resurfacing the secret.
--   - Authorization is by `scopes[]` (scopes-only model), resolved
--     in the application layer (`src/lib/api-keys/scopes.ts`). The
--     DB doesn't constrain the scope vocabulary — a future scope is
--     a code change, not a migration.
--
-- RLS
--   `api_keys` is a settings-class table: any member may *read* the
--   roster of keys for their account; only admin+ may create/revoke
--   (mirrors the `tags` / `custom_fields` policies in 017). The
--   public-API auth path itself reads keys with the service-role
--   client (RLS-bypassing) because an API caller has no Supabase
--   session and therefore no `auth.uid()` for a policy to match.
--
-- Idempotent — safe to run multiple times. Table uses IF NOT
-- EXISTS; policies are dropped before recreate (Postgres has no
-- CREATE POLICY IF NOT EXISTS).
-- ============================================================

CREATE TABLE IF NOT EXISTS api_keys (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id   uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_by   uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  name         text NOT NULL,
  key_prefix   text NOT NULL,             -- display only, e.g. "wacrm_live_a1b2c3d4"
  key_hash     text NOT NULL UNIQUE,      -- SHA-256 hex of the full plaintext key
  scopes       text[] NOT NULL DEFAULT '{}',
  last_used_at timestamptz,
  expires_at   timestamptz,               -- NULL = never expires
  revoked_at   timestamptz,               -- NULL = active
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- account_id: every "list this account's keys" query filters on it.
CREATE INDEX IF NOT EXISTS api_keys_account_id_idx ON api_keys (account_id);
-- key_hash: the hot path is the per-request auth lookup by hash. The
-- UNIQUE constraint already creates an index, but spell it out so the
-- intent (this is the lookup key) is documented and survives a future
-- drop of the UNIQUE constraint.
CREATE INDEX IF NOT EXISTS api_keys_key_hash_idx ON api_keys (key_hash);

ALTER TABLE api_keys ENABLE ROW LEVEL SECURITY;

-- SELECT: any member of the account (viewer+) can see the roster.
-- key_hash is in the table but the dashboard never selects it.
DROP POLICY IF EXISTS api_keys_select ON api_keys;
CREATE POLICY api_keys_select ON api_keys FOR SELECT
  USING (is_account_member(account_id));

-- INSERT / UPDATE / DELETE: admin+ only (settings-class). Revoking a
-- key is an UPDATE that sets `revoked_at`; we keep DELETE available
-- too for operators who'd rather hard-delete.
DROP POLICY IF EXISTS api_keys_insert ON api_keys;
CREATE POLICY api_keys_insert ON api_keys FOR INSERT
  WITH CHECK (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS api_keys_update ON api_keys;
CREATE POLICY api_keys_update ON api_keys FOR UPDATE
  USING (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS api_keys_delete ON api_keys;
CREATE POLICY api_keys_delete ON api_keys FOR DELETE
  USING (is_account_member(account_id, 'admin'));


-- ------------------------------------------------------------
-- MIGRATION: 027_notifications.sql
-- ------------------------------------------------------------
-- ============================================================
-- NOTIFICATIONS
-- ============================================================
CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  -- Recipient — the agent this notification is for.
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type TEXT NOT NULL DEFAULT 'conversation_assigned'
    CHECK (type IN ('conversation_assigned')),
  conversation_id UUID REFERENCES conversations(id) ON DELETE CASCADE,
  contact_id UUID REFERENCES contacts(id) ON DELETE SET NULL,
  -- Who triggered the notification. NULL means an automation / the
  -- system did it rather than a signed-in teammate.
  actor_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  body TEXT,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_created
  ON notifications(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
  ON notifications(user_id)
  WHERE read_at IS NULL;

-- Full replica identity so realtime UPDATE payloads include old column
-- values. Without this, payload.old only carries the primary key, which
-- makes it impossible to derive whether a row was unread before the update.
ALTER TABLE notifications REPLICA IDENTITY FULL;

ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;

-- Recipients can read and mark their own notifications as read.
-- No client INSERT/DELETE policy — rows are created exclusively by
-- the SECURITY DEFINER trigger function below.
DROP POLICY IF EXISTS notifications_select ON notifications;
DROP POLICY IF EXISTS notifications_update ON notifications;
CREATE POLICY notifications_select ON notifications FOR SELECT
  USING (auth.uid() = user_id);
-- Only read_at updates are meaningful from the client; restrict via a
-- column-level security policy so other fields cannot be rewritten.
CREATE POLICY notifications_update ON notifications FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Restrict to read_at column only at the column-privilege level so
-- clients cannot overwrite title, body, or other immutable fields.
REVOKE UPDATE ON notifications FROM authenticated;
GRANT UPDATE (read_at) ON notifications TO authenticated;

-- ============================================================
-- TRIGGER — notify on conversation assignment
-- ============================================================
CREATE OR REPLACE FUNCTION notify_conversation_assigned()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_contact_name TEXT;
  v_actor_name TEXT;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.assigned_agent_id IS NULL THEN
      RETURN NEW;
    END IF;
  ELSE
    IF NEW.assigned_agent_id IS NULL
       OR NEW.assigned_agent_id IS NOT DISTINCT FROM OLD.assigned_agent_id THEN
      RETURN NEW;
    END IF;
  END IF;

  -- Skip self-assignment — nothing to notify the agent about.
  IF auth.uid() IS NOT NULL AND auth.uid() = NEW.assigned_agent_id THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(NULLIF(name, ''), phone) INTO v_contact_name
  FROM contacts WHERE id = NEW.contact_id;

  IF auth.uid() IS NOT NULL THEN
    SELECT full_name INTO v_actor_name
    FROM profiles WHERE user_id = auth.uid();
  END IF;

  INSERT INTO notifications (
    account_id, user_id, type, conversation_id, contact_id,
    actor_user_id, title, body
  ) VALUES (
    NEW.account_id,
    NEW.assigned_agent_id,
    'conversation_assigned',
    NEW.id,
    NEW.contact_id,
    auth.uid(),
    'Nova conversa atribuída',
    'Uma conversa com ' || COALESCE(v_contact_name, 'um contato') || ' foi atribuída a você'
  );

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- Never let a notification failure block the assignment itself.
  RAISE WARNING 'Failed to create assignment notification for conversation %: %', NEW.id, SQLERRM;
  RETURN NEW;
END;
$$;

ALTER FUNCTION notify_conversation_assigned() OWNER TO postgres;

DROP TRIGGER IF EXISTS on_conversation_assigned ON conversations;
CREATE TRIGGER on_conversation_assigned
  AFTER INSERT OR UPDATE OF assigned_agent_id ON conversations
  FOR EACH ROW EXECUTE FUNCTION notify_conversation_assigned();

-- ============================================================
-- ENABLE REALTIME
-- ============================================================
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'notifications'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE notifications;
  END IF;
END $$;


-- ------------------------------------------------------------
-- MIGRATION: 028_webhook_endpoints.sql
-- ------------------------------------------------------------
-- ============================================================
-- 028_webhook_endpoints.sql — Outbound event webhooks (public API)
--
-- Lets an account register HTTPS endpoints that wacrm POSTs to when
-- something happens (an inbound message arrives, a delivery status
-- changes, a conversation is created). This is the "react to inbound"
-- half of the public API (#245): instead of polling
-- `GET /api/v1/conversations`, an automation subscribes once and is
-- pushed the events it cares about.
--
-- Design notes
--   - Account-scoped, never user-scoped (same as `api_keys`).
--     `created_by` records who registered it (audit); ON DELETE SET
--     NULL so removing a teammate doesn't drop their integration's
--     endpoint.
--   - `secret` is the HMAC signing key. UNLIKE `api_keys` (where we
--     store only a hash because the key is a bearer credential the
--     *client* presents), here *we* sign each outgoing payload with
--     the secret and the receiver verifies it — so we need the
--     plaintext at delivery time. We store it AES-256-GCM-encrypted
--     at rest (same `encrypt()`/`decrypt()` as `whatsapp_config.
--     access_token`), and return the plaintext to the creator exactly
--     once so they can configure their verifier.
--   - `events[]` is the subscription filter (free text[], validated
--     in the app layer against `src/lib/webhooks/events.ts` — a new
--     event type is a code change, not a migration, mirroring scopes).
--   - `failure_count` counts *consecutive* delivery failures; the
--     deliverer auto-sets `is_active = false` once it crosses a
--     threshold so a permanently-dead endpoint stops being retried.
--     A successful delivery resets it to 0.
--
-- RLS
--   Settings-class, mirroring `api_keys`: any member may read the
--   roster; only admin+ may create/update/delete. The delivery path
--   and the public-API management routes both use the service-role
--   client (an API caller has no `auth.uid()`), so RLS is the guard
--   for any dashboard UI that reads the table directly.
--
-- Idempotent — safe to run multiple times.
-- ============================================================

CREATE TABLE IF NOT EXISTS webhook_endpoints (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id       uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_by       uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  url              text NOT NULL,             -- HTTPS endpoint we POST to
  secret           text NOT NULL,             -- AES-256-GCM-encrypted HMAC signing secret
  events           text[] NOT NULL DEFAULT '{}',
  is_active        boolean NOT NULL DEFAULT true,
  last_delivery_at timestamptz,               -- last successful delivery
  failure_count    integer NOT NULL DEFAULT 0, -- consecutive failures; reset to 0 on success
  created_at       timestamptz NOT NULL DEFAULT now()
);

-- Every delivery + management query filters by account_id.
CREATE INDEX IF NOT EXISTS webhook_endpoints_account_id_idx
  ON webhook_endpoints (account_id);

ALTER TABLE webhook_endpoints ENABLE ROW LEVEL SECURITY;

-- SELECT: any member of the account (viewer+) can see the roster.
DROP POLICY IF EXISTS webhook_endpoints_select ON webhook_endpoints;
CREATE POLICY webhook_endpoints_select ON webhook_endpoints FOR SELECT
  USING (is_account_member(account_id));

-- INSERT / UPDATE / DELETE: admin+ only (settings-class).
DROP POLICY IF EXISTS webhook_endpoints_insert ON webhook_endpoints;
CREATE POLICY webhook_endpoints_insert ON webhook_endpoints FOR INSERT
  WITH CHECK (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS webhook_endpoints_update ON webhook_endpoints;
CREATE POLICY webhook_endpoints_update ON webhook_endpoints FOR UPDATE
  USING (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS webhook_endpoints_delete ON webhook_endpoints;
CREATE POLICY webhook_endpoints_delete ON webhook_endpoints FOR DELETE
  USING (is_account_member(account_id, 'admin'));

-- ============================================================
-- Atomic consecutive-failure counter.
--
-- The deliverer records failures through this function rather than a
-- read-modify-write: two deliveries to the same endpoint can run
-- concurrently (e.g. conversation.created + message.received for one
-- inbound message), and a client-side `count = count + 1` would lose
-- increments, so a dead endpoint might never reach the auto-disable
-- threshold. The `+ 1` and the disable decision happen in one UPDATE.
-- Only ever disables (never re-enables) — re-enabling is an explicit
-- PATCH by an admin, which resets the counter.
-- ============================================================
CREATE OR REPLACE FUNCTION public.record_webhook_failure(
  endpoint_id uuid,
  max_failures int
)
RETURNS void AS $$
  UPDATE webhook_endpoints
  SET failure_count = failure_count + 1,
      is_active = CASE
        WHEN failure_count + 1 >= max_failures THEN false
        ELSE is_active
      END
  WHERE id = endpoint_id;
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public;


-- ------------------------------------------------------------
-- MIGRATION: 029_ai_reply.sql
-- ------------------------------------------------------------
-- ============================================================
-- 029_ai_reply.sql — AI reply assistant (bring-your-own-key)
--
-- Adds the account-level config for the AI reply assistant plus the
-- two per-conversation columns the auto-reply bot needs to stay
-- bounded.
--
-- Design notes
--   - `ai_configs` is account-scoped and UNIQUE(account_id) — one AI
--     setup per workspace, exactly like `whatsapp_config`. Teammates
--     inside an account share it.
--   - `api_key` is the caller's own OpenAI / Anthropic key. We call
--     the provider *with* it on every draft/auto-reply, so we need the
--     plaintext at call time — stored AES-256-GCM-encrypted at rest
--     (same `encrypt()`/`decrypt()` as `whatsapp_config.access_token`
--     and `webhook_endpoints.secret`) and never returned to the client
--     after save (the settings UI shows a masked placeholder).
--   - `created_by` records who saved it (audit); ON DELETE SET NULL so
--     removing a teammate doesn't drop the workspace's AI config.
--   - `is_active` is the master switch (draft + auto-reply both off
--     when false). `auto_reply_enabled` gates only the inbound bot;
--     `auto_reply_max_per_conversation` caps how many times the bot
--     will answer one thread before going quiet (prevents runaway
--     loops / bill blowout on a chatty customer).
--
--   - `conversations.ai_autoreply_disabled` — set true when the model
--     signals a human handoff, or when someone turns the bot off for
--     that one thread. Sticky: once a conversation is handed off it
--     stays off until explicitly re-enabled.
--   - `conversations.ai_reply_count` — running count of bot auto-
--     replies in the thread, checked against
--     `auto_reply_max_per_conversation`.
--
-- RLS
--   Settings-class, mirroring `whatsapp_config` / `webhook_endpoints`:
--   any member (viewer+) may read the config — the inbox draft button
--   needs to know whether AI is on — but only admin+ may create /
--   update / delete it. The auto-reply path runs under the service-role
--   client (a webhook has no `auth.uid()`), so RLS guards dashboard
--   reads, not the engine.
--
-- Idempotent — safe to run multiple times.
-- ============================================================

CREATE TABLE IF NOT EXISTS ai_configs (
  id                                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id                        uuid NOT NULL UNIQUE REFERENCES accounts(id) ON DELETE CASCADE,
  created_by                        uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  provider                          text NOT NULL CHECK (provider IN ('openai', 'anthropic')),
  model                             text NOT NULL,
  api_key                           text NOT NULL,            -- AES-256-GCM-encrypted BYO provider key
  system_prompt                     text,                     -- business context / persona / tone
  is_active                         boolean NOT NULL DEFAULT false,
  auto_reply_enabled                boolean NOT NULL DEFAULT false,
  auto_reply_max_per_conversation   integer NOT NULL DEFAULT 3
                                      CHECK (auto_reply_max_per_conversation BETWEEN 1 AND 20),
  created_at                        timestamptz NOT NULL DEFAULT now(),
  updated_at                        timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE ai_configs ENABLE ROW LEVEL SECURITY;

-- SELECT: any member of the account (viewer+) can see the config so
-- the inbox knows whether the "Draft with AI" affordance is live.
DROP POLICY IF EXISTS ai_configs_select ON ai_configs;
CREATE POLICY ai_configs_select ON ai_configs FOR SELECT
  USING (is_account_member(account_id));

-- INSERT / UPDATE / DELETE: admin+ only (settings-class).
DROP POLICY IF EXISTS ai_configs_insert ON ai_configs;
CREATE POLICY ai_configs_insert ON ai_configs FOR INSERT
  WITH CHECK (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS ai_configs_update ON ai_configs;
CREATE POLICY ai_configs_update ON ai_configs FOR UPDATE
  USING (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS ai_configs_delete ON ai_configs;
CREATE POLICY ai_configs_delete ON ai_configs FOR DELETE
  USING (is_account_member(account_id, 'admin'));

-- Keep updated_at fresh on every write.
CREATE OR REPLACE FUNCTION public.update_ai_configs_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS ai_configs_updated_at ON ai_configs;
CREATE TRIGGER ai_configs_updated_at
  BEFORE UPDATE ON ai_configs
  FOR EACH ROW
  EXECUTE FUNCTION public.update_ai_configs_updated_at();

-- ============================================================
-- Per-conversation auto-reply control.
-- ============================================================
ALTER TABLE conversations
  ADD COLUMN IF NOT EXISTS ai_autoreply_disabled boolean NOT NULL DEFAULT false;

ALTER TABLE conversations
  ADD COLUMN IF NOT EXISTS ai_reply_count integer NOT NULL DEFAULT 0;

-- ============================================================
-- Atomic auto-reply slot claim.
--
-- The bot claims a reply slot through this function rather than a
-- read-then-write from the app: two inbound messages on one
-- conversation can be processed concurrently, and a client-side
-- "read count, check < cap, then increment" would let both pass the
-- check and overshoot the per-conversation cap. Here the cap check and
-- the `+ 1` happen in a single UPDATE, so exactly `max_replies` slots
-- can ever be claimed. Returns true when a slot was claimed (the caller
-- may send), false when the cap is already reached (skip).
-- ============================================================
CREATE OR REPLACE FUNCTION public.claim_ai_reply_slot(
  conversation_id uuid,
  max_replies integer
)
RETURNS boolean AS $$
  WITH claimed AS (
    UPDATE conversations
    SET ai_reply_count = ai_reply_count + 1
    WHERE id = conversation_id
      AND ai_reply_count < max_replies
    RETURNING 1
  )
  SELECT EXISTS (SELECT 1 FROM claimed);
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public;

-- The auto-reply bot claims slots under the service-role client (the
-- inbound webhook has no auth.uid()), so it needs EXECUTE. SECURITY
-- DEFINER alone is not enough — it sets the privileges the function runs
-- *with*, not who may call it. Without this grant the RPC fails with
-- permission-denied on instances where the default PUBLIC execute
-- privilege has been revoked (hardened / self-hosted Supabase), and the
-- bot silently never replies. Only the service role claims slots, so we
-- grant to it alone (mirrors 007 / 012). See migration 031 / issue #345.
GRANT EXECUTE ON FUNCTION public.claim_ai_reply_slot(uuid, integer) TO service_role;


-- ------------------------------------------------------------
-- MIGRATION: 030_ai_knowledge.sql
-- ------------------------------------------------------------
-- ============================================================
-- 030_ai_knowledge.sql — AI knowledge base (RAG grounding)
--
-- Gives the AI assistant (migration 029) an account-owned knowledge
-- base — FAQ / policy / product text — that it retrieves into every
-- draft and auto-reply, so it can answer business-specific questions
-- instead of handing off.
--
-- Hybrid retrieval:
--   - Lexical: a generated `fts` tsvector on each chunk, ranked with
--     ts_rank. Works for every account with no extra credentials.
--   - Semantic: an optional pgvector `embedding` per chunk (OpenAI
--     text-embedding-3-small, 1536 dims), populated only when the
--     account configures an embeddings key. Anthropic-only accounts
--     (Anthropic has no embeddings API) keep the lexical path with
--     zero extra setup.
--
-- pgvector: `CREATE EXTENSION IF NOT EXISTS vector` works on a stock
-- Postgres. On hosted Supabase the extension usually lives in the
-- `extensions` schema — if your project pins that, run
-- `create extension if not exists vector with schema extensions;`
-- once, then this file is a no-op for the extension.
--
-- RLS: settings-class, mirroring `ai_configs` / `whatsapp_config` —
-- any member may read the knowledge base; only admin+ may change it.
-- The retrieval RPCs and the ingest path run under the service-role
-- client (the auto-reply bot has no auth.uid()), so RLS guards
-- dashboard reads.
--
-- Idempotent — safe to run multiple times.
-- ============================================================

CREATE EXTENSION IF NOT EXISTS vector;

-- Optional embeddings key (OpenAI-compatible). When set, the KB is
-- embedded and semantic search turns on. Stored AES-256-GCM-encrypted,
-- same as ai_configs.api_key.
ALTER TABLE ai_configs
  ADD COLUMN IF NOT EXISTS embeddings_api_key text;

-- ============================================================
-- Documents — one row per KB entry the user pastes (title + body).
-- ============================================================
CREATE TABLE IF NOT EXISTS ai_knowledge_documents (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id  uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_by  uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  title       text NOT NULL,
  content     text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ai_knowledge_documents_account_id_idx
  ON ai_knowledge_documents (account_id);

ALTER TABLE ai_knowledge_documents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ai_knowledge_documents_select ON ai_knowledge_documents;
CREATE POLICY ai_knowledge_documents_select ON ai_knowledge_documents FOR SELECT
  USING (is_account_member(account_id));

DROP POLICY IF EXISTS ai_knowledge_documents_insert ON ai_knowledge_documents;
CREATE POLICY ai_knowledge_documents_insert ON ai_knowledge_documents FOR INSERT
  WITH CHECK (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS ai_knowledge_documents_update ON ai_knowledge_documents;
CREATE POLICY ai_knowledge_documents_update ON ai_knowledge_documents FOR UPDATE
  USING (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS ai_knowledge_documents_delete ON ai_knowledge_documents;
CREATE POLICY ai_knowledge_documents_delete ON ai_knowledge_documents FOR DELETE
  USING (is_account_member(account_id, 'admin'));

CREATE OR REPLACE FUNCTION public.update_ai_knowledge_documents_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS ai_knowledge_documents_updated_at ON ai_knowledge_documents;
CREATE TRIGGER ai_knowledge_documents_updated_at
  BEFORE UPDATE ON ai_knowledge_documents
  FOR EACH ROW
  EXECUTE FUNCTION public.update_ai_knowledge_documents_updated_at();

-- ============================================================
-- Chunks — retrieval units. `account_id` is denormalized off the
-- document so the match RPCs and RLS filter without a join.
-- ============================================================
CREATE TABLE IF NOT EXISTS ai_knowledge_chunks (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id  uuid NOT NULL REFERENCES ai_knowledge_documents(id) ON DELETE CASCADE,
  account_id   uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  chunk_index  integer NOT NULL DEFAULT 0,
  content      text NOT NULL,
  -- Language-neutral FTS config: wacrm is used in many languages
  -- (its markets include BR / LATAM / IN), and this lexical path is the
  -- fallback for accounts without an embeddings key. `'simple'` tokenizes
  -- + lowercases without English-only stemming/stopwords, so it degrades
  -- gracefully in any language. (Per-account language config is a
  -- follow-up; accounts wanting paraphrase/morphology matching add an
  -- embeddings key for the semantic path.)
  fts          tsvector GENERATED ALWAYS AS (to_tsvector('simple', content)) STORED,
  embedding    vector(1536),
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ai_knowledge_chunks_account_id_idx
  ON ai_knowledge_chunks (account_id);
CREATE INDEX IF NOT EXISTS ai_knowledge_chunks_document_id_idx
  ON ai_knowledge_chunks (document_id);
CREATE INDEX IF NOT EXISTS ai_knowledge_chunks_fts_idx
  ON ai_knowledge_chunks USING gin (fts);
-- Cosine-distance ANN index for the semantic path. Rows with a NULL
-- embedding (lexical-only accounts) are simply absent from it.
--
-- HNSW (not IVFFlat): per-account knowledge bases start empty and grow
-- incrementally, and IVFFlat must be trained on existing rows — built
-- against an empty/tiny table its centroids are meaningless and recall
-- is poor until it's large and REINDEXed. HNSW needs no training and is
-- accurate from the first row.
CREATE INDEX IF NOT EXISTS ai_knowledge_chunks_embedding_idx
  ON ai_knowledge_chunks USING hnsw (embedding vector_cosine_ops);

ALTER TABLE ai_knowledge_chunks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ai_knowledge_chunks_select ON ai_knowledge_chunks;
CREATE POLICY ai_knowledge_chunks_select ON ai_knowledge_chunks FOR SELECT
  USING (is_account_member(account_id));

DROP POLICY IF EXISTS ai_knowledge_chunks_insert ON ai_knowledge_chunks;
CREATE POLICY ai_knowledge_chunks_insert ON ai_knowledge_chunks FOR INSERT
  WITH CHECK (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS ai_knowledge_chunks_update ON ai_knowledge_chunks;
CREATE POLICY ai_knowledge_chunks_update ON ai_knowledge_chunks FOR UPDATE
  USING (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS ai_knowledge_chunks_delete ON ai_knowledge_chunks;
CREATE POLICY ai_knowledge_chunks_delete ON ai_knowledge_chunks FOR DELETE
  USING (is_account_member(account_id, 'admin'));

-- ============================================================
-- Retrieval RPCs. Both SECURITY DEFINER and hard-scoped to the passed
-- account_id so the service-role caller can only ever read one
-- account's chunks.
-- ============================================================

-- Lexical: full-text rank. `plainto_tsquery` turns a raw customer
-- message into a query safely (no operator injection). Uses the same
-- language-neutral `'simple'` config as the stored `fts` column.
CREATE OR REPLACE FUNCTION public.match_ai_knowledge_fts(
  p_account_id  uuid,
  p_query       text,
  p_match_count integer
)
RETURNS TABLE (id uuid, content text, rank real) AS $$
  SELECT c.id,
         c.content,
         ts_rank(c.fts, plainto_tsquery('simple', p_query)) AS rank
  FROM ai_knowledge_chunks c
  WHERE c.account_id = p_account_id
    AND c.fts @@ plainto_tsquery('simple', p_query)
  ORDER BY rank DESC
  LIMIT GREATEST(p_match_count, 0);
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

-- Semantic: cosine distance against the query embedding. Only rows
-- that actually have an embedding participate.
--
-- `p_query_embedding` is declared `text` (not `vector`) and cast inside:
-- the caller sends the canonical pgvector literal `[0.1,0.2,...]` as a
-- plain string, so there's no ambiguity in how PostgREST binds a JSON
-- value to a `vector` parameter. Casting a literal to a constant vector
-- still lets the HNSW index serve the `<=>` order-by.
CREATE OR REPLACE FUNCTION public.match_ai_knowledge_semantic(
  p_account_id      uuid,
  p_query_embedding text,
  p_match_count     integer
)
RETURNS TABLE (id uuid, content text, distance real) AS $$
  SELECT c.id,
         c.content,
         (c.embedding <=> p_query_embedding::vector(1536)) AS distance
  FROM ai_knowledge_chunks c
  WHERE c.account_id = p_account_id
    AND c.embedding IS NOT NULL
  ORDER BY c.embedding <=> p_query_embedding::vector(1536)
  LIMIT GREATEST(p_match_count, 0);
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

-- Lock down EXECUTE (mirrors migrations 018 / 025). These are
-- SECURITY DEFINER and would otherwise default to PUBLIC — i.e. the
-- anon role — which, since the function bypasses RLS and only gates on
-- the passed account_id, would let an unauthenticated caller read any
-- account's knowledge base. The draft path calls them as `authenticated`
-- and the auto-reply bot as `service_role`.
REVOKE ALL ON FUNCTION public.match_ai_knowledge_fts(uuid, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.match_ai_knowledge_fts(uuid, text, integer) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.match_ai_knowledge_semantic(uuid, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.match_ai_knowledge_semantic(uuid, text, integer) TO authenticated, service_role;


-- ------------------------------------------------------------
-- MIGRATION: 031_ai_reply_slot_grant.sql
-- ------------------------------------------------------------
-- ============================================================
-- 031_ai_reply_slot_grant.sql — fix: AI auto-reply never fires
--
-- Migration 029 created `claim_ai_reply_slot(uuid, integer)` as a
-- SECURITY DEFINER function but never GRANTed EXECUTE on it — the only
-- function in the schema missing its grant (cf. 007, 012, 018, 019,
-- 025, 030, which all grant EXECUTE explicitly).
--
-- SECURITY DEFINER changes the privileges a function runs *with*, not
-- who may *call* it: the caller still needs EXECUTE. On Postgres
-- instances where the default PUBLIC execute privilege on public-schema
-- functions has been revoked (standard on hardened / self-hosted
-- Supabase), `service_role` therefore cannot invoke it. The AI
-- auto-reply path runs entirely under the service-role client (the
-- inbound webhook has no auth.uid()), so `db.rpc('claim_ai_reply_slot')`
-- fails with permission-denied, the caller bails before sending, and the
-- bot silently never answers ANY inbound message — while the Playground
-- (which never claims a slot) keeps working. See issue #345.
--
-- Only the service role ever claims a slot, so we grant to it alone —
-- matching the increment-counter precedent in 007 / 012, and never
-- exposing a counter-mutating function to end users.
--
-- Idempotent — GRANT is a no-op when the privilege already exists.
-- ============================================================

GRANT EXECUTE ON FUNCTION public.claim_ai_reply_slot(uuid, integer) TO service_role;


-- ------------------------------------------------------------
-- MIGRATION: 032_fix_ai_knowledge_membership.sql
-- ------------------------------------------------------------
-- ============================================================
-- 032_fix_ai_knowledge_membership.sql — stop cross-account KB
--                                        reads (GHSA-fg5p-2qc3-jmxr, H2)
--
-- The problem
--
--   `match_ai_knowledge_fts` and `match_ai_knowledge_semantic`
--   (migration 030) are SECURITY DEFINER, so they bypass RLS. They
--   filter only on the caller-supplied `p_account_id` and never
--   call `is_account_member()`, yet they are GRANTed to
--   `authenticated`. The 030 header assumed only the service-role
--   bot would call them, but any logged-in user can hit PostgREST
--   directly with a foreign `p_account_id` and read another
--   tenant's knowledge base:
--
--     POST /rest/v1/rpc/match_ai_knowledge_fts
--       { "p_account_id": "<victim>", "p_query": "price",
--         "p_match_count": 1000 }
--
-- The fix
--
--   Recreate both functions as SECURITY INVOKER — the only change
--   is the security mode; the bodies are byte-for-byte the same.
--   The existing SELECT policy
--     ai_knowledge_chunks_select = is_account_member(account_id)
--   then governs `authenticated` callers, so a foreign
--   `p_account_id` returns zero rows, while the auto-reply bot
--   (service_role) still bypasses RLS and works unchanged. This
--   mirrors the deliberate SECURITY INVOKER choice in
--   `filter_contacts_by_tags` (migration 025).
--
--   The legitimate draft path already passes the caller's *own*
--   accountId (see src/lib/ai/knowledge.ts → retrieveKnowledge),
--   so it keeps returning that account's chunks under RLS.
--
-- NOTE FOR MAINTAINER
--
--   This migration was not run against a live database. Validate
--   the two checks at the bottom in your own environment. If you
--   would rather keep these SECURITY DEFINER, the alternative is to
--   add `AND (auth.role() = 'service_role' OR
--   is_account_member(p_account_id))` to each WHERE clause instead.
-- ============================================================

-- Lexical: full-text rank. Body unchanged from migration 030 —
-- only SECURITY DEFINER → SECURITY INVOKER differs.
CREATE OR REPLACE FUNCTION public.match_ai_knowledge_fts(
  p_account_id  uuid,
  p_query       text,
  p_match_count integer
)
RETURNS TABLE (id uuid, content text, rank real) AS $$
  SELECT c.id,
         c.content,
         ts_rank(c.fts, plainto_tsquery('simple', p_query)) AS rank
  FROM ai_knowledge_chunks c
  WHERE c.account_id = p_account_id
    AND c.fts @@ plainto_tsquery('simple', p_query)
  ORDER BY rank DESC
  LIMIT GREATEST(p_match_count, 0);
$$ LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public;

-- Semantic: cosine distance. Body unchanged from migration 030 —
-- only SECURITY DEFINER → SECURITY INVOKER differs.
CREATE OR REPLACE FUNCTION public.match_ai_knowledge_semantic(
  p_account_id      uuid,
  p_query_embedding text,
  p_match_count     integer
)
RETURNS TABLE (id uuid, content text, distance real) AS $$
  SELECT c.id,
         c.content,
         (c.embedding <=> p_query_embedding::vector(1536)) AS distance
  FROM ai_knowledge_chunks c
  WHERE c.account_id = p_account_id
    AND c.embedding IS NOT NULL
  ORDER BY c.embedding <=> p_query_embedding::vector(1536)
  LIMIT GREATEST(p_match_count, 0);
$$ LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public;

-- Re-assert the EXECUTE grants (CREATE OR REPLACE preserves them,
-- but keep them explicit and re-runnable — mirrors migration 030).
REVOKE ALL ON FUNCTION public.match_ai_knowledge_fts(uuid, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.match_ai_knowledge_fts(uuid, text, integer) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.match_ai_knowledge_semantic(uuid, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.match_ai_knowledge_semantic(uuid, text, integer) TO authenticated, service_role;

-- ============================================================
-- Manual validation (run against a live instance — no automated
-- SQL test harness exists in this repo):
--
--   1. As a non-member JWT, calling either RPC with a foreign
--      p_account_id must return zero rows:
--        POST /rest/v1/rpc/match_ai_knowledge_fts
--          { "p_account_id": "<other-account>", "p_query": "price",
--            "p_match_count": 1000 }              -> []
--   2. The draft flow (own accountId, authenticated) and the
--      auto-reply bot (service_role) must still return the
--      account's own chunks.
-- ============================================================


-- ------------------------------------------------------------
-- MIGRATION: 033_ai_reply_polish.sql
-- ------------------------------------------------------------
-- ============================================================
-- 033_ai_reply_polish.sql — AI reply assistant polish
--
-- Follow-ups to 029_ai_reply / 030_ai_knowledge that make the
-- auto-reply bot visible and controllable from the inbox, complete the
-- handoff, and record token spend:
--
--   1. messages.ai_generated       — marks a reply the bot sent (vs a
--                                     deterministic Flow/bot send), so
--                                     the inbox can badge it "AI".
--   2. ai_configs.handoff_agent_id — where a handed-off conversation is
--                                     routed. NULL = leave unassigned
--                                     (drop into the shared queue).
--   3. conversations.ai_handoff_summary
--                                  — a short internal note the bot writes
--                                    when it hands off, surfaced to the
--                                    agent who takes over.
--   4. ai_usage_log                — per-run provider token usage, for
--                                    cost visibility on the account's BYO
--                                    key. Written by the service role from
--                                    the draft route + auto-reply bot.
--
-- Idempotent — safe to run multiple times.
-- ============================================================

-- ============================================================
-- 1. Mark AI-generated messages.
--
-- Auto-replies are inserted as sender_type='bot' (same as Flow sends);
-- this column is the only thing that distinguishes an LLM reply from a
-- deterministic one, so the inbox can show the "AI" badge on the right
-- bubbles only.
-- ============================================================
ALTER TABLE messages
  ADD COLUMN IF NOT EXISTS ai_generated boolean NOT NULL DEFAULT false;

-- ============================================================
-- 2. Handoff routing target + 3. handoff summary.
-- ============================================================
ALTER TABLE ai_configs
  ADD COLUMN IF NOT EXISTS handoff_agent_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE conversations
  ADD COLUMN IF NOT EXISTS ai_handoff_summary text;

-- ============================================================
-- 4. Per-run token-usage log.
--
-- One row per LLM call (draft or auto-reply). Best-effort: the writer
-- never blocks a reply on a failed insert. Kept append-only; prune with
-- a scheduled job if it grows (an active account writes a handful of
-- rows per conversation).
--
-- RLS: admin+ read (spend is billing-class, not something a viewer/agent
-- needs). Writes come from the service-role client (webhook + route),
-- which bypasses RLS, so there is no INSERT policy for `authenticated`.
-- ============================================================
CREATE TABLE IF NOT EXISTS ai_usage_log (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id        uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  conversation_id   uuid REFERENCES conversations(id) ON DELETE SET NULL,
  -- 'auto_reply' | 'draft' — which surface spent the tokens.
  mode              text NOT NULL CHECK (mode IN ('auto_reply', 'draft')),
  provider          text NOT NULL CHECK (provider IN ('openai', 'anthropic')),
  model             text NOT NULL,
  prompt_tokens     integer NOT NULL DEFAULT 0,
  completion_tokens integer NOT NULL DEFAULT 0,
  total_tokens      integer NOT NULL DEFAULT 0,
  created_at        timestamptz NOT NULL DEFAULT now()
);

-- Account-scoped, newest-first reads (usage dashboards, "spend this
-- month") — the only access pattern.
CREATE INDEX IF NOT EXISTS idx_ai_usage_log_account_created
  ON ai_usage_log(account_id, created_at DESC);

ALTER TABLE ai_usage_log ENABLE ROW LEVEL SECURITY;

-- SELECT: admin+ only (spend visibility is settings/billing-class).
DROP POLICY IF EXISTS ai_usage_log_select ON ai_usage_log;
CREATE POLICY ai_usage_log_select ON ai_usage_log FOR SELECT
  USING (is_account_member(account_id, 'admin'));

-- No INSERT/UPDATE/DELETE policies for `authenticated`: the log is
-- written exclusively by the service role (webhook + draft route) and
-- is never mutated from the client.


-- ------------------------------------------------------------
-- MIGRATION: 034_fix_profiles_update_rls.sql
-- ------------------------------------------------------------
-- ============================================================
-- 034_fix_profiles_update_rls.sql — lock down privilege columns
--                                    on profiles (GHSA-fg5p-2qc3-jmxr, C1)
--
-- NOTE: renamed from 031 → 034 to resolve a duplicate migration version.
-- The 031 slot was already taken by 031_ai_reply_slot_grant.sql (#345),
-- so shipping this as 031 too made a clean `supabase db` apply fail with
-- a duplicate schema_migrations key (SQLSTATE 23505). This migration is
-- idempotent (DROP POLICY IF EXISTS / CREATE OR REPLACE) and independent
-- of the AI tables, so re-sequencing it after 033 is safe.
--
-- The problem
--
--   The `profiles_update` RLS policy from migration 017 gates on
--   `auth.uid() = user_id` only — it lets a user edit their *own*
--   row, which is correct for self-service fields (full_name,
--   avatar). But `account_role` and `account_id` also live on
--   `profiles`, and they are the source of truth for
--   `is_account_member()`. RLS constrains *which rows* you may
--   update, not *which columns*, and no column-level GRANT or
--   trigger guards them. So the normal `authenticated` browser
--   client can self-serve a privilege escalation / tenant move:
--
--     -- viewer self-promotes to owner of the shared account
--     UPDATE profiles SET account_role = 'owner' WHERE user_id = auth.uid();
--     -- attacker relocates into a victim tenant
--     UPDATE profiles SET account_id = '<victim>' WHERE user_id = auth.uid();
--
--   Both pass the WITH CHECK because `user_id` is unchanged.
--
-- The fix
--
--   A BEFORE UPDATE trigger that rejects any change to
--   `account_role` / `account_id` when the caller is the
--   `authenticated` role (the browser). The legitimate writers are
--   unaffected:
--     - handle_new_user + the 018/019 member/invitation RPCs are
--       SECURITY DEFINER owned by `postgres`, so `current_user` is
--       `postgres`, not `authenticated`.
--     - the server backend runs as `service_role`.
--   Self-service edits that leave both columns untouched (the
--   IS DISTINCT FROM checks are false) also pass through freely.
--
--   Membership stays owned by the supervised RPCs (018/019), which
--   is exactly the model migration 018's header describes.
--
-- NOTE FOR MAINTAINER
--
--   `current_user` is the reliable discriminator here because every
--   sanctioned writer runs as postgres (DEFINER) or service_role,
--   and PostgREST's browser clients run as `authenticated`. If you
--   ever add a NON-definer RPC or a new role that must write these
--   columns, extend the guard's role check accordingly. Validate in
--   your own environment before relying on this (see the checks at
--   the bottom); this migration was not run against a live database.
-- ============================================================

CREATE OR REPLACE FUNCTION public.enforce_profile_privilege_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF (NEW.account_role IS DISTINCT FROM OLD.account_role
      OR NEW.account_id IS DISTINCT FROM OLD.account_id)
     AND current_user = 'authenticated'
  THEN
    RAISE EXCEPTION
      'account_role and account_id cannot be changed directly; use the account member/invitation RPCs'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION public.enforce_profile_privilege_columns() OWNER TO postgres;

DROP TRIGGER IF EXISTS enforce_profile_privilege_columns ON public.profiles;
CREATE TRIGGER enforce_profile_privilege_columns
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.enforce_profile_privilege_columns();

-- ============================================================
-- Manual validation (run against a live instance — no automated
-- SQL test harness exists in this repo):
--
--   1. As a viewer/member JWT via PostgREST, both of these must
--      return 42501 (insufficient_privilege):
--        PATCH /rest/v1/profiles?user_id=eq.<self> { "account_role": "owner" }
--        PATCH /rest/v1/profiles?user_id=eq.<self> { "account_id": "<other>" }
--   2. A self-service edit that leaves both columns alone must
--      still succeed:
--        PATCH /rest/v1/profiles?user_id=eq.<self> { "full_name": "New Name" }
--   3. The member/invitation RPCs (set_member_role,
--      transfer_account_ownership, redeem_invitation) must still
--      succeed — they run SECURITY DEFINER as postgres.
-- ============================================================


-- ------------------------------------------------------------
-- MIGRATION: 035_interactive_messages.sql
-- ------------------------------------------------------------
-- ============================================================
-- 035_interactive_messages.sql
--
-- Full support for WhatsApp interactive messages (reply buttons +
-- list messages) beyond the Flows subsystem.
--
--   1. messages.interactive_payload — the structured payload of an
--      OUTBOUND interactive message (buttons / list) so it round-trips:
--      the thread can re-render the buttons/rows we sent, not just the
--      body text. Migration 010 already added 'interactive' to the
--      content_type CHECK and the inbound `interactive_reply_id`
--      column, so no CHECK change is needed here.
--
--   2. quick_replies — reusable snippets (plain text OR a saved
--      interactive message) an agent can insert from the inbox
--      composer. Account-scoped, same tenancy model as automations.
-- ============================================================

-- 1. Outbound interactive payload -----------------------------
ALTER TABLE messages
  ADD COLUMN IF NOT EXISTS interactive_payload JSONB;

-- 2. Quick replies --------------------------------------------
CREATE TABLE IF NOT EXISTS quick_replies (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  -- Tenancy. Every member of the account shares its quick replies.
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  -- Author / audit only — never used for tenancy isolation.
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  -- 'text' snippets carry `content_text`; 'interactive' snippets carry
  -- `interactive_payload` (validated app-side against Meta's limits).
  kind TEXT NOT NULL DEFAULT 'text' CHECK (kind IN ('text', 'interactive')),
  content_text TEXT,
  interactive_payload JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_quick_replies_account ON quick_replies(account_id);

ALTER TABLE quick_replies ENABLE ROW LEVEL SECURITY;

-- Account-scoped policies mirroring automations (see 017): any member
-- can read; agent+ can create / edit / delete.
DROP POLICY IF EXISTS quick_replies_select ON quick_replies;
DROP POLICY IF EXISTS quick_replies_insert ON quick_replies;
DROP POLICY IF EXISTS quick_replies_update ON quick_replies;
DROP POLICY IF EXISTS quick_replies_delete ON quick_replies;
CREATE POLICY quick_replies_select ON quick_replies FOR SELECT
  USING (is_account_member(account_id));
CREATE POLICY quick_replies_insert ON quick_replies FOR INSERT
  WITH CHECK (is_account_member(account_id, 'agent'));
CREATE POLICY quick_replies_update ON quick_replies FOR UPDATE
  USING (is_account_member(account_id, 'agent'));
CREATE POLICY quick_replies_delete ON quick_replies FOR DELETE
  USING (is_account_member(account_id, 'agent'));

DROP TRIGGER IF EXISTS set_updated_at ON quick_replies;
CREATE TRIGGER set_updated_at BEFORE UPDATE ON quick_replies
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();


-- ------------------------------------------------------------
-- MIGRATION: 036_conversation_contact_dedup.sql
-- ------------------------------------------------------------
-- ============================================================
-- 036_conversation_contact_dedup
--
-- Prevent the same contact from fragmenting into multiple
-- conversations within one account (issue #363).
--
-- The inbound webhook and the public-API resolver both follow a
-- "one conversation per (account, contact)" convention, but that
-- convention was only ever enforced in application code with a
-- `.single()` / `.maybeSingle()` lookup and no DB constraint. Two
-- problems compounded:
--
--   1. A race (Meta retries a delivery, or a batch delivers two
--      messages that fan out to concurrent `after()` runs) let two
--      inserts both miss the lookup and create two conversations —
--      unlike contacts (migration 022) there was no unique index and
--      no unique-violation backstop.
--   2. Once ≥2 conversations existed for a contact, the `.single()`
--      lookup errored on *every* subsequent inbound message, so the
--      code fell through and created yet another conversation each
--      time — the duplication snowballed, which is what the reporter
--      saw (a wall of duplicate chats for one number).
--
-- This migration mirrors 022_contact_phone_dedup:
--   1. merges existing duplicate conversations into the oldest row,
--      re-pointing every conversation-scoped child first so nothing
--      is lost;
--   2. adds a UNIQUE index on (account_id, contact_id) — the
--      authoritative guarantee that covers every write path.
--
-- Idempotent. **No data loss** — duplicate conversations are merged,
-- not dropped: child rows (messages, message_reactions, deals,
-- flow_runs, notifications, ai_usage_log) are re-pointed to the
-- surviving (oldest) conversation before the losers are deleted.
-- ============================================================

-- 1) One-time (re-runnable) merge of existing duplicates.
--    SECURITY DEFINER so it can re-point rows across tables
--    regardless of the caller's RLS; it only ever collapses
--    conversations that share the same (account_id, contact_id).
CREATE OR REPLACE FUNCTION public.merge_duplicate_conversations()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_group    RECORD;
  v_survivor UUID;
  v_losers   UUID[];
  v_all      UUID[];
  v_merged   INTEGER := 0;
BEGIN
  FOR v_group IN
    SELECT account_id,
           contact_id,
           array_agg(id ORDER BY created_at ASC, id ASC) AS ids,
           COALESCE(SUM(unread_count), 0)                AS total_unread
    FROM conversations
    GROUP BY account_id, contact_id
    HAVING count(*) > 1
  LOOP
    v_all      := v_group.ids;
    v_survivor := v_all[1];
    v_losers   := v_all[2:array_length(v_all, 1)];

    -- Re-point every conversation-scoped child from the losers onto
    -- the survivor. None of these carry a conversation-scoped unique
    -- constraint (message_id is intentionally non-unique — see
    -- migration 009), so a plain UPDATE is safe. Doing this BEFORE the
    -- delete is what saves the ON DELETE CASCADE children (messages,
    -- message_reactions, notifications) from being removed with the
    -- loser conversations.
    UPDATE messages          SET conversation_id = v_survivor WHERE conversation_id = ANY(v_losers);
    UPDATE message_reactions SET conversation_id = v_survivor WHERE conversation_id = ANY(v_losers);
    UPDATE deals             SET conversation_id = v_survivor WHERE conversation_id = ANY(v_losers);
    UPDATE flow_runs         SET conversation_id = v_survivor WHERE conversation_id = ANY(v_losers);
    UPDATE notifications     SET conversation_id = v_survivor WHERE conversation_id = ANY(v_losers);
    UPDATE ai_usage_log      SET conversation_id = v_survivor WHERE conversation_id = ANY(v_losers);

    -- Roll the merged unread counts onto the survivor and re-derive
    -- its last-message summary from the now-complete message set, so
    -- the surviving thread reflects the full history.
    UPDATE conversations c
    SET unread_count      = v_group.total_unread,
        last_message_text = lm.content_text,
        last_message_at   = lm.created_at,
        updated_at        = NOW()
    FROM (
      SELECT content_text, created_at
      FROM messages
      WHERE conversation_id = v_survivor
      ORDER BY created_at DESC
      LIMIT 1
    ) lm
    WHERE c.id = v_survivor;

    -- Survivor may have no messages at all (edge case). Still fold in
    -- the merged unread count in that case.
    UPDATE conversations
    SET unread_count = v_group.total_unread,
        updated_at   = NOW()
    WHERE id = v_survivor
      AND NOT EXISTS (SELECT 1 FROM messages WHERE conversation_id = v_survivor);

    DELETE FROM conversations WHERE id = ANY(v_losers);

    v_merged := v_merged + COALESCE(array_length(v_losers, 1), 0);
  END LOOP;

  RETURN v_merged;
END;
$$;

ALTER FUNCTION public.merge_duplicate_conversations() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.merge_duplicate_conversations() FROM PUBLIC;

-- Collapse whatever duplicates exist right now.
SELECT public.merge_duplicate_conversations();

-- 2) Authoritative guarantee: one conversation per (account, contact).
--    Every write path (inbound webhook, public-API resolver) now has a
--    DB-level backstop, and its unique-violation handling can re-resolve
--    the winning row instead of compounding duplicates.
CREATE UNIQUE INDEX IF NOT EXISTS idx_conversations_account_contact
  ON conversations (account_id, contact_id);


-- ------------------------------------------------------------
-- MIGRATION: 037_webhook_broadcast_reliability.sql
-- ------------------------------------------------------------
-- ============================================================
-- 037_webhook_broadcast_reliability
--
-- Three independent reliability fixes that all need a DB-level
-- guarantee the application layer can't provide on its own:
--
--   #367  Inbound-webhook idempotency. Meta retries webhook
--         deliveries; an unconditional message INSERT persisted the
--         same inbound message twice and re-ran every downstream
--         side effect. A unique index on (conversation_id,
--         message_id) turns a replay into an ON CONFLICT no-op.
--
--   #369  Concurrent inbound messages lost unread-count increments.
--         The webhook did a read-modify-write of unread_count, so
--         two concurrent deliveries for one conversation both read N
--         and both wrote N+1. Moved to a DB-side atomic increment
--         (mirrors migration 007's automation-counter fix).
--
--   #370  Broadcast creation persisted the parent row before the
--         recipients, leaving an orphaned `sending` broadcast with
--         no recipients when the recipient insert failed. A single
--         function runs both inserts in one transaction, so a
--         recipient failure rolls the parent back.
--
-- Idempotent — safe to re-run.
-- ============================================================

-- ============================================================
-- #367 — inbound webhook idempotency
--
-- The Meta message id is unique per receiving number, and a given
-- (account, contact) always resolves to the same conversation
-- (guaranteed by migration 036), so (conversation_id, message_id)
-- is the correct idempotency key — `message_id` alone is NOT
-- globally unique across phone numbers (see migration 009).
--
-- A plain (non-partial) unique index is used deliberately so
-- PostgREST's `ON CONFLICT` arbiter inference works from the column
-- list alone. NULL `message_id`s (outbound rows mid-send, before the
-- Meta wamid lands) are treated as distinct by a standard unique
-- index, so they never collide with each other.
-- ============================================================

-- Collapse pre-existing duplicates (keep the earliest row per key —
-- it's the one whose downstream side effects already ran) so the
-- unique index can be created. Only rows with a non-NULL message_id
-- can collide. reply_to_message_id is ON DELETE SET NULL (migration
-- 009) and reactions cascade, so removing a strict duplicate is safe.
WITH ranked AS (
  SELECT id,
         row_number() OVER (
           PARTITION BY conversation_id, message_id
           ORDER BY created_at ASC, id ASC
         ) AS rn
  FROM messages
  WHERE message_id IS NOT NULL
)
DELETE FROM messages m
USING ranked r
WHERE m.id = r.id
  AND r.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_conversation_message_id
  ON messages (conversation_id, message_id);

-- ============================================================
-- #369 — atomic unread-count increment on inbound
--
-- Replaces the webhook's read-modify-write. The increment happens
-- entirely inside the UPDATE so concurrent inbound deliveries for
-- the same conversation can't lose each other's bump. Also refreshes
-- the last-message summary in the same statement (matching the old
-- code's semantics: last_message_at = now, not the Meta timestamp).
-- ============================================================
CREATE OR REPLACE FUNCTION public.bump_conversation_on_inbound(
  p_conversation_id UUID,
  p_last_message_text TEXT
)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE conversations
  SET unread_count      = COALESCE(unread_count, 0) + 1,
      last_message_text = p_last_message_text,
      last_message_at   = NOW(),
      updated_at        = NOW()
  WHERE id = p_conversation_id;
$$;

-- Only the service role (webhook) calls this. Lock everyone else out
-- so an authenticated user can't bump another account's unread count.
REVOKE ALL ON FUNCTION public.bump_conversation_on_inbound(UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.bump_conversation_on_inbound(UUID, TEXT) FROM anon;
REVOKE ALL ON FUNCTION public.bump_conversation_on_inbound(UUID, TEXT) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.bump_conversation_on_inbound(UUID, TEXT) TO service_role;

-- ============================================================
-- #370 — atomic broadcast creation
--
-- Inserts the parent `broadcasts` row and all `broadcast_recipients`
-- rows in a single transaction (a function body is atomic), then
-- returns the created ids so the caller can build its send plan. If
-- the recipient insert fails, the parent insert rolls back and no
-- orphaned `sending` broadcast survives.
--
-- Per-status count columns are intentionally NOT seeded — they're
-- owned by the aggregate trigger (migrations 003/005), same as the
-- previous application-side insert.
-- ============================================================
CREATE OR REPLACE FUNCTION public.create_broadcast_with_recipients(
  p_account_id       UUID,
  p_user_id          UUID,
  p_name             TEXT,
  p_template_name    TEXT,
  p_template_language TEXT,
  p_total_recipients INTEGER,
  p_contact_ids      UUID[]
)
RETURNS TABLE(broadcast_id UUID, recipient_id UUID, contact_id UUID)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_broadcast_id UUID;
BEGIN
  INSERT INTO broadcasts (
    account_id, user_id, name, template_name,
    template_language, status, total_recipients
  )
  VALUES (
    p_account_id, p_user_id, p_name, p_template_name,
    p_template_language, 'sending', p_total_recipients
  )
  RETURNING id INTO v_broadcast_id;

  RETURN QUERY
  WITH ins AS (
    INSERT INTO broadcast_recipients (broadcast_id, contact_id, status)
    SELECT v_broadcast_id, cid, 'pending'
    FROM unnest(p_contact_ids) AS cid
    RETURNING id, contact_id
  )
  SELECT v_broadcast_id, ins.id, ins.contact_id
  FROM ins;
END;
$$;

REVOKE ALL ON FUNCTION public.create_broadcast_with_recipients(UUID, UUID, TEXT, TEXT, TEXT, INTEGER, UUID[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_broadcast_with_recipients(UUID, UUID, TEXT, TEXT, TEXT, INTEGER, UUID[]) FROM anon;
REVOKE ALL ON FUNCTION public.create_broadcast_with_recipients(UUID, UUID, TEXT, TEXT, TEXT, INTEGER, UUID[]) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.create_broadcast_with_recipients(UUID, UUID, TEXT, TEXT, TEXT, INTEGER, UUID[]) TO service_role;


-- ------------------------------------------------------------
-- MIGRATION: 038_broadcast_resume.sql
-- ------------------------------------------------------------
-- ============================================================
-- 038_broadcast_resume
--
-- Issue #472. A dashboard campaign's send loop runs in the browser tab
-- that started it. Close the tab and the remaining recipients are
-- stranded 'pending' while the broadcast sits in 'sending' forever —
-- the "no campaign status is updated" half of that report. The
-- reporter also asked for a way to reprocess pending and failed
-- recipients. All three need delivery to be resumable server-side,
-- which needs two things the schema didn't record:
--
--   1. broadcast_recipients.template_params — the per-recipient
--      variable values. The wizard resolved them in the browser at
--      send time and never persisted them, so a later resume had no
--      way to reconstruct what {{1}} should be for each contact.
--      Freezing them at plan time also means a resume sends exactly
--      what the original pass would have, not a re-resolution against
--      contact data that may have changed since.
--
--   2. broadcasts.delivery_locked_at — a mutex. Resume is a button.
--      Two clicks, or a click while another pass is still fanning out,
--      would message people twice, and a WhatsApp message cannot be
--      recalled.
--
-- Idempotent — safe to re-run.
-- ============================================================

-- ============================================================
-- 1. Per-recipient template params
-- ============================================================
ALTER TABLE broadcast_recipients
  ADD COLUMN IF NOT EXISTS template_params JSONB;

COMMENT ON COLUMN broadcast_recipients.template_params IS
  'Positional body values for this recipient''s template send ({{1}}, {{2}}, ...), frozen when the broadcast was planned. NULL on rows created before migration 038; a resume treats that as no params.';

-- ============================================================
-- 2. Delivery mutex
--
-- Claimed with a conditional UPDATE (`WHERE delivery_locked_at IS NULL
-- OR delivery_locked_at < cutoff`), which is atomic in one statement —
-- the loser's WHERE simply doesn't match. A lock older than the
-- staleness window is treated as abandoned, which is what recovers a
-- pass whose process died mid-fan-out.
-- ============================================================
ALTER TABLE broadcasts
  ADD COLUMN IF NOT EXISTS delivery_locked_at TIMESTAMPTZ;

COMMENT ON COLUMN broadcasts.delivery_locked_at IS
  'Set while a server-side delivery pass is fanning out; NULL when idle. See 038_broadcast_resume.sql.';

-- Resume selects this broadcast's pending / failed rows.
CREATE INDEX IF NOT EXISTS idx_broadcast_recipients_broadcast_status
  ON broadcast_recipients(broadcast_id, status);

-- ============================================================
-- 3. create_broadcast_with_recipients — carry params through
--
-- Dropped rather than CREATE OR REPLACE'd: adding a parameter makes a
-- new overload, and a DEFAULT on it would leave the 7-argument call
-- ambiguous between the two.
-- ============================================================
DROP FUNCTION IF EXISTS public.create_broadcast_with_recipients(
  UUID, UUID, TEXT, TEXT, TEXT, INTEGER, UUID[]
);

CREATE OR REPLACE FUNCTION public.create_broadcast_with_recipients(
  p_account_id        UUID,
  p_user_id           UUID,
  p_name              TEXT,
  p_template_name     TEXT,
  p_template_language TEXT,
  p_total_recipients  INTEGER,
  p_contact_ids       UUID[],
  p_template_params   JSONB[]
)
RETURNS TABLE(broadcast_id UUID, recipient_id UUID, contact_id UUID)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_broadcast_id UUID;
BEGIN
  INSERT INTO broadcasts (
    account_id, user_id, name, template_name,
    template_language, status, total_recipients
  )
  VALUES (
    p_account_id, p_user_id, p_name, p_template_name,
    p_template_language, 'sending', p_total_recipients
  )
  RETURNING id INTO v_broadcast_id;

  -- Two-array unnest pairs each contact with its params positionally.
  -- A shorter params array pads with NULL, which the resume path reads
  -- as "no params" — the same as a pre-038 row.
  RETURN QUERY
  WITH ins AS (
    INSERT INTO broadcast_recipients (
      broadcast_id, contact_id, status, template_params
    )
    SELECT v_broadcast_id, t.cid, 'pending', t.prm
    FROM unnest(p_contact_ids, p_template_params) AS t(cid, prm)
    RETURNING id, contact_id
  )
  SELECT v_broadcast_id, ins.id, ins.contact_id
  FROM ins;
END;
$$;

REVOKE ALL ON FUNCTION public.create_broadcast_with_recipients(UUID, UUID, TEXT, TEXT, TEXT, INTEGER, UUID[], JSONB[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_broadcast_with_recipients(UUID, UUID, TEXT, TEXT, TEXT, INTEGER, UUID[], JSONB[]) FROM anon;
REVOKE ALL ON FUNCTION public.create_broadcast_with_recipients(UUID, UUID, TEXT, TEXT, TEXT, INTEGER, UUID[], JSONB[]) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.create_broadcast_with_recipients(UUID, UUID, TEXT, TEXT, TEXT, INTEGER, UUID[], JSONB[]) TO service_role;


-- ------------------------------------------------------------
-- MIGRATION: 039_inbound_media_mirror.sql
-- ------------------------------------------------------------
-- ============================================================
-- 039_inbound_media_mirror
--
-- Issue #466. Inbound media is never persisted. The webhook verifies
-- the Meta media id and stores a POINTER — `/api/whatsapp/media/<id>`
-- — and that route re-streams the bytes from Meta on every view. Meta
-- deletes media roughly 30 days after receipt, so every inbound photo,
-- voice note and document silently rots into "Photo unavailable". No
-- amount of UI can recover it; the bytes are simply gone.
--
-- Outbound media already survives: the composer uploads to the public
-- `chat-media` bucket (migration 023) and stores a durable URL. This
-- migration is the schema half of doing the same for inbound.
--
-- Three changes:
--
--   1. `messages.media_type` — the MIME type the webhook has always
--      had in hand and always discarded (`void mediaType` in
--      `webhook/route.ts`). Without it, a download has to guess the
--      file extension from the fetched blob, which only works once
--      the bytes have already been fetched successfully.
--
--   2. `whatsapp_config.mirror_inbound_media` — the per-account
--      opt-OUT. Mirroring every inbound attachment is unbounded
--      storage growth on a self-hosted Supabase project, so it has to
--      be switchable. It defaults to TRUE because the thing being
--      fixed is silent data loss: an account that never finds the
--      setting should be the one that keeps its attachments, not the
--      one that keeps losing them.
--
--   3. Widens the `chat-media` MIME allow-list with the types Meta can
--      hand us on the way IN but that we never send out — animated
--      GIFs, bare Opus, QuickTime video, and Meta's own `video/3gp`
--      spelling of `video/3gpp`. The bucket's allow-list is enforced
--      by Storage for the service role too, so without this an
--      inbound GIF is rejected at upload and falls back to the proxy
--      (i.e. still expires). The list mirrors the inbound-only types
--      already enumerated in `EXTENSION_BY_MIME`
--      (`src/lib/media/filename.ts`).
--
-- NO BACKFILL IS POSSIBLE. Media Meta has already expired cannot be
-- recovered, and media still inside the 30-day window would need the
-- account's access token, which is encrypted at rest and only
-- decryptable by the app. Existing rows keep their proxy URL and the
-- proxy route keeps serving them for as long as Meta still has them.
--
-- Idempotent — safe to re-run.
-- ============================================================

-- ============================================================
-- 1. messages.media_type
-- ============================================================
ALTER TABLE messages
  ADD COLUMN IF NOT EXISTS media_type TEXT;

COMMENT ON COLUMN messages.media_type IS
  'MIME type of media_url''s content, as reported by Meta. Populated for '
  'INBOUND media only: an outbound media_url is a chat-media object whose '
  'path already carries the original filename and extension, so the type '
  'adds nothing there. Also NULL for text messages and for every row '
  'written before migration 039.';

-- ============================================================
-- 2. whatsapp_config.mirror_inbound_media
-- ============================================================
ALTER TABLE whatsapp_config
  ADD COLUMN IF NOT EXISTS mirror_inbound_media BOOLEAN NOT NULL DEFAULT TRUE;

COMMENT ON COLUMN whatsapp_config.mirror_inbound_media IS
  'When true (default), the inbound webhook copies received media into '
  'the chat-media bucket so it outlives Meta''s ~30-day retention. Turn '
  'off to keep storage flat and accept that attachments expire.';

-- ============================================================
-- 3. chat-media: allow the inbound-only MIME types
--
-- Same UPSERT shape as migration 023 so the two stay comparable. Only
-- the allowed_mime_types array changes; the bucket stays public with
-- the same 16 MB ceiling, and the storage RLS policies from 023 are
-- untouched (the webhook writes with the service role, which bypasses
-- them, but a bucket-level MIME rejection applies to it all the same).
-- ============================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'chat-media',
  'chat-media',
  TRUE,
  16777216, -- 16 MB, unchanged from 023
  ARRAY[
    -- Images
    'image/png', 'image/jpeg', 'image/webp',
    -- Inbound-only: animated GIFs forwarded from another chat
    'image/gif',
    -- Videos
    'video/mp4', 'video/3gpp',
    -- Inbound-only: Meta's own spelling of 3gpp, and iOS clips that
    -- arrive as QuickTime rather than MP4
    'video/3gp', 'video/quicktime',
    -- Documents
    'application/pdf',
    'application/vnd.ms-powerpoint',
    'application/msword',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/plain',
    -- Audio (voice notes) — outbound is transcoded to audio/ogg first
    'audio/ogg',
    'audio/mpeg',
    'audio/aac',
    'audio/mp4',
    'audio/amr',
    -- Inbound-only: some clients label an Opus voice note audio/opus
    -- rather than audio/ogg
    'audio/opus'
  ]
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;


-- ------------------------------------------------------------
-- MIGRATION: 040_contact_business_scoped_user_id.sql
-- ------------------------------------------------------------
-- ============================================================
-- 040_contact_business_scoped_user_id
--
-- Give a contact a second identity: WhatsApp's business-scoped user ID
-- (BSUID) and username (issue #519).
--
-- Meta assigns every WhatsApp user a BSUID that is unique within one
-- business portfolio, and once a user adopts a username the message
-- webhook stops carrying their phone number at all — `messages[].from`
-- and `contacts[].wa_id` are both omitted, and only
-- `messages[].from_user_id` / `contacts[].user_id` identify the sender.
--
-- Before this migration those senders had no key to be found under.
-- `contacts.phone` resolved to '' for them, and the unique index from
-- migration 022 is partial (`WHERE phone_normalized <> ''`), so nothing
-- stopped a brand-new contact — and with it a brand-new conversation —
-- being inserted for every inbound message from the same person.
--
-- `phone` deliberately stays NOT NULL. A BSUID-only contact stores ''
-- there, which migration 022's partial index already tolerates and
-- which keeps `Contact.phone` a plain `string` in the app. The new
-- partial unique index below is what guarantees one row per BSUID.
--
-- Idempotent. Additive only — no existing row is modified and no
-- existing constraint changes.
-- ============================================================

ALTER TABLE contacts
  ADD COLUMN IF NOT EXISTS wa_user_id TEXT,
  ADD COLUMN IF NOT EXISTS wa_parent_user_id TEXT,
  ADD COLUMN IF NOT EXISTS wa_username TEXT;

COMMENT ON COLUMN contacts.wa_user_id IS
  'WhatsApp business-scoped user ID (e.g. "US.13491208655302741918"). Stable per (user, business portfolio) and the primary inbound key when Meta withholds the phone number.';
COMMENT ON COLUMN contacts.wa_parent_user_id IS
  'Portfolio-level BSUID (e.g. "US.ENT.11815799212886844830"). Stored for reference; not used as a lookup key.';
COMMENT ON COLUMN contacts.wa_username IS
  'WhatsApp username, without the leading @. Display only — usernames are user-changeable and must never be used as an identity key.';

-- One contact per BSUID per account — the same guarantee migration 022
-- gave phone numbers. Partial so the millions of rows that will never
-- have a BSUID stay out of the index.
CREATE UNIQUE INDEX IF NOT EXISTS idx_contacts_account_wa_user_id
  ON contacts (account_id, wa_user_id)
  WHERE wa_user_id IS NOT NULL;


-- ------------------------------------------------------------
-- MIGRATION: 041_fix_broadcast_contact_id_ambiguity.sql
-- ------------------------------------------------------------
-- ============================================================
-- 041_fix_broadcast_contact_id_ambiguity.sql — make
--     create_broadcast_with_recipients executable
--
-- The problem
--
--   Every call to POST /api/v1/broadcasts dies in the database with
--   SQLSTATE 42702:
--
--     column reference "contact_id" is ambiguous
--     It could refer to either a PL/pgSQL variable or a table column.
--
--   `create_broadcast_with_recipients` is declared
--   `RETURNS TABLE(broadcast_id UUID, recipient_id UUID, contact_id UUID)`,
--   and in PL/pgSQL a RETURNS TABLE output column is ALSO an in-scope
--   variable. The recipient INSERT ends in a bare
--   `RETURNING id, contact_id`, so that `contact_id` resolves against
--   both the target table's column and the function's own output
--   variable, and Postgres refuses to guess. Qualifying it —
--   `broadcast_recipients.contact_id` — names the column and nothing
--   else. That one word is the entire fix.
--
--   The other identifiers in the body are already unambiguous:
--   `broadcast_id` appears only in an INSERT column list (never a
--   variable reference), and the final SELECT reads through `ins`.
--
-- Why nothing caught it
--
--   A plpgsql body is only parsed at CREATE time — name resolution
--   happens on first EXECUTION. The migration applies cleanly, so both
--   a fresh `supabase db reset` and CI go green on a function that
--   cannot run. Worth considering a smoke test that CALLS the RPCs the
--   migrations define, not just one that applies them.
--
--   The blast radius also hid it. `lib/whatsapp/broadcast-core.ts` is
--   the only caller, reached from the public API. The dashboard's own
--   broadcast route (POST /api/whatsapp/broadcast) loops
--   sendTemplateMessage and never writes a campaign row, so the UI
--   looks healthy while `broadcasts` and `broadcast_recipients` stay
--   empty.
--
-- Introduced by 037 (which added the function, fixing #370) and
-- carried forward unchanged by 038 (which added p_template_params,
-- fixing #472). It has never once succeeded.
--
-- Why a new file rather than an edit to 038
--
--   Applied migrations are recorded in `schema_migrations`, so editing
--   038 in place would fix only fresh installs — every existing
--   deployment already has 038 recorded and would keep the broken
--   function forever. Same reasoning, and the same shape, as
--   034_fix_profiles_update_rls.sql repairing 017's policy.
--
--   This is a CREATE OR REPLACE of the exact 038 signature, so it is
--   idempotent and safe to re-run. Signature, arguments and result
--   columns are unchanged — broadcast-core.ts needs no edit.
-- ============================================================

CREATE OR REPLACE FUNCTION public.create_broadcast_with_recipients(
  p_account_id        UUID,
  p_user_id           UUID,
  p_name              TEXT,
  p_template_name     TEXT,
  p_template_language TEXT,
  p_total_recipients  INTEGER,
  p_contact_ids       UUID[],
  p_template_params   JSONB[]
)
RETURNS TABLE(broadcast_id UUID, recipient_id UUID, contact_id UUID)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_broadcast_id UUID;
BEGIN
  INSERT INTO broadcasts (
    account_id, user_id, name, template_name,
    template_language, status, total_recipients
  )
  VALUES (
    p_account_id, p_user_id, p_name, p_template_name,
    p_template_language, 'sending', p_total_recipients
  )
  RETURNING id INTO v_broadcast_id;

  -- Two-array unnest pairs each contact with its params positionally.
  -- A shorter params array pads with NULL, which the resume path reads
  -- as "no params" — the same as a pre-038 row.
  RETURN QUERY
  WITH ins AS (
    INSERT INTO broadcast_recipients (
      broadcast_id, contact_id, status, template_params
    )
    SELECT v_broadcast_id, t.cid, 'pending', t.prm
    FROM unnest(p_contact_ids, p_template_params) AS t(cid, prm)
    -- Qualified: a bare `contact_id` collides with the RETURNS TABLE
    -- output variable of the same name. This is the whole fix.
    RETURNING id, broadcast_recipients.contact_id
  )
  SELECT v_broadcast_id, ins.id, ins.contact_id
  FROM ins;
END;
$$;

-- CREATE OR REPLACE preserves the existing ACL, but 037/038 both state
-- the grants explicitly so a replay from nothing lands the same thing.
REVOKE ALL ON FUNCTION public.create_broadcast_with_recipients(UUID, UUID, TEXT, TEXT, TEXT, INTEGER, UUID[], JSONB[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_broadcast_with_recipients(UUID, UUID, TEXT, TEXT, TEXT, INTEGER, UUID[], JSONB[]) FROM anon;
REVOKE ALL ON FUNCTION public.create_broadcast_with_recipients(UUID, UUID, TEXT, TEXT, TEXT, INTEGER, UUID[], JSONB[]) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.create_broadcast_with_recipients(UUID, UUID, TEXT, TEXT, TEXT, INTEGER, UUID[], JSONB[]) TO service_role;


-- ------------------------------------------------------------
-- MIGRATION: 042_message_failure_reason.sql
-- ------------------------------------------------------------
-- ============================================================
-- 042_message_failure_reason
--
-- Issue #535. When Meta cannot deliver an outbound message it posts a
-- `failed` status webhook whose `errors[0]` carries the reason — a
-- stable numeric `code` (131049 "per-user marketing limit", 131026
-- "undeliverable", 131047 "re-engagement window closed", ...), a short
-- `title`, and a human-readable `error_data.details`. The webhook
-- handler wrote only `status = 'failed'` and dropped the rest, so an
-- agent staring at a red X in the inbox had no way to tell a blocked
-- number from an expired template from an account-level cap.
--
-- Two changes:
--
--   1. `messages.error_code` / `error_title` / `error_details` — the
--      three pieces Meta sends, stored separately so the code stays
--      filterable and the details stay readable. All nullable: they are
--      only populated on a `failed` status and are deliberately NOT
--      cleared if a later non-failed status arrives for the same wamid
--      (rare, but Meta does not promise ordering), so the reason is
--      never lost to a race.
--
--   2. Nothing on `broadcast_recipients`. That table already has a
--      free-text `error_message` column (migration 001) which the
--      sender populates on synchronous API failures; the webhook now
--      writes "[code] title: details" into the same column for
--      asynchronous ones, so the broadcast detail page's existing
--      error column shows both without a schema change there.
--
-- No backfill is possible: the failure payloads that were already
-- received were discarded at the door.
--
-- Idempotent — safe to re-run.
-- ============================================================

ALTER TABLE messages
  ADD COLUMN IF NOT EXISTS error_code INTEGER,
  ADD COLUMN IF NOT EXISTS error_title TEXT,
  ADD COLUMN IF NOT EXISTS error_details TEXT;

COMMENT ON COLUMN messages.error_code IS
  'Meta''s numeric error code from a failed status webhook (errors[0].code). '
  'NULL unless the message failed. Not cleared by a later status update.';

COMMENT ON COLUMN messages.error_title IS
  'Meta''s short error label from a failed status webhook (errors[0].title). '
  'NULL unless the message failed.';

COMMENT ON COLUMN messages.error_details IS
  'Meta''s human-readable explanation from a failed status webhook '
  '(errors[0].error_data.details). NULL unless the message failed and Meta '
  'supplied details.';


-- ------------------------------------------------------------
-- MIGRATION: 043_storage_scoped_select.sql
-- ------------------------------------------------------------
DROP POLICY IF EXISTS "Avatars are publicly readable" ON storage.objects;
DROP POLICY IF EXISTS "Flow media is publicly readable" ON storage.objects;
DROP POLICY IF EXISTS "Chat media is publicly readable" ON storage.objects;

DROP POLICY IF EXISTS "Users can read their own avatar" ON storage.objects;
CREATE POLICY "Users can read their own avatar"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'avatars'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

DROP POLICY IF EXISTS "Members can read flow media" ON storage.objects;
CREATE POLICY "Members can read flow media"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'flow-media'
    AND (
      EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = auth.uid()
          AND ('account-' || p.account_id::text) = (storage.foldername(name))[1]
      )
      OR auth.uid()::text = (storage.foldername(name))[1]
    )
  );

DROP POLICY IF EXISTS "Members can read chat media" ON storage.objects;
CREATE POLICY "Members can read chat media"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'chat-media'
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid()
        AND ('account-' || p.account_id::text) = (storage.foldername(name))[1]
    )
  );


-- ------------------------------------------------------------
-- MIGRATION: 044_internal_definer_grants.sql
-- ------------------------------------------------------------
REVOKE ALL ON FUNCTION public._bcast_bump(UUID, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._bcast_bump(UUID, TEXT, INTEGER) TO service_role;

REVOKE ALL ON FUNCTION public.recompute_broadcast_counts(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.recompute_broadcast_counts(UUID) TO service_role;

REVOKE ALL ON FUNCTION public.claim_ai_reply_slot(UUID, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_ai_reply_slot(UUID, INTEGER) TO service_role;

REVOKE ALL ON FUNCTION public.record_webhook_failure(UUID, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_webhook_failure(UUID, INTEGER) TO service_role;

REVOKE ALL ON FUNCTION public.merge_duplicate_contacts() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.merge_duplicate_contacts() TO service_role;

REVOKE ALL ON FUNCTION public.merge_duplicate_conversations() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.merge_duplicate_conversations() TO service_role;


-- ------------------------------------------------------------
-- MIGRATION: 045_automation_wait_for_reply.sql
-- ------------------------------------------------------------
-- ============================================================
-- 045_automation_wait_for_reply
--
-- Lets a Send Buttons / Send List automation step park the run until
-- the customer replies. Before this, an automation ran every step in a
-- single pass, so an If/Else placed after a Send Buttons step was
-- evaluated against the message that STARTED the run ("Hii"), never
-- against the button the customer then tapped. The tap arrived as a
-- brand-new inbound with nothing waiting for it.
--
-- The parked run reuses `automation_pending_executions`, the queue the
-- time-based `wait` step already uses — it records exactly what a
-- resume needs (scope, next position, context). Three new statuses:
--
--   awaiting_reply  parked at a `wait_for_reply` step; the webhook
--                   resumes it with the contact's next inbound. For
--                   these rows `run_at` is the reply DEADLINE (24h,
--                   WhatsApp's customer-service window), not a due
--                   time — the cron's due-drain only ever reads
--                   `status = 'pending'`, so it never resumes them.
--   expired         the deadline passed with no reply (or the
--                   automation was paused while waiting).
--   superseded      a newer awaiting_reply run for the same contact
--                   replaced it — the newest menu wins.
--
-- The CHECK was declared inline in 006, so Postgres named it
-- `automation_pending_executions_status_check`.
-- ============================================================

ALTER TABLE automation_pending_executions
  DROP CONSTRAINT IF EXISTS automation_pending_executions_status_check;

ALTER TABLE automation_pending_executions
  ADD CONSTRAINT automation_pending_executions_status_check
  CHECK (status IN (
    'pending', 'running', 'done', 'failed',
    'awaiting_reply', 'expired', 'superseded'
  ));

-- The webhook looks up a contact's waiting run on every inbound
-- message, so keep that lookup indexed and tiny.
CREATE INDEX IF NOT EXISTS idx_automation_pending_awaiting_reply
  ON automation_pending_executions(account_id, contact_id)
  WHERE status = 'awaiting_reply';


-- ------------------------------------------------------------
-- MIGRATION: 046_ai_openai_compatible.sql
-- ------------------------------------------------------------
-- ============================================================
-- 046_ai_openai_compatible.sql — configurable OpenAI-compatible chat APIs
-- ============================================================

ALTER TABLE ai_configs
  ADD COLUMN IF NOT EXISTS base_url text;

ALTER TABLE ai_configs
  DROP CONSTRAINT IF EXISTS ai_configs_provider_check;

ALTER TABLE ai_configs
  ADD CONSTRAINT ai_configs_provider_check
  CHECK (provider IN ('openai', 'anthropic', 'openai_compatible'));

ALTER TABLE ai_configs
  DROP CONSTRAINT IF EXISTS ai_configs_openai_compatible_base_url_check;

ALTER TABLE ai_configs
  ADD CONSTRAINT ai_configs_openai_compatible_base_url_check
  CHECK (
    provider <> 'openai_compatible'
    OR (base_url IS NOT NULL AND btrim(base_url) <> '')
  );

ALTER TABLE ai_usage_log
  DROP CONSTRAINT IF EXISTS ai_usage_log_provider_check;

ALTER TABLE ai_usage_log
  ADD CONSTRAINT ai_usage_log_provider_check
  CHECK (provider IN ('openai', 'anthropic', 'openai_compatible'));


-- ------------------------------------------------------------
-- MIGRATION: 047_woodesk_channels_tasks_segments.sql
-- ------------------------------------------------------------
-- ============================================================
-- 047_woodesk_channels_tasks_segments
--
-- Woodesk Comercial — first additive slice of the pilot:
--   * accounts.segment        — which sales vertical seeds the funnel
--   * whatsapp_config.provider— connector id (only 'meta' is live)
--   * whatsapp_channels       — N numbers per account (future-facing)
--   * tasks                   — follow-up tasks / reminders
--   * deal_events             — immutable deal history (stage changes)
--   * deals.{origin,loss_reason,lost_at,next_action_at}
--
-- Everything here is ADDITIVE and idempotent. `whatsapp_config` keeps
-- working untouched; `whatsapp_channels` is backfilled 1:1 and only
-- becomes authoritative in a later migration. No existing row,
-- policy, grant or column is dropped.
--
-- RLS mirrors migration 017: viewer = read, agent = operational
-- writes, admin = settings-class, all via is_account_member().
-- ============================================================

-- ============================================================
-- accounts.segment — sales vertical
-- ============================================================
ALTER TABLE accounts
  ADD COLUMN IF NOT EXISTS segment TEXT NOT NULL DEFAULT 'generico';

ALTER TABLE accounts
  DROP CONSTRAINT IF EXISTS accounts_segment_check;
ALTER TABLE accounts
  ADD CONSTRAINT accounts_segment_check
  CHECK (segment IN ('imobiliarias', 'home_care', 'servicos', 'generico'));

-- ============================================================
-- whatsapp_config.provider — connector id (meta | evolution | wuzapi)
-- ============================================================
ALTER TABLE whatsapp_config
  ADD COLUMN IF NOT EXISTS provider TEXT NOT NULL DEFAULT 'meta';

ALTER TABLE whatsapp_config
  DROP CONSTRAINT IF EXISTS whatsapp_config_provider_check;
ALTER TABLE whatsapp_config
  ADD CONSTRAINT whatsapp_config_provider_check
  CHECK (provider IN ('meta', 'evolution', 'wuzapi'));

-- ============================================================
-- whatsapp_channels — multiple numbers per account
-- ============================================================
CREATE TABLE IF NOT EXISTS whatsapp_channels (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  -- Stable identifier/sender-of-record for audit; not used for tenancy.
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  provider TEXT NOT NULL DEFAULT 'meta'
    CHECK (provider IN ('meta', 'evolution', 'wuzapi')),
  name TEXT NOT NULL DEFAULT 'WhatsApp',
  phone_number_id TEXT,
  waba_id TEXT,
  -- Encrypted at rest (AES-256-GCM, see whatsapp/encryption.ts).
  access_token TEXT,
  verify_token TEXT,
  connection_state TEXT NOT NULL DEFAULT 'disconnected'
    CHECK (connection_state IN ('connected', 'disconnected', 'error')),
  last_error TEXT,
  mirror_inbound_media BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_channels_account
  ON whatsapp_channels(account_id);

-- The inbound webhook resolves a channel by phone_number_id, so it must
-- be globally unique when set (partial index allows NULL for channels
-- that are not yet paired).
CREATE UNIQUE INDEX IF NOT EXISTS idx_whatsapp_channels_phone_number_id
  ON whatsapp_channels(phone_number_id)
  WHERE phone_number_id IS NOT NULL;

ALTER TABLE whatsapp_channels ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS whatsapp_channels_select ON whatsapp_channels;
DROP POLICY IF EXISTS whatsapp_channels_insert ON whatsapp_channels;
DROP POLICY IF EXISTS whatsapp_channels_update ON whatsapp_channels;
DROP POLICY IF EXISTS whatsapp_channels_delete ON whatsapp_channels;
CREATE POLICY whatsapp_channels_select ON whatsapp_channels
  FOR SELECT USING (is_account_member(account_id));
CREATE POLICY whatsapp_channels_insert ON whatsapp_channels
  FOR INSERT WITH CHECK (is_account_member(account_id, 'admin'));
CREATE POLICY whatsapp_channels_update ON whatsapp_channels
  FOR UPDATE USING (is_account_member(account_id, 'admin'));
CREATE POLICY whatsapp_channels_delete ON whatsapp_channels
  FOR DELETE USING (is_account_member(account_id, 'admin'));

-- Backfill: one channel per existing whatsapp_config, only for accounts
-- that have no channels yet (re-run safe).
INSERT INTO whatsapp_channels (
  account_id, user_id, provider, name, phone_number_id, waba_id,
  access_token, verify_token, connection_state, mirror_inbound_media
)
SELECT
  wc.account_id,
  wc.user_id,
  COALESCE(wc.provider, 'meta'),
  'WhatsApp',
  wc.phone_number_id,
  wc.waba_id,
  wc.access_token,
  wc.verify_token,
  CASE WHEN wc.status = 'connected' THEN 'connected' ELSE 'disconnected' END,
  COALESCE(wc.mirror_inbound_media, TRUE)
FROM whatsapp_config wc
WHERE wc.account_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM whatsapp_channels c WHERE c.account_id = wc.account_id
  );

-- ============================================================
-- tasks — follow-up tasks / reminders
-- ============================================================
CREATE TABLE IF NOT EXISTS tasks (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  assigned_to UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  contact_id UUID REFERENCES contacts(id) ON DELETE CASCADE,
  conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
  deal_id UUID REFERENCES deals(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  notes TEXT,
  due_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'done', 'canceled')),
  priority TEXT NOT NULL DEFAULT 'normal'
    CHECK (priority IN ('low', 'normal', 'high')),
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tasks_account ON tasks(account_id);
CREATE INDEX IF NOT EXISTS idx_tasks_due_at ON tasks(account_id, due_at);
CREATE INDEX IF NOT EXISTS idx_tasks_assigned ON tasks(account_id, assigned_to);
CREATE INDEX IF NOT EXISTS idx_tasks_deal ON tasks(deal_id);
CREATE INDEX IF NOT EXISTS idx_tasks_contact ON tasks(contact_id);

ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tasks_select ON tasks;
DROP POLICY IF EXISTS tasks_insert ON tasks;
DROP POLICY IF EXISTS tasks_update ON tasks;
DROP POLICY IF EXISTS tasks_delete ON tasks;
CREATE POLICY tasks_select ON tasks
  FOR SELECT USING (is_account_member(account_id));
CREATE POLICY tasks_insert ON tasks
  FOR INSERT WITH CHECK (is_account_member(account_id, 'agent'));
CREATE POLICY tasks_update ON tasks
  FOR UPDATE USING (is_account_member(account_id, 'agent'));
CREATE POLICY tasks_delete ON tasks
  FOR DELETE USING (is_account_member(account_id, 'agent'));

-- ============================================================
-- deal_events — immutable deal history (stage changes + lifecycle)
-- ============================================================
CREATE TABLE IF NOT EXISTS deal_events (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  deal_id UUID NOT NULL REFERENCES deals(id) ON DELETE CASCADE,
  actor_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  from_stage_id UUID REFERENCES pipeline_stages(id) ON DELETE SET NULL,
  to_stage_id UUID REFERENCES pipeline_stages(id) ON DELETE SET NULL,
  metadata JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_deal_events_deal
  ON deal_events(deal_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_deal_events_account
  ON deal_events(account_id);

ALTER TABLE deal_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS deal_events_select ON deal_events;
DROP POLICY IF EXISTS deal_events_insert ON deal_events;
CREATE POLICY deal_events_select ON deal_events
  FOR SELECT USING (is_account_member(account_id));
CREATE POLICY deal_events_insert ON deal_events
  FOR INSERT WITH CHECK (is_account_member(account_id, 'agent'));

-- ============================================================
-- deals — funnel attributes for the commercial segment
-- ============================================================
ALTER TABLE deals
  ADD COLUMN IF NOT EXISTS origin TEXT;
ALTER TABLE deals
  ADD COLUMN IF NOT EXISTS loss_reason TEXT;
ALTER TABLE deals
  ADD COLUMN IF NOT EXISTS lost_at TIMESTAMPTZ;
ALTER TABLE deals
  ADD COLUMN IF NOT EXISTS next_action_at TIMESTAMPTZ;

-- ============================================================
-- updated_at triggers (reuse update_updated_at_column from 001)
-- ============================================================
DROP TRIGGER IF EXISTS set_updated_at ON whatsapp_channels;
CREATE TRIGGER set_updated_at BEFORE UPDATE ON whatsapp_channels
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS set_updated_at ON tasks;
CREATE TRIGGER set_updated_at BEFORE UPDATE ON tasks
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================================
-- Realtime for tasks (UI live updates), idempotent
-- ============================================================
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'tasks'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE tasks;
  END IF;
END $$;


-- ------------------------------------------------------------
-- MIGRATION: 048_woodesk_saas_platform.sql
-- ------------------------------------------------------------
-- ============================================================
-- 048_woodesk_saas_platform
--
-- Woodesk Comercial — Stage 3: SaaS multi-tenancy & platform foundation:
--   * platform_members   — Mega Admins (platform operators at Wootech)
--   * plans              — Product subscription tiers
--   * plan_limits        — Resource caps per tier
--   * subscriptions      — Tenant plan assignments and lifecycle
--   * usage_counters     — Metered consumption (tokens, contacts, etc.)
--   * audit_log          — Administrative audit trail
--
-- ADDITIVE and IDEMPOTENT. Follows 017 and 047 conventions.
-- ============================================================

-- ============================================================
-- 1. Helper: check platform membership
-- ============================================================
CREATE TABLE IF NOT EXISTS platform_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'mega_admin' CHECK (role IN ('mega_admin', 'support')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT platform_members_user_id_key UNIQUE (user_id)
);

CREATE OR REPLACE FUNCTION is_platform_member(required_role TEXT DEFAULT 'support')
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM platform_members
    WHERE user_id = auth.uid()
      AND (
        required_role = 'support'
        OR (required_role = 'mega_admin' AND role = 'mega_admin')
      )
  );
$$;

ALTER TABLE platform_members ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS platform_members_select ON platform_members;
DROP POLICY IF EXISTS platform_members_all ON platform_members;
CREATE POLICY platform_members_select ON platform_members
  FOR SELECT USING (is_platform_member('support'));
CREATE POLICY platform_members_all ON platform_members
  FOR ALL USING (is_platform_member('mega_admin'));

-- ============================================================
-- 2. Plans and limits
-- ============================================================
CREATE TABLE IF NOT EXISTS plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS plan_limits (
  plan_id UUID PRIMARY KEY REFERENCES plans(id) ON DELETE CASCADE,
  max_users INTEGER NOT NULL DEFAULT 5,
  max_channels INTEGER NOT NULL DEFAULT 1,
  max_automations INTEGER NOT NULL DEFAULT 10,
  max_contacts INTEGER NOT NULL DEFAULT 1000,
  max_ai_tokens_monthly INTEGER NOT NULL DEFAULT 100000,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE plan_limits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS plans_select ON plans;
DROP POLICY IF EXISTS plans_admin ON plans;
CREATE POLICY plans_select ON plans FOR SELECT USING (TRUE);
CREATE POLICY plans_admin ON plans FOR ALL USING (is_platform_member('mega_admin'));

DROP POLICY IF EXISTS plan_limits_select ON plan_limits;
DROP POLICY IF EXISTS plan_limits_admin ON plan_limits;
CREATE POLICY plan_limits_select ON plan_limits FOR SELECT USING (TRUE);
CREATE POLICY plan_limits_admin ON plan_limits FOR ALL USING (is_platform_member('mega_admin'));

-- Seed default plans if table is empty
INSERT INTO plans (code, name, description, is_active)
VALUES
  ('starter', 'Woodesk Starter', 'Plano de entrada para corretores autônomos e pequenas equipes.', TRUE),
  ('pro', 'Woodesk Pro', 'Plano profissional com multi-canais, automações avançadas e IA.', TRUE),
  ('enterprise', 'Woodesk Enterprise', 'Operação imobiliária de grande porte com limites personalizados.', TRUE)
ON CONFLICT (code) DO NOTHING;

INSERT INTO plan_limits (plan_id, max_users, max_channels, max_automations, max_contacts, max_ai_tokens_monthly)
SELECT id, 3, 1, 5, 1000, 50000 FROM plans WHERE code = 'starter'
ON CONFLICT (plan_id) DO NOTHING;

INSERT INTO plan_limits (plan_id, max_users, max_channels, max_automations, max_contacts, max_ai_tokens_monthly)
SELECT id, 10, 3, 25, 10000, 250000 FROM plans WHERE code = 'pro'
ON CONFLICT (plan_id) DO NOTHING;

INSERT INTO plan_limits (plan_id, max_users, max_channels, max_automations, max_contacts, max_ai_tokens_monthly)
SELECT id, 50, 10, 100, 100000, 1000000 FROM plans WHERE code = 'enterprise'
ON CONFLICT (plan_id) DO NOTHING;

-- ============================================================
-- 3. Subscriptions (tenant plan binding)
-- ============================================================
CREATE TABLE IF NOT EXISTS subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  plan_id UUID NOT NULL REFERENCES plans(id),
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'trial', 'past_due', 'suspended', 'canceled')),
  current_period_start TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  current_period_end TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '30 days'),
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT subscriptions_account_id_key UNIQUE (account_id)
);

ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS subscriptions_select ON subscriptions;
DROP POLICY IF EXISTS subscriptions_admin ON subscriptions;

CREATE POLICY subscriptions_select ON subscriptions
  FOR SELECT USING (is_account_member(account_id) OR is_platform_member('support'));

CREATE POLICY subscriptions_admin ON subscriptions
  FOR ALL USING (is_platform_member('mega_admin'));

-- ============================================================
-- 4. Usage counters (metered consumption)
-- ============================================================
CREATE TABLE IF NOT EXISTS usage_counters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  metric TEXT NOT NULL,
  period_key TEXT NOT NULL,
  count BIGINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT usage_counters_account_metric_period_key UNIQUE (account_id, metric, period_key)
);

CREATE INDEX IF NOT EXISTS idx_usage_counters_account ON usage_counters(account_id);

ALTER TABLE usage_counters ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS usage_counters_select ON usage_counters;
DROP POLICY IF EXISTS usage_counters_admin ON usage_counters;

CREATE POLICY usage_counters_select ON usage_counters
  FOR SELECT USING (is_account_member(account_id) OR is_platform_member('support'));

CREATE POLICY usage_counters_admin ON usage_counters
  FOR ALL USING (is_platform_member('mega_admin'));

-- ============================================================
-- 5. Audit log
-- ============================================================
CREATE TABLE IF NOT EXISTS audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
  actor_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT,
  details JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_log_account ON audit_log(account_id);
CREATE INDEX IF NOT EXISTS idx_audit_log_created_at ON audit_log(created_at DESC);

ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS audit_log_select ON audit_log;
DROP POLICY IF EXISTS audit_log_insert ON audit_log;

CREATE POLICY audit_log_select ON audit_log
  FOR SELECT USING (
    (account_id IS NOT NULL AND is_account_member(account_id, 'admin'))
    OR is_platform_member('support')
  );

CREATE POLICY audit_log_insert ON audit_log
  FOR INSERT WITH CHECK (
    (account_id IS NOT NULL AND is_account_member(account_id, 'admin'))
    OR is_platform_member('support')
  );


-- ------------------------------------------------------------
-- MIGRATION: 049_woodesk_resellers.sql
-- ------------------------------------------------------------
-- ============================================================
-- 049_woodesk_resellers
--
-- Woodesk Comercial — Stage 4: Reseller multi-tenancy & Super Admin:
--   * resellers         — Partner reseller organizations
--   * reseller_members  — Super Admins and support agents per reseller
--   * accounts.reseller_id — Binding customer accounts to their partner
--
-- Strict multi-tenant isolation via RLS. ADDITIVE & IDEMPOTENT.
-- ============================================================

-- ============================================================
-- 1. Resellers and membership
-- ============================================================
CREATE TABLE IF NOT EXISTS resellers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  document TEXT,
  contact_email TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'trial')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS reseller_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reseller_id UUID NOT NULL REFERENCES resellers(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'super_admin' CHECK (role IN ('super_admin', 'support')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT reseller_members_unique UNIQUE (reseller_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_reseller_members_user ON reseller_members(user_id);
CREATE INDEX IF NOT EXISTS idx_reseller_members_reseller ON reseller_members(reseller_id);

-- ============================================================
-- 2. Link accounts to their reseller
-- ============================================================
ALTER TABLE accounts
  ADD COLUMN IF NOT EXISTS reseller_id UUID REFERENCES resellers(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_accounts_reseller ON accounts(reseller_id);

-- ============================================================
-- 3. Security helper & RLS
-- ============================================================
CREATE OR REPLACE FUNCTION is_reseller_member(target_reseller_id UUID, required_role TEXT DEFAULT 'support')
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM reseller_members
    WHERE reseller_id = target_reseller_id
      AND user_id = auth.uid()
      AND (
        required_role = 'support'
        OR (required_role = 'super_admin' AND role = 'super_admin')
      )
  );
$$;

ALTER TABLE resellers ENABLE ROW LEVEL SECURITY;
ALTER TABLE reseller_members ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS resellers_select ON resellers;
DROP POLICY IF EXISTS resellers_admin ON resellers;

CREATE POLICY resellers_select ON resellers
  FOR SELECT USING (
    is_reseller_member(id, 'support')
    OR (SELECT is_platform_member('support'))
  );

CREATE POLICY resellers_admin ON resellers
  FOR ALL USING (
    is_reseller_member(id, 'super_admin')
    OR (SELECT is_platform_member('mega_admin'))
  );

DROP POLICY IF EXISTS reseller_members_select ON reseller_members;
DROP POLICY IF EXISTS reseller_members_admin ON reseller_members;

CREATE POLICY reseller_members_select ON reseller_members
  FOR SELECT USING (
    is_reseller_member(reseller_id, 'support')
    OR (SELECT is_platform_member('support'))
  );

CREATE POLICY reseller_members_admin ON reseller_members
  FOR ALL USING (
    is_reseller_member(reseller_id, 'super_admin')
    OR (SELECT is_platform_member('mega_admin'))
  );

-- Allow reseller members to view customer accounts assigned to their dealership
DROP POLICY IF EXISTS accounts_reseller_select ON accounts;
CREATE POLICY accounts_reseller_select ON accounts
  FOR SELECT USING (
    reseller_id IS NOT NULL AND is_reseller_member(reseller_id, 'support')
  );


-- ------------------------------------------------------------
-- MIGRATION: 050_woodesk_whitelabel_licenses.sql
-- ------------------------------------------------------------
-- ============================================================
-- 050_woodesk_whitelabel_licenses
--
-- Woodesk Comercial — Stage 5: White Label, Custom Domains & Offline Licensing:
--   * licenses        — Installation license records with offline grace period
--   * brand_settings  — Dynamic white label visual identity per reseller/tenant
--
-- ADDITIVE & IDEMPOTENT.
-- ============================================================

-- ============================================================
-- 1. Installation Licenses
-- ============================================================
CREATE TABLE IF NOT EXISTS licenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  installation_id TEXT NOT NULL UNIQUE,
  reseller_id UUID REFERENCES resellers(id) ON DELETE SET NULL,
  license_key TEXT NOT NULL,
  plan_code TEXT NOT NULL DEFAULT 'enterprise',
  valid_until TIMESTAMPTZ NOT NULL,
  grace_period_days INTEGER NOT NULL DEFAULT 14,
  signature TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE licenses ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS licenses_select ON licenses;
DROP POLICY IF EXISTS licenses_admin ON licenses;

CREATE POLICY licenses_select ON licenses
  FOR SELECT USING (
    (reseller_id IS NOT NULL AND is_reseller_member(reseller_id, 'support'))
    OR (SELECT is_platform_member('support'))
  );

CREATE POLICY licenses_admin ON licenses
  FOR ALL USING ((SELECT is_platform_member('mega_admin')));

-- ============================================================
-- 2. Dynamic Brand Settings (White Label)
-- ============================================================
CREATE TABLE IF NOT EXISTS brand_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scope_type TEXT NOT NULL CHECK (scope_type IN ('platform', 'reseller', 'account')),
  scope_id UUID NOT NULL,
  brand_name TEXT NOT NULL,
  short_name TEXT NOT NULL,
  logo_url TEXT,
  favicon_url TEXT,
  primary_color TEXT DEFAULT '#2563eb',
  custom_domain TEXT UNIQUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT brand_settings_scope_unique UNIQUE (scope_type, scope_id)
);

CREATE INDEX IF NOT EXISTS idx_brand_settings_custom_domain ON brand_settings(custom_domain);

ALTER TABLE brand_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS brand_settings_select ON brand_settings;
DROP POLICY IF EXISTS brand_settings_admin ON brand_settings;

CREATE POLICY brand_settings_select ON brand_settings
  FOR SELECT USING (TRUE);

CREATE POLICY brand_settings_admin ON brand_settings
  FOR ALL USING (
    (scope_type = 'platform' AND (SELECT is_platform_member('mega_admin')))
    OR (scope_type = 'reseller' AND is_reseller_member(scope_id, 'super_admin'))
    OR (scope_type = 'account' AND is_account_member(scope_id, 'admin'))
  );


-- ------------------------------------------------------------
-- MIGRATION: 051_stack_licenses.sql
-- ------------------------------------------------------------
-- ============================================================
-- 051_stack_licenses
--
-- Woodesk Comercial — Stage 6: Stack licenses for hosted and
-- self-hosted installations:
--   * stack_licenses  — issued licenses (JTI-keyed, offline grace)
--   * license_denials — denial evidence served to revoked/expired stacks
--   * stacks          — registered installations and heartbeats
--
-- Control-plane tables: service_role performs all writes (bypasses
-- RLS); platform members get read-only access.
-- ADDITIVE & IDEMPOTENT. Follows 048–050 conventions.
-- ============================================================

-- ============================================================
-- 1. Licenses
-- ============================================================
CREATE TABLE IF NOT EXISTS stack_licenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reseller_id UUID NOT NULL REFERENCES resellers(id) ON DELETE CASCADE,
  installation_id TEXT NOT NULL,
  jti UUID NOT NULL UNIQUE,
  license_key TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('hosted', 'self_hosted')),
  valid_until TIMESTAMPTZ NOT NULL,
  grace_period_days INTEGER NOT NULL DEFAULT 0,
  features JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked', 'expired')),
  issued_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ,
  revoked_reason TEXT
);

CREATE INDEX IF NOT EXISTS idx_stack_licenses_reseller ON stack_licenses(reseller_id);
CREATE INDEX IF NOT EXISTS idx_stack_licenses_status ON stack_licenses(status);

COMMENT ON TABLE stack_licenses IS
  'Licenses issued by resellers/platform to stack installations; JTI is the offline-validation identity.';
COMMENT ON COLUMN stack_licenses.features IS
  'Feature entitlements granted by this license (JSON object).';
COMMENT ON COLUMN stack_licenses.grace_period_days IS
  'Days a self-hosted stack may keep running past valid_until while offline.';

-- ============================================================
-- 2. Denials
-- ============================================================
CREATE TABLE IF NOT EXISTS license_denials (
  jti UUID PRIMARY KEY,
  license_id UUID REFERENCES stack_licenses(id) ON DELETE CASCADE,
  revoked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reason TEXT
);

COMMENT ON TABLE license_denials IS
  'Denylist entries for revoked/expired JTIs, consulted by stacks during offline validation.';

-- ============================================================
-- 3. Stacks
-- ============================================================
CREATE TABLE IF NOT EXISTS stacks (
  installation_id TEXT PRIMARY KEY,
  reseller_id UUID NOT NULL REFERENCES resellers(id) ON DELETE CASCADE,
  license_id UUID REFERENCES stack_licenses(id),
  mode TEXT NOT NULL CHECK (mode IN ('hosted', 'self_hosted')),
  app_version TEXT,
  host TEXT,
  last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'locked', 'unknown')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_stacks_reseller ON stacks(reseller_id);
CREATE INDEX IF NOT EXISTS idx_stacks_last_seen ON stacks(last_seen);

COMMENT ON TABLE stacks IS
  'Registered stack installations with heartbeat and license binding.';

-- ============================================================
-- 4. RLS
--
-- Service_role bypasses RLS (Supabase default) and owns every
-- write path — no client INSERT/UPDATE/DELETE policies, matching
-- the automation_logs / flow_runs convention in 017. Platform
-- members may read.
-- ============================================================
ALTER TABLE stack_licenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE license_denials ENABLE ROW LEVEL SECURITY;
ALTER TABLE stacks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS stack_licenses_select ON stack_licenses;
CREATE POLICY stack_licenses_select ON stack_licenses
  FOR SELECT USING ((SELECT is_platform_member('support')));

DROP POLICY IF EXISTS license_denials_select ON license_denials;
CREATE POLICY license_denials_select ON license_denials
  FOR SELECT USING ((SELECT is_platform_member('support')));

DROP POLICY IF EXISTS stacks_select ON stacks;
CREATE POLICY stacks_select ON stacks
  FOR SELECT USING ((SELECT is_platform_member('support')));


-- ------------------------------------------------------------
-- MIGRATION: 052_reseller_data_sources.sql
-- ------------------------------------------------------------
-- ============================================================
-- 052_reseller_data_sources
--
-- Per-reseller outbound data-source credentials (own Supabase
-- project and optional MinIO). Secrets are AES-256-GCM encrypted
-- app-side (src/lib/crypto/secrets.ts) before storage; the DEK is
-- wrapped by the platform master key.
--
-- Control-plane table: reseller super_admins write their own row;
-- reads of *_enc columns are service_role only (masked reads are
-- handled by the API, not by RLS).
-- ADDITIVE & IDEMPOTENT. Follows 048–050 conventions.
-- ============================================================

CREATE TABLE IF NOT EXISTS reseller_data_sources (
  reseller_id UUID PRIMARY KEY REFERENCES resellers(id) ON DELETE CASCADE,
  supabase_url TEXT NOT NULL,
  supabase_anon_key_enc TEXT NOT NULL,
  supabase_service_role_key_enc TEXT NOT NULL,
  dek_wrapped TEXT NOT NULL,
  storage_provider TEXT NOT NULL DEFAULT 'supabase' CHECK (storage_provider IN ('supabase', 'minio')),
  minio_endpoint TEXT,
  minio_region TEXT,
  minio_bucket TEXT,
  minio_access_key_enc TEXT,
  minio_secret_key_enc TEXT,
  status TEXT NOT NULL DEFAULT 'untested' CHECK (status IN ('untested', 'ok', 'error')),
  last_tested_at TIMESTAMPTZ,
  last_test_result JSONB,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT reseller_data_sources_minio_check CHECK (
    storage_provider <> 'minio'
    OR (
      minio_endpoint IS NOT NULL
      AND minio_bucket IS NOT NULL
      AND minio_access_key_enc IS NOT NULL
      AND minio_secret_key_enc IS NOT NULL
    )
  )
);

COMMENT ON TABLE reseller_data_sources IS
  'Per-reseller outbound data-source credentials; *_enc values are AES-256-GCM ciphertexts, dek_wrapped is the DEK wrapped by the platform master key.';

-- updated_at trigger (reuse update_updated_at_column from 001)
DROP TRIGGER IF EXISTS set_updated_at ON reseller_data_sources;
CREATE TRIGGER set_updated_at BEFORE UPDATE ON reseller_data_sources
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================================
-- RLS
--
-- INSERT/UPDATE: own reseller, super_admin role (049 helper).
-- SELECT: denied to every client role — encrypted columns never
-- leave PostgREST unmasked; service_role bypasses RLS entirely.
-- No DELETE policy — removal is service_role only.
-- ============================================================
ALTER TABLE reseller_data_sources ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS reseller_data_sources_insert ON reseller_data_sources;
DROP POLICY IF EXISTS reseller_data_sources_update ON reseller_data_sources;
DROP POLICY IF EXISTS reseller_data_sources_select ON reseller_data_sources;

CREATE POLICY reseller_data_sources_insert ON reseller_data_sources
  FOR INSERT WITH CHECK (is_reseller_member(reseller_id, 'super_admin'));

CREATE POLICY reseller_data_sources_update ON reseller_data_sources
  FOR UPDATE USING (is_reseller_member(reseller_id, 'super_admin'))
  WITH CHECK (is_reseller_member(reseller_id, 'super_admin'));

CREATE POLICY reseller_data_sources_select ON reseller_data_sources
  FOR SELECT USING (FALSE);


-- ------------------------------------------------------------
-- MIGRATION: 053_tenant_hosts.sql
-- ------------------------------------------------------------
-- ============================================================
-- 053_tenant_hosts
--
-- Host registry mapping custom domains / platform hostnames to
-- their owning scope. `platform` rows point at the control plane
-- itself (reseller_id NULL); `reseller` rows map a reseller host.
--
-- Control-plane table: service_role owns writes (bypasses RLS);
-- platform members get read-only access.
-- ADDITIVE & IDEMPOTENT. Follows 048–050 conventions.
-- ============================================================

CREATE TABLE IF NOT EXISTS tenant_hosts (
  host TEXT PRIMARY KEY,
  reseller_id UUID REFERENCES resellers(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('platform', 'reseller')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT tenant_hosts_lowercase_check CHECK (host = lower(host)),
  CONSTRAINT tenant_hosts_kind_scope_check CHECK (
    (kind = 'platform' AND reseller_id IS NULL)
    OR (kind = 'reseller' AND reseller_id IS NOT NULL)
  )
);

COMMENT ON TABLE tenant_hosts IS
  'Hostname registry: platform hostnames (reseller_id NULL) and reseller-owned custom hosts.';

-- ============================================================
-- RLS
--
-- Service_role bypasses RLS (Supabase default) and owns every
-- write path — no client INSERT/UPDATE/DELETE policies. Platform
-- members may read.
-- ============================================================
ALTER TABLE tenant_hosts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_hosts_select ON tenant_hosts;
CREATE POLICY tenant_hosts_select ON tenant_hosts
  FOR SELECT USING ((SELECT is_platform_member('support')));


-- ------------------------------------------------------------
-- MIGRATION: 054_whatsapp_config_app_secret.sql
-- ------------------------------------------------------------
-- ============================================================
-- 054_whatsapp_config_app_secret.sql
-- Add encrypted app_secret to whatsapp_config for Meta webhook verification via UI
-- ============================================================

ALTER TABLE whatsapp_config ADD COLUMN IF NOT EXISTS app_secret TEXT;

COMMENT ON COLUMN whatsapp_config.app_secret IS
  'Encrypted Meta App Secret (AES-256-GCM) configured via Settings UI for HMAC webhook signature verification.';


-- ------------------------------------------------------------
-- MIGRATION: 055_default_currency_brl.sql
-- ------------------------------------------------------------
-- ============================================================
-- 051_default_currency_brl
--
-- Atualiza a moeda padrão da plataforma e do pipeline para Real (BRL / R$).
-- ============================================================

ALTER TABLE accounts
  ALTER COLUMN default_currency SET DEFAULT 'BRL';

UPDATE accounts
  SET default_currency = 'BRL'
  WHERE default_currency = 'USD' OR default_currency IS NULL;


-- ------------------------------------------------------------
-- MIGRATION: 056_n8n_integrations.sql
-- ------------------------------------------------------------
-- ============================================================
-- 056_n8n_integrations.sql — Native n8n integration
--
-- Lets each account connect ITS OWN n8n instance (URL + API key) and
-- subscribe the workflows it cares about to CRM events. This is the
-- first-class version of what `docs/integrations/n8n.md` used to
-- describe as a manual exercise: point n8n at a Woodesk webhook by
-- hand. Now the account registers its instance once, picks workflows
-- from a live list, and Woodesk dispatches CRM events straight to the
-- matching n8n workflow webhooks.
--
-- Design notes
--   - Account-scoped, never user-scoped (same as `webhook_endpoints`).
--     ONE connection per account (`n8n_connections.account_id` is
--     UNIQUE): the "each client registers its own url and password"
--     requirement. `created_by` records who registered it (audit);
--     ON DELETE SET NULL so removing a teammate doesn't drop the
--     integration.
--   - `api_key_enc` is the n8n API key. It is a bearer credential
--     that WE present to the customer's instance, so — exactly like
--     `webhook_endpoints.secret` and `ai_configs.api_key` — we need
--     the plaintext at call time and therefore store it
--     AES-256-GCM-encrypted at rest (same `encrypt()`/`decrypt()` as
--     `whatsapp_config.access_token`). The plaintext is never
--     returned to the browser; the UI only ever sees a masked tail.
--   - `base_url` is the customer's n8n root (e.g.
--     `https://n8n.suaempresa.com.br`). The API surface is always
--     `<base>/api/v1/...`; the webhook trigger surface is
--     `<base>/webhook/<path>`. Both are derived from this one column.
--   - `n8n_workflows` is the SELECTION: which of the customer's
--     workflows Woodesk may trigger, for which CRM events. The
--     trigger kind is detected from the workflow definition
--     (`src/lib/n8n/client.ts`). n8n's public API has NO
--     "run this workflow" endpoint — a workflow is started by its
--     trigger — so the only externally triggerable kind is a Webhook
--     node, whose path we store in `trigger_path` and POST to
--     (`<base>/webhook/<path>`). Schedule / manual / other kinds are
--     still selectable (the customer sees them and can activate them
--     from n8n) but they are not event-driven from Woodesk.
--   - `events[]` is the subscription filter (free text[], validated in
--     the app layer against `src/lib/n8n/events.ts` — a new event type
--     is a code change, not a migration, mirroring scopes).
--   - `n8n_executions` is the dispatch log: one row per attempt,
--     with the HTTP status, error and duration. It gives the customer
--     (and support) an audit trail of what was pushed to their n8n.
--
-- RLS
--   Settings-class, mirroring `webhook_endpoints`: any member may
--   read the roster; only admin+ may create/update/delete. The
--   dispatch path uses the service-role client (there is no
--   `auth.uid()` in the webhook worker), so RLS is the guard for the
--   dashboard UI.
--
-- Idempotent — safe to run multiple times.
-- ============================================================

-- ------------------------------------------------------------
-- The customer's n8n instance + credentials (one per account).
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS n8n_connections (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id       uuid NOT NULL UNIQUE REFERENCES accounts(id) ON DELETE CASCADE,
  created_by       uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  base_url         text NOT NULL,             -- https://n8n.exemplo.com.br
  webhook_base_url text,                     -- optional override when WEBHOOK_URL != editor URL
  api_key_enc      text NOT NULL,             -- AES-256-GCM-encrypted n8n API key
  is_active        boolean NOT NULL DEFAULT true,
  last_verified_at timestamptz,               -- last successful connectivity check
  last_error       text,                      -- last failure reason (surfaced in the UI)
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS n8n_connections_account_id_idx
  ON n8n_connections (account_id);

ALTER TABLE n8n_connections ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS n8n_connections_select ON n8n_connections;
CREATE POLICY n8n_connections_select ON n8n_connections FOR SELECT
  USING (is_account_member(account_id));

DROP POLICY IF EXISTS n8n_connections_insert ON n8n_connections;
CREATE POLICY n8n_connections_insert ON n8n_connections FOR INSERT
  WITH CHECK (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS n8n_connections_update ON n8n_connections;
CREATE POLICY n8n_connections_update ON n8n_connections FOR UPDATE
  USING (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS n8n_connections_delete ON n8n_connections;
CREATE POLICY n8n_connections_delete ON n8n_connections FOR DELETE
  USING (is_account_member(account_id, 'admin'));

DROP TRIGGER IF EXISTS set_updated_at ON n8n_connections;
CREATE TRIGGER set_updated_at BEFORE UPDATE ON n8n_connections
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ------------------------------------------------------------
-- The selected workflows.
--
-- `workflow_id` is the customer's own n8n workflow id (n8n's string
-- id, e.g. "1a2B3cD4E5f6G"), NOT a Woodesk id — the customer
-- recognises it, and it is what the public API is called with.
-- Uniqueness is per account: two accounts may select the same
-- workflow id on their own instances.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS n8n_workflows (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id        uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  connection_id     uuid REFERENCES n8n_connections(id) ON DELETE CASCADE,
  created_by        uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  workflow_id       text NOT NULL,             -- id of the workflow in the customer's n8n
  name              text NOT NULL,
  is_active         boolean NOT NULL DEFAULT false, -- active IN n8n (not our subscription flag)
  trigger_type      text NOT NULL DEFAULT 'other'
                      CHECK (trigger_type IN ('webhook', 'schedule', 'manual', 'other')),
  trigger_path      text,                      -- webhook path (trigger_type = 'webhook')
  trigger_method    text NOT NULL DEFAULT 'POST'
                      CHECK (trigger_method IN ('GET', 'POST')),
  webhook_header_name  text,                  -- optional custom header for the webhook
  webhook_header_value_enc text,              -- AES-256-GCM-encrypted value of that header
  events            text[] NOT NULL DEFAULT '{}', -- CRM events this workflow reacts to
  is_enabled        boolean NOT NULL DEFAULT true, -- our subscription flag
  last_triggered_at timestamptz,
  trigger_count     integer NOT NULL DEFAULT 0,
  failure_count     integer NOT NULL DEFAULT 0, -- consecutive failures; reset to 0 on success
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT n8n_workflows_unique_workflow UNIQUE (account_id, workflow_id)
);

CREATE INDEX IF NOT EXISTS n8n_workflows_account_id_idx
  ON n8n_workflows (account_id);

ALTER TABLE n8n_workflows ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS n8n_workflows_select ON n8n_workflows;
CREATE POLICY n8n_workflows_select ON n8n_workflows FOR SELECT
  USING (is_account_member(account_id));

DROP POLICY IF EXISTS n8n_workflows_insert ON n8n_workflows;
CREATE POLICY n8n_workflows_insert ON n8n_workflows FOR INSERT
  WITH CHECK (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS n8n_workflows_update ON n8n_workflows;
CREATE POLICY n8n_workflows_update ON n8n_workflows FOR UPDATE
  USING (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS n8n_workflows_delete ON n8n_workflows;
CREATE POLICY n8n_workflows_delete ON n8n_workflows FOR DELETE
  USING (is_account_member(account_id, 'admin'));

DROP TRIGGER IF EXISTS set_updated_at ON n8n_workflows;
CREATE TRIGGER set_updated_at BEFORE UPDATE ON n8n_workflows
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ------------------------------------------------------------
-- Dispatch log — one row per attempt to push an event to n8n.
--
-- `workflow_ref` is ON DELETE SET NULL, not CASCADE: deleting a
-- selection must not erase the audit trail of what was already
-- delivered to the customer's instance. The customer's own workflow id
-- is kept in `workflow_id` for the same reason.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS n8n_executions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id   uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  workflow_ref uuid REFERENCES n8n_workflows(id) ON DELETE SET NULL,
  workflow_id  text NOT NULL,             -- kept even if the selection is deleted
  event        text,                      -- CRM event that triggered it (null for manual runs)
  status       text NOT NULL CHECK (status IN ('success', 'failed')),
  status_code  integer,
  error        text,
  duration_ms  integer,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS n8n_executions_account_id_idx
  ON n8n_executions (account_id, created_at DESC);

ALTER TABLE n8n_executions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS n8n_executions_select ON n8n_executions;
CREATE POLICY n8n_executions_select ON n8n_executions FOR SELECT
  USING (is_account_member(account_id));

-- The log is written by the dispatcher (service role). No member-side
-- insert/update/delete: an execution record is an audit fact, not an
-- editable object.
DROP POLICY IF EXISTS n8n_executions_insert ON n8n_executions;
DROP POLICY IF EXISTS n8n_executions_update ON n8n_executions;
DROP POLICY IF EXISTS n8n_executions_delete ON n8n_executions;

-- ============================================================
-- Atomic trigger counters.
--
-- The dispatcher records the outcome through this function rather than
-- a read-modify-write: two dispatches to the same workflow can run
-- concurrently (e.g. conversation.created + message.received for one
-- inbound message), and a client-side `count = count + 1` would lose
-- increments. The increment, the failure counter and the
-- `last_triggered_at` stamp happen in one UPDATE.
-- ============================================================
CREATE OR REPLACE FUNCTION public.record_n8n_trigger(
  workflow_ref uuid,
  success boolean
)
RETURNS void AS $$
  UPDATE n8n_workflows
  SET trigger_count = trigger_count + 1,
      failure_count = CASE WHEN success THEN 0 ELSE failure_count + 1 END,
      last_triggered_at = now()
  WHERE id = workflow_ref;
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION public.record_n8n_trigger(uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_n8n_trigger(uuid, boolean) TO service_role;


-- ------------------------------------------------------------
-- MIGRATION: 057_n8n_rls_hardening.sql
-- ------------------------------------------------------------
-- ============================================================
-- 057_n8n_rls_hardening.sql — column-level secrets for n8n.
--
-- Two columns hold encrypted credentials:
--
--   n8n_connections.api_key_enc            the n8n API key
--   n8n_workflows.webhook_header_value_enc the custom header secret
--
-- The row policies scope both tables by account, but that is not
-- enough: the SELECT policy on `n8n_connections` lets any MEMBER of
-- the account read the row, and PostgREST lets the browser ask for
-- any column. So a viewer could pull the CIPHERTEXT of a live bearer
-- credential straight out of the browser console.
--
-- The blanket table-level SELECT is therefore taken away from the
-- browser roles and given back column by column, for the columns
-- that are safe to read. A column-level REVOKE alone would NOT do:
-- PostgreSQL ADDS table-level and column-level privileges, so the
-- table-level SELECT would keep granting the secret column.
--
-- The write privileges (INSERT/UPDATE/DELETE) stay with `authenticated`
-- — the RLS policies already limit them to admins — and the server
-- reads the two credential columns with the service-role client.
--
-- Idempotent — safe to run multiple times.
-- ============================================================

-- ------------------------------------------------------------
-- n8n_connections
-- ------------------------------------------------------------
REVOKE SELECT ON n8n_connections FROM anon, authenticated;

GRANT SELECT (
  id,
  account_id,
  base_url,
  webhook_base_url,
  is_active,
  last_verified_at,
  last_error,
  created_at,
  updated_at
) ON n8n_connections TO authenticated;

-- Nothing in the browser talks to this table unauthenticated.
REVOKE ALL ON n8n_connections FROM anon;

-- ------------------------------------------------------------
-- n8n_workflows
-- ------------------------------------------------------------
REVOKE SELECT ON n8n_workflows FROM anon, authenticated;

GRANT SELECT (
  id,
  account_id,
  connection_id,
  created_by,
  workflow_id,
  name,
  is_active,
  trigger_type,
  trigger_path,
  trigger_method,
  webhook_header_name,
  events,
  is_enabled,
  last_triggered_at,
  trigger_count,
  failure_count,
  created_at,
  updated_at
) ON n8n_workflows TO authenticated;

REVOKE ALL ON n8n_workflows FROM anon;


-- ------------------------------------------------------------
-- MIGRATION: 058_hierarchical_audit_actor_role.sql
-- ------------------------------------------------------------
-- ============================================================
-- 058_hierarchical_audit_actor_role
--
-- Woodesk Comercial — Hierarchical Restructuring Audit Trail:
--   * audit_log.actor_role — Traceability of actor's hierarchical level
--     ('mega_admin', 'super_admin', 'admin', 'agent', 'system')
--   * Enhanced RLS policies supporting 4-tier visibility:
--     1. Mega Admin: Full global audit log visibility
--     2. Super Admin: Visibility of audit logs across accounts of their reseller
--     3. Company Admin: Visibility of audit logs within their account
--
-- Non-destructive, additive, and idempotent.
-- ============================================================

-- 1. Add actor_role column if it does not already exist
ALTER TABLE audit_log
  ADD COLUMN IF NOT EXISTS actor_role TEXT;

-- 2. Index for fast filtering and analytics by actor_role
CREATE INDEX IF NOT EXISTS idx_audit_log_actor_role ON audit_log(actor_role);

-- 3. Update RLS policies to support the four-tier hierarchy
DROP POLICY IF EXISTS audit_log_select ON audit_log;
CREATE POLICY audit_log_select ON audit_log
  FOR SELECT USING (
    -- Mega Admin / Platform Support
    (SELECT is_platform_member('support'))
    -- Company Admin / Owner
    OR (account_id IS NOT NULL AND is_account_member(account_id, 'admin'))
    -- Super Admin (reseller member seeing accounts linked to their reseller)
    OR (
      account_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM accounts a
        WHERE a.id = audit_log.account_id
          AND a.reseller_id IS NOT NULL
          AND is_reseller_member(a.reseller_id, 'support')
      )
    )
  );

DROP POLICY IF EXISTS audit_log_insert ON audit_log;
CREATE POLICY audit_log_insert ON audit_log
  FOR INSERT WITH CHECK (
    -- Platform admin / support
    (SELECT is_platform_member('support'))
    -- Account admin or authenticated account actor
    OR (account_id IS NOT NULL AND is_account_member(account_id, 'agent'))
  );


-- ------------------------------------------------------------
-- MIGRATION: 059_stack_access_credentials.sql
-- ------------------------------------------------------------
-- ============================================================
-- 059_stack_access_credentials
--
-- Credencial de controlo de cada stack self-hosted:
--   * installation_id — a stack gerada para um super admin
--   * password_hash   — hash scrypt da senha de controlo (nunca em claro)
--
-- O control plane emite a senha uma única vez (no download do pacote de
-- instalação) e guarda apenas o hash. A stack usa a senha no arranque
-- (src/lib/licensing/boot-gate.ts) e nos endpoints de controlo.
--
-- Control-plane table: service_role escreve; nenhum papel de cliente
-- lê. ADDITIVE & IDEMPOTENT. Follows 048–050 conventions.
-- ============================================================

CREATE TABLE IF NOT EXISTS stack_access_credentials (
  installation_id TEXT PRIMARY KEY,
  reseller_id UUID NOT NULL REFERENCES resellers(id) ON DELETE CASCADE,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  rotated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  rotated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_stack_access_credentials_reseller
  ON stack_access_credentials(reseller_id);

COMMENT ON TABLE stack_access_credentials IS
  'Hash scrypt da senha de controlo de cada stack self-hosted; a senha em claro só existe no .env da stack.';

-- ============================================================
-- RLS
--
-- Service_role bypasses RLS (Supabase default) and owns every write
-- path — no client policies, matching the stack_licenses convention
-- in 051.
-- ============================================================
ALTER TABLE stack_access_credentials ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS stack_access_credentials_select ON stack_access_credentials;
CREATE POLICY stack_access_credentials_select ON stack_access_credentials
  FOR SELECT USING ((SELECT is_platform_member('support')));


-- ------------------------------------------------------------
-- MIGRATION: 060_reseller_branding.sql
-- ------------------------------------------------------------
-- ============================================================
-- 060_reseller_branding.sql
-- White-label visual identity, custom branding & onboarding status
-- ============================================================

ALTER TABLE resellers
  ADD COLUMN IF NOT EXISTS branding JSONB DEFAULT '{
    "brand_name": null,
    "brand_short": null,
    "tagline": null,
    "logo_url": null,
    "logo_dark_url": null,
    "favicon_url": null,
    "primary_color": null,
    "theme_preset": null,
    "support_url": null,
    "terms_url": null,
    "onboarding_completed": false
  }'::jsonb;

COMMENT ON COLUMN resellers.branding IS 'Custom white-label branding, logos, theme colors, and onboarding state.';


-- ------------------------------------------------------------
-- MIGRATION: 061_conversation_assignment_visibility.sql
-- ------------------------------------------------------------
-- ============================================================
-- 059_conversation_assignment_visibility.sql
--
-- Restrict conversation visibility based on assignment:
-- - Conversations assigned to a specific agent are only visible to:
--   1) The assigned agent themselves
--   2) Account owners/admins (managers within the account)
--   3) Platform members (mega_admin/support) 
--   4) Reseller members (super_admin/support) for their accounts
-- - Unassigned conversations (queue) remain visible to account members
--   with agent+ role (so they can pick them up). Account admins/owners
--   always see all conversations regardless of assignment.
--
-- Reports/summaries of all attendances should only be visible to
-- managers (owner/admin/platform/reseller super_admin/support).
-- This migration enforces at DB level via RLS.
-- ============================================================

-- Drop and recreate conversations_select policy with assignment-based visibility
DROP POLICY IF EXISTS conversations_select ON conversations;

CREATE POLICY conversations_select ON conversations FOR SELECT USING (
  -- Platform members (mega_admin/support) see all conversations across all accounts
  (SELECT is_platform_member('support'))
  OR
  -- Reseller members see conversations for accounts in their reseller
  EXISTS (
    SELECT 1 FROM accounts a
    WHERE a.id = conversations.account_id
      AND a.reseller_id IS NOT NULL
      AND is_reseller_member(a.reseller_id, 'support')
  )
  OR
  -- Account members with assignment-based visibility
  (
    is_account_member(conversations.account_id)
    AND (
      -- Account managers (owner/admin) see ALL conversations in their account
      is_account_member(conversations.account_id, 'admin')
      OR
      -- Unassigned conversations in the queue are visible to agents who can pick them up
      conversations.assigned_agent_id IS NULL
      OR
      -- Assigned conversations are only visible to the assigned agent
      conversations.assigned_agent_id = auth.uid()
    )
  )
);

-- Also ensure conversations_update is properly restricted
DROP POLICY IF EXISTS conversations_update ON conversations;

CREATE POLICY conversations_update ON conversations FOR UPDATE USING (
  -- Platform/reseller managers see all
  (SELECT is_platform_member('support'))
  OR
  EXISTS (
    SELECT 1 FROM accounts a
    WHERE a.id = conversations.account_id
      AND a.reseller_id IS NOT NULL
      AND is_reseller_member(a.reseller_id, 'support')
  )
  OR
  -- Account managers can update any conversation in their account
  is_account_member(conversations.account_id, 'admin')
  OR
  -- Agents can only update conversations assigned to them or unassigned ones
  (
    is_account_member(conversations.account_id, 'agent')
    AND (
      conversations.assigned_agent_id IS NULL
      OR conversations.assigned_agent_id = auth.uid()
    )
  )
);

COMMENT ON POLICY conversations_select ON conversations IS 
'Visibility: platform/reseller managers see all; account admins/owners see all; agents see unassigned queue items or only conversations assigned to them';


-- ------------------------------------------------------------
-- MIGRATION: 062_round_robin_sla.sql
-- ------------------------------------------------------------
-- ============================================================
-- 062_round_robin_sla.sql
--
-- Woodesk Comercial / WooChat — Lead Routing (Round-Robin) & Inbox SLA
--
-- 1. Accounts:
--    - routing_settings JSONB: stores round-robin and SLA configuration
--    - last_round_robin_agent_id UUID: stores the last agent that received a lead
--
-- 2. Conversations:
--    - waiting_since TIMESTAMPTZ: timestamp when customer began waiting for reply
--    - first_response_at TIMESTAMPTZ: timestamp of first agent reply
--    - first_response_time_seconds INTEGER: elapsed seconds until first response
--    - sla_status TEXT: 'ok', 'warning', 'breached'
--
-- 3. Deals:
--    - assigned_agent_id UUID: assigned salesperson from round-robin or manual
--
-- 4. RPCs:
--    - Update bump_conversation_on_inbound to set waiting_since
--    - Atomic assign_next_round_robin_agent function
--
-- Non-destructive, additive, and idempotent.
-- ============================================================

-- 1. Extend accounts table
ALTER TABLE accounts
  ADD COLUMN IF NOT EXISTS routing_settings JSONB DEFAULT '{
    "round_robin_enabled": true,
    "round_robin_only_online": true,
    "sla_first_response_minutes": 15,
    "sla_warning_pct": 70
  }'::jsonb;

ALTER TABLE accounts
  ADD COLUMN IF NOT EXISTS last_round_robin_agent_id UUID REFERENCES auth.users(id) ON DELETE SET NULL;

COMMENT ON COLUMN accounts.routing_settings IS
  'Configuration for automatic lead round-robin distribution and inbox SLA timers.';
COMMENT ON COLUMN accounts.last_round_robin_agent_id IS
  'Tracks the last agent that was assigned a lead/conversation for fair cyclic distribution.';

-- 2. Extend conversations table
ALTER TABLE conversations
  ADD COLUMN IF NOT EXISTS waiting_since TIMESTAMPTZ;

ALTER TABLE conversations
  ADD COLUMN IF NOT EXISTS first_response_at TIMESTAMPTZ;

ALTER TABLE conversations
  ADD COLUMN IF NOT EXISTS first_response_time_seconds INTEGER;

ALTER TABLE conversations
  ADD COLUMN IF NOT EXISTS sla_status TEXT DEFAULT 'ok';

-- Drop existing check constraint if any before recreating
ALTER TABLE conversations
  DROP CONSTRAINT IF EXISTS conversations_sla_status_check;

ALTER TABLE conversations
  ADD CONSTRAINT conversations_sla_status_check
  CHECK (sla_status IN ('ok', 'warning', 'breached'));

CREATE INDEX IF NOT EXISTS idx_conversations_waiting_since
  ON conversations(account_id, waiting_since)
  WHERE waiting_since IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_conversations_sla_status
  ON conversations(account_id, sla_status);

COMMENT ON COLUMN conversations.waiting_since IS
  'Timestamp when the contact messaged and is awaiting an agent response.';
COMMENT ON COLUMN conversations.sla_status IS
  'Current SLA breach state: ok (within time), warning (approaching threshold), breached (exceeded SLA).';

-- 3. Extend deals table
ALTER TABLE deals
  ADD COLUMN IF NOT EXISTS assigned_agent_id UUID REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_deals_assigned_agent
  ON deals(account_id, assigned_agent_id);

-- 4. Update bump_conversation_on_inbound RPC to start waiting_since
CREATE OR REPLACE FUNCTION public.bump_conversation_on_inbound(
  p_conversation_id UUID,
  p_last_message_text TEXT
)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE conversations
  SET unread_count      = COALESCE(unread_count, 0) + 1,
      last_message_text = p_last_message_text,
      last_message_at   = NOW(),
      waiting_since     = COALESCE(waiting_since, NOW()),
      updated_at        = NOW()
  WHERE id = p_conversation_id;
$$;

REVOKE ALL ON FUNCTION public.bump_conversation_on_inbound(UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.bump_conversation_on_inbound(UUID, TEXT) FROM anon;
REVOKE ALL ON FUNCTION public.bump_conversation_on_inbound(UUID, TEXT) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.bump_conversation_on_inbound(UUID, TEXT) TO service_role;

-- 5. Mark agent response RPC (stops waiting_since and computes response duration)
CREATE OR REPLACE FUNCTION public.record_conversation_agent_response(
  p_conversation_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_waiting_since TIMESTAMPTZ;
  v_first_response_at TIMESTAMPTZ;
  v_now TIMESTAMPTZ := NOW();
  v_response_seconds INTEGER;
BEGIN
  SELECT waiting_since, first_response_at
  INTO v_waiting_since, v_first_response_at
  FROM conversations
  WHERE id = p_conversation_id;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF v_first_response_at IS NULL AND v_waiting_since IS NOT NULL THEN
    v_response_seconds := EXTRACT(EPOCH FROM (v_now - v_waiting_since))::INTEGER;
    UPDATE conversations
    SET waiting_since = NULL,
        first_response_at = v_now,
        first_response_time_seconds = v_response_seconds,
        sla_status = 'ok',
        updated_at = v_now
    WHERE id = p_conversation_id;
  ELSE
    UPDATE conversations
    SET waiting_since = NULL,
        sla_status = 'ok',
        updated_at = v_now
    WHERE id = p_conversation_id;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.record_conversation_agent_response(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.record_conversation_agent_response(UUID) FROM anon;
GRANT EXECUTE ON FUNCTION public.record_conversation_agent_response(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_conversation_agent_response(UUID) TO service_role;


-- ------------------------------------------------------------
-- MIGRATION: 064_email_verification_tokens.sql
-- ------------------------------------------------------------
-- ==============================================================================
-- 064_email_verification_tokens.sql
-- Tabela para tokens de verificação de e-mail personalizados via Resend.
-- Substitui os e-mails padrão do Supabase por e-mails transacionais
-- personalizados enviados pelo Resend.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS email_verification_tokens (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  email TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  full_name TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_email_verification_tokens_email
  ON email_verification_tokens(email);

CREATE INDEX IF NOT EXISTS idx_email_verification_tokens_expires
  ON email_verification_tokens(expires_at)
  WHERE used_at IS NULL;

ALTER TABLE email_verification_tokens ENABLE ROW LEVEL SECURITY;

-- Apenas service_role pode acessar esta tabela
DROP POLICY IF EXISTS email_verification_tokens_service_only ON email_verification_tokens;
CREATE POLICY email_verification_tokens_service_only
  ON email_verification_tokens FOR ALL
  USING (false)
  WITH CHECK (false);

-- Tabela para tokens de recuperação de senha
CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_user
  ON password_reset_tokens(user_id);

CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_expires
  ON password_reset_tokens(expires_at)
  WHERE used_at IS NULL;

ALTER TABLE password_reset_tokens ENABLE ROW LEVEL SECURITY;

-- Apenas service_role pode acessar esta tabela
DROP POLICY IF EXISTS password_reset_tokens_service_only ON password_reset_tokens;
CREATE POLICY password_reset_tokens_service_only
  ON password_reset_tokens FOR ALL
  USING (false)
  WITH CHECK (false);

-- ------------------------------------------------------------
-- MIGRATION: 065_realtime_replica_identity.sql
-- ------------------------------------------------------------
-- ============================================================
-- 065_realtime_replica_identity.sql
-- Enables REPLICA IDENTITY FULL for tables with Row Level Security (RLS)
-- published to supabase_realtime.
--
-- Postgres WAL decoders (pgoutput/wal2json) used by Supabase Realtime
-- require REPLICA IDENTITY FULL to evaluate RLS policies on UPDATE/DELETE
-- and include full row data in change payloads.
-- ============================================================

ALTER TABLE IF EXISTS public.conversations REPLICA IDENTITY FULL;
ALTER TABLE IF EXISTS public.messages REPLICA IDENTITY FULL;
ALTER TABLE IF EXISTS public.contacts REPLICA IDENTITY FULL;
ALTER TABLE IF EXISTS public.message_reactions REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND tablename = 'contacts'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.contacts;
  END IF;
END $$;


-- ------------------------------------------------------------
-- MIGRATION: 066_trigger_sync_conversation_on_message.sql
-- ------------------------------------------------------------
-- ============================================================
-- 066_trigger_sync_conversation_on_message.sql
-- Automatically updates conversation state (last_message_text,
-- last_message_at, updated_at, unread_count, waiting_since)
-- whenever ANY message is inserted into public.messages.
--
-- This guarantees 100% reliable real-time updates via Supabase
-- Realtime postgres_changes even if webhook or API callers
-- do not manually update the conversations table.
-- ============================================================

CREATE OR REPLACE FUNCTION public.fn_sync_conversation_on_message()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_preview text;
BEGIN
  v_preview := COALESCE(
    NULLIF(TRIM(NEW.content_text), ''),
    CASE 
      WHEN NEW.content_type IS NOT NULL AND NEW.content_type != 'text' THEN '[' || NEW.content_type || ']'
      ELSE 'Mensagem'
    END
  );

  UPDATE public.conversations
  SET 
    last_message_text = v_preview,
    last_message_at = COALESCE(NEW.created_at, NOW()),
    updated_at = NOW(),
    unread_count = CASE 
      WHEN NEW.sender_type = 'customer' THEN COALESCE(unread_count, 0) + 1
      ELSE unread_count
    END,
    waiting_since = CASE
      WHEN NEW.sender_type = 'customer' THEN COALESCE(waiting_since, NOW())
      ELSE waiting_since
    END
  WHERE id = NEW.conversation_id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_messages_update_conversation ON public.messages;
CREATE TRIGGER trg_messages_update_conversation
AFTER INSERT ON public.messages
FOR EACH ROW
EXECUTE FUNCTION public.fn_sync_conversation_on_message();


-- ------------------------------------------------------------
-- MIGRATION: 070_add_messages_metadata.sql
-- ------------------------------------------------------------
-- ============================================================
-- 070_add_messages_metadata.sql
-- Add metadata jsonb column to public.messages for rich payload data
-- (audio transcription, whatsapp engine metadata, pushName, etc.)
-- ============================================================

ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;

-- Create GIN index on metadata for fast queries if filtered
CREATE INDEX IF NOT EXISTS idx_messages_metadata ON public.messages USING gin (metadata);


-- ------------------------------------------------------------
-- MIGRATION: 071_tenant_integrations.sql
-- ------------------------------------------------------------
-- ============================================================
-- 071_tenant_integrations.sql
--
-- Woodesk / WooChat — Central de Integrações por Tenant
-- Armazena credenciais encriptadas (AES-256-GCM) e configurações
-- de serviços de terceiros cadastradas pelo próprio usuário/empresa.
--
-- Providers suportados:
--   - google_places (Google Maps / Places API)
--   - cnpj_provider (BrasilAPI, ReceitaWS, CNPJ.ws)
--   - ai_provider (OpenAI, Gemini, Anthropic, Groq, Custom LLM)
--   - smtp (E-mail Outbound)
--   - imap (E-mail Inbound)
--   - calendar (Google Calendar, Cal.com, Calendly)
--   - webhook (Webhooks Externos)
--
-- Idempotente, não-destrutiva e com RLS restrito.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.tenant_integrations (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id            uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  provider_type         text NOT NULL,
  provider_name         text NOT NULL,
  credentials_encrypted text NOT NULL,
  config                jsonb NOT NULL DEFAULT '{}'::jsonb,
  status                text NOT NULL DEFAULT 'untested' CHECK (status IN ('active', 'untested', 'error', 'disabled')),
  last_tested_at        timestamptz,
  last_error            text,
  consecutive_failures  integer NOT NULL DEFAULT 0,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_tenant_integrations_account_provider UNIQUE (account_id, provider_type)
);

CREATE INDEX IF NOT EXISTS idx_tenant_integrations_account_provider
  ON public.tenant_integrations (account_id, provider_type);

CREATE INDEX IF NOT EXISTS idx_tenant_integrations_status
  ON public.tenant_integrations (account_id, status);

DROP TRIGGER IF EXISTS set_updated_at ON public.tenant_integrations;
CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.tenant_integrations
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Habilitar Row-Level Security
ALTER TABLE public.tenant_integrations ENABLE ROW LEVEL SECURITY;

-- Política de Leitura: Membros da conta (ou platform members)
DROP POLICY IF EXISTS tenant_integrations_select ON public.tenant_integrations;
CREATE POLICY tenant_integrations_select ON public.tenant_integrations FOR SELECT
  USING (
    is_account_member(account_id)
    OR (SELECT is_platform_member('mega_admin'))
  );

-- Política de Inserção: apenas admin/owner da conta (ou platform members)
DROP POLICY IF EXISTS tenant_integrations_insert ON public.tenant_integrations;
CREATE POLICY tenant_integrations_insert ON public.tenant_integrations FOR INSERT
  WITH CHECK (
    is_account_member(account_id, 'admin')
    OR (SELECT is_platform_member('mega_admin'))
  );

-- Política de Atualização: apenas admin/owner da conta (ou platform members)
DROP POLICY IF EXISTS tenant_integrations_update ON public.tenant_integrations;
CREATE POLICY tenant_integrations_update ON public.tenant_integrations FOR UPDATE
  USING (
    is_account_member(account_id, 'admin')
    OR (SELECT is_platform_member('mega_admin'))
  );

-- Política de Exclusão: apenas admin/owner da conta (ou platform members)
DROP POLICY IF EXISTS tenant_integrations_delete ON public.tenant_integrations;
CREATE POLICY tenant_integrations_delete ON public.tenant_integrations FOR DELETE
  USING (
    is_account_member(account_id, 'admin')
    OR (SELECT is_platform_member('mega_admin'))
  );


-- ------------------------------------------------------------
-- MIGRATION: 072_companies_and_prospecting.sql
-- ------------------------------------------------------------
-- ============================================================
-- 072_companies_and_prospecting.sql
--
-- Woodesk / WooChat — Módulo de Prospecção Ativa B2B & Empresas
-- Armazena dados cadastrais de pessoas jurídicas (Receita Federal),
-- quadro societário (QSA), listas de prospecção e leads capturados
-- via Google Places / Maps, consultas CNPJ e importações XLSX.
--
-- Idempotente, não-destrutiva e com RLS restrito.
-- ============================================================

-- 1. Tabela de Empresas (Pessoas Jurídicas)
CREATE TABLE IF NOT EXISTS public.companies (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id            uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  cnpj                  text,
  razao_social          text NOT NULL,
  nome_fantasia         text,
  cnae_principal        text,
  cnae_principal_desc   text,
  cnaes_secundarios     jsonb NOT NULL DEFAULT '[]'::jsonb,
  natureza_juridica     text,
  porte                 text,
  situacao_cadastral    text DEFAULT 'ATIVA',
  data_abertura         date,
  capital_social        numeric(15, 2) DEFAULT 0,
  logradouro            text,
  numero                text,
  complemento           text,
  bairro                text,
  municipio             text,
  uf                    text,
  cep                   text,
  telefone              text,
  email                 text,
  website               text,
  qsa                   jsonb NOT NULL DEFAULT '[]'::jsonb,
  website_scraped_data  jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_companies_account_cnpj UNIQUE (account_id, cnpj)
);

CREATE INDEX IF NOT EXISTS idx_companies_account_id ON public.companies (account_id);
CREATE INDEX IF NOT EXISTS idx_companies_cnpj ON public.companies (account_id, cnpj);
CREATE INDEX IF NOT EXISTS idx_companies_uf_municipio ON public.companies (account_id, uf, municipio);

DROP TRIGGER IF EXISTS set_companies_updated_at ON public.companies;
CREATE TRIGGER set_companies_updated_at BEFORE UPDATE ON public.companies
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS companies_select ON public.companies;
CREATE POLICY companies_select ON public.companies FOR SELECT
  USING (
    is_account_member(account_id)
    OR (SELECT is_platform_member('mega_admin'))
  );

DROP POLICY IF EXISTS companies_insert ON public.companies;
CREATE POLICY companies_insert ON public.companies FOR INSERT
  WITH CHECK (
    is_account_member(account_id)
    OR (SELECT is_platform_member('mega_admin'))
  );

DROP POLICY IF EXISTS companies_update ON public.companies;
CREATE POLICY companies_update ON public.companies FOR UPDATE
  USING (
    is_account_member(account_id)
    OR (SELECT is_platform_member('mega_admin'))
  );

DROP POLICY IF EXISTS companies_delete ON public.companies;
CREATE POLICY companies_delete ON public.companies FOR DELETE
  USING (
    is_account_member(account_id, 'admin')
    OR (SELECT is_platform_member('mega_admin'))
  );

-- 2. Tabela de Listas de Prospecção
CREATE TABLE IF NOT EXISTS public.prospecting_lists (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id    uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  name          text NOT NULL,
  description   text,
  filters       jsonb NOT NULL DEFAULT '{}'::jsonb,
  leads_count   integer NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_prospecting_lists_account ON public.prospecting_lists (account_id);

DROP TRIGGER IF EXISTS set_prospecting_lists_updated_at ON public.prospecting_lists;
CREATE TRIGGER set_prospecting_lists_updated_at BEFORE UPDATE ON public.prospecting_lists
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE public.prospecting_lists ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS prospecting_lists_select ON public.prospecting_lists;
CREATE POLICY prospecting_lists_select ON public.prospecting_lists FOR SELECT
  USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));

DROP POLICY IF EXISTS prospecting_lists_insert ON public.prospecting_lists;
CREATE POLICY prospecting_lists_insert ON public.prospecting_lists FOR INSERT
  WITH CHECK (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));

DROP POLICY IF EXISTS prospecting_lists_update ON public.prospecting_lists;
CREATE POLICY prospecting_lists_update ON public.prospecting_lists FOR UPDATE
  USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));

DROP POLICY IF EXISTS prospecting_lists_delete ON public.prospecting_lists;
CREATE POLICY prospecting_lists_delete ON public.prospecting_lists FOR DELETE
  USING (is_account_member(account_id, 'admin') OR (SELECT is_platform_member('mega_admin')));

-- 3. Tabela de Leads Prospectados
CREATE TABLE IF NOT EXISTS public.prospecting_leads (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id        uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  list_id           uuid REFERENCES public.prospecting_lists(id) ON DELETE SET NULL,
  company_id        uuid REFERENCES public.companies(id) ON DELETE SET NULL,
  name              text NOT NULL,
  trade_name        text,
  legal_name        text,
  cnpj              text,
  phone             text,
  phone_normalized  text,
  email             text,
  website           text,
  city              text,
  state             text,
  address           text,
  rating            numeric(3, 2),
  source            text NOT NULL DEFAULT 'google_places' CHECK (source IN ('google_places', 'google_search', 'cnpj_lookup', 'csv_import', 'xlsx_import', 'manual')),
  source_metadata   jsonb NOT NULL DEFAULT '{}'::jsonb,
  status            text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'enriched', 'qualified', 'disqualified', 'converted_to_crm', 'archived')),
  score             integer DEFAULT NULL,
  score_tier        text DEFAULT NULL CHECK (score_tier IN ('A', 'B', 'C', NULL)),
  score_reason      text DEFAULT NULL,
  tags              text[] NOT NULL DEFAULT '{}'::text[],
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_prospecting_leads_account_status
  ON public.prospecting_leads (account_id, status);

CREATE INDEX IF NOT EXISTS idx_prospecting_leads_phone
  ON public.prospecting_leads (account_id, phone_normalized);

CREATE INDEX IF NOT EXISTS idx_prospecting_leads_cnpj
  ON public.prospecting_leads (account_id, cnpj);

DROP TRIGGER IF EXISTS set_prospecting_leads_updated_at ON public.prospecting_leads;
CREATE TRIGGER set_prospecting_leads_updated_at BEFORE UPDATE ON public.prospecting_leads
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE public.prospecting_leads ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS prospecting_leads_select ON public.prospecting_leads;
CREATE POLICY prospecting_leads_select ON public.prospecting_leads FOR SELECT
  USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));

DROP POLICY IF EXISTS prospecting_leads_insert ON public.prospecting_leads;
CREATE POLICY prospecting_leads_insert ON public.prospecting_leads FOR INSERT
  WITH CHECK (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));

DROP POLICY IF EXISTS prospecting_leads_update ON public.prospecting_leads;
CREATE POLICY prospecting_leads_update ON public.prospecting_leads FOR UPDATE
  USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));

DROP POLICY IF EXISTS prospecting_leads_delete ON public.prospecting_leads;
CREATE POLICY prospecting_leads_delete ON public.prospecting_leads FOR DELETE
  USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));


-- ------------------------------------------------------------
-- MIGRATION: 073_icp_definitions_and_scoring.sql
-- ------------------------------------------------------------
-- ============================================================
-- 073_icp_definitions_and_scoring.sql
--
-- Woodesk / WooChat — Mecanismo de ICP e Lead Scoring com IA (0-100)
-- Permite cadastrar múltiplos perfis de cliente ideal por tenant,
-- ponderar regras determinísticas fiscais com avaliação semântica de IA,
-- e registrar histórico imutável de qualificações de leads.
--
-- Idempotente, não-destrutiva e com RLS restrito.
-- ============================================================

-- 1. Tabela de Definições de ICP (Perfis de Cliente Ideal)
CREATE TABLE IF NOT EXISTS public.icp_definitions (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id              uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  name                    text NOT NULL,
  description             text,
  is_active               boolean NOT NULL DEFAULT true,
  target_cnaes            text[] NOT NULL DEFAULT '{}'::text[],
  excluded_cnaes          text[] NOT NULL DEFAULT '{}'::text[],
  target_states           text[] NOT NULL DEFAULT '{}'::text[],
  target_cities           text[] NOT NULL DEFAULT '{}'::text[],
  target_company_sizes    text[] NOT NULL DEFAULT '{ME,EPP,DEMAIS}'::text[],
  min_capital_social      numeric(15, 2) NOT NULL DEFAULT 0,
  max_capital_social      numeric(15, 2) DEFAULT NULL,
  min_company_age_years   integer NOT NULL DEFAULT 0,
  decision_maker_roles    text[] NOT NULL DEFAULT '{administrador,diretor,presidente,socio}'::text[],
  positive_keywords       text[] NOT NULL DEFAULT '{}'::text[],
  negative_keywords       text[] NOT NULL DEFAULT '{}'::text[],
  weights                 jsonb NOT NULL DEFAULT '{"cnae": 30, "size_and_capital": 25, "location": 15, "ai_semantic": 30}'::jsonb,
  ai_evaluation_prompt    text,
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_icp_definitions_account ON public.icp_definitions (account_id, is_active);

DROP TRIGGER IF EXISTS set_icp_definitions_updated_at ON public.icp_definitions;
CREATE TRIGGER set_icp_definitions_updated_at BEFORE UPDATE ON public.icp_definitions
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE public.icp_definitions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS icp_definitions_select ON public.icp_definitions;
CREATE POLICY icp_definitions_select ON public.icp_definitions FOR SELECT
  USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));

DROP POLICY IF EXISTS icp_definitions_insert ON public.icp_definitions;
CREATE POLICY icp_definitions_insert ON public.icp_definitions FOR INSERT
  WITH CHECK (is_account_member(account_id, 'admin') OR (SELECT is_platform_member('mega_admin')));

DROP POLICY IF EXISTS icp_definitions_update ON public.icp_definitions;
CREATE POLICY icp_definitions_update ON public.icp_definitions FOR UPDATE
  USING (is_account_member(account_id, 'admin') OR (SELECT is_platform_member('mega_admin')));

DROP POLICY IF EXISTS icp_definitions_delete ON public.icp_definitions;
CREATE POLICY icp_definitions_delete ON public.icp_definitions FOR DELETE
  USING (is_account_member(account_id, 'admin') OR (SELECT is_platform_member('mega_admin')));

-- 2. Tabela de Qualificações de Leads (Histórico de Scoring e Veredito)
CREATE TABLE IF NOT EXISTS public.lead_qualifications (
  id                        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id                uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  lead_id                   uuid NOT NULL REFERENCES public.prospecting_leads(id) ON DELETE CASCADE,
  icp_id                    uuid REFERENCES public.icp_definitions(id) ON DELETE SET NULL,
  score                     integer NOT NULL CHECK (score >= 0 AND score <= 100),
  tier                      text NOT NULL CHECK (tier IN ('A', 'B', 'C')),
  status                    text NOT NULL CHECK (status IN ('qualified', 'in_review', 'disqualified')),
  deterministic_breakdown   jsonb NOT NULL DEFAULT '{}'::jsonb,
  semantic_ai_score         integer DEFAULT 0,
  ai_summary                text,
  ai_verified_facts         text[] NOT NULL DEFAULT '{}'::text[],
  ai_inferences             text[] NOT NULL DEFAULT '{}'::text[],
  evaluated_by              text NOT NULL DEFAULT 'ai_judge',
  created_at                timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_lead_qualifications_lead ON public.lead_qualifications (account_id, lead_id);
CREATE INDEX IF NOT EXISTS idx_lead_qualifications_score ON public.lead_qualifications (account_id, score DESC);

ALTER TABLE public.lead_qualifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS lead_qualifications_select ON public.lead_qualifications;
CREATE POLICY lead_qualifications_select ON public.lead_qualifications FOR SELECT
  USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));

DROP POLICY IF EXISTS lead_qualifications_insert ON public.lead_qualifications;
CREATE POLICY lead_qualifications_insert ON public.lead_qualifications FOR INSERT
  WITH CHECK (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));

DROP POLICY IF EXISTS lead_qualifications_delete ON public.lead_qualifications;
CREATE POLICY lead_qualifications_delete ON public.lead_qualifications FOR DELETE
  USING (is_account_member(account_id, 'admin') OR (SELECT is_platform_member('mega_admin')));


-- ------------------------------------------------------------
-- MIGRATION: 074_cadences_and_sequences.sql
-- ------------------------------------------------------------
-- ============================================================
-- 074_cadences_and_sequences.sql
--
-- Woodesk / WooChat — Motor de Cadências Multicanal
-- Suporta fluxos de prospecção e nutrição multicanal:
-- WhatsApp, E-mail, Tarefa Manual, Ligação Telefônica e LinkedIn.
-- Inclui controle de atrasos (dias/horas), stop-on-reply,
-- limites diários de envio, horários comerciais e personalização por IA.
--
-- Idempotente, não-destrutiva e com RLS restrito.
-- ============================================================

-- 1. Tabela Principal de Cadências
CREATE TABLE IF NOT EXISTS public.cadences (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id          uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  name                text NOT NULL,
  description         text,
  is_active           boolean NOT NULL DEFAULT true,
  settings            jsonb NOT NULL DEFAULT '{
    "daily_limit": 50,
    "stop_on_reply": true,
    "business_hours_start": "08:00",
    "business_hours_end": "18:00",
    "send_weekends": false
  }'::jsonb,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cadences_account ON public.cadences(account_id, is_active);

DROP TRIGGER IF EXISTS set_cadences_updated_at ON public.cadences;
CREATE TRIGGER set_cadences_updated_at BEFORE UPDATE ON public.cadences
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE public.cadences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cadences_select ON public.cadences;
CREATE POLICY cadences_select ON public.cadences FOR SELECT
  USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));

DROP POLICY IF EXISTS cadences_insert ON public.cadences;
CREATE POLICY cadences_insert ON public.cadences FOR INSERT
  WITH CHECK (is_account_member(account_id, 'admin') OR (SELECT is_platform_member('mega_admin')));

DROP POLICY IF EXISTS cadences_update ON public.cadences;
CREATE POLICY cadences_update ON public.cadences FOR UPDATE
  USING (is_account_member(account_id, 'admin') OR (SELECT is_platform_member('mega_admin')));

DROP POLICY IF EXISTS cadences_delete ON public.cadences;
CREATE POLICY cadences_delete ON public.cadences FOR DELETE
  USING (is_account_member(account_id, 'admin') OR (SELECT is_platform_member('mega_admin')));

-- 2. Passos / Etapas da Cadência
CREATE TABLE IF NOT EXISTS public.cadence_steps (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cadence_id          uuid NOT NULL REFERENCES public.cadences(id) ON DELETE CASCADE,
  step_order          integer NOT NULL,
  channel             text NOT NULL CHECK (channel IN ('whatsapp', 'email', 'task', 'call', 'linkedin')),
  step_type           text NOT NULL DEFAULT 'automated_message' CHECK (step_type IN ('automated_message', 'manual_task')),
  delay_days          integer NOT NULL DEFAULT 0 CHECK (delay_days >= 0),
  delay_hours         integer NOT NULL DEFAULT 0 CHECK (delay_hours >= 0),
  template_subject    text,
  template_body       text NOT NULL,
  ai_personalize      boolean NOT NULL DEFAULT false,
  ai_prompt           text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_cadence_step_order UNIQUE (cadence_id, step_order)
);

CREATE INDEX IF NOT EXISTS idx_cadence_steps_cadence ON public.cadence_steps(cadence_id, step_order);

ALTER TABLE public.cadence_steps ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cadence_steps_select ON public.cadence_steps;
CREATE POLICY cadence_steps_select ON public.cadence_steps FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.cadences c
      WHERE c.id = cadence_steps.cadence_id
        AND (is_account_member(c.account_id) OR (SELECT is_platform_member('mega_admin')))
    )
  );

DROP POLICY IF EXISTS cadence_steps_all ON public.cadence_steps;
CREATE POLICY cadence_steps_all ON public.cadence_steps FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.cadences c
      WHERE c.id = cadence_steps.cadence_id
        AND (is_account_member(c.account_id, 'admin') OR (SELECT is_platform_member('mega_admin')))
    )
  );

-- 3. Matrículas de Leads / Contatos nas Cadências
CREATE TABLE IF NOT EXISTS public.cadence_enrollments (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cadence_id          uuid NOT NULL REFERENCES public.cadences(id) ON DELETE CASCADE,
  account_id          uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  lead_id             uuid REFERENCES public.prospecting_leads(id) ON DELETE SET NULL,
  contact_id          uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  status              text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'completed', 'replied', 'bounced', 'unsubscribed')),
  current_step_order  integer NOT NULL DEFAULT 1,
  next_step_at        timestamptz NOT NULL DEFAULT now(),
  last_contacted_at   timestamptz,
  enrolled_at         timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cadence_enrollments_next ON public.cadence_enrollments(account_id, status, next_step_at);
CREATE INDEX IF NOT EXISTS idx_cadence_enrollments_lead ON public.cadence_enrollments(lead_id);
CREATE INDEX IF NOT EXISTS idx_cadence_enrollments_contact ON public.cadence_enrollments(contact_id);

DROP TRIGGER IF EXISTS set_cadence_enrollments_updated_at ON public.cadence_enrollments;
CREATE TRIGGER set_cadence_enrollments_updated_at BEFORE UPDATE ON public.cadence_enrollments
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE public.cadence_enrollments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cadence_enrollments_select ON public.cadence_enrollments;
CREATE POLICY cadence_enrollments_select ON public.cadence_enrollments FOR SELECT
  USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));

DROP POLICY IF EXISTS cadence_enrollments_all ON public.cadence_enrollments;
CREATE POLICY cadence_enrollments_all ON public.cadence_enrollments FOR ALL
  USING (is_account_member(account_id, 'admin') OR (SELECT is_platform_member('mega_admin')));

-- 4. Histórico de Execuções e Auditoria de Disparos
CREATE TABLE IF NOT EXISTS public.cadence_logs (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id          uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  enrollment_id       uuid NOT NULL REFERENCES public.cadence_enrollments(id) ON DELETE CASCADE,
  cadence_id          uuid NOT NULL REFERENCES public.cadences(id) ON DELETE CASCADE,
  step_id             uuid REFERENCES public.cadence_steps(id) ON DELETE SET NULL,
  channel             text NOT NULL,
  status              text NOT NULL CHECK (status IN ('pending', 'sent', 'delivered', 'failed', 'replied', 'skipped')),
  message_rendered    text,
  error_message       text,
  sent_at             timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cadence_logs_enrollment ON public.cadence_logs(enrollment_id, sent_at);
CREATE INDEX IF NOT EXISTS idx_cadence_logs_account ON public.cadence_logs(account_id, sent_at);

ALTER TABLE public.cadence_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cadence_logs_select ON public.cadence_logs;
CREATE POLICY cadence_logs_select ON public.cadence_logs FOR SELECT
  USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));

DROP POLICY IF EXISTS cadence_logs_insert ON public.cadence_logs;
CREATE POLICY cadence_logs_insert ON public.cadence_logs FOR INSERT
  WITH CHECK (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));


-- ------------------------------------------------------------
-- MIGRATION: 075_email_accounts_and_outbound.sql
-- ------------------------------------------------------------
-- ============================================================
-- 075_email_accounts_and_outbound.sql
--
-- Woodesk / WooChat — E-mail Comercial Outbound & Suppression (LGPD)
-- Registro completo de e-mails enviados e recebidos (threading RFC-5322),
-- além de lista de supressão (opt-out / descadastro / hard-bounce) por tenant.
--
-- Idempotente, não-destrutiva e com RLS restrito.
-- ============================================================

-- 1. Tabela de Mensagens de E-mail Comerciais (Outbound / Inbound)
CREATE TABLE IF NOT EXISTS public.email_messages (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id          uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  lead_id             uuid REFERENCES public.prospecting_leads(id) ON DELETE SET NULL,
  contact_id          uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  cadence_id          uuid REFERENCES public.cadences(id) ON DELETE SET NULL,
  enrollment_id       uuid REFERENCES public.cadence_enrollments(id) ON DELETE SET NULL,
  rfc_message_id      text,
  in_reply_to         text,
  direction           text NOT NULL CHECK (direction IN ('outbound', 'inbound')),
  from_email          text NOT NULL,
  to_email            text NOT NULL,
  subject             text NOT NULL,
  body_text           text,
  body_html           text,
  status              text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'delivered', 'bounced', 'replied', 'failed')),
  error_message       text,
  opened_at           timestamptz,
  replied_at          timestamptz,
  sent_at             timestamptz NOT NULL DEFAULT now(),
  created_at          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_email_messages_account ON public.email_messages(account_id, sent_at DESC);
CREATE INDEX IF NOT EXISTS idx_email_messages_to ON public.email_messages(account_id, to_email);
CREATE INDEX IF NOT EXISTS idx_email_messages_rfc ON public.email_messages(rfc_message_id);

ALTER TABLE public.email_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS email_messages_select ON public.email_messages;
CREATE POLICY email_messages_select ON public.email_messages FOR SELECT
  USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));

DROP POLICY IF EXISTS email_messages_insert ON public.email_messages;
CREATE POLICY email_messages_insert ON public.email_messages FOR INSERT
  WITH CHECK (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));

DROP POLICY IF EXISTS email_messages_update ON public.email_messages;
CREATE POLICY email_messages_update ON public.email_messages FOR UPDATE
  USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));

-- 2. Lista de Supressão (Opt-out LGPD / Descadastramento / Hard Bounce)
CREATE TABLE IF NOT EXISTS public.email_suppression_list (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id          uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  email               text NOT NULL,
  reason              text NOT NULL DEFAULT 'opt_out' CHECK (reason IN ('opt_out', 'hard_bounce', 'spam_complaint', 'manual')),
  notes               text,
  created_at          timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_email_suppression_account_email
  ON public.email_suppression_list(account_id, lower(email));

ALTER TABLE public.email_suppression_list ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS email_suppression_select ON public.email_suppression_list;
CREATE POLICY email_suppression_select ON public.email_suppression_list FOR SELECT
  USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));

DROP POLICY IF EXISTS email_suppression_all ON public.email_suppression_list;
CREATE POLICY email_suppression_all ON public.email_suppression_list FOR ALL
  USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));


-- ------------------------------------------------------------
-- MIGRATION: 076_sdr_agent_and_calendar.sql
-- ------------------------------------------------------------
-- ============================================================
-- 076_sdr_agent_and_calendar.sql
--
-- Woodesk / WooChat — Agente SDR B2B (BANT) & Agendamento de Reuniões
-- Suporta configuração de Playbook SDR, qualificação contínua de BANT
-- em conversas WhatsApp/E-mail, handoff inteligente para closer humano
-- e registro nativo + integrado (Google Calendar / Cal.com) de reuniões.
--
-- Idempotente, não-destrutiva e com RLS restrito.
-- ============================================================

-- 1. Configuração do Agente SDR por Tenant
CREATE TABLE IF NOT EXISTS public.sdr_configurations (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id          uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  is_active           boolean NOT NULL DEFAULT false,
  agent_name          text NOT NULL DEFAULT 'Agente SDR Wootech',
  company_pitch       text,
  bant_questions      jsonb NOT NULL DEFAULT '{"budget": true, "authority": true, "need": true, "timeline": true}'::jsonb,
  objection_playbook  jsonb NOT NULL DEFAULT '[]'::jsonb,
  handoff_rules       jsonb NOT NULL DEFAULT '{"min_bant_score": 70, "auto_offer_meeting": true, "booking_url": ""}'::jsonb,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_sdr_config_account UNIQUE (account_id)
);

DROP TRIGGER IF EXISTS set_sdr_configurations_updated_at ON public.sdr_configurations;
CREATE TRIGGER set_sdr_configurations_updated_at BEFORE UPDATE ON public.sdr_configurations
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE public.sdr_configurations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS sdr_config_select ON public.sdr_configurations;
CREATE POLICY sdr_config_select ON public.sdr_configurations FOR SELECT
  USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));

DROP POLICY IF EXISTS sdr_config_all ON public.sdr_configurations;
CREATE POLICY sdr_config_all ON public.sdr_configurations FOR ALL
  USING (is_account_member(account_id, 'admin') OR (SELECT is_platform_member('mega_admin')));

-- 2. Estado de Qualificação BANT em Conversas SDR
CREATE TABLE IF NOT EXISTS public.sdr_qualifications (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id            uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  conversation_id       uuid REFERENCES public.conversations(id) ON DELETE CASCADE,
  contact_id            uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  lead_id               uuid REFERENCES public.prospecting_leads(id) ON DELETE SET NULL,
  budget_status         text NOT NULL DEFAULT 'unknown',
  authority_status      text NOT NULL DEFAULT 'unknown',
  need_summary          text,
  timeline_status       text NOT NULL DEFAULT 'unknown',
  bant_score            integer NOT NULL DEFAULT 0 CHECK (bant_score >= 0 AND bant_score <= 100),
  stage                 text NOT NULL DEFAULT 'discovery' CHECK (stage IN ('discovery', 'qualifying', 'objection_handling', 'scheduling', 'handed_off', 'disqualified')),
  handoff_reason        text,
  updated_at            timestamptz NOT NULL DEFAULT now(),
  created_at            timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sdr_qual_account ON public.sdr_qualifications(account_id, stage);
CREATE INDEX IF NOT EXISTS idx_sdr_qual_conv ON public.sdr_qualifications(conversation_id);

DROP TRIGGER IF EXISTS set_sdr_qualifications_updated_at ON public.sdr_qualifications;
CREATE TRIGGER set_sdr_qualifications_updated_at BEFORE UPDATE ON public.sdr_qualifications
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE public.sdr_qualifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS sdr_qual_select ON public.sdr_qualifications;
CREATE POLICY sdr_qual_select ON public.sdr_qualifications FOR SELECT
  USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));

DROP POLICY IF EXISTS sdr_qual_all ON public.sdr_qualifications;
CREATE POLICY sdr_qual_all ON public.sdr_qualifications FOR ALL
  USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));

-- 3. Agendamento de Reuniões Comerciais (Calendário Integrado)
CREATE TABLE IF NOT EXISTS public.meetings (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id          uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  contact_id          uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  lead_id             uuid REFERENCES public.prospecting_leads(id) ON DELETE SET NULL,
  deal_id             uuid REFERENCES public.deals(id) ON DELETE SET NULL,
  assigned_user_id    uuid,
  title               text NOT NULL,
  scheduled_start     timestamptz NOT NULL,
  scheduled_end       timestamptz NOT NULL,
  meeting_url         text,
  provider            text NOT NULL DEFAULT 'internal' CHECK (provider IN ('internal', 'google_calendar', 'cal_com', 'calendly')),
  external_event_id   text,
  status              text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'completed', 'cancelled', 'no_show')),
  notes               text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_meetings_account ON public.meetings(account_id, scheduled_start);

DROP TRIGGER IF EXISTS set_meetings_updated_at ON public.meetings;
CREATE TRIGGER set_meetings_updated_at BEFORE UPDATE ON public.meetings
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE public.meetings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS meetings_select ON public.meetings;
CREATE POLICY meetings_select ON public.meetings FOR SELECT
  USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));

DROP POLICY IF EXISTS meetings_all ON public.meetings;
CREATE POLICY meetings_all ON public.meetings FOR ALL
  USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));


-- ------------------------------------------------------------
-- MIGRATION: 077_plan_prospecting_limits.sql
-- ------------------------------------------------------------
-- ============================================================
-- 077_plan_prospecting_limits.sql
--
-- Woodesk / WooChat — Limites e Quotas SaaS por Tenant (Prospecção & Outbound)
-- Adiciona colunas não-destrutivas em `plan_limits` para governar
-- cotas mensais de prospecção B2B, cadências ativas, e-mails e Agente SDR.
-- ============================================================

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'plan_limits'
  ) THEN
    ALTER TABLE public.plan_limits
      ADD COLUMN IF NOT EXISTS max_prospecting_leads_month integer NOT NULL DEFAULT 1000,
      ADD COLUMN IF NOT EXISTS max_cadences integer NOT NULL DEFAULT 10,
      ADD COLUMN IF NOT EXISTS max_daily_outbound_emails integer NOT NULL DEFAULT 150,
      ADD COLUMN IF NOT EXISTS allow_ai_sdr boolean NOT NULL DEFAULT true;
  END IF;
END $$;


-- ------------------------------------------------------------
-- MIGRATION: 078_reseller_subscription_fields.sql
-- ------------------------------------------------------------
-- ============================================================
-- 078_reseller_subscription_fields.sql
--
-- Plano e vigência comercial da própria revenda parceira.
-- A migração é aditiva e segura para reexecução.
-- ============================================================

ALTER TABLE public.resellers
  ADD COLUMN IF NOT EXISTS plan_id UUID REFERENCES public.plans(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS subscription_status TEXT NOT NULL DEFAULT 'active'
    CHECK (subscription_status IN ('active', 'trial', 'past_due', 'suspended', 'canceled')),
  ADD COLUMN IF NOT EXISTS subscription_ends_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS notes TEXT;

CREATE INDEX IF NOT EXISTS idx_resellers_plan_id ON public.resellers(plan_id);
CREATE INDEX IF NOT EXISTS idx_resellers_subscription_ends_at ON public.resellers(subscription_ends_at);


-- ------------------------------------------------------------
-- MIGRATION: 079_waha_provider.sql
-- ------------------------------------------------------------
-- Enable WAHA as the QR-based WhatsApp provider.
-- Legacy connectors (Evolution/Wuzapi) are no longer supported by the active
-- provider registry. Preserve their stored configuration as Meta rows before
-- tightening the constraint; otherwise a clean replay or an existing tenant
-- with legacy data fails while recreating the check constraint.
UPDATE whatsapp_config
SET provider = 'meta'
WHERE provider NOT IN ('meta', 'waha');

UPDATE whatsapp_channels
SET provider = 'meta'
WHERE provider NOT IN ('meta', 'waha');

ALTER TABLE whatsapp_config DROP CONSTRAINT IF EXISTS whatsapp_config_provider_check;
ALTER TABLE whatsapp_config ADD CONSTRAINT whatsapp_config_provider_check CHECK (provider IN ('meta', 'waha'));

ALTER TABLE whatsapp_channels DROP CONSTRAINT IF EXISTS whatsapp_channels_provider_check;
ALTER TABLE whatsapp_channels ADD CONSTRAINT whatsapp_channels_provider_check CHECK (provider IN ('meta', 'waha'));

CREATE INDEX IF NOT EXISTS idx_whatsapp_channels_waha_session
  ON whatsapp_channels(provider, phone_number_id)
  WHERE provider = 'waha';


-- ------------------------------------------------------------
-- MIGRATION: 080_waha_multi_instance_production.sql
-- ------------------------------------------------------------
-- ============================================================
-- 080_waha_multi_instance_production.sql
--
-- 1. Link conversations to their originating/assigned WhatsApp
--    channel (`whatsapp_channels.id`) so multi-instance accounts
--    (multiple named WAHA sessions) route outbound replies through
--    the exact instance that owns the conversation.
-- 2. Mark legacy non-Meta rows (e.g. phone_number_id starting with '+'
--    or access_token from legacy wa-akg) as disconnected so they do
--    not shadow active WAHA instances during outbound routing.
-- ============================================================

ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS channel_id UUID REFERENCES public.whatsapp_channels(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_conversations_channel_id
  ON public.conversations(account_id, channel_id)
  WHERE channel_id IS NOT NULL;

UPDATE public.whatsapp_config
SET status = 'disconnected',
    updated_at = NOW()
WHERE provider = 'meta'
  AND status = 'connected'
  AND (
    phone_number_id LIKE '+%'
    OR access_token LIKE 'wa-akg-%'
  );

UPDATE public.whatsapp_channels
SET connection_state = 'disconnected',
    updated_at = NOW()
WHERE provider = 'meta'
  AND connection_state = 'connected'
  AND (
    phone_number_id LIKE '+%'
    OR access_token IS NULL
    OR access_token LIKE 'wa-akg-%'
  );


-- ------------------------------------------------------------
-- MIGRATION: 081_typebot_full_features.sql
-- ------------------------------------------------------------
-- ============================================================
-- Migration 081: Full Typebot Feature Compatibility for Funnels (Flows)
-- ============================================================
-- Expands the flow_nodes.node_type CHECK constraint to support the
-- complete Typebot taxonomy without suppressing any native features:
--   - Bubbles: send_message, send_media, embed
--   - Inputs: collect_input, collect_number, collect_email,
--             collect_phone, collect_date, send_buttons, send_list,
--             rating, collect_file, payment
--   - Logic: start, condition, set_variable, wait_delay, redirect,
--            code_script, handoff, end
--   - Integrations: webhook, http_fetch, ai_chat, crm_lead,
--                   send_email, google_sheets, set_tag
-- ============================================================

ALTER TABLE flow_nodes
  DROP CONSTRAINT IF EXISTS flow_nodes_node_type_check;

ALTER TABLE flow_nodes
  ADD CONSTRAINT flow_nodes_node_type_check
  CHECK (node_type IN (
    'start',
    'send_message',
    'send_media',
    'embed',
    'collect_input',
    'collect_number',
    'collect_email',
    'collect_phone',
    'collect_date',
    'send_buttons',
    'send_list',
    'rating',
    'collect_file',
    'payment',
    'condition',
    'set_variable',
    'wait_delay',
    'redirect',
    'code_script',
    'handoff',
    'end',
    'webhook',
    'http_fetch',
    'ai_chat',
    'crm_lead',
    'send_email',
    'google_sheets',
    'set_tag'
  ));


-- ------------------------------------------------------------
-- MIGRATION: 082_flow_advanced_features.sql
-- ------------------------------------------------------------
-- ============================================================
-- Migration 082: Advanced Funnel Features (A/B Testing & Meta Flows)
-- ============================================================
-- Expands the flow_nodes.node_type CHECK constraint to support:
--   - ab_split: Split traffic between branches A and B with weighted percentage
--   - meta_flow: WhatsApp Native Interactive Flows (Meta Forms)
-- ============================================================

ALTER TABLE flow_nodes
  DROP CONSTRAINT IF EXISTS flow_nodes_node_type_check;

ALTER TABLE flow_nodes
  ADD CONSTRAINT flow_nodes_node_type_check
  CHECK (node_type IN (
    'start',
    'send_message',
    'send_media',
    'embed',
    'collect_input',
    'collect_number',
    'collect_email',
    'collect_phone',
    'collect_date',
    'send_buttons',
    'send_list',
    'rating',
    'collect_file',
    'payment',
    'condition',
    'set_variable',
    'wait_delay',
    'redirect',
    'code_script',
    'ab_split',
    'meta_flow',
    'handoff',
    'end',
    'webhook',
    'http_fetch',
    'ai_chat',
    'crm_lead',
    'send_email',
    'google_sheets',
    'set_tag'
  ));


-- ------------------------------------------------------------
-- MIGRATION: 083_freellm_integration.sql
-- ------------------------------------------------------------
-- ============================================================
-- 083_freellm_integration.sql — FreeLLM (Wootech) integration & platform credits
-- ============================================================

-- 1. Allow 'freellm' provider in ai_configs and add platform credits support
ALTER TABLE ai_configs
  DROP CONSTRAINT IF EXISTS ai_configs_provider_check;

ALTER TABLE ai_configs
  ADD CONSTRAINT ai_configs_provider_check
  CHECK (provider IN ('openai', 'anthropic', 'openai_compatible', 'freellm'));

ALTER TABLE ai_configs
  ADD COLUMN IF NOT EXISTS use_platform_credits BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS freellm_endpoint_type TEXT NOT NULL DEFAULT 'chat_completions';

ALTER TABLE ai_configs
  DROP CONSTRAINT IF EXISTS ai_configs_freellm_endpoint_type_check;

ALTER TABLE ai_configs
  ADD CONSTRAINT ai_configs_freellm_endpoint_type_check
  CHECK (freellm_endpoint_type IN ('chat_completions', 'responses', 'messages'));

-- Make api_key nullable when use_platform_credits is TRUE
ALTER TABLE ai_configs ALTER COLUMN api_key DROP NOT NULL;

-- 2. Allow 'freellm' provider in ai_usage_log
ALTER TABLE ai_usage_log
  DROP CONSTRAINT IF EXISTS ai_usage_log_provider_check;

ALTER TABLE ai_usage_log
  ADD CONSTRAINT ai_usage_log_provider_check
  CHECK (provider IN ('openai', 'anthropic', 'openai_compatible', 'freellm'));

-- 3. FreeLLM Account Credits (released by Mega Admin for Account X to use in their agents)
CREATE TABLE IF NOT EXISTS public.freellm_account_credits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  allocated_tokens BIGINT NOT NULL DEFAULT 1000000, -- default 1M tokens
  used_tokens BIGINT NOT NULL DEFAULT 0,
  allow_agents BOOLEAN NOT NULL DEFAULT TRUE,
  granted_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT freellm_account_credits_account_id_key UNIQUE (account_id)
);

CREATE INDEX IF NOT EXISTS idx_freellm_account_credits_account ON public.freellm_account_credits(account_id);

ALTER TABLE public.freellm_account_credits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS freellm_credits_select ON public.freellm_account_credits;
CREATE POLICY freellm_credits_select ON public.freellm_account_credits
  FOR SELECT USING (is_account_member(account_id) OR is_platform_member('support'));

DROP POLICY IF EXISTS freellm_credits_admin ON public.freellm_account_credits;
CREATE POLICY freellm_credits_admin ON public.freellm_account_credits
  FOR ALL USING (is_platform_member('mega_admin'));

-- 4. Platform FreeLLM Master Configuration (managed globally by Mega Admin)
CREATE TABLE IF NOT EXISTS public.platform_freellm_config (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  base_url TEXT NOT NULL DEFAULT 'https://free.wootech.com.br/v1',
  api_key_encrypted TEXT,
  default_model TEXT NOT NULL DEFAULT 'auto',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.platform_freellm_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS platform_freellm_select ON public.platform_freellm_config;
CREATE POLICY platform_freellm_select ON public.platform_freellm_config
  FOR SELECT USING (is_platform_member('support'));

DROP POLICY IF EXISTS platform_freellm_admin ON public.platform_freellm_config;
CREATE POLICY platform_freellm_admin ON public.platform_freellm_config
  FOR ALL USING (is_platform_member('mega_admin'));

-- Seed default platform FreeLLM configuration row if none exists
INSERT INTO public.platform_freellm_config (base_url, default_model, is_active)
SELECT 'https://free.wootech.com.br/v1', 'auto', TRUE
WHERE NOT EXISTS (SELECT 1 FROM public.platform_freellm_config);


-- ------------------------------------------------------------
-- MIGRATION: 084_agent_presets.sql
-- ------------------------------------------------------------
-- ============================================================
-- 084_agent_presets.sql
--
-- Woodesk / WooChat — Presets e Modelos de Agentes de IA por Nicho
-- Permite armazenar agentes pré-configurados por nicho (Negócios Locais,
-- Infoprodutos, Serviços e Customizados) para fácil alternância,
-- customização e geração automatizada via IA.
--
-- Idempotente, não-destrutiva e com RLS restrito.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.ai_agent_presets (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id          uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  name                text NOT NULL,
  niche               text NOT NULL,
  category            text NOT NULL DEFAULT 'custom' CHECK (category IN ('local_business', 'infoproduct', 'custom')),
  description         text,
  avatar_emoji        text NOT NULL DEFAULT '🤖',
  system_prompt       text NOT NULL,
  company_pitch       text,
  objection_playbook  jsonb NOT NULL DEFAULT '[]'::jsonb,
  bant_questions      jsonb NOT NULL DEFAULT '{"budget": true, "authority": true, "need": true, "timeline": true}'::jsonb,
  handoff_rules       jsonb NOT NULL DEFAULT '{"min_bant_score": 70, "auto_offer_meeting": true, "booking_url": ""}'::jsonb,
  sample_messages     jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_favorite         boolean NOT NULL DEFAULT false,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_agent_presets_account ON public.ai_agent_presets(account_id, category);

DROP TRIGGER IF EXISTS set_ai_agent_presets_updated_at ON public.ai_agent_presets;
CREATE TRIGGER set_ai_agent_presets_updated_at BEFORE UPDATE ON public.ai_agent_presets
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE public.ai_agent_presets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS agent_presets_select ON public.ai_agent_presets;
CREATE POLICY agent_presets_select ON public.ai_agent_presets FOR SELECT
  USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));

DROP POLICY IF EXISTS agent_presets_all ON public.ai_agent_presets;
CREATE POLICY agent_presets_all ON public.ai_agent_presets FOR ALL
  USING (is_account_member(account_id, 'admin') OR (SELECT is_platform_member('mega_admin')));


-- ------------------------------------------------------------
-- MIGRATION: 085_google_business_locations.sql
-- ------------------------------------------------------------
-- Migration 085: Google Meu Negócio & Locais Próximos (Places Near Me)
-- Suporte a filiais, busca geográfica por raio/proximidade (Haversine), link de rotas do Google Maps e avaliações.

CREATE TABLE IF NOT EXISTS place_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  rank INT NOT NULL DEFAULT 10,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT place_categories_account_name_key UNIQUE (account_id, name)
);

CREATE TABLE IF NOT EXISTS place_locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  category_id UUID REFERENCES place_categories(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  address TEXT,
  phone TEXT,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  google_place_id TEXT,
  google_maps_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT place_locations_latitude_check CHECK (latitude BETWEEN -90 AND 90),
  CONSTRAINT place_locations_longitude_check CHECK (longitude BETWEEN -180 AND 180)
);

CREATE TABLE IF NOT EXISTS google_business_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE UNIQUE,
  business_name TEXT,
  main_place_id TEXT,
  review_link TEXT,
  auto_review_request BOOLEAN NOT NULL DEFAULT FALSE,
  min_satisfaction_score INT NOT NULL DEFAULT 4,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_place_locations_account ON place_locations(account_id);
CREATE INDEX IF NOT EXISTS idx_place_locations_category ON place_locations(category_id);
CREATE INDEX IF NOT EXISTS idx_place_categories_account ON place_categories(account_id);

ALTER TABLE place_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE place_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE google_business_configs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Membros acessam categorias da conta" ON place_categories;
CREATE POLICY "Membros acessam categorias da conta" ON place_categories
  FOR ALL USING (is_account_member(account_id));

DROP POLICY IF EXISTS "Membros acessam locais da conta" ON place_locations;
CREATE POLICY "Membros acessam locais da conta" ON place_locations
  FOR ALL USING (is_account_member(account_id));

DROP POLICY IF EXISTS "Membros acessam config google da conta" ON google_business_configs;
CREATE POLICY "Membros acessam config google da conta" ON google_business_configs
  FOR ALL USING (is_account_member(account_id));


-- ------------------------------------------------------------
-- MIGRATION: 086_woodesk_engine_integration.sql
-- ------------------------------------------------------------
-- Migration 086: Woodesk Automation Engine Integration (ChatbotX Unlocked Engine)
-- Permite conectar o WACRM ao motor de automação e fluxos visuais Woodesk Engine.

CREATE TABLE IF NOT EXISTS woodesk_engine_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE UNIQUE,
  engine_url TEXT NOT NULL DEFAULT 'http://localhost:3123',
  api_token TEXT,
  workspace_id TEXT,
  webhook_secret TEXT,
  is_enabled BOOLEAN NOT NULL DEFAULT true,
  sso_secret TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS woodesk_flow_bindings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  event_match_value TEXT,
  flow_id TEXT NOT NULL,
  flow_name TEXT,
  inbound_webhook_token TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS woodesk_engine_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  direction TEXT NOT NULL CHECK (direction IN ('outbound_to_engine', 'inbound_from_engine')),
  event_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'success',
  payload JSONB,
  response JSONB,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_woodesk_configs_account ON woodesk_engine_configs(account_id);
CREATE INDEX IF NOT EXISTS idx_woodesk_bindings_account ON woodesk_flow_bindings(account_id);
CREATE INDEX IF NOT EXISTS idx_woodesk_bindings_event ON woodesk_flow_bindings(event_type, is_active);
CREATE INDEX IF NOT EXISTS idx_woodesk_logs_account_created ON woodesk_engine_logs(account_id, created_at DESC);

ALTER TABLE woodesk_engine_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE woodesk_flow_bindings ENABLE ROW LEVEL SECURITY;
ALTER TABLE woodesk_engine_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can manage their account woodesk configs" ON woodesk_engine_configs;
CREATE POLICY "Users can manage their account woodesk configs"
  ON woodesk_engine_configs
  FOR ALL
  USING (is_account_member(account_id));

DROP POLICY IF EXISTS "Users can manage their account flow bindings" ON woodesk_flow_bindings;
CREATE POLICY "Users can manage their account flow bindings"
  ON woodesk_flow_bindings
  FOR ALL
  USING (is_account_member(account_id));

DROP POLICY IF EXISTS "Users can view their account engine logs" ON woodesk_engine_logs;
CREATE POLICY "Users can view their account engine logs"
  ON woodesk_engine_logs
  FOR ALL
  USING (is_account_member(account_id));


-- ------------------------------------------------------------
-- MIGRATION: 087_flow_form_sessions.sql
-- ------------------------------------------------------------
-- Migration 087: Flow Form Sessions for Micro-Flows Webview (WAHA + Meta)
-- Permite criação de formulários webview com expiração e sincronização de fluxo.

CREATE TABLE IF NOT EXISTS flow_form_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token TEXT UNIQUE NOT NULL,
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  flow_id UUID REFERENCES flows(id) ON DELETE CASCADE,
  flow_run_id UUID REFERENCES flow_runs(id) ON DELETE CASCADE,
  node_key TEXT NOT NULL,
  contact_id UUID REFERENCES contacts(id) ON DELETE CASCADE,
  conversation_id UUID REFERENCES conversations(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'Formulário de Atendimento',
  description TEXT,
  submit_label TEXT NOT NULL DEFAULT 'Enviar Informações',
  schema JSONB NOT NULL DEFAULT '[]'::jsonb,
  answers JSONB DEFAULT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'submitted', 'expired')),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '24 hours'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  submitted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_flow_form_sessions_token ON flow_form_sessions(token);
CREATE INDEX IF NOT EXISTS idx_flow_form_sessions_run ON flow_form_sessions(flow_run_id);
CREATE INDEX IF NOT EXISTS idx_flow_form_sessions_account ON flow_form_sessions(account_id);

ALTER TABLE flow_form_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "account_members_manage_form_sessions" ON flow_form_sessions;
CREATE POLICY "account_members_manage_form_sessions" ON flow_form_sessions
  FOR ALL TO authenticated
  USING (is_account_member(account_id))
  WITH CHECK (is_account_member(account_id));


-- ------------------------------------------------------------
-- MIGRATION: 088_flow_form_resume.sql
-- ------------------------------------------------------------
-- Store the exact form a run is awaiting and the durable resumption state.
ALTER TABLE flow_runs
  ADD COLUMN IF NOT EXISTS waiting_form_session_id uuid REFERENCES flow_form_sessions(id) ON DELETE SET NULL;

ALTER TABLE flow_form_sessions
  ADD COLUMN IF NOT EXISTS resume_state text CHECK (resume_state IN ('queued', 'processing', 'advancing', 'completed', 'review')),
  ADD COLUMN IF NOT EXISTS resume_attempt_id uuid,
  ADD COLUMN IF NOT EXISTS resume_started_at timestamptz;

-- Existing open links remain valid only if they are the current form for the run.
UPDATE flow_runs AS run
SET waiting_form_session_id = latest.id
FROM (
  SELECT DISTINCT ON (session.flow_run_id, session.node_key) session.id, session.flow_run_id, session.node_key
  FROM flow_form_sessions AS session
  WHERE session.flow_run_id IS NOT NULL
  ORDER BY session.flow_run_id, session.node_key, session.created_at DESC, session.id DESC
) AS latest
JOIN flow_form_sessions AS session ON session.id = latest.id
WHERE run.id = latest.flow_run_id
  AND run.account_id = session.account_id
  AND run.flow_id = session.flow_id
  AND run.current_node_key = latest.node_key
  AND run.status = 'active'
  AND run.waiting_form_session_id IS NULL
  AND session.status = 'pending'
  AND session.expires_at > now();

-- Public links are served by token-aware service-role handlers.
DROP POLICY IF EXISTS account_members_manage_form_sessions ON flow_form_sessions;


-- ------------------------------------------------------------
-- MIGRATION: 089_agent_instance_binding.sql
-- ------------------------------------------------------------
-- ============================================================
-- 089_agent_instance_binding.sql
--
-- Woodesk / WooChat — Vinculação de Agentes de IA a Instâncias do WhatsApp
-- Permite associar agentes a instâncias específicas (whatsapp_channels)
-- ou deixá-los globais (todas as instâncias), com ativação individual.
--
-- Idempotente, não-destrutiva e compatível com RLS.
-- ============================================================

-- 1. Colunas em ai_agent_presets
ALTER TABLE public.ai_agent_presets
  ADD COLUMN IF NOT EXISTS whatsapp_channel_id UUID REFERENCES public.whatsapp_channels(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;

-- 2. Coluna em whatsapp_channels para consulta direta do agente da instância
ALTER TABLE public.whatsapp_channels
  ADD COLUMN IF NOT EXISTS ai_agent_id UUID REFERENCES public.ai_agent_presets(id) ON DELETE SET NULL;

-- 3. Índices para performance em consultas de mensagens inbound
CREATE INDEX IF NOT EXISTS idx_ai_agent_presets_channel
  ON public.ai_agent_presets(account_id, whatsapp_channel_id);

CREATE INDEX IF NOT EXISTS idx_whatsapp_channels_agent
  ON public.whatsapp_channels(account_id, ai_agent_id);


-- ------------------------------------------------------------
-- MIGRATION: 090_plan_modules.sql
-- ------------------------------------------------------------
-- 090_plan_modules
-- Additive, idempotent feature entitlements for SaaS plans.

CREATE TABLE IF NOT EXISTS modules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  category TEXT NOT NULL DEFAULT 'core',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_core BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS plan_modules (
  plan_id UUID NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  module_id UUID NOT NULL REFERENCES modules(id) ON DELETE CASCADE,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (plan_id, module_id)
);

CREATE INDEX IF NOT EXISTS idx_plan_modules_module ON plan_modules(module_id);

ALTER TABLE modules ENABLE ROW LEVEL SECURITY;
ALTER TABLE plan_modules ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS modules_select ON modules;
DROP POLICY IF EXISTS modules_admin ON modules;
CREATE POLICY modules_select ON modules FOR SELECT USING (TRUE);
CREATE POLICY modules_admin ON modules FOR ALL USING (is_platform_member('mega_admin'));

DROP POLICY IF EXISTS plan_modules_select ON plan_modules;
DROP POLICY IF EXISTS plan_modules_admin ON plan_modules;
CREATE POLICY plan_modules_select ON plan_modules FOR SELECT USING (TRUE);
CREATE POLICY plan_modules_admin ON plan_modules FOR ALL USING (is_platform_member('mega_admin'));

INSERT INTO modules (code, name, description, category, is_active, is_core, sort_order)
VALUES
  ('crm', 'CRM e contatos', 'Contatos, negócios e pipeline comercial.', 'core', TRUE, TRUE, 10),
  ('inbox', 'Inbox WhatsApp', 'Central de conversas e atendimento.', 'core', TRUE, TRUE, 20),
  ('automations', 'Automações', 'Automações orientadas a eventos.', 'engagement', TRUE, FALSE, 30),
  ('flows', 'Funis e fluxos', 'Construtor visual de funis e formulários.', 'engagement', TRUE, FALSE, 40),
  ('ai_agents', 'Agentes de IA', 'Agentes, autoatendimento e ações autônomas.', 'ai', TRUE, FALSE, 50),
  ('knowledge_base', 'Base de conhecimento', 'RAG e respostas baseadas em documentos.', 'ai', TRUE, FALSE, 60),
  ('broadcasts', 'Campanhas', 'Disparos e campanhas segmentadas.', 'engagement', TRUE, FALSE, 70),
  ('prospecting', 'Prospecção', 'Busca e importação de novos leads.', 'sales', TRUE, FALSE, 80),
  ('cadences', 'Cadências', 'Sequências comerciais multietapas.', 'sales', TRUE, FALSE, 90),
  ('radar_cnpj', 'Radar CNPJ', 'Prospecção por empresas e dados cadastrais.', 'sales', TRUE, FALSE, 100),
  ('reports_advanced', 'Relatórios avançados', 'Indicadores e análises avançadas.', 'analytics', TRUE, FALSE, 110),
  ('api_access', 'Acesso à API', 'Integrações por API pública.', 'platform', TRUE, FALSE, 120),
  ('whatsapp_meta', 'WhatsApp Meta', 'Conexão oficial com a Meta Cloud API.', 'channels', TRUE, FALSE, 130),
  ('whatsapp_qr', 'WhatsApp QR', 'Conexão por QR Code/WAHA.', 'channels', TRUE, FALSE, 140),
  ('white_label', 'White label', 'Marca e stack personalizadas.', 'platform', TRUE, FALSE, 150),
  ('real_estate', 'Módulo imobiliário', 'Recursos e configuração para imobiliárias.', 'vertical', TRUE, FALSE, 200),
  ('medical_clinic', 'Módulo de clínicas', 'Recursos e configuração para clínicas médicas.', 'vertical', TRUE, FALSE, 210),
  ('construction_store', 'Módulo de materiais', 'Recursos para lojas de materiais de construção.', 'vertical', TRUE, FALSE, 220),
  ('barbershop', 'Módulo de barbearias', 'Recursos para barbearias e estética.', 'vertical', TRUE, FALSE, 230)
ON CONFLICT (code) DO NOTHING;

-- Existing plans remain fully compatible: core capabilities are enabled for all
-- plans, while premium capabilities are progressively enabled by tier.
INSERT INTO plan_modules (plan_id, module_id, enabled)
SELECT p.id, m.id,
  CASE
    WHEN m.is_core THEN TRUE
    WHEN p.code = 'starter' THEN m.code IN ('automations', 'whatsapp_meta')
    WHEN p.code = 'pro' THEN m.code NOT IN ('white_label')
    ELSE TRUE
  END
FROM plans p CROSS JOIN modules m
ON CONFLICT (plan_id, module_id) DO NOTHING;


-- ------------------------------------------------------------
-- MIGRATION: 091_vertical_modules.sql
-- ------------------------------------------------------------
-- 091_vertical_modules
-- Adds the first vertical modules without changing existing account data.

INSERT INTO modules (code, name, description, category, is_active, is_core, sort_order)
VALUES
  ('legal_services', 'Módulo jurídico', 'Triagem de demandas, consultas, prazos e contratação para escritórios.', 'vertical', TRUE, FALSE, 240),
  ('automotive', 'Módulo automotivo', 'Clientes, veículos, orçamentos, serviços e revisões.', 'vertical', TRUE, FALSE, 250)
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  category = EXCLUDED.category,
  is_active = EXCLUDED.is_active,
  sort_order = EXCLUDED.sort_order,
  updated_at = NOW();

INSERT INTO plan_modules (plan_id, module_id, enabled)
SELECT p.id, m.id, (p.code <> 'starter')
FROM plans p
JOIN modules m ON m.code IN ('legal_services', 'automotive')
ON CONFLICT (plan_id, module_id) DO NOTHING;


-- ------------------------------------------------------------
-- MIGRATION: 092_vertical_records.sql
-- ------------------------------------------------------------
-- 092_vertical_records
-- Generic tenant-scoped records for the first vertical MVP. Domain-specific
-- tables can be introduced later without changing the module contract.

CREATE TABLE IF NOT EXISTS vertical_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  module_code TEXT NOT NULL CHECK (module_code IN ('real_estate', 'medical_clinic', 'legal_services', 'automotive')),
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vertical_records_account_module
  ON vertical_records(account_id, module_code, created_at DESC);

ALTER TABLE vertical_records ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS vertical_records_member_select ON vertical_records;
DROP POLICY IF EXISTS vertical_records_member_insert ON vertical_records;
DROP POLICY IF EXISTS vertical_records_member_update ON vertical_records;
DROP POLICY IF EXISTS vertical_records_member_delete ON vertical_records;
CREATE POLICY vertical_records_member_select ON vertical_records FOR SELECT USING (is_account_member(account_id));
CREATE POLICY vertical_records_member_insert ON vertical_records FOR INSERT WITH CHECK (is_account_member(account_id, 'agent'));
CREATE POLICY vertical_records_member_update ON vertical_records FOR UPDATE USING (is_account_member(account_id, 'agent')) WITH CHECK (is_account_member(account_id, 'agent'));
CREATE POLICY vertical_records_member_delete ON vertical_records FOR DELETE USING (is_account_member(account_id, 'admin'));


-- ------------------------------------------------------------
-- MIGRATION: 093_voicebox_woochat.sql
-- ------------------------------------------------------------
-- WooChat Voicebox configuration and per-agent voice policy.
-- Additive and idempotent: existing agents remain text-only.

CREATE TABLE IF NOT EXISTS public.voicebox_configs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL UNIQUE REFERENCES public.accounts(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  default_voice_id text NOT NULL DEFAULT 'woochat-consultant-pt',
  language text NOT NULL DEFAULT 'pt-BR',
  default_speed numeric(3,2) NOT NULL DEFAULT 1.0 CHECK (default_speed > 0 AND default_speed <= 2),
  fallback_to_text boolean NOT NULL DEFAULT true,
  max_chars integer NOT NULL DEFAULT 1200 CHECK (max_chars BETWEEN 100 AND 5000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.ai_agent_presets
  ADD COLUMN IF NOT EXISTS voice_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS voice_profile_id text,
  ADD COLUMN IF NOT EXISTS voice_reply_mode text NOT NULL DEFAULT 'text'
    CHECK (voice_reply_mode IN ('text', 'voice', 'text_and_voice')),
  ADD COLUMN IF NOT EXISTS voice_speed numeric(3,2) CHECK (voice_speed IS NULL OR (voice_speed > 0 AND voice_speed <= 2));

ALTER TABLE public.voicebox_configs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS voicebox_configs_select ON public.voicebox_configs;
CREATE POLICY voicebox_configs_select ON public.voicebox_configs FOR SELECT
  USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));
DROP POLICY IF EXISTS voicebox_configs_write ON public.voicebox_configs;
CREATE POLICY voicebox_configs_write ON public.voicebox_configs FOR ALL
  USING (is_account_member(account_id, 'admin') OR (SELECT is_platform_member('mega_admin')))
  WITH CHECK (is_account_member(account_id, 'admin') OR (SELECT is_platform_member('mega_admin')));

DROP TRIGGER IF EXISTS set_voicebox_configs_updated_at ON public.voicebox_configs;
CREATE TRIGGER set_voicebox_configs_updated_at BEFORE UPDATE ON public.voicebox_configs
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();


-- ------------------------------------------------------------
-- MIGRATION: 094_agent_flow_omnichannel_pacing.sql
-- ------------------------------------------------------------
-- ============================================================
-- 094_agent_flow_omnichannel_pacing.sql
--
-- Woodesk / WooChat — Extensões para Agentes Autônomos, Vínculo de Fluxos,
-- Múltiplas Instâncias em Lista, Suporte Omnichannel e Humanização (Typing Presence).
--
-- Idempotente, não-destrutiva e retrocompatível.
-- ============================================================

-- 1. Colunas em ai_agent_presets para vinculação de fluxo, canais e humanização
ALTER TABLE public.ai_agent_presets
  ADD COLUMN IF NOT EXISTS flow_id UUID REFERENCES public.flows(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS whatsapp_channel_ids UUID[] NOT NULL DEFAULT '{}'::uuid[],
  ADD COLUMN IF NOT EXISTS supported_channels TEXT[] NOT NULL DEFAULT ARRAY['whatsapp']::text[],
  ADD COLUMN IF NOT EXISTS human_delay_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS typing_speed_wpm INTEGER NOT NULL DEFAULT 45,
  ADD COLUMN IF NOT EXISTS autonomous_actions JSONB NOT NULL DEFAULT '{"update_contact": true, "move_deal": true, "schedule_meeting": true}'::jsonb;

-- 2. Coluna em conversations para rastrear o tipo de canal (WhatsApp, Webchat, Instagram, etc)
ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS channel_type TEXT NOT NULL DEFAULT 'whatsapp';

-- 3. Índices de performance
CREATE INDEX IF NOT EXISTS idx_ai_agent_presets_flow
  ON public.ai_agent_presets(account_id, flow_id);

CREATE INDEX IF NOT EXISTS idx_ai_agent_presets_channel_ids
  ON public.ai_agent_presets USING GIN (whatsapp_channel_ids);

CREATE INDEX IF NOT EXISTS idx_ai_agent_presets_supported_channels
  ON public.ai_agent_presets USING GIN (supported_channels);

CREATE INDEX IF NOT EXISTS idx_conversations_channel_type
  ON public.conversations(account_id, channel_type);

-- 4. Backfill retrocompatível: popula whatsapp_channel_ids a partir do canal único legado
UPDATE public.ai_agent_presets
SET whatsapp_channel_ids = ARRAY[whatsapp_channel_id]
WHERE whatsapp_channel_id IS NOT NULL
  AND (whatsapp_channel_ids IS NULL OR array_length(whatsapp_channel_ids, 1) IS NULL);


-- ------------------------------------------------------------
-- MIGRATION: 095_pix_payments.sql
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS pix_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  flow_run_id uuid REFERENCES flow_runs(id) ON DELETE SET NULL,
  contact_id uuid REFERENCES contacts(id) ON DELETE SET NULL,
  provider text NOT NULL DEFAULT 'abacatepay',
  provider_billing_id text NOT NULL,
  status text NOT NULL DEFAULT 'PENDING',
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  currency text NOT NULL DEFAULT 'BRL',
  checkout_url text,
  qr_code_text text,
  qr_code_url text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(provider, provider_billing_id)
);
CREATE INDEX IF NOT EXISTS pix_payments_flow_run_idx ON pix_payments(flow_run_id);
CREATE INDEX IF NOT EXISTS pix_payments_account_status_idx ON pix_payments(account_id, status);
ALTER TABLE pix_payments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS pix_payments_member_select ON pix_payments;
CREATE POLICY pix_payments_member_select ON pix_payments FOR SELECT USING (is_account_member(account_id));


-- ------------------------------------------------------------
-- MIGRATION: 096_reseller_pending_accounts.sql
-- ------------------------------------------------------------
-- Reseller-created customer accounts do not have an authenticated owner yet.
-- The invited admin becomes a member when redeem_invitation() is completed.
ALTER TABLE accounts
  ALTER COLUMN owner_user_id DROP NOT NULL;


-- ------------------------------------------------------------
-- MIGRATION: 097_voicebox_profiles_channels.sql
-- ------------------------------------------------------------
-- Voicebox profiles, consent and channel policy. Additive and idempotent.
CREATE TABLE IF NOT EXISTS public.voicebox_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  name text NOT NULL,
  provider_profile_id text,
  source_path text,
  consent_confirmed boolean NOT NULL DEFAULT false,
  consent_actor uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  consent_at timestamptz,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','ready','failed','revoked')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_voicebox_profiles_account ON public.voicebox_profiles(account_id);
ALTER TABLE public.voicebox_profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS voicebox_profiles_select ON public.voicebox_profiles;
CREATE POLICY voicebox_profiles_select ON public.voicebox_profiles FOR SELECT USING (is_account_member(account_id));
DROP POLICY IF EXISTS voicebox_profiles_write ON public.voicebox_profiles;
CREATE POLICY voicebox_profiles_write ON public.voicebox_profiles FOR ALL USING (is_account_member(account_id,'admin')) WITH CHECK (is_account_member(account_id,'admin'));

CREATE TABLE IF NOT EXISTS public.voicebox_channel_bindings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  channel_id uuid NOT NULL REFERENCES public.whatsapp_channels(id) ON DELETE CASCADE,
  profile_id uuid REFERENCES public.voicebox_profiles(id) ON DELETE SET NULL,
  enabled boolean NOT NULL DEFAULT true,
  reply_mode text NOT NULL DEFAULT 'voice' CHECK (reply_mode IN ('text','voice','text_and_voice')),
  UNIQUE(account_id, channel_id)
);
ALTER TABLE public.voicebox_channel_bindings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS voicebox_channel_bindings_select ON public.voicebox_channel_bindings;
CREATE POLICY voicebox_channel_bindings_select ON public.voicebox_channel_bindings FOR SELECT USING (is_account_member(account_id));
DROP POLICY IF EXISTS voicebox_channel_bindings_write ON public.voicebox_channel_bindings;
CREATE POLICY voicebox_channel_bindings_write ON public.voicebox_channel_bindings FOR ALL USING (is_account_member(account_id,'admin')) WITH CHECK (is_account_member(account_id,'admin'));

DROP TRIGGER IF EXISTS set_voicebox_profiles_updated_at ON public.voicebox_profiles;
CREATE TRIGGER set_voicebox_profiles_updated_at BEFORE UPDATE ON public.voicebox_profiles FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();


-- ------------------------------------------------------------
-- MIGRATION: 098_reseller_domain_provisioning.sql
-- ------------------------------------------------------------
-- Hosted white-label domain lifecycle and edge provisioning state.
ALTER TABLE public.tenant_hosts
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('pending', 'active', 'failed', 'disabled'));
ALTER TABLE public.tenant_hosts
  ADD COLUMN IF NOT EXISTS last_error text,
  ADD COLUMN IF NOT EXISTS provisioned_at timestamptz,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_tenant_hosts_reseller_status
  ON public.tenant_hosts(reseller_id, status);

COMMENT ON COLUMN public.tenant_hosts.status IS
  'Edge/TLS lifecycle. active means the hostname is published and ready.';


-- ------------------------------------------------------------
-- MIGRATION: 099_reseller_scoped_plans.sql
-- ------------------------------------------------------------
ALTER TABLE public.plans ADD COLUMN IF NOT EXISTS reseller_id UUID REFERENCES public.resellers(id) ON DELETE CASCADE;
ALTER TABLE public.plans DROP CONSTRAINT IF EXISTS plans_code_key;
CREATE UNIQUE INDEX IF NOT EXISTS plans_global_code_key ON public.plans (code) WHERE reseller_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS plans_reseller_code_key ON public.plans (reseller_id, code) WHERE reseller_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_plans_reseller_id ON public.plans(reseller_id);


-- ------------------------------------------------------------
-- MIGRATION: 100_prospecting_qualification.sql
-- ------------------------------------------------------------
-- Prospecção: filtros cadastrais e qualificação manual de Google/LinkedIn.
-- Aditiva e idempotente; não altera nem remove leads existentes.

ALTER TABLE public.prospecting_leads
  ADD COLUMN IF NOT EXISTS cnae_principal text,
  ADD COLUMN IF NOT EXISTS cnaes_secundarios jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS registration_status text,
  ADD COLUMN IF NOT EXISTS branch_type text,
  ADD COLUMN IF NOT EXISTS source_competence text,
  ADD COLUMN IF NOT EXISTS google_diagnostic_status text NOT NULL DEFAULT 'nao_verificado',
  ADD COLUMN IF NOT EXISTS google_maps_url text,
  ADD COLUMN IF NOT EXISTS google_diagnostic_at timestamptz,
  ADD COLUMN IF NOT EXISTS google_notes text,
  ADD COLUMN IF NOT EXISTS linkedin_company_url text,
  ADD COLUMN IF NOT EXISTS decision_maker_name text,
  ADD COLUMN IF NOT EXISTS decision_maker_title text,
  ADD COLUMN IF NOT EXISTS decision_maker_url text,
  ADD COLUMN IF NOT EXISTS decision_maker_source text,
  ADD COLUMN IF NOT EXISTS decision_maker_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS commercial_focus text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS priority_reason text,
  ADD COLUMN IF NOT EXISTS converted_contact_id uuid REFERENCES public.contacts(id) ON DELETE SET NULL;

ALTER TABLE public.prospecting_leads DROP CONSTRAINT IF EXISTS prospecting_leads_source_check;
ALTER TABLE public.prospecting_leads ADD CONSTRAINT prospecting_leads_source_check
  CHECK (source IN ('google_places', 'google_search', 'cnpj_lookup', 'csv_import', 'xlsx_import', 'manual', 'radar_receita_federal', 'openstreetmap'));

ALTER TABLE public.prospecting_leads DROP CONSTRAINT IF EXISTS prospecting_leads_google_diagnostic_status_check;
ALTER TABLE public.prospecting_leads ADD CONSTRAINT prospecting_leads_google_diagnostic_status_check
  CHECK (google_diagnostic_status IN ('nao_verificado', 'confirmado', 'perfil_nao_confirmado'));

CREATE INDEX IF NOT EXISTS idx_prospecting_leads_account_cnae
  ON public.prospecting_leads (account_id, cnae_principal);
CREATE INDEX IF NOT EXISTS idx_prospecting_leads_account_google_status
  ON public.prospecting_leads (account_id, google_diagnostic_status);


-- ------------------------------------------------------------
-- MIGRATION: 101_prospecting_query_quotas.sql
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.prospecting_searches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  provider_internal text NOT NULL,
  result_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_prospecting_searches_account_created
  ON public.prospecting_searches(account_id, created_at);

ALTER TABLE public.prospecting_searches ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS prospecting_searches_select ON public.prospecting_searches;
CREATE POLICY prospecting_searches_select ON public.prospecting_searches FOR SELECT
  USING (is_account_member(account_id, 'viewer'));

ALTER TABLE public.plan_limits
  ADD COLUMN IF NOT EXISTS max_prospecting_queries_month integer NOT NULL DEFAULT 100;


-- ------------------------------------------------------------
-- MIGRATION: 102_plan_audience.sql
-- ------------------------------------------------------------
ALTER TABLE public.plans
  ADD COLUMN IF NOT EXISTS audience TEXT NOT NULL DEFAULT 'user'
  CHECK (audience IN ('user', 'reseller'));

CREATE INDEX IF NOT EXISTS idx_plans_audience ON public.plans(audience, is_active);


-- ------------------------------------------------------------
-- MIGRATION: 103_reseller_plan_features.sql
-- ------------------------------------------------------------
ALTER TABLE public.plan_limits
  ADD COLUMN IF NOT EXISTS max_reseller_clients INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS max_users_per_client INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS max_channels_per_client INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS allow_white_label BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS allow_custom_domain BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS allow_client_billing BOOLEAN NOT NULL DEFAULT FALSE;


-- ------------------------------------------------------------
-- MIGRATION: 104_prospecting_saved_searches_and_dedup.sql
-- ------------------------------------------------------------
-- ============================================================
-- 104_prospecting_saved_searches_and_dedup.sql
--
-- Prospecção B2B:
--   1. Corrige RLS de INSERT em prospecting_searches (Radar CNPJ).
--   2. Deduplica (account_id, cnpj) não nulos e cria constraint UNIQUE
--      necessária para o upsert em /api/prospecting/import.
--   3. Adiciona metadados de execução em prospecting_lists para
--      pesquisas salvas e índices de consulta.
-- ============================================================

DROP POLICY IF EXISTS prospecting_searches_insert ON public.prospecting_searches;
CREATE POLICY prospecting_searches_insert ON public.prospecting_searches FOR INSERT
  WITH CHECK (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));

DO $$
BEGIN
  UPDATE public.prospecting_leads
  SET cnpj = NULL
  WHERE cnpj IS NOT NULL AND btrim(cnpj) = '';

  DELETE FROM public.prospecting_leads p
  USING (
    SELECT id,
           ROW_NUMBER() OVER (
             PARTITION BY account_id, cnpj
             ORDER BY updated_at DESC NULLS LAST, created_at DESC NULLS LAST, id DESC
           ) AS rn
    FROM public.prospecting_leads
    WHERE cnpj IS NOT NULL
  ) dup
  WHERE p.id = dup.id AND dup.rn > 1;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'uq_prospecting_leads_account_cnpj'
      AND conrelid = 'public.prospecting_leads'::regclass
  ) THEN
    ALTER TABLE public.prospecting_leads
      ADD CONSTRAINT uq_prospecting_leads_account_cnpj UNIQUE (account_id, cnpj);
  END IF;
END $$;

ALTER TABLE public.prospecting_lists
  ADD COLUMN IF NOT EXISTS search_type text NOT NULL DEFAULT 'maps',
  ADD COLUMN IF NOT EXISTS provider_used text,
  ADD COLUMN IF NOT EXISTS last_run_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_prospecting_lists_account_created
  ON public.prospecting_lists (account_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_prospecting_leads_account_list
  ON public.prospecting_leads (account_id, list_id);


-- ------------------------------------------------------------
-- MIGRATION: 105_public_integrations_api.sql
-- ------------------------------------------------------------
-- Public API access for the encrypted tenant integration registry.
-- The scope is stored in api_keys.scopes (free text[]), so this migration
-- documents the contract without changing existing key rows.
--
-- integrations:manage grants CRUD over integration metadata and secrets.
-- Responses never include decrypted credentials.
COMMENT ON TABLE public.tenant_integrations IS
  'Encrypted per-account integrations. Public API scope: integrations:manage.';


-- ------------------------------------------------------------
-- MIGRATION: 106_harden_secrets_rls.sql
-- ------------------------------------------------------------
-- Migration 106: Harden secrets and engine tables
--
-- The Woodesk engine tables are read and written only by server-side code
-- using the service-role key (see src/lib/engine/client.ts and
-- src/app/api/engine/**). The broad member policies introduced in 086 let
-- any authenticated member read api_token, webhook_secret, sso_secret and
-- inbound_webhook_token through PostgREST. Remove those grants entirely:
-- the service role bypasses RLS, so server-side flows keep working.

DROP POLICY IF EXISTS "Users can manage their account woodesk configs" ON woodesk_engine_configs;
DROP POLICY IF EXISTS "Users can manage their account flow bindings" ON woodesk_flow_bindings;
DROP POLICY IF EXISTS "Users can view their account engine logs" ON woodesk_engine_logs;

REVOKE ALL ON TABLE woodesk_engine_configs FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE woodesk_flow_bindings FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE woodesk_engine_logs FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE woodesk_engine_configs TO service_role;
GRANT ALL ON TABLE woodesk_flow_bindings TO service_role;
GRANT ALL ON TABLE woodesk_engine_logs TO service_role;

-- 095 created this policy without an IF NOT EXISTS guard. Recreate it
-- idempotently so replaying migrations does not fail with 42710.
DROP POLICY IF EXISTS pix_payments_member_select ON pix_payments;
CREATE POLICY pix_payments_member_select ON pix_payments
  FOR SELECT USING (is_account_member(account_id));


-- ------------------------------------------------------------
-- MIGRATION: 107_team_sectors_and_strict_assignment_visibility.sql
-- ------------------------------------------------------------
-- 107_team_sectors_and_strict_assignment_visibility.sql
--
-- Adds an optional sector directory for account teams and makes the
-- assignment rule strict: agents only see conversations assigned to them.
-- Owners/admins retain account-wide visibility. The existing account_role
-- hierarchy remains the access-level source of truth.

CREATE TABLE IF NOT EXISTS public.team_sectors (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (account_id, slug)
);

ALTER TABLE public.team_sectors ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_team_sectors_account_active
  ON public.team_sectors(account_id, active);

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS sector_id UUID REFERENCES public.team_sectors(id) ON DELETE SET NULL;

ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS sector_id UUID REFERENCES public.team_sectors(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_sector_id ON public.profiles(sector_id);
CREATE INDEX IF NOT EXISTS idx_conversations_sector_id ON public.conversations(sector_id);
CREATE INDEX IF NOT EXISTS idx_conversations_assigned_agent_id
  ON public.conversations(assigned_agent_id);

-- Preserve existing assignments when sectors are introduced.
UPDATE public.conversations c
SET sector_id = p.sector_id
FROM public.profiles p
WHERE c.assigned_agent_id = p.user_id
  AND c.sector_id IS NULL
  AND p.sector_id IS NOT NULL;

DROP POLICY IF EXISTS team_sectors_select ON public.team_sectors;
CREATE POLICY team_sectors_select ON public.team_sectors
  FOR SELECT TO authenticated
  USING (is_account_member(account_id));

DROP POLICY IF EXISTS team_sectors_insert ON public.team_sectors;
CREATE POLICY team_sectors_insert ON public.team_sectors
  FOR INSERT TO authenticated
  WITH CHECK (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS team_sectors_update ON public.team_sectors;
CREATE POLICY team_sectors_update ON public.team_sectors
  FOR UPDATE TO authenticated
  USING (is_account_member(account_id, 'admin'))
  WITH CHECK (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS team_sectors_delete ON public.team_sectors;
CREATE POLICY team_sectors_delete ON public.team_sectors
  FOR DELETE TO authenticated
  USING (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS conversations_select ON public.conversations;
CREATE POLICY conversations_select ON public.conversations FOR SELECT USING (
  (SELECT is_platform_member('support'))
  OR EXISTS (
    SELECT 1 FROM public.accounts a
    WHERE a.id = conversations.account_id
      AND a.reseller_id IS NOT NULL
      AND is_reseller_member(a.reseller_id, 'support')
  )
  OR (
    is_account_member(conversations.account_id)
    AND (
      is_account_member(conversations.account_id, 'admin')
      OR conversations.assigned_agent_id = auth.uid()
    )
  )
);

COMMENT ON COLUMN public.profiles.sector_id IS
  'Optional team sector; account_role remains the access-level source of truth.';
COMMENT ON POLICY conversations_select ON public.conversations IS
  'Owners/admins see account conversations; agents/viewers see only assigned conversations; platform/reseller support retains its existing support scope.';


-- ------------------------------------------------------------
-- MIGRATION: 108_niche_presets_and_account_modules.sql
-- ------------------------------------------------------------
-- ============================================================
-- 108_niche_presets_and_account_modules
--
-- Additive, idempotent migration enabling niche-based automatic
-- module activation at signup/provisioning while keeping legacy
-- accounts and plan entitlements 100% compatible.
-- ============================================================

-- 1. Expand accounts.segment CHECK constraint to all 11 niches
ALTER TABLE accounts
  DROP CONSTRAINT IF EXISTS accounts_segment_check;
ALTER TABLE accounts
  ADD CONSTRAINT accounts_segment_check
  CHECK (segment IN (
    'imobiliarias',
    'clinicas',
    'advocacia',
    'automotivo',
    'barbearia',
    'home_care',
    'vendas_b2b',
    'servicos',
    'infoprodutos',
    'comercio_local',
    'generico'
  ));

-- 2. Track whether niche onboarding was explicitly completed
ALTER TABLE accounts
  ADD COLUMN IF NOT EXISTS onboarding_completed_at TIMESTAMPTZ;

-- Backfill existing accounts so legacy tenants never get an unexpected modal
UPDATE accounts
SET onboarding_completed_at = COALESCE(created_at, NOW())
WHERE onboarding_completed_at IS NULL;

-- 3. Add missing menu module codes (`tasks`, `calls`) and expand vertical_records
INSERT INTO modules (code, name, description, category, is_active, is_core, sort_order)
VALUES
  ('tasks', 'Tarefas e Follow-up', 'Lembretes e tarefas operacionais vinculadas a contatos e negócios.', 'core', TRUE, FALSE, 25),
  ('calls', 'Chamadas e Voz', 'Atendimento por voz e softphone integrado.', 'channels', TRUE, FALSE, 145)
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  category = EXCLUDED.category,
  is_active = EXCLUDED.is_active,
  sort_order = EXCLUDED.sort_order,
  updated_at = NOW();

INSERT INTO plan_modules (plan_id, module_id, enabled)
SELECT
  p.id,
  m.id,
  CASE
    WHEN m.code = 'tasks' THEN TRUE
    WHEN m.code = 'calls' THEN (p.code <> 'starter')
    ELSE TRUE
  END
FROM plans p
JOIN modules m ON m.code IN ('tasks', 'calls')
ON CONFLICT (plan_id, module_id) DO NOTHING;

ALTER TABLE vertical_records
  DROP CONSTRAINT IF EXISTS vertical_records_module_code_check;
ALTER TABLE vertical_records
  ADD CONSTRAINT vertical_records_module_code_check
  CHECK (module_code IN (
    'real_estate',
    'medical_clinic',
    'legal_services',
    'automotive',
    'barbershop',
    'construction_store'
  ));

-- 4. Per-account active modules (experience layer on top of plan_modules)
CREATE TABLE IF NOT EXISTS account_modules (
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  module_code TEXT NOT NULL REFERENCES modules(code) ON DELETE CASCADE,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  source TEXT NOT NULL DEFAULT 'preset' CHECK (source IN ('preset', 'manual', 'admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (account_id, module_code)
);

CREATE INDEX IF NOT EXISTS idx_account_modules_account_enabled
  ON account_modules(account_id, enabled);

DROP TRIGGER IF EXISTS set_updated_at ON account_modules;
CREATE TRIGGER set_updated_at BEFORE UPDATE ON account_modules
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE account_modules ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS account_modules_select ON account_modules;
DROP POLICY IF EXISTS account_modules_insert ON account_modules;
DROP POLICY IF EXISTS account_modules_update ON account_modules;
DROP POLICY IF EXISTS account_modules_delete ON account_modules;

CREATE POLICY account_modules_select ON account_modules
  FOR SELECT USING (is_account_member(account_id));
CREATE POLICY account_modules_insert ON account_modules
  FOR INSERT WITH CHECK (is_account_member(account_id, 'admin'));
CREATE POLICY account_modules_update ON account_modules
  FOR UPDATE USING (is_account_member(account_id, 'admin'))
  WITH CHECK (is_account_member(account_id, 'admin'));
CREATE POLICY account_modules_delete ON account_modules
  FOR DELETE USING (is_account_member(account_id, 'admin'));

-- 5. Helper function to apply a niche's preset modules to an account
CREATE OR REPLACE FUNCTION public.apply_niche_module_preset(
  p_account_id UUID,
  p_segment TEXT,
  p_preserve_manual BOOLEAN DEFAULT FALSE
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_segment TEXT;
  v_enabled_codes TEXT[];
BEGIN
  v_segment := CASE LOWER(BTRIM(COALESCE(p_segment, '')))
    WHEN 'imobiliarias' THEN 'imobiliarias'
    WHEN 'clinicas' THEN 'clinicas'
    WHEN 'advocacia' THEN 'advocacia'
    WHEN 'automotivo' THEN 'automotivo'
    WHEN 'barbearia' THEN 'barbearia'
    WHEN 'home_care' THEN 'home_care'
    WHEN 'vendas_b2b' THEN 'vendas_b2b'
    WHEN 'servicos' THEN 'servicos'
    WHEN 'infoprodutos' THEN 'infoprodutos'
    WHEN 'comercio_local' THEN 'comercio_local'
    ELSE 'generico'
  END;

  v_enabled_codes := CASE v_segment
    WHEN 'imobiliarias' THEN ARRAY['crm','inbox','tasks','ai_agents','automations','broadcasts','real_estate','whatsapp_meta','whatsapp_qr']
    WHEN 'clinicas' THEN ARRAY['crm','inbox','tasks','ai_agents','automations','broadcasts','medical_clinic','whatsapp_meta','whatsapp_qr']
    WHEN 'advocacia' THEN ARRAY['crm','inbox','tasks','ai_agents','automations','legal_services','whatsapp_meta','whatsapp_qr']
    WHEN 'automotivo' THEN ARRAY['crm','inbox','tasks','automations','broadcasts','automotive','whatsapp_meta','whatsapp_qr']
    WHEN 'barbearia' THEN ARRAY['crm','inbox','ai_agents','automations','broadcasts','barbershop','whatsapp_meta','whatsapp_qr']
    WHEN 'home_care' THEN ARRAY['crm','inbox','tasks','ai_agents','automations','whatsapp_meta','whatsapp_qr']
    WHEN 'vendas_b2b' THEN ARRAY['crm','inbox','tasks','prospecting','cadences','radar_cnpj','calls','ai_agents','automations','flows','whatsapp_meta','whatsapp_qr']
    WHEN 'servicos' THEN ARRAY['crm','inbox','tasks','ai_agents','automations','broadcasts','whatsapp_meta','whatsapp_qr']
    WHEN 'infoprodutos' THEN ARRAY['crm','inbox','flows','broadcasts','automations','ai_agents','whatsapp_meta','whatsapp_qr']
    WHEN 'comercio_local' THEN ARRAY['crm','inbox','ai_agents','automations','broadcasts','whatsapp_meta','whatsapp_qr']
    ELSE ARRAY['crm','inbox','tasks','ai_agents','automations','whatsapp_meta','whatsapp_qr']
  END;

  INSERT INTO public.account_modules (account_id, module_code, enabled, source)
  SELECT
    p_account_id,
    m.code,
    (m.is_core OR m.code = ANY(v_enabled_codes)),
    'preset'
  FROM public.modules m
  WHERE m.is_active = TRUE
  ON CONFLICT (account_id, module_code) DO UPDATE
    SET enabled = EXCLUDED.enabled,
        source = 'preset',
        updated_at = NOW()
    WHERE NOT (p_preserve_manual AND account_modules.source = 'manual');
END;
$$;

ALTER FUNCTION public.apply_niche_module_preset(UUID, TEXT, BOOLEAN) OWNER TO postgres;

-- 6. Update handle_new_user() to capture company_name + niche segment from signup metadata
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
DROP FUNCTION IF EXISTS public.handle_new_user();

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_full_name TEXT;
  v_company_name TEXT;
  v_raw_segment TEXT;
  v_segment TEXT;
  v_onboarding_at TIMESTAMPTZ;
  v_account_id UUID;
BEGIN
  v_full_name := COALESCE(NEW.raw_user_meta_data->>'full_name', '');
  v_company_name := NULLIF(BTRIM(COALESCE(NEW.raw_user_meta_data->>'company_name', '')), '');
  v_raw_segment := LOWER(BTRIM(COALESCE(NEW.raw_user_meta_data->>'segment', '')));

  IF v_raw_segment IN (
    'imobiliarias',
    'clinicas',
    'advocacia',
    'automotivo',
    'barbearia',
    'home_care',
    'vendas_b2b',
    'servicos',
    'infoprodutos',
    'comercio_local',
    'generico'
  ) THEN
    v_segment := v_raw_segment;
    v_onboarding_at := NOW();
  ELSE
    v_segment := 'generico';
    v_onboarding_at := NULL;
  END IF;

  INSERT INTO public.accounts (name, owner_user_id, segment, onboarding_completed_at)
  VALUES (
    COALESCE(v_company_name, NULLIF(v_full_name, ''), NEW.email, 'My account'),
    NEW.id,
    v_segment,
    v_onboarding_at
  )
  RETURNING id INTO v_account_id;

  INSERT INTO public.profiles (user_id, full_name, email, account_id, account_role)
  VALUES (NEW.id, v_full_name, NEW.email, v_account_id, 'owner');

  IF v_onboarding_at IS NOT NULL THEN
    PERFORM public.apply_niche_module_preset(v_account_id, v_segment, FALSE);
  END IF;

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Failed to bootstrap account/profile for user %: %', NEW.id, SQLERRM;
  RETURN NEW;
END;
$$;

ALTER FUNCTION public.handle_new_user() OWNER TO postgres;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();


-- ------------------------------------------------------------
-- MIGRATION: 109_voice_sdr_campaigns.sql
-- ------------------------------------------------------------
-- Voice SDR campaigns: additive, idempotent, tenant-scoped.

CREATE TABLE IF NOT EXISTS public.voice_provider_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('twilio','zenvia','nvoip','vonage','plivo','custom')),
  display_name text NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','disabled','error')),
  credentials_encrypted text,
  default_from_number text,
  webhook_secret_encrypted text,
  configuration jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_tested_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_voice_provider_accounts_account ON public.voice_provider_accounts(account_id, status);

CREATE TABLE IF NOT EXISTS public.voice_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','validating','ready','running','paused','completed','failed','cancelled')),
  provider_account_id uuid REFERENCES public.voice_provider_accounts(id) ON DELETE SET NULL,
  agent_id uuid REFERENCES public.ai_agent_presets(id) ON DELETE SET NULL,
  from_number text,
  campaign_type text NOT NULL DEFAULT 'sdr' CHECK (campaign_type IN ('sdr','survey','confirmation','reactivation','notification')),
  dial_mode text NOT NULL DEFAULT 'progressive' CHECK (dial_mode IN ('progressive','predictive','preview')),
  concurrency_limit integer NOT NULL DEFAULT 1 CHECK (concurrency_limit BETWEEN 1 AND 100),
  daily_call_limit integer NOT NULL DEFAULT 100 CHECK (daily_call_limit BETWEEN 1 AND 100000),
  max_attempts integer NOT NULL DEFAULT 3 CHECK (max_attempts BETWEEN 1 AND 20),
  retry_policy jsonb NOT NULL DEFAULT '{"no_answer_hours":4,"busy_hours":2,"failed_hours":24}'::jsonb,
  business_hours jsonb NOT NULL DEFAULT '{"timezone":"America/Sao_Paulo","days":[1,2,3,4,5],"start":"08:00","end":"18:00"}'::jsonb,
  recording_policy text NOT NULL DEFAULT 'consent' CHECK (recording_policy IN ('always','consent','never')),
  consent_policy text NOT NULL DEFAULT 'required' CHECK (consent_policy IN ('required','legitimate_interest','manual_review')),
  agent_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  script_version integer NOT NULL DEFAULT 1,
  created_by uuid,
  started_at timestamptz,
  paused_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_voice_campaigns_account ON public.voice_campaigns(account_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.voice_campaign_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  campaign_id uuid NOT NULL REFERENCES public.voice_campaigns(id) ON DELETE CASCADE,
  contact_id uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  lead_id uuid REFERENCES public.prospecting_leads(id) ON DELETE SET NULL,
  external_id text,
  name_snapshot text,
  phone_original text NOT NULL,
  phone_e164 text,
  phone_type text CHECK (phone_type IS NULL OR phone_type IN ('mobile','fixed','unknown')),
  validation_status text NOT NULL DEFAULT 'pending' CHECK (validation_status IN ('pending','valid','invalid','duplicate','blocked','no_consent','already_contacted','ready')),
  consent_status text NOT NULL DEFAULT 'unknown' CHECK (consent_status IN ('unknown','granted','denied','not_required','manual_review')),
  do_not_call boolean NOT NULL DEFAULT false,
  priority integer NOT NULL DEFAULT 0,
  attempt_count integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz,
  last_attempt_at timestamptz,
  final_outcome text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_voice_campaign_contacts_queue ON public.voice_campaign_contacts(campaign_id, validation_status, next_attempt_at, priority DESC);
CREATE INDEX IF NOT EXISTS idx_voice_campaign_contacts_phone ON public.voice_campaign_contacts(account_id, phone_e164);

CREATE TABLE IF NOT EXISTS public.voice_calls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  campaign_id uuid REFERENCES public.voice_campaigns(id) ON DELETE SET NULL,
  campaign_contact_id uuid REFERENCES public.voice_campaign_contacts(id) ON DELETE SET NULL,
  provider text NOT NULL,
  provider_call_id text,
  direction text NOT NULL DEFAULT 'outbound' CHECK (direction IN ('inbound','outbound')),
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','reserved','dialing','ringing','answered','screening','ai_conversation','transferred','completed','no_answer','busy','voicemail','failed','cancelled')),
  from_number text,
  to_number text,
  started_at timestamptz,
  answered_at timestamptz,
  ended_at timestamptz,
  duration_seconds integer,
  hangup_cause text,
  recording_url text,
  recording_storage_path text,
  cost_estimate numeric(12,6),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_voice_calls_provider_event ON public.voice_calls(provider, provider_call_id) WHERE provider_call_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_voice_calls_account ON public.voice_calls(account_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.voice_call_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  voice_call_id uuid REFERENCES public.voice_calls(id) ON DELETE CASCADE,
  provider text NOT NULL,
  provider_event_id text,
  event_type text NOT NULL,
  event_at timestamptz NOT NULL DEFAULT now(),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  signature_valid boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_voice_call_events_provider_event ON public.voice_call_events(provider, provider_event_id) WHERE provider_event_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.voice_do_not_call (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  phone_e164 text NOT NULL,
  reason text,
  source text NOT NULL DEFAULT 'manual',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(account_id, phone_e164)
);

CREATE TABLE IF NOT EXISTS public.voice_transcripts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  voice_call_id uuid NOT NULL REFERENCES public.voice_calls(id) ON DELETE CASCADE,
  language text NOT NULL DEFAULT 'pt-BR',
  transcript text,
  segments jsonb NOT NULL DEFAULT '[]'::jsonb,
  summary text,
  sentiment text,
  intent text,
  confidence numeric(5,4),
  ai_model text,
  prompt_version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.voice_provider_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voice_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voice_campaign_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voice_calls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voice_call_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voice_do_not_call ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voice_transcripts ENABLE ROW LEVEL SECURITY;

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['voice_provider_accounts','voice_campaigns','voice_campaign_contacts','voice_calls','voice_call_events','voice_do_not_call','voice_transcripts'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I_select ON public.%I', t, t);
    EXECUTE format('CREATE POLICY %I_select ON public.%I FOR SELECT USING (is_account_member(account_id) OR (SELECT is_platform_member(''mega_admin'')))', t, t);
    EXECUTE format('DROP POLICY IF EXISTS %I_write ON public.%I', t, t);
    EXECUTE format('CREATE POLICY %I_write ON public.%I FOR ALL USING (is_account_member(account_id, ''agent'') OR (SELECT is_platform_member(''mega_admin''))) WITH CHECK (is_account_member(account_id, ''agent'') OR (SELECT is_platform_member(''mega_admin'')))', t, t);
  END LOOP;
END $$;


-- ------------------------------------------------------------
-- MIGRATION: 110_platform_payment_connections.sql
-- ------------------------------------------------------------
-- Conexões de pagamento governadas pelo Mega Admin.
-- A conexão da plataforma e a conexão de cada revenda são independentes.
CREATE TABLE IF NOT EXISTS public.platform_payment_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope_type text NOT NULL CHECK (scope_type IN ('platform', 'reseller')),
  reseller_id uuid REFERENCES public.resellers(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('mercadopago', 'pagbank', 'stone_infinity_pay')),
  environment text NOT NULL DEFAULT 'sandbox' CHECK (environment IN ('sandbox', 'production')),
  credentials_encrypted text NOT NULL,
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'untested' CHECK (status IN ('active', 'untested', 'error', 'disabled')),
  last_tested_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT platform_payment_scope_check CHECK (
    (scope_type = 'platform' AND reseller_id IS NULL) OR
    (scope_type = 'reseller' AND reseller_id IS NOT NULL)
  )
);
CREATE UNIQUE INDEX IF NOT EXISTS platform_payment_connections_platform_key
  ON public.platform_payment_connections(scope_type) WHERE scope_type = 'platform';
CREATE UNIQUE INDEX IF NOT EXISTS platform_payment_connections_reseller_key
  ON public.platform_payment_connections(reseller_id) WHERE scope_type = 'reseller';
CREATE INDEX IF NOT EXISTS platform_payment_connections_status_idx
  ON public.platform_payment_connections(scope_type, status);
DROP TRIGGER IF EXISTS platform_payment_connections_updated_at ON public.platform_payment_connections;
CREATE TRIGGER platform_payment_connections_updated_at BEFORE UPDATE ON public.platform_payment_connections
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
ALTER TABLE public.platform_payment_connections ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS platform_payment_connections_admin ON public.platform_payment_connections;
CREATE POLICY platform_payment_connections_admin ON public.platform_payment_connections
  FOR ALL USING ((SELECT is_platform_member('mega_admin')))
  WITH CHECK ((SELECT is_platform_member('mega_admin')));


-- ------------------------------------------------------------
-- MIGRATION: 111_whatsapp_channel_onboarding.sql
-- ------------------------------------------------------------
-- Onboarding operacional por instância WhatsApp.
-- Uma instância conectada só fica pronta para atendimento quando possui
-- pelo menos um responsável humano para receber as conversas.

ALTER TABLE public.whatsapp_channels
  ADD COLUMN IF NOT EXISTS human_fallback_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS business_hours_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS business_hours JSONB NOT NULL DEFAULT '{"timezone":"America/Sao_Paulo","days":[1,2,3,4,5],"start":"08:00","end":"18:00"}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_whatsapp_channels_human_fallback
  ON public.whatsapp_channels(account_id, human_fallback_user_id);


-- ------------------------------------------------------------
-- MIGRATION: 112_billing_checkout_sessions.sql
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.billing_checkout_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES public.plans(id),
  provider text NOT NULL,
  provider_session_id text NOT NULL,
  checkout_url text NOT NULL,
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed', 'expired')),
  provider_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(provider, provider_session_id)
);
CREATE INDEX IF NOT EXISTS billing_checkout_account_idx ON public.billing_checkout_sessions(account_id, status);
ALTER TABLE public.billing_checkout_sessions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS billing_checkout_member_select ON public.billing_checkout_sessions;
CREATE POLICY billing_checkout_member_select ON public.billing_checkout_sessions FOR SELECT USING (is_account_member(account_id));

CREATE TABLE IF NOT EXISTS public.payment_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  provider_event_id text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  processed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(provider, provider_event_id)
);
ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;


-- ------------------------------------------------------------
-- MIGRATION: 113_medical_clinic_commercial_module.sql
-- ------------------------------------------------------------
-- Módulo comercial para clínicas. A ativação por conta é deliberadamente
-- manual e deve ser feita somente por Mega Admin ou Super Admin.
INSERT INTO public.modules (code, name, description, category, is_active, is_core, sort_order)
VALUES (
  'medical_clinic_commercial',
  'Clínica Comercial IA',
  'Agenda de pacientes, confirmação, pagamento de sinal e reativação comercial.',
  'vertical', TRUE, FALSE, 215
)
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  category = EXCLUDED.category,
  is_active = EXCLUDED.is_active,
  sort_order = EXCLUDED.sort_order,
  updated_at = NOW();

-- O módulo não é liberado automaticamente por nenhum plano.
INSERT INTO public.plan_modules (plan_id, module_id, enabled)
SELECT p.id, m.id, FALSE
FROM public.plans p
JOIN public.modules m ON m.code = 'medical_clinic_commercial'
ON CONFLICT (plan_id, module_id) DO UPDATE SET enabled = FALSE;


-- ------------------------------------------------------------
-- MIGRATION: 114_inbox_roles_and_visibility.sql
-- ------------------------------------------------------------
-- Adds operational account roles and enforces role-based inbox visibility.

ALTER TYPE public.account_role_enum ADD VALUE IF NOT EXISTS 'coordinator';
ALTER TYPE public.account_role_enum ADD VALUE IF NOT EXISTS 'supervisor';
ALTER TYPE public.account_role_enum ADD VALUE IF NOT EXISTS 'bko';
ALTER TYPE public.account_role_enum ADD VALUE IF NOT EXISTS 'quality';


-- ------------------------------------------------------------
-- MIGRATION: 115_inbox_role_policies.sql
-- ------------------------------------------------------------
-- Uses the roles added by migration 114 after its transaction has committed.

CREATE OR REPLACE FUNCTION public.is_account_member(
  target_account_id UUID,
  min_role public.account_role_enum DEFAULT 'viewer'
) RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.user_id = auth.uid()
      AND p.account_id = target_account_id
      AND CASE p.account_role
        WHEN 'owner' THEN 6 WHEN 'admin' THEN 5 WHEN 'coordinator' THEN 4
        WHEN 'supervisor' THEN 3 WHEN 'bko' THEN 3 WHEN 'quality' THEN 3
        WHEN 'agent' THEN 2 WHEN 'viewer' THEN 1 END >= CASE min_role
        WHEN 'owner' THEN 6 WHEN 'admin' THEN 5 WHEN 'coordinator' THEN 4
        WHEN 'supervisor' THEN 3 WHEN 'bko' THEN 3 WHEN 'quality' THEN 3
        WHEN 'agent' THEN 2 WHEN 'viewer' THEN 1 END
  );
$$;

DROP POLICY IF EXISTS whatsapp_channels_select ON public.whatsapp_channels;
CREATE POLICY whatsapp_channels_select ON public.whatsapp_channels
  FOR SELECT USING (is_account_member(account_id, 'supervisor'));

DROP POLICY IF EXISTS account_invitations_select ON public.account_invitations;
CREATE POLICY account_invitations_select ON public.account_invitations
  FOR SELECT USING (is_account_member(account_id, 'supervisor'));
DROP POLICY IF EXISTS account_invitations_modify ON public.account_invitations;
CREATE POLICY account_invitations_modify ON public.account_invitations
  FOR ALL USING (is_account_member(account_id, 'supervisor'))
  WITH CHECK (is_account_member(account_id, 'supervisor'));

DROP POLICY IF EXISTS conversations_select ON public.conversations;
CREATE POLICY conversations_select ON public.conversations FOR SELECT USING (
  (SELECT is_platform_member('support'))
  OR EXISTS (
    SELECT 1 FROM public.accounts a
    WHERE a.id = conversations.account_id AND a.reseller_id IS NOT NULL
      AND is_reseller_member(a.reseller_id, 'support')
  )
  OR (
    is_account_member(conversations.account_id, 'viewer')
    AND (is_account_member(conversations.account_id, 'supervisor')
      OR conversations.assigned_agent_id = auth.uid())
  )
);

COMMENT ON POLICY conversations_select ON public.conversations IS
  'Managers see all account conversations; attendants see only conversations assigned to themselves.';


-- ------------------------------------------------------------
-- MIGRATION: 116_ai_contact_opportunity_classification.sql
-- ------------------------------------------------------------
-- Distinguishes relationship contacts from real commercial opportunities.
-- Idempotent so it is safe to apply after the existing conversation migrations.
ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS commercial_classification TEXT NOT NULL DEFAULT 'contact'
    CHECK (commercial_classification IN ('contact', 'opportunity')),
  ADD COLUMN IF NOT EXISTS commercial_confidence NUMERIC(4,3),
  ADD COLUMN IF NOT EXISTS commercial_reason TEXT,
  ADD COLUMN IF NOT EXISTS commercial_last_evaluated_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_conversations_commercial_classification
  ON public.conversations(account_id, commercial_classification);


-- ------------------------------------------------------------
-- MIGRATION: 117_plan_calls_entitlement.sql
-- ------------------------------------------------------------
-- 117_plan_calls_entitlement
-- Libera chamadas, Discadora e Voice SDR em todos os planos comerciais.
-- A migração é aditiva e corrige contas existentes provisionadas antes dessa
-- funcionalidade ser incluída no catálogo de módulos.

UPDATE plan_modules pm
SET enabled = TRUE,
    updated_at = NOW()
FROM modules m
WHERE pm.module_id = m.id
  AND m.code = 'calls';

-- Preserva uma escolha manual explícita do administrador.
UPDATE account_modules
SET enabled = TRUE,
    updated_at = NOW()
WHERE module_code = 'calls'
  AND source = 'preset';

-- Novas contas de qualquer segmento já recebem chamadas no preset.
CREATE OR REPLACE FUNCTION public.apply_niche_module_preset(
  p_account_id UUID,
  p_segment TEXT,
  p_preserve_manual BOOLEAN DEFAULT FALSE
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_segment TEXT;
  v_enabled_codes TEXT[];
BEGIN
  v_segment := CASE LOWER(BTRIM(COALESCE(p_segment, '')))
    WHEN 'imobiliarias' THEN 'imobiliarias'
    WHEN 'clinicas' THEN 'clinicas'
    WHEN 'advocacia' THEN 'advocacia'
    WHEN 'automotivo' THEN 'automotivo'
    WHEN 'barbearia' THEN 'barbearia'
    WHEN 'home_care' THEN 'home_care'
    WHEN 'vendas_b2b' THEN 'vendas_b2b'
    WHEN 'servicos' THEN 'servicos'
    WHEN 'infoprodutos' THEN 'infoprodutos'
    WHEN 'comercio_local' THEN 'comercio_local'
    ELSE 'generico'
  END;

  -- Chamadas ficam disponíveis em todos os segmentos; os demais módulos
  -- continuam seguindo o posicionamento específico de cada nicho.
  v_enabled_codes := ARRAY['crm', 'inbox', 'tasks', 'calls'];

  CASE v_segment
    WHEN 'imobiliarias' THEN v_enabled_codes := v_enabled_codes || ARRAY['ai_agents','automations','broadcasts','real_estate','whatsapp_meta','whatsapp_qr'];
    WHEN 'clinicas' THEN v_enabled_codes := v_enabled_codes || ARRAY['ai_agents','automations','broadcasts','medical_clinic','whatsapp_meta','whatsapp_qr'];
    WHEN 'advocacia' THEN v_enabled_codes := v_enabled_codes || ARRAY['ai_agents','automations','legal_services','whatsapp_meta','whatsapp_qr'];
    WHEN 'automotivo' THEN v_enabled_codes := v_enabled_codes || ARRAY['automations','broadcasts','automotive','whatsapp_meta','whatsapp_qr'];
    WHEN 'barbearia' THEN v_enabled_codes := v_enabled_codes || ARRAY['ai_agents','automations','broadcasts','barbershop','whatsapp_meta','whatsapp_qr'];
    WHEN 'home_care' THEN v_enabled_codes := v_enabled_codes || ARRAY['ai_agents','automations','whatsapp_meta','whatsapp_qr'];
    WHEN 'vendas_b2b' THEN v_enabled_codes := v_enabled_codes || ARRAY['prospecting','cadences','radar_cnpj','ai_agents','automations','flows','whatsapp_meta','whatsapp_qr'];
    WHEN 'servicos' THEN v_enabled_codes := v_enabled_codes || ARRAY['ai_agents','automations','broadcasts','whatsapp_meta','whatsapp_qr'];
    WHEN 'infoprodutos' THEN v_enabled_codes := v_enabled_codes || ARRAY['flows','broadcasts','automations','ai_agents','whatsapp_meta','whatsapp_qr'];
    WHEN 'comercio_local' THEN v_enabled_codes := v_enabled_codes || ARRAY['ai_agents','automations','broadcasts','whatsapp_meta','whatsapp_qr'];
    ELSE v_enabled_codes := v_enabled_codes || ARRAY['ai_agents','automations','whatsapp_meta','whatsapp_qr'];
  END CASE;

  INSERT INTO public.account_modules (account_id, module_code, enabled, source)
  SELECT p_account_id, m.code, (m.is_core OR m.code = ANY(v_enabled_codes)), 'preset'
  FROM public.modules m
  WHERE m.is_active = TRUE
  ON CONFLICT (account_id, module_code) DO UPDATE
    SET enabled = EXCLUDED.enabled,
        source = 'preset',
        updated_at = NOW()
    WHERE NOT (p_preserve_manual AND account_modules.source = 'manual');
END;
$$;

ALTER FUNCTION public.apply_niche_module_preset(UUID, TEXT, BOOLEAN) OWNER TO postgres;


-- ------------------------------------------------------------
-- MIGRATION: 118_whatsapp_api_product.sql
-- ------------------------------------------------------------
-- Independent WooAPI catalog and entitlements. CRM plans are untouched.
CREATE TABLE IF NOT EXISTS public.whatsapp_api_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL, description TEXT, price_cents INTEGER NOT NULL DEFAULT 0 CHECK (price_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'BRL', interval TEXT NOT NULL DEFAULT 'month' CHECK (interval IN ('month', 'year')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.whatsapp_api_plan_limits (
  plan_id UUID PRIMARY KEY REFERENCES public.whatsapp_api_plans(id) ON DELETE CASCADE,
  max_messages_monthly INTEGER NOT NULL CHECK (max_messages_monthly >= 0), max_channels INTEGER NOT NULL CHECK (max_channels >= 0),
  max_requests_per_minute INTEGER NOT NULL CHECK (max_requests_per_minute >= 0), max_webhooks INTEGER NOT NULL CHECK (max_webhooks >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.whatsapp_api_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  plan_id UUID NOT NULL REFERENCES public.whatsapp_api_plans(id), status TEXT NOT NULL DEFAULT 'trial'
    CHECK (status IN ('active', 'trial', 'past_due', 'suspended', 'canceled')),
  current_period_start TIMESTAMPTZ NOT NULL DEFAULT now(), current_period_end TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '14 days'),
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE, provider TEXT, provider_subscription_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT whatsapp_api_subscriptions_account_key UNIQUE (account_id)
);
CREATE TABLE IF NOT EXISTS public.whatsapp_api_usage_counters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  metric TEXT NOT NULL CHECK (metric IN ('messages', 'requests')), period_key TEXT NOT NULL, count BIGINT NOT NULL DEFAULT 0 CHECK (count >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), CONSTRAINT whatsapp_api_usage_key UNIQUE (account_id, metric, period_key)
);
CREATE INDEX IF NOT EXISTS whatsapp_api_subscriptions_account_idx ON public.whatsapp_api_subscriptions(account_id);
CREATE INDEX IF NOT EXISTS whatsapp_api_usage_account_idx ON public.whatsapp_api_usage_counters(account_id);
ALTER TABLE public.whatsapp_api_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_api_plan_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_api_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_api_usage_counters ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS whatsapp_api_plans_public_read ON public.whatsapp_api_plans;
CREATE POLICY whatsapp_api_plans_public_read ON public.whatsapp_api_plans FOR SELECT USING (is_active = TRUE);
DROP POLICY IF EXISTS whatsapp_api_plan_limits_public_read ON public.whatsapp_api_plan_limits;
CREATE POLICY whatsapp_api_plan_limits_public_read ON public.whatsapp_api_plan_limits FOR SELECT USING (TRUE);
DROP POLICY IF EXISTS whatsapp_api_subscriptions_account_read ON public.whatsapp_api_subscriptions;
CREATE POLICY whatsapp_api_subscriptions_account_read ON public.whatsapp_api_subscriptions FOR SELECT USING (is_account_member(account_id) OR is_platform_member('support'));
DROP POLICY IF EXISTS whatsapp_api_usage_account_read ON public.whatsapp_api_usage_counters;
CREATE POLICY whatsapp_api_usage_account_read ON public.whatsapp_api_usage_counters FOR SELECT USING (is_account_member(account_id) OR is_platform_member('support'));
INSERT INTO public.whatsapp_api_plans (code, name, description, price_cents) VALUES
  ('api_start', 'Minha API Start', 'API WhatsApp para integrações iniciais.', 9900),
  ('api_pro', 'Minha API Pro', 'Mais mensagens, números e webhooks.', 19900),
  ('api_business', 'Minha API Business', 'Maior volume para operações profissionais.', 39900)
ON CONFLICT (code) DO NOTHING;
INSERT INTO public.whatsapp_api_plan_limits (plan_id, max_messages_monthly, max_channels, max_requests_per_minute, max_webhooks)
SELECT id, 1000, 1, 60, 2 FROM public.whatsapp_api_plans WHERE code = 'api_start' ON CONFLICT (plan_id) DO NOTHING;
INSERT INTO public.whatsapp_api_plan_limits (plan_id, max_messages_monthly, max_channels, max_requests_per_minute, max_webhooks)
SELECT id, 10000, 3, 120, 10 FROM public.whatsapp_api_plans WHERE code = 'api_pro' ON CONFLICT (plan_id) DO NOTHING;
INSERT INTO public.whatsapp_api_plan_limits (plan_id, max_messages_monthly, max_channels, max_requests_per_minute, max_webhooks)
SELECT id, 50000, 10, 300, 50 FROM public.whatsapp_api_plans WHERE code = 'api_business' ON CONFLICT (plan_id) DO NOTHING;
COMMENT ON TABLE public.whatsapp_api_plans IS 'Independent WooAPI catalog; never mix with CRM plans.';


-- ------------------------------------------------------------
-- MIGRATION: 119_native_scheduling.sql
-- ------------------------------------------------------------
-- Agenda nativa multi-nicho: serviços, profissionais e regras semanais.
CREATE TABLE IF NOT EXISTS public.scheduling_services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  duration_minutes integer NOT NULL DEFAULT 60 CHECK (duration_minutes BETWEEN 5 AND 1440),
  price numeric(12,2) CHECK (price IS NULL OR price >= 0),
  buffer_minutes integer NOT NULL DEFAULT 0 CHECK (buffer_minutes BETWEEN 0 AND 240),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
  ,CONSTRAINT scheduling_services_account_name UNIQUE (account_id, name)
);

CREATE TABLE IF NOT EXISTS public.scheduling_staff (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  user_id uuid,
  name text NOT NULL,
  role text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.scheduling_staff_services (
  staff_id uuid NOT NULL REFERENCES public.scheduling_staff(id) ON DELETE CASCADE,
  service_id uuid NOT NULL REFERENCES public.scheduling_services(id) ON DELETE CASCADE,
  PRIMARY KEY (staff_id, service_id)
);

CREATE TABLE IF NOT EXISTS public.scheduling_availability (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  staff_id uuid REFERENCES public.scheduling_staff(id) ON DELETE CASCADE,
  weekday smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_time time NOT NULL,
  end_time time NOT NULL,
  timezone text NOT NULL DEFAULT 'America/Sao_Paulo',
  is_active boolean NOT NULL DEFAULT true,
  CHECK (end_time > start_time)
);

CREATE INDEX IF NOT EXISTS idx_sched_services_account ON public.scheduling_services(account_id, is_active);
CREATE INDEX IF NOT EXISTS idx_sched_staff_account ON public.scheduling_staff(account_id, is_active);
CREATE INDEX IF NOT EXISTS idx_sched_availability_account ON public.scheduling_availability(account_id, staff_id, weekday);

ALTER TABLE public.scheduling_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scheduling_staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scheduling_staff_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scheduling_availability ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS scheduling_services_access ON public.scheduling_services;
CREATE POLICY scheduling_services_access ON public.scheduling_services FOR ALL USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));
DROP POLICY IF EXISTS scheduling_staff_access ON public.scheduling_staff;
CREATE POLICY scheduling_staff_access ON public.scheduling_staff FOR ALL USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));
DROP POLICY IF EXISTS scheduling_staff_services_access ON public.scheduling_staff_services;
CREATE POLICY scheduling_staff_services_access ON public.scheduling_staff_services FOR ALL USING (
  EXISTS (SELECT 1 FROM public.scheduling_staff s WHERE s.id = staff_id AND (is_account_member(s.account_id) OR (SELECT is_platform_member('mega_admin'))))
);
DROP POLICY IF EXISTS scheduling_availability_access ON public.scheduling_availability;
CREATE POLICY scheduling_availability_access ON public.scheduling_availability FOR ALL USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));


-- ------------------------------------------------------------
-- MIGRATION: 120_scheduling_booking_flow.sql
-- ------------------------------------------------------------
ALTER TABLE public.meetings ADD COLUMN IF NOT EXISTS service_id uuid REFERENCES public.scheduling_services(id) ON DELETE SET NULL;
ALTER TABLE public.meetings ADD COLUMN IF NOT EXISTS staff_id uuid REFERENCES public.scheduling_staff(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS public.scheduling_booking_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE,
  title text NOT NULL DEFAULT 'Agende seu atendimento',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_scheduling_booking_pages_account ON public.scheduling_booking_pages(account_id);
ALTER TABLE public.scheduling_booking_pages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS scheduling_booking_pages_access ON public.scheduling_booking_pages;
CREATE POLICY scheduling_booking_pages_access ON public.scheduling_booking_pages FOR ALL USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));


-- ------------------------------------------------------------
-- MIGRATION: 121_whatsapp_api_reseller_management.sql
-- ------------------------------------------------------------
-- API-only reseller configuration. CRM reseller settings remain unchanged.
CREATE TABLE IF NOT EXISTS public.whatsapp_api_reseller_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reseller_id UUID NOT NULL UNIQUE REFERENCES public.resellers(id) ON DELETE CASCADE,
  default_plan_id UUID REFERENCES public.whatsapp_api_plans(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  margin_percent NUMERIC(5,2) NOT NULL DEFAULT 20 CHECK (margin_percent >= 0 AND margin_percent <= 100),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS whatsapp_api_reseller_settings_plan_idx
  ON public.whatsapp_api_reseller_settings(default_plan_id);

ALTER TABLE public.whatsapp_api_reseller_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS whatsapp_api_reseller_settings_platform ON public.whatsapp_api_reseller_settings;
CREATE POLICY whatsapp_api_reseller_settings_platform ON public.whatsapp_api_reseller_settings
  FOR ALL USING (is_platform_member('support'))
  WITH CHECK (is_platform_member('mega_admin'));


-- ------------------------------------------------------------
-- MIGRATION: 122_billing_settlement.sql
-- ------------------------------------------------------------
-- NULL keeps plans without an approved commercial price out of checkout.
ALTER TABLE public.plans ADD COLUMN IF NOT EXISTS price_cents integer CHECK (price_cents > 0);
ALTER TABLE public.billing_checkout_sessions
  ADD COLUMN IF NOT EXISTS payment_connection_id uuid,
  ADD COLUMN IF NOT EXISTS payment_environment text CHECK (payment_environment IN ('sandbox', 'production'));

CREATE OR REPLACE FUNCTION public.settle_billing_checkout(
  p_checkout_id uuid, p_provider text, p_session_id text,
  p_amount_cents integer, p_payment_id text
) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  checkout public.billing_checkout_sessions%ROWTYPE;
BEGIN
  SELECT * INTO STRICT checkout FROM public.billing_checkout_sessions
    WHERE id = p_checkout_id AND provider = p_provider AND provider_session_id = p_session_id
    FOR UPDATE;
  IF checkout.amount_cents IS DISTINCT FROM p_amount_cents OR checkout.payment_connection_id IS NULL THEN
    RAISE EXCEPTION 'Checkout amount or payment connection mismatch';
  END IF;
  IF checkout.status <> 'pending' THEN
    RETURN false;
  END IF;

  INSERT INTO public.subscriptions (account_id, plan_id, status, current_period_start, current_period_end,
                                    cancel_at_period_end, updated_at)
    VALUES (checkout.account_id, checkout.plan_id, 'active', now(), now() + interval '30 days', false, now())
    ON CONFLICT (account_id) DO UPDATE SET plan_id = excluded.plan_id, status = excluded.status,
      current_period_start = excluded.current_period_start, current_period_end = excluded.current_period_end,
      cancel_at_period_end = false, updated_at = excluded.updated_at;
  UPDATE public.billing_checkout_sessions SET status = 'paid', paid_at = now(), updated_at = now()
    WHERE id = checkout.id;
  INSERT INTO public.payment_webhook_events (provider, provider_event_id, payload, processed_at)
    VALUES (p_provider, 'settled:' || p_payment_id, jsonb_build_object('checkout_id', checkout.id), now());
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.settle_billing_checkout(uuid,text,text,integer,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_billing_checkout(uuid,text,text,integer,text) TO service_role;


-- ------------------------------------------------------------
-- MIGRATION: 123_remove_wacalls.sql
-- ------------------------------------------------------------
-- 123_remove_wacalls
-- Remove o módulo legado de chamadas/Wacalls da superfície comercial.
-- Migrações históricas não são reescritas; esta limpeza é idempotente.

UPDATE public.account_modules
SET enabled = FALSE,
    updated_at = NOW()
WHERE module_code = 'calls';

UPDATE public.plan_modules pm
SET enabled = FALSE,
    updated_at = NOW()
FROM public.modules m
WHERE pm.module_id = m.id
  AND m.code = 'calls';

UPDATE public.modules
SET is_active = FALSE,
    updated_at = NOW()
WHERE code = 'calls';



-- ------------------------------------------------------------
-- MIGRATION: 125_automation_observability.sql
-- ------------------------------------------------------------
-- 125_automation_observability.sql
-- Additive and idempotent indexes for the automation operations dashboard.
-- No data is rewritten and the Hermes execution contract is unchanged.

CREATE INDEX IF NOT EXISTS idx_automations_account_updated
  ON automations (account_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_automation_logs_account_status_created
  ON automation_logs (account_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_automation_logs_automation_status_created
  ON automation_logs (automation_id, status, created_at DESC);


-- ------------------------------------------------------------
-- MIGRATION: 126_professional_multiniche_scheduling.sql
-- ------------------------------------------------------------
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


-- ------------------------------------------------------------
-- MIGRATION: 127_contacts_individuals_and_ai_tags.sql
-- ------------------------------------------------------------
-- Contacts are individual WhatsApp identities only. Remove legacy groups;
-- conversations cascade through contacts and all related messages are removed.
DELETE FROM public.contacts WHERE phone LIKE '%@g.us';

-- Canonical Brazilian WhatsApp numbers always include the ninth digit.
DROP INDEX IF EXISTS public.idx_contacts_account_phone_normalized;
UPDATE public.contacts
SET phone = '55' || substring(regexp_replace(phone, '\D', '', 'g') FROM 3 FOR 2) || '9' || substring(regexp_replace(phone, '\D', '', 'g') FROM 5)
WHERE regexp_replace(phone, '\D', '', 'g') ~ '^55[0-9]{10}$'
  AND substring(regexp_replace(phone, '\D', '', 'g') FROM 5 FOR 1) <> '9';

SELECT public.merge_duplicate_contacts();
CREATE UNIQUE INDEX IF NOT EXISTS idx_contacts_account_phone_normalized
  ON public.contacts (account_id, phone_normalized) WHERE phone_normalized <> '';

CREATE INDEX IF NOT EXISTS idx_contacts_individual_only ON public.contacts(account_id) WHERE phone NOT LIKE '%@g.us';


-- ------------------------------------------------------------
-- MIGRATION: 129_host_account_scope.sql
-- ------------------------------------------------------------
-- Hosted white-label domains may optionally target one client account.
-- Existing reseller-level hosts remain valid with account_id NULL.
ALTER TABLE public.tenant_hosts
  ADD COLUMN IF NOT EXISTS account_id UUID REFERENCES public.accounts(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_tenant_hosts_account
  ON public.tenant_hosts(account_id)
  WHERE account_id IS NOT NULL;

COMMENT ON COLUMN public.tenant_hosts.account_id IS
  'Optional client account targeted by a custom hostname; NULL means the reseller portal.';


-- ------------------------------------------------------------
-- MIGRATION: 130_host_lifecycle_constraints.sql
-- ------------------------------------------------------------
-- Keep only one active host per reseller scope while allowing a replacement
-- host to remain pending during DNS/TLS provisioning.
CREATE UNIQUE INDEX IF NOT EXISTS uq_active_reseller_host_scope
  ON public.tenant_hosts(reseller_id, COALESCE(account_id, '00000000-0000-0000-0000-000000000000'::uuid))
  WHERE kind = 'reseller' AND status = 'active';

COMMENT ON INDEX public.uq_active_reseller_host_scope IS
  'Prevents concurrent active domain registrations for the same reseller or client account.';


-- ------------------------------------------------------------
-- MIGRATION: 131_unlimited_ai_reply_slots.sql
-- ------------------------------------------------------------
-- Autonomous AI agents must not stop after a fixed number of turns.
-- Handoff and explicit human takeover remain the controls that pause AI.
CREATE OR REPLACE FUNCTION public.claim_ai_reply_slot_unlimited(
  conversation_id uuid
)
RETURNS boolean AS $$
  UPDATE public.conversations
  SET ai_reply_count = ai_reply_count + 1
  WHERE id = conversation_id
  RETURNING true;
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION public.claim_ai_reply_slot_unlimited(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_ai_reply_slot_unlimited(uuid) TO service_role;


-- ------------------------------------------------------------
-- MIGRATION: 132_profiles_platform_rls.sql
-- ------------------------------------------------------------
-- Ensure authenticated users can always read their own profile, including
-- platform members whose account context is still being resolved.
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
DROP POLICY IF EXISTS profiles_select ON public.profiles;
CREATE POLICY profiles_select ON public.profiles
  FOR SELECT
  USING (
    auth.uid() = user_id
    OR is_account_member(account_id)
    OR is_platform_member('mega_admin')
  );


-- ------------------------------------------------------------
-- MIGRATION: 133_authenticated_table_grants.sql
-- ------------------------------------------------------------
-- Supabase/PostgREST requires object privileges in addition to RLS.
-- RLS remains the tenant/security boundary; these grants only allow the
-- authenticated role to reach the policies for normal application tables.
DO $$
BEGIN
  EXECUTE 'GRANT USAGE ON SCHEMA public TO authenticated';
EXCEPTION WHEN OTHERS THEN
  NULL;
END
$$;

DO $$
DECLARE
  sequence_name TEXT;
BEGIN
  FOR sequence_name IN
    SELECT c.relname
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public'
       AND c.relkind = 'S'
  LOOP
    BEGIN
      EXECUTE format(
        'GRANT USAGE, SELECT ON SEQUENCE public.%I TO authenticated',
        sequence_name
      );
    EXCEPTION WHEN insufficient_privilege THEN
      NULL;
    END;
  END LOOP;
END
$$;

DO $$
DECLARE
  table_name TEXT;
BEGIN
  FOR table_name IN
    SELECT c.relname
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public'
       AND c.relkind IN ('r', 'p', 'v', 'm')
  LOOP
    BEGIN
      EXECUTE format(
        'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO authenticated',
        table_name
      );
    EXCEPTION WHEN insufficient_privilege THEN
      -- A service-owned auxiliary object must not block the application schema.
      NULL;
    END;
  END LOOP;
END
$$;

-- Preserve the intentional hardening of server-only credential tables.
DO $$
BEGIN
  IF to_regclass('public.n8n_connections') IS NOT NULL THEN
    BEGIN
      EXECUTE 'REVOKE SELECT ON public.n8n_connections FROM authenticated';
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END IF;
  IF to_regclass('public.n8n_workflows') IS NOT NULL THEN
    BEGIN
      EXECUTE 'REVOKE SELECT ON public.n8n_workflows FROM authenticated';
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END IF;
  IF to_regclass('public.woodesk_engine_configs') IS NOT NULL THEN
    BEGIN
      EXECUTE 'REVOKE SELECT ON public.woodesk_engine_configs FROM authenticated';
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END IF;
  IF to_regclass('public.woodesk_flow_bindings') IS NOT NULL THEN
    BEGIN
      EXECUTE 'REVOKE SELECT ON public.woodesk_flow_bindings FROM authenticated';
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END IF;
  IF to_regclass('public.woodesk_engine_logs') IS NOT NULL THEN
    BEGIN
      EXECUTE 'REVOKE SELECT ON public.woodesk_engine_logs FROM authenticated';
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END IF;
END
$$;


-- ------------------------------------------------------------
-- MIGRATION: 134_service_role_table_grants.sql
-- ------------------------------------------------------------
-- The server-side service role still needs object privileges; its bypass of
-- RLS does not grant SELECT/INSERT/UPDATE/DELETE on tables automatically.
GRANT USAGE ON SCHEMA public TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO service_role;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO service_role;


-- ------------------------------------------------------------
-- MIGRATION: 135_ensure_inbox_realtime_and_message_sync.sql
-- ------------------------------------------------------------
-- ============================================================
-- 135_ensure_inbox_realtime_and_message_sync.sql
-- Idempotent safety migration for fresh / migrated Supabase databases.
-- Ensures:
--   1. REPLICA IDENTITY FULL on conversations, messages, contacts
--   2. supabase_realtime publication includes messages, conversations, contacts
--   3. Unique index on messages(conversation_id, message_id) for webhook upserts
--   4. Trigger trg_messages_update_conversation is active on public.messages
-- ============================================================

ALTER TABLE IF EXISTS public.conversations REPLICA IDENTITY FULL;
ALTER TABLE IF EXISTS public.messages REPLICA IDENTITY FULL;
ALTER TABLE IF EXISTS public.contacts REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'messages'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'conversations'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.conversations;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'contacts'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.contacts;
    END IF;
  END IF;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_conversation_message_id
  ON public.messages (conversation_id, message_id);

CREATE OR REPLACE FUNCTION public.fn_sync_conversation_on_message()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_preview text;
BEGIN
  v_preview := COALESCE(
    NULLIF(TRIM(NEW.content_text), ''),
    CASE
      WHEN NEW.content_type IS NOT NULL AND NEW.content_type != 'text' THEN '[' || NEW.content_type || ']'
      ELSE 'Mensagem'
    END
  );

  UPDATE public.conversations
  SET
    last_message_text = v_preview,
    last_message_at = COALESCE(NEW.created_at, NOW()),
    updated_at = NOW(),
    unread_count = CASE
      WHEN NEW.sender_type = 'customer' THEN COALESCE(unread_count, 0) + 1
      ELSE unread_count
    END,
    waiting_since = CASE
      WHEN NEW.sender_type = 'customer' THEN COALESCE(waiting_since, NOW())
      ELSE waiting_since
    END
  WHERE id = NEW.conversation_id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_messages_update_conversation ON public.messages;
CREATE TRIGGER trg_messages_update_conversation
AFTER INSERT ON public.messages
FOR EACH ROW
EXECUTE FUNCTION public.fn_sync_conversation_on_message();


-- ------------------------------------------------------------
-- MIGRATION: 136_repair_storage_select_policies.sql
-- ------------------------------------------------------------
-- Repair legacy Storage policies that remained public on the original project.
-- Media and avatars must be readable only by authenticated users.
DROP POLICY IF EXISTS "Avatars are publicly readable" ON storage.objects;
DROP POLICY IF EXISTS "Flow media is publicly readable" ON storage.objects;
DROP POLICY IF EXISTS "Chat media is publicly readable" ON storage.objects;

DROP POLICY IF EXISTS "Users can read their own avatar" ON storage.objects;
CREATE POLICY "Users can read their own avatar"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'avatars' AND auth.uid()::text = (storage.foldername(name))[1]);

DROP POLICY IF EXISTS "Members can read flow media" ON storage.objects;
CREATE POLICY "Members can read flow media"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'flow-media' AND (
      EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = auth.uid()
          AND ('account-' || p.account_id::text) = (storage.foldername(name))[1]
      ) OR auth.uid()::text = (storage.foldername(name))[1]
    )
  );

DROP POLICY IF EXISTS "Members can read chat media" ON storage.objects;
CREATE POLICY "Members can read chat media"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'chat-media' AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid()
        AND ('account-' || p.account_id::text) = (storage.foldername(name))[1]
    )
  );


-- ------------------------------------------------------------
-- MIGRATION: 137_centralized_module_authority.sql
-- ------------------------------------------------------------
-- 137_centralized_module_authority
-- Module grants are platform decisions. Tenant members retain read access only.

ALTER TABLE public.account_modules
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'enabled',
  ADD COLUMN IF NOT EXISTS granted_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reason TEXT,
  ADD COLUMN IF NOT EXISTS starts_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS suspended_reason TEXT;

ALTER TABLE public.account_modules
  DROP CONSTRAINT IF EXISTS account_modules_status_check;
ALTER TABLE public.account_modules
  ADD CONSTRAINT account_modules_status_check
  CHECK (status IN ('enabled', 'disabled', 'suspended', 'trial', 'expired'));

CREATE INDEX IF NOT EXISTS idx_account_modules_effective_state
  ON public.account_modules(account_id, module_code, status, expires_at);

DROP POLICY IF EXISTS account_modules_insert ON public.account_modules;
DROP POLICY IF EXISTS account_modules_update ON public.account_modules;
DROP POLICY IF EXISTS account_modules_delete ON public.account_modules;

-- Service-role jobs and the Mega Admin platform client perform writes. The
-- authenticated tenant surface is intentionally read-only.
CREATE POLICY account_modules_insert ON public.account_modules
  FOR INSERT WITH CHECK ((SELECT is_platform_member('mega_admin')));
CREATE POLICY account_modules_update ON public.account_modules
  FOR UPDATE USING ((SELECT is_platform_member('mega_admin')))
  WITH CHECK ((SELECT is_platform_member('mega_admin')));
CREATE POLICY account_modules_delete ON public.account_modules
  FOR DELETE USING ((SELECT is_platform_member('mega_admin')));

COMMENT ON TABLE public.account_modules IS
  'Effective account module preferences and Mega Admin grants; tenant members are read-only.';


-- ------------------------------------------------------------
-- MIGRATION: 138_whatsapp_import_period.sql
-- ------------------------------------------------------------
-- Per-instance history import window. NULL means the default window.
ALTER TABLE public.whatsapp_channels
  ADD COLUMN IF NOT EXISTS import_from timestamptz,
  ADD COLUMN IF NOT EXISTS import_to timestamptz;


-- ------------------------------------------------------------
-- MIGRATION: 139_inbox_ai_batching_and_control.sql
-- ------------------------------------------------------------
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


-- ------------------------------------------------------------
-- MIGRATION: 140_google_calendar_and_atomic_booking.sql
-- ------------------------------------------------------------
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


-- ------------------------------------------------------------
-- MIGRATION: 141_attribution_and_revenue.sql
-- ------------------------------------------------------------
-- ============================================================
-- 141_attribution_and_revenue.sql
--
-- Campaign -> contact -> conversation -> deal -> paid revenue chain.
-- Touches are immutable; deal attribution is snapshotted when the deal
-- is won so a later click cannot rewrite historical revenue.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Trackable links (owned by Woo, no external dependency)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.attribution_links (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id      uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  token           text NOT NULL UNIQUE,
  label           text,
  target_url      text,
  default_source  text,
  default_medium  text,
  default_campaign text,
  default_content text,
  default_term    text,
  is_active       boolean NOT NULL DEFAULT true,
  created_by_user_id uuid,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_attribution_links_account
  ON public.attribution_links(account_id, is_active);

ALTER TABLE public.attribution_links ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS attribution_links_access ON public.attribution_links;
CREATE POLICY attribution_links_access ON public.attribution_links FOR ALL
  USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));

-- ------------------------------------------------------------
-- 2. Immutable attribution touches
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.attribution_touches (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id      uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  contact_id      uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  conversation_id uuid REFERENCES public.conversations(id) ON DELETE SET NULL,
  deal_id         uuid REFERENCES public.deals(id) ON DELETE SET NULL,
  link_id         uuid REFERENCES public.attribution_links(id) ON DELETE SET NULL,
  provider        text NOT NULL DEFAULT 'woo',
  source          text,
  medium          text,
  campaign        text,
  content         text,
  term            text,
  click_id        text,
  ad_id           text,
  adset_id        text,
  campaign_id     text,
  referrer        text,
  landing_url     text,
  metadata        jsonb NOT NULL DEFAULT '{}'::jsonb,
  identified      boolean NOT NULL DEFAULT false,
  touched_at      timestamptz NOT NULL DEFAULT now(),
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_attribution_touches_account_time
  ON public.attribution_touches(account_id, touched_at DESC);
CREATE INDEX IF NOT EXISTS idx_attribution_touches_contact
  ON public.attribution_touches(account_id, contact_id, touched_at DESC);
CREATE INDEX IF NOT EXISTS idx_attribution_touches_conversation
  ON public.attribution_touches(conversation_id, touched_at DESC);
CREATE INDEX IF NOT EXISTS idx_attribution_touches_campaign
  ON public.attribution_touches(account_id, campaign, touched_at DESC);
CREATE INDEX IF NOT EXISTS idx_attribution_touches_click
  ON public.attribution_touches(account_id, click_id)
  WHERE click_id IS NOT NULL;

ALTER TABLE public.attribution_touches ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS attribution_touches_access ON public.attribution_touches;
CREATE POLICY attribution_touches_access ON public.attribution_touches FOR ALL
  USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));

-- ------------------------------------------------------------
-- 3. Deal attribution snapshot (first/last identified contact)
-- ------------------------------------------------------------
ALTER TABLE public.deals
  ADD COLUMN IF NOT EXISTS attribution_touch_id uuid REFERENCES public.attribution_touches(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS attribution_first_touch_id uuid REFERENCES public.attribution_touches(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS attribution_source text,
  ADD COLUMN IF NOT EXISTS attribution_medium text,
  ADD COLUMN IF NOT EXISTS attribution_campaign text,
  ADD COLUMN IF NOT EXISTS attribution_content text,
  ADD COLUMN IF NOT EXISTS attribution_term text,
  ADD COLUMN IF NOT EXISTS attributed_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_deals_attribution_campaign
  ON public.deals(account_id, attribution_campaign);

-- ------------------------------------------------------------
-- 4. Paid revenue attribution (idempotent by provider event)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.attribution_revenue (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id         uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  deal_id            uuid REFERENCES public.deals(id) ON DELETE SET NULL,
  contact_id         uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  order_id           uuid,
  payment_id         uuid,
  provider           text NOT NULL,
  provider_event_id  text NOT NULL,
  provider_payment_id text,
  amount_cents       integer NOT NULL CHECK (amount_cents >= 0),
  currency           text NOT NULL DEFAULT 'BRL',
  status             text NOT NULL DEFAULT 'paid'
                       CHECK (status IN ('paid', 'refunded', 'partially_refunded', 'failed')),
  campaign           text,
  source             text,
  content            text,
  occurred_at        timestamptz NOT NULL DEFAULT now(),
  created_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE(provider, provider_event_id)
);

CREATE INDEX IF NOT EXISTS idx_attribution_revenue_account_time
  ON public.attribution_revenue(account_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_attribution_revenue_deal
  ON public.attribution_revenue(deal_id, status);
CREATE INDEX IF NOT EXISTS idx_attribution_revenue_payment
  ON public.attribution_revenue(payment_id);

ALTER TABLE public.attribution_revenue ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS attribution_revenue_access ON public.attribution_revenue;
CREATE POLICY attribution_revenue_access ON public.attribution_revenue FOR ALL
  USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));

-- ------------------------------------------------------------
-- 5. Link unidentified touches to a contact when identity resolves
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.link_attribution_touches(
  p_account_id uuid,
  p_contact_id uuid,
  p_conversation_id uuid,
  p_click_id text
)
RETURNS integer AS $$
DECLARE
  v_count integer;
BEGIN
  WITH linked AS (
    UPDATE public.attribution_touches
       SET contact_id = p_contact_id,
           conversation_id = COALESCE(conversation_id, p_conversation_id),
           identified = true
     WHERE account_id = p_account_id
       AND contact_id IS NULL
       AND (
         (p_click_id IS NOT NULL AND click_id = p_click_id)
         OR (p_conversation_id IS NOT NULL AND conversation_id = p_conversation_id)
       )
    RETURNING 1
  )
  SELECT COUNT(*) INTO v_count FROM linked;
  RETURN v_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.link_attribution_touches(uuid, uuid, uuid, text) TO service_role;

-- ------------------------------------------------------------
-- 6. Revenue report RPC (server-side aggregation, tenant-scoped)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.attribution_report(
  p_account_id uuid,
  p_from timestamptz,
  p_to timestamptz,
  p_campaign text DEFAULT NULL,
  p_source text DEFAULT NULL,
  p_content text DEFAULT NULL
)
RETURNS TABLE (
  campaign text,
  source text,
  content text,
  contacts bigint,
  conversations bigint,
  deals_won bigint,
  paid_sales bigint,
  revenue_cents bigint
) AS $$
  WITH touches AS (
    SELECT *
      FROM public.attribution_touches t
     WHERE t.account_id = p_account_id
       AND t.touched_at >= p_from
       AND t.touched_at <= p_to
       AND (p_campaign IS NULL OR t.campaign = p_campaign)
       AND (p_source IS NULL OR t.source = p_source)
       AND (p_content IS NULL OR t.content = p_content)
       AND (
         auth.uid() IS NULL
         OR is_account_member(p_account_id)
         OR (SELECT is_platform_member('mega_admin'))
       )
  ),
  won_deals AS (
    SELECT d.*
      FROM public.deals d
     WHERE d.account_id = p_account_id
       AND d.status = 'won'
       AND COALESCE(d.attributed_at, d.updated_at) >= p_from
       AND COALESCE(d.attributed_at, d.updated_at) <= p_to
       AND (p_campaign IS NULL OR d.attribution_campaign = p_campaign)
       AND (p_source IS NULL OR d.attribution_source = p_source)
       AND (p_content IS NULL OR d.attribution_content = p_content)
       AND (auth.uid() IS NULL OR is_account_member(p_account_id) OR (SELECT is_platform_member('mega_admin')))
  ),
  paid AS (
    SELECT r.*
      FROM public.attribution_revenue r
     WHERE r.account_id = p_account_id
       AND r.status = 'paid'
       AND r.occurred_at >= p_from
       AND r.occurred_at <= p_to
       AND (p_campaign IS NULL OR r.campaign = p_campaign)
       AND (p_source IS NULL OR r.source = p_source)
       AND (p_content IS NULL OR r.content = p_content)
       AND (auth.uid() IS NULL OR is_account_member(p_account_id) OR (SELECT is_platform_member('mega_admin')))
  ),
  grouped AS (
    SELECT
      COALESCE(campaign, 'Não identificada') AS campaign,
      COALESCE(source, 'Não identificada') AS source,
      content,
      COUNT(DISTINCT contact_id) AS contacts,
      COUNT(DISTINCT conversation_id) AS conversations,
      0::bigint AS deals_won,
      0::bigint AS paid_sales,
      0::bigint AS revenue_cents
    FROM touches
    GROUP BY 1, 2, 3
    UNION ALL
    SELECT
      COALESCE(attribution_campaign, 'Não identificada'),
      COALESCE(attribution_source, 'Não identificada'),
      attribution_content,
      0::bigint,
      0::bigint,
      COUNT(*)::bigint,
      0::bigint,
      0::bigint
    FROM won_deals
    GROUP BY 1, 2, 3
    UNION ALL
    SELECT
      COALESCE(campaign, 'Não identificada'),
      COALESCE(source, 'Não identificada'),
      content,
      0::bigint,
      0::bigint,
      0::bigint,
      COUNT(*)::bigint,
      COALESCE(SUM(amount_cents), 0)::bigint
    FROM paid
    GROUP BY 1, 2, 3
  )
  SELECT
    campaign,
    source,
    content,
    SUM(contacts)::bigint AS contacts,
    SUM(conversations)::bigint AS conversations,
    SUM(deals_won)::bigint AS deals_won,
    SUM(paid_sales)::bigint AS paid_sales,
    SUM(revenue_cents)::bigint AS revenue_cents
  FROM grouped
  GROUP BY 1, 2, 3
  ORDER BY 8 DESC, 4 DESC;
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.attribution_report(uuid, timestamptz, timestamptz, text, text, text) TO service_role, authenticated;

-- ------------------------------------------------------------
-- 7. Trigger: snapshot attribution when a deal is won
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.snapshot_deal_attribution()
RETURNS trigger AS $$
DECLARE
  last_touch record;
  first_touch record;
BEGIN
  IF NEW.status <> 'won' OR NEW.contact_id IS NULL OR NEW.attributed_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  SELECT * INTO last_touch
    FROM public.attribution_touches
   WHERE account_id = NEW.account_id AND contact_id = NEW.contact_id
   ORDER BY touched_at DESC
   LIMIT 1;
  IF last_touch.id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT * INTO first_touch
    FROM public.attribution_touches
   WHERE account_id = NEW.account_id AND contact_id = NEW.contact_id
   ORDER BY touched_at ASC
   LIMIT 1;

  NEW.attribution_touch_id := last_touch.id;
  NEW.attribution_first_touch_id := COALESCE(first_touch.id, last_touch.id);
  NEW.attribution_source := COALESCE(last_touch.source, first_touch.source);
  NEW.attribution_medium := COALESCE(last_touch.medium, first_touch.medium);
  NEW.attribution_campaign := COALESCE(last_touch.campaign, first_touch.campaign);
  NEW.attribution_content := COALESCE(last_touch.content, first_touch.content);
  NEW.attribution_term := COALESCE(last_touch.term, first_touch.term);
  NEW.attributed_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_snapshot_deal_attribution ON public.deals;
CREATE TRIGGER trg_snapshot_deal_attribution
  BEFORE INSERT OR UPDATE ON public.deals
  FOR EACH ROW
  EXECUTE FUNCTION public.snapshot_deal_attribution();

-- ------------------------------------------------------------
-- MIGRATION: 142_catalog_proposals_orders.sql
-- ------------------------------------------------------------
-- ============================================================
-- 142_catalog_proposals_orders.sql
--
-- Lightweight commercial flow: catalog -> proposal -> order -> Pix.
-- Money is always stored in integer cents. Totals are recomputed
-- server-side; the client never controls the charged amount.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Catalog
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.catalog_products (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id      uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  name            text NOT NULL,
  description     text,
  sku             text,
  price_cents     integer NOT NULL CHECK (price_cents >= 0),
  currency        text NOT NULL DEFAULT 'BRL',
  is_active       boolean NOT NULL DEFAULT true,
  metadata        jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by_user_id uuid,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_catalog_products_account
  ON public.catalog_products(account_id, is_active, name);
CREATE UNIQUE INDEX IF NOT EXISTS uq_catalog_products_sku
  ON public.catalog_products(account_id, sku)
  WHERE sku IS NOT NULL;

ALTER TABLE public.catalog_products ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS catalog_products_access ON public.catalog_products;
CREATE POLICY catalog_products_access ON public.catalog_products FOR ALL
  USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));

-- ------------------------------------------------------------
-- 2. Proposals
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.proposals (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id       uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  contact_id       uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  conversation_id  uuid REFERENCES public.conversations(id) ON DELETE SET NULL,
  deal_id          uuid REFERENCES public.deals(id) ON DELETE SET NULL,
  title            text NOT NULL,
  notes            text,
  status           text NOT NULL DEFAULT 'draft'
                     CHECK (status IN ('draft', 'sent', 'accepted', 'declined', 'expired')),
  public_token     text NOT NULL UNIQUE,
  currency         text NOT NULL DEFAULT 'BRL',
  subtotal_cents   integer NOT NULL DEFAULT 0 CHECK (subtotal_cents >= 0),
  discount_cents   integer NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
  total_cents      integer NOT NULL DEFAULT 0 CHECK (total_cents >= 0),
  valid_until      timestamptz,
  metadata         jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by_user_id uuid,
  sent_at          timestamptz,
  accepted_at      timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_proposals_account
  ON public.proposals(account_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_proposals_contact
  ON public.proposals(account_id, contact_id);

ALTER TABLE public.proposals ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS proposals_access ON public.proposals;
CREATE POLICY proposals_access ON public.proposals FOR ALL
  USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));

CREATE TABLE IF NOT EXISTS public.proposal_items (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  proposal_id      uuid NOT NULL REFERENCES public.proposals(id) ON DELETE CASCADE,
  product_id       uuid REFERENCES public.catalog_products(id) ON DELETE SET NULL,
  description      text NOT NULL,
  quantity         numeric(12,2) NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_price_cents integer NOT NULL CHECK (unit_price_cents >= 0),
  total_cents      integer NOT NULL CHECK (total_cents >= 0),
  position         integer NOT NULL DEFAULT 0,
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_proposal_items_proposal
  ON public.proposal_items(proposal_id, position);

ALTER TABLE public.proposal_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS proposal_items_access ON public.proposal_items;
CREATE POLICY proposal_items_access ON public.proposal_items FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.proposals p
       WHERE p.id = proposal_items.proposal_id
         AND (is_account_member(p.account_id) OR (SELECT is_platform_member('mega_admin')))
    )
  );

-- ------------------------------------------------------------
-- 3. Orders
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.orders (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id          uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  proposal_id         uuid REFERENCES public.proposals(id) ON DELETE SET NULL,
  contact_id          uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  conversation_id     uuid REFERENCES public.conversations(id) ON DELETE SET NULL,
  deal_id             uuid REFERENCES public.deals(id) ON DELETE SET NULL,
  number              text,
  status              text NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending', 'paid', 'cancelled', 'refunded', 'expired')),
  currency            text NOT NULL DEFAULT 'BRL',
  subtotal_cents      integer NOT NULL DEFAULT 0 CHECK (subtotal_cents >= 0),
  discount_cents      integer NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
  total_cents         integer NOT NULL DEFAULT 0 CHECK (total_cents >= 0),
  provider            text,
  provider_billing_id text,
  payment_id          uuid REFERENCES public.pix_payments(id) ON DELETE SET NULL,
  checkout_url        text,
  metadata            jsonb NOT NULL DEFAULT '{}'::jsonb,
  paid_at             timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_orders_account
  ON public.orders(account_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_provider_billing
  ON public.orders(provider, provider_billing_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_orders_number
  ON public.orders(account_id, number)
  WHERE number IS NOT NULL;

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS orders_access ON public.orders;
CREATE POLICY orders_access ON public.orders FOR ALL
  USING (is_account_member(account_id) OR (SELECT is_platform_member('mega_admin')));

CREATE TABLE IF NOT EXISTS public.order_items (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id         uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id       uuid REFERENCES public.catalog_products(id) ON DELETE SET NULL,
  description      text NOT NULL,
  quantity         numeric(12,2) NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_price_cents integer NOT NULL CHECK (unit_price_cents >= 0),
  total_cents      integer NOT NULL CHECK (total_cents >= 0),
  position         integer NOT NULL DEFAULT 0,
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_order_items_order
  ON public.order_items(order_id, position);

ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS order_items_access ON public.order_items;
CREATE POLICY order_items_access ON public.order_items FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.orders o
       WHERE o.id = order_items.order_id
         AND (is_account_member(o.account_id) OR (SELECT is_platform_member('mega_admin')))
    )
  );

-- ------------------------------------------------------------
-- 4. Link revenue rows to orders (both tables now exist)
-- ------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'attribution_revenue_order_id_fkey'
  ) THEN
    ALTER TABLE public.attribution_revenue
      ADD CONSTRAINT attribution_revenue_order_id_fkey
      FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'attribution_revenue_payment_id_fkey'
  ) THEN
    ALTER TABLE public.attribution_revenue
      ADD CONSTRAINT attribution_revenue_payment_id_fkey
      FOREIGN KEY (payment_id) REFERENCES public.pix_payments(id) ON DELETE SET NULL;
  END IF;
END $$;

-- ------------------------------------------------------------
-- 5. updated_at triggers
-- ------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_catalog_products_updated_at ON public.catalog_products;
CREATE TRIGGER trg_catalog_products_updated_at
  BEFORE UPDATE ON public.catalog_products
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS trg_proposals_updated_at ON public.proposals;
CREATE TRIGGER trg_proposals_updated_at
  BEFORE UPDATE ON public.proposals
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS trg_orders_updated_at ON public.orders;
CREATE TRIGGER trg_orders_updated_at
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ------------------------------------------------------------
-- 6. Atomically accept a proposal and create its order
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.accept_proposal(
  p_proposal_id uuid,
  p_account_id uuid
)
RETURNS uuid AS $$
DECLARE
  v_proposal public.proposals%ROWTYPE;
  v_order_id uuid;
  v_number text;
BEGIN
  SELECT * INTO v_proposal
    FROM public.proposals
   WHERE id = p_proposal_id AND account_id = p_account_id
   FOR UPDATE;
  IF v_proposal.id IS NULL THEN
    RAISE EXCEPTION 'proposal_not_found';
  END IF;
  IF v_proposal.status = 'accepted' THEN
    SELECT id INTO v_order_id FROM public.orders WHERE proposal_id = v_proposal.id LIMIT 1;
    IF v_order_id IS NOT NULL THEN
      RETURN v_order_id;
    END IF;
  END IF;
  IF v_proposal.status NOT IN ('sent', 'draft') THEN
    RAISE EXCEPTION 'proposal_not_acceptable';
  END IF;
  IF v_proposal.valid_until IS NOT NULL AND v_proposal.valid_until < now() THEN
    UPDATE public.proposals SET status = 'expired' WHERE id = v_proposal.id;
    RAISE EXCEPTION 'proposal_expired';
  END IF;

  v_number := 'PED-' || to_char(now(), 'YYYYMMDD') || '-' ||
              lpad((floor(random() * 100000))::int::text, 5, '0');

  INSERT INTO public.orders (
    account_id, proposal_id, contact_id, conversation_id, deal_id,
    number, status, currency, subtotal_cents, discount_cents, total_cents,
    metadata
  ) VALUES (
    v_proposal.account_id, v_proposal.id, v_proposal.contact_id,
    v_proposal.conversation_id, v_proposal.deal_id,
    v_number, 'pending', v_proposal.currency,
    v_proposal.subtotal_cents, v_proposal.discount_cents, v_proposal.total_cents,
    jsonb_build_object('source', 'proposal_accept')
  ) RETURNING id INTO v_order_id;

  INSERT INTO public.order_items (
    order_id, product_id, description, quantity, unit_price_cents, total_cents, position
  )
  SELECT v_order_id, product_id, description, quantity, unit_price_cents, total_cents, position
    FROM public.proposal_items
   WHERE proposal_id = v_proposal.id
   ORDER BY position;

  UPDATE public.proposals
     SET status = 'accepted', accepted_at = now()
   WHERE id = v_proposal.id;

  RETURN v_order_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.accept_proposal(uuid, uuid) TO service_role;


-- ------------------------------------------------------------
-- MIGRATION: 143_instance_and_agent_group_reply.sql
-- ------------------------------------------------------------
-- ============================================================
-- 143_instance_and_agent_group_reply.sql
--
-- Permite configurar por instância (whatsapp_channels) e por agente
-- (ai_agent_presets) a opção "Não responder dentro de grupos" (ignore_groups).
-- Padrão: TRUE (não responde em grupos por segurança, podendo ser desativado).
-- ============================================================

ALTER TABLE public.whatsapp_channels
  ADD COLUMN IF NOT EXISTS ignore_groups BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE public.ai_agent_presets
  ADD COLUMN IF NOT EXISTS ignore_groups BOOLEAN NOT NULL DEFAULT true;


-- ------------------------------------------------------------
-- MIGRATION: 144_fix_conversation_rls_policy.sql
-- ------------------------------------------------------------
-- ============================================================
-- 144_fix_conversation_rls_policy.sql
--
-- Fix: Restore conversation visibility for agents.
-- Migration 061 introduced stricter assignment-based visibility
-- that broke conversation display for agents whose conversations
-- are assigned to other agents.
--
-- This migration reverts the conversations_select policy to allow
-- agents to see conversations assigned to them, while maintaining
-- the admin/supervisor visibility rules.
-- ============================================================

-- Drop and recreate conversations_select policy with fixed visibility
DROP POLICY IF EXISTS conversations_select ON public.conversations;

CREATE POLICY conversations_select ON public.conversations FOR SELECT USING (
  -- Platform members (mega_admin/support) see all conversations across all accounts
  (SELECT is_platform_member('support'))
  OR
  -- Reseller members see conversations for accounts in their reseller
  EXISTS (
    SELECT 1 FROM public.accounts a
    WHERE a.id = conversations.account_id
      AND a.reseller_id IS NOT NULL
      AND is_reseller_member(a.reseller_id, 'support')
  )
  OR
  -- Account members with assignment-based visibility
  (
    is_account_member(conversations.account_id, 'viewer')
    AND (
      -- Account supervisors see all conversations in their account
      is_account_member(conversations.account_id, 'supervisor')
      OR
      -- Assigned conversations are visible to the assigned agent
      conversations.assigned_agent_id = auth.uid()
    )
  )
);

COMMENT ON POLICY conversations_select ON public.conversations IS
  'Visibility: platform/reseller managers see all; account supervisors see all;
   agents see conversations assigned to them or unassigned queue items';

-- ------------------------------------------------------------
-- VERIFICAÇÃO FINAL DE ESQUEMA (CI ASSERTIONS)
-- ------------------------------------------------------------
-- Post-migration assertions for the CI job in
-- `.github/workflows/migrations.yml`.
--
-- `supabase db reset` already fails on any statement Postgres rejects,
-- so this is not about syntax. It's about the quieter failure: a
-- migration that applies cleanly and does nothing. Every DDL statement
-- in this repo is guarded with IF NOT EXISTS / ON CONFLICT so the files
-- can be re-run safely, and that same guard turns a typo'd object name
-- into a silent no-op with a green checkmark.
--
-- Keep this thin. It is a smoke test for "did the migrations actually
-- build the schema", not a spec of it — asserting every column here
-- would just be the migrations restated in a second place, drifting.
DO $$
BEGIN
  -- The core tables, from 001.
  IF to_regclass('public.messages') IS NULL THEN
    RAISE EXCEPTION 'public.messages is missing — migrations did not apply';
  END IF;
  IF to_regclass('public.whatsapp_config') IS NULL THEN
    RAISE EXCEPTION 'public.whatsapp_config is missing — migrations did not apply';
  END IF;

  -- Supabase provides the storage schema; migrations 016/020/023 write
  -- to it. If it is absent the bucket migrations silently accomplish
  -- nothing, which is precisely the case a plain "no errors" run hides.
  IF to_regclass('storage.buckets') IS NULL THEN
    RAISE EXCEPTION
      'storage.buckets is missing — the storage schema was not available when the bucket migrations ran';
  END IF;

  -- Buckets are UPSERTed, so their absence means the INSERT never ran.
  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'chat-media') THEN
    RAISE EXCEPTION 'the chat-media bucket row was not created (migration 023)';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'flow-media') THEN
    RAISE EXCEPTION 'the flow-media bucket row was not created (migration 016)';
  END IF;

  -- Account scoping (017) is load-bearing for every RLS policy.
  IF to_regclass('public.accounts') IS NULL THEN
    RAISE EXCEPTION 'public.accounts is missing — migration 017 did not apply';
  END IF;

  -- The BSUID index (040) is the only thing stopping a username-only
  -- WhatsApp sender from forking a new contact per inbound message. A
  -- typo in its name would apply cleanly and guarantee nothing.
  IF to_regclass('public.idx_contacts_account_wa_user_id') IS NULL THEN
    RAISE EXCEPTION
      'idx_contacts_account_wa_user_id is missing — migration 040 did not apply';
  END IF;

  -- 041 repairs create_broadcast_with_recipients, which 037/038 shipped
  -- with an ambiguous bare `RETURNING id, contact_id` (SQLSTATE 42702 on
  -- first call — plpgsql resolves names at execution, not CREATE, so a
  -- plain replay can't catch it). Assert the qualified form is what's
  -- actually installed.
  IF pg_get_functiondef(
       'public.create_broadcast_with_recipients(uuid,uuid,text,text,text,integer,uuid[],jsonb[])'::regprocedure
     ) NOT LIKE '%RETURNING id, broadcast_recipients.contact_id%' THEN
    RAISE EXCEPTION
      'create_broadcast_with_recipients still has the ambiguous RETURNING — migration 041 did not apply';
  END IF;

  -- The failure-reason columns (042) are only ever written by the
  -- status webhook, which uses an untyped update — a missing column
  -- there is a runtime PostgREST error on every failed send, not a
  -- compile error.
  IF (
    SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'messages'
      AND column_name IN ('error_code', 'error_title', 'error_details')
  ) <> 3 THEN
    RAISE EXCEPTION
      'messages.error_code/error_title/error_details are missing — migration 042 did not apply';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects'
      AND cmd IN ('SELECT', 'ALL')
      AND (roles && ARRAY['public', 'anon']::name[])
      AND (qual LIKE '%avatars%' OR qual LIKE '%flow-media%' OR qual LIKE '%chat-media%')
  ) THEN
    RAISE EXCEPTION
      'a storage SELECT policy on avatars/flow-media/chat-media still applies to anon — migration 043 did not apply';
  END IF;
  IF (
    SELECT COUNT(*) FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND cmd = 'SELECT'
      AND roles = ARRAY['authenticated']::name[]
      AND policyname IN (
        'Users can read their own avatar',
        'Members can read flow media',
        'Members can read chat media'
      )
  ) <> 3 THEN
    RAISE EXCEPTION
      'the scoped storage SELECT policies are missing — migration 043 did not apply';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(ARRAY[
      'public._bcast_bump(uuid,text,integer)',
      'public.recompute_broadcast_counts(uuid)',
      'public.claim_ai_reply_slot(uuid,integer)',
      'public.record_webhook_failure(uuid,integer)',
      'public.merge_duplicate_contacts()',
      'public.merge_duplicate_conversations()'
    ]::regprocedure[]) AS f(fn)
    WHERE has_function_privilege('anon', f.fn, 'EXECUTE')
       OR has_function_privilege('authenticated', f.fn, 'EXECUTE')
       OR NOT has_function_privilege('service_role', f.fn, 'EXECUTE')
  ) THEN
    RAISE EXCEPTION
      'an internal SECURITY DEFINER function is still executable by anon/authenticated — migration 044 did not apply';
  END IF;

  -- 045 widens the automation_pending_executions status CHECK. It is a
  -- DROP + ADD by name, so a wrong constraint name would leave the old
  -- CHECK in place and every "wait for reply" park would be rejected at
  -- runtime, not at migration time.
  IF pg_get_constraintdef(
       (SELECT oid FROM pg_constraint
        WHERE conname = 'automation_pending_executions_status_check')
     ) NOT LIKE '%awaiting_reply%' THEN
    RAISE EXCEPTION
      'automation_pending_executions_status_check does not allow awaiting_reply — migration 045 did not apply';
  END IF;
  IF to_regclass('public.idx_automation_pending_awaiting_reply') IS NULL THEN
    RAISE EXCEPTION
      'idx_automation_pending_awaiting_reply is missing — migration 045 did not apply';
  END IF;

  -- 056 adds the n8n integration. Every object is created with
  -- IF NOT EXISTS, so a typo'd name would apply cleanly and build
  -- nothing — the failure would only show up when a customer tried
  -- to register their n8n instance.
  IF to_regclass('public.n8n_connections') IS NULL THEN
    RAISE EXCEPTION
      'public.n8n_connections is missing — migration 056 did not apply';
  END IF;
  IF to_regclass('public.n8n_workflows') IS NULL THEN
    RAISE EXCEPTION
      'public.n8n_workflows is missing — migration 056 did not apply';
  END IF;
  IF to_regclass('public.n8n_executions') IS NULL THEN
    RAISE EXCEPTION
      'public.n8n_executions is missing — migration 056 did not apply';
  END IF;

  -- The dispatch counters are written through a SECURITY DEFINER
  -- function (the dispatcher has no auth.uid()). It must not be
  -- callable by anon/authenticated.
  IF EXISTS (
    SELECT 1
    FROM unnest(ARRAY[
      'public.record_n8n_trigger(uuid,boolean)'
    ]::regprocedure[]) AS f(fn)
    WHERE has_function_privilege('anon', f.fn, 'EXECUTE')
       OR has_function_privilege('authenticated', f.fn, 'EXECUTE')
       OR NOT has_function_privilege('service_role', f.fn, 'EXECUTE')
  ) THEN
    RAISE EXCEPTION
      'record_n8n_trigger is executable by anon/authenticated — migration 056 did not apply';
  END IF;

  -- 057 hides the two encrypted credential columns from the browser
  -- roles. A member that can still read them would be able to pull
  -- the ciphertext of a live bearer credential out of PostgREST.
  IF has_column_privilege('authenticated', 'public.n8n_connections', 'api_key_enc', 'SELECT')
     OR has_column_privilege('anon', 'public.n8n_connections', 'api_key_enc', 'SELECT')
     OR has_column_privilege('authenticated', 'public.n8n_workflows', 'webhook_header_value_enc', 'SELECT')
     OR has_column_privilege('anon', 'public.n8n_workflows', 'webhook_header_value_enc', 'SELECT')
  THEN
    RAISE EXCEPTION
      'the n8n credential columns are readable by anon/authenticated — migration 057 did not apply';
  END IF;

  -- 090 adds the plan modules entitlements.
  IF to_regclass('public.modules') IS NULL THEN
    RAISE EXCEPTION 'public.modules is missing — migration 090 did not apply';
  END IF;
  IF to_regclass('public.plan_modules') IS NULL THEN
    RAISE EXCEPTION 'public.plan_modules is missing — migration 090 did not apply';
  END IF;

  -- 106 removes the member policies from the Woodesk engine tables.
  -- They hold bearer tokens and HMAC secrets, so they are server-only.
  IF EXISTS (
    SELECT 1 FROM unnest(ARRAY[
      'public.woodesk_engine_configs',
      'public.woodesk_flow_bindings',
      'public.woodesk_engine_logs'
    ]) AS t(tbl)
    WHERE has_table_privilege('anon', t.tbl, 'SELECT')
       OR has_table_privilege('authenticated', t.tbl, 'SELECT')
       OR NOT has_table_privilege('service_role', t.tbl, 'SELECT')
  ) THEN
    RAISE EXCEPTION
      'a Woodesk engine secret table is still readable by anon/authenticated — migration 106 did not apply';
  END IF;

  RAISE NOTICE 'schema verification passed';
END
$$;

-- Two things this file has already been burned by, both verified in CI
-- rather than assumed:
--
-- 1. It must contain EXACTLY ONE statement. `supabase db query --file`
--    sends the whole file as a prepared statement, and a second
--    top-level statement fails with the distinctly unhelpful "cannot
--    insert multiple commands into a prepared statement" (commit
--    f91a6c8). Add assertions INSIDE the DO block above; do not append
--    a second one.
--
-- 2. A RAISE in here really does fail the job. A deliberately false
--    assertion (commit 42c7db0, run 31579334056) surfaced as
--    `failed to execute query: error: ...` and exited 1. This is not a
--    decorative green tick.

