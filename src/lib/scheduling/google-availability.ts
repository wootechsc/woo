// ============================================================
// Google Calendar availability merged into the Woo slot engine.
//
// Google is an INPUT to the calculation; Woo remains the source of
// truth for the booking. A failing Google connection must not silently
// make every slot look free, so callers receive `hasError` and can
// decide whether the calendar is required for this account.
// ============================================================

import type { SupabaseClient } from '@supabase/supabase-js'
import type { BusyInterval } from './slots'
import {
  fetchGoogleBusyIntervals,
  getValidGoogleAccessToken,
} from '@/lib/google/calendar'
import type { GoogleConnectionRecord } from '@/lib/google/oauth'

export interface GoogleAvailabilityResult {
  intervals: BusyInterval[]
  failedConnectionIds: string[]
  hasError: boolean
}

/** Pure merge helper: normalize and de-duplicate intervals. */
export function mergeBusyIntervals(
  local: readonly BusyInterval[],
  google: readonly BusyInterval[],
): BusyInterval[] {
  const seen = new Set<string>()
  const out: BusyInterval[] = []
  for (const interval of [...local, ...google]) {
    const start = new Date(interval.scheduled_start).getTime()
    const end = new Date(interval.scheduled_end).getTime()
    if (Number.isNaN(start) || Number.isNaN(end) || end <= start) continue
    const key = `${interval.staff_id ?? ''}|${interval.resource_id ?? ''}|${start}|${end}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(interval)
  }
  return out
}

async function loadConnections(
  db: SupabaseClient,
  accountId: string,
  staffIds: string[],
): Promise<GoogleConnectionRecord[]> {
  const { data, error } = await db
    .from('google_calendar_connections')
    .select('*')
    .eq('account_id', accountId)
    .in('status', ['connected', 'error'])
  if (error || !data) return []

  const wanted = new Set(staffIds)
  return (data as Record<string, unknown>[])
    .map((row) => ({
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
    }))
    .filter((row) => row.staff_id === null || wanted.has(row.staff_id))
}

/**
 * Busy intervals from every connected Google calendar relevant to the
 * candidate professionals for a given local date (default -03:00).
 */
export async function loadGoogleBusyForDate(
  db: SupabaseClient,
  accountId: string,
  staffIds: string[],
  date: string,
  tzOffset = '-03:00',
): Promise<GoogleAvailabilityResult> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return { intervals: [], failedConnectionIds: [], hasError: false }
  }

  const connections = await loadConnections(db, accountId, staffIds)
  if (connections.length === 0) {
    return { intervals: [], failedConnectionIds: [], hasError: false }
  }

  const timeMin = `${date}T00:00:00${tzOffset}`
  const timeMax = `${date}T23:59:59${tzOffset}`
  const intervals: BusyInterval[] = []
  const failedConnectionIds: string[] = []

  for (const connection of connections) {
    const accessToken = await getValidGoogleAccessToken(db, connection)
    if (!accessToken) {
      failedConnectionIds.push(connection.id)
      continue
    }
    try {
      const busy = await fetchGoogleBusyIntervals(
        accessToken,
        connection.calendar_id,
        timeMin,
        timeMax,
      )
      for (const interval of busy) {
        intervals.push({
          scheduled_start: interval.start,
          scheduled_end: interval.end,
          staff_id: connection.staff_id,
          resource_id: null,
        })
      }
    } catch (err) {
      console.warn(
        '[google-availability] freebusy failed:',
        err instanceof Error ? err.message : err,
      )
      failedConnectionIds.push(connection.id)
    }
  }

  return {
    intervals,
    failedConnectionIds,
    hasError: failedConnectionIds.length > 0,
  }
}
