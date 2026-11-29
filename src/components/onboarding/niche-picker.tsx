'use client';

import {
  Briefcase,
  Building2,
  Car,
  Check,
  Compass,
  Gavel,
  HeartHandshake,
  HeartPulse,
  Layers,
  Rocket,
  Scissors,
  Store,
} from 'lucide-react';
import type { ModuleCode } from '@/lib/saas/modules';
import { listSegments, type SegmentDefinition, type SegmentId } from '@/lib/segments';
import { cn } from '@/lib/utils';

export const NICHE_ICONS: Record<SegmentDefinition['iconName'], typeof Building2> = {
  Building2,
  HeartPulse,
  Gavel,
  Car,
  Scissors,
  HeartHandshake,
  Compass,
  Briefcase,
  Rocket,
  Store,
  Layers,
};

const MODULE_PREVIEW_LABELS: Partial<Record<ModuleCode, string>> = {
  crm: 'CRM',
  inbox: 'Inbox',
  tasks: 'Tarefas',
  ai_agents: 'Agentes IA',
  automations: 'Automações',
  flows: 'Funis',
  broadcasts: 'Campanhas',
  prospecting: 'Prospecção',
  cadences: 'Cadências',
  radar_cnpj: 'Radar CNPJ',
  real_estate: 'ImobIA',
  medical_clinic: 'ClínicaIA',
  legal_services: 'AdvogadoIA',
  automotive: 'AutoIA',
  barbershop: 'BarbeariaIA',
  construction_store: 'ObraIA',
};

export function getModulePreviewLabels(codes: readonly ModuleCode[]): string[] {
  const seen = new Set<string>();
  const labels: string[] = [];
  for (const code of codes) {
    const label = MODULE_PREVIEW_LABELS[code];
    if (!label || seen.has(label)) continue;
    seen.add(label);
    labels.push(label);
  }
  return labels;
}

interface NichePickerProps {
  value: SegmentId;
  onChange: (segmentId: SegmentId) => void;
  disabled?: boolean;
  currentSegmentId?: SegmentId | null;
  compact?: boolean;
}

export function NichePicker({
  value,
  onChange,
  disabled = false,
  currentSegmentId = null,
  compact = false,
}: NichePickerProps) {
  const segments = listSegments();

  return (
    <div className={cn('grid gap-2.5', compact ? 'sm:grid-cols-2' : 'sm:grid-cols-2')}>
      {segments.map((segment) => {
        const Icon = NICHE_ICONS[segment.iconName] ?? Layers;
        const isSelected = value === segment.id;
        const isCurrent = currentSegmentId === segment.id;
        const previewChips = getModulePreviewLabels(segment.defaultModules).slice(0, 5);

        return (
          <button
            key={segment.id}
            type="button"
            disabled={disabled}
            onClick={() => onChange(segment.id)}
            aria-pressed={isSelected}
            className={cn(
              'group flex flex-col items-start gap-2 rounded-xl border p-3.5 text-left transition-all',
              isSelected
                ? 'border-primary bg-primary/8 ring-1 ring-primary/30'
                : 'border-border bg-card hover:border-primary/40 hover:bg-muted/40',
              disabled && 'cursor-not-allowed opacity-60',
            )}
          >
            <div className="flex w-full items-center gap-2.5">
              <div
                className={cn(
                  'flex size-8 shrink-0 items-center justify-center rounded-lg border',
                  isSelected
                    ? 'border-primary/30 bg-primary/15 text-primary'
                    : 'border-border bg-muted text-muted-foreground group-hover:text-foreground',
                )}
              >
                <Icon className="size-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-sm font-semibold text-foreground">
                    {segment.name}
                  </span>
                  {isCurrent ? (
                    <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                      Atual
                    </span>
                  ) : null}
                </div>
              </div>
              {isSelected ? <Check className="size-4 shrink-0 text-primary" /> : null}
            </div>

            <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
              {segment.shortDescription}
            </p>

            <div className="flex flex-wrap gap-1 pt-0.5">
              {previewChips.map((chip) => (
                <span
                  key={chip}
                  className={cn(
                    'rounded-md border px-1.5 py-0.5 text-[10px] font-medium',
                    isSelected
                      ? 'border-primary/30 bg-primary/10 text-primary'
                      : 'border-border bg-muted/60 text-muted-foreground',
                  )}
                >
                  {chip}
                </span>
              ))}
            </div>
          </button>
        );
      })}
    </div>
  );
}
