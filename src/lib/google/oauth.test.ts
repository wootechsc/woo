import { describe, it, expect } from 'vitest'
import { signGoogleState, verifyGoogleState } from './oauth'

describe('Google OAuth state', () => {
  it('round-trips a valid state bound to account/user/staff', () => {
    const now = Date.now()
    const state = signGoogleState(
      { accountId: 'acct-1', userId: 'user-1', staffId: 'staff-1' },
      now,
    )
    const payload = verifyGoogleState(state, now + 1000)
    expect(payload?.accountId).toBe('acct-1')
    expect(payload?.userId).toBe('user-1')
    expect(payload?.staffId).toBe('staff-1')
  })

  it('rejects tampered and expired states', () => {
    const now = Date.now()
    const state = signGoogleState(
      { accountId: 'acct-1', userId: 'user-1', staffId: null },
      now,
    )
    const [body, signature] = state.split('.')
    expect(verifyGoogleState(`${body}x.${signature}`, now)).toBeNull()
    expect(verifyGoogleState(state, now + 60 * 60 * 1000)).toBeNull()
  })
})
