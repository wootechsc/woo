import { createHmac } from 'node:crypto';

export type EdgeProvisioningResult = {
  status: 'active' | 'pending' | 'failed';
  message?: string;
};

/**
 * Publishes a host in the edge gateway. The gateway owns DNS/TLS and must be
 * idempotent: the same host can safely be sent again after a retry.
 */
export async function provisionResellerDomain(input: {
  domain: string;
  resellerId: string;
}): Promise<EdgeProvisioningResult> {
  const endpoint = process.env.EDGE_DOMAIN_PROVISIONER_URL?.trim();
  if (!endpoint) {
    return {
      status: 'pending',
      message: 'Domínio salvo; provisionador de edge ainda não configurado.',
    };
  }

  const body = JSON.stringify({
    action: 'upsert',
    domain: input.domain,
    resellerId: input.resellerId,
    target: process.env.EDGE_DOMAIN_TARGET ?? 'woocrm-app:3000',
    tls: { enabled: true, resolver: process.env.EDGE_TLS_RESOLVER ?? 'letsencrypt' },
  });
  const secret = process.env.EDGE_DOMAIN_PROVISIONER_SECRET ?? '';
  const signature = secret
    ? createHmac('sha256', secret).update(body).digest('hex')
    : '';

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(signature ? { 'x-woodesk-signature': signature } : {}),
      },
      body,
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      return { status: 'failed', message: `edge respondeu HTTP ${response.status}` };
    }
    const responseBody = (await response.json().catch(() => null)) as {
      status?: unknown;
      message?: unknown;
    } | null;
    const status = responseBody?.status;
    if (status === 'pending' || status === 'failed') {
      return {
        status,
        message: typeof responseBody?.message === 'string' ? responseBody.message : undefined,
      };
    }
    return { status: 'active', message: typeof responseBody?.message === 'string' ? responseBody.message : undefined };
  } catch (error) {
    return {
      status: 'failed',
      message: error instanceof Error ? error.message : 'falha ao contactar o edge',
    };
  }
}
