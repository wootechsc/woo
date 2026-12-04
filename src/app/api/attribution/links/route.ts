import { randomBytes } from 'node:crypto'
import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { normalizeAttribution } from '@/lib/attribution'

export async function GET() {
  try {
    const ctx = await requireRole('viewer')
    const { data, error } = await ctx.supabase
      .from('attribution_links')
      .select('*')
      .eq('account_id', ctx.accountId)
      .order('created_at', { ascending: false })
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    return NextResponse.json({ links: data ?? [] })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('admin')
    const body = (await request.json().catch(() => ({}))) as {
      label?: string
      targetUrl?: string
      utm_source?: string
      utm_medium?: string
      utm_campaign?: string
      utm_content?: string
      utm_term?: string
    }

    const normalized = normalizeAttribution({
      source: body.utm_source,
      medium: body.utm_medium,
      campaign: body.utm_campaign,
      content: body.utm_content,
      term: body.utm_term,
    })

    const { data, error } = await ctx.supabase
      .from('attribution_links')
      .insert({
        account_id: ctx.accountId,
        token: randomBytes(18).toString('base64url'),
        label: body.label?.trim() || null,
        target_url: body.targetUrl?.trim() || null,
        default_source: normalized.source,
        default_medium: normalized.medium,
        default_campaign: normalized.campaign,
        default_content: normalized.content,
        default_term: normalized.term,
        created_by_user_id: ctx.userId,
      })
      .select('*')
      .single()

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    return NextResponse.json({ link: data }, { status: 201 })
  } catch (err) {
    return toErrorResponse(err)
  }
}
