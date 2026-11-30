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
