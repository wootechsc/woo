import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import {
  assertOwnedReferences,
  computeTotals,
  resolveProposalItems,
  type ProposalItemInput,
} from '@/lib/commerce'

interface OrderBody {
  contactId?: string | null
  conversationId?: string | null
  dealId?: string | null
  proposalId?: string | null
  discountCents?: number
  items?: ProposalItemInput[]
}

export async function GET(request: Request) {
  try {
    const ctx = await requireRole('viewer')
    const url = new URL(request.url)
    const status = url.searchParams.get('status')

    let query = ctx.supabase
      .from('orders')
      .select('*, order_items(count)')
      .eq('account_id', ctx.accountId)
      .order('created_at', { ascending: false })
      .limit(200)
    if (status) query = query.eq('status', status)

    const { data, error } = await query
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    return NextResponse.json({ orders: data ?? [] })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('agent')
    const body = (await request.json().catch(() => ({}))) as OrderBody

    await assertOwnedReferences(ctx.supabase, ctx.accountId, {
      contactId: body.contactId,
      conversationId: body.conversationId,
      dealId: body.dealId,
      proposalId: body.proposalId,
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

    const { data: order, error } = await ctx.supabase
      .from('orders')
      .insert({
        account_id: ctx.accountId,
        proposal_id: body.proposalId ?? null,
        contact_id: body.contactId ?? null,
        conversation_id: body.conversationId ?? null,
        deal_id: body.dealId ?? null,
        status: 'pending',
        subtotal_cents: totals.subtotalCents,
        discount_cents: totals.discountCents,
        total_cents: totals.totalCents,
        metadata: { source: 'manual' },
      })
      .select('*')
      .single()
    if (error || !order) {
      return NextResponse.json(
        { error: error?.message ?? 'Falha ao criar pedido.' },
        { status: 400 },
      )
    }

    const { error: itemsError } = await ctx.supabase
      .from('order_items')
      .insert(items.map((item) => ({ ...item, order_id: order.id })))
    if (itemsError) {
      await ctx.supabase.from('orders').delete().eq('id', order.id)
      return NextResponse.json({ error: itemsError.message }, { status: 400 })
    }

    return NextResponse.json({ order }, { status: 201 })
  } catch (err) {
    if (err instanceof Error && err.message) {
      return NextResponse.json({ error: err.message }, { status: 400 })
    }
    return toErrorResponse(err)
  }
}
