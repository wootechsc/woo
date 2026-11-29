/**
 * Gerador do pacote de instalação de uma stack (instância self-hosted de
 * um super admin).
 *
 * Cada super admin tem a sua própria stack, com:
 *   * o seu Supabase (url + anon key + service role key);
 *   * o seu MinIO (endpoint, bucket, access/secret key) — ou o Supabase
 *     Storage, se não tiver MinIO configurado;
 *   * a sua licença (assinada pelo control plane);
 *   * a sua senha de controlo.
 *
 * O render é puro (sem base de dados nem rede) para poder ser testado e
 * para que a mesma função sirva o bundle descargável pela UI e o
 * ficheiro que o CI publica no Portainer.
 *
 * O compose gerido referencia o `.env` por `${VAR}` — os valores vivem
 * só no `.env`, nunca no compose, para que o compose possa ser versionado
 * sem segredos.
 */

export interface StackSupabaseConfig {
  url: string;
  anonKey: string;
  serviceRoleKey: string;
}

export interface StackMinioConfig {
  endpoint: string;
  region: string | null;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  publicBaseUrl?: string | null;
}

export interface StackSecrets {
  encryptionKey: string;
  credentialsMasterKey: string;
  metaAppSecret: string;
  automationCronSecret: string;
}

export interface StackBundleInput {
  resellerId: string;
  installationId: string;
  /** Tag da imagem publicada pelo CI (ex.: ghcr.io/wootechsc/woo:latest). */
  image: string;
  /** Host público da app (regra do Traefik). */
  host: string;
  siteUrl: string;
  brandName?: string;
  licenseKey: string;
  licensePublicKey: string;
  licenseValidUntil: string;
  stackPassword: string;
  supabase: StackSupabaseConfig;
  minio?: StackMinioConfig | null;
  secrets: StackSecrets;
  /** Rede externa do Portainer onde a stack entra. */
  externalNetwork?: string;
  /** Prefixo dos nomes de serviço/volume (evita colisão entre stacks). */
  namePrefix?: string;
}

export interface StackBundle {
  compose: string;
  env: string;
  envFileName: string;
  composeFileName: string;
  readme: string;
}

const DEFAULT_EXTERNAL_NETWORK = 'woo-network';

