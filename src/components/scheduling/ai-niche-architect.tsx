'use client';

import { useState } from 'react';
import {
  Check,
  Loader2,
  Sparkles,
  Wand2,
  Layers,
  Users,
  Clock,
  SlidersHorizontal,
  Building2,
} from 'lucide-react';
import {
  SCHEDULING_NICHES,
  presetToDraft,
  type NichePreset,
} from '@/lib/scheduling/niches';
import type { SchedulingDraftPayload } from '@/lib/scheduling/types';

interface AiNicheArchitectProps {
  activeNicheKey: string;
  onApplyDraft: (draft: SchedulingDraftPayload, saveImmediately: boolean) => Promise<void>;
}

const CATEGORIES: Array<{ key: string; label: string }> = [
  { key: 'all', label: 'Todos (12)' },
  { key: 'saude', label: 'Saúde' },
  { key: 'automotivo', label: 'Automotivo' },
  { key: 'beleza', label: 'Beleza & Estética' },
  { key: 'pet', label: 'Pet & Vet' },
  { key: 'servicos', label: 'Serviços & Consultoria' },
];

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const QUICK_PROMPTS = [
  {
    label: '🩺 Clínica Médica',
    text: 'Tenho uma clínica médica com Dra. Ana (Dermatologia) e Dr. Carlos (Clínico Geral), 2 consultórios. Atendemos consultas particulares R$280 (40min), retorno gratuito (20min) e procedimentos dermatológicos R$450 (60min), de segunda a sexta das 08:00 às 12:00 e 13:30 às 18:00. Precisamos saber convênio e se é primeira consulta.',
  },
  {
    label: '🔧 Oficina Mecânica',
    text: 'Tenho uma oficina mecânica com 3 boxes com elevador e 2 mecânicos (Roberto e Marcos). Fazemos troca de óleo (45min R$220), revisão preventiva (120min R$480), scanner eletrônico (40min R$150) e freios (90min R$320). Atendemos seg a sex 8h-12h e 13:30-18h e sábado 8h-12h. Precisamos coletar placa, modelo, ano e sintoma do carro.',
  },
  {
    label: '🐾 Clínica Veterinária',
    text: 'Clínica veterinária com Dra. Paula e Dr. André, 2 consultórios (cães e gatos). Consultas R$180 (40min), vacinas R$110 (20min) e exames. Seg a sáb das 8h às 18h. Coletar nome do pet, espécie e sintomas.',
  },
  {
    label: '💈 Barbearia Premium',
    text: 'Barbearia com 3 barbeiros (Diego, Rafael e Lucas) e 3 cadeiras. Corte R$60 (30min), Barba Terapia R$45 (30min) e Combo Corte+Barba R$95 (60min). Terça a sábado das 9h às 20h.',
  },
];

