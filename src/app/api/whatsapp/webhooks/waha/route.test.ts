import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const state = vi.hoisted(() => ({
  afterCallbacks: [] as Array<() => Promise<void>>,
  dispatchN8nEvent: vi.fn(),
  resolveNextRoundRobinAgent: vi.fn(),
  failMessageWrite: false,
  raceConversationInsert: false,
  channels: [
    {
      id: 'ch-vendas',
      account_id: 'acct-1',
      user_id: 'user-owner-1',
      name: 'Vendas 01',
      phone_number_id: 'account_acct_1_vendas_01_aaaa1111',
      connection_state: 'disconnected',
      last_error: null as string | null,
      human_fallback_user_id: null as string | null,
    },
    {
      id: 'ch-suporte',
      account_id: 'acct-1',
      user_id: 'user-owner-1',
      name: 'Suporte 02',
      phone_number_id: 'account_acct_1_suporte_02_bbbb2222',
      connection_state: 'disconnected',
      last_error: null as string | null,
      human_fallback_user_id: null as string | null,
    },
  ],
  contacts: [] as Array<Record<string, unknown>>,
  conversations: [] as Array<Record<string, unknown>>,
  messages: [] as Array<Record<string, unknown>>,
}));

vi.mock('next/server', async (importOriginal) => ({
  ...await importOriginal<typeof import('next/server')>(),
  after: (callback: () => Promise<void>) => state.afterCallbacks.push(callback),
}));

vi.mock('@/lib/n8n/dispatch', () => ({
  dispatchN8nEvent: state.dispatchN8nEvent,
}));

vi.mock('@/lib/routing/round-robin', () => ({
  resolveNextRoundRobinAgent: state.resolveNextRoundRobinAgent,
}));

vi.mock('@/lib/contacts/dedupe', () => ({
  findExistingContact: vi.fn(
    async (_db: unknown, accountId: string, phone: string) => {
      return (
        state.contacts.find(
          (c) => c.account_id === accountId && c.phone === phone
        ) || null
      );
    }
  ),
  isUniqueViolation: (error: { code: string } | null) => error?.code === '23505',
}));

vi.mock('@/lib/cadences/stop-on-reply', () => ({
  handleIncomingLeadReply: vi.fn(async () => ({ canceledEnrollments: [] })),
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
        eq: (col: string, val: unknown) => {
          filters[col] = val;
          if (pendingUpdate && table === 'whatsapp_channels') {
            for (const ch of state.channels) {
              if (ch.id === filters.id) Object.assign(ch, pendingUpdate);
            }
          }
          if (pendingUpdate && table === 'conversations') {
            for (const cv of state.conversations) {
              if (cv.id === filters.id) Object.assign(cv, pendingUpdate);
            }
          }
          return builder;
        },
        order: () => builder,
        limit: () => {
          if (table === 'conversations') {
            const matched = state.conversations.filter(
              (c) =>
                c.account_id === filters.account_id &&
                c.contact_id === filters.contact_id
            );
            return Promise.resolve({ data: matched.map((row) => ({ ...row })), error: null });
          }
          return builder;
        },
        insert: (row: Record<string, unknown>) => {
          pendingInsert = row;
          if (table === 'messages') {
            state.messages.push({
              id: `msg-${state.messages.length + 1}`,
              ...row,
            });
          }
          return builder;
        },
        upsert: (row: Record<string, unknown>, options: { ignoreDuplicates?: boolean }) => {
          let inserted: { id: unknown }[] = [];
          const error = state.failMessageWrite ? { message: 'write failed' } : null;
          if (table === 'messages' && !error) {
            const idx = state.messages.findIndex(
              (m) =>
                m.conversation_id === row.conversation_id &&
                m.message_id === row.message_id
            );
            if (idx >= 0) {
              if (!options.ignoreDuplicates) {
                state.messages[idx] = { ...state.messages[idx], ...row };
              }
            } else {
              const id = `msg-${state.messages.length + 1}`;
              state.messages.push({ id, ...row });
              inserted = [{ id }];
            }
          }
          return Object.assign(Promise.resolve({ data: null, error }), {
            select: () => Promise.resolve({ data: inserted, error }),
          });
        },
        update: (row: Record<string, unknown>) => {
          pendingUpdate = row;
          return builder;
        },
        maybeSingle: async () => {
          if (table === 'whatsapp_channels') {
            const found = state.channels.find(
              (c) => c.phone_number_id === filters.phone_number_id
            );
            return { data: found || null, error: null };
          }
          return { data: null, error: null };
        },
        single: async () => {
          if (table === 'contacts' && pendingInsert) {
            const created = {
              id: `contact-${state.contacts.length + 1}`,
              ...pendingInsert,
            };
            state.contacts.push(created);
            return { data: created, error: null };
          }
          if (table === 'conversations' && pendingInsert) {
            const created = {
              id: `conv-${state.conversations.length + 1}`,
              ...pendingInsert,
            };
            state.conversations.push(created);
            if (state.raceConversationInsert) {
              Object.assign(created, { assigned_agent_id: 'agent-winner' });
              return { data: null, error: { code: '23505' } };
            }
            return { data: created, error: null };
          }
          return { data: null, error: null };
        },
      };
      return builder;
    },
  })),
}));

