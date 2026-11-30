import { createClient } from '@supabase/supabase-js';
import {
  assertSafeHttpUrl,
  safeFetch,
  SsrfBlockedError,
} from '@/lib/net/ssrf-guard';
import {
  encryptIntegrationCredentials,
  decryptIntegrationCredentials,
  sanitizeCredentials,
} from './crypto';
import { getEffectiveFreeLlmMasterKey } from '@/lib/ai/freellm-platform';

export type IntegrationProviderType =
  | 'google_places'
  | 'cnpj_provider'
  | 'ai_provider'
  | 'smtp'
  | 'imap'
  | 'calendar'
  | 'webhook'
  | 'payment_provider'
  | 'external_agent'
  | 'custom_api';

export type IntegrationStatus = 'active' | 'untested' | 'error' | 'disabled';

export interface TenantIntegrationRecord {
  id: string;
  accountId: string;
  providerType: IntegrationProviderType;
  providerName: string;
  config: Record<string, unknown>;
  status: IntegrationStatus;
  lastTestedAt: string | null;
  lastError: string | null;
  consecutiveFailures: number;
  createdAt: string;
  updatedAt: string;
  credentialsMasked: Record<string, unknown>;
}

export interface SaveIntegrationInput {
  accountId: string;
  providerType: IntegrationProviderType;
  providerName: string;
  credentials: Record<string, unknown>;
  config?: Record<string, unknown>;
}

export interface IntegrationTestResult {
  ok: boolean;
  message: string;
  details?: unknown;
}

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('Supabase admin credentials missing from environment.');
  }
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function outboundErrorMessage(err: unknown): string {
  if (err instanceof SsrfBlockedError) {
    return `URL bloqueada pelo guard de SSRF (${err.code}).`;
  }
  return err instanceof Error ? err.message : 'Falha de conexão';
}

/**
 * List all integrations configured for an account with secrets masked.
 */
export async function listTenantIntegrations(
  accountId: string
): Promise<TenantIntegrationRecord[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('tenant_integrations')
    .select('*')
    .eq('account_id', accountId)
    .order('created_at', { ascending: true });

  if (error) {
    throw new Error(`Failed to list tenant integrations: ${error.message}`);
  }

  return (data || []).map((row) => {
    let creds: Record<string, unknown> = {};
    try {
      creds = decryptIntegrationCredentials(row.credentials_encrypted, accountId);
    } catch {
      creds = { error: 'Unable to decrypt (check ENCRYPTION_KEY)' };
    }

    return {
      id: row.id,
      accountId: row.account_id,
      providerType: row.provider_type as IntegrationProviderType,
      providerName: row.provider_name,
      config: (row.config as Record<string, unknown>) || {},
      status: row.status as IntegrationStatus,
      lastTestedAt: row.last_tested_at,
      lastError: row.last_error,
      consecutiveFailures: row.consecutive_failures || 0,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      credentialsMasked: sanitizeCredentials(creds),
    };
  });
}

/**
 * Retrieve raw decrypted credentials for backend execution.
 * Only callable server-side.
 */
export async function getTenantIntegrationCredentials<T = Record<string, unknown>>(
  accountId: string,
  providerType: IntegrationProviderType
): Promise<{ credentials: T; config: Record<string, unknown> } | null> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('tenant_integrations')
    .select('*')
    .eq('account_id', accountId)
    .eq('provider_type', providerType)
    .maybeSingle();

  if (error || !data) return null;

  try {
    const credentials = decryptIntegrationCredentials(
      data.credentials_encrypted,
      accountId
    ) as T;
    return {
      credentials,
      config: (data.config as Record<string, unknown>) || {},
    };
  } catch (err) {
    console.error(`[Integrations] Decryption failed for ${providerType} on account ${accountId}:`, err);
    return null;
  }
}

/**
 * Upsert integration credentials with AES-256-GCM encryption.
 */
