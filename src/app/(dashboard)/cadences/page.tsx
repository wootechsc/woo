'use client';

import { useState, useEffect } from 'react';
import { ModuleGate } from '@/components/layout/module-gate';
import {
  FastForward,
  Plus,
  Play,
  Pause,
  Clock,
  Sparkles,
  Trash2,
  Edit2,
  Users,
  Loader2,
  TrendingUp,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';

interface CadenceStep {
  id?: string;
  step_order: number;
  channel: 'whatsapp' | 'email' | 'task' | 'call' | 'linkedin';
  step_type: 'automated_message' | 'manual_task';
  delay_days: number;
  delay_hours: number;
  template_subject?: string;
  template_body: string;
  ai_personalize: boolean;
  ai_prompt?: string;
}

interface CadenceItem {
  id: string;
  name: string;
  description: string;
  is_active: boolean;
  stepCount: number;
  settings: {
    daily_limit: number;
    stop_on_reply: boolean;
    business_hours_start: string;
    business_hours_end: string;
    send_weekends: boolean;
  };
  metrics: {
    total: number;
    active: number;
    replied: number;
    completed: number;
    replyRate: number;
  };
  created_at: string;
}

function CadencesPageContent() {
  const [cadences, setCadences] = useState<CadenceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [processingQueue, setProcessingQueue] = useState(false);

  // Editor Dialog State
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [savingCadence, setSavingCadence] = useState(false);

  // Form State
  const [cadenceName, setCadenceName] = useState('');
  const [cadenceDesc, setCadenceDesc] = useState('');
  const [cadenceSettings, setCadenceSettings] = useState({
    daily_limit: 50,
    stop_on_reply: true,
    business_hours_start: '08:00',
    business_hours_end: '18:00',
    send_weekends: false,
  });
  const [steps, setSteps] = useState<CadenceStep[]>([]);

  useEffect(() => {
    fetchCadences();
  }, []);

  async function fetchCadences() {
    setLoading(true);
    try {
      const res = await fetch('/api/cadences');
      if (res.ok) {
        const data = await res.json();
        setCadences(data.cadences || []);
      }
    } catch {
      toast.error('Erro ao carregar cadências.');
    } finally {
      setLoading(false);
    }
  }

  function openCreateModal() {
    setEditingId(null);
    setCadenceName('');
    setCadenceDesc('');
    setCadenceSettings({
      daily_limit: 50,
      stop_on_reply: true,
      business_hours_start: '08:00',
      business_hours_end: '18:00',
      send_weekends: false,
    });
    setSteps([
      {
        step_order: 1,
        channel: 'whatsapp',
        step_type: 'automated_message',
        delay_days: 0,
        delay_hours: 0,
        template_body: 'Olá {{first_name}}, tudo bem? Notei sua atuação na {{company}} e acredito que podemos colaborar.',
        ai_personalize: true,
      },
      {
        step_order: 2,
        channel: 'email',
        step_type: 'automated_message',
        delay_days: 2,
        delay_hours: 0,
        template_subject: 'Parceria e expansão — {{company}}',
        template_body: 'Olá {{first_name}},\n\nTentei contato via WhatsApp anteriormente. Segue nossa apresentação detalhada.',
        ai_personalize: false,
      },
      {
        step_order: 3,
        channel: 'task',
        step_type: 'manual_task',
        delay_days: 3,
        delay_hours: 0,
        template_body: 'Ligar para {{phone}} ou enviar mensagem de follow-up direto no LinkedIn.',
        ai_personalize: false,
      },
    ]);
    setEditorOpen(true);
  }

  async function openEditModal(cadence: CadenceItem) {
    setEditingId(cadence.id);
    setCadenceName(cadence.name);
    setCadenceDesc(cadence.description || '');
    setCadenceSettings(cadence.settings || {
      daily_limit: 50,
      stop_on_reply: true,
      business_hours_start: '08:00',
      business_hours_end: '18:00',
      send_weekends: false,
    });

    try {
      const res = await fetch(`/api/cadences/${cadence.id}`);
      if (res.ok) {
        const data = await res.json();
        setSteps(data.cadence.cadence_steps || []);
      }
    } catch {
      toast.error('Erro ao carregar etapas da cadência.');
    }
    setEditorOpen(true);
  }

  async function handleSaveCadence() {
    if (!cadenceName.trim()) {
      toast.error('Informe o nome da cadência.');
      return;
    }
    if (steps.length === 0) {
      toast.error('Adicione pelo menos uma etapa na cadência.');
      return;
    }

    setSavingCadence(true);
    try {
      const url = editingId ? `/api/cadences/${editingId}` : '/api/cadences';
      const method = editingId ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cadenceName,
          description: cadenceDesc,
          settings: cadenceSettings,
          steps,
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Erro ao salvar cadência');
      }

      toast.success(editingId ? 'Cadência atualizada com sucesso!' : 'Cadência criada com sucesso!');
      setEditorOpen(false);
      fetchCadences();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Erro ao salvar cadência');
    } finally {
      setSavingCadence(false);
    }
  }

  async function handleDeleteCadence(id: string) {
    if (!confirm('Deseja realmente excluir esta cadência e todas as suas etapas?')) return;
    try {
      const res = await fetch(`/api/cadences/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Falha ao excluir');
      toast.success('Cadência excluída');
      fetchCadences();
    } catch {
      toast.error('Erro ao excluir cadência');
    }
  }

  async function handleToggleActive(cadence: CadenceItem) {
    try {
      const res = await fetch(`/api/cadences/${cadence.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_active: !cadence.is_active }),
      });
      if (!res.ok) throw new Error();
      toast.success(`Cadência ${!cadence.is_active ? 'ativada' : 'pausada'}`);
      fetchCadences();
    } catch {
      toast.error('Erro ao atualizar status');
    }
  }

  async function handleProcessQueue() {
    setProcessingQueue(true);
    try {
      const res = await fetch('/api/cadences/queue', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      toast.success(data.message || `${data.processed} disparos processados na fila!`);
      fetchCadences();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Erro ao processar fila');
    } finally {
      setProcessingQueue(false);
    }
  }

  function addStep() {
    setSteps([
      ...steps,
      {
        step_order: steps.length + 1,
        channel: 'whatsapp',
        step_type: 'automated_message',
        delay_days: 2,
        delay_hours: 0,
        template_body: 'Olá {{first_name}}! Passando para dar um alô e acompanhar nosso contato.',
        ai_personalize: false,
      },
    ]);
  }

  function removeStep(idx: number) {
    const updated = steps.filter((_, i) => i !== idx).map((s, i) => ({ ...s, step_order: i + 1 }));
    setSteps(updated);
  }

  function updateStep(idx: number, patch: Partial<CadenceStep>) {
    const updated = [...steps];
    updated[idx] = { ...updated[idx], ...patch };
    setSteps(updated);
  }

  // Calculate totals
  const totalEnrolled = cadences.reduce((acc, c) => acc + (c.metrics?.total || 0), 0);
  const totalReplied = cadences.reduce((acc, c) => acc + (c.metrics?.replied || 0), 0);
  const totalActive = cadences.reduce((acc, c) => acc + (c.metrics?.active || 0), 0);
  const avgReplyRate = totalEnrolled > 0 ? Math.round((totalReplied / totalEnrolled) * 100) : 0;

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <FastForward className="h-6 w-6 text-primary" />
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Motor de Cadências Multicanal
            </h1>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Automatize réguas de prospecção via WhatsApp, E-mail e Tarefas Manuais com parada automática na resposta (Stop-on-Reply) e personalização por IA.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            onClick={handleProcessQueue}
            disabled={processingQueue}
            className="text-xs h-9"
          >
            {processingQueue ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
            ) : (
              <Play className="h-3.5 w-3.5 mr-1.5 text-primary" />
            )}
            Executar Fila Agora
          </Button>

          <Button onClick={openCreateModal} className="text-xs h-9 bg-primary text-primary-foreground">
            <Plus className="h-4 w-4 mr-1.5" />
            Nova Cadência
          </Button>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl border bg-card space-y-1">
          <p className="text-xs text-muted-foreground font-medium">Cadências Ativas</p>
          <p className="text-2xl font-bold text-foreground">
            {cadences.filter((c) => c.is_active).length}
          </p>
        </div>
        <div className="p-4 rounded-xl border bg-card space-y-1">
          <p className="text-xs text-muted-foreground font-medium">Contatos em Andamento</p>
          <p className="text-2xl font-bold text-primary">{totalActive}</p>
        </div>
        <div className="p-4 rounded-xl border bg-card space-y-1">
          <p className="text-xs text-muted-foreground font-medium">Respostas Obtidas</p>
          <p className="text-2xl font-bold text-emerald-600">{totalReplied}</p>
        </div>
        <div className="p-4 rounded-xl border bg-card space-y-1">
          <p className="text-xs text-muted-foreground font-medium">Taxa Média de Resposta</p>
          <p className="text-2xl font-bold text-foreground flex items-center gap-1">
            {avgReplyRate}%
            <TrendingUp className="w-4 h-4 text-emerald-500" />
          </p>
        </div>
      </div>

      {/* Cadences List */}
      <div className="space-y-4">
        {loading ? (
          <div className="p-12 flex justify-center text-muted-foreground">
            <Loader2 className="w-6 h-6 animate-spin mr-2" /> Carregando cadências...
          </div>
        ) : cadences.length === 0 ? (
          <div className="p-12 text-center border rounded-2xl bg-card space-y-3">
            <FastForward className="w-10 h-10 text-muted-foreground/40 mx-auto" />
            <h3 className="font-semibold text-foreground">Nenhuma cadência criada ainda</h3>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              Crie sua primeira régua de prospecção para matricular leads do Google Maps, Receita Federal ou planilhas XLSX e enviar abordagens automáticas.
            </p>
            <Button onClick={openCreateModal} size="sm" className="mt-2">
              <Plus className="w-4 h-4 mr-1.5" /> Criar Primeira Cadência
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {cadences.map((cadence) => (
              <div
                key={cadence.id}
                className="p-5 rounded-2xl border bg-card hover:border-border/90 transition-all space-y-4 flex flex-col justify-between"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-foreground text-base flex items-center gap-2">
                        {cadence.name}
                        {cadence.is_active ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
                            Ativa
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-muted text-muted-foreground border">
                            Pausada
                          </span>
                        )}
                      </h3>
                      <p className="text-xs text-muted-foreground line-clamp-2 mt-0.5">
                        {cadence.description || 'Sem descrição cadastrada'}
                      </p>
                    </div>

                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground hover:text-foreground"
                        onClick={() => openEditModal(cadence)}
                      >
                        <Edit2 className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground hover:text-destructive"
                        onClick={() => handleDeleteCadence(cadence.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 text-xs text-muted-foreground pt-1">
                    <span className="flex items-center gap-1 font-medium">
                      <Clock className="w-3.5 h-3.5 text-primary" /> {cadence.stepCount} etapas
                    </span>
                    <span>•</span>
                    <span className="flex items-center gap-1">
                      <Users className="w-3.5 h-3.5 text-muted-foreground" /> {cadence.metrics?.total || 0} matriculados
                    </span>
                    <span>•</span>
                    <span className="text-emerald-600 font-semibold">
                      {cadence.metrics?.replyRate || 0}% respostas
                    </span>
                  </div>
                </div>

                <div className="pt-3 border-t border-border/50 flex items-center justify-between">
                  <div className="text-[11px] text-muted-foreground">
                    Limite: <strong>{cadence.settings?.daily_limit || 50}/dia</strong> • Stop-on-reply: <strong>{cadence.settings?.stop_on_reply ? 'Sim' : 'Não'}</strong>
                  </div>

                  <Button
                    size="sm"
                    variant={cadence.is_active ? 'outline' : 'default'}
                    onClick={() => handleToggleActive(cadence)}
                    className="h-8 text-xs"
                  >
                    {cadence.is_active ? (
                      <>
                        <Pause className="w-3 h-3 mr-1" /> Pausar
                      </>
                    ) : (
                      <>
                        <Play className="w-3 h-3 mr-1" /> Ativar
                      </>
                    )}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Cadence Editor Dialog */}
      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="w-[95vw] max-w-6xl sm:max-w-6xl max-h-[90vh] flex flex-col gap-0 p-0 overflow-hidden">
          <DialogHeader className="shrink-0 border-b border-border/70 bg-popover px-6 py-4 pr-12">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <DialogTitle className="flex items-center gap-2 text-lg">
                  <FastForward className="w-5 h-5 text-primary shrink-0" />
                  <span>{editingId ? 'Editar Cadência Multicanal' : 'Nova Cadência Multicanal'}</span>
                </DialogTitle>
                <DialogDescription className="text-xs sm:text-sm">
                  Configure os parâmetros comerciais, janela de horário e ordene as etapas de abordagem com intervalos em dias e horas.
                </DialogDescription>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0 text-xs">
                <span className="inline-flex items-center gap-1.5 rounded-lg border bg-muted/40 px-2.5 py-1 font-medium text-foreground">
                  <Clock className="w-3.5 h-3.5 text-primary" />
                  {steps.length} {steps.length === 1 ? 'etapa' : 'etapas'}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg border bg-muted/40 px-2.5 py-1 font-medium text-foreground">
                  {steps.reduce((acc, s) => acc + (Number(s.delay_days) || 0), 0)} dias
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-medium ${
                    cadenceSettings.stop_on_reply
                      ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-600'
                      : 'bg-muted/40 text-muted-foreground'
                  }`}
                >
                  {cadenceSettings.stop_on_reply ? 'Stop-on-Reply ativo' : 'Parada manual'}
                </span>
              </div>
            </div>
          </DialogHeader>

          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-y-auto lg:overflow-hidden">
            {/* Left Column: Parameters & Commercial Window */}
            <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-border/60 bg-muted/15 p-6 lg:overflow-y-auto space-y-5 min-w-0">
              <div className="space-y-1">
                <h4 className="font-semibold text-sm text-foreground">Parâmetros da Cadência</h4>
                <p className="text-xs text-muted-foreground">
                  Defina identificação, limites diários e janela comercial de disparo.
                </p>
              </div>

              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="cadence-name">Nome da Cadência *</Label>
                  <Input
                    id="cadence-name"
                    value={cadenceName}
                    onChange={(e) => setCadenceName(e.target.value)}
                    placeholder="Ex: Prospecção Outbound - Decisores TI"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="cadence-desc">Descrição / Objetivo Comercial</Label>
                  <textarea
                    id="cadence-desc"
                    rows={2}
                    value={cadenceDesc}
                    onChange={(e) => setCadenceDesc(e.target.value)}
                    placeholder="Ex: Contato com diretores e sócios identificados via Receita Federal ou Google Maps"
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring resize-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <Label htmlFor="cadence-daily-limit" className="text-xs">
                      Limite Diário
                    </Label>
                    <Input
                      id="cadence-daily-limit"
                      type="number"
                      min={1}
                      value={cadenceSettings.daily_limit}
                      onChange={(e) =>
                        setCadenceSettings({
                          ...cadenceSettings,
                          daily_limit: Number(e.target.value) || 50,
                        })
                      }
                      placeholder="50"
                    />
                  </div>

                  <div className="space-y-1.5 min-w-0">
                    <Label htmlFor="cadence-hours-start" className="text-xs">
                      Horário Inicial
                    </Label>
                    <Input
                      id="cadence-hours-start"
                      type="time"
                      value={cadenceSettings.business_hours_start}
                      onChange={(e) =>
                        setCadenceSettings({
                          ...cadenceSettings,
                          business_hours_start: e.target.value || '08:00',
                        })
                      }
                    />
                  </div>

                  <div className="space-y-1.5 min-w-0">
                    <Label htmlFor="cadence-hours-end" className="text-xs">
                      Horário Final
                    </Label>
                    <Input
                      id="cadence-hours-end"
                      type="time"
                      value={cadenceSettings.business_hours_end}
                      onChange={(e) =>
                        setCadenceSettings({
                          ...cadenceSettings,
                          business_hours_end: e.target.value || '18:00',
                        })
                      }
                    />
                  </div>
                </div>

                <div className="space-y-2.5 pt-1">
                  <label className="flex items-start gap-2.5 rounded-xl border border-border/70 bg-background/70 p-3 cursor-pointer hover:border-primary/40 transition-colors">
                    <input
                      type="checkbox"
                      checked={cadenceSettings.stop_on_reply}
                      onChange={(e) =>
                        setCadenceSettings({ ...cadenceSettings, stop_on_reply: e.target.checked })
                      }
                      className="mt-0.5 rounded border-border text-primary"
                    />
                    <div className="space-y-0.5 text-xs">
                      <span className="font-medium text-foreground block">
                        Parar ao receber resposta (Stop-on-Reply)
                      </span>
                      <span className="text-muted-foreground block">
                        Interrompe automaticamente as etapas seguintes quando o lead responder.
                      </span>
                    </div>
                  </label>

                  <label className="flex items-start gap-2.5 rounded-xl border border-border/70 bg-background/70 p-3 cursor-pointer hover:border-primary/40 transition-colors">
                    <input
                      type="checkbox"
                      checked={cadenceSettings.send_weekends}
                      onChange={(e) =>
                        setCadenceSettings({ ...cadenceSettings, send_weekends: e.target.checked })
                      }
                      className="mt-0.5 rounded border-border text-primary"
                    />
                    <div className="space-y-0.5 text-xs">
                      <span className="font-medium text-foreground block">
                        Disparar aos finais de semana
                      </span>
                      <span className="text-muted-foreground block">
                        Permite que a fila execute abordagens também aos sábados e domingos.
                      </span>
                    </div>
                  </label>
                </div>
              </div>
            </div>

            {/* Right Column: Steps Timeline Builder */}
            <div className="lg:col-span-7 p-6 lg:overflow-y-auto space-y-4 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-semibold text-sm flex items-center gap-2 text-foreground">
                    <Clock className="w-4 h-4 text-primary" /> Linha do Tempo de Etapas ({steps.length})
                  </h4>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Configure o canal, o atraso em relação à etapa anterior e o roteiro da mensagem.
                  </p>
                </div>
                <Button type="button" size="sm" variant="outline" onClick={addStep} className="h-8 text-xs shrink-0">
                  <Plus className="w-3.5 h-3.5 mr-1" /> Adicionar Etapa
                </Button>
              </div>

              <div className="space-y-3">
                {steps.map((step, idx) => (
                  <div key={idx} className="p-4 rounded-xl border border-border/80 bg-muted/20 space-y-3 relative">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="w-6 h-6 rounded-full bg-primary/20 text-primary font-bold text-xs flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>

                        <select
                          value={step.channel}
                          onChange={(e) =>
                            updateStep(idx, { channel: e.target.value as CadenceStep['channel'] })
                          }
                          className="rounded-lg border border-input bg-background px-2.5 py-1 text-xs font-semibold"
                        >
                          <option value="whatsapp">💬 WhatsApp</option>
                          <option value="email">✉️ E-mail</option>
                          <option value="task">📝 Tarefa Manual</option>
                          <option value="call">📞 Ligação</option>
                          <option value="linkedin">🔗 LinkedIn</option>
                        </select>

                        <div className="flex items-center gap-1.5 text-xs text-muted-foreground sm:ml-2">
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                          <span>Atraso:</span>
                          <input
                            type="number"
                            min="0"
                            value={step.delay_days}
                            onChange={(e) => updateStep(idx, { delay_days: Number(e.target.value) || 0 })}
                            className="w-14 text-center rounded-md border border-input bg-background px-1.5 py-0.5 text-xs text-foreground"
                          />
                          <span>dias</span>
                          <input
                            type="number"
                            min="0"
                            max="23"
                            value={step.delay_hours}
                            onChange={(e) => updateStep(idx, { delay_hours: Number(e.target.value) || 0 })}
                            className="w-14 text-center rounded-md border border-input bg-background px-1.5 py-0.5 text-xs text-foreground"
                          />
                          <span>horas</span>
                        </div>
                      </div>

                      {steps.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeStep(idx)}
                          title="Remover etapa"
                          className="text-muted-foreground hover:text-destructive transition-colors p-1 shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    {step.channel === 'email' && (
                      <div className="space-y-1">
                        <Label className="text-xs">Assunto do E-mail</Label>
                        <Input
                          value={step.template_subject || ''}
                          onChange={(e) => updateStep(idx, { template_subject: e.target.value })}
                          placeholder="Ex: Oportunidade para a {{company}}"
                          className="text-xs h-8"
                        />
                      </div>
                    )}

                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                        <Label className="text-xs">Mensagem / Roteiro da Etapa</Label>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground font-mono">
                          <span>Variáveis:</span>
                          <button
                            type="button"
                            onClick={() => updateStep(idx, { template_body: step.template_body + ' {{first_name}}' })}
                            className="rounded bg-primary/10 px-1.5 py-0.5 text-primary hover:bg-primary/20 transition-colors"
                          >
                            &#123;&#123;first_name&#125;&#125;
                          </button>
                          <button
                            type="button"
                            onClick={() => updateStep(idx, { template_body: step.template_body + ' {{company}}' })}
                            className="rounded bg-primary/10 px-1.5 py-0.5 text-primary hover:bg-primary/20 transition-colors"
                          >
                            &#123;&#123;company&#125;&#125;
                          </button>
                          <button
                            type="button"
                            onClick={() => updateStep(idx, { template_body: step.template_body + ' {{city}}' })}
                            className="rounded bg-primary/10 px-1.5 py-0.5 text-primary hover:bg-primary/20 transition-colors"
                          >
                            &#123;&#123;city&#125;&#125;
                          </button>
                        </div>
                      </div>

                      <textarea
                        value={step.template_body}
                        onChange={(e) => updateStep(idx, { template_body: e.target.value })}
                        rows={3}
                        className="w-full text-xs rounded-lg border border-input bg-background p-2.5 focus:outline-none focus:ring-1 focus:ring-primary font-mono"
                        placeholder="Digite o texto da mensagem..."
                      />
                    </div>

                    <div className="flex items-center justify-between pt-0.5 text-xs">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={step.ai_personalize}
                          onChange={(e) => updateStep(idx, { ai_personalize: e.target.checked })}
                          className="rounded border-border text-primary focus:ring-primary"
                        />
                        <span className="flex items-center gap-1 text-primary font-medium">
                          <Sparkles className="w-3.5 h-3.5" /> Personalizar tom com IA para cada lead
                        </span>
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <DialogFooter className="mx-0 mb-0 shrink-0 rounded-b-xl border-t bg-muted/40 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-xs text-muted-foreground hidden sm:inline">
              {steps.length} {steps.length === 1 ? 'etapa' : 'etapas'} • Janela {cadenceSettings.business_hours_start}–{cadenceSettings.business_hours_end} • Limite {cadenceSettings.daily_limit}/dia
            </span>
            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2">
              <Button variant="outline" onClick={() => setEditorOpen(false)} disabled={savingCadence}>
                Cancelar
              </Button>
              <Button onClick={handleSaveCadence} disabled={savingCadence}>
                {savingCadence ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" /> : null}
                Salvar Cadência
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function CadencesPage() {
  return (
    <ModuleGate moduleCode="cadences">
      <CadencesPageContent />
    </ModuleGate>
  );
}
