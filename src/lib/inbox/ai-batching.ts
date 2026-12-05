// ============================================================
// Durable inbound AI batching.
//
// The webhooks enqueue each eligible inbound message into a
// conversation-scoped batch row. A short debounce coalesces rapid
// consecutive messages into a single reply, while a hard max-wait cap
// prevents an indefinitely typing customer from blocking the bot.
//
// The database (migration 139) owns the atomicity:
//   * enqueue_ai_inbound_batch() serializes per conversation and appends
//     only unique message ids;
//   * claim_ai_inbound_batch() moves exactly one pending batch to
//     processing, so duplicate webhooks / concurrent workers cannot send
//     two replies for the same batch;
//   * cancel_pending_ai_batches() is called when a human steps in.
// ============================================================

import type { SupabaseClient } from '@supabase/supabase-js'

export const AI_BATCH_DEBOUNCE_MS =
  process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST)
    ? 0
    : Number(process.env.AI_BATCH_DEBOUNCE_MS ?? 8000)

export const AI_BATCH_MAX_WAIT_MS = Number(
  process.env.AI_BATCH_MAX_WAIT_MS ?? 20000,
)

export type AiBatchStatus =
  | 'pending'
  | 'processing'
  | 'sent'
  | 'cancelled'
  | 'failed'

export interface AiInboundBatch {
  id: string
  account_id: string
  conversation_id: string
  contact_id: string | null
  channel_id: string | null
  config_owner_user_id: string | null
  status: AiBatchStatus
  eligible_message_ids: string[]
  first_message_at: string
  last_message_at: string
  scheduled_for: string
  attempts: number
}

export interface EnqueueAiBatchArgs {
  accountId: string
  conversationId: string
  contactId: string
  channelId?: string | null
  configOwnerUserId: string
  inboundMessageId?: string | null
}

export interface EligibilityInput {
  fromMe?: boolean
  isGroup?: boolean
  allowGroups?: boolean
  senderType?: string | null
  contentType?: string | null
  text?: string | null
}

/**
 * Only customer-visible inbound content should trigger an AI reply.
 * Provider echoes, delivery/read receipts, groups (unless explicitly enabled),
 * reactions and empty payloads are ignored so duplicate or non-conversational
 * events never produce a reply.
 */
export function isEligibleInboundForAi(input: EligibilityInput): boolean {
  if (input.fromMe) return false
  if (input.isGroup && !input.allowGroups) return false
  if (input.senderType && input.senderType !== 'customer') return false
  const contentType = (input.contentType ?? 'text').toLowerCase()
  if (contentType === 'reaction' || contentType === 'system') return false
  if (contentType === 'audio') return true // transcript may arrive via metadata
  if (contentType !== 'text') return false
  return Boolean(input.text && input.text.trim())
}

/**
 * Merge message identifiers preserving order and dropping duplicates.
 * WAHA / Meta can replay the same provider event; the batch must never
 * list the same message twice.
 */
export function mergeEligibleMessageIds(
  existing: readonly string[],
  incoming?: string | null,
): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const id of [...existing, ...(incoming ? [incoming] : [])]) {
    const normalized = String(id ?? '').trim()
    if (!normalized || seen.has(normalized)) continue
    seen.add(normalized)
    out.push(normalized)
  }
  return out
}

/**
 * Given the current wall clock, the batch's first message and its last
 * message, compute when the batch should be processed. Pure helper used
 * by tests and by the in-process scheduler.
 */
export function computeBatchDueAt(args: {
  firstMessageAt: number
  lastMessageAt: number
  now: number
  debounceMs?: number
  maxWaitMs?: number
}): number {
  const debounce = Math.max(0, args.debounceMs ?? AI_BATCH_DEBOUNCE_MS)
  const maxWait = Math.max(0, args.maxWaitMs ?? AI_BATCH_MAX_WAIT_MS)
  return Math.min(args.now + debounce, args.firstMessageAt + maxWait)
}

function normalizeBatch(row: Record<string, unknown>): AiInboundBatch {
  const ids = Array.isArray(row.eligible_message_ids)
    ? (row.eligible_message_ids as unknown[]).map(String)
    : []
  return {
    id: String(row.id),
    account_id: String(row.account_id),
    conversation_id: String(row.conversation_id),
    contact_id: (row.contact_id as string | null) ?? null,
    channel_id: (row.channel_id as string | null) ?? null,
    config_owner_user_id:
      (row.config_owner_user_id as string | null) ?? null,
    status: String(row.status) as AiBatchStatus,
    eligible_message_ids: ids,
    first_message_at: String(row.first_message_at),
    last_message_at: String(row.last_message_at),
    scheduled_for: String(row.scheduled_for),
    attempts: Number(row.attempts ?? 0),
  }
}

