import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import {
  discardFollowupDraft,
  markFollowupDraftSent,
  updateFollowupDraftText,
} from '@/lib/cadences/followup-draft'

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params
    const ctx = await requireRole('agent')
    const body = (await request.json().catch(() => ({}))) as {
      action?: 'update' | 'send' | 'discard'
      text?: string
      messageId?: string | null
    }

    if (body.action === 'update') {
      if (typeof body.text !== 'string') {
        return NextResponse.json(
          { error: 'Informe o texto do rascunho.' },
          { status: 400 },
        )
      }
      const draft = await updateFollowupDraftText(ctx.supabase, {
        accountId: ctx.accountId,
        draftId: id,
        text: body.text,
      })
      return NextResponse.json({ draft })
    }

    if (body.action === 'send') {
      const draft = await markFollowupDraftSent(ctx.supabase, {
        accountId: ctx.accountId,
        draftId: id,
        messageId: body.messageId ?? null,
      })
      return NextResponse.json({ draft })
    }

    if (body.action === 'discard') {
      const draft = await discardFollowupDraft(ctx.supabase, {
        accountId: ctx.accountId,
        draftId: id,
      })
      return NextResponse.json({ draft })
    }

    return NextResponse.json(
      { error: 'Informe action "update", "send" ou "discard".' },
      { status: 400 },
    )
  } catch (err) {
    if (err instanceof Error && /não encontrad/i.test(err.message)) {
      return NextResponse.json({ error: err.message }, { status: 404 })
    }
    return toErrorResponse(err)
  }
}
