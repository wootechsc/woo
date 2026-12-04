import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import {
  listConversationAiEvents,
  pauseConversationAi,
  resumeConversationAi,
  type AiPauseSource,
} from '@/lib/inbox/ai-control'

const ALLOWED_SOURCES: AiPauseSource[] = [
  'inbox',
  'phone',
  'automation',
  'handoff',
  'agent_send',
]

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params
    const ctx = await requireRole('viewer')
    const events = await listConversationAiEvents(
      ctx.supabase,
      ctx.accountId,
      id,
    )
    return NextResponse.json({ events })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params
    const ctx = await requireRole('agent')
    const body = (await request.json().catch(() => ({}))) as {
      action?: 'pause' | 'resume'
      reason?: string | null
      source?: string
    }

    if (body.action !== 'pause' && body.action !== 'resume') {
      return NextResponse.json(
        { error: 'Informe action "pause" ou "resume".' },
        { status: 400 },
      )
    }

    const source = ALLOWED_SOURCES.includes(body.source as AiPauseSource)
      ? (body.source as AiPauseSource)
      : 'inbox'

    if (body.action === 'pause') {
      const result = await pauseConversationAi(ctx.supabase, {
        accountId: ctx.accountId,
        conversationId: id,
        actorUserId: ctx.userId,
        source,
        reason: body.reason ?? null,
      })
      return NextResponse.json({ success: true, action: 'pause', ...result })
    }

    const result = await resumeConversationAi(ctx.supabase, {
      accountId: ctx.accountId,
      conversationId: id,
      actorUserId: ctx.userId,
      source,
      reason: body.reason ?? null,
    })
    return NextResponse.json({ success: true, action: 'resume', ...result })
  } catch (err) {
    return toErrorResponse(err)
  }
}