function escapeYamlValue(value: string): string {
  // Os valores vão para um ficheiro .env (KEY=VALUE), não para YAML, mas
  // o compose também embute alguns deles em labels — daí o escape.
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function envBlock(entries: Array<[string, string | null | undefined]>): string {
  return entries
    .filter(([, value]) => value !== null && value !== undefined && value !== '')
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');
}

/**
 * Monta o `.env` da stack. As chaves de servidor do super admin (Supabase
 * service role, MinIO secret) vivem aqui — o ficheiro tem de ser
 * protected no servidor (`chmod 600`) e nunca versionado.
 */
export function renderStackEnv(input: StackBundleInput): string {
  const minio = input.minio;
  const storageProvider = minio ? 'minio' : 'supabase';

  const entries: Array<[string, string | null | undefined]> = [
    ['# --- Identidade da stack (control plane) ---', null],
    ['INSTALLATION_ID', input.installationId],
    ['RESELLER_ID', input.resellerId],
    ['NEXT_PUBLIC_SITE_URL', input.siteUrl],
    ['NEXT_PUBLIC_APP_LOCALE', 'pt'],
    ['NEXT_PUBLIC_BRAND_NAME', input.brandName ?? 'Woodesk Comercial'],
    ['NEXT_PUBLIC_BRAND_SHORT', input.brandName ?? 'Woodesk'],
    ['NEXT_PUBLIC_BRAND_ORG', 'Wootech'],
    ['NEXT_PUBLIC_BRAND_URL', 'https://wootech.com.br'],
    ['', null],
    ['# --- Supabase desta stack (o do super admin) ---', null],
    ['NEXT_PUBLIC_SUPABASE_URL', input.supabase.url],
    ['NEXT_PUBLIC_SUPABASE_ANON_KEY', input.supabase.anonKey],
    ['SUPABASE_SERVICE_ROLE_KEY', input.supabase.serviceRoleKey],
    ['', null],
    ['# --- Armazenamento ---', null],
    ['STORAGE_PROVIDER', storageProvider],
    ['MINIO_ENDPOINT', minio?.endpoint],
    ['MINIO_REGION', minio?.region],
    ['MINIO_BUCKET', minio?.bucket],
    ['MINIO_ACCESS_KEY', minio?.accessKeyId],
    ['MINIO_SECRET_KEY', minio?.secretAccessKey],
    ['MINIO_PUBLIC_BASE_URL', minio?.publicBaseUrl],
    ['', null],
    ['# --- Licença e senha de controlo ---', null],
    ['LICENSE_KEY', input.licenseKey],
    ['LICENSE_PUBLIC_KEY', input.licensePublicKey],
    ['LICENSE_VALID_UNTIL', input.licenseValidUntil],
    ['STACK_ACCESS_PASSWORD', input.stackPassword],
    ['', null],
    ['# --- Segredos da aplicação ---', null],
    ['ENCRYPTION_KEY', input.secrets.encryptionKey],
    ['CREDENTIALS_MASTER_KEY', input.secrets.credentialsMasterKey],
    ['META_APP_SECRET', input.secrets.metaAppSecret],
    ['AUTOMATION_CRON_SECRET', input.secrets.automationCronSecret],
  ];

  return `${envBlock(entries)}\n`;
}

export function renderStackCompose(input: StackBundleInput): string {
  const prefix = input.namePrefix ?? 'woocrm';
  const network = input.externalNetwork ?? DEFAULT_EXTERNAL_NETWORK;
  const app = `${prefix}-app`;
  const redis = `${prefix}-redis`;
  const cron = `${prefix}-cron`;

  return `# ==============================================================================
# Woodesk Comercial — Stack de ${input.brandName ?? 'Woodesk'} (instância self-hosted)
#
# Gerada pelo control plane para o reseller ${input.resellerId}.
# Installation ID: ${input.installationId}
# Licença válida até: ${input.licenseValidUntil}
#
# Os valores vivem no .env ao lado deste ficheiro (chmod 600). O compose
# só os referencia — este ficheiro pode ser versionado sem segredos.
# ==============================================================================

services:
  # ----------------------------------------------------------------------------
  # 1. Aplicação
  # ----------------------------------------------------------------------------
  ${app}:
    image: ${input.image}
    container_name: ${app}
    restart: unless-stopped
    networks:
      - ${network}
      - ${prefix}-internal
    depends_on:
      ${redis}:
        condition: service_healthy
    # O docker compose le o .env daqui; no Portainer (swarm) o env_file e
    # ignorado e quem resolve sao as variaveis do stack, listadas abaixo.
    env_file:
      - .env
    environment:
      - NODE_ENV=production
      - PORT=3000
      - HOSTNAME=0.0.0.0
      - REDIS_URL=redis://${redis}:6379
      - WAHA_BASE_URL=\${WAHA_BASE_URL}
      - WAHA_API_KEY=\${WAHA_API_KEY}
      - WAHA_WEBHOOK_SECRET=\${WAHA_WEBHOOK_SECRET}
      # Identidade e controlos
      - INSTALLATION_ID=\${INSTALLATION_ID}
      - LICENSE_KEY=\${LICENSE_KEY}
      - LICENSE_PUBLIC_KEY=\${LICENSE_PUBLIC_KEY}
      - STACK_ACCESS_PASSWORD=\${STACK_ACCESS_PASSWORD}
      # Supabase do super admin
      - NEXT_PUBLIC_SUPABASE_URL=\${NEXT_PUBLIC_SUPABASE_URL}
      - NEXT_PUBLIC_SUPABASE_ANON_KEY=\${NEXT_PUBLIC_SUPABASE_ANON_KEY}
      - SUPABASE_SERVICE_ROLE_KEY=\${SUPABASE_SERVICE_ROLE_KEY}
      # Armazenamento
      - STORAGE_PROVIDER=\${STORAGE_PROVIDER}
      - MINIO_ENDPOINT=\${MINIO_ENDPOINT}
      - MINIO_REGION=\${MINIO_REGION}
      - MINIO_BUCKET=\${MINIO_BUCKET}
      - MINIO_ACCESS_KEY=\${MINIO_ACCESS_KEY}
      - MINIO_SECRET_KEY=\${MINIO_SECRET_KEY}
      - MINIO_PUBLIC_BASE_URL=\${MINIO_PUBLIC_BASE_URL}
      # Segredos da aplicação
      - ENCRYPTION_KEY=\${ENCRYPTION_KEY}
      - CREDENTIALS_MASTER_KEY=\${CREDENTIALS_MASTER_KEY}
      - META_APP_SECRET=\${META_APP_SECRET}
      - AUTOMATION_CRON_SECRET=\${AUTOMATION_CRON_SECRET}
      - NEXT_PUBLIC_SITE_URL=\${NEXT_PUBLIC_SITE_URL}
      - NEXT_PUBLIC_APP_LOCALE=\${NEXT_PUBLIC_APP_LOCALE}
      - NEXT_PUBLIC_BRAND_NAME=\${NEXT_PUBLIC_BRAND_NAME}
      - NEXT_PUBLIC_BRAND_SHORT=\${NEXT_PUBLIC_BRAND_SHORT}
      - NEXT_PUBLIC_BRAND_ORG=\${NEXT_PUBLIC_BRAND_ORG}
      - NEXT_PUBLIC_BRAND_URL=\${NEXT_PUBLIC_BRAND_URL}
    labels:
      - "traefik.enable=true"
      - "traefik.docker.network=${network}"
      - "traefik.http.routers.${app}.rule=Host(\`${input.host}\`)"
      - "traefik.http.routers.${app}.entrypoints=websecure"
      - "traefik.http.routers.${app}.tls=true"
      - "traefik.http.routers.${app}.tls.certresolver=letsencrypt"
      - "traefik.http.services.${app}.loadbalancer.server.port=3000"
    deploy:
      replicas: 1
      restart_policy:
        condition: on-failure
      labels:
        - "traefik.enable=true"
        - "traefik.docker.network=${network}"
        - "traefik.http.routers.${app}.rule=Host(\`${input.host}\`)"
        - "traefik.http.routers.${app}.entrypoints=websecure"
        - "traefik.http.routers.${app}.tls=true"
        - "traefik.http.routers.${app}.tls.certresolver=letsencrypt"
        - "traefik.http.services.${app}.loadbalancer.server.port=3000"
    healthcheck:
      test: ["CMD", "node", "-e", "fetch('http://localhost:3000/api/health').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
      interval: 30s
      timeout: 5s
      retries: 3
      start_period: 25s

  # ----------------------------------------------------------------------------
  # 2. Cache em memória (Redis 7)
  # ----------------------------------------------------------------------------
  ${redis}:
    image: redis:7-alpine
    container_name: ${redis}
    restart: unless-stopped
    networks:
      - ${prefix}-internal
    command: ["redis-server", "--appendonly", "yes"]
    volumes:
      - ${prefix}-redis-data:/data
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 10s
      timeout: 5s
      retries: 5

  # ----------------------------------------------------------------------------
  # ----------------------------------------------------------------------------
  # 3. Agendador (cron interno)
  # ----------------------------------------------------------------------------
  ${cron}:
    image: alpine:latest
    container_name: ${cron}
    restart: unless-stopped
    networks:
      - ${prefix}-internal
    depends_on:
      - ${app}
    environment:
      - CRON_SECRET=\${AUTOMATION_CRON_SECRET}
      - LICENSE_KEY=\${LICENSE_KEY}
    command: >
      sh -c "
      apk add --no-cache curl tzdata &&
      cp /usr/share/zoneinfo/America/Sao_Paulo /etc/localtime &&
      echo '* * * * * curl -sf -H \\"Authorization: Bearer $$CRON_SECRET\\" http://${app}:3000/api/automations/cron > /dev/null 2>&1' > /etc/crontabs/root &&
      echo '* * * * * curl -sf -H \\"Authorization: Bearer $$CRON_SECRET\\" http://${app}:3000/api/flows/cron > /dev/null 2>&1' >> /etc/crontabs/root &&
      echo '*/5 * * * * curl -sf -X POST -H \\"Authorization: Bearer $$CRON_SECRET\\" -H \\"x-stack-license: $$LICENSE_KEY\\" http://${app}:3000/api/stacks/heartbeat > /dev/null 2>&1' >> /etc/crontabs/root &&
      crond -f -l 8
      "

# ==============================================================================
# Redes
# ==============================================================================
networks:
  ${network}:
    external: true
  ${prefix}-internal:
    driver: bridge

# ==============================================================================
# Volumes
# ==============================================================================
volumes:
  ${prefix}-redis-data:
    name: ${prefix}-redis-data
`;
}

function renderReadme(input: StackBundleInput): string {
  return `# Stack ${input.installationId}

Gerada pelo control plane do Woodesk Comercial.

* **Supabase**: ${input.supabase.url}
* **Armazenamento**: ${input.minio ? `MinIO (${input.minio.endpoint}, bucket ${input.minio.bucket})` : 'Supabase Storage'}
* **Licença**: válida até ${input.licenseValidUntil}
* **Imagem**: ${input.image}

## Subir

\`\`\`bash
chmod 600 .env
docker compose up -d
\`\`\`

Ou, no Portainer: *Stacks → Add stack → Web editor*, colar o
\`docker-compose.yml\` e definir as variáveis de ambiente a partir do
\`.env\`.

## Controlos

* A app **não arranca** sem licença válida: o container sai com erro e o
  orquestrador volta a tentar (ver \`src/lib/licensing/boot-gate.ts\`).
* A senha de controlo da stack está em \`STACK_ACCESS_PASSWORD\` no
  \`.env\` e é pedida em \`/api/stacks/control\`.
* \`GET /api/health\` devolve 503 enquanto a licença não for válida — o
  healthcheck marca o container como unhealthy.
`;
}

export function renderStackBundle(input: StackBundleInput): StackBundle {
  const prefix = input.namePrefix ?? 'woocrm';
  return {
    compose: renderStackCompose(input),
    env: renderStackEnv(input),
    composeFileName: 'docker-compose.yml',
    envFileName: '.env',
    readme: renderReadme(input),
  };
}

/**
 * Versão do bundle sem os segredos — para mostrar na UI (o `.env` real
 * só é devolvido na altura da geração, uma vez).
 */
export function renderStackEnvMasked(input: StackBundleInput): string {
  return renderStackEnv(input)
    .split('\n')
    .map((line) => {
      const separator = line.indexOf('=');
      if (separator === -1 || line.startsWith('#')) return line;
      const key = line.slice(0, separator);
      const value = line.slice(separator + 1);
      if (value.length <= 8) return `${key}=****`;
      return `${key}=${value.slice(0, 4)}…${value.slice(-4)}`;
    })
    .join('\n');
}
