// ============================================================
// Google Calendar REST helpers.
//
// All calls take a valid access token; token refresh and persistence
// live in this module so callers never hold stale credentials.
// ============================================================

import type { SupabaseClient } from '@supabase/supabase-js'
import {
  decryptGoogleTokens,
  encryptGoogleTokens,
  fetchGoogleAccountEmail,
  getGoogleOAuthConfig,
  refreshGoogleAccessToken,
  type GoogleConnectionRecord,
  type GoogleTokens,
} from './oauth'

const API = 'https://www.googleapis.com/calendar/v3'

export interface GoogleBusyInterval {
  start: string
  end: string
}

export interface GoogleCalendarEvent {
  id: string | null
  htmlLink: string | null
  hangoutLink: string | null
  conferenceStatus?: string | null
}

export interface GoogleCalendarListEntry {
  id: string
  summary: string | null
  primary: boolean
  accessRole: string | null
}

function normalizeRow(row: Record<string, unknown>): GoogleConnectionRecord {
  return {
    id: String(row.id),
    account_id: String(row.account_id),
    staff_id: (row.staff_id as string | null) ?? null,
    user_id: (row.user_id as string | null) ?? null,
    calendar_id: String(row.calendar_id || 'primary'),
    calendar_summary: (row.calendar_summary as string | null) ?? null,
    account_email: (row.account_email as string | null) ?? null,
    access_token_enc: (row.access_token_enc as string | null) ?? null,
    refresh_token_enc: (row.refresh_token_enc as string | null) ?? null,
    token_expires_at: (row.token_expires_at as string | null) ?? null,
    scopes: Array.isArray(row.scopes) ? (row.scopes as string[]) : [],
    status: String(row.status || 'connected') as GoogleConnectionRecord['status'],
    last_synced_at: (row.last_synced_at as string | null) ?? null,
    last_error: (row.last_error as string | null) ?? null,
  }
}

export async function listGoogleConnections(
  db: SupabaseClient,
  accountId: string,
): Promise<GoogleConnectionRecord[]> {
  const { data, error } = await db
    .from('google_calendar_connections')
    .select('*')
    .eq('account_id', accountId)
    .order('connected_at', { ascending: true })
  if (error) return []
  return (data ?? []).map((r) => normalizeRow(r as Record<string, unknown>))
}

export async function getGoogleConnectionForStaff(
  db: SupabaseClient,
  accountId: string,
  staffId: string | null,
): Promise<GoogleConnectionRecord | null> {
  let query = db
    .from('google_calendar_connections')
    .select('*')
    .eq('account_id', accountId)
    .in('status', ['connected', 'error'])
  query = staffId
    ? query.eq('staff_id', staffId)
    : query.is('staff_id', null)
  const { data, error } = await query.maybeSingle()
  if (error || !data) return null
  return normalizeRow(data as Record<string, unknown>)
}

export interface UpsertGoogleConnectionInput {
  accountId: string
  staffId: string | null
  userId: string | null
  calendarId: string
  calendarSummary?: string | null
  tokens: GoogleTokens
}

export async function upsertGoogleConnection(
  db: SupabaseClient,
  input: UpsertGoogleConnectionInput,
): Promise<GoogleConnectionRecord> {
  const encrypted = encryptGoogleTokens(input.tokens)
  const email = await fetchGoogleAccountEmail(input.tokens.accessToken)

  const existing = await getGoogleConnectionForStaff(
    db,
    input.accountId,
    input.staffId,
  )

  const patch = {
    account_id: input.accountId,
    staff_id: input.staffId,
    user_id: input.userId,
    calendar_id: input.calendarId || 'primary',
    calendar_summary: input.calendarSummary ?? null,
    account_email: email,
    access_token_enc: encrypted.accessTokenEnc,
    refresh_token_enc:
      encrypted.refreshTokenEnc ?? existing?.refresh_token_enc ?? null,
    token_expires_at: input.tokens.expiresAt,
    scopes: input.tokens.scopes,
    status: 'connected',
    last_error: null,
    updated_at: new Date().toISOString(),
  }

  if (existing) {
    const { data, error } = await db
      .from('google_calendar_connections')
      .update(patch)
      .eq('id', existing.id)
      .select('*')
      .single()
    if (error) throw new Error(error.message)
    return normalizeRow(data as Record<string, unknown>)
  }

  const { data, error } = await db
    .from('google_calendar_connections')
    .insert({ ...patch, connected_at: new Date().toISOString() })
    .select('*')
    .single()
  if (error) throw new Error(error.message)
  return normalizeRow(data as Record<string, unknown>)
}

