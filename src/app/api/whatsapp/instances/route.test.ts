import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

type ChannelRow = {
  id: string;
  account_id: string;
  user_id: string;
  provider: string;
  name: string;
  phone_number_id: string;
  connection_state: 'connected' | 'disconnected' | 'error';
  last_error?: string | null;
  created_at: string;
  updated_at: string;
};

const state = vi.hoisted(() => ({
  user: { id: 'user-1', email: 'admin@wootech.com.br' } as {
    id: string;
    email: string;
  } | null,
  accountId: '463f5450-aacd-4b35-98a1-da442c8e2814',
  role: 'admin' as string,
  maxChannels: 3,
  channels: [] as ChannelRow[],
  wahaSessionsState: new Map<
    string,
    { status: string; qr?: string; me?: { id?: string; pushName?: string } }
  >(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: vi.fn(async () => ({ data: { user: state.user } })),
    },
  })),
}));

vi.mock('@/lib/platform/plan-quotas', () => ({
  checkAccountQuota: vi.fn(async (_accountId: string, resource: string) => {
    const current = state.channels.length;
    const limit = state.maxChannels;
    return {
      allowed: current + 1 <= limit,
      resource,
      limit,
      current,
      remaining: Math.max(0, limit - current),
    };
  }),
}));

vi.mock('@/lib/whatsapp/providers/waha-provider', () => ({
  chatId: (to: string) =>
    to.includes('@') ? to.replace(/@s\.whatsapp\.net$/i, '@c.us') : `${to.replace(/\D/g, '')}@c.us`,
  wahaSessions: {
    getProfilePicture: vi.fn(async (name: string) => {
      const existing = state.wahaSessionsState.get(name);
      if (existing?.status === 'WORKING') {
        return { profilePictureURL: `https://pps.whatsapp.net/avatar-${name}.jpg` };
      }
      return null;
    }),
    create: vi.fn(async (name: string) => {
      state.wahaSessionsState.set(name, {
        status: 'STOPPED',
      });
      return { name };
    }),
    start: vi.fn(async (name: string) => {
      const existing = state.wahaSessionsState.get(name);
      if (!existing) {
        const err = Object.assign(new Error('Session not found'), {
          status: 404,
        });
        throw err;
      }
      existing.status = 'SCAN_QR_CODE';
      existing.qr = `data:image/png;base64,QR_FOR_${name}`;
      return { name, status: existing.status };
    }),
    stop: vi.fn(async (name: string) => {
      const existing = state.wahaSessionsState.get(name);
      if (existing) existing.status = 'STOPPED';
      return {};
    }),
    logout: vi.fn(async (name: string) => {
      const existing = state.wahaSessionsState.get(name);
      if (existing) existing.status = 'STOPPED';
      return {};
    }),
    delete: vi.fn(async (name: string) => {
      state.wahaSessionsState.delete(name);
      return {};
    }),
    status: vi.fn(async (name: string) => {
      const existing = state.wahaSessionsState.get(name);
      if (!existing) {
        throw Object.assign(new Error('Not Found'), { status: 404 });
      }
      return { name, status: existing.status, me: existing.me };
    }),
    qr: vi.fn(async (name: string) => {
      const existing = state.wahaSessionsState.get(name);
      return {
        mimetype: 'image/png',
        data: existing?.qr || `data:image/png;base64,QR_FOR_${name}`,
      };
    }),
    screenshot: vi.fn(async (name: string) => ({
      mimetype: 'image/png',
      data: `data:image/png;base64,QR_FOR_${name}`,
    })),
  },
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => ({
    from(table: string) {
      if (table === 'profiles') {
        return {
          select: () => ({
            or: () => ({
              maybeSingle: async () => ({
                data: state.user
                  ? {
                      account_id: state.accountId,
                      account_role: state.role || 'admin',
                    }
                  : null,
              }),
            }),
          }),
        };
      }
      if (table === 'whatsapp_channels') {
        const filters: Record<string, string> = {};
        let pendingInsert: Partial<ChannelRow> | null = null;
        let pendingUpdate: Partial<ChannelRow> | null = null;
        let isDelete = false;

        const matchRows = () =>
          state.channels.filter((row) =>
            Object.entries(filters).every(
              ([k, v]) => (row as Record<string, unknown>)[k] === v
            )
          );

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const builder: any = {
          select: () => builder,
          eq: (col: string, val: string) => {
            filters[col] = val;
            if (pendingUpdate) {
              for (const row of matchRows()) {
                Object.assign(row, pendingUpdate);
              }
            }
            if (isDelete && filters.id && filters.account_id) {
              state.channels = state.channels.filter(
                (r) =>
                  !(r.id === filters.id && r.account_id === filters.account_id)
              );
            }
            return builder;
          },
          order: async () => ({
            data: matchRows(),
            error: null,
          }),
          insert: (payload: Partial<ChannelRow>) => {
            pendingInsert = payload;
            return builder;
          },
          update: (payload: Partial<ChannelRow>) => {
            pendingUpdate = payload;
            return builder;
          },
          delete: () => {
            isDelete = true;
            return builder;
          },
          single: async () => {
            if (pendingInsert) {
              const created: ChannelRow = {
                id: `ch-${state.channels.length + 1}`,
                account_id: String(pendingInsert.account_id),
                user_id: String(pendingInsert.user_id),
                provider: String(pendingInsert.provider || 'waha'),
                name: String(pendingInsert.name),
                phone_number_id: String(pendingInsert.phone_number_id),
                connection_state:
                  (pendingInsert.connection_state as ChannelRow['connection_state']) ||
                  'disconnected',
                last_error: null,
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
              };
              state.channels.push(created);
              return { data: created, error: null };
            }
            return { data: matchRows()[0] ?? null, error: null };
          },
          maybeSingle: async () => ({
            data: matchRows()[0] ?? null,
            error: null,
          }),
          then: (resolve: (val: { data: ChannelRow[]; error: null }) => void) =>
            resolve({ data: matchRows(), error: null }),
        };
        return builder;
      }
      throw new Error(`Unexpected table: ${table}`);
    },
  })),
}));

