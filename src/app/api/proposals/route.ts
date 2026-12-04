import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import {
  assertOwnedReferences,
  computeTotals,
  newProposalToken,
  resolveProposalItems,
  type ProposalItemInput,
} from '@/lib/commerce'

interface ProposalBody {
  title?: string
  notes?: string
  contactId?: string | null
  conversationId?: string | null
  dealId?: string | null
  discountCents?: number
  validUntil?: string | null
  items?: ProposalItemInput[]
}

export async function GET(request: Request) {
  try {
    const ctx = await requireRole('viewer')
    const url = new URL(request.url)
    const status = url.searchParams.get('status')
    const contactId = url.searchParams.get('contactId')

    let query = ctx.supabase
      .from('proposals')
      .select('*, proposal_items(count)')
      .eq('account_id', ctx.accountId)
      .order('created_at', { ascending: false })
      .limit(200)
    if (status) query = query.eq('status', status)
    if (contactId) query = query.eq('contact_id', contactId)

    const { data, error } = await query
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    return NextResponse.json({ proposals: data ?? [] })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('agent')
    const body = (await request.json().catch(() => ({}))) as ProposalBody
    const title = body.title?.trim()
    if (!title) {
      return NextResponse.json({ error: 'Título é obrigatório.' }, { status: 400 })
    }

    await assertOwnedReferences(ctx.supabase, ctx.accountId, {
      contactId: body.contactId,
      conversationId: body.conversationId,
      dealId: body.dealId,
    })

    const items = await resolveProposalItems(
      ctx.supabase,
      ctx.accountId,
      body.items ?? [],
    )
    const totals = computeTotals(
      items.map((item) => ({
        quantity: item.quantity,
        unitPriceCents: item.unit_price_cents,
      })),
      body.discountCents ?? 0,
    )

    const { data: proposal, error } = await ctx.supabase
      .from('proposals')
      .insert({
        account_id: ctx.accountId,
        contact_id: body.contactId ?? null,
        conversation_id: body.conversationId ?? null,
        deal_id: body.dealId ?? null,
        title,
        notes: body.notes?.trim() || null,
        status: 'draft',
        public_token: newProposalToken(),
        subtotal_cents: totals.subtotalCents,
        discount_cents: totals.discountCents,
        total_cents: totals.totalCents,
        valid_until: body.validUntil ?? null,
        created_by_user_id: ctx.userId,
      })
      .select('*')
      .single()
    if (error || !proposal) {
      return NextResponse.json(
        { error: error?.message ?? 'Falha ao criar proposta.' },
        { status: 400 },
      )
    }

    const { error: itemsError } = await ctx.supabase
      .from('proposal_items')
      .insert(items.map((item) => ({ ...item, proposal_id: proposal.id })))
    if (itemsError) {
      await ctx.supabase.from('proposals').delete().eq('id', proposal.id)
      return NextResponse.json({ error: itemsError.message }, { status: 400 })
    }

    return NextResponse.json({ proposal }, { status: 201 })
  } catch (err) {
    if (err instanceof Error && err.message) {
      return NextResponse.json({ error: err.message }, { status: 400 })
    }
    return toErrorResponse(err)
  }
}
