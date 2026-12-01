import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError } from '@/lib/auth/account';

const mocks = vi.hoisted(() => ({
  getCurrentAccount: vi.fn(),
  requireRole: vi.fn(),
  getEffectiveAccountModules: vi.fn(),
  setAccountModuleEnabled: vi.fn(),
  setAccountModulesBatch: vi.fn(),
  applyNicheModules: vi.fn(),
  seedSegmentResources: vi.fn(),
  accountSegment: 'generico',
  onboardingCompletedAt: '2026-01-01T00:00:00Z' as string | null,
  accountUpdate: vi.fn(),
}));

vi.mock('@/lib/auth/account', async () => {
  const actual = await vi.importActual<typeof import('@/lib/auth/account')>('@/lib/auth/account');
  return {
    ...actual,
    getCurrentAccount: mocks.getCurrentAccount,
    requireRole: mocks.requireRole,
  };
});

vi.mock('@/lib/saas/modules', async () => {
  const actual = await vi.importActual<typeof import('@/lib/saas/modules')>('@/lib/saas/modules');
  return {
    ...actual,
    getEffectiveAccountModules: mocks.getEffectiveAccountModules,
    setAccountModuleEnabled: mocks.setAccountModuleEnabled,
    setAccountModulesBatch: mocks.setAccountModulesBatch,
    applyNicheModules: mocks.applyNicheModules,
  };
});

vi.mock('@/lib/segments/seeding', () => ({
  seedSegmentResources: mocks.seedSegmentResources,
}));

function makeSupabase() {
  return {
    from: (table: string) => {
      if (table === 'accounts') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  segment: mocks.accountSegment,
                  onboarding_completed_at: mocks.onboardingCompletedAt,
                },
                error: null,
              }),
            }),
          }),
          update: (values: Record<string, unknown>) => {
            mocks.accountUpdate(values);
            if (typeof values.segment === 'string') {
              mocks.accountSegment = values.segment;
            }
            if (values.onboarding_completed_at) {
              mocks.onboardingCompletedAt = String(values.onboarding_completed_at);
            }
            return {
              eq: async () => ({ error: null }),
            };
          },
        };
      }
      return {};
    },
  };
}

const { GET, PATCH } = await import('./route');

describe('/api/account/modules', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.accountSegment = 'imobiliarias';
    mocks.onboardingCompletedAt = '2026-01-01T00:00:00Z';
    const sb = makeSupabase();
    mocks.getCurrentAccount.mockResolvedValue({
      supabase: sb,
      userId: 'u-1',
      accountId: 'acc-1',
      role: 'owner',
    });
    mocks.requireRole.mockResolvedValue({
      supabase: sb,
      userId: 'u-1',
      accountId: 'acc-1',
      role: 'owner',
    });
    mocks.getEffectiveAccountModules.mockResolvedValue([
      {
        code: 'crm',
        name: 'CRM',
        description: null,
        category: 'core',
        isCore: true,
        entitledByPlan: true,
        enabledByAccount: true,
        effectiveEnabled: true,
        source: 'core',
      },
      {
        code: 'real_estate',
        name: 'ImobIA',
        description: null,
        category: 'vertical',
        isCore: false,
        entitledByPlan: true,
        enabledByAccount: true,
        effectiveEnabled: true,
        source: 'preset',
      },
    ]);
  });

  it('GET returns segment, effective modules and activeVerticals', async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.segment).toBe('imobiliarias');
    expect(json.onboardingCompleted).toBe(true);
    expect(json.activeModuleCodes).toEqual(['crm', 'real_estate']);
    expect(json.activeVerticals.map((v: { slug: string }) => v.slug)).toEqual(['imob']);
  });

  it('PATCH rejects non-admin callers', async () => {
    mocks.requireRole.mockRejectedValue(new ForbiddenError('Insufficient role'));
    const req = new Request('http://localhost/api/account/modules', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ moduleCode: 'prospecting', enabled: true }),
    });
    const res = await PATCH(req);
    expect(res.status).toBe(403);
  });

  it('PATCH rejects tenant attempts to toggle modules with 403', async () => {
    const singleReq = new Request('http://localhost/api/account/modules', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ moduleCode: 'crm', enabled: false }),
    });
    const singleRes = await PATCH(singleReq);
    expect(singleRes.status).toBe(403);

    const batchReq = new Request('http://localhost/api/account/modules', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabledModules: ['crm', 'real_estate'] }),
    });
    const batchRes = await PATCH(batchReq);
    expect(batchRes.status).toBe(403);

    expect(mocks.setAccountModuleEnabled).not.toHaveBeenCalled();
    expect(mocks.setAccountModulesBatch).not.toHaveBeenCalled();
  });

  it('PATCH updates segment and seeds segment resources without mutating account modules', async () => {
    const req = new Request('http://localhost/api/account/modules', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        segment: 'vendas_b2b',
        applyPreset: true,
        completeOnboarding: true,
      }),
    });

    const res = await PATCH(req);
    expect(res.status).toBe(200);
    expect(mocks.accountUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        segment: 'vendas_b2b',
        onboarding_completed_at: expect.any(String),
      })
    );
    expect(mocks.applyNicheModules).not.toHaveBeenCalled();
    expect(mocks.seedSegmentResources).toHaveBeenCalled();
  });

  it('PATCH rejects invalid segment', async () => {
    const req = new Request('http://localhost/api/account/modules', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ segment: 'segmento_invalido' }),
    });
    const res = await PATCH(req);
    expect(res.status).toBe(400);
  });
});
