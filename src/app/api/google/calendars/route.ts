import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import {
  getGoogleConnectionForStaff,
  getValidGoogleAccessToken,
  listGoogleCalendars,
} from '@/lib/google/calendar'

export async function GET(request: Request) {
  try {
    const ctx = await requireRole('viewer')
    const url = new URL(request.url)
    const staffId = url.searchParams.get('staffId')

    const connection = await getGoogleConnectionForStaff(
      ctx.supabase,
      ctx.accountId,
      staffId,
    )
    if (!connection) {
      return NextResponse.json(
        { error: 'Google Calendar não conectado para este profissional.' },
        { status: 404 },
      )
    }

    const accessToken = await getValidGoogleAccessToken(
      ctx.supabase,
      connection,
    )
    if (!accessToken) {
      return NextResponse.json(
        { error: 'Reconexão necessária.', code: 'GOOGLE_RECONNECT' },
        { status: 409 },
      )
    }

    const calendars = await listGoogleCalendars(accessToken)
    return NextResponse.json({ calendars })
  } catch (err) {
    return toErrorResponse(err)
  }
}
