import { randomBytes, randomUUID } from 'node:crypto';

import { issueStackLicense } from '@/lib/licensing/stack-license';
import { resellerAdminClient } from '@/lib/resellers/admin-client';
import { getDataSource, type DataSource } from '@/lib/resellers/data-source';
import { recordAuditLog } from '@/lib/saas/audit';
import {
  generateStackPassword,
  hashStackPassword,
} from '@/lib/stacks/password';
import {
  renderStackBundle,
  type StackBundle,
  type StackBundleInput,
} from '@/lib/stacks/bundle';

/**
 * Geração do pacote de instalação de uma stack de super admin.
 *
 * Junta tudo o que a stack precisa para ser auto-suficiente:
 *   * o Supabase do próprio super admin (url + anon + service role);
 *   * o MinIO do próprio super admin (ou o Supabase Storage);
 *   * uma licença Ed25519 assinada pelo control plane;
 *   * uma senha de controlo (o hash fica no control plane, a senha só
 *     aparece no pacote gerado).
 *
 * Os segredos da aplicação (ENCRYPTION_KEY, CREDENTIALS_MASTER_KEY, ...)
 * são gerados de novo para cada stack: a stack não partilha segredos com
 * a plataforma nem com outra stack.
 */

export const DEFAULT_STACK_IMAGE = 'hub.wootech.com.br/wootechsc/woo:latest';
export const DEFAULT_LICENSE_DAYS = 365;
export const DEFAULT_GRACE_DAYS = 7;

export type StackGenerationErrorCode =
  | 'DATA_SOURCE_MISSING'
  | 'SIGNING_KEYS_MISSING'
  | 'LICENSE_ISSUE_FAILED'
  | 'STORE_FAILED'
  | 'INVALID_REQUEST';

export class StackGenerationError extends Error {
  readonly code: StackGenerationErrorCode;
  readonly status: number;

  constructor(code: StackGenerationErrorCode, message: string, status = 500) {
    super(message);
    this.name = 'StackGenerationError';
    this.code = code;
    this.status = status;
  }
}

export interface GenerateStackOptions {
  resellerId: string;
  /** Quem pediu a geração (super admin ou membro da plataforma). */
  actorId: string;
  host: string;
  siteUrl?: string;
  brandName?: string;
  image?: string;
  /** Reaproveitar uma instalação já registada (rotação de senha/licença). */
  installationId?: string;
  validDays?: number;
  gracePeriodDays?: number;
  mode?: 'hosted' | 'self_hosted';
  now?: Date;
}

export interface GeneratedStack {
  bundle: StackBundle;
  installationId: string;
  licenseKey: string;
  licensePublicKey: string;
  licenseValidUntil: string;
  /** Devolvida UMA vez — depois só existe o hash. */
  stackPassword: string;
  dataSourceStatus: string;
}

function randomHex(bytes: number): string {
  return randomBytes(bytes).toString('hex');
}

function resolveSigningKeys(): { privateKeyB64: string; publicKeyB64: string } {
  const privateKeyB64 = process.env.LICENSE_PRIVATE_KEY;
  const publicKeyB64 = process.env.LICENSE_PUBLIC_KEY;
  if (!privateKeyB64 || !publicKeyB64) {
    throw new StackGenerationError(
      'SIGNING_KEYS_MISSING',
      'LICENSE_PRIVATE_KEY e LICENSE_PUBLIC_KEY têm de estar configuradas no control plane.',
      500,
    );
  }
  return { privateKeyB64, publicKeyB64 };
}

function buildStackSecrets(): StackBundleInput['secrets'] {
  return {
    encryptionKey: randomHex(32),
    credentialsMasterKey: randomBytes(32).toString('base64'),
    metaAppSecret: randomHex(32),
    automationCronSecret: randomHex(32),
  };
}

function toBundleInput(args: {
  dataSource: DataSource;
  installationId: string;
  image: string;
  host: string;
  siteUrl: string;
  brandName?: string;
  licenseKey: string;
  licensePublicKey: string;
  licenseValidUntil: string;
  stackPassword: string;
  secrets: StackBundleInput['secrets'];
}): StackBundleInput {
  const minio = args.dataSource.minio;
  return {
    resellerId: args.dataSource.resellerId,
    installationId: args.installationId,
    image: args.image,
    host: args.host,
    siteUrl: args.siteUrl,
    brandName: args.brandName,
    licenseKey: args.licenseKey,
    licensePublicKey: args.licensePublicKey,
    licenseValidUntil: args.licenseValidUntil,
    stackPassword: args.stackPassword,
    supabase: {
      url: args.dataSource.supabaseUrl,
      anonKey: args.dataSource.supabaseAnonKey.reveal(),
      serviceRoleKey: args.dataSource.supabaseServiceRoleKey.reveal(),
    },
    minio: minio
      ? {
          endpoint: minio.endpoint,
          region: minio.region,
          bucket: minio.bucket,
          accessKeyId: minio.accessKeyId.reveal(),
          secretAccessKey: minio.secretAccessKey.reveal(),
        }
      : null,
    secrets: args.secrets,
  };
}

