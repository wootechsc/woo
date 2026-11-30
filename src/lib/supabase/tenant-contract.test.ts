import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  TENANT_COOKIE_NAME,
  TENANT_HEADER_ANON_KEY,
  TENANT_HEADER_SUPABASE_URL,
  encodeTenantCookie,
} from '@/lib/tenancy/tenant-propagation';

const captured: Array<{ url: string; key: string }> = [];

vi.mock('@/lib/tenancy/tenant-resolver', () => ({
  resolveSupabaseConnection: async (host: string) => host === 'reseller.example.com'
    ? { url: 'https://tenant.supabase.co', anonKey: 'tenant-anon-key' }
    : { url: process.env.NEXT_PUBLIC_SUPABASE_URL, anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY },
}));

vi.mock('@supabase/ssr', () => ({
  createBrowserClient: (url: string, key: string) => {
    captured.push({ url, key });
    return { __kind: 'browser', url, key };
  },
  createServerClient: (url: string, key: string) => {
    captured.push({ url, key });
    return { __kind: 'server', url, key };
  },
}));

const headerState = vi.hoisted(() => ({
  values: new Map<string, string>(),
}));

vi.mock('next/headers', () => ({
  cookies: async () => ({
    getAll: () => [],
    set: () => undefined,
  }),
  headers: async () => ({
    get: (name: string) => headerState.values.get(name.toLowerCase()) ?? null,
  }),
}));

import { createClient as createBrowserFactory } from './client';
import { createClient as createServerFactory } from './server';

beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://env.supabase.co';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'env-anon-key';
  captured.length = 0;
  headerState.values.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('server factory — trusted host resolution', () => {
  it('falls back to env when there is no reseller host', async () => {
    await createServerFactory();

    expect(captured).toEqual([
      { url: 'https://env.supabase.co', key: 'env-anon-key' },
    ]);
  });

  it('uses the reseller resolved by host', async () => {
    headerState.values.set('host', 'reseller.example.com');

    await createServerFactory();

    expect(captured).toEqual([
      { url: 'https://tenant.supabase.co', key: 'tenant-anon-key' },
    ]);
  });

  it('ignores untrusted tenant headers even outside the proxy matcher', async () => {
    headerState.values.set(TENANT_HEADER_SUPABASE_URL, 'https://untrusted.invalid');
    headerState.values.set(TENANT_HEADER_ANON_KEY, 'untrusted');

    await createServerFactory();

    expect(captured).toEqual([
      { url: 'https://env.supabase.co', key: 'env-anon-key' },
    ]);
  });
});

describe('browser factory — woodesk-tenant cookie', () => {
  it('falls back to env when the tenant cookie is absent', () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://env-absent.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'env-absent-anon-key';
    vi.stubGlobal('document', { cookie: 'other=value' });

    createBrowserFactory();

    expect(captured).toEqual([
      { url: 'https://env-absent.supabase.co', key: 'env-absent-anon-key' },
    ]);
  });

  it('uses the tenant cookie when it parses', () => {
    const value = encodeTenantCookie({
      u: 'https://cookie.supabase.co',
      a: 'cookie-anon-key',
    });
    vi.stubGlobal('document', {
      cookie: `session=abc; ${TENANT_COOKIE_NAME}=${value}; theme=dark`,
    });

    createBrowserFactory();

    expect(captured).toEqual([
      { url: 'https://cookie.supabase.co', key: 'cookie-anon-key' },
    ]);
  });

  it('falls back to env on an invalid tenant cookie', () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://env-invalid.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'env-invalid-anon-key';
    vi.stubGlobal('document', {
      cookie: `${TENANT_COOKIE_NAME}=%%%not-base64url%%%`,
    });

    createBrowserFactory();

    expect(captured).toEqual([
      { url: 'https://env-invalid.supabase.co', key: 'env-invalid-anon-key' },
    ]);
  });

  it('falls back to env on a structurally invalid tenant cookie payload', () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://env-struct.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'env-struct-anon-key';
    const value = Buffer.from(JSON.stringify({ u: 'https://x.supabase.co' })).toString(
      'base64url',
    );
    vi.stubGlobal('document', {
      cookie: `${TENANT_COOKIE_NAME}=${value}`,
    });

    createBrowserFactory();

    expect(captured).toEqual([
      { url: 'https://env-struct.supabase.co', key: 'env-struct-anon-key' },
    ]);
  });

  it('uses runtime config injected from the container stack when build-time env is empty', () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = '';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = '';
    vi.stubGlobal('document', { cookie: '' });
    vi.stubGlobal('window', {
      __WOOCRM_RUNTIME_CONFIG__: {
        supabaseUrl: 'https://stack-runtime.supabase.co',
        supabaseAnonKey: 'stack-runtime-anon-key',
      },
    });

    createBrowserFactory();

    expect(captured).toEqual([
      { url: 'https://stack-runtime.supabase.co', key: 'stack-runtime-anon-key' },
    ]);
  });

  it('keeps tenant cookie precedence over runtime stack config', () => {
    const value = encodeTenantCookie({
      u: 'https://reseller-cookie.supabase.co',
      a: 'reseller-cookie-anon-key',
    });
    vi.stubGlobal('document', {
      cookie: `${TENANT_COOKIE_NAME}=${value}`,
    });
    vi.stubGlobal('window', {
      __WOOCRM_RUNTIME_CONFIG__: {
        supabaseUrl: 'https://stack-runtime.supabase.co',
        supabaseAnonKey: 'stack-runtime-anon-key',
      },
    });

    createBrowserFactory();

    expect(captured).toEqual([
      { url: 'https://reseller-cookie.supabase.co', key: 'reseller-cookie-anon-key' },
    ]);
  });
});