export function AiNicheArchitect({
  activeNicheKey,
  onApplyDraft,
}: AiNicheArchitectProps) {
  const [businessName, setBusinessName] = useState('');
  const [prompt, setPrompt] = useState('');
  const [category, setCategory] = useState('all');
  const [generating, setGenerating] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<SchedulingDraftPayload | null>(null);

  const visibleNiches =
    category === 'all'
      ? SCHEDULING_NICHES
      : SCHEDULING_NICHES.filter((n) => n.category === category);

  async function handleGenerateAi() {
    if (prompt.trim().length < 10) return;
    setGenerating(true);
    setError('');
    try {
      const res = await fetch('/api/scheduling/ai-draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: prompt.trim(),
          businessName: businessName.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.draft) {
        setError(data.error || 'Não foi possível gerar a agenda com IA.');
      } else {
        setPreview(data.draft);
      }
    } catch {
      setError('Erro de conexão ao gerar agenda.');
    } finally {
      setGenerating(false);
    }
  }

  function handleSelectPreset(preset: NichePreset) {
    setPreview(presetToDraft(preset));
    setError('');
  }

  async function handleConfirmApply(saveImmediately: boolean) {
    if (!preview) return;
    setApplying(true);
    try {
      await onApplyDraft(preview, saveImmediately);
      setPreview(null);
    } finally {
      setApplying(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* AI ARCHITECT HERO */}
      <section className="border-primary/25 bg-primary/5 rounded-2xl border p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-primary inline-flex items-center gap-2 text-sm font-semibold">
              <Sparkles className="h-4 w-4" /> Arquiteto de Agenda com Inteligência Artificial
            </div>
            <h2 className="mt-1 text-xl font-bold tracking-tight">
              Descreva qualquer negócio local e a IA monta toda a operação
            </h2>
            <p className="text-muted-foreground mt-1 max-w-2xl text-sm">
              A IA cria automaticamente a terminologia do nicho (Paciente, Veículo, Pet…), catálogo de serviços com preços e durações, equipe, salas/boxes/elevadores, turnos com almoço e campos personalizados de agendamento.
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {QUICK_PROMPTS.map((qp) => (
            <button
              key={qp.label}
              type="button"
              onClick={() => setPrompt(qp.text)}
              className="bg-background hover:border-primary/50 rounded-full border px-3 py-1 text-xs font-medium transition"
            >
              {qp.label}
            </button>
          ))}
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-4">
          <div className="md:col-span-1">
            <label className="block text-xs font-medium">
              Nome do negócio (opcional)
              <input
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="Ex.: Auto Center Silva"
                className="bg-background mt-1 w-full rounded-xl border px-3 py-2.5 text-sm font-normal"
              />
            </label>
          </div>
          <div className="md:col-span-3">
            <label className="block text-xs font-medium">
              Como funciona sua operação? *
              <textarea
                rows={3}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Ex.: Tenho uma oficina mecânica com 3 boxes, 2 mecânicos, faço troca de óleo, revisão e scanner de seg a sáb..."
                className="bg-background mt-1 w-full rounded-xl border p-3 text-sm font-normal outline-none focus:ring-2"
              />
            </label>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          {error ? (
            <span className="text-xs font-medium text-rose-600">{error}</span>
          ) : (
            <span className="text-muted-foreground text-xs">
              Funciona com qualquer nicho — até negócios totalmente personalizados!
            </span>
          )}
          <button
            type="button"
            onClick={handleGenerateAi}
            disabled={generating || prompt.trim().length < 10}
            className="bg-primary text-primary-foreground inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-medium shadow-xs disabled:opacity-50"
          >
            {generating ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Wand2 className="h-4 w-4" />
            )}
            {generating ? 'Arquitetando agenda com IA…' : 'Criar agenda com IA'}
          </button>
        </div>
      </section>

      {/* PREVIEW PANEL */}
      {preview && (
        <section className="bg-card rounded-2xl border-2 border-emerald-500/40 p-6 shadow-md">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-4">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-emerald-500/15 px-3 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                {preview.source === 'ai'
                  ? '✨ Gerado por IA'
                  : '⚡ Modelo Profissional'}
                {' · '}
                {preview.settings.niche_label}
              </div>
              <h3 className="mt-2 text-lg font-bold">
                Prévia da Agenda Pronta para Aplicar
              </h3>
              {preview.explanation && (
                <p className="text-muted-foreground mt-1 text-sm">
                  {preview.explanation}
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="hover:bg-muted rounded-xl border px-3.5 py-2 text-xs font-medium"
              >
                Descartar
              </button>
              <button
                type="button"
                disabled={applying}
                onClick={() => handleConfirmApply(false)}
                className="hover:bg-muted rounded-xl border px-3.5 py-2 text-xs font-medium"
              >
                Carregar para editar
              </button>
              <button
                type="button"
                disabled={applying}
                onClick={() => handleConfirmApply(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {applying ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
                Aplicar e Salvar Agora
              </button>
            </div>
          </div>

          {/* Terminology Strip */}
          <div className="mt-4 flex flex-wrap gap-2 text-xs">
            <span className="bg-muted rounded-lg px-2.5 py-1">
              Cliente → <strong>{preview.settings.terminology.clientLabel}</strong>
            </span>
            <span className="bg-muted rounded-lg px-2.5 py-1">
              Equipe → <strong>{preview.settings.terminology.staffLabel}</strong>
            </span>
            <span className="bg-muted rounded-lg px-2.5 py-1">
              Recurso → <strong>{preview.settings.terminology.resourceLabel}</strong>
            </span>
            <span className="bg-muted rounded-lg px-2.5 py-1">
              Serviço → <strong>{preview.settings.terminology.serviceLabel}</strong>
            </span>
          </div>

          <div className="mt-5 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border p-3.5">
              <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase">
                <Layers className="h-3.5 w-3.5 text-blue-500" />
                {preview.settings.terminology.serviceLabel}s ({preview.services.length})
              </h4>
              <ul className="space-y-1.5 text-xs">
                {preview.services.map((s, i) => (
                  <li key={i} className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium">{s.name}</span>
                    <span className="text-muted-foreground shrink-0">
                      {s.duration_minutes}m
                      {s.price != null ? ` · R$${s.price}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border p-3.5">
              <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase">
                <Users className="h-3.5 w-3.5 text-emerald-500" />
                {preview.settings.terminology.staffLabel} ({preview.staff.length})
              </h4>
              <ul className="space-y-1.5 text-xs">
                {preview.staff.map((st, i) => (
                  <li key={i}>
                    <div className="font-medium">{st.name}</div>
                    <div className="text-muted-foreground text-[11px]">
                      {st.specialty || st.role || 'Atendimento'}
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border p-3.5">
              <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase">
                <Building2 className="h-3.5 w-3.5 text-indigo-500" />
                {preview.settings.terminology.resourceLabel} ({preview.resources.length})
              </h4>
              <ul className="space-y-1.5 text-xs">
                {preview.resources.map((r, i) => (
                  <li key={i} className="flex items-center justify-between">
                    <span className="font-medium">{r.name}</span>
                    <span className="text-muted-foreground text-[11px]">
                      cap. {r.capacity}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border p-3.5">
              <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase">
                <SlidersHorizontal className="h-3.5 w-3.5 text-amber-500" />
                Campos do Nicho ({preview.settings.custom_fields.length})
              </h4>
              <ul className="space-y-1 text-xs">
                {preview.settings.custom_fields.map((cf, i) => (
                  <li key={i} className="truncate">
                    • {cf.label} {cf.required ? '*' : ''}
                  </li>
                ))}
              </ul>
              <h4 className="mt-3 mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase">
                <Clock className="h-3.5 w-3.5 text-sky-500" />
                Turnos ({preview.availability.length})
              </h4>
              <p className="text-muted-foreground text-[11px]">
                {Array.from(
                  new Set(
                    preview.availability.map((a) => WEEKDAYS[Number(a.weekday)])
                  )
                ).join(', ')}
              </p>
            </div>
          </div>
        </section>
      )}

      {/* 12 NICHES PRESETS GALLERY */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold">
              12 Modelos Prontos por Nicho de Negócio Local
            </h3>
            <p className="text-muted-foreground text-sm">
              Escolha um segmento para carregar serviços, equipe, salas/boxes, horários e campos de triagem em 1 clique.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((c) => (
              <button
                key={c.key}
                type="button"
                onClick={() => setCategory(c.key)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                  category === c.key
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-background hover:bg-muted'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visibleNiches.map((niche) => {
            const isActive = activeNicheKey === niche.key;
            return (
              <div
                key={niche.key}
                className={`bg-card flex flex-col justify-between rounded-2xl border p-5 transition hover:shadow-md ${
                  isActive ? 'border-primary ring-primary/20 ring-2' : ''
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="bg-muted flex h-10 w-10 items-center justify-center rounded-xl text-xl">
                        {niche.emoji}
                      </span>
                      <div>
                        <h4 className="font-semibold">{niche.label}</h4>
                        <p className="text-muted-foreground text-[11px]">
                          {niche.services.length} serviços · {niche.resources.length}{' '}
                          {niche.terminology.resourceLabel.toLowerCase()}s
                        </p>
                      </div>
                    </div>
                    {isActive && (
                      <span className="bg-primary/15 text-primary rounded-full px-2 py-0.5 text-[10px] font-semibold">
                        Ativo
                      </span>
                    )}
                  </div>
                  <p className="text-muted-foreground mt-3 text-xs leading-relaxed">
                    {niche.description}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-1">
                    {niche.custom_fields.slice(0, 3).map((cf) => (
                      <span
                        key={cf.key}
                        className="bg-muted text-muted-foreground rounded-md px-2 py-0.5 text-[10px]"
                      >
                        {cf.label}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="mt-4 flex items-center gap-2 border-t pt-3">
                  <button
                    type="button"
                    onClick={() => handleSelectPreset(niche)}
                    className="bg-foreground text-background flex-1 rounded-xl px-3 py-2 text-xs font-medium hover:opacity-90"
                  >
                    Visualizar e Aplicar
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrompt(niche.aiPromptHint.replace(/^Ex\.:\s*/i, ''))}
                    className="hover:bg-muted rounded-xl border px-3 py-2 text-xs font-medium"
                    title="Usar como base no prompt da IA"
                  >
                    Personalizar na IA
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
