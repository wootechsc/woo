import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'

export async function GET() {
  try {
    const { supabase, accountId } = await requireRole('viewer')
    const { data, error } = await supabase.from('woomaps_pages').select('*, woomaps_projects(name, product)').eq('account_id', accountId).order('updated_at', { ascending: false })
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ pages: data ?? [] })
  } catch (error) { return toErrorResponse(error) }
}

export async function POST(request: Request) {
  try {
    const { supabase, accountId } = await requireRole('agent')
    const body = await request.json().catch(() => null) as { project_id?: string; title?: string; slug?: string; description?: string } | null
    if (!body?.project_id || !body.title?.trim() || !body.slug?.trim()) return NextResponse.json({ error: 'Projeto, título e slug são obrigatórios.' }, { status: 400 })
    const { data, error } = await supabase.from('woomaps_pages').insert({ account_id: accountId, project_id: body.project_id, title: body.title.trim(), slug: body.slug.trim(), description: body.description?.trim() || null, content: { blocks: [{ type: 'hero', title: body.title.trim(), subtitle: body.description?.trim() ?? '' }, { type: 'lead_form', fields: ['name', 'phone', 'email', 'message'] }] } }).select().single()
    if (error) return NextResponse.json({ error: error.message }, { status: 400 })
    return NextResponse.json({ page: data }, { status: 201 })
  } catch (error) { return toErrorResponse(error) }
}