export async function generateStackForReseller(
  options: GenerateStackOptions,
): Promise<GeneratedStack> {
  const admin = resellerAdminClient();
  const now = options.now ?? new Date();

  const dataSource = await getDataSource(options.resellerId);
  if (!dataSource) {
    throw new StackGenerationError(
      'DATA_SOURCE_MISSING',
      'Configure o Supabase e o armazenamento da sua empresa antes de gerar a stack.',
      409,
    );
  }

  const keys = resolveSigningKeys();
  const installationId = options.installationId?.trim() || `stack-${randomUUID()}`;
  const validUntil = new Date(
    now.getTime() + (options.validDays ?? DEFAULT_LICENSE_DAYS) * 86_400_000,
  );
  const gracePeriodDays = options.gracePeriodDays ?? DEFAULT_GRACE_DAYS;
  const mode = options.mode ?? 'self_hosted';

  const issued = await issueStackLicense({
    privateKeyB64: keys.privateKeyB64,
    resellerId: options.resellerId,
    installationId,
    mode,
    domain: options.host,
    validUntil,
    gracePeriodDays,
    features: { whitelabel: true },
  });

  const stackPassword = generateStackPassword();
  const passwordHash = hashStackPassword(stackPassword);

  const licenseInsert = await admin.from('stack_licenses').insert({
    reseller_id: options.resellerId,
    installation_id: installationId,
    jti: issued.jti,
    license_key: issued.licenseKey,
    mode,
    valid_until: validUntil.toISOString(),
    grace_period_days: gracePeriodDays,
    features: { whitelabel: true },
    status: 'active',
    issued_by: options.actorId,
  });
  if (licenseInsert.error) {
    throw new StackGenerationError(
      'STORE_FAILED',
      `Falha ao gravar a licença: ${licenseInsert.error.message}`,
    );
  }

  const licenseId = (licenseInsert.data as { id: string } | null)?.id ?? null;

  const credentialUpsert = await admin.from('stack_access_credentials').upsert(
    {
      installation_id: installationId,
      reseller_id: options.resellerId,
      password_hash: passwordHash,
      rotated_at: new Date().toISOString(),
      rotated_by: options.actorId,
    },
    { onConflict: 'installation_id' },
  );
  if (credentialUpsert.error) {
    throw new StackGenerationError(
      'STORE_FAILED',
      `Falha ao gravar a credencial da stack: ${credentialUpsert.error.message}`,
    );
  }

  const stackUpsert = await admin.from('stacks').upsert(
    {
      installation_id: installationId,
      reseller_id: options.resellerId,
      license_id: licenseId,
      mode,
      host: options.host,
      status: 'unknown',
    },
    { onConflict: 'installation_id' },
  );
  if (stackUpsert.error) {
    throw new StackGenerationError(
      'STORE_FAILED',
      `Falha ao registar a stack: ${stackUpsert.error.message}`,
    );
  }

  await recordAuditLog(admin, {
    actorId: options.actorId,
    action: 'stack.generated',
    targetType: 'stack',
    targetId: installationId,
    details: {
      reseller_id: options.resellerId,
      host: options.host,
      license_jti: issued.jti,
      valid_until: validUntil.toISOString(),
      storage_provider: dataSource.storageProvider,
    },
  });

  const bundle = renderStackBundle(
    toBundleInput({
      dataSource,
      installationId,
      image: options.image ?? DEFAULT_STACK_IMAGE,
      host: options.host,
      siteUrl: options.siteUrl ?? `https://${options.host}`,
      brandName: options.brandName,
      licenseKey: issued.licenseKey,
      licensePublicKey: keys.publicKeyB64,
      licenseValidUntil: validUntil.toISOString(),
      stackPassword,
      secrets: buildStackSecrets(),
    }),
  );

  return {
    bundle,
    installationId,
    licenseKey: issued.licenseKey,
    licensePublicKey: keys.publicKeyB64,
    licenseValidUntil: validUntil.toISOString(),
    stackPassword,
    dataSourceStatus: dataSource.status,
  };
}