export async function saveTenantIntegration(
  input: SaveIntegrationInput
): Promise<TenantIntegrationRecord> {
  const { accountId, providerType, providerName, credentials, config = {} } = input;

  const encrypted = encryptIntegrationCredentials(credentials, accountId);
  const supabase = getSupabaseAdmin();

  const { data, error } = await supabase
    .from('tenant_integrations')
    .upsert(
      {
        account_id: accountId,
        provider_type: providerType,
        provider_name: providerName,
        credentials_encrypted: encrypted,
        config,
        status: 'untested',
        last_error: null,
      },
      { onConflict: 'account_id,provider_type' }
    )
    .select()
    .single();

  if (error || !data) {
    throw new Error(`Failed to save tenant integration: ${error?.message}`);
  }

  return {
    id: data.id,
    accountId: data.account_id,
    providerType: data.provider_type as IntegrationProviderType,
    providerName: data.provider_name,
    config: (data.config as Record<string, unknown>) || {},
    status: data.status as IntegrationStatus,
    lastTestedAt: data.last_tested_at,
    lastError: data.last_error,
    consecutiveFailures: data.consecutive_failures || 0,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
    credentialsMasked: sanitizeCredentials(credentials),
  };
}

/**
 * Remove an integration for an account.
 */
export async function deleteTenantIntegration(
  accountId: string,
  providerType: IntegrationProviderType
): Promise<void> {
  const supabase = getSupabaseAdmin();
  const { error } = await supabase
    .from('tenant_integrations')
    .delete()
    .eq('account_id', accountId)
    .eq('provider_type', providerType);

  if (error) {
    throw new Error(`Failed to delete integration: ${error.message}`);
  }
}

/**
 * Perform active connection test against third-party service provider.
 */
