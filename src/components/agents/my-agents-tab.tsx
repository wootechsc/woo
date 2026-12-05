'use client';

import { useState, useEffect } from 'react';
import {
  Bot,
  Sparkles,
  Search,
  Plus,
  Settings2,
  Smartphone,
  Globe,
  Trash2,
  Pause,
  Zap,
  Play,
  Copy,
  CheckCircle2,
  AlertCircle,
  GitBranch,
  MessageSquare,
  Camera,
  Clock,
  Briefcase,
  Layers,
  ArrowRight,
  ShieldCheck,
  RefreshCw,
  ExternalLink,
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
import { Switch } from '@/components/ui/switch';
import Link from 'next/link';

export interface WhatsAppChannel {
  id: string;
  name: string;
  phone_number_id: string | null;
  provider: string;
  connection_state: string;
  ai_agent_id?: string | null;
}

export interface FlowItem {
  id: string;
  name: string;
  status: string;
  trigger_type: string;
  description?: string | null;
}

export interface AgentPreset {
  id: string;
  name: string;
  niche: string;
  category: string;
  description?: string;
  avatar_emoji: string;
  system_prompt: string;
  company_pitch?: string;
  objection_playbook?: Array<{ objection: string; response: string }>;
  handoff_rules?: {
    min_bant_score?: number;
    auto_offer_meeting?: boolean;
    booking_url?: string;
  };
  sample_messages?: string[];
  is_active: boolean;
  is_favorite: boolean;
  whatsapp_channel_id?: string | null;
  whatsapp_channel_ids?: string[];
  whatsapp_channel?: WhatsAppChannel | null;
  flow_id?: string | null;
  flow?: FlowItem | null;
  supported_channels?: string[];
  human_delay_enabled?: boolean;
  typing_speed_wpm?: number;
  autonomous_actions?: {
    update_contact?: boolean;
    move_deal?: boolean;
    schedule_meeting?: boolean;
  };
  voice_enabled?: boolean;
  voice_profile_id?: string | null;
  voice_reply_mode?: string;
  voice_speed?: number | null;
  ignore_groups?: boolean;
}

interface MyAgentsTabProps {
  onGoToTemplates: () => void;
  onGoToPlayground: (agentId?: string) => void;
}

const COMMON_EMOJIS = ['🤖', '👩‍💼', '👨‍💼', '👩‍⚕️', '👨‍⚕️', '⚖️', '🏢', '🏠', '🚗', '🛍️', '💡', '🎯'];

export function MyAgentsTab({ onGoToTemplates, onGoToPlayground }: MyAgentsTabProps) {
  const [agents, setAgents] = useState<AgentPreset[]>([]);
  const [channels, setChannels] = useState<WhatsAppChannel[]>([]);
  const [flows, setFlows] = useState<FlowItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'paused'>('all');

  // Modal State
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingAgent, setEditingAgent] = useState<AgentPreset | null>(null);
  const [saving, setSaving] = useState(false);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);

  // Form Fields
  const [nameInput, setNameInput] = useState('');
  const [avatarEmojiInput, setAvatarEmojiInput] = useState('🤖');
  const [nicheInput, setNicheInput] = useState('');
  const [descriptionInput, setDescriptionInput] = useState('');
  const [systemPromptInput, setSystemPromptInput] = useState('');
  const [companyPitchInput, setCompanyPitchInput] = useState('');
  const [bookingUrlInput, setBookingUrlInput] = useState('');
  
  // Vínculos: Instâncias e Canais
  const [isGlobalInstances, setIsGlobalInstances] = useState(true);
  const [selectedChannelIds, setSelectedChannelIds] = useState<string[]>([]);
  const [selectedFlowId, setSelectedFlowId] = useState<string>('none');
  const [supportedChannels, setSupportedChannels] = useState<string[]>(['whatsapp']);

  // Humanização & Digitando
  const [humanDelayEnabled, setHumanDelayEnabled] = useState(true);
  const [typingSpeedWpm, setTypingSpeedWpm] = useState<number>(45);

  // Autonomia
  const [autoUpdateContact, setAutoUpdateContact] = useState(true);
  const [autoMoveDeal, setAutoMoveDeal] = useState(true);
  const [autoScheduleMeeting, setAutoScheduleMeeting] = useState(true);

  // Voz Voicebox
  const [voiceEnabledInput, setVoiceEnabledInput] = useState(false);
  const [voiceProfileInput, setVoiceProfileInput] = useState('woochat-consultant-pt');
  const [voiceReplyModeInput, setVoiceReplyModeInput] = useState('voice');
  const [ignoreGroups, setIgnoreGroups] = useState(true);

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    setLoading(true);
    try {
      const res = await fetch('/api/ai/presets');
      if (res.ok) {
        const data = await res.json();
        setAgents(data.saved || []);
        setChannels(data.channels || []);
        setFlows(data.flows || []);
      }
    } catch {
      toast.error('Erro ao carregar lista de agentes.');
    } finally {
      setLoading(false);
    }
  }

  function openCreateModal() {
    setEditingAgent(null);
    setNameInput('');
    setAvatarEmojiInput('🤖');
    setNicheInput('Atendimento Comercial');
    setDescriptionInput('');
    setSystemPromptInput(
      'Você é um assistente comercial e de atendimento experiente, cortês e objetivo. Responda de forma humanizada, tire dúvidas e ajude o cliente com simpatia e agilidade.',
    );
    setCompanyPitchInput('');
    setBookingUrlInput('');
    setIsGlobalInstances(true);
    setSelectedChannelIds([]);
    setSelectedFlowId('none');
    setSupportedChannels(['whatsapp']);
    setHumanDelayEnabled(true);
    setTypingSpeedWpm(45);
    setAutoUpdateContact(true);
    setAutoMoveDeal(true);
    setAutoScheduleMeeting(true);
    setVoiceEnabledInput(false);
    setVoiceProfileInput('woochat-consultant-pt');
    setVoiceReplyModeInput('voice');
    setIgnoreGroups(true);
    setEditModalOpen(true);
  }

  function openEditModal(agent: AgentPreset) {
    setEditingAgent(agent);
    setNameInput(agent.name || '');
    setAvatarEmojiInput(agent.avatar_emoji || '🤖');
    setNicheInput(agent.niche || '');
    setDescriptionInput(agent.description || '');
    setSystemPromptInput(agent.system_prompt || '');
    setCompanyPitchInput(agent.company_pitch || '');
    setBookingUrlInput(agent.handoff_rules?.booking_url || '');

    const channelIds = Array.isArray(agent.whatsapp_channel_ids) && agent.whatsapp_channel_ids.length > 0
      ? agent.whatsapp_channel_ids
      : agent.whatsapp_channel_id
        ? [agent.whatsapp_channel_id]
        : [];

    setIsGlobalInstances(channelIds.length === 0);
    setSelectedChannelIds(channelIds);
    setSelectedFlowId(agent.flow_id || 'none');
    setSupportedChannels(agent.supported_channels && agent.supported_channels.length > 0 ? agent.supported_channels : ['whatsapp']);
    setHumanDelayEnabled(agent.human_delay_enabled !== false);
    setTypingSpeedWpm(agent.typing_speed_wpm || 45);

    const autoActions = agent.autonomous_actions || { update_contact: true, move_deal: true, schedule_meeting: true };
    setAutoUpdateContact(autoActions.update_contact !== false);
    setAutoMoveDeal(autoActions.move_deal !== false);
    setAutoScheduleMeeting(autoActions.schedule_meeting !== false);

    setVoiceEnabledInput(Boolean(agent.voice_enabled));
    setVoiceProfileInput(agent.voice_profile_id || 'woochat-consultant-pt');
    setVoiceReplyModeInput(agent.voice_reply_mode || 'voice');
    setIgnoreGroups(agent.ignore_groups !== false);
    setEditModalOpen(true);
  }

  function toggleChannelSelection(channelId: string) {
    setIsGlobalInstances(false);
    setSelectedChannelIds((prev) =>
      prev.includes(channelId) ? prev.filter((id) => id !== channelId) : [...prev, channelId],
    );
  }

  function toggleOmnichannel(channel: string) {
    setSupportedChannels((prev) =>
      prev.includes(channel)
        ? prev.length > 1
          ? prev.filter((c) => c !== channel)
          : prev
        : [...prev, channel],
    );
  }

  async function handleSaveAgent() {
    if (!nameInput.trim()) {
      toast.error('O nome do agente é obrigatório.');
      return;
    }
    if (!systemPromptInput.trim()) {
      toast.error('O Prompt do Sistema é obrigatório.');
      return;
    }

    setSaving(true);
    try {
      const channelIdsToSave = isGlobalInstances ? [] : selectedChannelIds;
      const flowIdToSave = selectedFlowId === 'none' ? null : selectedFlowId;

      const payload = {
        name: nameInput.trim(),
        avatar_emoji: avatarEmojiInput,
        niche: nicheInput.trim() || 'Comercial',
        description: descriptionInput.trim(),
        system_prompt: systemPromptInput.trim(),
        company_pitch: companyPitchInput.trim(),
        booking_url: bookingUrlInput.trim(),
        whatsapp_channel_ids: channelIdsToSave,
        whatsapp_channel_id: channelIdsToSave[0] || null,
        flow_id: flowIdToSave,
        supported_channels: supportedChannels,
        human_delay_enabled: humanDelayEnabled,
        typing_speed_wpm: typingSpeedWpm,
        autonomous_actions: {
          update_contact: autoUpdateContact,
          move_deal: autoMoveDeal,
          schedule_meeting: autoScheduleMeeting,
        },
        voice_enabled: voiceEnabledInput,
        voice_profile_id: voiceProfileInput,
        voice_reply_mode: voiceReplyModeInput,
        ignore_groups: ignoreGroups,
        is_active: editingAgent ? editingAgent.is_active : true,
      };

      if (editingAgent) {
        // Atualiza agente existente
        const res = await fetch(`/api/ai/presets/${editingAgent.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || 'Falha ao atualizar agente');
        }
        toast.success(`Agente "${nameInput}" atualizado com sucesso!`);
      } else {
        // Cria novo agente
        const res = await fetch('/api/ai/presets', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || 'Falha ao criar agente');
        }
        toast.success(`Agente "${nameInput}" criado e configurado!`);
      }

      setEditModalOpen(false);
      await loadData();
    } catch (err: any) {
      toast.error(err.message || 'Erro ao salvar agente');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(agent: AgentPreset) {
    try {
      const nextActive = !agent.is_active;
      const res = await fetch(`/api/ai/presets/${agent.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_active: nextActive }),
      });
      if (!res.ok) throw new Error('Falha ao atualizar status');
      toast.success(
        nextActive
          ? `Agente "${agent.name}" ativado com sucesso!`
          : `Agente "${agent.name}" pausado temporariamente.`,
      );
      loadData();
    } catch (err: any) {
      toast.error(err.message || 'Erro ao alterar status');
    }
  }

  async function handleDuplicate(agent: AgentPreset) {
    setDuplicatingId(agent.id);
    try {
      const res = await fetch(`/api/ai/presets/${agent.id}/duplicate`, {
        method: 'POST',
      });
      if (!res.ok) throw new Error('Falha ao duplicar');
      toast.success(`Cópia do agente "${agent.name}" criada com sucesso!`);
      loadData();
    } catch (err: any) {
      toast.error(err.message || 'Erro ao duplicar agente');
    } finally {
      setDuplicatingId(null);
    }
  }

  async function handleDelete(agent: AgentPreset) {
    if (!confirm(`Tem certeza que deseja remover o agente "${agent.name}" da sua conta?`)) {
      return;
    }
    try {
      const res = await fetch(`/api/ai/presets/${agent.id}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Falha ao excluir');
      toast.success(`Agente "${agent.name}" removido.`);
      loadData();
    } catch (err: any) {
      toast.error(err.message || 'Erro ao excluir agente');
    }
  }

  // Filtragem dos agentes
  const filteredAgents = agents.filter((a) => {
    const matchesSearch =
      !search.trim() ||
      a.name.toLowerCase().includes(search.toLowerCase()) ||
      a.niche?.toLowerCase().includes(search.toLowerCase()) ||
      a.description?.toLowerCase().includes(search.toLowerCase());

    const matchesStatus =
      statusFilter === 'all' ||
      (statusFilter === 'active' && a.is_active) ||
      (statusFilter === 'paused' && !a.is_active);

    return matchesSearch && matchesStatus;
  });

  return (
    <div className="space-y-6">
      {/* Barra de Ações & Filtros */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-muted/30 p-4 rounded-xl border border-border/60">
        <div className="flex flex-1 items-center gap-2">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Buscar por nome, nicho ou especialidade..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 h-9 text-xs"
            />
          </div>

          <div className="flex items-center gap-1 bg-background rounded-lg border border-border/60 p-1">
            <Button
              variant={statusFilter === 'all' ? 'secondary' : 'ghost'}
              size="sm"
              onClick={() => setStatusFilter('all')}
              className="h-7 text-xs px-2.5"
            >
              Todos ({agents.length})
            </Button>
            <Button
              variant={statusFilter === 'active' ? 'secondary' : 'ghost'}
              size="sm"
              onClick={() => setStatusFilter('active')}
              className="h-7 text-xs px-2.5 text-emerald-600 dark:text-emerald-400"
            >
              Ativos ({agents.filter((a) => a.is_active).length})
            </Button>
            <Button
              variant={statusFilter === 'paused' ? 'secondary' : 'ghost'}
              size="sm"
              onClick={() => setStatusFilter('paused')}
              className="h-7 text-xs px-2.5 text-amber-600 dark:text-amber-400"
            >
              Pausados ({agents.filter((a) => !a.is_active).length})
            </Button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={onGoToTemplates}
            className="h-9 text-xs gap-1.5"
          >
            <Sparkles className="h-3.5 w-3.5 text-primary" />
            Explorar Modelos (24+)
          </Button>
          <Button
            size="sm"
            onClick={openCreateModal}
            className="h-9 text-xs gap-1.5 font-semibold bg-primary hover:bg-primary/90 text-primary-foreground"
          >
            <Plus className="h-4 w-4" />
            Criar Novo Agente
          </Button>
        </div>
      </div>

      {/* Lista / Grid de Agentes */}
      {loading ? (
        <div className="flex items-center justify-center py-16">
          <RefreshCw className="h-6 w-6 animate-spin text-primary" />
          <span className="ml-2 text-sm text-muted-foreground">Carregando agentes da conta...</span>
        </div>
      ) : filteredAgents.length === 0 ? (
        <Card className="border-dashed border-2 py-12 text-center">
          <CardContent className="space-y-4">
            <div className="mx-auto w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center text-primary">
              <Bot className="h-6 w-6" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-foreground">
                {search ? 'Nenhum agente encontrado com os filtros atuais.' : 'Nenhum agente configurado ainda.'}
              </h3>
              <p className="text-xs text-muted-foreground mt-1 max-w-md mx-auto">
                Crie seu primeiro agente autônomo com inteligência personalizada ou aproveite um dos nossos 24 modelos prontos para o seu nicho.
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 pt-2">
              <Button size="sm" onClick={openCreateModal} className="h-8 text-xs gap-1.5">
                <Plus className="h-3.5 w-3.5" />
                Criar do Zero
              </Button>
              <Button size="sm" variant="outline" onClick={onGoToTemplates} className="h-8 text-xs gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-primary" />
                Ver Modelos Prontos
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredAgents.map((agent) => {
            const hasExplicitChannels =
              (agent.whatsapp_channel_ids && agent.whatsapp_channel_ids.length > 0) ||
              Boolean(agent.whatsapp_channel_id);

            const linkedChannelIds =
              agent.whatsapp_channel_ids && agent.whatsapp_channel_ids.length > 0
                ? agent.whatsapp_channel_ids
                : agent.whatsapp_channel_id
                  ? [agent.whatsapp_channel_id]
                  : [];

            const linkedChannels = channels.filter((c) => linkedChannelIds.includes(c.id));

            return (
              <Card
                key={agent.id}
                className={`border transition-all flex flex-col justify-between ${
                  agent.is_active
                    ? 'border-border/80 hover:border-primary/60 shadow-xs'
                    : 'border-border/40 opacity-75 bg-muted/10'
                }`}
              >
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="text-3xl p-2 rounded-xl bg-muted/60 border border-border/50">
                        {agent.avatar_emoji || '🤖'}
                      </span>
                      <div>
                        <div className="flex items-center gap-2">
                          <CardTitle className="text-base font-bold text-foreground line-clamp-1">
                            {agent.name}
                          </CardTitle>
                          {agent.is_active ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/30">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                              Ativo
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-600 dark:text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-full border border-amber-500/30">
                              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                              Pausado
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-medium text-primary mt-0.5">{agent.niche}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleToggleActive(agent)}
                        className="h-8 w-8 p-0"
                        title={agent.is_active ? 'Pausar agente' : 'Ativar agente'}
                      >
                        {agent.is_active ? (
                          <Pause className="h-4 w-4 text-amber-500" />
                        ) : (
                          <Zap className="h-4 w-4 text-emerald-500" />
                        )}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDuplicate(agent)}
                        disabled={duplicatingId === agent.id}
                        className="h-8 w-8 p-0"
                        title="Duplicar agente"
                      >
                        <Copy className="h-4 w-4 text-muted-foreground" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDelete(agent)}
                        className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                        title="Excluir agente"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="space-y-3.5 flex-1 flex flex-col justify-between pt-0">
                  <p className="text-xs text-muted-foreground line-clamp-2">
                    {agent.company_pitch || agent.description || agent.system_prompt.slice(0, 140)}
                  </p>

                  <div className="space-y-2.5 pt-3 border-t border-border/60">
                    {/* Instâncias Vinculadas */}
                    <div className="flex items-start justify-between gap-2 text-xs">
                      <span className="text-[11px] text-muted-foreground flex items-center gap-1 shrink-0 mt-0.5">
                        <Smartphone className="h-3 w-3" />
                        WhatsApp:
                      </span>
                      <div className="flex flex-wrap gap-1 justify-end">
                        {!hasExplicitChannels || linkedChannels.length === 0 ? (
                          <Badge
                            variant="outline"
                            className="text-[10px] gap-1 border-primary/30 bg-primary/10 text-primary font-medium"
                          >
                            <Globe className="h-3 w-3" />
                            Todas as instâncias (Global)
                          </Badge>
                        ) : (
                          linkedChannels.map((ch) => {
                            const isConnected = ch.connection_state === 'connected';
                            return (
                              <Badge
                                key={ch.id}
                                variant="outline"
                                className={`text-[10px] gap-1 font-medium ${
                                  isConnected
                                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                    : 'border-border bg-muted/60 text-muted-foreground'
                                }`}
                              >
                                <span
                                  className={`h-1.5 w-1.5 rounded-full ${
                                    isConnected ? 'bg-emerald-500' : 'bg-muted-foreground'
                                  }`}
                                />
                                {ch.name}
                                <span className="opacity-75 uppercase text-[9px]">({ch.provider})</span>
                              </Badge>
                            );
                          })
                        )}
                      </div>
                    </div>

                    {/* Fluxo Vinculado */}
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                        <GitBranch className="h-3 w-3 text-primary" />
                        Fluxo / Funil:
                      </span>
                      {agent.flow ? (
                        <Link
                          href={`/flows`}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
                        >
                          <Zap className="h-3 w-3 text-amber-500" />
                          {agent.flow.name}
                          <ExternalLink className="h-2.5 w-2.5 opacity-60" />
                        </Link>
                      ) : (
                        <span className="text-[11px] text-muted-foreground">
                          100% IA autônoma (sem fluxo)
                        </span>
                      )}
                    </div>

                    {/* Canais Omnichannel & Presença Humana */}
                    <div className="flex items-center justify-between text-xs pt-1 border-t border-border/40">
                      <div className="flex items-center gap-1.5">
                        <Badge variant="secondary" className="text-[10px] gap-1 px-1.5 py-0 font-normal">
                          <MessageSquare className="h-2.5 w-2.5" />
                          {agent.supported_channels?.includes('webchat') ? 'WhatsApp + Webchat' : 'WhatsApp'}
                        </Badge>
                        {agent.supported_channels?.includes('instagram') && (
                          <Badge variant="secondary" className="text-[10px] gap-1 px-1.5 py-0 font-normal">
                            <Camera className="h-2.5 w-2.5" />
                            Instagram
                          </Badge>
                        )}
                        <Badge
                          variant="outline"
                          className={`text-[10px] px-1.5 py-0 font-normal ${
                            agent.ignore_groups !== false
                              ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                              : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {agent.ignore_groups !== false ? 'Não responde em grupos' : 'Responde em grupos'}
                        </Badge>
                      </div>

                      <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
                        <Clock className="h-3 w-3 text-emerald-500" />
                        <span>
                          {agent.human_delay_enabled !== false
                            ? `Digitando (${agent.typing_speed_wpm || 45} ppm)`
                            : 'Instantâneo'}
                        </span>
                      </div>
                    </div>

                    {/* Botões de Ação do Card */}
                    <div className="flex items-center gap-2 pt-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openEditModal(agent)}
                        className="flex-1 h-8 text-xs gap-1.5 font-medium"
                      >
                        <Settings2 className="h-3.5 w-3.5 text-muted-foreground" />
                        Configurar Agente
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => onGoToPlayground(agent.id)}
                        className="h-8 text-xs gap-1"
                        title="Testar no Playground"
                      >
                        <Play className="h-3.5 w-3.5 text-primary" />
                        Testar
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Modal de Configuração & Criação de Agente */}
      <Dialog open={editModalOpen} onOpenChange={setEditModalOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg">
              <span className="text-2xl">{avatarEmojiInput}</span>
              {editingAgent ? `Configurar Agente: ${editingAgent.name}` : 'Criar Novo Agente Autônomo'}
            </DialogTitle>
            <DialogDescription>
              Defina a persona, vincule instâncias do WhatsApp, canais de atendimento e o fluxo de triagem.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-5 py-3">
            {/* Seção 1: Identidade */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <Bot className="h-3.5 w-3.5 text-primary" />
                1. Identidade & Especialidade
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="sm:col-span-3 space-y-1.5">
                  <Label className="text-xs font-semibold">Nome de Exibição do Agente *</Label>
                  <Input
                    placeholder="Ex: Dra. Beatriz - OdontoPrime"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Emoji / Avatar</Label>
                  <div className="flex items-center gap-1">
                    <Input
                      value={avatarEmojiInput}
                      onChange={(e) => setAvatarEmojiInput(e.target.value)}
                      className="h-9 text-center text-base w-14"
                      maxLength={4}
                    />
                    <div className="flex flex-wrap gap-0.5">
                      {COMMON_EMOJIS.slice(0, 4).map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={() => setAvatarEmojiInput(em)}
                          className="text-xs p-1 rounded hover:bg-muted"
                        >
                          {em}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Nicho / Setor</Label>
                  <Input
                    placeholder="Ex: Clínica Odontológica, Imobiliária, Advocacia"
                    value={nicheInput}
                    onChange={(e) => setNicheInput(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Link de Agendamento (Reunião / Consulta)</Label>
                  <Input
                    placeholder="https://cal.com/sua-empresa ou link do Google Calendar"
                    value={bookingUrlInput}
                    onChange={(e) => setBookingUrlInput(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Apresentação da Empresa / Pitch Comercial</Label>
                <Textarea
                  placeholder="Resuma o que sua empresa oferece, principais diferenciais e formas de pagamento."
                  value={companyPitchInput}
                  onChange={(e) => setCompanyPitchInput(e.target.value)}
                  className="min-h-[60px] text-xs resize-none"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Instruções do Sistema (System Prompt) *</Label>
                <Textarea
                  placeholder="Defina o comportamento do agente, tom de voz, regras de negócio e limites."
                  value={systemPromptInput}
                  onChange={(e) => setSystemPromptInput(e.target.value)}
                  className="min-h-[100px] text-xs font-mono"
                />
              </div>
            </div>

            {/* Seção 2: Vinculação de Instâncias do WhatsApp */}
            <div className="space-y-3 pt-3 border-t border-border/60">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Smartphone className="h-3.5 w-3.5 text-emerald-500" />
                  2. Instâncias do WhatsApp Vinculadas
                </h4>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">Todas as instâncias:</span>
                  <Switch
                    checked={isGlobalInstances}
                    onCheckedChange={(checked) => {
                      setIsGlobalInstances(checked);
                      if (checked) setSelectedChannelIds([]);
                    }}
                  />
                </div>
              </div>

              {isGlobalInstances ? (
                <div className="p-3 rounded-lg border border-primary/30 bg-primary/5 text-xs text-muted-foreground flex items-center gap-2">
                  <Globe className="h-4 w-4 text-primary shrink-0" />
                  <span>
                    <strong>Modo Global:</strong> Este agente responderá em <strong>todas</strong> as conexões de WhatsApp da conta que não possuam um agente exclusivo atribuído.
                  </span>
                </div>
              ) : channels.length === 0 ? (
                <div className="p-3 rounded-lg border border-border bg-muted/40 text-xs text-muted-foreground">
                  Nenhuma instância de WhatsApp encontrada. Crie uma em &quot;Canais&quot; para vincular individualmente.
                </div>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  <span className="text-xs text-muted-foreground block">
                    Selecione quais instâncias de WhatsApp este agente deve assumir:
                  </span>
                  {channels.map((channel) => {
                    const isSelected = selectedChannelIds.includes(channel.id);
                    const isConnected = channel.connection_state === 'connected';

                    return (
                      <div
                        key={channel.id}
                        onClick={() => toggleChannelSelection(channel.id)}
                        className={`flex items-center justify-between p-2.5 rounded-lg border cursor-pointer transition-all ${
                          isSelected
                            ? 'border-primary bg-primary/5 shadow-xs'
                            : 'border-border/60 hover:border-border bg-background'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => {}}
                            className="rounded text-primary focus:ring-primary h-4 w-4"
                          />
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-semibold text-foreground">
                                {channel.name}
                              </span>
                              <Badge variant="outline" className="text-[9px] uppercase px-1 py-0">
                                {channel.provider}
                              </Badge>
                            </div>
                            <span className="text-[11px] text-muted-foreground">
                              {channel.phone_number_id ? `Linha: ${channel.phone_number_id}` : 'Sem número pareado'}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <span
                            className={`h-2 w-2 rounded-full ${
                              isConnected ? 'bg-emerald-500' : 'bg-muted-foreground'
                            }`}
                          />
                          <span className="text-[11px] text-muted-foreground">
                            {isConnected ? 'Conectado' : 'Desconectado'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="flex items-center justify-between p-2.5 rounded-lg border border-border/60 bg-muted/20">
                <div className="text-xs pr-3">
                  <span className="font-semibold block">Não responder dentro de grupos</span>
                  <span className="text-[11px] text-muted-foreground">
                    Quando ativado, este agente não responde mensagens recebidas em grupos do WhatsApp (@g.us).
                  </span>
                </div>
                <Switch checked={ignoreGroups} onCheckedChange={setIgnoreGroups} />
              </div>
            </div>

            {/* Seção 3: Vínculo com Fluxo (Flow Builder) */}
            <div className="space-y-3 pt-3 border-t border-border/60">
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <GitBranch className="h-3.5 w-3.5 text-primary" />
                3. Vínculo com Fluxo de Atendimento (Flow / Funil)
              </h4>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Fluxo de Entrada / Triagem Vinculado</Label>
                <Select
                  value={selectedFlowId}
                  onValueChange={(value) => setSelectedFlowId(value ?? 'none')}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Selecione um fluxo..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">
                      🤖 Nenhum fluxo vinculado (100% IA autônoma em toda a conversa)
                    </SelectItem>
                    {flows.map((flow) => (
                      <SelectItem key={flow.id} value={flow.id}>
                        ⚡ {flow.name} ({flow.status === 'active' ? 'Ativo' : 'Rascunho'})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-[11px] text-muted-foreground">
                  Ao vincular um fluxo, ele pode conduzir as mensagens iniciais ou menus interativos. Ao término do fluxo, este agente de IA assume com total inteligência.
                </p>
              </div>
            </div>

            {/* Seção 4: Canais Omnichannel Adicionais */}
            <div className="space-y-3 pt-3 border-t border-border/60">
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <Layers className="h-3.5 w-3.5 text-primary" />
                4. Canais Omnichannel Habilitados
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div
                  onClick={() => toggleOmnichannel('whatsapp')}
                  className={`flex items-center gap-2 p-2.5 rounded-lg border cursor-pointer ${
                    supportedChannels.includes('whatsapp')
                      ? 'border-emerald-500/40 bg-emerald-500/10'
                      : 'border-border/60'
                  }`}
                >
                  <Smartphone className="h-4 w-4 text-emerald-500" />
                  <div className="text-xs">
                    <span className="font-semibold block">WhatsApp</span>
                    <span className="text-[10px] text-muted-foreground">WooChat API & Meta Cloud</span>
                  </div>
                </div>

                <div
                  onClick={() => toggleOmnichannel('webchat')}
                  className={`flex items-center gap-2 p-2.5 rounded-lg border cursor-pointer ${
                    supportedChannels.includes('webchat')
                      ? 'border-primary/40 bg-primary/10'
                      : 'border-border/60'
                  }`}
                >
                  <MessageSquare className="h-4 w-4 text-primary" />
                  <div className="text-xs">
                    <span className="font-semibold block">Webchat (Site)</span>
                    <span className="text-[10px] text-muted-foreground">Widget no website</span>
                  </div>
                </div>

                <div
                  onClick={() => toggleOmnichannel('instagram')}
                  className={`flex items-center gap-2 p-2.5 rounded-lg border cursor-pointer ${
                    supportedChannels.includes('instagram')
                      ? 'border-pink-500/40 bg-pink-500/10'
                      : 'border-border/60'
                  }`}
                >
                  <Camera className="h-4 w-4 text-pink-500" />
                  <div className="text-xs">
                    <span className="font-semibold block">Instagram Direct</span>
                    <span className="text-[10px] text-muted-foreground">Meta Graph API</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Seção 5: Humanização & Presença "Digitando..." */}
            <div className="space-y-3 pt-3 border-t border-border/60">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-emerald-500" />
                  5. Humanização & Indicador &quot;Digitando...&quot;
                </h4>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">Presença realista:</span>
                  <Switch checked={humanDelayEnabled} onCheckedChange={setHumanDelayEnabled} />
                </div>
              </div>

              {humanDelayEnabled && (
                <div className="space-y-2 p-3 bg-muted/20 rounded-lg border border-border/60">
                  <div className="flex items-center justify-between text-xs">
                    <Label className="text-xs font-semibold">Velocidade de Digitação</Label>
                    <span className="text-xs font-mono text-primary font-bold">
                      {typingSpeedWpm} palavras/min (~{Math.round(typingSpeedWpm * 0.8)} chars/s)
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant={typingSpeedWpm === 35 ? 'secondary' : 'outline'}
                      size="sm"
                      onClick={() => setTypingSpeedWpm(35)}
                      className="h-7 text-xs flex-1"
                    >
                      Consultivo (35 ppm)
                    </Button>
                    <Button
                      type="button"
                      variant={typingSpeedWpm === 45 ? 'secondary' : 'outline'}
                      size="sm"
                      onClick={() => setTypingSpeedWpm(45)}
                      className="h-7 text-xs flex-1"
                    >
                      Natural (45 ppm - Padrão)
                    </Button>
                    <Button
                      type="button"
                      variant={typingSpeedWpm === 60 ? 'secondary' : 'outline'}
                      size="sm"
                      onClick={() => setTypingSpeedWpm(60)}
                      className="h-7 text-xs flex-1"
                    >
                      Ágil (60 ppm)
                    </Button>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    O agente simula a leitura do lead, envia o status &quot;Digitando...&quot; no WhatsApp durante o cálculo proporcional ao tamanho da resposta e só depois dispara a mensagem, garantindo uma conversa 100% natural.
                  </p>
                </div>
              )}
            </div>

            {/* Seção 6: Autonomia & Ações no CRM */}
            <div className="space-y-3 pt-3 border-t border-border/60">
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                6. Autonomia & Ações no CRM
              </h4>

              <div className="space-y-2">
                <div className="flex items-center justify-between p-2 rounded-md hover:bg-muted/30">
                  <div className="text-xs">
                    <span className="font-semibold block">Atualizar Dados do Contato</span>
                    <span className="text-[11px] text-muted-foreground">
                      Grava automaticamente nome e e-mail informados pelo cliente no chat.
                    </span>
                  </div>
                  <Switch checked={autoUpdateContact} onCheckedChange={setAutoUpdateContact} />
                </div>

                <div className="flex items-center justify-between p-2 rounded-md hover:bg-muted/30">
                  <div className="text-xs">
                    <span className="font-semibold block">Mover Card no Funil de Vendas</span>
                    <span className="text-[11px] text-muted-foreground">
                      Cria ou avança o negócio no Kanban comercial ao qualificar o lead.
                    </span>
                  </div>
                  <Switch checked={autoMoveDeal} onCheckedChange={setAutoMoveDeal} />
                </div>

                <div className="flex items-center justify-between p-2 rounded-md hover:bg-muted/30">
                  <div className="text-xs">
                    <span className="font-semibold block">Oferta de Reunião & Agendamento</span>
                    <span className="text-[11px] text-muted-foreground">
                      Oferece o link do calendário quando o cliente demonstrar intenção de contratação.
                    </span>
                  </div>
                  <Switch checked={autoScheduleMeeting} onCheckedChange={setAutoScheduleMeeting} />
                </div>
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0 pt-3 border-t border-border/60">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditModalOpen(false)}
              disabled={saving}
              className="h-9 text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={handleSaveAgent}
              disabled={saving}
              className="h-9 text-xs font-semibold gap-1.5"
            >
              {saving ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
              {editingAgent ? 'Salvar Alterações' : 'Criar & Ativar Agente'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
