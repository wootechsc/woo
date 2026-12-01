import type { SupabaseClient } from '@supabase/supabase-js';
import { getDefaultModulesForSegment } from '@/lib/segments';

export const MODULE_CODES = [
  'crm',
  'inbox',
  'tasks',
  'automations',
  'flows',
  'ai_agents',
  'knowledge_base',
  'broadcasts',
  'prospecting',
  'cadences',
  'radar_cnpj',
  'reports_advanced',
  'api_access',
  'whatsapp_meta',
  'whatsapp_qr',
  'white_label',
  'real_estate',
  'medical_clinic',
  'medical_clinic_commercial',
  'construction_store',
  'barbershop',
  'legal_services',
  'automotive',
] as const;

export type ModuleCode = (typeof MODULE_CODES)[number];

export interface ModuleCatalogMeta {
  code: ModuleCode;
  name: string;
  description: string | null;
  category: string;
  isCore: boolean;
  sortOrder: number;
}

export const DEFAULT_MODULE_CATALOG: readonly ModuleCatalogMeta[] = [
  {
    code: 'crm',
    name: 'CRM e contatos',
    description: 'Contatos, negócios e pipeline comercial.',
    category: 'core',
    isCore: true,
    sortOrder: 10,
  },
  {
    code: 'inbox',
    name: 'Inbox WhatsApp',
    description: 'Central de conversas e atendimento.',
    category: 'core',
    isCore: true,
    sortOrder: 20,
  },
  {
    code: 'tasks',
    name: 'Tarefas e Follow-up',
    description: 'Lembretes e tarefas operacionais vinculadas a contatos e negócios.',
    category: 'core',
    isCore: false,
    sortOrder: 25,
  },
  {
    code: 'automations',
    name: 'Automações',
    description: 'Automações orientadas a eventos.',
    category: 'engagement',
    isCore: false,
    sortOrder: 30,
  },
  {
    code: 'flows',
    name: 'Funis e fluxos',
    description: 'Construtor visual de funis e formulários.',
    category: 'engagement',
    isCore: false,
    sortOrder: 40,
  },
  {
    code: 'ai_agents',
    name: 'Agentes de IA',
    description: 'Agentes, autoatendimento e ações autônomas.',
    category: 'ai',
    isCore: false,
    sortOrder: 50,
  },
  {
    code: 'knowledge_base',
    name: 'Base de conhecimento',
    description: 'RAG e respostas baseadas em documentos.',
    category: 'ai',
    isCore: false,
    sortOrder: 60,
  },
  {
    code: 'broadcasts',
    name: 'Campanhas',
    description: 'Disparos e campanhas segmentadas.',
    category: 'engagement',
    isCore: false,
    sortOrder: 70,
  },
  {
    code: 'prospecting',
    name: 'Prospecção B2B',
    description: 'Busca e importação de novos leads.',
    category: 'sales',
    isCore: false,
    sortOrder: 80,
  },
  {
    code: 'cadences',
    name: 'Cadências',
    description: 'Sequências comerciais multietapas.',
    category: 'sales',
    isCore: false,
    sortOrder: 90,
  },
  {
    code: 'radar_cnpj',
    name: 'Radar CNPJ',
    description: 'Prospecção por empresas e dados cadastrais.',
    category: 'sales',
    isCore: false,
    sortOrder: 100,
  },
  {
    code: 'reports_advanced',
    name: 'Relatórios avançados',
    description: 'Indicadores e análises avançadas.',
    category: 'analytics',
    isCore: false,
    sortOrder: 110,
  },
  {
    code: 'api_access',
    name: 'Acesso à API',
    description: 'Integrações por API pública.',
    category: 'platform',
    isCore: false,
    sortOrder: 120,
  },
  {
    code: 'whatsapp_meta',
    name: 'WhatsApp Meta',
    description: 'Conexão oficial com a Meta Cloud API.',
    category: 'channels',
    isCore: false,
    sortOrder: 130,
  },
  {
    code: 'whatsapp_qr',
    name: 'WhatsApp QR',
    description: 'Conexão por QR Code/WooChat API.',
    category: 'channels',
    isCore: false,
    sortOrder: 140,
  },
  {
    code: 'white_label',
    name: 'White label',
    description: 'Marca e stack personalizadas.',
    category: 'platform',
    isCore: false,
    sortOrder: 150,
  },
  {
    code: 'real_estate',
    name: 'Módulo imobiliário (ImobIA)',
    description: 'Recursos e cadastro de imóveis para imobiliárias.',
    category: 'vertical',
    isCore: false,
    sortOrder: 200,
  },
  {
    code: 'medical_clinic',
    name: 'Módulo de clínicas (ClínicaIA)',
    description: 'Recursos e cadastro de pacientes para clínicas.',
    category: 'vertical',
    isCore: false,
    sortOrder: 210,
  },
  {
    code: 'medical_clinic_commercial',
    name: 'Clínica Comercial IA',
    description: 'Agenda de pacientes, confirmação, pagamento de sinal e reativação comercial.',
    category: 'vertical',
    isCore: false,
    sortOrder: 215,
  },
  {
    code: 'construction_store',
    name: 'Módulo de materiais (ObraIA)',
    description: 'Recursos para lojas de materiais e comércio.',
    category: 'vertical',
    isCore: false,
    sortOrder: 220,
  },
  {
    code: 'barbershop',
    name: 'Módulo de barbearias (BarbeariaIA)',
    description: 'Recursos para barbearias, salões e estética.',
    category: 'vertical',
    isCore: false,
    sortOrder: 230,
  },
  {
    code: 'legal_services',
    name: 'Módulo jurídico (AdvogadoIA)',
    description: 'Triagem de demandas, consultas e casos jurídicos.',
    category: 'vertical',
    isCore: false,
    sortOrder: 240,
  },
  {
    code: 'automotive',
    name: 'Módulo automotivo (AutoIA)',
    description: 'Clientes, veículos, orçamentos, serviços e revisões.',
    category: 'vertical',
    isCore: false,
    sortOrder: 250,
  },
];

