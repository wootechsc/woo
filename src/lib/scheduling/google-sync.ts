// ============================================================
// Sync confirmed Woo bookings to the professional's Google Calendar.
//
// Woo is the booking source of truth. The external event stores only
// minimal data (service/title, time, optional Meet link); sensitive
// custom fields never leave Woo.
// ============================================================

import type { SupabaseClient } from '@supabase/supabase-js'
import {
  createGoogleCalendarEvent,
  deleteGoogleCalendarEvent,
  getGoogleConnectionForStaff,
  getValidGoogleAccessToken,
  updateGoogleCalendarEvent,
} from '@/lib/google/calendar'

export interface SyncMeetingInput {
  accountId: string
  meetingId: string
  createMeet?: boolean
  timeZone?: string
}

export interface SyncMeetingResult {
  synced: boolean
  skipped?: 'no_connection' | 'not_found'
  meetingUrl?: string | null
  error?: string
}

interface MeetingRow {
  id: string
  account_id: string
  staff_id: string | null
  title: string
  scheduled_start: string
  scheduled_end: string
  status: string
  meeting_url: string | null
  google_connection_id: string | null
  google_calendar_id: string | null
  google_event_id: string | null
  client_name: string | null
  client_phone: string | null
  contacts?: { email?: string | null } | null
}

export async function syncMeetingToGoogle(
  db: SupabaseClient,
  input: SyncMeetingInput,
): Promise<SyncMeetingResult> {
  const { data, error } = await db
    .from('meetings')
    .select(
      'id, account_id, staff_id, title, scheduled_start, scheduled_end, status, meeting_url, google_connection_id, google_calendar_id, google_event_id, client_name, client_phone, contacts(email)',
    )
    .eq('id', input.meetingId)
    .eq('account_id', input.accountId)
    .maybeSingle()

  if (error) return { synced: false, error: error.message }
  if (!data) return { synced: false, skipped: 'not_found' }

  const meeting = data as unknown as MeetingRow
  if (meeting.status === 'cancelled') {
    return cancelMeetingOnGoogle(db, input.accountId, meeting.id)
  }

  const connection = await getGoogleConnectionForStaff(
    db,
    input.accountId,
    meeting.staff_id,
  )
  if (!connection) return { synced: false, skipped: 'no_connection' }

  const accessToken = await getValidGoogleAccessToken(db, connection)
  if (!accessToken) {
    await markSyncError(db, meeting.id, 'Google Calendar indisponível')
    return { synced: false, error: 'google_unavailable' }
  }

  const calendarId = meeting.google_calendar_id || connection.calendar_id
  const timeZone = input.timeZone ?? 'America/Sao_Paulo'
  const attendeeEmail = meeting.contacts?.email ?? null
  const description = [
    'Compromisso agendado pelo CRM Woo.',
    meeting.client_name ? `Cliente: ${meeting.client_name}` : '',
    meeting.client_phone ? `WhatsApp: ${meeting.client_phone}` : '',
  ]
    .filter(Boolean)
    .join('\n')

  try {
    let eventId = meeting.google_event_id
    let hangoutLink: string | null = null

    if (eventId) {
      const updated = await updateGoogleCalendarEvent(
        accessToken,
        calendarId,
        eventId,
        {
          summary: meeting.title,
          description,
          start: meeting.scheduled_start,
          end: meeting.scheduled_end,
          timeZone,
        },
      )
      hangoutLink = updated.hangoutLink
    } else {
      const created = await createGoogleCalendarEvent(
        accessToken,
        calendarId,
        {
          summary: meeting.title,
          description,
          start: meeting.scheduled_start,
          end: meeting.scheduled_end,
          timeZone,
          attendeeEmail,
          createMeet: input.createMeet === true,
        },
      )
      eventId = created.id
      hangoutLink = created.hangoutLink
    }

    const meetingUrl = meeting.meeting_url || hangoutLink || null
    await db
      .from('meetings')
      .update({
        google_connection_id: connection.id,
        google_calendar_id: calendarId,
        google_event_id: eventId,
        google_sync_status: 'synced',
        google_synced_at: new Date().toISOString(),
        google_sync_error: null,
        meeting_url: meetingUrl,
        updated_at: new Date().toISOString(),
      })
      .eq('id', meeting.id)
      .eq('account_id', input.accountId)

    await db
      .from('google_calendar_connections')
      .update({ last_synced_at: new Date().toISOString() })
      .eq('id', connection.id)

    return { synced: true, meetingUrl }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'sync failed'
    await markSyncError(db, meeting.id, message)
    return { synced: false, error: message }
  }
}

async function markSyncError(
  db: SupabaseClient,
  meetingId: string,
  message: string,
): Promise<void> {
  await db
    .from('meetings')
    .update({
      google_sync_status: 'failed',
      google_sync_error: message.slice(0, 1000),
    })
    .eq('id', meetingId)
}

export async function cancelMeetingOnGoogle(
  db: SupabaseClient,
  accountId: string,
  meetingId: string,
): Promise<SyncMeetingResult> {
  const { data } = await db
    .from('meetings')
    .select(
      'id, staff_id, google_connection_id, google_calendar_id, google_event_id',
    )
    .eq('id', meetingId)
    .eq('account_id', accountId)
    .maybeSingle()
  if (!data) return { synced: false, skipped: 'not_found' }
  if (!data.google_event_id) {
    await db
      .from('meetings')
      .update({ google_sync_status: 'not_synced' })
      .eq('id', meetingId)
    return { synced: true }
  }

  const connection = data.google_connection_id
    ? (
        await db
          .from('google_calendar_connections')
          .select('*')
          .eq('id', data.google_connection_id)
          .eq('account_id', accountId)
          .maybeSingle()
      ).data
    : null

  if (!connection) return { synced: false, skipped: 'no_connection' }

  const token = await getValidGoogleAccessToken(
    db,
    connection as unknown as Parameters<typeof getValidGoogleAccessToken>[1],
  )
  if (!token) return { synced: false, error: 'google_unavailable' }

  const ok = await deleteGoogleCalendarEvent(
    token,
    String(data.google_calendar_id || 'primary'),
    String(data.google_event_id),
  )
  await db
    .from('meetings')
    .update(
      ok
        ? { google_sync_status: 'cancelled', google_synced_at: new Date().toISOString() }
        : { google_sync_status: 'failed', google_sync_error: 'delete_failed' },
    )
    .eq('id', meetingId)
  return { synced: ok }
}
