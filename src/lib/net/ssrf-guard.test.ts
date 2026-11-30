import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lookup } from 'node:dns/promises';

import { assertSafeHttpUrl, safeFetch, SsrfBlockedError } from './ssrf-guard';

vi.mock('node:dns/promises', () => ({
  lookup: vi.fn(),
}));

interface LookupMock {
  mockReset(): unknown;
  mockResolvedValue(value: Array<{ address: string; family: number }>): unknown;
  mockResolvedValueOnce(
    value: Array<{ address: string; family: number }>,
  ): unknown;
  mockRejectedValue(error: unknown): unknown;
  mockRejectedValueOnce(error: unknown): unknown;
}

const lookupMock = lookup as unknown as LookupMock;

const PUBLIC_ADDRESS = { address: '93.184.216.34', family: 4 };

function mockPublicDns() {
  lookupMock.mockResolvedValue([PUBLIC_ADDRESS]);
}

beforeEach(() => {
  lookupMock.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('assertSafeHttpUrl', () => {
  it('rejects loopback, RFC1918, link-local, CGNAT and IPv6 ULA literals', async () => {
    const blocked = [
      'https://127.0.0.1/',
      'https://10.1.2.3/',
      'https://172.16.0.1/',
      'https://172.31.255.255/',
      'https://192.168.1.1/',
      'https://169.254.169.254/latest/meta-data/',
      'https://100.64.0.1/',
      'https://[::1]/',
      'https://[fc00::1]/',
      'https://[fd12:3456::1]/',
      'https://[::ffff:127.0.0.1]/',
      'https://[::ffff:169.254.169.254]/',
    ];

    for (const url of blocked) {
      expect(await assertSafeHttpUrl(url)).toEqual({
        ok: false,
        code: 'PRIVATE_IP',
      });
    }
    expect(lookupMock).not.toHaveBeenCalled();
  });

  it('accepts a public hostname when DNS resolves to a public address', async () => {
    mockPublicDns();

    const result = await assertSafeHttpUrl('https://example.com/v1/rest');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.url.hostname).toBe('example.com');
    }
    expect(lookupMock).toHaveBeenCalledWith('example.com', { all: true });
  });

  it('rejects a hostname that resolves to a private address', async () => {
    lookupMock.mockResolvedValue([
      PUBLIC_ADDRESS,
      { address: '10.0.0.5', family: 4 },
    ]);

    expect(await assertSafeHttpUrl('https://rebind.example/')).toEqual({
      ok: false,
      code: 'PRIVATE_IP',
    });
  });

  it('rejects an internal hostname without touching DNS for resolution results', async () => {
    expect(await assertSafeHttpUrl('https://localhost/')).toEqual({
      ok: false,
      code: 'PRIVATE_IP',
    });
    expect(await assertSafeHttpUrl('https://api.internal/')).toEqual({
      ok: false,
      code: 'PRIVATE_IP',
    });
    expect(lookupMock).not.toHaveBeenCalled();
  });

  it('reports DNS_FAILED when the lookup throws or returns nothing', async () => {
    lookupMock.mockRejectedValueOnce(new Error('ENOTFOUND'));
    expect(await assertSafeHttpUrl('https://nxdomain.example/')).toEqual({
      ok: false,
      code: 'DNS_FAILED',
    });

    lookupMock.mockResolvedValueOnce([]);
    expect(await assertSafeHttpUrl('https://empty.example/')).toEqual({
      ok: false,
      code: 'DNS_FAILED',
    });
  });

  it('rejects a port outside the allow-list before resolving', async () => {
    mockPublicDns();

    expect(await assertSafeHttpUrl('https://example.com:22/')).toEqual({
      ok: false,
      code: 'PORT_NOT_ALLOWED',
    });
    expect(await assertSafeHttpUrl('https://example.com:8443/')).toEqual({
      ok: false,
      code: 'PORT_NOT_ALLOWED',
    });
    expect(lookupMock).not.toHaveBeenCalled();
  });

  it('rejects plain http outside ports 80, 8080 and 9000', async () => {
    expect(
      await assertSafeHttpUrl('http://93.184.216.34:9000/minio/health'),
    ).toEqual({ ok: true, url: expect.any(URL) });
    expect(await assertSafeHttpUrl('http://93.184.216.34:8080/')).toEqual({
      ok: true,
      url: expect.any(URL),
    });
    expect(await assertSafeHttpUrl('http://93.184.216.34/')).toEqual({
      ok: true,
      url: expect.any(URL),
    });
    expect(await assertSafeHttpUrl('http://93.184.216.34:443/')).toEqual({
      ok: false,
      code: 'PORT_NOT_ALLOWED',
    });
    expect(await assertSafeHttpUrl('http://93.184.216.34:8081/')).toEqual({
      ok: false,
      code: 'PORT_NOT_ALLOWED',
    });
    expect(await assertSafeHttpUrl('http://93.184.216.34:9001/')).toEqual({
      ok: false,
      code: 'PORT_NOT_ALLOWED',
    });
  });

  it('accepts trusted internal WooChat service hosts without DNS lookup', async () => {
    expect(await assertSafeHttpUrl('http://woocrm-scraper:8080/health')).toEqual({
      ok: true,
      url: expect.any(URL),
    });
    expect(lookupMock).not.toHaveBeenCalled();
  });

  it('rejects non-http schemes', async () => {
    for (const url of ['ftp://example.com/file', 'file:///etc/passwd', 'gopher://example.com/']) {
      expect(await assertSafeHttpUrl(url)).toEqual({
        ok: false,
        code: 'SCHEME_NOT_ALLOWED',
      });
    }
  });

  it('rejects a malformed URL', async () => {
    expect(await assertSafeHttpUrl('not a url')).toEqual({
      ok: false,
      code: 'INVALID_URL',
    });
    expect(await assertSafeHttpUrl('')).toEqual({
      ok: false,
      code: 'INVALID_URL',
    });
  });

  it('accepts a public literal IP without a DNS lookup', async () => {
    const result = await assertSafeHttpUrl('https://93.184.216.34/x');
    expect(result.ok).toBe(true);
    expect(lookupMock).not.toHaveBeenCalled();
  });
});

describe('safeFetch', () => {
  it('issues the request with manual redirects and forwards init', async () => {
    mockPublicDns();
    const fetchMock = vi.fn().mockResolvedValue(new Response('ok', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const response = await safeFetch('https://example.com/rest/v1/', {
      method: 'POST',
      headers: { apikey: 'anon' },
    });

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://example.com/rest/v1/');
    expect(init.method).toBe('POST');
    expect(init.redirect).toBe('manual');
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect((init.headers as Record<string, string>).apikey).toBe('anon');
  });

  it('never fetches a blocked target', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(safeFetch('https://169.254.169.254/latest')).rejects.toBeInstanceOf(
      SsrfBlockedError,
    );
    await expect(safeFetch('ftp://example.com/x')).rejects.toMatchObject({
      code: 'SCHEME_NOT_ALLOWED',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('aborts the request after the 5s timeout', async () => {
    vi.useFakeTimers();
    mockPublicDns();
    const fetchMock = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => {
            reject(new Error('aborted'));
          });
        }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const failure = safeFetch('https://example.com/slow').catch(
      (error: unknown) => error,
    );
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(5000);

    const error = await failure;
    expect(error).toBeInstanceOf(Error);
    expect(String(error)).toMatch(/aborted/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
