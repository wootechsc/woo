import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "next/server";

import { Secret } from "@/lib/crypto/secrets";
import type { TenantContext } from "@/lib/tenancy/tenant-resolver";

let mockUser: { id: string } | null = null;
let refreshedCookies: Array<{
  name: string;
  value: string;
  options: Record<string, unknown>;
}> = [];
let mockTenant: TenantContext | null = null;
let mockLicense:
  | { ok: true; licenseId: string }
  | { ok: false; code: "LICENSE_REQUIRED" | "LICENSE_REVOKED" } = {
  ok: true,
  licenseId: "lic-1",
};
const ssrCalls: Array<{ url: string; key: string }> = [];

vi.mock("@supabase/ssr", () => ({
  createServerClient: (
    url: string,
    key: string,
    opts: {
      cookies: { setAll: (c: typeof refreshedCookies) => void };
    },
  ) => {
    ssrCalls.push({ url, key });
    return {
      auth: {
        getUser: async () => {
          if (refreshedCookies.length) opts.cookies.setAll(refreshedCookies);
          return { data: { user: mockUser } };
        },
      },
    };
  },
}));

vi.mock("@/lib/tenancy/tenant-resolver", () => ({
  resolveTenantByHost: vi.fn(async () => mockTenant),
  isPlatformHost: vi.fn(() => true),
  hashUrl: (value: string) => value,
  normalizeHost: (value: string) => value,
}));

vi.mock("@/lib/licensing/reseller-license", () => ({
  checkLicenseForRequest: vi.fn(async () => mockLicense),
  isResellerLicensed: vi.fn(async () => mockLicense),
}));

const { proxy } = await import("./proxy");

beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://test.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
  mockUser = null;
  refreshedCookies = [];
  mockTenant = null;
  mockLicense = { ok: true, licenseId: "lic-1" };
  ssrCalls.length = 0;
});

afterEach(() => vi.clearAllMocks());

const ROTATED = {
  name: "sb-test-auth-token",
  value: "rotated-refresh-token",
  options: { path: "/", httpOnly: true },
};

function resellerTenant(overrides: Partial<TenantContext> = {}): TenantContext {
  return {
    host: "crm.example.com",
    kind: "reseller",
    resellerId: "res-11111111-2222-3333-4444-555555555555",
    accountId: null,
    supabaseUrl: "https://tenant.supabase.co",
    anonKey: new Secret("tenant-anon-key"),
    storageProvider: "supabase",
    ...overrides,
  };
}

describe("proxy — refreshed auth cookies survive redirects", () => {
  it("clears client-provided tenant settings on the platform", async () => {
    const res = await proxy(new NextRequest("https://app.test/api/auth/login", {
      headers: { "x-tenant-supabase-url": "https://untrusted.invalid", "x-tenant-anon-key": "untrusted" },
    }));
    const overrides = res.headers.get("x-middleware-override-headers")?.split(",");
    expect(overrides).toBeDefined();
    expect(overrides).not.toContain("x-tenant-supabase-url");
    expect(overrides).not.toContain("x-tenant-anon-key");
    expect(ssrCalls[0]).toEqual({ url: "https://test.supabase.co", key: "anon-key" });
  });

  it("uses server-resolved reseller settings and drops the inbound overrides", async () => {
    mockTenant = resellerTenant();
    refreshedCookies = [ROTATED];
    const res = await proxy(new NextRequest("https://crm.example.com/api/auth/login", {
      headers: { "x-tenant-supabase-url": "https://untrusted.invalid", "x-tenant-anon-key": "untrusted" },
    }));
    expect(res.headers.get("x-middleware-request-x-tenant-supabase-url")).toBeNull();
    expect(res.headers.get("x-middleware-request-x-tenant-anon-key")).toBeNull();
    expect(ssrCalls[0]).toEqual({ url: "https://tenant.supabase.co", key: "tenant-anon-key" });
    expect(res.cookies.get("woodesk-tenant")?.value).toBeTruthy();
    expect(res.cookies.get(ROTATED.name)?.value).toBe(ROTATED.value);
  });

  it("carries the rotated token when redirecting a signed-in user off /login", async () => {
    mockUser = { id: "user-1" };
    refreshedCookies = [ROTATED];

    const res = await proxy(
      new NextRequest("https://app.test/login"),
    );

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toContain("/dashboard");
    expect(res.cookies.get(ROTATED.name)?.value).toBe(ROTATED.value);
  });

  it("carries the rotated token when redirecting an unauth user to /login", async () => {
    mockUser = null;
    refreshedCookies = [{ ...ROTATED, value: "cleared" }];

    const res = await proxy(
      new NextRequest("https://app.test/dashboard"),
    );

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toContain("/login");
    expect(res.cookies.get(ROTATED.name)?.value).toBe("cleared");
  });

  it("redirects a signed-in user with an invite token to /join/<token>", async () => {
    mockUser = { id: "user-1" };
    refreshedCookies = [ROTATED];

    const res = await proxy(
      new NextRequest("https://app.test/login?invite=abc123"),
    );

    expect(res.headers.get("location")).toContain("/join/abc123");
    expect(res.cookies.get(ROTATED.name)?.value).toBe(ROTATED.value);
  });

  it("passes through (no redirect) for a signed-in user on a protected page", async () => {
    mockUser = { id: "user-1" };
    refreshedCookies = [ROTATED];

    const res = await proxy(
      new NextRequest("https://app.test/dashboard"),
    );

    expect(res.headers.get("location")).toBeNull();
    expect(res.cookies.get(ROTATED.name)?.value).toBe(ROTATED.value);
  });
});

