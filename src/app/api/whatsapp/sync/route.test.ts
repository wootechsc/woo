import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const state = vi.hoisted(() => ({
  user: { id: 'usr-1' },
  profile: { id: 'usr-1', account_id: 'acct-1' },
  channels: [
    {
      id: 'ch-waha',
      account_id: 'acct-1',
      user_id: 'usr-1',
      name: 'pauloa',
      phone_number_id: 'account_acct_1_pauloa',
      provider: 'waha',
      connection_state: 'connected',
    },
    {
      id: 'ch-waha-48',
      account_id: 'acct-1',
      user_id: 'usr-1',
      name: 'ddd48',
      phone_number_id: 'account_acct_1_ddd48',
      provider: 'waha',
      connection_state: 'connected',
    },
  ],
  contacts: [] as Array<Record<string, unknown>>,
  writeMessage: vi.fn(async (_row: unknown, _options: unknown) => ({ error: null })),
  conversations: [] as Array<Record<string, unknown>>,
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: async () => ({
        data: { user: state.user },
        error: null,
      }),
    },
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: table === 'profiles' ? state.profile : null,
          }),
        }),
      }),
    }),
  })),
}));

vi.mock('@/lib/whatsapp/providers/waha-provider', () => ({
  chatId: (id: string) => id,
  wahaSessions: {
    getChatMessages: vi.fn(async () => [{ id: 'history-1', body: 'Histórico da sessão', timestamp: 1727745026 }]),
    getChats: vi.fn(async () => [
      { id: '554899991111@c.us', name: 'Cliente Direto', picture: null },
      { id: '120363405489123766@g.us', name: 'Grupo VIP', isGroup: true, picture: 'https://cdn.example.com/pic.jpg' },
    ]),
    getGroups: vi.fn(async () => [
      { id: '120363405489123766@g.us', subject: 'Grupo VIP', picture: 'https://cdn.example.com/pic.jpg' },
    ]),
    getProfilePicture: vi.fn(async () => null),
  },
}));

vi.mock('@/lib/contacts/dedupe', () => ({
  findExistingContact: vi.fn(async (_db, accountId, phone) => {
    return state.contacts.find((c) => c.account_id === accountId && c.phone === phone) || null;
  }),
}));

vi.mock('@/lib/api/v1/contacts', () => ({
  resolveAuditUserId: vi.fn(async () => 'usr-1'),
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => ({
    from(table: string) {
      const filters: Record<string, unknown> = {};
      let pendingInsert: Record<string, unknown> | null = null;
      let pendingUpdate: Record<string, unknown> | null = null;

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const builder: any = {
        select: () => builder,
        upsert: table === 'messages' ? state.writeMessage : undefined,
        eq: (col: string, val: unknown) => {
          filters[col] = val;
          return builder;
        },
        limit: () => builder,
        order: async () => {
          if (table === 'whatsapp_channels') {
            const found = state.channels.filter(
              (c) =>
                c.account_id === filters.account_id &&
                c.provider === filters.provider &&
                c.connection_state === filters.connection_state
            );
            return { data: found, error: null };
          }
          return { data: [], error: null };
        },
        maybeSingle: async () => {
          if (table === 'whatsapp_channels') {
            const found = state.channels.filter(
              (c) =>
                c.account_id === filters.account_id &&
                c.provider === filters.provider &&
                c.connection_state === filters.connection_state
            );
            return { data: found, error: null };
          }
          if (table === 'contacts') {
            const found = state.contacts.find(
              (c) => c.account_id === filters.account_id && c.phone === filters.phone
            );
            return { data: found || null, error: null };
          }
          if (table === 'conversations') {
            const found = state.conversations.find(
              (c) =>
                c.account_id === filters.account_id &&
                c.contact_id === filters.contact_id
            );
            return { data: found || null, error: null };
          }
          return { data: null, error: null };
        },
        insert: (row: Record<string, unknown>) => {
          pendingInsert = row;
          const inserted = { id: `id-${Date.now()}-${Math.random()}`, ...row };
          if (table === 'contacts') state.contacts.push(inserted);
          if (table === 'conversations') state.conversations.push(inserted);
          return {
            select: () => ({
              single: async () => ({ data: inserted, error: null }),
            }),
          };
        },
        update: (row: Record<string, unknown>) => {
          pendingUpdate = row;
          return {
            eq: (_col: string, val: unknown) => {
              if (table === 'contacts') {
                const found = state.contacts.find((c) => c.id === val);
                if (found) Object.assign(found, pendingUpdate);
              }
              return Promise.resolve({ data: null, error: null });
            },
          };
        },
      };

      return builder;
    },
  })),
}));

describe('POST /api/whatsapp/sync', () => {
  beforeEach(() => {
    state.contacts = [];
    state.conversations = [];
  });

  it('syncs both direct chats and groups from WAHA into contacts and conversations', async () => {
    const { POST } = await import('./route');
    const req = new NextRequest('http://localhost:3000/api/whatsapp/sync', {
      method: 'POST',
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.synced).toBe(4);
    expect(body.instances).toBe(2);
    expect(state.writeMessage).toHaveBeenCalledWith(expect.objectContaining({
      message_id: 'history-1', content_text: 'Histórico da sessão',
    }), { onConflict: 'conversation_id,message_id', ignoreDuplicates: true });

    expect(state.contacts.some((c) => String(c.phone) === '120363405489123766@g.us' && c.company === 'Grupo WhatsApp')).toBe(true);
    expect(state.contacts.some((c) => String(c.phone) === '5548999991111')).toBe(true);

    // Verify both direct and group conversations were created
    expect(state.conversations).toHaveLength(2);
  });

  it('continues syncing remaining chats even if getChatMessages rejects on one chat', async () => {
    const { wahaSessions } = await import('@/lib/whatsapp/providers/waha-provider');
    vi.mocked(wahaSessions.getChatMessages).mockRejectedValueOnce(new Error('404 chat messages not found'));
    const { POST } = await import('./route');
    const req = new NextRequest('http://localhost:3000/api/whatsapp/sync', {
      method: 'POST',
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.synced).toBe(4);
  });

  it('handles wrapped/object WAHA payloads and serialized object JIDs without crashing (502)', async () => {
    const { wahaSessions } = await import('@/lib/whatsapp/providers/waha-provider');
    vi.mocked(wahaSessions.getChats).mockResolvedValueOnce({
      chats: [
        { id: { _serialized: '554899991111@c.us' }, name: 'Objeto JID' },
      ],
    } as unknown as never);
    vi.mocked(wahaSessions.getGroups).mockResolvedValueOnce({
      groups: [
        { id: { _serialized: '120363405489123766@g.us' }, subject: 'Grupo Objeto' },
      ],
    } as unknown as never);

    const { POST } = await import('./route');
    const req = new NextRequest('http://localhost:3000/api/whatsapp/sync', {
      method: 'POST',
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.synced).toBeGreaterThanOrEqual(2);
  });
});

