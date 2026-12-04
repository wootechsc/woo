import { createHmac } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const maybeSingleMock = vi.fn();
const updateResultMock = vi.fn();
const upsertResultMock = vi.fn();

vi.mock('@/lib/flows/admin-client', () => ({
  supabaseAdmin: vi.fn(() => ({
    from: vi.fn(() => ({
      select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: maybeSingleMock }) }) }),
      update: () => ({
        eq: () => ({ neq: () => ({ select: updateResultMock }) }),
      }),
      upsert: () => ({
        select: () => ({ maybeSingle: upsertResultMock }),
      }),
    })),
  })),
}));

vi.mock('@/lib/flows/payment-resume', () => ({
  resumeFlowRunAfterPayment: vi.fn().mockResolvedValue(undefined),
}));

import { POST } from './route';
import { resumeFlowRunAfterPayment } from '@/lib/flows/payment-resume';

const SECRET = 'abacatepay-webhook-secret';

function request(body: unknown, signature?: string | null) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (signature) headers['x-webhook-signature'] = signature;
  return new Request('http://localhost/api/payments/webhooks/abacatepay', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
}

function signedRequest(body: unknown) {
  const payload = JSON.stringify(body);
  return request(body, createHmac('sha256', SECRET).update(payload).digest('hex'));
}

describe('AbacatePay webhook route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.ABACATEPAY_WEBHOOK_SECRET = SECRET;
    maybeSingleMock.mockResolvedValue({
      data: { id: 'pay-1', status: 'PENDING', flow_run_id: 'run-1', amount_cents: 1000 },
      error: null,
    });
    updateResultMock.mockResolvedValue({ data: [{ id: 'pay-1' }], error: null });
    upsertResultMock.mockResolvedValue({ data: { id: 'rev-1' }, error: null });
  });

  it('rejects unsigned requests', async () => {
    const res = await POST(request({ event: 'billing.paid', data: { id: 'billing-1' } }));
    expect(res.status).toBe(401);
    expect(resumeFlowRunAfterPayment).not.toHaveBeenCalled();
  });

  it('rejects tampered payloads', async () => {
    const payload = { event: 'billing.paid', data: { id: 'billing-1' } };
    const signature = createHmac('sha256', SECRET).update(JSON.stringify(payload)).digest('hex');
    const res = await POST(request({ ...payload, event: 'billing.refunded' }, signature));
    expect(res.status).toBe(401);
  });

  it('resumes the flow only once for a paid transition', async () => {
    const payload = { event: 'billing.paid', data: { id: 'billing-1' } };
    const first = await POST(signedRequest(payload));
    expect(first.status).toBe(200);
    expect(resumeFlowRunAfterPayment).toHaveBeenCalledTimes(1);

    updateResultMock.mockResolvedValue({ data: [], error: null });
    const retry = await POST(signedRequest(payload));
    expect(retry.status).toBe(200);
    expect(resumeFlowRunAfterPayment).toHaveBeenCalledTimes(1);
  });

  it('fails closed in production without a configured secret', async () => {
    delete process.env.ABACATEPAY_WEBHOOK_SECRET;
    vi.stubEnv('NODE_ENV', 'production');
    try {
      const res = await POST(request({ event: 'billing.paid' }));
      expect(res.status).toBe(503);
    } finally {
      vi.unstubAllEnvs();
      process.env.ABACATEPAY_WEBHOOK_SECRET = SECRET;
    }
  });
});
