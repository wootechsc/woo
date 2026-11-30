'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  DollarSign,
  Globe,
  Layers,
  Loader2,
  Plus,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import {
  DEFAULT_SETTINGS,
  type AppointmentStatus,
  type SchedulingAppointment,
  type SchedulingAvailabilitySlot,
  type SchedulingBookingPageConfig,
  type SchedulingDraftPayload,
  type SchedulingResourceItem,
  type SchedulingServiceItem,
  type SchedulingSettings,
  type SchedulingStaffItem,
} from '@/lib/scheduling/types';
import { CalendarBoard } from '@/components/scheduling/calendar-board';
import { AppointmentModal } from '@/components/scheduling/appointment-modal';
import { AiNicheArchitect } from '@/components/scheduling/ai-niche-architect';
import { CatalogManager } from '@/components/scheduling/catalog-manager';
import { RulesAndHours } from '@/components/scheduling/rules-and-hours';
import { BookingPageSettings } from '@/components/scheduling/booking-page-settings';

type AgendaTab = 'calendar' | 'ai_niches' | 'catalog' | 'rules' | 'public_page';

interface Kpis {
  total: number;
  confirmed: number;
  completed: number;
  cancelledOrNoShow: number;
  estimatedRevenue: number;
}

export default function AgendaPage() {
  const [tab, setTab] = useState<AgendaTab>('calendar');
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [savingConfig, setSavingConfig] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  // Configuration state
  const [settings, setSettings] = useState<SchedulingSettings>(DEFAULT_SETTINGS);
  const [services, setServices] = useState<SchedulingServiceItem[]>([]);
  const [staff, setStaff] = useState<SchedulingStaffItem[]>([]);
  const [resources, setResources] = useState<SchedulingResourceItem[]>([]);
  const [availability, setAvailability] = useState<SchedulingAvailabilitySlot[]>([]);
  const [bookingPage, setBookingPage] =
    useState<SchedulingBookingPageConfig | null>(null);

  // Appointments state
  const [anchorDate, setAnchorDate] = useState<Date>(() => new Date());
  const [appointments, setAppointments] = useState<SchedulingAppointment[]>([]);
  const [kpis, setKpis] = useState<Kpis>({
    total: 0,
    confirmed: 0,
    completed: 0,
    cancelledOrNoShow: 0,
    estimatedRevenue: 0,
  });

  // Appointment modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingAppt, setEditingAppt] = useState<SchedulingAppointment | null>(
    null
  );
  const [modalPreset, setModalPreset] = useState<{
    date?: string;
    time?: string;
    staffId?: string;
    resourceId?: string;
  }>({});

  function showToast(type: 'ok' | 'err', text: string) {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4000);
  }

  const loadConfig = useCallback(async () => {
    setLoadingConfig(true);
    try {
      const res = await fetch('/api/scheduling/config');
      const data = await res.json();
      if (!data.error) {
        setSettings(data.settings ?? DEFAULT_SETTINGS);
        setServices(data.services ?? []);
        setStaff(data.staff ?? []);
        setResources(data.resources ?? []);
        setAvailability(data.availability ?? []);
        setBookingPage(data.bookingPage ?? null);
        // If brand new account without services, guide directly to AI & Niches
        if (!data.services?.length) {
          setTab('ai_niches');
        }
      }
    } finally {
      setLoadingConfig(false);
    }
  }, []);

  const loadAppointments = useCallback(async (baseDate: Date) => {
    // Load wide window around anchorDate (prev month .. next month) so day/week/month views are instant
    const from = new Date(baseDate.getFullYear(), baseDate.getMonth() - 1, 1);
    const to = new Date(
      baseDate.getFullYear(),
      baseDate.getMonth() + 2,
      0,
      23,
      59,
      59
    );
    const params = new URLSearchParams({
      from: from.toISOString(),
      to: to.toISOString(),
    });
    const res = await fetch(`/api/scheduling/appointments?${params.toString()}`);
    const data = await res.json();
    if (!data.error) {
      setAppointments(data.appointments ?? []);
      if (data.kpis) setKpis(data.kpis);
    }
  }, []);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  useEffect(() => {
    loadAppointments(anchorDate);
  }, [anchorDate, loadAppointments]);

  async function saveConfigPayload(payload: {
    settings: SchedulingSettings;
    services: SchedulingServiceItem[];
    staff: SchedulingStaffItem[];
    resources: SchedulingResourceItem[];
    availability: SchedulingAvailabilitySlot[];
  }) {
    setSavingConfig(true);
    try {
      const res = await fetch('/api/scheduling/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('err', data.error || 'Erro ao salvar agenda.');
        return false;
      }
      setDirty(false);
      await loadConfig();
      showToast('ok', 'Configuração da agenda salva com sucesso!');
      return true;
    } catch {
      showToast('err', 'Erro de conexão ao salvar agenda.');
      return false;
    } finally {
      setSavingConfig(false);
    }
  }

  async function handleApplyDraft(
    draft: SchedulingDraftPayload,
    saveImmediately: boolean
  ) {
    setSettings(draft.settings);
    setServices(draft.services);
    setStaff(draft.staff);
    setResources(draft.resources);
    setAvailability(draft.availability);

    if (saveImmediately) {
      const ok = await saveConfigPayload({
        settings: draft.settings,
        services: draft.services,
        staff: draft.staff,
        resources: draft.resources,
        availability: draft.availability,
      });
      if (ok) setTab('calendar');
    } else {
      setDirty(true);
      setTab('catalog');
      showToast(
        'ok',
        'Rascunho carregado! Revise serviços, equipe e horários e clique em Salvar.'
      );
    }
  }

  async function handleStatusChange(id: string, status: AppointmentStatus) {
    const res = await fetch('/api/scheduling/appointments', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status }),
    });
    if (res.ok) {
      await loadAppointments(anchorDate);
      showToast('ok', 'Status atualizado.');
    }
  }

  async function handleDeleteAppointment(id: string) {
    const res = await fetch(`/api/scheduling/appointments?id=${id}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      await loadAppointments(anchorDate);
      showToast('ok', 'Agendamento removido.');
    }
  }

  const term = settings.terminology;

  return (
    <main className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
      {/* HEADER */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <CalendarDays className="text-primary h-6 w-6" />
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              Agenda Profissional
            </h1>
            <span className="bg-primary/10 text-primary rounded-full px-2.5 py-0.5 text-xs font-semibold">
              {settings.niche_label}
            </span>
          </div>
          <p className="text-muted-foreground mt-1 text-sm">
            Operação completa multi-nicho com calendário por {term.staffLabel.toLowerCase()} e{' '}
            {term.resourceLabel.toLowerCase()}, IA arquiteta e agendamento online.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {dirty && (
            <button
              type="button"
              disabled={savingConfig}
              onClick={() =>
                saveConfigPayload({
                  settings,
                  services,
                  staff,
                  resources,
                  availability,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
            >
              {savingConfig ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Check className="h-4 w-4" />
              )}
              Salvar alterações
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setEditingAppt(null);
              setModalPreset({});
              setModalOpen(true);
            }}
            className="bg-primary text-primary-foreground inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium shadow-xs hover:opacity-95"
          >
            <Plus className="h-4 w-4" /> Novo {term.appointmentLabel}
          </button>
        </div>
      </div>

      {/* TOAST */}
      {toast && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            toast.type === 'ok'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* KPI STRIP */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="bg-card flex items-center justify-between rounded-2xl border p-4">
          <div>
            <p className="text-muted-foreground text-xs font-medium">
              {term.appointmentLabel}s no período
            </p>
            <p className="mt-1 text-2xl font-bold">{kpis.total}</p>
          </div>
          <CalendarDays className="text-primary/70 h-7 w-7" />
        </div>
        <div className="bg-card flex items-center justify-between rounded-2xl border p-4">
          <div>
            <p className="text-muted-foreground text-xs font-medium">
              Agendados / Confirmados
            </p>
            <p className="mt-1 text-2xl font-bold text-emerald-600">
              {kpis.confirmed}
            </p>
          </div>
          <CheckCircle2 className="h-7 w-7 text-emerald-500/70" />
        </div>
        <div className="bg-card flex items-center justify-between rounded-2xl border p-4">
          <div>
            <p className="text-muted-foreground text-xs font-medium">
              Concluídos
            </p>
            <p className="mt-1 text-2xl font-bold text-indigo-600">
              {kpis.completed}
            </p>
          </div>
          <Clock className="h-7 w-7 text-indigo-500/70" />
        </div>
        <div className="bg-card flex items-center justify-between rounded-2xl border p-4">
          <div>
            <p className="text-muted-foreground text-xs font-medium">
              Receita prevista
            </p>
            <p className="mt-1 text-2xl font-bold">
              R$ {kpis.estimatedRevenue.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
            </p>
          </div>
          <DollarSign className="h-7 w-7 text-amber-500/70" />
        </div>
      </div>

      {/* NAVIGATION TABS */}
      <div className="bg-muted/50 flex flex-wrap gap-1 rounded-2xl border p-1.5">
        {(
          [
            ['calendar', 'Calendário', CalendarDays],
            ['ai_niches', 'Criar com IA & 12 Nichos', Sparkles],
            ['catalog', 'Serviços, Equipe & Recursos', Layers],
            ['rules', 'Horários, Campos & Regras', SlidersHorizontal],
            ['public_page', 'Link Público', Globe],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition sm:text-sm ${
              tab === key
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {loadingConfig ? (
        <div className="text-muted-foreground flex items-center justify-center gap-2 py-20 text-sm">
          <Loader2 className="h-5 w-5 animate-spin" /> Carregando agenda profissional…
        </div>
      ) : (
        <>
          {tab === 'calendar' && (
            <CalendarBoard
              appointments={appointments}
              settings={settings}
              services={services}
              staff={staff}
              resources={resources}
              anchorDate={anchorDate}
              onChangeAnchorDate={setAnchorDate}
              onOpenNew={(preset) => {
                setEditingAppt(null);
                setModalPreset(preset || {});
                setModalOpen(true);
              }}
              onEdit={(appt) => {
                setEditingAppt(appt);
                setModalOpen(true);
              }}
              onStatusChange={handleStatusChange}
              onDelete={handleDeleteAppointment}
            />
          )}

          {tab === 'ai_niches' && (
            <AiNicheArchitect
              activeNicheKey={settings.niche_key}
              onApplyDraft={handleApplyDraft}
            />
          )}

          {tab === 'catalog' && (
            <div className="space-y-4">
              <CatalogManager
                settings={settings}
                services={services}
                staff={staff}
                resources={resources}
                onChangeServices={(next) => {
                  setServices(next);
                  setDirty(true);
                }}
                onChangeStaff={(next) => {
                  setStaff(next);
                  setDirty(true);
                }}
                onChangeResources={(next) => {
                  setResources(next);
                  setDirty(true);
                }}
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={savingConfig}
                  onClick={() =>
                    saveConfigPayload({
                      settings,
                      services,
                      staff,
                      resources,
                      availability,
                    })
                  }
                  className="bg-foreground text-background inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-medium disabled:opacity-50"
                >
                  {savingConfig ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Check className="h-4 w-4" />
                  )}
                  Salvar catálogo e equipe
                </button>
              </div>
            </div>
          )}

          {tab === 'rules' && (
            <div className="space-y-4">
              <RulesAndHours
                settings={settings}
                availability={availability}
                onChangeSettings={(next) => {
                  setSettings(next);
                  setDirty(true);
                }}
                onChangeAvailability={(next) => {
                  setAvailability(next);
                  setDirty(true);
                }}
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={savingConfig}
                  onClick={() =>
                    saveConfigPayload({
                      settings,
                      services,
                      staff,
                      resources,
                      availability,
                    })
                  }
                  className="bg-foreground text-background inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-medium disabled:opacity-50"
                >
                  {savingConfig ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Check className="h-4 w-4" />
                  )}
                  Salvar horários e regras
                </button>
              </div>
            </div>
          )}

          {tab === 'public_page' && (
            <BookingPageSettings
              initialPage={bookingPage}
              nicheLabel={settings.niche_label}
              onUpdated={setBookingPage}
            />
          )}
        </>
      )}

      <AppointmentModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSaved={() => {
          loadAppointments(anchorDate);
          showToast('ok', `${term.appointmentLabel} salvo com sucesso!`);
        }}
        settings={settings}
        services={services}
        staff={staff}
        resources={resources}
        initialDate={modalPreset.date}
        initialTime={modalPreset.time}
        initialStaffId={modalPreset.staffId}
        initialResourceId={modalPreset.resourceId}
        editing={editingAppt}
      />
    </main>
  );
}
