// ============================================================
// Campaign attribution: origin -> contact -> conversation -> deal ->
// paid revenue.
//
// Touches are immutable inserts. Deal attribution is snapshotted on
// close so a later click never rewrites the historical sale.
// ============================================================

import type { SupabaseClient } from '@supabase/supabase-js'

export const MAX_UTM_LENGTH = 200
export const MAX_ID_LENGTH = 500
export const UNIDENTIFIED = 'Não identificada'

export interface RawAttributionInput {
  source?: string | null
  medium?: string | null
  campaign?: string | null
  content?: string | null
  term?: string | null
  clickId?: string | null
  adId?: string | null
  adsetId?: string | null
  campaignId?: string | null
  referrer?: string | null
  landingUrl?: string | null
}

export interface NormalizedAttribution {
  source: string | null
  medium: string | null
  campaign: string | null
  content: string | null
  term: string | null
  clickId: string | null
  adId: string | null
  adsetId: string | null
  campaignId: string | null
  referrer: string | null
  landingUrl: string | null
}

function clean(value: unknown, max: number, lowercase = true): string | null {
  if (typeof value !== 'string') return null
  const collapsed = value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim()
  if (!collapsed) return null
  const sliced = collapsed.slice(0, max)
  return lowercase ? sliced.toLowerCase() : sliced
}

/**
 * Normalize UTM/campaign inputs. Source, medium and campaign are
 * lowercased for stable grouping; content/term keep their case (creative
 * names are often meaningful) but are trimmed and length-capped.
 */
export function normalizeAttribution(
  raw: RawAttributionInput,
): NormalizedAttribution {
  return {
    source: clean(raw.source, MAX_UTM_LENGTH),
    medium: clean(raw.medium, MAX_UTM_LENGTH),
    campaign: clean(raw.campaign, MAX_UTM_LENGTH),
    content: clean(raw.content, MAX_UTM_LENGTH, false),
    term: clean(raw.term, MAX_UTM_LENGTH, false),
    clickId: clean(raw.clickId, MAX_ID_LENGTH, false),
    adId: clean(raw.adId, MAX_ID_LENGTH, false),
    adsetId: clean(raw.adsetId, MAX_ID_LENGTH, false),
    campaignId: clean(raw.campaignId, MAX_ID_LENGTH, false),
    referrer: clean(raw.referrer, MAX_ID_LENGTH, false),
    landingUrl: clean(raw.landingUrl, MAX_ID_LENGTH, false),
  }
}

/** Extract UTM params from a URL's query string. */
export function attributionFromUrl(url: string): NormalizedAttribution {
  try {
    const parsed = new URL(url)
    const q = parsed.searchParams
    return normalizeAttribution({
      source: q.get('utm_source'),
      medium: q.get('utm_medium'),
      campaign: q.get('utm_campaign'),
      content: q.get('utm_content'),
      term: q.get('utm_term'),
      clickId: q.get('fbclid') || q.get('gclid') || q.get('ctwa_clid'),
      adId: q.get('ad_id') || q.get('hsa_ad'),
      campaignId: q.get('campaign_id') || q.get('hsa_cam'),
      referrer: q.get('referrer'),
      landingUrl: parsed.toString(),
    })
  } catch {
    return normalizeAttribution({ landingUrl: url })
  }
}

export interface RecordTouchInput {
  accountId: string
  contactId?: string | null
  conversationId?: string | null
  dealId?: string | null
  linkId?: string | null
  provider?: string
  attribution: NormalizedAttribution
  metadata?: Record<string, unknown>
  touchedAt?: string
}