describe("proxy — every dashboard route requires a session", () => {
  const dashboardRoutes = readdirSync(join(__dirname, "app", "(dashboard)"), {
    withFileTypes: true,
  })
    .filter((entry) => entry.isDirectory())
    .map((entry) => `/${entry.name}`);

  it("finds the dashboard route group", () => {
    expect(dashboardRoutes).toContain("/dashboard");
  });

  it.each(dashboardRoutes)("redirects a signed-out visitor from %s to /login", async (route) => {
    mockUser = null;

    const res = await proxy(new NextRequest(`https://app.test${route}`));

    expect(res.status).toBe(307);
    expect(new URL(res.headers.get("location")!).pathname).toBe("/login");
  });
});

describe("proxy — tenant resolution wiring", () => {
  it("uses env credentials and sets no tenant cookie for unmapped hosts", async () => {
    mockUser = { id: "user-1" };

    const res = await proxy(new NextRequest("https://app.test/dashboard"));

    expect(res.headers.get("location")).toBeNull();
    expect(ssrCalls[0]).toEqual({
      url: "https://test.supabase.co",
      key: "anon-key",
    });
    expect(res.cookies.get("woodesk-tenant")).toBeUndefined();
  });

  it("authenticates against the tenant project and sets the tenant cookie for reseller hosts", async () => {
    mockUser = { id: "user-1" };
    mockTenant = resellerTenant();

    const res = await proxy(
      new NextRequest("https://crm.example.com/dashboard", {
        headers: { host: "crm.example.com" },
      }),
    );

    expect(res.headers.get("location")).toBeNull();
    expect(ssrCalls[0]).toEqual({
      url: "https://tenant.supabase.co",
      key: "tenant-anon-key",
    });
    const cookie = res.cookies.get("woodesk-tenant");
    expect(cookie?.value).toBeTruthy();
    expect(cookie?.httpOnly).toBeFalsy();
  });

  it("allows hosted reseller tenants without a stack license", async () => {
    mockTenant = resellerTenant();
    mockLicense = { ok: false, code: "LICENSE_REVOKED" };

    const res = await proxy(
      new NextRequest("https://crm.example.com/dashboard", {
        headers: { host: "crm.example.com" },
      }),
    );

    expect(res.status).not.toBe(403);
    expect(ssrCalls).toHaveLength(1);
  });

  it("allows reseller API requests without a stack license", async () => {
    mockTenant = resellerTenant();
    mockLicense = { ok: false, code: "LICENSE_REQUIRED" };

    const res = await proxy(
      new NextRequest("https://crm.example.com/api/contacts", {
        headers: { host: "crm.example.com" },
      }),
    );

    expect(res.status).not.toBe(403);
  });

  it.each(["/login", "/api/health"])(
    "skips the license gate on %s even when revoked",
    async (path) => {
      mockUser = null;
      mockTenant = resellerTenant();
      mockLicense = { ok: false, code: "LICENSE_REVOKED" };

      const res = await proxy(
        new NextRequest(`https://crm.example.com${path}`, {
          headers: { host: "crm.example.com" },
        }),
      );

      expect(res.status).not.toBe(403);
    },
  );
});
