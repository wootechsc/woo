import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import {
  buildGoogleAuthUrl,
  getGoogleOAuthConfig,
  signGoogleState,
} from '@/lib/google/oauth'

export async function GET(request: Request) {
  try {
    const ctx = await requireRole('admin')
    const url = new URL(request.url)
    const staffId = url.searchParams.get('staffId')
    const calendarId = url.searchParams.get('calendarId')

    // The professional must belong to this account.
    if (staffId) {
      const { data: staff } = await ctx.supabase
        .from('scheduling_staff')
        .select('id')
        .eq('id', staffId)
        .eq('account_id', ctx.accountId)
        .maybeSingle()
      if (!staff) {
        return NextResponse.json(
          { error: 'Profissional não encontrado nesta conta.' },
          { status: 404 },
        )
      }
    }

    const config = getGoogleOAuthConfig()
    if (!config) {
      return NextResponse.json(
        {
          error:
            'Google Calendar não configurado. Defina GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET.',
          code: 'GOOGLE_NOT_CONFIGURED',
        },
        { status: 503 },
      )
    }

    const state = signGoogleState({
      accountId: ctx.accountId,
      userId: ctx.userId,
      staffId,
      calendarId,
    })
    const authUrl = buildGoogleAuthUrl(config, state)

    if (url.searchParams.get('json') === '1') {
      return NextResponse.json({ url: authUrl })
    }
    return NextResponse.redirect(authUrl)
  } catch (err) {
    return toErrorResponse(err)
  }
}
