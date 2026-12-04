import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params
    const ctx = await requireRole('agent')
    const origin = new URL(request.url).origin

    const { data: proposal } = await ctx.supabase
      .from('proposals')
      .select('*')
      .eq('id', id)
      .eq('account_id', ctx.accountId)
      .maybeSingle()
    if (!proposal) {
      return NextResponse.json({ error: 'Proposta não encontrada.' }, { status: 404 })
    }
    if (proposal.status === 'accepted') {
      return NextResponse.json(
        { error: 'Proposta já aceita.' },
        { status: 409 },
      )
    }

    const { data, error } = await ctx.supabase
      .from('proposals')
      .update({
        status: 'sent',
        sent_at: proposal.sent_at ?? new Date().toISOString(),
      })
      .eq('id', id)
      .eq('account_id', ctx.accountId)
      .select('*')
      .single()
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    return NextResponse.json({
      proposal: data,
      publicUrl: `${origin}/p/${data.public_token}`,
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}
