'use client';

import { useEffect, useState, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  Zap,
  Activity,
  Building2,
  KeyRound,
  Layers,
  Users,
  Mail,
  ShieldCheck,
  ShieldAlert,
  Clock,
  Coins,
  CheckCircle2,
  RefreshCw,
  Search,
  Bot,
  Radio,
  Sliders,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '@/hooks/use-auth';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { ManageFreeLlmCreditsDialog } from '@/components/platform/manage-freellm-credits-dialog';
import type {
  PlatformFreeLlmConfigRecord,
  AccountFreeLlmCreditRecord,
} from '@/lib/ai/freellm-platform';

export default function PlatformFreeLlmPage() {
  const { user, isMegaAdmin: authIsMegaAdmin, loading: authLoading } = useAuth();

  const [loading, setLoading] = useState(true);
  const [isMegaAdmin, setIsMegaAdmin] = useState(false);
  const [config, setConfig] = useState<PlatformFreeLlmConfigRecord | null>(null);
  const [accounts, setAccounts] = useState<AccountFreeLlmCreditRecord[]>([]);
  const [stats, setStats] = useState({
    totalAccountsWithCredits: 0,
    totalAllocatedTokens: 0,
    totalUsedTokens: 0,
    totalRemainingTokens: 0,
  });

  // Config editing state
  const [baseUrl, setBaseUrl] = useState('https://free.wootech.com.br/v1');
  const [apiKey, setApiKey] = useState('');
  const [defaultModel, setDefaultModel] = useState('auto');
  const [isActive, setIsActive] = useState(true);
  const [savingConfig, setSavingConfig] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);

  // Search & Filter
  const [search, setSearch] = useState('');
  const [accountType, setAccountType] = useState<'all' | 'reseller' | 'client'>('all');
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>([]);
  const [selectedAccount, setSelectedAccount] = useState<AccountFreeLlmCreditRecord | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const selectedAccounts = accounts.filter((account) => selectedAccountIds.includes(account.accountId));

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/platform/freellm');
      const data = await res.json();
      if (res.ok) {
        setIsMegaAdmin(true);
        setConfig(data.config);
        setAccounts(data.accounts || []);
        setStats(data.stats || {
          totalAccountsWithCredits: 0,
          totalAllocatedTokens: 0,
          totalUsedTokens: 0,
          totalRemainingTokens: 0,
        });
        if (data.config) {
          setBaseUrl(data.config.baseUrl || 'https://free.wootech.com.br/v1');
          setDefaultModel(data.config.defaultModel || 'auto');
          setIsActive(data.config.isActive ?? true);
        }
      } else {
        setIsMegaAdmin(false);
      }
    } catch {
      toast.error('Erro ao carregar dados do FreeLLM.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) {
      void loadData();
    }
  }, [user, loadData]);

  const handleSaveMasterConfig = async () => {
    setSavingConfig(true);
    try {
      const res = await fetch('/api/platform/freellm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseUrl: baseUrl.trim(),
          apiKey: apiKey.trim() || undefined,
          defaultModel: defaultModel.trim(),
          isActive,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Falha ao salvar configuração mestre.');
      }

      toast.success('Configuração mestre do FreeLLM salva com sucesso!');
      setApiKey('');
      await loadData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(msg);
    } finally {
      setSavingConfig(false);
    }
  };

  const handleTestMasterConnection = async () => {
    setTestingConnection(true);
    try {
      const res = await fetch('/api/platform/freellm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'test',
          baseUrl,
          apiKey,
          defaultModel,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }

      toast.success('Conexão com o endpoint FreeLLM validada com sucesso pelo servidor!');
    } catch (err: unknown) {
      toast.error(`Erro ao conectar com ${baseUrl}: ${err instanceof Error ? err.message : 'Falha'}`);
    } finally {
      setTestingConnection(false);
    }
  };

  const filteredAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accounts.filter((a) => {
      const matchesType = accountType === 'all' || (accountType === 'reseller' ? a.isReseller : !a.isReseller);
      return matchesType && (!q || a.accountName?.toLowerCase().includes(q) || a.accountId.toLowerCase().includes(q));
    });
  }, [accounts, search, accountType]);

  const toggleAccount = (accountId: string) => setSelectedAccountIds((current) => current.includes(accountId) ? current.filter((id) => id !== accountId) : [...current, accountId]);

  if (loading || authLoading) {
    return (
      <div className="flex h-96 items-center justify-center">
        <Clock className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!isMegaAdmin && !authIsMegaAdmin) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
          <ShieldAlert className="h-7 w-7" />
        </div>
        <h1 className="text-2xl font-bold text-foreground">Acesso Restrito ao Mega Admin</h1>
        <p className="mt-2 text-muted-foreground">
          Esta área é restrita a administradores globais da infraestrutura SaaS Wootech.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Top Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">
              <ShieldCheck className="h-3.5 w-3.5" /> Governança de IA & Créditos
            </span>
            <span className="text-xs text-muted-foreground">
              Provedor Oficial: FreeLLM Wootech
            </span>
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            FreeLLM — Integração & Distribuição de Créditos
          </h1>
          <p className="text-sm text-muted-foreground">
            Gerencie o provedor global FreeLLM e libere créditos de IA para que as contas (ex: Conta X) utilizem em seus agentes autônomos.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => void loadData()}
          className="self-start sm:self-auto gap-1.5"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Atualizar Dados
        </Button>
      </div>

      {/* Sub-Navigation Quick Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto border-b border-border pb-3 text-sm">
        <Link
          href="/platform"
          className="flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium bg-muted/60 hover:bg-muted text-muted-foreground hover:text-foreground transition-all"
        >
          <Activity className="h-3.5 w-3.5" />
          <span>Visão Geral</span>
        </Link>
        <Link
          href="/platform/resellers"
          className="flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium bg-muted/60 hover:bg-muted text-muted-foreground hover:text-foreground transition-all"
        >
          <Building2 className="h-3.5 w-3.5" />
          <span>Revendas Parceiras</span>
        </Link>
        <Link
          href="/platform/licenses"
          className="flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium bg-muted/60 hover:bg-muted text-muted-foreground hover:text-foreground transition-all"
        >
          <KeyRound className="h-3.5 w-3.5" />
          <span>Licenças & Clusters</span>
        </Link>
        <Link
          href="/platform/plans"
          className="flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium bg-muted/60 hover:bg-muted text-muted-foreground hover:text-foreground transition-all"
        >
          <Layers className="h-3.5 w-3.5" />
          <span>Planos & Cotas</span>
        </Link>
        <Link
          href="/platform/tenants"
          className="flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium bg-muted/60 hover:bg-muted text-muted-foreground hover:text-foreground transition-all"
        >
          <Users className="h-3.5 w-3.5" />
          <span>Usuários & Contas</span>
        </Link>
        <Link
          href="/platform/audit"
          className="flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium bg-muted/60 hover:bg-muted text-muted-foreground hover:text-foreground transition-all"
        >
          <Activity className="h-3.5 w-3.5" />
          <span>Auditoria</span>
        </Link>
        <Link
          href="/platform/freellm"
          className="flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium bg-primary text-primary-foreground shadow-sm transition-all"
        >
          <Radio className="h-3.5 w-3.5 text-primary-foreground" />
          <span>FreeLLM & Créditos IA</span>
        </Link>
        <Link
          href="/platform/emails"
          className="flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium bg-muted/60 hover:bg-muted text-muted-foreground hover:text-foreground transition-all"
        >
          <Mail className="h-3.5 w-3.5" />
          <span>E-mails</span>
        </Link>
      </div>

      {/* Global Metrics Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="border-border bg-card">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Contas com Créditos Ativos
            </CardTitle>
            <Users className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-foreground">
              {stats.totalAccountsWithCredits}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Tenants autorizados a usar FreeLLM
            </p>
          </CardContent>
        </Card>

        <Card className="border-border bg-card">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Tokens Alocados (Total)
            </CardTitle>
            <Coins className="h-4 w-4 text-emerald-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-foreground">
              {stats.totalAllocatedTokens.toLocaleString('pt-BR')}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Capacidade concedida pelo Mega Admin
            </p>
          </CardContent>
        </Card>

        <Card className="border-border bg-card">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Tokens Já Consumidos
            </CardTitle>
            <Activity className="h-4 w-4 text-amber-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-foreground">
              {stats.totalUsedTokens.toLocaleString('pt-BR')}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Processados por agentes e robôs
            </p>
          </CardContent>
        </Card>

        <Card className="border-border bg-card">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Saldo Restante da Plataforma
            </CardTitle>
            <Sparkles className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-primary">
              {stats.totalRemainingTokens.toLocaleString('pt-BR')}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Tokens ainda disponíveis para uso
            </p>
          </CardContent>
        </Card>
      </div>

      {/* API Endpoints Mapping Card */}
      <Card className="border-border bg-card">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold flex items-center gap-2">
            <Radio className="h-5 w-5 text-primary" />
            Mapeamento de Rotas & Endpoints Oficiais FreeLLM
          </CardTitle>
          <CardDescription className="text-xs">
            Todas as rotas e funções do sistema conectam de forma padronizada à API central da Wootech.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-border/70 bg-muted/30 p-3 space-y-1">
              <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> Chat Completions
              </span>
              <p className="font-mono text-xs text-primary">/v1/chat/completions</p>
              <p className="text-[11px] text-muted-foreground">
                Padrão OpenAI: auto-reply, playground, SDR e fluxos.
              </p>
            </div>

            <div className="rounded-lg border border-border/70 bg-muted/30 p-3 space-y-1">
              <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> Respostas Diretas
              </span>
              <p className="font-mono text-xs text-primary">/v1/responses</p>
              <p className="text-[11px] text-muted-foreground">
                Geração rápida e objetiva para respostas pontuais.
              </p>
            </div>

            <div className="rounded-lg border border-border/70 bg-muted/30 p-3 space-y-1">
              <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> Mensagens Claude
              </span>
              <p className="font-mono text-xs text-primary">/v1/messages</p>
              <p className="text-[11px] text-muted-foreground">
                Compatibilidade nativa com Anthropic (Claude 3.5).
              </p>
            </div>

            <div className="rounded-lg border border-border/70 bg-muted/30 p-3 space-y-1">
              <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> Incorporações (Vectors)
              </span>
              <p className="font-mono text-xs text-primary">/v1/embeddings</p>
              <p className="text-[11px] text-muted-foreground">
                Busca semântica em base de conhecimento (model: &quot;auto&quot;).
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Platform Master Configuration Form */}
      <Card className="border-border bg-card">
        <CardHeader>
          <CardTitle className="text-base font-semibold flex items-center gap-2">
            <Sliders className="h-4 w-4 text-primary" />
            Configuração Mestre do Provedor FreeLLM (Wootech)
          </CardTitle>
          <CardDescription className="text-xs">
            Esta URL e Chave Mestre alimentam todos os agentes e contas que utilizam os créditos liberados pelo Mega Admin.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="master-base-url" className="text-xs font-semibold">
                Base de URL do FreeLLM
              </Label>
              <Input
                id="master-base-url"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder="https://free.wootech.com.br/v1"
                disabled={savingConfig}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="master-api-key" className="text-xs font-semibold">
                Chave Mestre de API (Master Key)
              </Label>
              <Input
                id="master-api-key"
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={config?.hasApiKey ? '•••••••••••••••• (Chave salva)' : 'Cole a chave da API FreeLLM'}
                disabled={savingConfig}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="master-default-model" className="text-xs font-semibold">
                Modelo Padrão Mestre
              </Label>
              <Input
                id="master-default-model"
                value={defaultModel}
                onChange={(e) => setDefaultModel(e.target.value)}
                placeholder="auto"
                disabled={savingConfig}
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
            <div className="flex items-center gap-2">
              <Switch
                checked={isActive}
                onCheckedChange={setIsActive}
                disabled={savingConfig}
              />
              <span className="text-xs font-medium text-foreground">
                Provedor FreeLLM Ativo Globalmente
              </span>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={handleTestMasterConnection}
                disabled={testingConnection || savingConfig}
                className="text-xs"
              >
                {testingConnection ? <RefreshCw className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />}
                Testar Conexão Mestre
              </Button>

              <Button
                size="sm"
                onClick={handleSaveMasterConfig}
                disabled={savingConfig}
                className="bg-primary text-primary-foreground text-xs"
              >
                {savingConfig ? 'Salvando...' : 'Salvar Configuração Mestre'}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Accounts & Credits Table */}
      <Card className="border-border bg-card">
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <CardTitle className="text-base font-semibold flex items-center gap-2">
                <Users className="h-4 w-4 text-primary" />
                Contas Clientes (Tenants) & Créditos de IA
              </CardTitle>
              <CardDescription className="text-xs">
                Selecione qualquer conta cliente (ex: Conta X) para liberar ou recarregar créditos utilizáveis pelos seus agentes.
              </CardDescription>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Buscar empresa..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-8 text-xs"
              />
            </div>
            <select value={accountType} onChange={(e) => setAccountType(e.target.value as typeof accountType)} className="h-9 rounded-md border border-border bg-background px-3 text-xs">
              <option value="all">Todos os canais</option>
              <option value="reseller">Revendas</option>
              <option value="client">Clientes finais</option>
            </select>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/40 text-muted-foreground uppercase text-[10px]">
                <tr>
                  <th className="py-2.5 px-3"><input type="checkbox" aria-label="Selecionar empresas filtradas" checked={filteredAccounts.length > 0 && filteredAccounts.every((a) => selectedAccountIds.includes(a.accountId))} onChange={(e) => setSelectedAccountIds(e.target.checked ? filteredAccounts.map((a) => a.accountId) : [])} /></th>
                  <th className="py-2.5 px-3">Empresa / Canal</th>
                  <th className="py-2.5 px-3">Status de Créditos</th>
                  <th className="py-2.5 px-3">Tokens Liberados</th>
                  <th className="py-2.5 px-3">Tokens Consumidos</th>
                  <th className="py-2.5 px-3">Saldo Restante</th>
                  <th className="py-2.5 px-3">Agentes Autônomos</th>
                  <th className="py-2.5 px-3 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {filteredAccounts.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-muted-foreground">
                      Nenhuma conta encontrada.
                    </td>
                  </tr>
                ) : (
                  filteredAccounts.map((account) => (
                    <tr key={account.accountId} className="hover:bg-muted/20 transition-colors">
                      <td className="py-3 px-3"><input type="checkbox" aria-label={`Selecionar ${account.accountName}`} checked={selectedAccountIds.includes(account.accountId)} onChange={() => toggleAccount(account.accountId)} /></td>
                      <td className="py-3 px-3 font-semibold text-foreground">
                        <div>{account.accountName}</div>
                        <div className="text-[10px] font-medium text-primary">{account.isReseller ? `Revenda${account.resellerName ? ` · ${account.resellerName}` : ''}` : 'Cliente final'}</div>
                        <div className="font-mono text-[10px] text-muted-foreground truncate max-w-[200px]">
                          {account.accountId}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        {account.isEnabled ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
                            <CheckCircle2 className="h-3 w-3" /> Liberado
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-muted text-muted-foreground border border-border">
                            Não liberado
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 font-medium">
                        {account.allocatedTokens.toLocaleString('pt-BR')}
                      </td>
                      <td className="py-3 px-3 text-muted-foreground">
                        {account.usedTokens.toLocaleString('pt-BR')}
                      </td>
                      <td className="py-3 px-3 font-bold text-primary">
                        {account.remainingTokens.toLocaleString('pt-BR')}
                      </td>
                      <td className="py-3 px-3">
                        {account.allowAgents ? (
                          <Badge variant="outline" className="text-[10px] bg-primary/5 text-primary border-primary/20">
                            <Bot className="h-3 w-3 mr-1" /> Ativo
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[10px] text-muted-foreground">
                            Inativo
                          </Badge>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setSelectedAccount(account);
                            setDialogOpen(true);
                          }}
                          className="text-xs h-7 gap-1"
                        >
                          <Zap className="h-3 w-3 text-amber-500" />
                          Liberar / Ajustar
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Credit adjustment dialog */}
      <ManageFreeLlmCreditsDialog
        account={selectedAccounts[0] ?? selectedAccount}
        accounts={selectedAccounts}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        onSuccess={() => void loadData()}
      />
      {selectedAccounts.length > 0 && (
        <div className="fixed bottom-5 left-1/2 z-20 flex -translate-x-1/2 items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 shadow-xl">
          <span className="text-sm font-medium">{selectedAccounts.length} empresa(s) selecionada(s)</span>
          <Button size="sm" onClick={() => { setSelectedAccount(selectedAccounts[0]); setDialogOpen(true); }}><Zap className="mr-1.5 h-3.5 w-3.5" /> Liberar créditos em lote</Button>
          <Button size="sm" variant="ghost" onClick={() => setSelectedAccountIds([])}>Limpar</Button>
        </div>
      )}
    </div>
  );
}
