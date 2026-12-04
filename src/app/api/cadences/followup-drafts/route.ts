import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { createFollowupDraft } from '@/lib/cadences/followup-draft'

export async function GET(request: Request) {
  try {
    const ctx = await requireRole('viewer')
    const url = new URL(request.url)
    const conversationId = url.searchParams.get('conversationId')

    let query = ctx.supabase
      .from('cadence_followup_drafts')
      .select('*')
      .eq('account_id', ctx.accountId)
      .eq('status', 'draft')
      .order('created_at', { ascending: false })
      .limit(50)

    if (conversationId) {
      query = query.eq('conversation_id', conversationId)
    }

    const { data, error } = await query
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    return NextResponse.json({ drafts: data ?? [] })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('agent')
    const body = (await request.json().catch(() => ({}))) as {
      enrollmentId?: string
      conversationId?: string | null
      useAi?: boolean
    }

    if (!body.enrollmentId) {
      return NextResponse.json(
        { error: 'Informe enrollmentId.' },
        { status: 400 },
      )
    }

    const draft = await createFollowupDraft(ctx.supabase, {
      accountId: ctx.accountId,
      enrollmentId: body.enrollmentId,
      userId: ctx.userId,
      conversationId: body.conversationId ?? null,
      useAi: body.useAi === true,
    })

    return NextResponse.json({ draft }, { status: 201 })
  } catch (err) {
    if (err instanceof Error && /não encontrad/i.test(err.message)) {
      return NextResponse.json({ error: err.message }, { status: 404 })
    }
    return toErrorResponse(err)
  }
}