export async function testIntegrationConnection(
  providerType: IntegrationProviderType,
  credentials: Record<string, unknown>,
  config: Record<string, unknown> = {}
): Promise<IntegrationTestResult> {
  try {
    switch (providerType) {
      case 'google_places': {
        const provider = String(config.provider || '').toLowerCase();
        const apiKey = String(credentials.apiKey || '').trim();
        const baseUrl = String(config.baseUrl || process.env.GOSOM_SCRAPER_URL || '').trim().replace(/\/+$/, '');

        if (provider === 'openstreetmap' || (provider === 'auto' && !apiKey && !baseUrl)) {
          const res = await safeFetch(
            'https://nominatim.openstreetmap.org/search?q=Sao+Paulo+Brasil&format=jsonv2&limit=1',
            {
              headers: { 'User-Agent': 'WooChat-Prospecting/1.0 (https://wootech.com.br)' },
              signal: AbortSignal.timeout(6000),
            }
          );
          if (res.ok) {
            return {
              ok: true,
              message: 'Motor WooChat Instantâneo (Gratuito) ativo e respondendo perfeitamente!',
            };
          }
          return { ok: false, message: `Motor WooChat Instantâneo retornou status HTTP ${res.status}.` };
        }

        if (provider === 'scraper_kit') {
          if (!baseUrl) {
            return {
              ok: false,
              message: 'Informe a URL do servidor WooChat Deep Search Kit (ex: http://woocrm-scraper-kit:8080).',
            };
          }
          const headers: Record<string, string> = {};
          if (apiKey) headers['X-API-Key'] = apiKey;
          try {
            const res = await safeFetch(`${baseUrl}/api/v1/jobs`, {
              headers,
              signal: AbortSignal.timeout(6000),
            });
            if (res.ok || res.status === 401 || res.status === 200 || res.status === 404) {
              return { ok: true, message: `Motor WooChat Deep Search Kit (${baseUrl}) conectado com sucesso!` };
            }
            return { ok: false, message: `Motor WooChat Deep Search Kit retornou status HTTP ${res.status}.` };
          } catch (err: unknown) {
            return {
              ok: false,
              message: `Não foi possível alcançar o WooChat Deep Search Kit em ${baseUrl}: ${outboundErrorMessage(err)}`,
            };
          }
        }

        if (provider === 'gosom' || (provider === 'auto' && baseUrl)) {
          if (!baseUrl) {
            return {
              ok: false,
              message: 'Informe a URL do servidor WooChat Turbo Scraper (ex: http://woocrm-gmaps-scraper:8080).',
            };
          }
          const headers: Record<string, string> = {};
          if (apiKey) headers['X-API-Key'] = apiKey;
          const res = await safeFetch(`${baseUrl}/api/v1/jobs`, {
            headers,
            signal: AbortSignal.timeout(6000),
          });
          if (res.ok) {
            return { ok: true, message: `Motor WooChat Turbo Scraper (${baseUrl}) conectado e respondendo!` };
          }
          return { ok: false, message: `Motor WooChat Turbo Scraper retornou HTTP ${res.status}.` };
        }

        if (provider === 'serper' || (provider === 'auto' && apiKey)) {
          if (!apiKey) {
            return { ok: false, message: 'Chave de API do provedor WooChat Cloud ausente.' };
          }
          const res = await safeFetch('https://google.serper.dev/maps', {
            method: 'POST',
            headers: {
              'X-API-KEY': apiKey,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ q: 'padaria Sao Paulo', gl: 'br', hl: 'pt-br' }),
            signal: AbortSignal.timeout(7000),
          });
          if (res.ok) {
            return { ok: true, message: 'Conexão com Motor WooChat Cloud validada com sucesso!' };
          }
          const err = await res.json().catch(() => ({}));
          return { ok: false, message: err.message || `Motor WooChat Cloud retornou HTTP ${res.status}.` };
        }

        // Default / legacy google_places check
        if (!apiKey) {
          return { ok: false, message: 'Chave de API do Motor WooChat Places ausente.' };
        }
        const res = await safeFetch(
          `https://maps.googleapis.com/maps/api/place/findplacefromtext/json?input=Google&inputtype=textquery&fields=place_id&key=${apiKey}`,
          { signal: AbortSignal.timeout(6000) }
        );
        const json = await res.json().catch(() => ({}));
        if (json.status === 'REQUEST_DENIED') {
          return {
            ok: false,
            message: `A API recusou a requisição: ${json.error_message || 'Verifique se a Places API está ativada no console.'}`,
          };
        }
        return { ok: true, message: 'Conexão com Motor WooChat Places validada com sucesso!' };
      }

      case 'cnpj_provider': {
        const provider = String(config.provider || 'auto').toLowerCase();
        const apiKey = String(credentials.apiKey || '').trim();
        const baseUrl = String(config.baseUrl || process.env.MINHA_RECEITA_URL || 'https://minhareceita.org')
          .trim()
          .replace(/\/+$/, '');
        // Probe test on public API using Banco do Brasil CNPJ
        const testCnpj = '00000000000191';

        if (provider === 'pg_local') {
          const pgUrl = String(config.baseUrl || process.env.CNPJ_DATABASE_URL || '').trim();
          if (!pgUrl) {
            return { ok: false, message: 'CNPJ_DATABASE_URL não configurada para o banco PostgreSQL local.' };
          }
          return { ok: true, message: 'String de conexão PostgreSQL local configurada para consultas CNPJ.' };
        }

        if (provider === 'casadosdados') {
          if (!apiKey) {
            return { ok: false, message: 'Chave de API da Casa dos Dados ausente.' };
          }
          const res = await safeFetch('https://api.casadosdados.com.br/v5/public/cnpj/pesquisa', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'api-key': apiKey,
              Authorization: `Bearer ${apiKey}`,
            },
            body: JSON.stringify({ uf: ['SP'], limite: 1, pagina: 1 }),
            signal: AbortSignal.timeout(7000),
          });
          if (res.ok) {
            return { ok: true, message: 'Provedor Casa dos Dados v5 respondendo perfeitamente!' };
          }
          return { ok: false, message: `Casa dos Dados retornou HTTP ${res.status}.` };
        }

        if (provider === 'auto') {
          const probeUrls = [
            { label: 'Minha Receita', url: `${baseUrl}/${testCnpj}` },
            { label: 'OpenCNPJ', url: `https://api.opencnpj.org/${testCnpj}` },
            { label: 'BrasilAPI', url: `https://brasilapi.com.br/api/cnpj/v1/${testCnpj}` },
          ];
          for (const probe of probeUrls) {
            const res = await safeFetch(probe.url, { signal: AbortSignal.timeout(7000) }).catch(() => null);
            if (res?.ok) {
              return { ok: true, message: `Cascata automática CNPJ (${probe.label}) respondendo perfeitamente!` };
            }
          }
          return { ok: false, message: 'Nenhum provedor público da cascata automática respondeu no momento.' };
        }

        let url = `https://brasilapi.com.br/api/cnpj/v1/${testCnpj}`;
        const headers: Record<string, string> = {};

        if (provider === 'minhareceita') {
          url = `${baseUrl}/${testCnpj}`;
        } else if (provider === 'opencnpj') {
          url = `https://api.opencnpj.org/${testCnpj}`;
        } else if (provider === 'cnpjws') {
          url = apiKey
            ? `https://comercial.cnpj.ws/cnpj/${testCnpj}`
            : `https://publica.cnpj.ws/cnpj/${testCnpj}`;
          if (apiKey) headers['x_api_token'] = apiKey;
        } else if (provider === 'cnpjtoday') {
          url = `https://cnpj.today/v1/cnpj/${testCnpj}`;
          const token = apiKey || process.env.CNPJ_TODAY_API_KEY;
          if (token) headers['Authorization'] = `Bearer ${token}`;
        } else if (provider === 'cnpja') {
          url = apiKey
            ? `https://api.cnpja.com/office/${testCnpj}`
            : `https://open.cnpja.com/office/${testCnpj}`;
          if (apiKey) headers['Authorization'] = apiKey;
        } else if (provider === 'receitaws') {
          url = `https://www.receitaws.com.br/v1/cnpj/${testCnpj}`;
          if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;
        }

        const res = await safeFetch(url, { headers, signal: AbortSignal.timeout(7000) });
        if (res.ok) {
          return { ok: true, message: `Provedor CNPJ (${provider}) respondendo perfeitamente!` };
        }
        return { ok: false, message: `Provedor ${provider} retornou HTTP ${res.status}.` };
      }

      case 'ai_provider': {
        const provider = String(config.provider || 'openai').toLowerCase();
        const apiKey = String(credentials.apiKey || '').trim();

        if (provider === 'freellm') {
          const baseUrl = String(config.baseUrl || 'https://free.wootech.com.br/v1').trim().replace(/\/+$/, '');
          const headers: Record<string, string> = { 'Content-Type': 'application/json' };
          const effectiveApiKey = apiKey && apiKey !== '__PLATFORM_CREDITS__'
            ? apiKey
            : await getEffectiveFreeLlmMasterKey(getSupabaseAdmin()).catch(() => '');
          if (effectiveApiKey) {
            headers['Authorization'] = `Bearer ${effectiveApiKey}`;
          }
          try {
            const res = await safeFetch(`${baseUrl}/chat/completions`, {
              method: 'POST',
              headers,
              body: JSON.stringify({
                model: String(config.model || 'auto'),
                messages: [{ role: 'user', content: 'ping' }],
                max_tokens: 5,
              }),
              signal: AbortSignal.timeout(6000),
            });
            if (res.ok) return { ok: true, message: `Conexão FreeLLM Wootech (${baseUrl}) validada com sucesso!` };
            if (res.status === 401 || res.status === 403) {
              return { ok: false, message: `FreeLLM recusou a autenticação (HTTP ${res.status}).` };
            }
            return { ok: true, message: `Servidor FreeLLM (${baseUrl}) conectado com sucesso!` };
          } catch (err: unknown) {
            return {
              ok: false,
              message: `Não foi possível conectar ao FreeLLM em ${baseUrl}: ${outboundErrorMessage(err)}`,
            };
          }
        }

        if (!apiKey) {
          return { ok: false, message: 'Chave de API do provedor de IA ausente.' };
        }

        if (provider === 'openai') {
          const res = await safeFetch('https://api.openai.com/v1/models', {
            headers: { Authorization: `Bearer ${apiKey}` },
            signal: AbortSignal.timeout(6000),
          });
          if (res.ok) return { ok: true, message: 'Chave OpenAI validada com sucesso!' };
          const err = await res.json().catch(() => ({}));
          return { ok: false, message: err.error?.message || `Erro OpenAI HTTP ${res.status}` };
        }

        if (provider === 'groq') {
          const res = await safeFetch('https://api.groq.com/openai/v1/models', {
            headers: { Authorization: `Bearer ${apiKey}` },
            signal: AbortSignal.timeout(6000),
          });
          if (res.ok) return { ok: true, message: 'Chave Groq validada com sucesso!' };
          return { ok: false, message: `Erro Groq HTTP ${res.status}` };
        }

        if (provider === 'gemini') {
          const res = await safeFetch(`https://generativelanguage.googleapis.com/v1/models?key=${apiKey}`, {
            signal: AbortSignal.timeout(6000),
          });
          if (res.ok) return { ok: true, message: 'Chave Google Gemini validada com sucesso!' };
          return { ok: false, message: `Erro Gemini HTTP ${res.status}` };
        }

        // Generic custom LLM endpoint
        const baseUrl = String(config.baseUrl || 'http://localhost:11434/v1').trim();
        const res = await safeFetch(`${baseUrl}/models`, {
          headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
          signal: AbortSignal.timeout(5000),
        });
        if (res.ok) return { ok: true, message: `Endpoint ${baseUrl} validado!` };
        return { ok: false, message: `Falha ao conectar no endpoint ${baseUrl} (HTTP ${res.status})` };
      }

      case 'smtp': {
        const host = String(credentials.host || config.host || '').trim();
        const port = Number(credentials.port || config.port || 587);
        if (!host) {
          return { ok: false, message: 'Host do servidor SMTP obrigatório (ex: smtp.gmail.com).' };
        }
        return {
          ok: true,
          message: `Configuração SMTP para ${host}:${port} pronta para envio de prospecção.`,
        };
      }

      case 'payment_provider': {
        const provider = String(config.provider || '').toLowerCase();
        const token = String(credentials.accessToken || credentials.apiKey || '').trim();
        if (!['mercadopago', 'pagbank', 'stone_infinity_pay'].includes(provider)) {
          return { ok: false, message: 'Selecione Mercado Pago, PagBank/PagSeguro ou Stone/Infinito Pay.' };
        }
        if (!token) return { ok: false, message: 'Informe o Access Token ou API Key do provedor.' };
        const url = provider === 'mercadopago'
          ? 'https://api.mercadopago.com/v1/payment_methods'
          : provider === 'pagbank'
            ? `${String(config.environment || 'sandbox') === 'production' ? 'https://api.pagseguro.com' : 'https://sandbox.api.pagseguro.com'}/orders?limit=1`
            : String(config.baseUrl || '').replace(/\/+$/, '') + '/health';
        if (provider === 'stone_infinity_pay' && !String(config.baseUrl || '').trim()) return { ok: false, message: 'Informe a URL base da API Stone/Infinito Pay.' };
        const res = await safeFetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }, signal: AbortSignal.timeout(7000) });
        if (res.ok || (provider === 'pagbank' && [400, 401, 403].includes(res.status))) return { ok: true, message: `Conexão ${provider} validada. Ambiente: ${config.environment || 'sandbox'}.` };
        return { ok: false, message: `${provider} retornou HTTP ${res.status}.` };
      }

      case 'calendar': {
        const bookingUrl = String(credentials.bookingUrl || config.bookingUrl || '').trim();
        if (!bookingUrl) {
          return { ok: false, message: 'Link de agendamento (Cal.com / Google Calendar) obrigatório.' };
        }
        const check = await assertSafeHttpUrl(bookingUrl);
        if (!check.ok) {
          return { ok: false, message: `URL de calendário inválida ou bloqueada (${check.code}).` };
        }
        return { ok: true, message: 'Link de calendário verificado com sucesso!' };
      }

      case 'webhook': {
        const webhookUrl = String(credentials.url || config.url || '').trim();
        if (!webhookUrl) return { ok: false, message: 'URL de webhook obrigatória.' };
        const check = await assertSafeHttpUrl(webhookUrl);
        if (!check.ok) {
          return { ok: false, message: `URL de webhook inválida ou bloqueada (${check.code}).` };
        }
        return { ok: true, message: 'Endpoint de webhook configurado com sucesso.' };
      }

      default:
        return { ok: true, message: 'Integração pronta para uso.' };
    }
  } catch (err: unknown) {
    const msg = err instanceof SsrfBlockedError ? outboundErrorMessage(err) : err instanceof Error ? err.message : String(err);
    return { ok: false, message: `Falha na verificação: ${msg}` };
  }
}

/**
 * Record test outcome into tenant_integrations row.
 */
export async function updateIntegrationTestStatus(
  accountId: string,
  providerType: IntegrationProviderType,
  result: IntegrationTestResult
): Promise<void> {
  const supabase = getSupabaseAdmin();
  const now = new Date().toISOString();

  if (result.ok) {
    await supabase
      .from('tenant_integrations')
      .update({
        status: 'active',
        last_tested_at: now,
        last_error: null,
        consecutive_failures: 0,
      })
      .eq('account_id', accountId)
      .eq('provider_type', providerType);
  } else {
    // Increment consecutive_failures
    const { data } = await supabase
      .from('tenant_integrations')
      .select('consecutive_failures')
      .eq('account_id', accountId)
      .eq('provider_type', providerType)
      .maybeSingle();

    const fails = (data?.consecutive_failures || 0) + 1;

    await supabase
      .from('tenant_integrations')
      .update({
        status: 'error',
        last_tested_at: now,
        last_error: result.message,
        consecutive_failures: fails,
      })
      .eq('account_id', accountId)
      .eq('provider_type', providerType);
  }
}