/** Persist (or extend) the open batch for a conversation. */
export async function enqueueAiInboundBatch(
  db: SupabaseClient,
  args: EnqueueAiBatchArgs,
): Promise<string | null> {
  const { data, error } = await db.rpc('enqueue_ai_inbound_batch', {
    p_account_id: args.accountId,
    p_conversation_id: args.conversationId,
    p_contact_id: args.contactId,
    p_channel_id: args.channelId ?? null,
    p_config_owner_user_id: args.configOwnerUserId,
    p_message_id: args.inboundMessageId ?? null,
    p_debounce_ms: AI_BATCH_DEBOUNCE_MS,
    p_max_wait_ms: AI_BATCH_MAX_WAIT_MS,
  })

  if (error) {
    console.warn('[ai-batching] enqueue failed:', error.message)
    return null
  }
  return typeof data === 'string' ? data : null
}

/** Atomically claim a due batch. Returns true when this worker owns it. */
export async function claimAiInboundBatch(
  db: SupabaseClient,
  batchId: string,
): Promise<boolean> {
  const { data, error } = await db.rpc('claim_ai_inbound_batch', {
    p_batch_id: batchId,
  })
  if (error) {
    console.warn('[ai-batching] claim failed:', error.message)
    return false
  }
  return data === true
}

/** Cancel pending/processing batches when a human takes over. */
export async function cancelPendingAiBatches(
  db: SupabaseClient,
  conversationId: string,
  reason = 'human_reply',
): Promise<number> {
  const { data, error } = await db.rpc('cancel_pending_ai_batches', {
    p_conversation_id: conversationId,
    p_reason: reason,
  })
  if (error) {
    console.warn('[ai-batching] cancel failed:', error.message)
    return 0
  }
  return Number(data ?? 0)
}

export async function getAiInboundBatch(
  db: SupabaseClient,
  batchId: string,
): Promise<AiInboundBatch | null> {
  const { data, error } = await db
    .from('ai_inbound_batches')
    .select('*')
    .eq('id', batchId)
    .maybeSingle()
  if (error || !data) return null
  return normalizeBatch(data as Record<string, unknown>)
}

/**
 * The batch is still safe to send only while it is processing. A human
 * reply cancels it (status becomes `cancelled`), which must abort an
 * in-flight generation before it sends.
 */
export async function isAiBatchActive(
  db: SupabaseClient,
  batchId: string,
): Promise<boolean> {
  const batch = await getAiInboundBatch(db, batchId)
  return batch?.status === 'processing'
}

export async function finishAiInboundBatch(
  db: SupabaseClient,
  batchId: string,
  outcome: {
    status: 'sent' | 'cancelled' | 'failed'
    responseMessageId?: string | null
    error?: string | null
  },
): Promise<void> {
  const patch: Record<string, unknown> = {
    status: outcome.status,
    updated_at: new Date().toISOString(),
  }
  if (outcome.responseMessageId) {
    patch.response_message_id = outcome.responseMessageId
  }
  if (outcome.error) patch.last_error = outcome.error.slice(0, 1000)

  const { error } = await db
    .from('ai_inbound_batches')
    .update(patch)
    .eq('id', batchId)
    .in('status', ['processing', 'pending'])
  if (error) {
    console.warn('[ai-batching] finish failed:', error.message)
  }
}

/** Batches whose debounce window has elapsed and are ready for a worker. */
export async function listDueAiInboundBatches(
  db: SupabaseClient,
  limit = 25,
): Promise<AiInboundBatch[]> {
  const { data, error } = await db
    .from('ai_inbound_batches')
    .select('*')
    .eq('status', 'pending')
    .lte('scheduled_for', new Date().toISOString())
    .order('scheduled_for', { ascending: true })
    .limit(limit)
  if (error) {
    console.warn('[ai-batching] list due failed:', error.message)
    return []
  }
  return (data ?? []).map((row) =>
    normalizeBatch(row as Record<string, unknown>),
  )
}
