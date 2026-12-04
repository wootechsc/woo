import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { getContactAttribution } from '@/lib/attribution'

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params
    const ctx = await requireRole('viewer')

    const { data: contact } = await ctx.supabase
      .from('contacts')
      .select('id')
      .eq('id', id)
      .eq('account_id', ctx.accountId)
      .maybeSingle()
    if (!contact) {
      return NextResponse.json(
        { error: 'Contato não encontrado nesta conta.' },
        { status: 404 },
      )
    }

    const attribution = await getContactAttribution(
      ctx.supabase,
      ctx.accountId,
      id,
    )
    return NextResponse.json({ attribution })
  } catch (err) {
    return toErrorResponse(err)
  }
}
