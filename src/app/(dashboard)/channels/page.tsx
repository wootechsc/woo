'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

type Instance = {
  id: string;
  name: string;
  sessionId: string;
  connectedPhone?: string | null;
  profilePictureUrl?: string | null;
  waba_id?: string | null;
  status?: string;
  last_error?: string | null;
  qrCode?: string | null;
  me?: { id?: string; pushName?: string } | null;
  human_fallback_user_id?: string | null;
  onboarding_completed?: boolean;
  business_hours_enabled?: boolean;
  ai_agent_id?: string | null;
  ignore_groups?: boolean | null;
  import_from?: string | null;
  import_to?: string | null;
};

type Member = { user_id: string; full_name: string; email?: string | null; role: string };
type Agent = { id: string; name: string; is_active?: boolean; ignore_groups?: boolean | null };

const statusLabel = (status?: string) => {
  const value = String(status || '').toUpperCase();
  return value.includes('SCAN')
    ? 'Aguardando QR Code'
    : value.includes('WORKING') ||
        value.includes('CONNECTED') ||
        value.includes('ONLINE')
      ? 'Conectado'
      : value.includes('STARTING')
        ? 'Iniciando'
        : 'Desconectado';
};

const statusTone = (status?: string) =>
  statusLabel(status) === 'Conectado'
    ? 'text-emerald-600'
    : statusLabel(status) === 'Aguardando QR Code'
      ? 'text-amber-600'
      : 'text-muted-foreground';

