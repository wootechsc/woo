import { NextResponse } from 'next/server'
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account'
import {
  exchangeGoogleCode,
  getGoogleOAuthConfig,
  verifyGoogleState,
} from '@/lib/google/oauth'
import { upsertGoogleConnection } from '@/lib/google/calendar'

function appUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url)
    const code = url.searchParams.get('code')
    const state = url.searchParams.get('state')
    const oauthError = url.searchParams.get('error')

    if (oauthError) {
      return NextResponse.redirect(
        `${appUrl()}/settings/integrations?google=denied&reason=${encodeURIComponent(oauthError)}`,
      )
    }
    if (!code || !state) {
      return NextResponse.json(
        { error: 'Callback do Google sem code/state.' },
        { status: 400 },
      )
    }

    const payload = verifyGoogleState(state)
    if (!payload) {
      return NextResponse.json(
        { error: 'State do Google inválido ou expirado.' },
        { status: 400 },
      )
    }

    // Bind the callback to the logged-in session as well as the signed
    // state, so a stolen state cannot attach another account's calendar.
    const ctx = await getCurrentAccount()
    if (ctx.accountId !== payload.accountId) {
      return NextResponse.json(
        { error: 'State não pertence à conta autenticada.' },
        { status: 403 },
      )
    }

    const config = getGoogleOAuthConfig()
    if (!config) {
      return NextResponse.json(
        { error: 'Google OAuth não configurado.' },
        { status: 503 },
      )
    }

    const tokens = await exchangeGoogleCode(config, code)
    const connection = await upsertGoogleConnection(ctx.supabase, {
      accountId: ctx.accountId,
      staffId: payload.staffId,
      userId: ctx.userId,
      calendarId: payload.calendarId || 'primary',
      tokens,
    })

    return NextResponse.redirect(
      `${appUrl()}/settings/integrations?google=connected&connection=${connection.id}`,
    )
  } catch (err) {
    return toErrorResponse(err)
  }
}