import { GET, POST, PUT, DELETE } from './route';

describe('/api/whatsapp/instances — Multi-Instance Named WAHA Sessions', () => {
  beforeEach(() => {
    state.user = { id: 'user-1', email: 'admin@wootech.com.br' };
    state.role = 'admin';
    state.maxChannels = 3;
    state.channels = [];
    state.wahaSessionsState.clear();
  });

  it('creates multiple named instances, each with its own isolated WAHA session and QR code', async () => {
    const res1 = await POST(
      new NextRequest('http://localhost:2109/api/whatsapp/instances', {
        method: 'POST',
        body: JSON.stringify({ name: 'Comercial 01' }),
      })
    );
    expect(res1.status).toBe(200);
    const json1 = await res1.json();
    expect(json1.success).toBe(true);
    expect(json1.instance.name).toBe('Comercial 01');
    expect(json1.instance.sessionId).toMatch(
      /^account_463f5450_aac_comercial_01_[a-f0-9]{8}$/
    );
    expect(json1.instance.status).toBe('SCAN_QR_CODE');
    expect(json1.instance.qrCode).toContain(json1.instance.sessionId);

    const res2 = await POST(
      new NextRequest('http://localhost:2109/api/whatsapp/instances', {
        method: 'POST',
        body: JSON.stringify({ name: 'Suporte 02' }),
      })
    );
    expect(res2.status).toBe(200);
    const json2 = await res2.json();
    expect(json2.success).toBe(true);
    expect(json2.instance.name).toBe('Suporte 02');
    expect(json2.instance.sessionId).toMatch(
      /^account_463f5450_aac_suporte_02_[a-f0-9]{8}$/
    );
    // Crucial: sessions and IDs are completely separate
    expect(json2.instance.id).not.toBe(json1.instance.id);
    expect(json2.instance.sessionId).not.toBe(json1.instance.sessionId);
    expect(json2.instance.qrCode).not.toBe(json1.instance.qrCode);
  });

  it('rejects duplicate instance names within the same account (409)', async () => {
    await POST(
      new NextRequest('http://localhost:2109/api/whatsapp/instances', {
        method: 'POST',
        body: JSON.stringify({ name: 'Vendas Matriz' }),
      })
    );

    const dupRes = await POST(
      new NextRequest('http://localhost:2109/api/whatsapp/instances', {
        method: 'POST',
        body: JSON.stringify({ name: 'vendas matriz' }),
      })
    );
    expect(dupRes.status).toBe(409);
    const dupJson = await dupRes.json();
    expect(dupJson.error).toContain('Já existe uma instância chamada');
  });

  it('enforces plan max_channels quota when creating instances (409)', async () => {
    state.maxChannels = 2;
    await POST(
      new NextRequest('http://localhost:2109/api/whatsapp/instances', {
        method: 'POST',
        body: JSON.stringify({ name: 'Instância 1' }),
      })
    );
    await POST(
      new NextRequest('http://localhost:2109/api/whatsapp/instances', {
        method: 'POST',
        body: JSON.stringify({ name: 'Instância 2' }),
      })
    );

    const res3 = await POST(
      new NextRequest('http://localhost:2109/api/whatsapp/instances', {
        method: 'POST',
        body: JSON.stringify({ name: 'Instância 3' }),
      })
    );
    expect(res3.status).toBe(409);
    const json3 = await res3.json();
    expect(json3.error).toContain('Limite do seu plano atingido (2/2');
  });

  it('syncs connection_state in DB when GET detects WORKING status on one instance while keeping others separate', async () => {
    const r1 = await POST(
      new NextRequest('http://localhost:2109/api/whatsapp/instances', {
        method: 'POST',
        body: JSON.stringify({ name: 'Atendimento A' }),
      })
    );
    const i1 = (await r1.json()).instance;

    const r2 = await POST(
      new NextRequest('http://localhost:2109/api/whatsapp/instances', {
        method: 'POST',
        body: JSON.stringify({ name: 'Atendimento B' }),
      })
    );
    const i2 = (await r2.json()).instance;

    // Simulate user scanning QR code ONLY on Atendimento A
    state.wahaSessionsState.set(i1.sessionId, {
      status: 'WORKING',
      me: { id: '5511988887777@c.us', pushName: 'Comercial A' },
    });

    const listRes = await GET();
    const listJson = await listRes.json();
    expect(listJson.instances).toHaveLength(2);

    const fetchedA = listJson.instances.find(
      (x: { id: string }) => x.id === i1.id
    );
    const fetchedB = listJson.instances.find(
      (x: { id: string }) => x.id === i2.id
    );

    expect(fetchedA.status).toBe('WORKING');
    expect(fetchedA.connection_state).toBe('connected');
    expect(fetchedA.me?.id).toBe('5511988887777@c.us');

    expect(fetchedB.status).toBe('SCAN_QR_CODE');
    expect(fetchedB.connection_state).toBe('disconnected');
  });

  it('disconnects, reconnects (even if missing in WAHA), and deletes a single named instance independently', async () => {
    const r1 = await POST(
      new NextRequest('http://localhost:2109/api/whatsapp/instances', {
        method: 'POST',
        body: JSON.stringify({ name: 'Canal 1' }),
      })
    );
    const i1 = (await r1.json()).instance;

    const r2 = await POST(
      new NextRequest('http://localhost:2109/api/whatsapp/instances', {
        method: 'POST',
        body: JSON.stringify({ name: 'Canal 2' }),
      })
    );
    const i2 = (await r2.json()).instance;

    // Disconnect Canal 1
    const discRes = await PUT(
      new NextRequest('http://localhost:2109/api/whatsapp/instances', {
        method: 'PUT',
        body: JSON.stringify({ id: i1.id, action: 'disconnect' }),
      })
    );
    expect(discRes.status).toBe(200);
    expect(state.wahaSessionsState.get(i1.sessionId)?.status).toBe('STOPPED');
    expect(state.wahaSessionsState.get(i2.sessionId)?.status).toBe(
      'SCAN_QR_CODE'
    );

    // Simulate WAHA losing Canal 1 session (404 on start) and verify reconnect re-creates and starts it
    state.wahaSessionsState.delete(i1.sessionId);
    const reconnRes = await PUT(
      new NextRequest('http://localhost:2109/api/whatsapp/instances', {
        method: 'PUT',
        body: JSON.stringify({ id: i1.id, action: 'reconnect' }),
      })
    );
    expect(reconnRes.status).toBe(200);
    const reconnJson = await reconnRes.json();
    expect(reconnJson.instance.status).toBe('SCAN_QR_CODE');
    expect(reconnJson.instance.qrCode).toContain(i1.sessionId);

    // Delete Canal 1 and ensure Canal 2 remains intact
    const delRes = await DELETE(
      new NextRequest(
        `http://localhost:2109/api/whatsapp/instances?id=${i1.id}`,
        { method: 'DELETE' }
      )
    );
    expect(delRes.status).toBe(200);
    expect(state.channels).toHaveLength(1);
    expect(state.channels[0].id).toBe(i2.id);
    expect(state.wahaSessionsState.has(i1.sessionId)).toBe(false);
    expect(state.wahaSessionsState.has(i2.sessionId)).toBe(true);
  });

  it('rejects POST from viewer with 403', async () => {
    state.role = 'viewer';
    const res = await POST(
      new NextRequest('http://localhost:2109/api/whatsapp/instances', {
        method: 'POST',
        body: JSON.stringify({ name: 'Nova Linha' }),
      })
    );
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.success).toBe(false);
  });

  it('rejects DELETE from agent with 403', async () => {
    state.role = 'agent';
    const res = await DELETE(
      new NextRequest(
        'http://localhost:2109/api/whatsapp/instances?id=some-id',
        { method: 'DELETE' }
      )
    );
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.success).toBe(false);
  });

  it('returns profilePictureUrl for connected instances and updates ignore_groups via update_settings', async () => {
    const createdRes = await POST(
      new NextRequest('http://localhost:2109/api/whatsapp/instances', {
        method: 'POST',
        body: JSON.stringify({ name: 'Instância Foto' }),
      })
    );
    const created = (await createdRes.json()).instance;
    state.wahaSessionsState.set(created.sessionId, {
      status: 'WORKING',
      me: { id: '554888003260@c.us', pushName: 'Paulo' },
    });

    const listRes = await GET();
    const listJson = await listRes.json();
    expect(listJson.instances[0].profilePictureUrl).toBe(
      `https://pps.whatsapp.net/avatar-${created.sessionId}.jpg`
    );

    const updRes = await PUT(
      new NextRequest('http://localhost:2109/api/whatsapp/instances', {
        method: 'PUT',
        body: JSON.stringify({
          action: 'update_settings',
          id: created.id,
          ignoreGroups: false,
          agentId: null,
        }),
      })
    );
    expect(updRes.status).toBe(200);
    const updJson = await updRes.json();
    expect(updJson.success).toBe(true);
    expect((state.channels[0] as unknown as { ignore_groups?: boolean }).ignore_groups).toBe(false);
  });
});

