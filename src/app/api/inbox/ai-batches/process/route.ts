import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/flows/admin-client'
import { listDueAiInboundBatches } from '@/lib/inbox/ai-batching'
import { processAiInboundBatch } from '@/lib/ai/auto-reply'

const MAX_BATCHES_PER_RUN = 25

function authorized(request: Request): boolean {
  const expected =
    process.env.INBOX_AI_WORKER_SECRET || process.env.CRON_SECRET
  if (!expected) return process.env.NODE_ENV !== 'production'
  const header =
    request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ||
    request.headers.get('x-worker-secret')
  return header === expected
}

/**
 * Durable AI batch worker. Invoke from a cron / scheduled job in
 * production so batches progress even if the process that received the
 * webhook is restarted. Safe to run concurrently: each batch is claimed
 * atomically.
 */
export async function POST(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const db = supabaseAdmin()
  const due = await listDueAiInboundBatches(db, MAX_BATCHES_PER_RUN)
  const results: Array<{ id: string; outcome: string }> = []

  for (const batch of due) {
    const outcome = await processAiInboundBatch(batch.id)
    results.push({ id: batch.id, outcome })
  }

  return NextResponse.json({
    ok: true,
    due: due.length,
    processed: results.filter((r) =>
      ['sent', 'handoff', 'cancelled', 'failed'].includes(r.outcome),
    ).length,
    results,
  })
}