import { POST } from './route';

function receiveMessage(overrides: Record<string, unknown> = {}) {
  return POST(new NextRequest('http://localhost:2109/api/whatsapp/webhooks/waha', {
    method: 'POST',
    headers: { 'x-waha-webhook-secret': 'test-secret-123' },
    body: JSON.stringify({
      event: 'message.any',
      session: state.channels[0].phone_number_id,
      payload: { id: 'waha-message-1', from: '5511999991111@c.us', body: 'Olá!', ...overrides },
    }),
  }));
}

async function flushAfterCallbacks() {
  for (const callback of state.afterCallbacks.splice(0)) {
    await callback();
  }
}

describe('POST /api/whatsapp/webhooks/waha', () => {
  beforeEach(() => {
    vi.stubEnv('WAHA_WEBHOOK_SECRET', 'test-secret-123');
    state.channels[0].connection_state = 'disconnected';
    state.channels[1].connection_state = 'disconnected';
    state.channels[0].human_fallback_user_id = null;
    state.contacts = [];
    state.conversations = [];
    state.messages = [];
    state.afterCallbacks = [];
    state.dispatchN8nEvent.mockReset();
    state.resolveNextRoundRobinAgent.mockReset().mockResolvedValue(null);
    state.failMessageWrite = false;
    state.raceConversationInsert = false;
  });

  it('assigns a new direct inbound conversation and schedules the Meta n8n event payloads in order', async () => {
    state.resolveNextRoundRobinAgent.mockResolvedValue('agent-next');

    expect((await receiveMessage()).status).toBe(200);
    expect(state.resolveNextRoundRobinAgent).toHaveBeenCalledExactlyOnceWith(expect.anything(), 'acct-1');
    expect(state.conversations[0]).toMatchObject({ assigned_agent_id: 'agent-next' });
    expect(state.dispatchN8nEvent).not.toHaveBeenCalled();

    await flushAfterCallbacks();

    const thread = { conversation_id: 'conv-1', contact_id: 'contact-1' };
    expect(state.dispatchN8nEvent.mock.calls).toEqual([
      [expect.anything(), 'acct-1', 'conversation.created', thread],
      [expect.anything(), 'acct-1', 'message.received', {
        ...thread,
        whatsapp_message_id: 'waha-message-1',
        content_type: 'text',
        text: 'Olá!',
      }],
    ]);
  });

  it('keeps the channel fallback ahead of round robin and emits once per distinct inbound message', async () => {
    state.channels[0].human_fallback_user_id = 'agent-fallback';

    await receiveMessage();
    await receiveMessage();
    await receiveMessage({ id: 'waha-message-2', body: 'Outra mensagem' });
    await flushAfterCallbacks();

    expect(state.resolveNextRoundRobinAgent).not.toHaveBeenCalled();
    expect(state.conversations).toHaveLength(1);
    expect(state.conversations[0]).toMatchObject({ assigned_agent_id: 'agent-fallback', unread_count: 2 });
    expect(state.messages).toHaveLength(2);
    expect(state.dispatchN8nEvent.mock.calls.map(([, , event, data]) => [event, data.whatsapp_message_id])).toEqual([
      ['conversation.created', undefined],
      ['message.received', 'waha-message-1'],
      ['message.received', 'waha-message-2'],
    ]);
  });

  it.each([null, '', '   ', { id: 'nested-id' }])('skips the n8n message event for an unstable WAHA ID (%j)', async (id) => {
    expect((await receiveMessage({ id })).status).toBe(200);
    await flushAfterCallbacks();

    expect(state.messages).toHaveLength(1);
    expect(state.dispatchN8nEvent).toHaveBeenCalledExactlyOnceWith(expect.anything(), 'acct-1', 'conversation.created', {
      conversation_id: 'conv-1', contact_id: 'contact-1',
    });
  });

  it('retries a failed message write without re-emitting conversation creation', async () => {
    state.failMessageWrite = true;
    expect((await receiveMessage()).status).toBe(500);
    await flushAfterCallbacks();
    expect(state.dispatchN8nEvent.mock.calls.map(([, , event]) => event)).toEqual(['conversation.created']);

    state.failMessageWrite = false;
    expect((await receiveMessage()).status).toBe(200);
    await flushAfterCallbacks();
    expect(state.dispatchN8nEvent.mock.calls.map(([, , event]) => event)).toEqual(['conversation.created', 'message.received']);
    expect(state.resolveNextRoundRobinAgent).toHaveBeenCalledTimes(1);
    expect(state.conversations[0]).toMatchObject({ unread_count: 1 });
  });

  it('persists the message on the winning conversation after a concurrent insert', async () => {
    state.raceConversationInsert = true;

    expect((await receiveMessage()).status).toBe(200);
    await flushAfterCallbacks();

    expect(state.conversations).toHaveLength(1);
    expect(state.conversations[0]).toMatchObject({ assigned_agent_id: 'agent-winner', unread_count: 1 });
    expect(state.messages[0]).toMatchObject({ conversation_id: 'conv-1' });
    expect(state.dispatchN8nEvent.mock.calls.map(([, , event]) => event)).toEqual(['message.received']);
  });

  it('keeps a phone-originated direct conversation outside inbound assignment and n8n', async () => {
    expect((await receiveMessage({ fromMe: true, to: '5511999991111@c.us' })).status).toBe(200);
    await flushAfterCallbacks();

    expect(state.conversations[0]).toMatchObject({ assigned_agent_id: null, unread_count: 0 });
    expect(state.resolveNextRoundRobinAgent).not.toHaveBeenCalled();
    expect(state.dispatchN8nEvent).not.toHaveBeenCalled();
  });

  it('rejects requests with invalid webhook secret (401)', async () => {
    const res = await POST(
      new NextRequest('http://localhost:2109/api/whatsapp/webhooks/waha', {
        method: 'POST',
        body: JSON.stringify({ event: 'session.status' }),
      })
    );
    expect(res.status).toBe(401);
  });

  it('rejects the legacy query-string secret even when its value is valid', async () => {
    const res = await POST(
      new NextRequest(
        'http://localhost:2109/api/whatsapp/webhooks/waha?secret=test-secret-123',
        {
          method: 'POST',
          body: JSON.stringify({ event: 'session.status' }),
        }
      )
    );
    expect(res.status).toBe(401);
  });

  it('updates connection_state for the specific named WAHA session on session.status event', async () => {
    const res = await POST(
      new NextRequest(
        'http://localhost:2109/api/whatsapp/webhooks/waha',
        {
          method: 'POST',
          headers: { 'x-waha-webhook-secret': 'test-secret-123' },
          body: JSON.stringify({
            event: 'session.status',
            session: 'account_acct_1_vendas_01_aaaa1111',
            payload: {
              name: 'account_acct_1_vendas_01_aaaa1111',
              status: 'WORKING',
            },
          }),
        }
      )
    );
    expect(res.status).toBe(200);
    expect(state.channels[0].connection_state).toBe('connected');
    expect(state.channels[1].connection_state).toBe('disconnected');
  });

  it('persists inbound WAHA messages with valid schema fields and binds conversation to the named instance channel_id', async () => {
    const res = await POST(
      new NextRequest(
        'http://localhost:2109/api/whatsapp/webhooks/waha',
        {
          method: 'POST',
          headers: { 'x-waha-webhook-secret': 'test-secret-123' },
          body: JSON.stringify({
            id: 'evt_1',
            event: 'message',
            session: 'account_acct_1_suporte_02_bbbb2222',
            payload: {
              id: 'false_5511999991111@c.us_MSG001',
              from: '5511999991111@c.us',
              fromMe: false,
              body: 'Olá, preciso de suporte!',
              _data: { notifyName: 'Carlos Cliente' },
            },
          }),
        }
      )
    );

    expect(res.status).toBe(200);
    expect(state.contacts).toHaveLength(1);
    expect(state.contacts[0]).toMatchObject({
      account_id: 'acct-1',
      user_id: 'user-owner-1',
      phone: '5511999991111',
      name: 'Carlos Cliente',
    });

    expect(state.conversations).toHaveLength(1);
    expect(state.conversations[0]).toMatchObject({
      account_id: 'acct-1',
      user_id: 'user-owner-1',
      channel_id: 'ch-suporte',
      status: 'open',
      last_message_text: 'Olá, preciso de suporte!',
    });

    expect(state.messages).toHaveLength(1);
    expect(state.messages[0]).toMatchObject({
      conversation_id: 'conv-1',
      sender_type: 'customer',
      content_type: 'text',
      content_text: 'Olá, preciso de suporte!',
      message_id: 'false_5511999991111@c.us_MSG001',
      status: 'delivered',
    });
    expect(
      (state.messages[0].metadata as Record<string, unknown>).channel_name
    ).toBe('Suporte 02');
    expect(state.channels[1].connection_state).toBe('connected');
  });

  it('persists Baileys nested conversation text when WAHA does not send body', async () => {
    const res = await POST(
      new NextRequest('http://localhost:2109/api/whatsapp/webhooks/waha', {
        method: 'POST',
        headers: { 'x-waha-webhook-secret': 'test-secret-123' },
        body: JSON.stringify({
          event: 'message',
          session: 'account_acct_1_vendas_01_aaaa1111',
          payload: {
            id: 'false_5511888887777@c.us_MSG_NESTED',
            from: '5511888887777@c.us',
            fromMe: false,
            _data: {
              key: { remoteJid: '5511888887777@c.us' },
              message: { conversation: 'Mensagem recebida pelo WAHA' },
            },
          },
        }),
      }),
    );

    expect(res.status).toBe(200);
    expect(state.messages).toHaveLength(1);
    expect(state.messages[0]).toMatchObject({
      content_type: 'text',
      content_text: 'Mensagem recebida pelo WAHA',
    });
  });

  it('accepts WAHA text when the top-level text field is a string', async () => {
    const res = await POST(
      new NextRequest('http://localhost:2109/api/whatsapp/webhooks/waha', {
        method: 'POST',
        headers: { 'x-waha-webhook-secret': 'test-secret-123' },
        body: JSON.stringify({
          event: 'message.any',
          session: 'account_acct_1_suporte_02_bbbb2222',
          payload: {
            id: 'false_5511777666555@c.us_MSG_TEXT',
            from: '5511777666555@c.us',
            fromMe: false,
            text: 'Texto no formato string',
          },
        }),
      }),
    );

    expect(res.status).toBe(200);
    expect(state.messages[0]?.content_text).toBe('Texto no formato string');
  });

  it('extracts real phone from _data.key.remoteJidAlt when from is @lid, uses customer _data.pushName instead of me.pushName, and rewrites localhost media URLs', async () => {
    const res = await POST(
      new NextRequest(
        'http://localhost:2109/api/whatsapp/webhooks/waha',
        {
          method: 'POST',
          headers: { 'x-waha-webhook-secret': 'test-secret-123' },
          body: JSON.stringify({
            id: 'evt_lid_1',
            event: 'message',
            session: 'account_acct_1_vendas_01_aaaa1111',
            me: {
              id: '554991439451@c.us',
              lid: '43470152564872@lid',
              pushName: 'WooScale | Inteligência Comercial',
            },
            payload: {
              id: 'false_104565810663442@lid_AC38D7801905AB8725E5B6B3A8349CC6',
              from: '104565810663442@lid',
              fromMe: false,
              body: null,
              hasMedia: true,
              media: {
                url: 'http://localhost:3000/api/files/account_acct_1_vendas_01_aaaa1111/AC38D7801905AB8725E5B6B3A8349CC6.jpeg',
                mimetype: 'image/jpeg',
              },
              _data: {
                key: {
                  id: 'AC38D7801905AB8725E5B6B3A8349CC6',
                  fromMe: false,
                  remoteJid: '104565810663442@lid',
                  remoteJidAlt: '554888003260@s.whatsapp.net',
                  addressingMode: 'lid',
                },
                pushName: 'Paulo',
              },
            },
          }),
        }
      )
    );

    expect(res.status).toBe(200);
    expect(state.contacts).toHaveLength(1);
    // Must store the real phone (554888003260) and real customer name (Paulo), NOT the @lid or me.pushName!
    expect(state.contacts[0]).toMatchObject({
      account_id: 'acct-1',
      phone: '5548988003260',
      name: 'Paulo',
    });

    // Must rewrite localhost:3000/api/files/... to our authenticated proxy route
    expect(state.messages).toHaveLength(1);
    expect(state.messages[0]).toMatchObject({
      content_type: 'image',
      media_url:
        '/api/whatsapp/media/waha/account_acct_1_vendas_01_aaaa1111/AC38D7801905AB8725E5B6B3A8349CC6.jpeg',
    });
  });

  it('processes incoming group message with group name, author prefix, and company=Grupo WhatsApp', async () => {
    const res = await POST(
      new NextRequest(
        'http://localhost:2109/api/whatsapp/webhooks/waha',
        {
          method: 'POST',
          headers: { 'x-waha-webhook-secret': 'test-secret-123' },
          body: JSON.stringify({
            event: 'message',
            session: 'account_acct_1_vendas_01_aaaa1111',
            payload: {
              id: 'false_120363405489123766@g.us_ABCD1234',
              from: '120363405489123766@g.us',
              fromMe: false,
              participant: '554899991234@s.whatsapp.net',
              body: 'Olá grupo!',
              _data: {
                key: {
                  remoteJid: '120363405489123766@g.us',
                  participant: '554899991234@s.whatsapp.net',
                  fromMe: false,
                },
                pushName: 'Lucas',
                chat: {
                  name: 'Equipe de Vendas',
                },
              },
            },
          }),
        }
      )
    );

    expect(res.status).toBe(200);
    expect(state.contacts[0]).toMatchObject({ name: 'Equipe de Vendas', phone: '120363405489123766@g.us' });
    expect(state.messages[0]).toMatchObject({ content_text: '[Lucas]: Olá grupo!' });
    expect(state.afterCallbacks).toHaveLength(0);
  });

  it('records outbound messages sent from phone in group as sender_type=agent', async () => {
    const res = await POST(
      new NextRequest(
        'http://localhost:2109/api/whatsapp/webhooks/waha',
        {
          method: 'POST',
          headers: { 'x-waha-webhook-secret': 'test-secret-123' },
          body: JSON.stringify({
            event: 'message.any',
            session: 'account_acct_1_vendas_01_aaaa1111',
            me: {
              id: '554991439451@c.us',
              pushName: 'WooScale',
            },
            payload: {
              id: 'true_120363405489123766@g.us_XYZ999',
              from: '120363405489123766@g.us',
              fromMe: true,
              body: 'Minha resposta pelo celular no grupo',
              _data: {
                key: {
                  remoteJid: '120363405489123766@g.us',
                  fromMe: true,
                },
                chat: {
                  name: 'Equipe de Vendas',
                },
              },
            },
          }),
        }
      )
    );

    expect(res.status).toBe(200);
    expect(state.messages[0]).toMatchObject({ sender_type: 'agent', content_text: 'Minha resposta pelo celular no grupo' });
  });

  it('persists inbound message when payload.message is a Baileys IMessage object and text is inside ephemeralMessage', async () => {
    const res = await POST(
      new NextRequest(
        'http://localhost:2109/api/whatsapp/webhooks/waha',
        {
          method: 'POST',
          headers: { 'x-waha-webhook-secret': 'test-secret-123' },
          body: JSON.stringify({
            event: 'message',
            session: 'account_acct_1_vendas_01_aaaa1111',
            payload: {
              id: 'false_5548988003260@c.us_EPHEM1',
              from: '5548988003260@c.us',
              fromMe: false,
              message: {
                ephemeralMessage: {
                  message: {
                    extendedTextMessage: {
                      text: 'Mensagem temporária em tempo real',
                    },
                  },
                },
              },
              _data: {
                pushName: 'Paulo',
              },
            },
          }),
        }
      )
    );

    expect(res.status).toBe(200);
    expect(state.contacts[0]).toMatchObject({ phone: '5548988003260', name: 'Paulo' });
    expect(state.messages[0]).toMatchObject({ content_text: 'Mensagem temporária em tempo real' });
  });
});
