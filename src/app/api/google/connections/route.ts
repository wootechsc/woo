import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import {
  disconnectGoogleConnection,
  listGoogleConnections,
} from '@/lib/google/calendar'

function publicConnection(row: Awaited<ReturnType<typeof listGoogleConnections>>[number]) {
  return {
    id: row.id,
    staffId: row.staff_id,
    userId: row.user_id,
    calendarId: row.calendar_id,
    calendarSummary: row.calendar_summary,
    accountEmail: row.account_email,
    status: row.status,
    lastSyncedAt: row.last_synced_at,
    lastError: row.last_error,
    connectedAt: row.last_synced_at,
    hasRefreshToken: Boolean(row.refresh_token_enc),
  }
}

export async function GET() {
  try {
    const ctx = await requireRole('viewer')
    const connections = await listGoogleConnections(ctx.supabase, ctx.accountId)
    return NextResponse.json({
      connections: connections.map(publicConnection),
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function PATCH(request: Request) {
  try {
    const ctx = await requireRole('admin')
    const body = (await request.json().catch(() => ({}))) as {
      connectionId?: string
      calendarId?: string
      calendarSummary?: string | null
    }
    if (!body.connectionId || !body.calendarId) {
      return NextResponse.json(
        { error: 'Informe connectionId e calendarId.' },
        { status: 400 },
      )
    }

    const { data, error } = await ctx.supabase
      .from('google_calendar_connections')
      .update({
        calendar_id: body.calendarId,
        calendar_summary: body.calendarSummary ?? null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', body.connectionId)
      .eq('account_id', ctx.accountId)
      .select('*')
      .maybeSingle()

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    if (!data) {
      return NextResponse.json(
        { error: 'Conexão não encontrada.' },
        { status: 404 },
      )
    }
    return NextResponse.json({ success: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function DELETE(request: Request) {
  try {
    const ctx = await requireRole('admin')
    const url = new URL(request.url)
    const id = url.searchParams.get('id')
    if (!id) {
      return NextResponse.json(
        { error: 'Informe o id da conexão.' },
        { status: 400 },
      )
    }
    await disconnectGoogleConnection(ctx.supabase, ctx.accountId, id)
    return NextResponse.json({ success: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}
