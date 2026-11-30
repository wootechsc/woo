import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Secret } from '@/lib/crypto/secrets';
import {
  __clearTenantResolverCacheForTests,
  hashUrl,
  normalizeHost,
  resolveTenantByHost,
} from './tenant-resolver';

const db = vi.hoisted(() => {
  const state: {
    row: Record<string, unknown> | null;
    lookups: number;
    failQuery: boolean;
  } = { row: null, lookups: 0, failQuery: false };

  const from = (_table: string): unknown => {
    let expectedHost: string | null = null;
    const builder: Record<string, unknown> = {
      select: () => builder,
      eq: (_column: string, value: string) => {
        expectedHost = value;
        return builder;
      },
      maybeSingle: async () => {
        state.lookups += 1;
        if (state.failQuery) {
          return { data: null, error: { message: 'query failed' } };
        }
        if (state.row && state.row.host === expectedHost) {
          return { data: { ...state.row }, error: null };
        }
        return { data: null, error: null };
      },
    };
    return builder;
  };

  return { state, from };
});

const ds = vi.hoisted(() => ({
  getDataSource: vi.fn(),
}));

vi.mock('@/lib/resellers/admin-client', () => ({
  resellerAdminClient: () => ({ from: db.from }),
}));

vi.mock('@/lib/resellers/data-source', () => ({
  getDataSource: ds.getDataSource,
}));

const RESELLER = 'res-11111111-2222-3333-4444-555555555555';

beforeEach(() => {
  __clearTenantResolverCacheForTests();
  db.state.row = null;
  db.state.lookups = 0;
  db.state.failQuery = false;
  ds.getDataSource.mockReset();
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://platform.supabase.co';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'platform-anon-key';
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('resolveTenantByHost', () => {
  it('resolves a reseller host into its own tenant context', async () => {
    db.state.row = {
      host: 'crm.example.com',
      reseller_id: RESELLER,
      account_id: null,
      kind: 'reseller',
    };
    ds.getDataSource.mockResolvedValue({
      resellerId: RESELLER,
      supabaseUrl: 'https://1.1.1.1',
      supabaseAnonKey: new Secret('tenant-anon-key'),
      supabaseServiceRoleKey: new Secret('tenant-service-key'),
      storageProvider: 'supabase',
      minio: null,
      status: 'ok',
      lastTestedAt: null,
      updatedAt: '2026-01-01T00:00:00Z',
    });

    const context = await resolveTenantByHost('CRM.Example.com:8443');

    expect(context).not.toBeNull();
    expect(context?.kind).toBe('reseller');
    expect(context?.resellerId).toBe(RESELLER);
    expect(context?.host).toBe('crm.example.com');
    expect(context?.supabaseUrl).toBe('https://1.1.1.1');
    expect(context?.anonKey.reveal()).toBe('tenant-anon-key');
    expect(ds.getDataSource).toHaveBeenCalledTimes(1);
    expect(ds.getDataSource).toHaveBeenCalledWith(RESELLER);
  });

  it('returns a platform context backed by env for platform hosts', async () => {
    db.state.row = {
      host: 'app.example.com',
      reseller_id: null,
      account_id: null,
      kind: 'platform',
    };

    const context = await resolveTenantByHost('app.example.com');

    expect(context?.kind).toBe('platform');
    expect(context?.resellerId).toBeNull();
    expect(context?.supabaseUrl).toBe('https://platform.supabase.co');
    expect(context?.anonKey.reveal()).toBe('platform-anon-key');
    expect(ds.getDataSource).not.toHaveBeenCalled();
  });

  it('returns null for an unknown host', async () => {
    const context = await resolveTenantByHost('unknown.example.com');

    expect(context).toBeNull();
    expect(db.state.lookups).toBe(1);
  });

  it('caches resolutions for the TTL window', async () => {
    vi.useFakeTimers();
    db.state.row = {
      host: 'crm.example.com',
      reseller_id: RESELLER,
      kind: 'reseller',
    };
    ds.getDataSource.mockResolvedValue({
      resellerId: RESELLER,
      supabaseUrl: 'https://1.1.1.1',
      supabaseAnonKey: new Secret('tenant-anon-key'),
      supabaseServiceRoleKey: new Secret('tenant-service-key'),
      storageProvider: 'supabase',
      minio: null,
      status: 'ok',
      lastTestedAt: null,
      updatedAt: '2026-01-01T00:00:00Z',
    });

    const first = await resolveTenantByHost('crm.example.com');
    const second = await resolveTenantByHost('crm.example.com');

    expect(first).not.toBeNull();
    expect(second).toBe(first);
    expect(db.state.lookups).toBe(1);

    vi.advanceTimersByTime(60_001);

    const third = await resolveTenantByHost('crm.example.com');
    expect(third).not.toBeNull();
    expect(db.state.lookups).toBe(2);
  });

  it('returns null when the data source URL is blocked by the SSRF guard', async () => {
    db.state.row = {
      host: 'evil.example.com',
      reseller_id: RESELLER,
      kind: 'reseller',
    };
    ds.getDataSource.mockResolvedValue({
      resellerId: RESELLER,
      supabaseUrl: 'http://10.0.0.1',
      supabaseAnonKey: new Secret('tenant-anon-key'),
      supabaseServiceRoleKey: new Secret('tenant-service-key'),
      storageProvider: 'supabase',
      minio: null,
      status: 'ok',
      lastTestedAt: null,
      updatedAt: '2026-01-01T00:00:00Z',
    });

    const context = await resolveTenantByHost('evil.example.com');

    expect(context).toBeNull();
    expect(console.error).toHaveBeenCalled();
  });

  it('preserves the optional account scope from the host registry', async () => {
    db.state.row = {
      host: 'client.example.com',
      reseller_id: RESELLER,
      account_id: 'account-1',
      kind: 'reseller',
      status: 'active',
    };
    ds.getDataSource.mockResolvedValue({
      resellerId: RESELLER,
      supabaseUrl: 'https://1.1.1.1',
      supabaseAnonKey: new Secret('tenant-anon-key'),
      supabaseServiceRoleKey: new Secret('tenant-service-key'),
      storageProvider: 'supabase',
      minio: null,
      status: 'ok',
      lastTestedAt: null,
      updatedAt: '2026-01-01T00:00:00Z',
    });

    const context = await resolveTenantByHost('client.example.com');

    expect(context?.accountId).toBe('account-1');
  });

  it('returns null without a lookup when the host is empty', async () => {
    const context = await resolveTenantByHost('  :8080 ');

    expect(context).toBeNull();
    expect(db.state.lookups).toBe(0);
  });
});

describe('normalizeHost', () => {
  it('lowercases, strips the port and trailing dot', () => {
    expect(normalizeHost(' CRM.Example.com:3000. ')).toBe('crm.example.com');
    expect(normalizeHost('crm.example.com')).toBe('crm.example.com');
  });
});

describe('hashUrl', () => {
  it('produces a stable sha256 hex digest', () => {
    const hash = hashUrl('https://tenant.supabase.co');
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hashUrl('https://tenant.supabase.co')).toBe(hash);
    expect(hashUrl('https://other.supabase.co')).not.toBe(hash);
  });
});
