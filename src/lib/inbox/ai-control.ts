// ============================================================
// Per-conversation AI pause / resume.
//
// Pausing is distinct from a handoff: a paused conversation can be
// returned to the bot, whereas a handoff stays owned by a human until
// explicitly resumed. Both states are audited in
// `conversation_ai_events` (migration 139).
// ============================================================

import type { SupabaseClient } from '@supabase/supabase-js'
import { cancelPendingAiBatches } from './ai-batching'

export type AiControlAction = 'pause' | 'resume'
export type AiPauseSource =
  | 'inbox'
  | 'phone'
  | 'automation'
  | 'handoff'
  | 'agent_send'

export interface AiControlInput {
  accountId: string
  conversationId: string
  actorUserId?: string | null
  source?: AiPauseSource
  reason?: string | null
}

async function recordAiEvent(
  db: SupabaseClient,
  input: AiControlInput,
  eventType: 'paused' | 'resumed' | 'handoff',
): Promise<void> {
  const { error } = await db.from('conversation_ai_events').insert({
    account_id: input.accountId,
    conversation_id: input.conversationId,
    event_type: eventType,
    source: input.source ?? 'inbox',
    actor_user_id: input.actorUserId ?? null,
    reason: input.reason ?? null,
  })
  if (error) {
    console.warn('[ai-control] audit insert failed:', error.message)
  }
}

/**
 * Pause automatic replies for a conversation and cancel queued batches.
 * Idempotent: pausing an already-paused thread only appends an audit row.
 */
export async function pauseConversationAi(
  db: SupabaseClient,
  input: AiControlInput,
): Promise<{ changed: boolean; cancelledBatches: number }> {
  const now = new Date().toISOString()
  const { data: existing } = await db
    .from('conversations')
    .select('id, ai_paused_at')
    .eq('id', input.conversationId)
    .eq('account_id', input.accountId)
    .maybeSingle()

  if (!existing) {
    throw new Error('Conversa não encontrada nesta conta.')
  }

  const { error } = await db
    .from('conversations')
    .update({
      ai_paused_at: now,
      ai_pause_reason: input.reason ?? 'Atendimento humano',
      ai_paused_by_user_id: input.actorUserId ?? null,
      ai_pause_source: input.source ?? 'inbox',
      ai_autoreply_disabled: true,
      updated_at: now,
    })
    .eq('id', input.conversationId)
    .eq('account_id', input.accountId)

  if (error) throw new Error(error.message)

  const cancelledBatches = await cancelPendingAiBatches(
    db,
    input.conversationId,
    'human_takeover',
  )
  await recordAiEvent(db, input, 'paused')

  return { changed: !existing.ai_paused_at, cancelledBatches }
}

/**
 * Return a conversation to the bot. New eligible inbound messages start
 * a fresh batch; cancelled batches are intentionally not revived.
 */
export async function resumeConversationAi(
  db: SupabaseClient,
  input: AiControlInput,
): Promise<{ changed: boolean }> {
  const now = new Date().toISOString()
  const { data: existing } = await db
    .from('conversations')
    .select('id, ai_paused_at, ai_autoreply_disabled')
    .eq('id', input.conversationId)
    .eq('account_id', input.accountId)
    .maybeSingle()

  if (!existing) {
    throw new Error('Conversa não encontrada nesta conta.')
  }

  const { error } = await db
    .from('conversations')
    .update({
      ai_paused_at: null,
      ai_pause_reason: null,
      ai_paused_by_user_id: null,
      ai_pause_source: null,
      ai_resumed_at: now,
      ai_resumed_by_user_id: input.actorUserId ?? null,
      ai_autoreply_disabled: false,
      updated_at: now,
    })
    .eq('id', input.conversationId)
    .eq('account_id', input.accountId)

  if (error) throw new Error(error.message)
  await recordAiEvent(db, input, 'resumed')

  return { changed: Boolean(existing.ai_paused_at || existing.ai_autoreply_disabled) }
}

/**
 * Called whenever a human sends a message. Best-effort: a failure here
 * must never block the human's outbound message.
 */
export async function pauseAiOnHumanSend(
  db: SupabaseClient,
  input: AiControlInput,
): Promise<void> {
  try {
    await pauseConversationAi(db, {
      ...input,
      source: input.source ?? 'agent_send',
      reason: input.reason ?? 'Atendente respondeu pelo Inbox',
    })
  } catch (err) {
    console.warn(
      '[ai-control] pause on human send failed:',
      err instanceof Error ? err.message : err,
    )
  }
}

export async function listConversationAiEvents(
  db: SupabaseClient,
  accountId: string,
  conversationId: string,
  limit = 50,
): Promise<
  Array<{
    id: string
    event_type: string
    source: string
    actor_user_id: string | null
    reason: string | null
    created_at: string
  }>
> {
  const { data, error } = await db
    .from('conversation_ai_events')
    .select('id, event_type, source, actor_user_id, reason, created_at')
    .eq('account_id', accountId)
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) return []
  return (data ?? []) as Array<{
    id: string
    event_type: string
    source: string
    actor_user_id: string | null
    reason: string | null
    created_at: string
  }>
}
