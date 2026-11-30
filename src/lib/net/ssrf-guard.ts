import type { LookupAddress } from 'node:dns';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

import { isPrivateOrReservedIp } from '@/lib/webhooks/ssrf';

export type SsrfErrorCode =
  | 'INVALID_URL'
  | 'SCHEME_NOT_ALLOWED'
  | 'PORT_NOT_ALLOWED'
  | 'PRIVATE_IP'
  | 'DNS_FAILED';

export type AssertSafeHttpUrlResult =
  | { ok: true; url: URL }
  | { ok: false; code: SsrfErrorCode };

const ALLOWED_PORTS = new Set([443, 80, 8080, 9000]);

const ALLOWED_PLAINTEXT_PORTS = new Set([80, 8080, 9000]);

const SAFE_FETCH_TIMEOUT_MS = 5000;

const INTERNAL_HOST_SUFFIXES = ['.localhost', '.local', '.internal'];

// Docker service names used by the optional first-party WooChat engines. These
// names resolve to private container IPs by design, but are not user-controlled
// network destinations like localhost or cloud metadata endpoints.
const TRUSTED_INTERNAL_SERVICE_HOSTS = new Set([
  'woocrm-scraper',
  'woocrm-scraper-kit',
  'woocrm-gmaps-scraper',
  'woocrm-overpass',
  'rastro',
]);

function resolvePort(url: URL): number {
  if (url.port) return Number(url.port);
  return url.protocol === 'https:' ? 443 : 80;
}

function isInternalHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/\.$/, '');
  if (lower === 'localhost') return true;
  return INTERNAL_HOST_SUFFIXES.some((suffix) => lower.endsWith(suffix));
}

export async function assertSafeHttpUrl(
  rawUrl: string,
): Promise<AssertSafeHttpUrlResult> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return { ok: false, code: 'INVALID_URL' };
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return { ok: false, code: 'SCHEME_NOT_ALLOWED' };
  }

  const port = resolvePort(url);
  if (!ALLOWED_PORTS.has(port)) {
    return { ok: false, code: 'PORT_NOT_ALLOWED' };
  }
  if (url.protocol === 'http:' && !ALLOWED_PLAINTEXT_PORTS.has(port)) {
    return { ok: false, code: 'PORT_NOT_ALLOWED' };
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  if (!hostname) {
    return { ok: false, code: 'INVALID_URL' };
  }

  if (isIP(hostname)) {
    return isPrivateOrReservedIp(hostname)
      ? { ok: false, code: 'PRIVATE_IP' }
      : { ok: true, url };
  }

  if (isInternalHostname(hostname)) {
    return { ok: false, code: 'PRIVATE_IP' };
  }

  if (TRUSTED_INTERNAL_SERVICE_HOSTS.has(hostname.toLowerCase())) {
    return { ok: true, url };
  }

  let addresses: LookupAddress[];
  try {
    addresses = await lookup(hostname, { all: true });
  } catch {
    return { ok: false, code: 'DNS_FAILED' };
  }

  if (addresses.length === 0) {
    return { ok: false, code: 'DNS_FAILED' };
  }
  if (addresses.some((entry) => isPrivateOrReservedIp(entry.address))) {
    return { ok: false, code: 'PRIVATE_IP' };
  }

  return { ok: true, url };
}

export class SsrfBlockedError extends Error {
  readonly code: SsrfErrorCode;
  readonly status = 422 as const;

  constructor(code: SsrfErrorCode, message?: string) {
    super(message ?? `Outbound URL blocked by SSRF guard (${code})`);
    this.name = 'SsrfBlockedError';
    this.code = code;
  }
}

export async function safeFetch(
  rawUrl: string,
  init: RequestInit = {},
): Promise<Response> {
  const check = await assertSafeHttpUrl(rawUrl);
  if (!check.ok) {
    throw new SsrfBlockedError(check.code);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SAFE_FETCH_TIMEOUT_MS);
  try {
    return await fetch(check.url.toString(), {
      ...init,
      redirect: 'manual',
      signal: init.signal ?? controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}
