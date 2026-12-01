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
