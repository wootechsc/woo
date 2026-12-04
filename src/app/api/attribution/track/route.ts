import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/flows/admin-client'
import {
  normalizeAttribution,
  recordAttributionTouch,
  resolveAttributionLink,
} from '@/lib/attribution'

interface TrackBody {
  token?: string
  contactId?: string
  conversationId?: string
  utm_source?: string
  utm_medium?: string
  utm_campaign?: string
  utm_content?: string
  utm_term?: string
  clickId?: string
  adId?: string
  adsetId?: string
  campaignId?: string
  referrer?: string
  landingUrl?: string
}

function isHttpUrl(value: string | null | undefined): boolean {
  if (!value) return false
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

async function capture(
  request: Request,
  params: URLSearchParams,
): Promise<
  | { ok: true; touchId: string | null; targetUrl: string | null }
  | { ok: false; status: number; error: string }
> {
  const token = params.get('token') || ''
  if (!token) {
    return { ok: false, status: 400, error: 'Informe o token do link.' }
  }

  const db = supabaseAdmin()
  const link = await resolveAttributionLink(db, token)
  if (!link) {
    return { ok: false, status: 404, error: 'Link não encontrado ou inativo.' }
  }

  const body =
    request.method === 'POST'
      ? ((await request.json().catch(() => ({}))) as TrackBody)
      : {}

  const merged = normalizeAttribution({
    source: params.get('utm_source') || body.utm_source || link.default_source,
    medium: params.get('utm_medium') || body.utm_medium || link.default_medium,
    campaign:
      params.get('utm_campaign') || body.utm_campaign || link.default_campaign,
    content:
      params.get('utm_content') || body.utm_content || link.default_content,
    term: params.get('utm_term') || body.utm_term || link.default_term,
    clickId: params.get('clickId') || body.clickId,
    adId: params.get('adId') || body.adId,
    adsetId: params.get('adsetId') || body.adsetId,
    campaignId: params.get('campaignId') || body.campaignId,
    referrer: params.get('referrer') || body.referrer,
    landingUrl: params.get('landingUrl') || body.landingUrl,
  })

  // Only accept a contact/conversation that belongs to the link's account.
  let contactId: string | null = null
  let conversationId: string | null = null
  if (body.contactId) {
    const { data: contact } = await db
      .from('contacts')
      .select('id')
      .eq('id', body.contactId)
      .eq('account_id', link.account_id)
      .maybeSingle()
    contactId = contact?.id ?? null
  }
  if (body.conversationId) {
    const { data: conv } = await db
      .from('conversations')
      .select('id')
      .eq('id', body.conversationId)
      .eq('account_id', link.account_id)
      .maybeSingle()
    conversationId = conv?.id ?? null
  }

  const touchId = await recordAttributionTouch(db, {
    accountId: link.account_id,
    contactId,
    conversationId,
    linkId: link.id,
    provider: 'tracked_link',
    attribution: merged,
    metadata: { token, userAgent: request.headers.get('user-agent') },
  })

  return {
    ok: true,
    touchId,
    targetUrl: isHttpUrl(link.target_url) ? link.target_url : null,
  }
}

export async function POST(request: Request) {
  const result = await capture(request, new URL(request.url).searchParams)
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status })
  }
  return NextResponse.json({ success: true, touchId: result.touchId })
}

export async function GET(request: Request) {
  const url = new URL(request.url)
  const result = await capture(request, url.searchParams)
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status })
  }
  if (result.targetUrl) {
    return NextResponse.redirect(result.targetUrl)
  }
  return NextResponse.json({ success: true, touchId: result.touchId })
}
