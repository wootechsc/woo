// ============================================================
// Google OAuth for per-professional Calendar connections.
//
// The state is an HMAC-signed, short-lived token bound to the account,
// user and professional. It is verified before any code exchange, so a
// forged callback cannot attach a Google account to another tenant.
// Tokens are stored with the same AES-256-GCM helper used for WhatsApp
// credentials.
// ============================================================

import { createHmac, timingSafeEqual } from 'node:crypto'
import { encrypt, decrypt } from '@/lib/whatsapp/encryption'

export const GOOGLE_CALENDAR_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'openid',
  'email',
]

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo'
const STATE_TTL_MS = 10 * 60 * 1000

export interface GoogleOAuthConfig {
  clientId: string
  clientSecret: string
  redirectUri: string
}

export interface GoogleStatePayload {
  accountId: string
  userId: string
  staffId: string | null
  calendarId?: string | null
  nonce: string
  exp: number
}

export interface GoogleTokens {
  accessToken: string
  refreshToken: string | null
  expiresAt: string
  scopes: string[]
}

export interface GoogleConnectionRecord {
  id: string
  account_id: string
  staff_id: string | null
  user_id: string | null
  calendar_id: string
  calendar_summary: string | null
  account_email: string | null
  access_token_enc: string | null
  refresh_token_enc: string | null
  token_expires_at: string | null
  scopes: string[]
  status: 'connected' | 'error' | 'revoked' | 'disconnected'
  last_synced_at: string | null
  last_error: string | null
}

export function getGoogleOAuthConfig(): GoogleOAuthConfig | null {
  const clientId = process.env.GOOGLE_CLIENT_ID
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET
  const redirectUri =
    process.env.GOOGLE_REDIRECT_URI ||
    `${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'}/api/google/callback`
  if (!clientId || !clientSecret) return null
  return { clientId, clientSecret, redirectUri }
}

function stateSecret(): string {
  const secret =
    process.env.GOOGLE_OAUTH_STATE_SECRET || process.env.ENCRYPTION_KEY
  if (!secret) throw new Error('GOOGLE_OAUTH_STATE_SECRET não configurado')
  return secret
}

function b64url(input: string): string {
  return Buffer.from(input, 'utf8').toString('base64url')
}

function sign(payloadB64: string): string {
  return createHmac('sha256', stateSecret()).update(payloadB64).digest('base64url')
}

export function signGoogleState(
  payload: Omit<GoogleStatePayload, 'nonce' | 'exp'>,
  now = Date.now(),
): string {
  const full: GoogleStatePayload = {
    ...payload,
    calendarId: payload.calendarId ?? null,
    nonce: b64url(String(now) + ':' + Math.random()),
    exp: now + STATE_TTL_MS,
  }
  const body = b64url(JSON.stringify(full))
  return `${body}.${sign(body)}`
}

export function verifyGoogleState(
  state: string,
  now = Date.now(),
): GoogleStatePayload | null {
  const [body, signature] = String(state || '').split('.')
  if (!body || !signature) return null
  const expected = sign(body)
  const a = Buffer.from(signature)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  try {
    const payload = JSON.parse(
      Buffer.from(body, 'base64url').toString('utf8'),
    ) as GoogleStatePayload
    if (!payload.accountId || !payload.userId) return null
    if (!payload.exp || payload.exp < now) return null
    return payload
  } catch {
    return null
  }
}

export function buildGoogleAuthUrl(
  config: GoogleOAuthConfig,
  state: string,
  opts: { prompt?: 'consent' | 'select_account' } = {},
): string {
  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: 'code',
    access_type: 'offline',
    include_granted_scopes: 'true',
    prompt: opts.prompt ?? 'consent',
    scope: GOOGLE_CALENDAR_SCOPES.join(' '),
    state,
  })
  return `${AUTH_URL}?${params.toString()}`
}

export async function exchangeGoogleCode(
  config: GoogleOAuthConfig,
  code: string,
): Promise<GoogleTokens> {
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: config.redirectUri,
      grant_type: 'authorization_code',
    }),
    signal: AbortSignal.timeout(15_000),
  })

  const body = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >
  if (!response.ok) {
    throw new Error(
      `Google token exchange failed (${response.status}): ${JSON.stringify(body).slice(0, 300)}`,
    )
  }
  return normalizeTokenResponse(body)
}

export async function refreshGoogleAccessToken(
  config: GoogleOAuthConfig,
  refreshToken: string,
): Promise<GoogleTokens> {
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      refresh_token: refreshToken,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      grant_type: 'refresh_token',
    }),
    signal: AbortSignal.timeout(15_000),
  })
  const body = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >
  if (!response.ok) {
    throw new Error(
      `Google token refresh failed (${response.status}): ${JSON.stringify(body).slice(0, 300)}`,
    )
  }
  const tokens = normalizeTokenResponse(body)
  // Refresh responses omit refresh_token when unchanged.
  return { ...tokens, refreshToken: tokens.refreshToken ?? refreshToken }
}

function normalizeTokenResponse(body: Record<string, unknown>): GoogleTokens {
  const accessToken = String(body.access_token ?? '')
  if (!accessToken) throw new Error('Google não retornou access_token')
  const expiresIn = Number(body.expires_in ?? 3600)
  const scopes = String(body.scope ?? '')
    .split(' ')
    .map((s) => s.trim())
    .filter(Boolean)
  return {
    accessToken,
    refreshToken: body.refresh_token ? String(body.refresh_token) : null,
    expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString(),
    scopes,
  }
}

export async function fetchGoogleAccountEmail(
  accessToken: string,
): Promise<string | null> {
  try {
    const res = await fetch(USERINFO_URL, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(10_000),
    })
    if (!res.ok) return null
    const body = (await res.json()) as { email?: string }
    return body.email ?? null
  } catch {
    return null
  }
}

export function encryptGoogleTokens(tokens: GoogleTokens): {
  accessTokenEnc: string
  refreshTokenEnc: string | null
} {
  return {
    accessTokenEnc: encrypt(tokens.accessToken),
    refreshTokenEnc: tokens.refreshToken
      ? encrypt(tokens.refreshToken)
      : null,
  }
}

export function decryptGoogleTokens(row: GoogleConnectionRecord): {
  accessToken: string | null
  refreshToken: string | null
} {
  return {
    accessToken: row.access_token_enc ? decrypt(row.access_token_enc) : null,
    refreshToken: row.refresh_token_enc
      ? decrypt(row.refresh_token_enc)
      : null,
  }
}