export function isModuleCode(value: unknown): value is ModuleCode {
  return typeof value === 'string' && (MODULE_CODES as readonly string[]).includes(value);
}

export class FeatureNotIncludedError extends Error {
  readonly code = 'FEATURE_NOT_INCLUDED';
  readonly moduleCode: ModuleCode;

  constructor(moduleCode: ModuleCode) {
    super(`O módulo '${moduleCode}' não está incluído no plano atual.`);
    this.name = 'FeatureNotIncludedError';
    this.moduleCode = moduleCode;
  }
}

export class ModuleToggleError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = 'ModuleToggleError';
    this.status = status;
  }
}

export interface AccountModule {
  code: ModuleCode;
  name: string;
  description: string | null;
  category: string;
  enabled: boolean;
  isCore: boolean;
}

export type AccountModuleSource = 'core' | 'preset' | 'manual' | 'admin' | 'legacy';

export interface EffectiveAccountModule {
  code: ModuleCode;
  name: string;
  description: string | null;
  category: string;
  isCore: boolean;
  entitledByPlan: boolean;
  enabledByAccount: boolean;
  effectiveEnabled: boolean;
  source: AccountModuleSource;
}

type ModuleRow = {
  code: string;
  name: string;
  description?: string | null;
  category?: string | null;
  is_core?: boolean | null;
  sort_order?: number | null;
};

type PlanModuleRow = {
  enabled?: boolean | null;
  modules?: ModuleRow | ModuleRow[] | null;
};

type AccountModuleRow = {
  module_code: string;
  enabled: boolean;
  source?: string | null;
  status?: string | null;
  starts_at?: string | null;
  expires_at?: string | null;
};

