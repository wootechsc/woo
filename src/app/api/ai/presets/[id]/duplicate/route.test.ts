import { describe, it, expect, vi, beforeEach } from 'vitest';
import { POST as duplicatePreset } from './route';

vi.mock('@/lib/auth/account', () => ({
  requireRole: vi.fn(),
  toErrorResponse: (err: unknown) =>
    new Response(JSON.stringify({ error: err instanceof Error ? err.message : 'Error' }), { status: 500 }),
}));

describe('Duplicate Agent Preset API', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('duplicates an existing agent with a new name and clears instance binding to avoid conflicts', async () => {
    const { requireRole } = await import('@/lib/auth/account');

    let insertedPayload: Record<string, unknown> | null = null;

    const mockSupabase = {
      from: vi.fn((table: string) => {
        if (table === 'ai_agent_presets') {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  single: () =>
                    Promise.resolve({
                      data: {
                        id: 'source-agent-1',
                        name: 'Corretor ImobIA',
                        niche: 'Imobiliária',
                        category: 'local_business',
                        avatar_emoji: '🏢',
                        system_prompt: 'Prompt do corretor',
                        company_pitch: 'Imóveis de alto padrão',
                        flow_id: 'flow-triagem-1',
                        supported_channels: ['whatsapp', 'webchat'],
                        human_delay_enabled: true,
                        typing_speed_wpm: 50,
                      },
                      error: null,
                    }),
                }),
              }),
            }),
            insert: (payload: Record<string, unknown>) => {
              insertedPayload = payload;
              return {
                select: () => ({
                  single: () =>
                    Promise.resolve({
                      data: {
                        id: 'duplicated-agent-2',
                        ...payload,
                      },
                      error: null,
                    }),
                }),
              };
            },
          };
        }
        return {};
      }),
    };

    vi.mocked(requireRole).mockResolvedValue({
      supabase: mockSupabase,
      accountId: 'acc-123',
      userId: 'user-123',
    } as unknown as Awaited<ReturnType<typeof requireRole>>);

    const req = new Request('http://localhost/api/ai/presets/source-agent-1/duplicate', {
      method: 'POST',
    });

    const res = await duplicatePreset(req, {
      params: Promise.resolve({ id: 'source-agent-1' }),
    });

    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.preset).toBeDefined();
    expect(data.preset.name).toBe('Corretor ImobIA (Cópia)');
    expect(insertedPayload).not.toBeNull();
    const payload = insertedPayload as unknown as Record<string, unknown>;
    expect(payload.whatsapp_channel_id).toBeNull();
    expect(payload.whatsapp_channel_ids).toEqual([]);
    expect(payload.flow_id).toBe('flow-triagem-1');
    expect(payload.supported_channels).toEqual(['whatsapp', 'webchat']);
  });
});
