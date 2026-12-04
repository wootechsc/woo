import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params
    const ctx = await requireRole('viewer')
    const { data: order, error } = await ctx.supabase
      .from('orders')
      .select('*')
      .eq('id', id)
      .eq('account_id', ctx.accountId)
      .maybeSingle()
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    if (!order) {
      return NextResponse.json({ error: 'Pedido não encontrado.' }, { status: 404 })
    }
    const { data: items } = await ctx.supabase
      .from('order_items')
      .select('*')
      .eq('order_id', id)
      .order('position', { ascending: true })
    return NextResponse.json({ order, items: items ?? [] })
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
    const body = (await request.json().catch(() => ({}))) as {
      status?: 'cancelled'
    }
    if (body.status !== 'cancelled') {
      return NextResponse.json(
        { error: 'Apenas cancelamento é permitido por esta rota.' },
        { status: 400 },
      )
    }

    const { data: order } = await ctx.supabase
      .from('orders')
      .select('id, status')
      .eq('id', id)
      .eq('account_id', ctx.accountId)
      .maybeSingle()
    if (!order) {
      return NextResponse.json({ error: 'Pedido não encontrado.' }, { status: 404 })
    }
    if (order.status === 'paid') {
      return NextResponse.json(
        { error: 'Pedido pago não pode ser cancelado.' },
        { status: 409 },
      )
    }

    const { data, error } = await ctx.supabase
      .from('orders')
      .update({ status: 'cancelled' })
      .eq('id', id)
      .eq('account_id', ctx.accountId)
      .select('*')
      .single()
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    return NextResponse.json({ order: data })
  } catch (err) {
    return toErrorResponse(err)
  }
}