export async function recordAttributionTouch(
  db: SupabaseClient,
  input: RecordTouchInput,
): Promise<string | null> {
  const a = input.attribution
  const { data, error } = await db
    .from('attribution_touches')
    .insert({
      account_id: input.accountId,
      contact_id: input.contactId ?? null,
      conversation_id: input.conversationId ?? null,
      deal_id: input.dealId ?? null,
      link_id: input.linkId ?? null,
      provider: input.provider ?? 'woo',
      source: a.source,
      medium: a.medium,
      campaign: a.campaign,
      content: a.content,
      term: a.term,
      click_id: a.clickId,
      ad_id: a.adId,
      adset_id: a.adsetId,
      campaign_id: a.campaignId,
      referrer: a.referrer,
      landing_url: a.landingUrl,
      metadata: input.metadata ?? {},
      identified: Boolean(input.contactId),
      touched_at: input.touchedAt ?? new Date().toISOString(),
    })
    .select('id')
    .maybeSingle()
  if (error) {
    console.warn('[attribution] touch insert failed:', error.message)
    return null
  }
  return data?.id ?? null
}

export interface AttributionLinkRecord {
  id: string
  account_id: string
  token: string
  label: string | null
  target_url: string | null
  default_source: string | null
  default_medium: string | null
  default_campaign: string | null
  default_content: string | null
  default_term: string | null
}

export async function resolveAttributionLink(
  db: SupabaseClient,
  token: string,
): Promise<AttributionLinkRecord | null> {
  const { data, error } = await db
    .from('attribution_links')
    .select('*')
    .eq('token', token)
    .eq('is_active', true)
    .maybeSingle()
  if (error || !data) return null
  return data as AttributionLinkRecord
}

export async function linkTouchesToContact(
  db: SupabaseClient,
  input: {
    accountId: string
    contactId: string
    conversationId?: string | null
    clickId?: string | null
  },
): Promise<number> {
  const { data, error } = await db.rpc('link_attribution_touches', {
    p_account_id: input.accountId,
    p_contact_id: input.contactId,
    p_conversation_id: input.conversationId ?? null,
    p_click_id: input.clickId ?? null,
  })
  if (error) return 0
  return Number(data ?? 0)
}

export interface TouchSummary {
  first: Record<string, unknown> | null
  last: Record<string, unknown> | null
  touches: Array<Record<string, unknown>>
}

export async function getContactAttribution(
  db: SupabaseClient,
  accountId: string,
  contactId: string,
  limit = 50,
): Promise<TouchSummary> {
  const { data } = await db
    .from('attribution_touches')
    .select('*')
    .eq('account_id', accountId)
    .eq('contact_id', contactId)
    .order('touched_at', { ascending: false })
    .limit(limit)
  const touches = (data ?? []) as Array<Record<string, unknown>>
  return {
    first: touches.length > 0 ? touches[touches.length - 1] : null,
    last: touches.length > 0 ? touches[0] : null,
    touches,
  }
}

/**
 * Freeze the attribution used by a deal when it is won. Idempotent: once
 * `attributed_at` is set, later calls do not overwrite it.
 */
export async function snapshotDealAttribution(
  db: SupabaseClient,
  accountId: string,
  dealId: string,
): Promise<boolean> {
  const { data: deal } = await db
    .from('deals')
    .select('id, contact_id, attributed_at')
    .eq('id', dealId)
    .eq('account_id', accountId)
    .maybeSingle()
  if (!deal || deal.attributed_at || !deal.contact_id) return false

  const { data: touches } = await db
    .from('attribution_touches')
    .select('*')
    .eq('account_id', accountId)
    .eq('contact_id', deal.contact_id)
    .order('touched_at', { ascending: false })
    .limit(50)
  if (!touches || touches.length === 0) return false

  const last = touches[0] as Record<string, unknown>
  const first = touches[touches.length - 1] as Record<string, unknown>

  const { error } = await db
    .from('deals')
    .update({
      attribution_touch_id: last.id,
      attribution_first_touch_id: first.id,
      attribution_source: last.source ?? first.source ?? null,
      attribution_medium: last.medium ?? first.medium ?? null,
      attribution_campaign: last.campaign ?? first.campaign ?? null,
      attribution_content: last.content ?? first.content ?? null,
      attribution_term: last.term ?? first.term ?? null,
      attributed_at: new Date().toISOString(),
    })
    .eq('id', dealId)
    .eq('account_id', accountId)
    .is('attributed_at', null)
  return !error
}

