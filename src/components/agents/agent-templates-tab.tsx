'use client';

import { useState, useEffect } from 'react';
import {
  Sparkles,
  Bot,
  Search,
  CheckCircle2,
  Play,
  Copy,
  ShieldCheck,
  Building2,
  Laptop,
  BookmarkCheck,
  Loader2,
  Zap,
  Smartphone,
  Globe,
  Settings2,
  Trash2,
  AlertCircle,
  Pause,
  RefreshCw,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { AGENT_TEMPLATES, type AgentTemplate, type AgentCategory } from '@/lib/ai/agent-templates';

interface WhatsAppChannel {
  id: string;
  name: string;
  phone_number_id: string | null;
  provider: string;
  connection_state: string;
  ai_agent_id?: string | null;
}

interface AgentTemplatesTabProps {
  onActivateSuccess?: () => void;
  onGoToPlayground?: (agentId?: string) => void;
}

export function AgentTemplatesTab({ onActivateSuccess, onGoToPlayground }: AgentTemplatesTabProps) {
  const [categoryFilter, setCategoryFilter] = useState<AgentCategory | 'all'>('all');
  const [search, setSearch] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState<AgentTemplate | null>(null);
  const [applyingId, setApplyingId] = useState<string | null>(null);

  // Activation & Instance Binding Modal State
  const [configuringTemplate, setConfiguringTemplate] = useState<AgentTemplate | null>(null);
  const [configuringPreset, setConfiguringPreset] = useState<any | null>(null);
  const [agentNameInput, setAgentNameInput] = useState('');
  const [targetChannelId, setTargetChannelId] = useState<string>('all');
  const [companyPitchInput, setCompanyPitchInput] = useState('');
  const [bookingUrlInput, setBookingUrlInput] = useState('');
  const [voiceEnabledInput, setVoiceEnabledInput] = useState(false);
  const [voiceProfileInput, setVoiceProfileInput] = useState('woochat-consultant-pt');
  const [voiceReplyModeInput, setVoiceReplyModeInput] = useState('voice');
  const [ignoreGroupsInput, setIgnoreGroupsInput] = useState(true);

  // AI Generator State
  const [generatorOpen, setGeneratorOpen] = useState(false);
  const [nicheInput, setNicheInput] = useState('');
  const [businessNameInput, setBusinessNameInput] = useState('');
  const [toneInput, setToneInput] = useState('consultive');
  const [goalInput, setGoalInput] = useState('schedule');
  const [detailsInput, setDetailsInput] = useState('');
  const [generating, setGenerating] = useState(false);
  const [generatedAgent, setGeneratedAgent] = useState<any | null>(null);
  const [generatedChannelId, setGeneratedChannelId] = useState<string>('all');

  // Saved presets & channels from DB
  const [savedPresets, setSavedPresets] = useState<any[]>([]);
  const [channels, setChannels] = useState<WhatsAppChannel[]>([]);
  const [loadingPresets, setLoadingPresets] = useState(false);
  const [reconnectingChannelId, setReconnectingChannelId] = useState<string | null>(null);

  useEffect(() => {
    loadPresets();
  }, []);

  async function loadPresets() {
    setLoadingPresets(true);
    try {
      const [presetsRes, instancesRes] = await Promise.all([
        fetch('/api/ai/presets'),
        fetch('/api/whatsapp/instances'),
      ]);
      const data = presetsRes.ok ? await presetsRes.json() : null;
      const instancesData = instancesRes.ok ? await instancesRes.json() : null;
      if (data) setSavedPresets(data.saved || []);
      const persistedChannels = Array.isArray(data?.channels) ? data.channels : [];
      const liveChannels = Array.isArray(instancesData?.instances) ? instancesData.instances : [];
      const liveById = new Map(liveChannels.map((channel: WhatsAppChannel) => [channel.id, channel]));
      const merged = persistedChannels.map((channel: WhatsAppChannel) => ({
        ...channel,
        ...(liveById.get(channel.id) || {}),
      }));
      for (const liveChannel of liveChannels) {
        if (!merged.some((channel: WhatsAppChannel) => channel.id === liveChannel.id)) {
          merged.push(liveChannel);
        }
      }
      setChannels(merged);
    } catch {
      // Ignora erro silencioso
    } finally {
      setLoadingPresets(false);
    }
  }

  async function reconnectChannel(channel: WhatsAppChannel) {
    setReconnectingChannelId(channel.id);
    try {
      const res = await fetch('/api/whatsapp/instances', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: channel.id, action: 'reconnect' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Não foi possível reconectar a instância.');
      toast.success(`Instância "${channel.name}" reconectada.`);
      await loadPresets();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Falha ao reconectar a instância.');
    } finally {
      setReconnectingChannelId(null);
    }
  }

  const connectedChannels = channels.filter((channel) => channel.connection_state === 'connected');

  // Filtragem dos modelos built-in
  const filteredTemplates = AGENT_TEMPLATES.filter((tpl) => {
    const matchesCategory = categoryFilter === 'all' || tpl.category === categoryFilter;
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      tpl.name.toLowerCase().includes(q) ||
      tpl.niche.toLowerCase().includes(q) ||
      tpl.description.toLowerCase().includes(q) ||
      tpl.companyPitch.toLowerCase().includes(q);
    return matchesCategory && matchesSearch;
  });

  // Filtragem dos modelos salvos
  const filteredSaved = savedPresets.filter((p) => {
    const q = search.trim().toLowerCase();
    return (
      !q ||
      p.name?.toLowerCase().includes(q) ||
      p.niche?.toLowerCase().includes(q) ||
      p.description?.toLowerCase().includes(q)
    );
  });

  // Abre o modal de configuração para um template built-in
  function startConfigureTemplate(template: AgentTemplate) {
    setConfiguringTemplate(template);
    setConfiguringPreset(null);
    setAgentNameInput(template.name);
    setCompanyPitchInput(template.companyPitch);
    setBookingUrlInput(template.bookingUrlPlaceholder || '');
    setTargetChannelId('all');
    setIgnoreGroupsInput(true);
  }

  // Abre o modal de configuração/edição para um preset salvo
  function startEditPreset(preset: any) {
    setConfiguringPreset(preset);
    setConfiguringTemplate(null);
    setAgentNameInput(preset.name);
    setCompanyPitchInput(preset.company_pitch || '');
    setBookingUrlInput(preset.handoff_rules?.booking_url || '');
    setTargetChannelId(preset.whatsapp_channel_id || 'all');
    setVoiceEnabledInput(Boolean(preset.voice_enabled));
    setVoiceProfileInput(preset.voice_profile_id || 'woochat-consultant-pt');
    setVoiceReplyModeInput(preset.voice_reply_mode || 'voice');
    setIgnoreGroupsInput(preset.ignore_groups !== false);
  }

  // Confirma a ativação e vinculação da instância
  async function handleConfirmActivation() {
    if (!agentNameInput.trim()) {
      toast.error('O nome do agente é obrigatório.');
      return;
    }

    setApplyingId('modal');
    try {
      const payload = configuringTemplate
        ? {
            templateId: configuringTemplate.id,
            name: agentNameInput.trim(),
            whatsapp_channel_id: targetChannelId,
            companyPitch: companyPitchInput.trim(),
            bookingUrl: bookingUrlInput.trim(),
            voice_enabled: voiceEnabledInput,
            voice_profile_id: voiceProfileInput,
            voice_reply_mode: voiceReplyModeInput,
            ignore_groups: ignoreGroupsInput,
          }
        : {
            presetId: configuringPreset.id,
            name: agentNameInput.trim(),
            whatsapp_channel_id: targetChannelId,
            companyPitch: companyPitchInput.trim(),
            bookingUrl: bookingUrlInput.trim(),
            voice_enabled: voiceEnabledInput,
            voice_profile_id: voiceProfileInput,
            voice_reply_mode: voiceReplyModeInput,
            ignore_groups: ignoreGroupsInput,
          };

      const res = await fetch('/api/ai/presets/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Erro ao ativar agente');
      }

      const channelName =
        targetChannelId === 'all'
          ? 'todas as instâncias'
          : channels.find((c) => c.id === targetChannelId)?.name || 'instância selecionada';

      toast.success(`Agente "${agentNameInput}" configurado e ativado!`, {
        description: `Vinculado a: ${channelName}. O robô já responderá com este perfil no WhatsApp.`,
      });

      setConfiguringTemplate(null);
      setConfiguringPreset(null);
      setSelectedTemplate(null);
      await loadPresets();
      setCategoryFilter('custom'); // Leva o usuário para ver o agente adicionado à lista dele
      if (onActivateSuccess) onActivateSuccess();
    } catch (err: any) {
      toast.error(err.message || 'Falha ao ativar agente');
    } finally {
      setApplyingId(null);
    }
  }

  async function handleTogglePresetActive(preset: any) {
    try {
      const nextActive = !preset.is_active;
      const res = await fetch(`/api/ai/presets/${preset.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_active: nextActive }),
      });

      if (!res.ok) throw new Error('Falha ao atualizar status');

      toast.success(
        nextActive
          ? `Agente "${preset.name}" ativado no WhatsApp!`
          : `Agente "${preset.name}" pausado no WhatsApp.`,
      );
      loadPresets();
    } catch (err: any) {
      toast.error(err.message || 'Erro ao alterar status');
    }
  }

  async function handleDeletePreset(preset: any) {
    if (!confirm(`Tem certeza que deseja excluir o agente "${preset.name}" da sua biblioteca?`)) {
      return;
    }
    try {
      const res = await fetch(`/api/ai/presets/${preset.id}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Falha ao excluir');
      toast.success(`Agente "${preset.name}" removido.`);
      loadPresets();
    } catch (err: any) {
      toast.error(err.message || 'Erro ao excluir');
    }
  }

  async function handleApplyCustom(agentData: any, channelId = 'all') {
    setApplyingId('custom');
    try {
      const res = await fetch('/api/ai/presets/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customAgent: agentData,
          name: agentData.agent_name || agentData.name,
          whatsapp_channel_id: channelId,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Erro ao aplicar agente');
      }

      toast.success(`Agente "${agentData.agent_name || agentData.name}" ativado!`, {
        description: 'Configurado e adicionado aos seus agentes salvos.',
      });

      setGeneratorOpen(false);
      await loadPresets();
      setCategoryFilter('custom');
      if (onActivateSuccess) onActivateSuccess();
    } catch (err: any) {
      toast.error(err.message || 'Falha ao ativar agente');
    } finally {
      setApplyingId(null);
    }
  }

  async function handleSaveCustom(agentData: any, channelId = 'all') {
    try {
      const res = await fetch('/api/ai/presets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: agentData.agent_name || agentData.name,
          niche: agentData.niche,
          category: agentData.category || 'custom',
          description: agentData.company_pitch?.slice(0, 150) || '',
          avatar_emoji: agentData.avatar_emoji || '🤖',
          system_prompt: agentData.system_prompt,
          company_pitch: agentData.company_pitch,
          objection_playbook: agentData.objection_playbook || [],
          sample_messages: agentData.suggested_questions || [],
          whatsapp_channel_id: channelId,
          is_active: true,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Falha ao salvar preset');
      }

      toast.success('Agente salvo na sua biblioteca pessoal!');
      loadPresets();
      setCategoryFilter('custom');
    } catch (err: any) {
      toast.error(err.message || 'Falha ao salvar');
    }
  }

  async function handleGenerateWithAi() {
    if (!nicheInput.trim()) {
      toast.error('Informe o nicho da empresa para a IA gerar o agente.');
      return;
    }

    setGenerating(true);
    setGeneratedAgent(null);

    try {
      const res = await fetch('/api/ai/generate-agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          niche: nicheInput.trim(),
          businessName: businessNameInput.trim(),
          tone: toneInput,
          goal: goalInput,
          customDetails: detailsInput.trim(),
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Falha ao gerar agente');
      }

      setGeneratedAgent(data.agent);
      toast.success('Agente gerado com sucesso pela IA!');
    } catch (err: any) {
      toast.error(err.message || 'Erro ao gerar agente com IA');
    } finally {
      setGenerating(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Hero / Banner do Criador Inteligente */}
      <div className="relative overflow-hidden rounded-2xl border border-primary/20 bg-gradient-to-r from-primary/10 via-background to-primary/5 p-6 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
              <Sparkles className="h-3.5 w-3.5" />
              Arquiteto de Agentes com IA
            </div>
            <h2 className="text-2xl font-bold tracking-tight text-foreground">
              Biblioteca de Agentes & Instâncias WhatsApp
            </h2>
            <p className="max-w-2xl text-sm text-muted-foreground">
              Escolha entre mais de 24 modelos pré-configurados de alta conversão, personalize o nome do seu agente, vincule-o à sua instância do WhatsApp conectada ou crie um novo agente sob medida com IA.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button
              onClick={() => setGeneratorOpen(true)}
              className="gap-2 shadow-sm font-semibold"
            >
              <Sparkles className="h-4 w-4" />
              Criar Agente com IA
            </Button>
            {onGoToPlayground && (
              <Button
                variant="outline"
                onClick={() => onGoToPlayground()}
                className="gap-2"
              >
                <Play className="h-4 w-4" />
                Testar no Playground
              </Button>
            )}
          </div>
        </div>
      </div>

      {channels.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Smartphone className="h-4 w-4 text-primary" />
              Instâncias WhatsApp
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              Cada instância tem uma sessão independente. Reconecte somente a instância necessária.
            </p>
          </CardHeader>
          <CardContent className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {channels.map((channel) => {
              const connected = channel.connection_state === 'connected';
              const reconnecting = reconnectingChannelId === channel.id;
              return (
                <div key={channel.id} className="flex items-center justify-between gap-3 rounded-lg border p-3">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold">{channel.name}</p>
                    <p className={`text-[11px] ${connected ? 'text-emerald-600' : 'text-amber-600'}`}>
                      {connected ? 'Conectada' : 'Desconectada'}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 shrink-0 gap-1 text-[11px]"
                    onClick={() => void reconnectChannel(channel)}
                    disabled={reconnecting}
                  >
                    <RefreshCw className={`h-3 w-3 ${reconnecting ? 'animate-spin' : ''}`} />
                    {reconnecting ? 'Reconectando…' : 'Reconectar'}
                  </Button>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {/* Controles de Busca e Filtro */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        {/* Filtros de Categoria */}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={categoryFilter === 'all' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setCategoryFilter('all')}
            className="rounded-full text-xs"
          >
            Todos ({AGENT_TEMPLATES.length})
          </Button>
          <Button
            variant={categoryFilter === 'local_business' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setCategoryFilter('local_business')}
            className="rounded-full text-xs gap-1.5"
          >
            <Building2 className="h-3.5 w-3.5" />
            Negócios Locais (12)
          </Button>
          <Button
            variant={categoryFilter === 'infoproduct' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setCategoryFilter('infoproduct')}
            className="rounded-full text-xs gap-1.5"
          >
            <Laptop className="h-3.5 w-3.5" />
            Infoprodutos & Digital (12)
          </Button>
          {savedPresets.length > 0 && (
            <Button
              variant={categoryFilter === 'custom' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setCategoryFilter('custom')}
              className="rounded-full text-xs gap-1.5"
            >
              <BookmarkCheck className="h-3.5 w-3.5" />
              Meus Agentes ({savedPresets.length})
            </Button>
          )}
        </div>

        {/* Campo de Busca */}
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Buscar nicho ou profissão..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-9 text-xs"
          />
        </div>
      </div>

      {/* Se a categoria for custom ou all e houver salvos */}
      {(categoryFilter === 'all' || categoryFilter === 'custom') && savedPresets.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BookmarkCheck className="h-4 w-4 text-primary" />
              <h3 className="text-sm font-semibold text-foreground">
                Meus Agentes Ativos & Salvos ({filteredSaved.length})
              </h3>
            </div>
            <span className="text-xs text-muted-foreground">
              Agentes com nome e instância configurada
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredSaved.map((preset) => {
              const isPresetActive = preset.is_active !== false;
              const hasLinkedChannel = Boolean(preset.whatsapp_channel);

              return (
                <Card
                  key={preset.id}
                  className={`border transition-all shadow-xs flex flex-col justify-between ${
                    isPresetActive
                      ? 'border-primary/40 hover:border-primary'
                      : 'border-border/60 opacity-80'
                  }`}
                >
                  <CardHeader className="pb-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className="text-2xl p-2 rounded-xl bg-muted/60 border border-border/40">
                          {preset.avatar_emoji || '🤖'}
                        </span>
                        <div>
                          <CardTitle className="text-base font-bold text-foreground line-clamp-1">
                            {preset.name}
                          </CardTitle>
                          <p className="text-xs font-medium text-primary">{preset.niche}</p>
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        {isPresetActive ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                            <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                            Ativo
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                            <span className="h-2 w-2 rounded-full bg-amber-500" />
                            Pausado
                          </span>
                        )}
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-3 flex-1 flex flex-col justify-between">
                    <p className="text-xs text-muted-foreground line-clamp-2">
                      {preset.company_pitch || preset.description || 'Agente especialista configurado.'}
                    </p>

                    <div className="space-y-2 pt-2 border-t border-border/50">
                      {/* Badge da Instância Vinculada */}
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                          WhatsApp:
                        </span>
                        {hasLinkedChannel ? (
                          <Badge
                            variant="outline"
                            className="text-[10px] gap-1 border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-medium"
                          >
                            <Smartphone className="h-3 w-3 text-emerald-500" />
                            <span className="truncate max-w-[140px]">
                              {preset.whatsapp_channel?.name}
                            </span>
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="text-[10px] gap-1 border-primary/30 bg-primary/10 text-primary font-medium"
                          >
                            <Globe className="h-3 w-3" />
                            Global (Todas)
                          </Badge>
                        )}
                      </div>

                      {/* Botões de Ação do Card Salvo */}
                      <div className="flex items-center gap-2 pt-1">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => startEditPreset(preset)}
                          className="flex-1 h-8 text-xs gap-1"
                        >
                          <Settings2 className="h-3.5 w-3.5 text-muted-foreground" />
                          Configurar
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleTogglePresetActive(preset)}
                          className="h-8 text-xs px-2.5"
                          title={isPresetActive ? 'Pausar agente' : 'Ativar no WhatsApp'}
                        >
                          {isPresetActive ? (
                            <Pause className="h-3.5 w-3.5 text-amber-500" />
                          ) : (
                            <Zap className="h-3.5 w-3.5 text-emerald-500" />
                          )}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDeletePreset(preset)}
                          className="h-8 text-xs px-2 text-muted-foreground hover:text-destructive"
                          title="Excluir agente"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* Grid de Modelos Built-In (24+) */}
      {categoryFilter !== 'custom' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bot className="h-4 w-4 text-primary" />
              <h3 className="text-sm font-semibold text-foreground">
                Modelos de Alta Performance Disponíveis ({filteredTemplates.length})
              </h3>
            </div>
            <span className="text-xs text-muted-foreground">
              Clique em &quot;Usar Modelo&quot; para nomear e vincular ao seu WhatsApp
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredTemplates.map((template) => {
              const isLocal = template.category === 'local_business';

              return (
                <Card
                  key={template.id}
                  className="flex flex-col justify-between border-border/70 hover:border-primary/50 transition-all hover:shadow-md"
                >
                  <CardHeader className="pb-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className="text-2xl p-2 rounded-xl bg-muted/60 border border-border/40">
                          {template.icon}
                        </span>
                        <div>
                          <CardTitle className="text-base font-semibold text-foreground line-clamp-1">
                            {template.name}
                          </CardTitle>
                          <span className="text-xs font-medium text-primary">
                            {template.niche}
                          </span>
                        </div>
                      </div>
                      <Badge
                        variant={isLocal ? 'outline' : 'secondary'}
                        className="text-[10px] shrink-0"
                      >
                        {template.badge}
                      </Badge>
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-3 flex-1 flex flex-col justify-between">
                    <p className="text-xs text-muted-foreground line-clamp-2">
                      {template.description}
                    </p>

                    <div className="space-y-2 pt-2 border-t border-border/40">
                      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                        <span className="flex items-center gap-1">
                          <ShieldCheck className="h-3 w-3 text-emerald-500" />
                          {template.objectionPlaybook.length} quebras de objeção
                        </span>
                        <span className="capitalize font-medium">
                          {template.primaryGoal === 'schedule' && '📅 Agendamento'}
                          {template.primaryGoal === 'qualify' && '🎯 Qualificação BANT'}
                          {template.primaryGoal === 'direct_sale' && '💳 Venda Direta'}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setSelectedTemplate(template)}
                          className="flex-1 h-8 text-xs"
                        >
                          Ver Detalhes
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => startConfigureTemplate(template)}
                          className="flex-1 h-8 text-xs gap-1.5 font-semibold"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 text-white" />
                          Usar Modelo
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* Modal / Dialog de Configuração & Ativação de Agente com Instância */}
      <Dialog
        open={Boolean(configuringTemplate || configuringPreset)}
        onOpenChange={(open) => {
          if (!open) {
            setConfiguringTemplate(null);
            setConfiguringPreset(null);
          }
        }}
      >
        <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <div className="flex items-center gap-3">
              <span className="text-3xl p-2 rounded-xl bg-muted/60 border border-border">
                {configuringTemplate?.icon || configuringPreset?.avatar_emoji || '🤖'}
              </span>
              <div>
                <DialogTitle className="text-xl font-bold flex items-center gap-2">
                  Configurar & Ativar Agente de IA
                </DialogTitle>
                <DialogDescription className="text-xs mt-0.5">
                  Defina o nome de exibição e a qual instância do WhatsApp este agente responderá.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {/* 1. Nome do Agente */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-foreground flex items-center justify-between">
                <span>Nome do Agente <span className="text-destructive">*</span></span>
                <span className="text-[10px] text-muted-foreground font-normal">
                  Como ele se apresentará aos clientes
                </span>
              </Label>
              <Input
                placeholder="Ex: Dra. Larissa - Odonto Prime, Consultor Carlos..."
                value={agentNameInput}
                onChange={(e) => setAgentNameInput(e.target.value)}
                className="text-xs h-9"
                autoFocus
              />
            </div>

            {/* 2. Seletor de Instância Conectada do WhatsApp */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-foreground flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Smartphone className="h-3.5 w-3.5 text-emerald-500" />
                  <span>Instância do WhatsApp Vinculada</span>
                </span>
                <span className="text-[10px] text-muted-foreground font-normal">
                  {targetChannelId === 'all'
                    ? 'Responde em todas as instâncias'
                    : 'Exclusivo desta instância'}
                </span>
              </Label>
              <Select value={targetChannelId} onValueChange={(v) => setTargetChannelId(v || 'all')}>
                <SelectTrigger className="h-9 w-full min-w-0 text-xs">
                  <SelectValue placeholder="Selecione a instância do WhatsApp..." />
                </SelectTrigger>
                <SelectContent className="w-[var(--radix-select-trigger-width)] min-w-[280px]">
                  <SelectItem value="all" className="text-xs font-medium">
                    <div className="flex items-center gap-2">
                      <Globe className="h-3.5 w-3.5 text-primary" />
                      <span>Todas as instâncias conectadas (Global)</span>
                    </div>
                  </SelectItem>
                  {connectedChannels.map((ch) => (
                    <SelectItem key={ch.id} value={ch.id} className="text-xs">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2 w-2 rounded-full ${
                            ch.connection_state === 'connected'
                              ? 'bg-emerald-500'
                              : 'bg-muted-foreground'
                          }`}
                        />
                        <span className="font-semibold text-foreground">{ch.name}</span>
                        {ch.phone_number_id && (
                          <span className="text-[10px] text-muted-foreground">
                            ({ch.phone_number_id})
                          </span>
                        )}
                        <span className="text-[9px] px-1 py-0.5 rounded bg-muted uppercase tracking-wider text-muted-foreground">
                          {ch.provider}
                        </span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {connectedChannels.length === 0 && (
                <p className="text-[11px] text-amber-600 dark:text-amber-400 flex items-center gap-1 pt-0.5">
                  <AlertCircle className="h-3 w-3" />
                  Nenhuma instância conectada. Reconecte uma instância acima para vinculá-la ao agente.
                </p>
              )}
            </div>

            {/* 3. Proposta de Valor / Sobre a Empresa */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-foreground">
                Proposta de Valor / Sobre o Negócio
              </Label>
              <Textarea
                rows={2}
                placeholder="Descreva brevemente o diferencial ou serviços da empresa..."
                value={companyPitchInput}
                onChange={(e) => setCompanyPitchInput(e.target.value)}
                className="text-xs"
              />
            </div>

            {/* 4. Link de Agendamento (opcional) */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-foreground flex items-center justify-between">
                <span>Link de Agendamento (opcional)</span>
                <span className="text-[10px] text-muted-foreground font-normal">
                  Calendly, Google Agenda ou link do site
                </span>
              </Label>
              <Input
                placeholder="https://calendly.com/sua-empresa/reuniao"
                value={bookingUrlInput}
                onChange={(e) => setBookingUrlInput(e.target.value)}
                className="text-xs h-9"
              />
            </div>

            <div className="rounded-lg border border-border/60 bg-muted/20 p-3 flex items-center justify-between gap-3">
              <div>
                <Label className="text-xs font-semibold">Não responder dentro de grupos</Label>
                <p className="text-[11px] text-muted-foreground">Quando marcado, o agente não responde mensagens em grupos do WhatsApp.</p>
              </div>
              <input type="checkbox" checked={ignoreGroupsInput} onChange={(e) => setIgnoreGroupsInput(e.target.checked)} className="h-4 w-4 accent-primary" />
            </div>

            <div className="rounded-lg border border-orange-500/30 bg-orange-500/5 p-3 space-y-3">
              <div className="flex items-center justify-between">
                <div><Label className="text-xs font-semibold">Responder por voz WooChat</Label><p className="text-[11px] text-muted-foreground">Síntese em português do Brasil usando o Voicebox.</p></div>
                <input type="checkbox" checked={voiceEnabledInput} onChange={(e) => setVoiceEnabledInput(e.target.checked)} className="h-4 w-4 accent-orange-500" />
              </div>
              {voiceEnabledInput && <div className="grid gap-3 sm:grid-cols-2"><div><Label className="text-[11px]">Perfil de voz</Label><Select value={voiceProfileInput} onValueChange={(val) => setVoiceProfileInput(val ?? '')}><SelectTrigger className="mt-1 text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="woochat-consultant-pt">WooChat Consultor</SelectItem><SelectItem value="woochat-specialist-pt">WooChat Especialista</SelectItem><SelectItem value="cloned-agent-default">Voz personalizada</SelectItem></SelectContent></Select></div><div><Label className="text-[11px]">Formato</Label><Select value={voiceReplyModeInput} onValueChange={(val) => setVoiceReplyModeInput(val ?? '')}><SelectTrigger className="mt-1 text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="voice">Somente voz</SelectItem><SelectItem value="text_and_voice">Texto e voz</SelectItem></SelectContent></Select></div></div>}
            </div>
          </div>

          <DialogFooter className="gap-2 pt-2 border-t border-border">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setConfiguringTemplate(null);
                setConfiguringPreset(null);
              }}
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              onClick={handleConfirmActivation}
              disabled={applyingId === 'modal' || !agentNameInput.trim()}
              className="gap-2 font-semibold shadow-xs"
            >
              {applyingId === 'modal' ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Ativando...
                </>
              ) : (
                <>
                  <Zap className="h-4 w-4" />
                  Salvar e Ativar no WhatsApp
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal / Dialog de Detalhes do Template */}
      <Dialog
        open={Boolean(selectedTemplate)}
        onOpenChange={(open) => !open && setSelectedTemplate(null)}
      >
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          {selectedTemplate && (
            <div className="space-y-5">
              <DialogHeader>
                <div className="flex items-center gap-3">
                  <span className="text-3xl">{selectedTemplate.icon}</span>
                  <div>
                    <DialogTitle className="text-xl font-bold flex items-center gap-2">
                      {selectedTemplate.name}
                      <Badge variant="outline" className="text-xs">
                        {selectedTemplate.badge}
                      </Badge>
                    </DialogTitle>
                    <DialogDescription className="text-xs mt-0.5">
                      Nicho: <span className="font-semibold text-foreground">{selectedTemplate.niche}</span>
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>

              <div className="space-y-4 text-xs">
                {/* Proposta de Valor */}
                <div className="rounded-lg bg-muted/60 p-3 space-y-1 border border-border/50">
                  <span className="font-semibold text-foreground block">Proposta de Valor da Empresa:</span>
                  <p className="text-muted-foreground">{selectedTemplate.companyPitch}</p>
                </div>

                {/* Playbook de Objeções */}
                <div className="space-y-2">
                  <span className="font-semibold text-foreground block">
                    Playbook de Quebra de Objeções ({selectedTemplate.objectionPlaybook.length}):
                  </span>
                  <div className="space-y-2">
                    {selectedTemplate.objectionPlaybook.map((rule, idx) => (
                      <div key={idx} className="rounded-lg border border-border p-3 space-y-1 bg-card">
                        <p className="font-medium text-primary">Se o cliente questionar: &ldquo;{rule.objection}&rdquo;</p>
                        <p className="text-muted-foreground">Resposta: {rule.response}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Perguntas sugeridas para teste */}
                <div className="space-y-2">
                  <span className="font-semibold text-foreground block">Perguntas Comuns de Clientes (para testar):</span>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedTemplate.suggestedQuestions.map((q, idx) => (
                      <span key={idx} className="rounded-md bg-muted px-2.5 py-1 text-[11px] text-muted-foreground">
                        {q}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Prompt do Sistema */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-foreground">Prompt do Sistema (Instruções WhatsApp):</span>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        navigator.clipboard.writeText(selectedTemplate.systemPrompt);
                        toast.success('Prompt copiado para a área de transferência!');
                      }}
                      className="h-6 text-[10px] gap-1 px-2"
                    >
                      <Copy className="h-3 w-3" /> Copiar
                    </Button>
                  </div>
                  <Textarea
                    readOnly
                    rows={6}
                    value={selectedTemplate.systemPrompt}
                    className="font-mono text-[11px] bg-muted/30"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-border">
                <Button variant="outline" size="sm" onClick={() => setSelectedTemplate(null)}>
                  Fechar
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    const t = selectedTemplate;
                    setSelectedTemplate(null);
                    startConfigureTemplate(t);
                  }}
                  className="gap-2 font-semibold"
                >
                  <Zap className="h-4 w-4" />
                  Configurar Nome & Instância WhatsApp
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Modal / Dialog do Gerador de Agentes por Nicho com IA */}
      <Dialog open={generatorOpen} onOpenChange={setGeneratorOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-xl font-bold">
              <Sparkles className="h-5 w-5 text-primary" />
              Criar Agente de IA para Qualquer Nicho
            </DialogTitle>
            <DialogDescription className="text-xs">
              Informe o nicho do seu cliente ou empresa e nossa IA construirá persona, prompt de alta conversão para WhatsApp e playbook de objeções completo.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            {/* Input do Nicho */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-foreground">
                Nicho ou Ramo de Atuação da Empresa <span className="text-destructive">*</span>
              </Label>
              <Input
                placeholder="Ex: Clínica Odontológica de Implantes, Curso de Tráfego Pago, Imobiliária de Luxo..."
                value={nicheInput}
                onChange={(e) => setNicheInput(e.target.value)}
                className="text-xs"
              />
              {/* Sugestões rápidas de 1 clique */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[10px] text-muted-foreground">Exemplos:</span>
                {[
                  'Clínica de Fisioterapia e Pilates',
                  'Mentoria para Donos de Restaurantes',
                  'Escritório de Arquitetura e Reformas',
                  'Distribuidora de Carnes e Alimentos',
                ].map((sug, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setNicheInput(sug)}
                    className="rounded-full bg-muted/80 hover:bg-primary/10 hover:text-primary px-2 py-0.5 text-[10px] text-muted-foreground transition-colors"
                  >
                    + {sug}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Nome da Empresa */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-foreground">Nome da Empresa (opcional)</Label>
                <Input
                  placeholder="Ex: OdontoPrime, TráfegoPro..."
                  value={businessNameInput}
                  onChange={(e) => setBusinessNameInput(e.target.value)}
                  className="text-xs"
                />
              </div>

              {/* Tom de Voz */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-foreground">Tom de Voz</Label>
                <Select value={toneInput} onValueChange={(v) => setToneInput(v || 'consultive')}>
                  <SelectTrigger className="text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="consultive">Consultivo & Especialista (Recomendado)</SelectItem>
                    <SelectItem value="friendly">Amigável, Acolhedor & Empático</SelectItem>
                    <SelectItem value="direct">Direto, Ágil & Focado em Ação</SelectItem>
                    <SelectItem value="premium">Executivo, Premium & Sofisticado</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Objetivo Principal */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-foreground">Objetivo Principal do Agente</Label>
              <Select value={goalInput} onValueChange={(v) => setGoalInput(v || 'schedule')}>
                <SelectTrigger className="text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="schedule">📅 Agendar Reunião, Consulta ou Visita</SelectItem>
                  <SelectItem value="qualify">🎯 Qualificar Leads BANT (Orçamento, Decisor, Urgência)</SelectItem>
                  <SelectItem value="direct_sale">💳 Enviar Link de Checkout / Venda Direta</SelectItem>
                  <SelectItem value="support">💬 Atendimento, Dúvidas e Transbordo Humano</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Detalhes Adicionais */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-foreground">
                Diferenciais ou Informações Específicas (opcional)
              </Label>
              <Textarea
                rows={2}
                placeholder="Ex: Atendemos somente região metropolitana, parcelamos em 10x sem juros, temos mais de 10 anos de experiência..."
                value={detailsInput}
                onChange={(e) => setDetailsInput(e.target.value)}
                className="text-xs"
              />
            </div>

            <Button
              onClick={handleGenerateWithAi}
              disabled={generating || !nicheInput.trim()}
              className="w-full gap-2 font-semibold shadow-xs"
            >
              {generating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Criando agente personalizado com IA...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Gerar Agente Especialista Agora
                </>
              )}
            </Button>

            {/* Resultado do Agente Gerado */}
            {generatedAgent && (
              <div className="space-y-4 pt-3 border-t border-border animate-in fade-in-50 duration-300">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-2xl">{generatedAgent.avatar_emoji || '🤖'}</span>
                    <div>
                      <h4 className="font-bold text-sm text-foreground">{generatedAgent.agent_name}</h4>
                      <p className="text-xs text-muted-foreground">{generatedAgent.niche}</p>
                    </div>
                  </div>
                  <Badge variant="default" className="text-xs">Agente Gerado</Badge>
                </div>

                {/* Seletor de Instância para o Agente Gerado */}
                <div className="space-y-1.5 bg-muted/30 p-2.5 rounded-lg border border-border/50">
                  <Label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <Smartphone className="h-3.5 w-3.5 text-emerald-500" />
                    <span>Vincular à Instância do WhatsApp</span>
                  </Label>
                  <Select value={generatedChannelId} onValueChange={(v) => setGeneratedChannelId(v || 'all')}>
                    <SelectTrigger className="h-8 w-full min-w-0 bg-background text-xs">
                      <SelectValue placeholder="Selecione a instância..." />
                    </SelectTrigger>
                    <SelectContent className="w-[var(--radix-select-trigger-width)] min-w-[280px]">
                      <SelectItem value="all" className="text-xs font-medium">
                        <div className="flex items-center gap-2">
                          <Globe className="h-3.5 w-3.5 text-primary" />
                          <span>Todas as instâncias (Global)</span>
                        </div>
                      </SelectItem>
                      {connectedChannels.map((ch) => (
                        <SelectItem key={ch.id} value={ch.id} className="text-xs">
                          <div className="flex items-center gap-2">
                            <span
                              className={`h-2 w-2 rounded-full ${
                                ch.connection_state === 'connected'
                                  ? 'bg-emerald-500'
                                  : 'bg-muted-foreground'
                              }`}
                            />
                            <span>{ch.name}</span>
                            {ch.phone_number_id && (
                              <span className="text-[10px] text-muted-foreground">
                                ({ch.phone_number_id})
                              </span>
                            )}
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="rounded-lg bg-muted/60 p-3 text-xs space-y-1">
                  <span className="font-semibold block text-foreground">Pitch Comercial:</span>
                  <p className="text-muted-foreground">{generatedAgent.company_pitch}</p>
                </div>

                {/* Objeções Geradas */}
                {Array.isArray(generatedAgent.objection_playbook) && generatedAgent.objection_playbook.length > 0 && (
                  <div className="space-y-2">
                    <span className="text-xs font-semibold text-foreground block">
                      Objeções que este agente sabe quebrar ({generatedAgent.objection_playbook.length}):
                    </span>
                    <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                      {generatedAgent.objection_playbook.map((obj: any, idx: number) => (
                        <div key={idx} className="rounded-md border border-border p-2 text-[11px] bg-card">
                          <span className="font-medium text-primary block">Cliente: {obj.objection}</span>
                          <span className="text-muted-foreground">Agente: {obj.response}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Ações para o agente gerado */}
                <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-border">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleSaveCustom(generatedAgent, generatedChannelId)}
                    className="text-xs gap-1.5"
                  >
                    <BookmarkCheck className="h-3.5 w-3.5" />
                    Salvar na Minha Biblioteca
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => handleApplyCustom(generatedAgent, generatedChannelId)}
                    disabled={applyingId === 'custom'}
                    className="text-xs gap-1.5 font-semibold"
                  >
                    {applyingId === 'custom' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Zap className="h-3.5 w-3.5" />
                    )}
                    Ativar no WhatsApp Agora
                  </Button>
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