export async function getAccountModules(
  supabase: SupabaseClient,
  accountId: string
): Promise<AccountModule[]> {
  const { data: subscription } = await supabase
    .from('subscriptions')
    .select('plan_id, status')
    .eq('account_id', accountId)
    .maybeSingle();

  // Preserve the historic permissive behavior for unmigrated accounts and
  // accounts without an active subscription.
  if (
    !subscription ||
    (subscription.status !== 'active' && subscription.status !== 'trial')
  ) {
    return [];
  }

  const { data, error } = await supabase
    .from('plan_modules')
    .select('enabled, modules(code, name, description, category, is_core)')
    .eq('plan_id', subscription.plan_id);

  if (error || !data) return [];

  return (data as unknown as PlanModuleRow[])
    .map((row) => {
      const moduleRow = Array.isArray(row.modules)
        ? row.modules[0]
        : row.modules;
      if (!moduleRow || !MODULE_CODES.includes(moduleRow.code as ModuleCode))
        return null;
      return {
        code: moduleRow.code as ModuleCode,
        name: moduleRow.name,
        description: moduleRow.description ?? null,
        category: moduleRow.category ?? 'core',
        enabled: row.enabled !== false,
        isCore: moduleRow.is_core === true,
      };
    })
    .filter((item): item is AccountModule => item !== null);
}

export async function hasModule(
  supabase: SupabaseClient,
  accountId: string,
  moduleCode: ModuleCode
): Promise<boolean> {
  const modules = await getAccountModules(supabase, accountId);
  // Empty means legacy/unmigrated; keep existing tenants operational.
  if (modules.length === 0) return true;
  return modules.some((module) => module.code === moduleCode && module.enabled);
}

export async function requireModule(
  supabase: SupabaseClient,
  accountId: string,
  moduleCode: ModuleCode
): Promise<void> {
  if (!(await isModuleEnabledForAccount(supabase, accountId, moduleCode))) {
    throw new FeatureNotIncludedError(moduleCode);
  }
}

/**
 * Resolves the effective modules for an account by intersecting:
 * 1. Commercial entitlement (`plan_modules` when subscription is active/trial)
 * 2. Experience preferences (`account_modules` from niche preset or manual toggles)
 *
 * Legacy accounts with no rows in `account_modules` keep all entitled modules enabled
 * so existing workspaces do not lose menu items unexpectedly.
 */
export async function getEffectiveAccountModules(
  supabase: SupabaseClient,
  accountId: string
): Promise<EffectiveAccountModule[]> {
  const [catalogRes, planModules, accountModsRes] = await Promise.all([
    supabase
      .from('modules')
      .select('code, name, description, category, is_core, sort_order')
      .eq('is_active', true)
      .order('sort_order'),
    getAccountModules(supabase, accountId),
    supabase
      .from('account_modules')
      .select('module_code, enabled, source, status, starts_at, expires_at')
      .eq('account_id', accountId),
  ]);

  const catalogMap = new Map<ModuleCode, ModuleCatalogMeta>();
  for (const fallback of DEFAULT_MODULE_CATALOG) {
    catalogMap.set(fallback.code, fallback);
  }

  if (!catalogRes.error && Array.isArray(catalogRes.data)) {
    for (const row of catalogRes.data as ModuleRow[]) {
      if (!isModuleCode(row.code)) continue;
      const fallback = catalogMap.get(row.code);
      catalogMap.set(row.code, {
        code: row.code,
        name: row.name || fallback?.name || row.code,
        description: row.description ?? fallback?.description ?? null,
        category: row.category || fallback?.category || 'core',
        isCore: row.is_core === true || Boolean(fallback?.isCore),
        sortOrder: row.sort_order ?? fallback?.sortOrder ?? 999,
      });
    }
  }

  const planMap = new Map<ModuleCode, boolean>();
  const hasPlanRules = planModules.length > 0;
  for (const pm of planModules) {
    planMap.set(pm.code, pm.enabled);
  }

  const now = Date.now();
  const accountMap = new Map<ModuleCode, {
    enabled: boolean;
    source: AccountModuleSource;
    status: string;
    startsAt: number | null;
    expiresAt: number | null;
  }>();
  const accountRows =
    !accountModsRes.error && Array.isArray(accountModsRes.data)
      ? (accountModsRes.data as AccountModuleRow[])
      : [];

  for (const row of accountRows) {
    if (!isModuleCode(row.module_code)) continue;
    const rawSource = row.source;
    const source: AccountModuleSource =
      rawSource === 'manual' || rawSource === 'admin' || rawSource === 'preset'
        ? rawSource
        : 'preset';
    const startsAt = row.starts_at ? Date.parse(row.starts_at) : null;
    const expiresAt = row.expires_at ? Date.parse(row.expires_at) : null;
    accountMap.set(row.module_code, {
      enabled: row.enabled !== false,
      source,
      status: row.status ?? 'enabled',
      startsAt: Number.isFinite(startsAt) ? startsAt : null,
      expiresAt: Number.isFinite(expiresAt) ? expiresAt : null,
    });
  }

  const hasAccountOverrides = accountMap.size > 0;

  return Array.from(catalogMap.values())
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((meta) => {
      const entitledByPlan = meta.isCore
        ? true
        : hasPlanRules
          ? (planMap.get(meta.code) ?? true)
          : true;

      let enabledByAccount = true;
      let source: AccountModuleSource = meta.isCore ? 'core' : 'legacy';

      if (meta.isCore) {
        enabledByAccount = true;
        source = 'core';
      } else if (hasAccountOverrides) {
        const entry = accountMap.get(meta.code);
        if (entry) {
          const withinWindow =
            (entry.startsAt === null || entry.startsAt <= now) &&
            (entry.expiresAt === null || entry.expiresAt > now);
          const activeStatus = entry.status === 'enabled' || entry.status === 'trial';
          enabledByAccount = entry.enabled && activeStatus && withinWindow;
          source = entry.source;
        } else {
          enabledByAccount = false;
          source = 'preset';
        }
      }

      // A platform/re reseller admin can grant an account-level override for
      // a manually activated module without changing the reseller's plan.
      const adminOverride = source === 'admin' && enabledByAccount;
      const effectiveEnabled = meta.isCore || ((entitledByPlan || adminOverride) && enabledByAccount);

      return {
        code: meta.code,
        name: meta.name,
        description: meta.description,
        category: meta.category,
        isCore: meta.isCore,
        entitledByPlan,
        enabledByAccount,
        effectiveEnabled,
        source,
      };
    });
}

