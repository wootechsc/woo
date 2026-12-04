import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { getAttributionReport } from '@/lib/attribution'

function defaultRange(): { from: string; to: string } {
  const to = new Date()
  const from = new Date(to.getTime() - 30 * 24 * 60 * 60 * 1000)
  return { from: from.toISOString(), to: to.toISOString() }
}

export async function GET(request: Request) {
  try {
    const ctx = await requireRole('viewer')
    const url = new URL(request.url)
    const fallback = defaultRange()
    const from = url.searchParams.get('from') || fallback.from
    const to = url.searchParams.get('to') || fallback.to

    const rows = await getAttributionReport(ctx.supabase, {
      accountId: ctx.accountId,
      from,
      to,
      campaign: url.searchParams.get('campaign'),
      source: url.searchParams.get('source'),
      content: url.searchParams.get('content'),
    })

    const totals = rows.reduce(
      (acc, row) => ({
        contacts: acc.contacts + row.contacts,
        conversations: acc.conversations + row.conversations,
        deals_won: acc.deals_won + row.deals_won,
        paid_sales: acc.paid_sales + row.paid_sales,
        revenue_cents: acc.revenue_cents + row.revenue_cents,
      }),
      {
        contacts: 0,
        conversations: 0,
        deals_won: 0,
        paid_sales: 0,
        revenue_cents: 0,
      },
    )

    return NextResponse.json({
      from,
      to,
      date_basis: {
        contacts: 'attribution_touches.touched_at',
        deals_won: 'deals.attributed_at (fallback updated_at)',
        revenue: 'attribution_revenue.occurred_at',
      },
      totals,
      rows,
      // ROAS is only meaningful when compatible ad-spend data exists;
      // Woo does not import spend in this delivery.
      roas: null,
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}
