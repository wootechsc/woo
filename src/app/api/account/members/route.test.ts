import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getCurrentAccount: vi.fn(),
  profileRows: [] as Array<Record<string, unknown>>,
  accountRow: null as Record<string, unknown> | null,
  platformMembers: [] as Array<{ user_id: string }>,
  resellerMembers: [] as Array<{ user_id: string }>,
}));

vi.mock('@/lib/auth/account', async () => {
  const actual = await vi.importActual<typeof import('@/lib/auth/account')>('@/lib/auth/account');
  return {
    ...actual,
    getCurrentAccount: mocks.getCurrentAccount,
  };
});

vi.mock('@/lib/supabase/admin', () => ({
  getSupabaseAdmin: () => ({
    from: (table: string) => {
      if (table === 'accounts') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: mocks.accountRow, error: null }),
            }),
          }),
        };
      }
      if (table === 'platform_members') {
        return {
          select: () => ({
            eq: () => ({
              in: async () => ({ data: mocks.platformMembers, error: null }),
            }),
          }),
        };
      }
      if (table === 'reseller_members') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                in: async () => ({ data: mocks.resellerMembers, error: null }),
              }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: null }),
          }),
        }),
      };
    },
  }),
}));

import { GET } from './route';

describe('GET /api/account/members', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.profileRows = [];
    mocks.accountRow = { id: 'acc-client', owner_user_id: 'user-client', reseller_id: null };
    mocks.platformMembers = [{ user_id: 'user-mega' }];
    mocks.resellerMembers = [];

    mocks.getCurrentAccount.mockResolvedValue({
      userId: 'user-client',
      accountId: 'acc-client',
      role: 'owner',
      account: { id: 'acc-client', name: 'WOOZ' },
      supabase: {
        from: () => ({
          select: () => ({
            eq: () => ({
              order: async () => ({ data: mocks.profileRows, error: null }),
            }),
          }),
        }),
      },
    });
  });

  it('excludes mega_admin from a client account member roster', async () => {
    mocks.profileRows = [
      {
        user_id: 'user-mega',
        full_name: 'Mega Admin Global',
        email: 'megaadmin@wootech.com.br',
        avatar_url: null,
        account_role: 'owner',
        created_at: '2026-10-21T00:00:00Z',
      },
      {
        user_id: 'user-client',
        full_name: 'PAULO ADRIANO ARGOLO',
        email: 'argolopaulo5@gmail.com',
        avatar_url: null,
        account_role: 'owner',
        created_at: '2026-11-28T00:00:00Z',
      },
    ];

    const res = await GET();
    expect(res.status).toBe(200);
    const body = (await res.json()) as { members: Array<{ user_id: string; email: string | null }> };
    expect(body.members).toHaveLength(1);
    expect(body.members[0].user_id).toBe('user-client');
    expect(body.members[0].email).toBe('argolopaulo5@gmail.com');
  });

  it('excludes impersonating reseller super_admin from an end-client account', async () => {
    mocks.accountRow = { id: 'acc-client', owner_user_id: 'user-client', reseller_id: 'res-1' };
    mocks.resellerMembers = [{ user_id: 'user-reseller-owner' }];
    mocks.profileRows = [
      {
        user_id: 'user-reseller-owner',
        full_name: 'Dono da Revenda',
        email: 'revenda@wootech.com.br',
        avatar_url: null,
        account_role: 'owner',
        created_at: '2026-10-21T00:00:00Z',
      },
      {
        user_id: 'user-client',
        full_name: 'Admin Cliente Final',
        email: 'cliente@empresa.com',
        avatar_url: null,
        account_role: 'admin',
        created_at: '2026-11-28T00:00:00Z',
      },
    ];

    const res = await GET();
    expect(res.status).toBe(200);
    const body = (await res.json()) as { members: Array<{ user_id: string }> };
    expect(body.members.map((m) => m.user_id)).toEqual(['user-client']);
  });
});