/**
 * Checks whether a module is enabled for UI navigation and workspace access.
 * Differs from `hasModule` by respecting account niche preferences in addition
 * to commercial plan entitlements.
 */
export async function isModuleEnabledForAccount(
  supabase: SupabaseClient,
  accountId: string,
  moduleCode: ModuleCode
): Promise<boolean> {
  const effective = await getEffectiveAccountModules(supabase, accountId);
  const found = effective.find((m) => m.code === moduleCode);
  return found ? found.effectiveEnabled : true;
}

/**
 * Applies a niche's preset module set into `account_modules`.
 * Best-effort safe when `account_modules` or `modules` tables are not yet migrated.
 */
export async function applyNicheModules(
  supabase: SupabaseClient,
  accountId: string,
  segmentId: string | null | undefined,
  options: { preserveManual?: boolean; source?: 'preset' | 'admin' } = {}
): Promise<void> {
  const defaultSet = new Set<ModuleCode>(getDefaultModulesForSegment(segmentId));
  const source = options.source ?? 'preset';

  const { data: dbModules, error: modErr } = await supabase
    .from('modules')
    .select('code, is_core')
    .eq('is_active', true);

  if (modErr || !dbModules || dbModules.length === 0) {
    return;
  }

  let manualCodes = new Set<string>();
  if (options.preserveManual) {
    const { data: existingRows } = await supabase
      .from('account_modules')
      .select('module_code, source')
      .eq('account_id', accountId)
      .eq('source', 'manual');

    if (Array.isArray(existingRows)) {
      manualCodes = new Set(
        existingRows.map((row: { module_code: string }) => row.module_code)
      );
    }
  }

  const rowsToUpsert = (dbModules as Array<{ code: string; is_core?: boolean | null }>)
    .filter((mod) => isModuleCode(mod.code) && !manualCodes.has(mod.code))
    .map((mod) => ({
      account_id: accountId,
      module_code: mod.code,
      enabled: mod.is_core === true || defaultSet.has(mod.code as ModuleCode),
      source,
    }));

  if (rowsToUpsert.length === 0) return;

  const { error: upsertErr } = await supabase
    .from('account_modules')
    .upsert(rowsToUpsert, { onConflict: 'account_id,module_code' });

  if (upsertErr) {
    console.warn('[saas/modules] applyNicheModules upsert warning:', upsertErr.message);
  }
}

