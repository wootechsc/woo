import { createHash } from 'node:crypto';

import { Secret } from '@/lib/crypto/secrets';
import { assertSafeHttpUrl } from '@/lib/net/ssrf-guard';
import { resellerAdminClient } from '@/lib/resellers/admin-client';
import { getDataSource } from '@/lib/resellers/data-source';

export type TenantKind = 'platform' | 'reseller';

export interface TenantMinioConfig {
  endpoint: string;
  region: string | null;
  bucket: string;
  accessKeyId: Secret<string>;
  secretAccessKey: Secret<string>;
}

export interface TenantContext {
  host: string;
  kind: TenantKind;
  resellerId: string | null;
  accountId: string | null;
  supabaseUrl: string;
  anonKey: Secret<string>;
  storageProvider: 'supabase' | 'minio';
  minio?: TenantMinioConfig;
}

interface TenantHostRow {
  host: string;
  reseller_id: string | null;
  account_id?: string | null;
  kind: TenantKind;
  status?: 'pending' | 'active' | 'failed' | 'disabled' | null;
}

interface CacheEntry {
  value: TenantContext | null;
  expiresAt: number;
}

const CACHE_TTL_MS = 60_000;
const CACHE_MAX_ENTRIES = 500;

const cache = new Map<string, CacheEntry>();

export function hashUrl(url: string): string {
  return createHash('sha256').update(url).digest('hex');
}

export function normalizeHost(host: string): string {
  return host.trim().toLowerCase().replace(/\.$/, '').replace(/:\d+$/, '');
}

function hostsFromUrls(): Set<string> {
  const hosts = new Set<string>();
  for (const value of [process.env.SITE_URL, process.env.NEXT_PUBLIC_SITE_URL, process.env.NEXT_PUBLIC_APP_URL]) {
    if (!value) continue;
    try {
      hosts.add(normalizeHost(new URL(value).host));
    } catch {
      // Optional environment values are ignored when malformed.
    }
  }
  return hosts;
}

export function isPlatformHost(host: string): boolean {
  const key = normalizeHost(host);
  if (!key) return true;
  if (key === 'localhost' || key.endsWith('.localhost') || key === '127.0.0.1') return true;
  return hostsFromUrls().has(key);
}

export function __clearTenantResolverCacheForTests(): void {
  cache.clear();
}

function readCache(key: string): CacheEntry | undefined {
  const entry = cache.get(key);
  if (!entry) {
    return undefined;
  }
  if (entry.expiresAt <= Date.now()) {
    cache.delete(key);
    return undefined;
  }
  return entry;
}

function writeCache(key: string, value: TenantContext | null): void {
  if (cache.size >= CACHE_MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) {
      cache.delete(oldest);
    }
  }
  cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

function logResolved(context: TenantContext): void {
  console.log(
    JSON.stringify({
      event: 'tenant_resolved',
      host: context.host,
      kind: context.kind,
      reseller_id: context.resellerId,
      url_hash: hashUrl(context.supabaseUrl),
    }),
  );
}

function logResolveError(
  host: string,
  reason: string,
  resellerId: string | null = null,
): void {
  console.error(
    JSON.stringify({
      event: 'tenant_resolve_error',
      host,
      reason,
      reseller_id: resellerId,
    }),
  );
}

async function loadHostRow(key: string): Promise<TenantHostRow | null | 'error'> {
  try {
    const { data, error } = await resellerAdminClient()
      .from('tenant_hosts')
      .select('host, reseller_id, account_id, kind, status')
      .eq('host', key)
      .maybeSingle();
    if (error) {
      logResolveError(key, error.message);
      return 'error';
    }
    return (data as TenantHostRow | null) ?? null;
  } catch (err) {
    logResolveError(key, err instanceof Error ? err.message : 'unknown');
    return 'error';
  }
}

function cleanEnv(val?: string | null): string {
  return (val ?? '').trim().replace(/^["']|["']$/g, '');
}

function resolvePlatformContext(key: string): TenantContext | null {
  const supabaseUrl = cleanEnv(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const anonKey = cleanEnv(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  if (!supabaseUrl || !anonKey) {
    logResolveError(key, 'platform_env_missing');
    return null;
  }
  return {
    host: key,
    kind: 'platform',
    resellerId: null,
    accountId: null,
    supabaseUrl,
    anonKey: new Secret(anonKey),
    storageProvider: 'supabase',
  };
}

async function resolveResellerContext(
  key: string,
  resellerId: string,
  accountId: string | null,
): Promise<TenantContext | null> {
  try {
    const dataSource = await getDataSource(resellerId);
    if (!dataSource) {
      logResolveError(key, 'data_source_missing', resellerId);
      return null;
    }
    const safety = await assertSafeHttpUrl(dataSource.supabaseUrl);
    if (!safety.ok) {
      logResolveError(key, `ssrf_blocked:${safety.code}`, resellerId);
      return null;
    }
    return {
      host: key,
      kind: 'reseller',
      resellerId,
    accountId,
      supabaseUrl: dataSource.supabaseUrl,
      anonKey: dataSource.supabaseAnonKey,
      storageProvider: dataSource.storageProvider,
      ...(dataSource.minio
        ? {
            minio: {
              endpoint: dataSource.minio.endpoint,
              region: dataSource.minio.region,
              bucket: dataSource.minio.bucket,
              accessKeyId: dataSource.minio.accessKeyId,
              secretAccessKey: dataSource.minio.secretAccessKey,
            },
          }
        : {}),
    };
  } catch (err) {
    logResolveError(
      key,
      err instanceof Error ? err.message : 'unknown',
      resellerId,
    );
    return null;
  }
}

export async function resolveTenantByHost(
  host: string,
): Promise<TenantContext | null> {
  const key = normalizeHost(host);
  if (!key) {
    return null;
  }
  const cached = readCache(key);
  if (cached) {
    return cached.value;
  }

  const row = await loadHostRow(key);
  if (row === 'error') {
    return null;
  }
  if (!row) {
    writeCache(key, null);
    return null;
  }
  if (row.kind === 'reseller' && row.status && row.status !== 'active') {
    writeCache(key, null);
    return null;
  }

  let context: TenantContext | null;
  if (row.kind === 'platform') {
    context = resolvePlatformContext(key);
  } else {
    if (!row.reseller_id) {
      writeCache(key, null);
      return null;
    }
    context = await resolveResellerContext(key, row.reseller_id, row.account_id ?? null);
  }

  if (!context) {
    writeCache(key, null);
    return null;
  }
  writeCache(key, context);
  logResolved(context);
  return context;
}

export async function resolveSupabaseConnection(host: string) {
  const tenant = await resolveTenantByHost(host);
  if (!tenant && normalizeHost(host) && !isPlatformHost(host)) {
    throw new Error('TENANT_HOST_UNRESOLVED');
  }
  return {
    url: cleanEnv(tenant?.supabaseUrl ?? process.env.NEXT_PUBLIC_SUPABASE_URL),
    anonKey: cleanEnv(tenant?.anonKey.reveal() ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
  };
}
