import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'

export async function GET() {
  try {
    const { supabase, accountId } = await requireRole('viewer')
    const { data, error } = await supabase.from('woomaps_projects').select('*').eq('account_id', accountId).order('updated_at', { ascending: false })
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ projects: data ?? [] })
  } catch (error) { return toErrorResponse(error) }
}

export async function POST(request: Request) {
  try {
    const { supabase, accountId, userId } = await requireRole('agent')
    const body = await request.json().catch(() => null) as { name?: string; product?: 'woopages' | 'woosites'; slug?: string } | null
    const name = body?.name?.trim()
    const slug = (body?.slug?.trim() || name?.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || '').slice(0, 80)
    if (!name || !slug) return NextResponse.json({ error: 'Nome e slug são obrigatórios.' }, { status: 400 })
    const { data, error } = await supabase.from('woomaps_projects').insert({ account_id: accountId, created_by: userId, name, slug, product: body?.product ?? 'woopages' }).select().single()
    if (error) return NextResponse.json({ error: error.message }, { status: 400 })
    return NextResponse.json({ project: data }, { status: 201 })
  } catch (error) { return toErrorResponse(error) }
}
