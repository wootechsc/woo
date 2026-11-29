import { describe, expect, it } from 'vitest';

import {
  renderStackBundle,
  renderStackEnv,
  renderStackEnvMasked,
  type StackBundleInput,
} from './bundle';

const BASE: StackBundleInput = {
  resellerId: '11111111-1111-4111-8111-111111111111',
  installationId: 'stack.acme.example',
  image: 'ghcr.io/wootechsc/woo:latest',
  host: 'acme.wootech.com.br',
  siteUrl: 'https://acme.wootech.com.br',
  brandName: 'Acme CRM',
  licenseKey: 'payload.signature',
  licensePublicKey: 'cHVibGljLWtleQ==',
  licenseValidUntil: '2027-01-01T00:00:00.000Z',
  stackPassword: 'Woodesk-Stack-2026!',
  supabase: {
    url: 'https://acme.supabase.co',
    anonKey: 'anon-key-acme',
    serviceRoleKey: 'service-role-acme',
  },
  minio: {
    endpoint: 'https://minio.acme.example',
    region: 'us-east-1',
    bucket: 'acme-media',
    accessKeyId: 'AKIAACME',
    secretAccessKey: 'minio-secret-acme',
  },
  secrets: {
    encryptionKey: 'a'.repeat(64),
    credentialsMasterKey: Buffer.alloc(32, 7).toString('base64'),
    metaAppSecret: 'meta-secret',
    automationCronSecret: 'cron-secret',
  },
};

describe('renderStackEnv', () => {
  it('carries the super admin own Supabase url and keys', () => {
    const env = renderStackEnv(BASE);
    expect(env).toContain('NEXT_PUBLIC_SUPABASE_URL=https://acme.supabase.co');
    expect(env).toContain('NEXT_PUBLIC_SUPABASE_ANON_KEY=anon-key-acme');
    expect(env).toContain('SUPABASE_SERVICE_ROLE_KEY=service-role-acme');
  });

  it('carries the super admin own MinIO', () => {
    const env = renderStackEnv(BASE);
    expect(env).toContain('STORAGE_PROVIDER=minio');
    expect(env).toContain('MINIO_ENDPOINT=https://minio.acme.example');
    expect(env).toContain('MINIO_BUCKET=acme-media');
    expect(env).toContain('MINIO_ACCESS_KEY=AKIAACME');
    expect(env).toContain('MINIO_SECRET_KEY=minio-secret-acme');
  });

  it('falls back to Supabase Storage when there is no MinIO', () => {
    const env = renderStackEnv({ ...BASE, minio: null });
    expect(env).toContain('STORAGE_PROVIDER=supabase');
    expect(env).not.toContain('MINIO_ENDPOINT=');
  });

  it('carries the license and the stack password', () => {
    const env = renderStackEnv(BASE);
    expect(env).toContain('LICENSE_KEY=payload.signature');
    expect(env).toContain('LICENSE_PUBLIC_KEY=cHVibGljLWtleQ==');
    expect(env).toContain('STACK_ACCESS_PASSWORD=Woodesk-Stack-2026!');
    expect(env).toContain('INSTALLATION_ID=stack.acme.example');
  });

  it('omits empty values instead of writing empty keys', () => {
    const env = renderStackEnv({ ...BASE, minio: null });
    expect(env).not.toMatch(/^MINIO_REGION=$/m);
  });
});

describe('renderStackEnvMasked', () => {
  it('never leaks the secret values', () => {
    const masked = renderStackEnvMasked(BASE);
    expect(masked).not.toContain('service-role-acme');
    expect(masked).not.toContain('minio-secret-acme');
    expect(masked).not.toContain('Woodesk-Stack-2026!');
    expect(masked).toContain('SUPABASE_SERVICE_ROLE_KEY=serv…acme');
  });
});

describe('renderStackBundle', () => {
  const bundle = renderStackBundle(BASE);

  it('points the app at the published image', () => {
    expect(bundle.compose).toContain('image: ghcr.io/wootechsc/woo:latest');
  });

  it('routes the host through Traefik', () => {
    expect(bundle.compose).toContain('Host(`acme.wootech.com.br`)');
  });

  it('passes the license and the password to the app', () => {
    expect(bundle.compose).toContain('LICENSE_KEY=${LICENSE_KEY}');
    expect(bundle.compose).toContain('STACK_ACCESS_PASSWORD=${STACK_ACCESS_PASSWORD}');
  });

  it('passes the super admin Supabase to the app', () => {
    expect(bundle.compose).toContain('NEXT_PUBLIC_SUPABASE_URL=${NEXT_PUBLIC_SUPABASE_URL}');
    expect(bundle.compose).toContain('SUPABASE_SERVICE_ROLE_KEY=${SUPABASE_SERVICE_ROLE_KEY}');
  });

  it('passes the MinIO settings to the app', () => {
    expect(bundle.compose).toContain('MINIO_ENDPOINT=${MINIO_ENDPOINT}');
    expect(bundle.compose).toContain('MINIO_BUCKET=${MINIO_BUCKET}');
  });

  it('never inlines a secret value in the compose', () => {
    expect(bundle.compose).not.toContain('service-role-acme');
    expect(bundle.compose).not.toContain('minio-secret-acme');
    expect(bundle.compose).not.toContain('Woodesk-Stack-2026!');
  });

  it('sends the heartbeat with the license key', () => {
    expect(bundle.compose).toContain('x-stack-license: $$LICENSE_KEY');
  });

  it('keeps the external network out of the stack scope', () => {
    expect(bundle.compose).toContain('external: true');
  });
});