export default function ChannelsPage() {
  const [instances, setInstances] = useState<Instance[]>([]);
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [members, setMembers] = useState<Member[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [onboardingId, setOnboardingId] = useState<string | null>(null);
  const [humanFallbackUserId, setHumanFallbackUserId] = useState('');
  const [agentId, setAgentId] = useState('');
  const [businessHoursEnabled, setBusinessHoursEnabled] = useState(false);
  const [ignoreGroups, setIgnoreGroups] = useState(true);
  const [settingsInstanceId, setSettingsInstanceId] = useState<string | null>(null);
  const [settingsHumanId, setSettingsHumanId] = useState('');
  const [settingsAgentId, setSettingsAgentId] = useState('');
  const [settingsBusinessHours, setSettingsBusinessHours] = useState(false);
  const [settingsIgnoreGroups, setSettingsIgnoreGroups] = useState(true);
  const [brokenAvatarIds, setBrokenAvatarIds] = useState<Record<string, boolean>>({});
  const [importFrom, setImportFrom] = useState('');
  const [importTo, setImportTo] = useState('');
  const [periodInstanceId, setPeriodInstanceId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const response = await fetch('/api/whatsapp/instances', {
      cache: 'no-store',
    });
    const data = await response.json().catch(() => ({}));
    setInstances(Array.isArray(data.instances) ? data.instances : []);
    if (!response.ok) {
      setError(data.error || 'Não foi possível consultar as instâncias.');
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (instances.length === 0) return;
    void Promise.all([
      fetch('/api/account/members', { cache: 'no-store' }).then((response) => response.json()),
      fetch('/api/ai/presets', { cache: 'no-store' }).then((response) => response.json()),
    ]).then(([membersData, agentsData]) => {
      setMembers(Array.isArray(membersData.members) ? membersData.members : []);
      setAgents(Array.isArray(agentsData.saved) ? agentsData.saved : []);
    });
  }, [instances.length]);

  useEffect(() => {
    const needsPolling = instances.some((inst) => {
      const label = statusLabel(inst.status);
      return label === 'Iniciando' || label === 'Aguardando QR Code';
    });
    if (!needsPolling) return;
    const timer = window.setInterval(() => {
      void refresh();
    }, 4000);
    return () => window.clearInterval(timer);
  }, [instances, refresh]);

  async function create(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/whatsapp/instances', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || 'Não foi possível criar a instância.');
      }
      setName('');
      await refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível criar a instância.'
      );
    } finally {
      setLoading(false);
    }
  }

  async function action(
    instance: Instance,
    actionName: 'reconnect' | 'disconnect' | 'delete'
  ) {
    if (
      actionName === 'delete' &&
      !window.confirm(
        `Excluir a instância “${instance.name}”? Esta ação não pode ser desfeita.`
      )
    ) {
      return;
    }
    setLoading(true);
    setError('');
    try {
      const response =
        actionName === 'delete'
          ? await fetch(
              `/api/whatsapp/instances?id=${encodeURIComponent(instance.id)}`,
              { method: 'DELETE' }
            )
          : await fetch('/api/whatsapp/instances', {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: instance.id, action: actionName }),
            });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          data.error || 'Não foi possível atualizar a instância.'
        );
      }
      await refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível atualizar a instância.'
      );
    } finally {
      setLoading(false);
    }
  }

  async function saveImportPeriod(instance: Instance) {
    setLoading(true); setError('');
    try {
      const response = await fetch('/api/whatsapp/instances', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'set_import_period', id: instance.id, importFrom: importFrom || null, importTo: importTo || null }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Não foi possível salvar o período.');
      setPeriodInstanceId(null); await refresh();
    } catch (err) { setError(err instanceof Error ? err.message : 'Não foi possível salvar o período.'); }
    finally { setLoading(false); }
  }

  async function completeOnboarding(instance: Instance) {
    if (!humanFallbackUserId) {
      setError('Vincule pelo menos um atendente humano antes de ativar o atendimento.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/whatsapp/instances', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'complete_onboarding',
          id: instance.id,
          humanFallbackUserId,
          agentId: agentId || null,
          businessHoursEnabled,
          ignoreGroups,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Não foi possível ativar o atendimento.');
      setOnboardingId(null);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível ativar o atendimento.');
    } finally {
      setLoading(false);
    }
  }

  async function saveInstanceSettings(
    instance: Instance,
    overrides?: { ignoreGroups?: boolean }
  ) {
    setLoading(true);
    setError('');
    try {
      const payload = overrides
        ? {
            action: 'update_settings',
            id: instance.id,
            ignoreGroups: overrides.ignoreGroups,
          }
        : {
            action: 'update_settings',
            id: instance.id,
            humanFallbackUserId: settingsHumanId || null,
            agentId: settingsAgentId || null,
            businessHoursEnabled: settingsBusinessHours,
            ignoreGroups: settingsIgnoreGroups,
          };
      const response = await fetch('/api/whatsapp/instances', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || 'Não foi possível salvar as configurações.');
      }
      if (!overrides) setSettingsInstanceId(null);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar as configurações.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold">Canais</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Crie e gerencie as conexões WhatsApp do seu plano. Cada instância
          possui uma sessão WooChat API isolada e nome próprio.
        </p>
      </div>
      <form onSubmit={create} className="flex max-w-xl gap-2">
        <Input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Nome da instância (ex: Comercial 01)"
          maxLength={80}
          required
          aria-label="Nome da instância"
        />
        <Button type="submit" disabled={loading}>
          {loading ? 'Criando…' : 'Nova instância'}
        </Button>
      </form>
      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
      {!instances.length ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            Nenhuma instância criada. Informe um nome acima para começar.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {instances.map((instance) => (
            <Card key={instance.id}>
              <CardHeader>
                <CardTitle className="flex items-center justify-between gap-3">
                  <span className="truncate">{instance.name}</span>
                  <span
                    className={`text-xs font-medium ${statusTone(instance.status)}`}
                  >
                    {statusLabel(instance.status)}
                  </span>
                </CardTitle>
                <p className="text-muted-foreground truncate font-mono text-xs">
                  Sessão: {instance.sessionId}
                </p>
              </CardHeader>
              <CardContent className="space-y-4">
                {instance.qrCode ? (
                  <img
                    src={instance.qrCode}
                    alt={`QR Code para conectar ${instance.name}`}
                    className="mx-auto size-56 rounded border p-2"
                  />
                ) : (
                  <div className="flex h-56 flex-col items-center justify-center rounded border border-dashed px-4 text-center text-sm text-muted-foreground">
                    {statusLabel(instance.status) === 'Conectado' && (
                      <div className="mb-3">
                        {instance.profilePictureUrl && !brokenAvatarIds[instance.id] ? (
                          <img
                            src={instance.profilePictureUrl}
                            alt={`Foto do perfil ${instance.me?.pushName || instance.name}`}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setBrokenAvatarIds((prev) => ({
                                ...prev,
                                [instance.id]: true,
                              }))
                            }
                            className="size-20 rounded-full border-2 border-emerald-500/40 object-cover shadow-sm"
                          />
                        ) : (
                          <div className="flex size-20 items-center justify-center rounded-full border-2 border-emerald-500/30 bg-emerald-500/10 text-2xl font-semibold text-emerald-700 dark:text-emerald-300">
                            {(instance.me?.pushName || instance.name || 'W')
                              .charAt(0)
                              .toUpperCase()}
                          </div>
                        )}
                      </div>
                    )}
                    <span>
                      {statusLabel(instance.status) === 'Conectado'
                        ? 'WhatsApp conectado'
                        : 'QR Code indisponível'}
                    </span>
                    {(instance.connectedPhone ||
                      instance.waba_id ||
                      instance.me?.id) && (
                      <span className="mt-1 text-xs font-medium text-emerald-600">
                        {instance.me?.pushName
                          ? `${instance.me.pushName} (+${instance.connectedPhone || instance.waba_id || instance.me?.id?.split('@')[0]})`
                          : `+${instance.connectedPhone || instance.waba_id || instance.me?.id?.split('@')[0]}`}
                      </span>
                    )}
                  </div>
                )}
                {statusLabel(instance.status) === 'Conectado' && !instance.onboarding_completed && (
                  <div className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-3 dark:bg-amber-950/20">
                    <div>
                      <p className="font-medium">Configure o atendimento</p>
                      <p className="text-xs text-muted-foreground">Antes de receber mensagens, vincule uma pessoa para assumir o atendimento humano.</p>
                    </div>
                    {onboardingId === instance.id ? (
                      <>
                        <label className="block text-xs font-medium">Atendente humano obrigatório</label>
                        <select className="w-full rounded-md border bg-background p-2 text-sm" value={humanFallbackUserId} onChange={(event) => setHumanFallbackUserId(event.target.value)}>
                          <option value="">Selecione um atendente</option>
                          {members.filter((member) => member.role !== 'viewer').map((member) => <option key={member.user_id} value={member.user_id}>{member.full_name || member.email || 'Membro da equipe'}</option>)}
                        </select>
                        <label className="block text-xs font-medium">Agente de IA (opcional)</label>
                        <select className="w-full rounded-md border bg-background p-2 text-sm" value={agentId} onChange={(event) => setAgentId(event.target.value)}>
                          <option value="">Sem agente de IA por enquanto</option>
                          {agents.map((agent) => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
                        </select>
                        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={ignoreGroups} onChange={(event) => setIgnoreGroups(event.target.checked)} /> Não responder dentro de grupos</label>
                        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={businessHoursEnabled} onChange={(event) => setBusinessHoursEnabled(event.target.checked)} /> Usar horário de atendimento padrão</label>
                        <Button className="w-full" onClick={() => void completeOnboarding(instance)} disabled={loading || !humanFallbackUserId}>Ativar atendimento</Button>
                      </>
                    ) : (
                      <Button size="sm" onClick={() => { setOnboardingId(instance.id); setHumanFallbackUserId(''); setAgentId(''); setIgnoreGroups(instance.ignore_groups !== false); }}>Configurar agora</Button>
                    )}
                  </div>
                )}
                {instance.onboarding_completed && (
                  <div className="space-y-2.5 rounded-lg border bg-muted/20 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-medium">Atendimento e Agente de IA</p>
                        <p className="text-xs text-muted-foreground">
                          Agente:{' '}
                          <span className="font-medium text-foreground">
                            {agents.find((a) => a.id === instance.ai_agent_id)?.name || 'Nenhum exclusivo (usa global/humano)'}
                          </span>
                        </p>
                      </div>
                    </div>
                    <label className="flex items-center gap-2 text-xs font-medium cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={instance.ignore_groups !== false}
                        disabled={loading}
                        onChange={(event) =>
                          void saveInstanceSettings(instance, {
                            ignoreGroups: event.target.checked,
                          })
                        }
                      />
                      Não responder dentro de grupos
                    </label>
                    {instance.ignore_groups === false &&
                      instance.ai_agent_id &&
                      agents.find((a) => a.id === instance.ai_agent_id)?.ignore_groups !== false && (
                        <p className="text-[11px] text-amber-600 dark:text-amber-400">
                          O agente selecionado também tem &quot;Não responder dentro de grupos&quot; ativo em Agentes.
                        </p>
                      )}
                    {settingsInstanceId === instance.id ? (
                      <div className="space-y-2 pt-1">
                        <label className="block text-xs font-medium">Atendente humano</label>
                        <select
                          className="w-full rounded-md border bg-background p-2 text-sm"
                          value={settingsHumanId}
                          onChange={(event) => setSettingsHumanId(event.target.value)}
                        >
                          <option value="">Sem atendente fixo (fila/rodízio)</option>
                          {members
                            .filter((member) => member.role !== 'viewer')
                            .map((member) => (
                              <option key={member.user_id} value={member.user_id}>
                                {member.full_name || member.email || 'Membro da equipe'}
                              </option>
                            ))}
                        </select>
                        <label className="block text-xs font-medium">Agente de IA</label>
                        <select
                          className="w-full rounded-md border bg-background p-2 text-sm"
                          value={settingsAgentId}
                          onChange={(event) => setSettingsAgentId(event.target.value)}
                        >
                          <option value="">Sem agente de IA exclusivo</option>
                          {agents.map((agent) => (
                            <option key={agent.id} value={agent.id}>
                              {agent.name}
                            </option>
                          ))}
                        </select>
                        <label className="flex items-center gap-2 text-xs">
                          <input
                            type="checkbox"
                            checked={settingsIgnoreGroups}
                            onChange={(event) => setSettingsIgnoreGroups(event.target.checked)}
                          />
                          Não responder dentro de grupos
                        </label>
                        <label className="flex items-center gap-2 text-xs">
                          <input
                            type="checkbox"
                            checked={settingsBusinessHours}
                            onChange={(event) => setSettingsBusinessHours(event.target.checked)}
                          />
                          Usar horário de atendimento padrão
                        </label>
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            onClick={() => void saveInstanceSettings(instance)}
                            disabled={loading}
                          >
                            Salvar
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setSettingsInstanceId(null)}
                          >
                            Cancelar
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setSettingsInstanceId(instance.id);
                          setSettingsHumanId(instance.human_fallback_user_id || '');
                          setSettingsAgentId(instance.ai_agent_id || '');
                          setSettingsBusinessHours(Boolean(instance.business_hours_enabled));
                          setSettingsIgnoreGroups(instance.ignore_groups !== false);
                        }}
                      >
                        Configurar atendimento
                      </Button>
                    )}
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    onClick={() => void action(instance, 'reconnect')}
                    disabled={loading}
                  >
                    Reconectar
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void action(instance, 'disconnect')}
                    disabled={loading}
                  >
                    Desconectar
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => void action(instance, 'delete')}
                    disabled={loading}
                  >
                    Excluir
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void refresh()}
                    disabled={loading}
                  >
                    Atualizar
                  </Button>
                </div>
                <div className="space-y-2 rounded-lg border bg-muted/20 p-3">
                  <div><p className="text-sm font-medium">Período de importação</p><p className="text-xs text-muted-foreground">Defina o intervalo do histórico ao sincronizar esta instância.</p></div>
                  {periodInstanceId === instance.id ? <>
                    <div className="grid grid-cols-2 gap-2"><Input type="datetime-local" value={importFrom} onChange={(e) => setImportFrom(e.target.value)} aria-label="Data inicial da importação" /><Input type="datetime-local" value={importTo} onChange={(e) => setImportTo(e.target.value)} aria-label="Data final da importação" /></div>
                    <div className="flex gap-2"><Button size="sm" onClick={() => void saveImportPeriod(instance)} disabled={loading}>Salvar período</Button><Button size="sm" variant="ghost" onClick={() => setPeriodInstanceId(null)}>Cancelar</Button></div>
                  </> : <Button size="sm" variant="outline" onClick={() => { setPeriodInstanceId(instance.id); setImportFrom(instance.import_from ? new Date(instance.import_from).toISOString().slice(0, 16) : ''); setImportTo(instance.import_to ? new Date(instance.import_to).toISOString().slice(0, 16) : ''); }}>Configurar período</Button>}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
