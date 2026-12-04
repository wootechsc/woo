import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import {
  assertOwnedReferences,
  computeTotals,
  resolveProposalItems,
  type ProposalItemInput,
} from '@/lib/commerce'

interface ProposalPatch {
  title?: string
  notes?: string | null
  contactId?: string | null
  dealId?: string | null
  conversationId?: string | null
  discountCents?: number
  validUntil?: string | null
  items?: ProposalItemInput[]
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params
    const ctx = await requireRole('viewer')
    const { data: proposal, error } = await ctx.supabase
      .from('proposals')
      .select('*')
      .eq('id', id)
      .eq('account_id', ctx.accountId)
      .maybeSingle()
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    if (!proposal) {
      return NextResponse.json({ error: 'Proposta não encontrada.' }, { status: 404 })
    }
    const { data: items } = await ctx.supabase
      .from('proposal_items')
      .select('*')
      .eq('proposal_id', id)
      .order('position', { ascending: true })
    return NextResponse.json({ proposal, items: items ?? [] })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params
    const ctx = await requireRole('agent')
    const body = (await request.json().catch(() => ({}))) as ProposalPatch

    const { data: current } = await ctx.supabase
      .from('proposals')
      .select('*')
      .eq('id', id)
      .eq('account_id', ctx.accountId)
      .maybeSingle()
    if (!current) {
      return NextResponse.json({ error: 'Proposta não encontrada.' }, { status: 404 })
    }
    if (current.status === 'accepted') {
      return NextResponse.json(
        { error: 'Proposta aceita não pode ser editada.' },
        { status: 409 },
      )
    }

    await assertOwnedReferences(ctx.supabase, ctx.accountId, {
      contactId: body.contactId,
      conversationId: body.conversationId,
      dealId: body.dealId,
    })

    const patch: Record<string, unknown> = {}
    if (body.title !== undefined) {
      const title = body.title.trim()
      if (!title) {
        return NextResponse.json({ error: 'Título é obrigatório.' }, { status: 400 })
      }
      patch.title = title
    }
    if (body.notes !== undefined) patch.notes = body.notes?.trim() || null
    if (body.contactId !== undefined) patch.contact_id = body.contactId
    if (body.dealId !== undefined) patch.deal_id = body.dealId
    if (body.conversationId !== undefined) {
      patch.conversation_id = body.conversationId
    }
    if (body.validUntil !== undefined) patch.valid_until = body.validUntil

    if (body.items !== undefined) {
      const items = await resolveProposalItems(
        ctx.supabase,
        ctx.accountId,
        body.items,
      )
      const totals = computeTotals(
        items.map((item) => ({
          quantity: item.quantity,
          unitPriceCents: item.unit_price_cents,
        })),
        body.discountCents ?? Number(current.discount_cents ?? 0),
      )
      patch.subtotal_cents = totals.subtotalCents
      patch.discount_cents = totals.discountCents
      patch.total_cents = totals.totalCents

      await ctx.supabase.from('proposal_items').delete().eq('proposal_id', id)
      const { error: itemsError } = await ctx.supabase
        .from('proposal_items')
        .insert(items.map((item) => ({ ...item, proposal_id: id })))
      if (itemsError) {
        return NextResponse.json({ error: itemsError.message }, { status: 400 })
      }
    } else if (body.discountCents !== undefined) {
      const subtotal = Number(current.subtotal_cents ?? 0)
      const totals = computeTotals(
        [{ quantity: 1, unitPriceCents: subtotal }],
        body.discountCents,
      )
      patch.discount_cents = totals.discountCents
      patch.total_cents = totals.totalCents
    }

    const { data, error } = await ctx.supabase
      .from('proposals')
      .update(patch)
      .eq('id', id)
      .eq('account_id', ctx.accountId)
      .select('*')
      .single()
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    return NextResponse.json({ proposal: data })
  } catch (err) {
    if (err instanceof Error && err.message) {
      return NextResponse.json({ error: err.message }, { status: 400 })
    }
    return toErrorResponse(err)
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params
    const ctx = await requireRole('agent')
    const { data: current } = await ctx.supabase
      .from('proposals')
      .select('id, status')
      .eq('id', id)
      .eq('account_id', ctx.accountId)
      .maybeSingle()
    if (!current) {
      return NextResponse.json({ error: 'Proposta não encontrada.' }, { status: 404 })
    }
    if (current.status === 'accepted') {
      return NextResponse.json(
        { error: 'Proposta aceita não pode ser removida.' },
        { status: 409 },
      )
    }
    const { error } = await ctx.supabase
      .from('proposals')
      .delete()
      .eq('id', id)
      .eq('account_id', ctx.accountId)
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    return NextResponse.json({ success: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}
