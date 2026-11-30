import { NextResponse } from 'next/server';

import { toErrorResponse } from '@/lib/auth/account';
import {
  checkRateLimit,
  rateLimitResponse,
  RATE_LIMITS,
} from '@/lib/rate-limit';
import { requireResellerSuperAdmin } from '@/lib/resellers/auth';
import { resellerAdminClient } from '@/lib/resellers/admin-client';
import { provisionResellerDomain } from '@/lib/tenancy/edge-provisioning';

export const runtime = 'nodejs';

const HOSTNAME_PATTERN =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

function normalizeDomain(value: unknown): string {
  if (typeof value !== 'string') throw new Error('domain must be a string');
  const domain = value.trim().toLowerCase().replace(/\.$/, '');
  if (
    !HOSTNAME_PATTERN.test(domain) ||
    domain === 'localhost' ||
    domain.endsWith('.localhost')
  ) {
    throw new Error('domain must be a valid public hostname');
  }
  return domain;
}

export async function GET(request: Request) {
  try {
    const ctx = await requireResellerSuperAdmin();
    const accountId = new URL(request.url).searchParams.get('account_id');
    let query = resellerAdminClient()
      .from('tenant_hosts')
      .select('host, status, last_error, provisioned_at')
      .eq('reseller_id', ctx.resellerId)
      .eq('kind', 'reseller');
    if (accountId) query = query.eq('account_id', accountId);
    else query = query.is('account_id', null);
    const { data, error } = await query.order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (error) throw error;
    return NextResponse.json({
      domain: data?.host ?? null,
      status: data?.status ?? null,
      error: data?.last_error ?? null,
      provisionedAt: data?.provisioned_at ?? null,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PUT(request: Request) {
  try {
    const ctx = await requireResellerSuperAdmin();
    const limit = checkRateLimit(
      `reseller:domain:${ctx.userId}`,
      RATE_LIMITS.adminAction
    );
    if (!limit.success) return rateLimitResponse(limit);
    const body = (await request.json().catch(() => null)) as {
      domain?: unknown;
      account_id?: unknown;
    } | null;
    const domain = normalizeDomain(body?.domain);
    const accountId = typeof body?.account_id === 'string' ? body.account_id.trim() : null;
    const admin = resellerAdminClient();
    if (accountId) {
      const { data: account } = await admin
        .from('accounts')
        .select('id')
        .eq('id', accountId)
        .eq('reseller_id', ctx.resellerId)
        .maybeSingle();
      if (!account) {
        return NextResponse.json({ error: 'A conta não pertence a esta revenda.' }, { status: 403 });
      }
    }
    const { data: conflict } = await admin
      .from('tenant_hosts')
      .select('reseller_id, account_id')
      .eq('host', domain)
      .maybeSingle();
    if (
      conflict &&
      (conflict.reseller_id !== ctx.resellerId || (conflict.account_id ?? null) !== accountId)
    ) {
      return NextResponse.json(
        { error: 'Este domínio já está em uso.' },
        { status: 409 }
      );
    }
    const { data: hostRow, error } = await admin
      .from('tenant_hosts')
      .upsert({ host: domain, reseller_id: ctx.resellerId, account_id: accountId, kind: 'reseller', status: 'pending', last_error: null }, { onConflict: 'host' })
      .select('host, account_id')
      .single();
    if (error) throw error;
    if (!hostRow) throw new Error('Não foi possível registrar o domínio.');
    const edge = await provisionResellerDomain({ domain, resellerId: ctx.resellerId });
    const status = edge.status;
    const { error: statusError } = await admin
      .from('tenant_hosts')
      .update({ status, last_error: edge.message ?? null, provisioned_at: status === 'active' ? new Date().toISOString() : null, updated_at: new Date().toISOString() })
      .eq('host', hostRow.host);
    if (statusError) throw statusError;
    if (status === 'active') {
      const oldHosts = admin
        .from('tenant_hosts')
        .update({ status: 'disabled', updated_at: new Date().toISOString(), last_error: 'Substituído por um novo domínio.' })
        .eq('reseller_id', ctx.resellerId)
        .eq('kind', 'reseller')
        .neq('host', hostRow.host);
      if (accountId) oldHosts.eq('account_id', accountId);
      else oldHosts.is('account_id', null);
      const { error: oldHostError } = await oldHosts;
      if (oldHostError) throw oldHostError;
    }
    return NextResponse.json({ domain, status, message: edge.message ?? null });
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('domain'))
      return NextResponse.json({ error: err.message }, { status: 400 });
    return toErrorResponse(err);
  }
}
