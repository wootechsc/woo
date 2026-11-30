import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET as getPresets } from './route';
import { POST as applyPreset } from './apply/route';

type TestPayload = Record<string, unknown>;

vi.mock('@/lib/auth/account', () => ({
  requireRole: vi.fn(),
  toErrorResponse: (err: unknown) =>
    new Response(JSON.stringify({ error: err instanceof Error ? err.message : 'Error' }), { status: 500 }),
}));

describe('AI Agent Presets & Templates API', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('GET /api/ai/presets returns built-in templates and saved presets', async () => {
    const { requireRole } = await import('@/lib/auth/account');
    const mockSelectPresets = vi.fn().mockReturnValue({
      eq: vi.fn().mockReturnValue({
        order: vi.fn().mockReturnValue({
          order: vi.fn().mockResolvedValue({
            data: [
              {
                id: 'preset-1',
                name: 'Meu Agente Teste',
                niche: 'Odonto',
              },
            ],
            error: null,
          }),
        }),
      }),
    });

    const mockSelectChannels = vi.fn().mockReturnValue({
      eq: vi.fn().mockReturnValue({
        order: vi.fn().mockResolvedValue({
          data: [
            {
              id: 'chan-1',
              name: 'WhatsApp Principal',
              provider: 'waha',
              connection_state: 'connected',
            },
          ],
          error: null,
        }),
      }),
    });

    const mockSelectFlows = vi.fn().mockReturnValue({
      eq: vi.fn().mockReturnValue({
        order: vi.fn().mockResolvedValue({
          data: [
            {
              id: 'flow-1',
              name: 'Triagem Inicial',
              status: 'active',
              trigger_type: 'first_inbound_message',
            },
          ],
          error: null,
        }),
      }),
    });

    vi.mocked(requireRole).mockResolvedValue({
      supabase: {
        from: vi.fn((table: string) => {
          if (table === 'ai_agent_presets') {
            return { select: mockSelectPresets };
          }
          if (table === 'whatsapp_channels') {
            return { select: mockSelectChannels };
          }
          if (table === 'flows') {
            return { select: mockSelectFlows };
          }
          return {};
        }),
      },
      accountId: 'acc-123',
      userId: 'user-123',
    } as unknown as Awaited<ReturnType<typeof requireRole>>);

    const res = await getPresets();
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(Array.isArray(data.builtIn)).toBe(true);
    expect(data.builtIn.length).toBeGreaterThanOrEqual(20);
    expect(data.saved.length).toBe(1);
    expect(data.saved[0].name).toBe('Meu Agente Teste');
    expect(data.channels.length).toBe(1);
    expect(data.flows.length).toBe(1);
    expect(data.flows[0].name).toBe('Triagem Inicial');
  });

  it('POST /api/ai/presets/apply applies a template, saves preset and links instance', async () => {
    const { requireRole } = await import('@/lib/auth/account');

    let updatedAiConfig: TestPayload | null = null;
    let updatedSdr: TestPayload | null = null;
    let insertedPreset: TestPayload | null = null;
    let updatedChannel: TestPayload | null = null;

    const mockSupabase = {
      from: (table: string) => {
        if (table === 'ai_agent_presets') {
          return {
            insert: (payload: TestPayload) => {
              insertedPreset = payload;
              return {
                select: () => ({
                  single: () => Promise.resolve({ data: { id: 'preset-created-1' }, error: null }),
                }),
              };
            },
          };
        }
        if (table === 'whatsapp_channels') {
          return {
            update: (payload: TestPayload) => {
              updatedChannel = payload;
              return {
                eq: () => ({
                  eq: () => Promise.resolve({ error: null }),
                }),
                in: () => ({
                  eq: () => Promise.resolve({ error: null }),
                }),
              };
            },
          };
        }
        if (table === 'ai_configs') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: () => Promise.resolve({ data: { id: 'ai-cfg-1', provider: 'freellm' } }),
              }),
            }),
            update: (payload: TestPayload) => {
              updatedAiConfig = payload;
              return { eq: () => Promise.resolve({ error: null }) };
            },
          };
        }
        if (table === 'sdr_configurations') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: () => Promise.resolve({ data: { id: 'sdr-cfg-1', handoff_rules: { min_bant_score: 75 } } }),
              }),
            }),
            update: (payload: TestPayload) => {
              updatedSdr = payload;
              return { eq: () => Promise.resolve({ error: null }) };
            },
          };
        }
        if (table === 'conversations') {
          return {
            update: () => ({
              in: () => ({
                eq: () => Promise.resolve({ error: null }),
              }),
            }),
          };
        }
        return {};
      },
    };

    vi.mocked(requireRole).mockResolvedValue({
      supabase: mockSupabase,
      accountId: 'acc-123',
      userId: 'user-123',
    } as unknown as Awaited<ReturnType<typeof requireRole>>);

    const request = new Request('http://localhost/api/ai/presets/apply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        templateId: 'local_dental_clinic',
        name: 'Dra. Beatriz - OdontoPrime',
        whatsapp_channel_id: 'chan-123',
      }),
    });

    const res = await applyPreset(request);
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.success).toBe(true);
    expect(insertedPreset).toBeDefined();
    const inserted = insertedPreset as unknown as TestPayload;
    const channel = updatedChannel as unknown as TestPayload;
    const aiConfig = updatedAiConfig as unknown as TestPayload;
    const sdr = updatedSdr as unknown as TestPayload;
    expect(inserted.name).toBe('Dra. Beatriz - OdontoPrime');
    expect(inserted.whatsapp_channel_id).toBe('chan-123');
    expect(updatedChannel).toBeDefined();
    expect(channel.ai_agent_id).toBe('preset-created-1');
    expect(updatedAiConfig).toBeDefined();
    expect(aiConfig.is_active).toBe(true);
    expect(updatedSdr).toBeDefined();
    expect(sdr.is_active).toBe(true);
    expect(sdr.agent_name).toBe('Dra. Beatriz - OdontoPrime');
  });
});