/**
 * Enables or disables a single module for an account, validating core protection
 * and commercial plan entitlement.
 */
export async function setAccountModuleEnabled(
  supabase: SupabaseClient,
  accountId: string,
  moduleCode: ModuleCode,
  enabled: boolean,
  source: 'manual' | 'admin' = 'manual'
): Promise<EffectiveAccountModule[]> {
  const effective = await getEffectiveAccountModules(supabase, accountId);
  const target = effective.find((m) => m.code === moduleCode);

  if (!target) {
    throw new ModuleToggleError(`Módulo '${moduleCode}' não encontrado.`, 404);
  }

  if (target.isCore && !enabled) {
    throw new ModuleToggleError('Módulos essenciais não podem ser desativados.', 400);
  }

  if (enabled && !target.entitledByPlan && source !== 'admin') {
    throw new ModuleToggleError(
      `O módulo '${target.name}' não está incluído no seu plano atual.`,
      403
    );
  }

  const hasAnyRows = effective.some((m) => m.source !== 'core' && m.source !== 'legacy');

  if (!hasAnyRows) {
    // First time customizing a legacy account: materialize current state for all
    // modules so toggling one module off doesn't implicitly turn off others.
    const { data: dbModules } = await supabase
      .from('modules')
      .select('code')
      .eq('is_active', true);

    const activeDbCodes = new Set(
      Array.isArray(dbModules)
        ? dbModules.map((row: { code: string }) => row.code)
        : []
    );

    const seedRows = effective
      .filter((m) => activeDbCodes.size === 0 || activeDbCodes.has(m.code))
      .map((m) => ({
        account_id: accountId,
        module_code: m.code,
        enabled: m.code === moduleCode ? enabled : m.effectiveEnabled,
        source: m.code === moduleCode ? source : 'preset',
        status: m.code === moduleCode ? (enabled ? 'enabled' : 'disabled') : 'enabled',
      }));

    const { error } = await supabase
      .from('account_modules')
      .upsert(seedRows, { onConflict: 'account_id,module_code' });

    if (error) {
      throw new ModuleToggleError(error.message, 500);
    }
  } else {
    const { error } = await supabase
      .from('account_modules')
      .upsert(
        {
          account_id: accountId,
          module_code: moduleCode,
          enabled,
          source,
          status: enabled ? 'enabled' : 'disabled',
        },
        { onConflict: 'account_id,module_code' }
      );

    if (error) {
      throw new ModuleToggleError(error.message, 500);
    }
  }

  return getEffectiveAccountModules(supabase, accountId);
}

/**
 * Updates multiple account modules in a single batch (used by onboarding).
 */
export async function setAccountModulesBatch(
  supabase: SupabaseClient,
  accountId: string,
  enabledCodes: readonly ModuleCode[],
  source: 'preset' | 'manual' | 'admin' = 'manual'
): Promise<EffectiveAccountModule[]> {
  const effective = await getEffectiveAccountModules(supabase, accountId);
  const desiredSet = new Set<ModuleCode>(enabledCodes);

  const { data: dbModules } = await supabase
    .from('modules')
    .select('code')
    .eq('is_active', true);

  const activeDbCodes = new Set(
    Array.isArray(dbModules)
      ? dbModules.map((row: { code: string }) => row.code)
      : []
  );

  const rows = effective
    .filter((m) => activeDbCodes.size === 0 || activeDbCodes.has(m.code))
    .map((m) => ({
      account_id: accountId,
      module_code: m.code,
      enabled: m.isCore || (m.entitledByPlan && desiredSet.has(m.code)),
      source: m.isCore ? 'preset' : source,
    }));

  if (rows.length > 0) {
    const { error } = await supabase
      .from('account_modules')
      .upsert(rows, { onConflict: 'account_id,module_code' });
    if (error) {
      throw new ModuleToggleError(error.message, 500);
    }
  }

  return getEffectiveAccountModules(supabase, accountId);
}