export async function disconnectGoogleConnection(
  db: SupabaseClient,
  accountId: string,
  connectionId: string,
): Promise<void> {
  const { error } = await db
    .from('google_calendar_connections')
    .update({
      status: 'disconnected',
      access_token_enc: null,
      refresh_token_enc: null,
      token_expires_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', connectionId)
    .eq('account_id', accountId)
  if (error) throw new Error(error.message)
}

/**
 * Return a usable access token, refreshing and persisting when it is
 * within 60 seconds of expiry. Marks the connection revoked/error when
 * Google rejects the refresh token.
 */
export async function getValidGoogleAccessToken(
  db: SupabaseClient,
  connection: GoogleConnectionRecord,
): Promise<string | null> {
  const { accessToken, refreshToken } = decryptGoogleTokens(connection)
  const expiresAt = connection.token_expires_at
    ? new Date(connection.token_expires_at).getTime()
    : 0
  const stillValid = accessToken && expiresAt > Date.now() + 60_000
  if (stillValid) return accessToken

  const config = getGoogleOAuthConfig()
  if (!config || !refreshToken) {
    await markGoogleConnectionError(
      db,
      connection.id,
      !refreshToken ? 'refresh_token ausente' : 'Google OAuth não configurado',
      !refreshToken ? 'revoked' : 'error',
    )
    return null
  }

  try {
    const tokens = await refreshGoogleAccessToken(config, refreshToken)
    const encrypted = encryptGoogleTokens(tokens)
    await db
      .from('google_calendar_connections')
      .update({
        access_token_enc: encrypted.accessTokenEnc,
        refresh_token_enc:
          encrypted.refreshTokenEnc ?? connection.refresh_token_enc,
        token_expires_at: tokens.expiresAt,
        status: 'connected',
        last_error: null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', connection.id)
    return tokens.accessToken
  } catch (err) {
    const message = err instanceof Error ? err.message : 'refresh failed'
    const revoked = /invalid_grant|revoked|expired/i.test(message)
    await markGoogleConnectionError(
      db,
      connection.id,
      message,
      revoked ? 'revoked' : 'error',
    )
    return null
  }
}

async function markGoogleConnectionError(
  db: SupabaseClient,
  connectionId: string,
  message: string,
  status: 'error' | 'revoked',
): Promise<void> {
  await db
    .from('google_calendar_connections')
    .update({
      status,
      last_error: message.slice(0, 1000),
      updated_at: new Date().toISOString(),
    })
    .eq('id', connectionId)
}

async function googleFetch(
  accessToken: string,
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  return fetch(`${API}${path}`, {
    ...init,
    headers: {
      ...(init.headers ?? {}),
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    signal: AbortSignal.timeout(15_000),
  })
}

export async function listGoogleCalendars(
  accessToken: string,
): Promise<GoogleCalendarListEntry[]> {
  const res = await googleFetch(
    accessToken,
    '/users/me/calendarList?minAccessRole=writer',
  )
  if (!res.ok) return []
  const body = (await res.json().catch(() => ({}))) as {
    items?: Array<{
      id?: string
      summary?: string
      primary?: boolean
      accessRole?: string
    }>
  }
  return (body.items ?? [])
    .filter((i) => i.id)
    .map((i) => ({
      id: String(i.id),
      summary: i.summary ?? null,
      primary: Boolean(i.primary),
      accessRole: i.accessRole ?? null,
    }))
}

export async function fetchGoogleBusyIntervals(
  accessToken: string,
  calendarId: string,
  timeMin: string,
  timeMax: string,
): Promise<GoogleBusyInterval[]> {
  const res = await googleFetch(accessToken, '/freeBusy', {
    method: 'POST',
    body: JSON.stringify({
      timeMin,
      timeMax,
      items: [{ id: calendarId || 'primary' }],
    }),
  })
  if (!res.ok) {
    throw new Error(`Google freeBusy ${res.status}`)
  }
  const body = (await res.json().catch(() => ({}))) as {
    calendars?: Record<string, { busy?: Array<{ start?: string; end?: string }> }>
  }
  const calendar = body.calendars?.[calendarId || 'primary']
  return (calendar?.busy ?? [])
    .filter((b) => b.start && b.end)
    .map((b) => ({ start: String(b.start), end: String(b.end) }))
}

export async function createGoogleCalendarEvent(
  accessToken: string,
  calendarId: string,
  event: {
    summary: string
    description?: string | null
    start: string
    end: string
    timeZone?: string
    attendeeEmail?: string | null
    createMeet?: boolean
  },
): Promise<GoogleCalendarEvent> {
  const body: Record<string, unknown> = {
    summary: event.summary,
    description: event.description || undefined,
    start: { dateTime: event.start, timeZone: event.timeZone },
    end: { dateTime: event.end, timeZone: event.timeZone },
    attendees: event.attendeeEmail ? [{ email: event.attendeeEmail }] : undefined,
  }
  if (event.createMeet) {
    body.conferenceData = {
      createRequest: {
        requestId: `woo-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
        conferenceSolutionKey: { type: 'hangoutsMeet' },
      },
    }
  }

  const res = await googleFetch(
    accessToken,
    `/calendars/${encodeURIComponent(calendarId || 'primary')}/events?conferenceDataVersion=1`,
    { method: 'POST', body: JSON.stringify(body) },
  )
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>
  if (!res.ok) {
    throw new Error(
      `Google event create ${res.status}: ${JSON.stringify(data).slice(0, 300)}`,
    )
  }
  const conference = data.conferenceData as
    | { createRequest?: { status?: { statusCode?: string } } }
    | undefined
  return {
    id: data.id ? String(data.id) : null,
    htmlLink: data.htmlLink ? String(data.htmlLink) : null,
    hangoutLink: data.hangoutLink ? String(data.hangoutLink) : null,
    conferenceStatus:
      conference?.createRequest?.status?.statusCode ?? null,
  }
}

export async function updateGoogleCalendarEvent(
  accessToken: string,
  calendarId: string,
  eventId: string,
  event: {
    summary?: string
    description?: string | null
    start?: string
    end?: string
    timeZone?: string
  },
): Promise<GoogleCalendarEvent> {
  const patch: Record<string, unknown> = {}
  if (event.summary !== undefined) patch.summary = event.summary
  if (event.description !== undefined) patch.description = event.description
  if (event.start) {
    patch.start = { dateTime: event.start, timeZone: event.timeZone }
  }
  if (event.end) {
    patch.end = { dateTime: event.end, timeZone: event.timeZone }
  }

  const res = await googleFetch(
    accessToken,
    `/calendars/${encodeURIComponent(calendarId || 'primary')}/events/${encodeURIComponent(eventId)}?conferenceDataVersion=1`,
    { method: 'PATCH', body: JSON.stringify(patch) },
  )
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>
  if (!res.ok) {
    throw new Error(
      `Google event update ${res.status}: ${JSON.stringify(data).slice(0, 300)}`,
    )
  }
  return {
    id: data.id ? String(data.id) : eventId,
    htmlLink: data.htmlLink ? String(data.htmlLink) : null,
    hangoutLink: data.hangoutLink ? String(data.hangoutLink) : null,
  }
}

export async function deleteGoogleCalendarEvent(
  accessToken: string,
  calendarId: string,
  eventId: string,
): Promise<boolean> {
  const res = await googleFetch(
    accessToken,
    `/calendars/${encodeURIComponent(calendarId || 'primary')}/events/${encodeURIComponent(eventId)}`,
    { method: 'DELETE' },
  )
  // 404 / 410 mean already gone, which is success for our purposes.
  return res.ok || res.status === 404 || res.status === 410
}