export interface RecordRevenueInput {
  accountId: string
  dealId?: string | null
  contactId?: string | null
  orderId?: string | null
  paymentId?: string | null
  provider: string
  providerEventId: string
  providerPaymentId?: string | null
  amountCents: number
  currency?: string
  status?: 'paid' | 'refunded' | 'partially_refunded' | 'failed'
  occurredAt?: string
}

/**
 * Idempotent revenue record. A repeated (or out-of-order) provider event
 * inserts at most one row thanks to UNIQUE(provider, provider_event_id).
 */
export async function recordAttributionRevenue(
  db: SupabaseClient,
  input: RecordRevenueInput,
): Promise<{ inserted: boolean; id: string | null }> {
  let campaign: string | null = null
  let source: string | null = null
  let content: string | null = null

  if (input.dealId) {
    const { data: deal } = await db
      .from('deals')
      .select(
        'attribution_campaign, attribution_source, attribution_content',
      )
      .eq('id', input.dealId)
      .eq('account_id', input.accountId)
      .maybeSingle()
    campaign = (deal?.attribution_campaign as string | null) ?? null
    source = (deal?.attribution_source as string | null) ?? null
    content = (deal?.attribution_content as string | null) ?? null
  }
  if (!campaign && !source && input.contactId) {
    const { data: touch } = await db
      .from('attribution_touches')
      .select('campaign, source, content')
      .eq('account_id', input.accountId)
      .eq('contact_id', input.contactId)
      .order('touched_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    campaign = (touch?.campaign as string | null) ?? null
    source = (touch?.source as string | null) ?? null
    content = (touch?.content as string | null) ?? null
  }

  const { data, error } = await db
    .from('attribution_revenue')
    .upsert(
      {
        account_id: input.accountId,
        deal_id: input.dealId ?? null,
        contact_id: input.contactId ?? null,
        order_id: input.orderId ?? null,
        payment_id: input.paymentId ?? null,
        provider: input.provider,
        provider_event_id: input.providerEventId,
        provider_payment_id: input.providerPaymentId ?? null,
        amount_cents: Math.max(0, Math.round(input.amountCents)),
        currency: input.currency ?? 'BRL',
        status: input.status ?? 'paid',
        campaign,
        source,
        content,
        occurred_at: input.occurredAt ?? new Date().toISOString(),
      },
      {
        onConflict: 'provider,provider_event_id',
        ignoreDuplicates: true,
      },
    )
    .select('id')
    .maybeSingle()

  if (error) {
    console.warn('[attribution] revenue insert failed:', error.message)
    return { inserted: false, id: null }
  }
  return { inserted: Boolean(data?.id), id: data?.id ?? null }
}

export interface AttributionReportRow {
  campaign: string
  source: string
  content: string | null
  contacts: number
  conversations: number
  deals_won: number
  paid_sales: number
  revenue_cents: number
}

export async function getAttributionReport(
  db: SupabaseClient,
  input: {
    accountId: string
    from: string
    to: string
    campaign?: string | null
    source?: string | null
    content?: string | null
  },
): Promise<AttributionReportRow[]> {
  const { data, error } = await db.rpc('attribution_report', {
    p_account_id: input.accountId,
    p_from: input.from,
    p_to: input.to,
    p_campaign: input.campaign ?? null,
    p_source: input.source ?? null,
    p_content: input.content ?? null,
  })
  if (error) {
    console.warn('[attribution] report failed:', error.message)
    return []
  }
  return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
    campaign: String(row.campaign ?? UNIDENTIFIED),
    source: String(row.source ?? UNIDENTIFIED),
    content: (row.content as string | null) ?? null,
    contacts: Number(row.contacts ?? 0),
    conversations: Number(row.conversations ?? 0),
    deals_won: Number(row.deals_won ?? 0),
    paid_sales: Number(row.paid_sales ?? 0),
    revenue_cents: Number(row.revenue_cents ?? 0),
  }))
}
