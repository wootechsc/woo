'use client';

import { useMemo, useState } from 'react';
import {
  Bot,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Columns3,
  Globe,
  List,
  MessageCircle,
  Play,
  Plus,
  Trash2,
  User,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AppointmentStatus,
  SchedulingAppointment,
  SchedulingResourceItem,
  SchedulingServiceItem,
  SchedulingSettings,
  SchedulingStaffItem,
} from '@/lib/scheduling/types';

type CalendarViewMode = 'day' | 'week' | 'month' | 'list';

interface CalendarBoardProps {
  appointments: SchedulingAppointment[];
  settings: SchedulingSettings;
  services: SchedulingServiceItem[];
  staff: SchedulingStaffItem[];
  resources: SchedulingResourceItem[];
  anchorDate: Date;
  onChangeAnchorDate: (date: Date) => void;
  onOpenNew: (preset?: {
    date?: string;
    time?: string;
    staffId?: string;
    resourceId?: string;
  }) => void;
  onEdit: (appointment: SchedulingAppointment) => void;
  onStatusChange: (id: string, status: AppointmentStatus) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const STATUS_META: Record<
  AppointmentStatus,
  { label: string; badgeClass: string }
> = {
  scheduled: {
    label: 'Agendado',
    badgeClass: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
  },
  confirmed: {
    label: 'Confirmado',
    badgeClass:
      'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  },
  in_progress: {
    label: 'Em atendimento',
    badgeClass:
      'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  },
  completed: {
    label: 'Concluído',
    badgeClass:
      'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30',
  },
  no_show: {
    label: 'Falta',
    badgeClass:
      'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
  },
  cancelled: {
    label: 'Cancelado',
    badgeClass:
      'bg-zinc-500/15 text-zinc-600 dark:text-zinc-400 border-zinc-500/30 line-through',
  },
};

const HOURS = Array.from({ length: 14 }, (_, i) => i + 7); // 07:00 .. 20:00

function dateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(
    d.getMinutes()
  ).padStart(2, '0')}`;
}

function getWeekDays(anchor: Date): Date[] {
  const start = new Date(anchor);
  const diff = start.getDay(); // 0 = Sun
  start.setDate(start.getDate() - diff);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return d;
  });
}

function getMonthGrid(anchor: Date): Date[] {
  const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const startOffset = first.getDay();
  const start = new Date(first);
  start.setDate(first.getDate() - startOffset);
  return Array.from({ length: 42 }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return d;
  });
}

export function CalendarBoard({
  appointments,
  settings,
  staff,
  resources,
  anchorDate,
  onChangeAnchorDate,
  onOpenNew,
  onEdit,
  onStatusChange,
  onDelete,
}: CalendarBoardProps) {
  const [view, setView] = useState<CalendarViewMode>('day');
  const [dayGroupBy, setDayGroupBy] = useState<'staff' | 'resource'>('staff');
  const [filterStaff, setFilterStaff] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [selected, setSelected] = useState<SchedulingAppointment | null>(null);

  const term = settings.terminology;

  const filtered = useMemo(() => {
    return appointments.filter((a) => {
      if (filterStaff !== 'all' && a.staff_id !== filterStaff) return false;
      if (filterStatus !== 'all' && a.status !== filterStatus) return false;
      return true;
    });
  }, [appointments, filterStaff, filterStatus]);

  function shiftDate(direction: -1 | 1) {
    const next = new Date(anchorDate);
    if (view === 'day') next.setDate(next.getDate() + direction);
    else if (view === 'week') next.setDate(next.getDate() + direction * 7);
    else if (view === 'month') next.setMonth(next.getMonth() + direction);
    else next.setDate(next.getDate() + direction * 7);
    onChangeAnchorDate(next);
  }

  const currentKey = dateKey(anchorDate);
  const dayAppointments = useMemo(
    () =>
      filtered.filter(
        (a) => dateKey(new Date(a.scheduled_start)) === currentKey
      ),
    [filtered, currentKey]
  );

  const dayColumns = useMemo(() => {
    if (dayGroupBy === 'resource' && resources.length > 0) {
      return [
        ...resources.map((r) => ({
          id: r.id || r.name,
          label: r.name,
          sub: r.resource_type,
          color: r.color || '#6366f1',
          kind: 'resource' as const,
        })),
        {
          id: '__unassigned__',
          label: `Sem ${term.resourceLabel}`,
          sub: 'Geral',
          color: '#64748b',
          kind: 'resource' as const,
        },
      ];
    }
    if (staff.length > 0) {
      return [
        ...staff.map((st) => ({
          id: st.id || st.name,
          label: st.name,
          sub: st.specialty || st.role || term.staffLabel,
          color: st.color || '#10b981',
          kind: 'staff' as const,
        })),
        {
          id: '__unassigned__',
          label: 'Sem atribuição',
          sub: 'Fila geral',
          color: '#64748b',
          kind: 'staff' as const,
        },
      ];
    }
    return [
      {
        id: '__all__',
        label: 'Agenda Geral',
        sub: settings.niche_label,
        color: '#2563eb',
        kind: 'staff' as const,
      },
    ];
  }, [dayGroupBy, resources, staff, term, settings.niche_label]);

  const weekDays = useMemo(() => getWeekDays(anchorDate), [anchorDate]);
  const monthDays = useMemo(() => getMonthGrid(anchorDate), [anchorDate]);

  const headerLabel = useMemo(() => {
    if (view === 'day') {
      return anchorDate.toLocaleDateString('pt-BR', {
        weekday: 'long',
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      });
    }
    if (view === 'week') {
      const first = weekDays[0];
      const last = weekDays[6];
      return `${first.toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: 'short',
      })} – ${last.toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })}`;
    }
    return anchorDate.toLocaleDateString('pt-BR', {
      month: 'long',
      year: 'numeric',
    });
  }, [anchorDate, view, weekDays]);

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="bg-card flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => shiftDate(-1)}
            className="hover:bg-muted rounded-lg border p-2"
            title="Anterior"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onChangeAnchorDate(new Date())}
            className="hover:bg-muted rounded-lg border px-3 py-1.5 text-xs font-medium"
          >
            Hoje
          </button>
          <button
            type="button"
            onClick={() => shiftDate(1)}
            className="hover:bg-muted rounded-lg border p-2"
            title="Próximo"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <h2 className="ml-2 text-sm font-semibold capitalize sm:text-base">
            {headerLabel}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {view === 'day' && resources.length > 0 && (
            <div className="bg-muted flex rounded-lg p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setDayGroupBy('staff')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium ${
                  dayGroupBy === 'staff'
                    ? 'bg-background shadow-xs'
                    : 'text-muted-foreground'
                }`}
              >
                <User className="h-3.5 w-3.5" /> {term.staffLabel}
              </button>
              <button
                type="button"
                onClick={() => setDayGroupBy('resource')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium ${
                  dayGroupBy === 'resource'
                    ? 'bg-background shadow-xs'
                    : 'text-muted-foreground'
                }`}
              >
                <Wrench className="h-3.5 w-3.5" /> {term.resourceLabel}
              </button>
            </div>
          )}

          <select
            value={filterStaff}
            onChange={(e) => setFilterStaff(e.target.value)}
            className="bg-background rounded-lg border px-2.5 py-1.5 text-xs"
          >
            <option value="all">Todos ({term.staffLabel})</option>
            {staff.map((st) => (
              <option key={st.id || st.name} value={st.id || ''}>
                {st.name}
              </option>
            ))}
          </select>

          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="bg-background rounded-lg border px-2.5 py-1.5 text-xs"
          >
            <option value="all">Todos os status</option>
            {Object.entries(STATUS_META).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>

          <div className="bg-muted flex rounded-lg p-0.5 text-xs">
            {(
              [
                ['day', 'Dia', Columns3],
                ['week', 'Semana', CalendarIcon],
                ['month', 'Mês', CalendarIcon],
                ['list', 'Lista', List],
              ] as const
            ).map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                onClick={() => setView(key)}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium ${
                  view === key
                    ? 'bg-background shadow-xs'
                    : 'text-muted-foreground'
                }`}
              >
                <Icon className="h-3.5 w-3.5" /> {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* DAY VIEW — Columns per Staff or Resource (Clinic Doctors / Mechanic Boxes) */}
      {view === 'day' && (
        <div className="bg-card overflow-x-auto rounded-2xl border">
          <div className="min-w-[720px]">
            <div
              className="grid border-b"
              style={{
                gridTemplateColumns: `72px repeat(${dayColumns.length}, minmax(180px, 1fr))`,
              }}
            >
              <div className="text-muted-foreground flex items-center justify-center border-r p-3 text-xs font-medium">
                Hora
              </div>
              {dayColumns.map((col) => (
                <div key={col.id} className="border-r p-3 last:border-r-0">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: col.color }}
                    />
                    <span className="truncate text-sm font-semibold">
                      {col.label}
                    </span>
                  </div>
                  <p className="text-muted-foreground truncate text-xs">
                    {col.sub}
                  </p>
                </div>
              ))}
            </div>

            {HOURS.map((hour) => {
              const hourLabel = `${String(hour).padStart(2, '0')}:00`;
              return (
                <div
                  key={hour}
                  className="grid border-b last:border-b-0"
                  style={{
                    gridTemplateColumns: `72px repeat(${dayColumns.length}, minmax(180px, 1fr))`,
                  }}
                >
                  <div className="text-muted-foreground border-r px-2 py-3 text-center text-xs font-medium">
                    {hourLabel}
                  </div>
                  {dayColumns.map((col) => {
                    const cellItems = dayAppointments.filter((a) => {
                      const h = new Date(a.scheduled_start).getHours();
                      if (h !== hour) return false;
                      if (col.id === '__all__') return true;
                      if (col.kind === 'resource') {
                        return col.id === '__unassigned__'
                          ? !a.resource_id
                          : a.resource_id === col.id;
                      }
                      return col.id === '__unassigned__'
                        ? !a.staff_id
                        : a.staff_id === col.id;
                    });

                    return (
                      <div
                        key={col.id}
                        className="group hover:bg-muted/30 relative min-h-[68px] border-r p-1.5 transition last:border-r-0"
                      >
                        {cellItems.map((appt) => {
                          const color =
                            appt.scheduling_services?.color ||
                            appt.scheduling_staff?.color ||
                            '#2563eb';
                          const statusMeta =
                            STATUS_META[appt.status] || STATUS_META.scheduled;
                          const customPreview = appt.custom_data
                            ? Object.values(appt.custom_data)
                                .filter((v) => v && String(v).trim())
                                .slice(0, 2)
                                .join(' · ')
                            : '';

                          return (
                            <button
                              key={appt.id}
                              type="button"
                              onClick={() => setSelected(appt)}
                              className="bg-background mb-1 block w-full rounded-lg border p-2 text-left shadow-xs transition hover:shadow-md"
                              style={{ borderLeftWidth: 4, borderLeftColor: color }}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="truncate text-xs font-semibold">
                                  {appt.client_name ||
                                    appt.contacts?.name ||
                                    appt.title}
                                </span>
                                <span className="text-muted-foreground shrink-0 text-[10px]">
                                  {formatTime(appt.scheduled_start)}
                                </span>
                              </div>
                              <p className="text-muted-foreground truncate text-[11px]">
                                {appt.scheduling_services?.name || appt.title}
                              </p>
                              {customPreview && (
                                <p className="text-primary/80 mt-0.5 truncate text-[10px] font-medium">
                                  {customPreview}
                                </p>
                              )}
                              <div className="mt-1 flex items-center justify-between gap-1">
                                <span
                                  className={`rounded-full border px-1.5 py-0.5 text-[10px] font-medium ${statusMeta.badgeClass}`}
                                >
                                  {statusMeta.label}
                                </span>
                                {appt.source === 'ai_agent' && (
                                  <span
                                    title="Agendado pela IA"
                                    className="text-primary inline-flex items-center gap-0.5 text-[10px] font-medium"
                                  >
                                    <Bot className="h-3 w-3" /> IA
                                  </span>
                                )}
                                {appt.source === 'public_booking' && (
                                  <span
                                    title="Link Público"
                                    className="text-muted-foreground inline-flex items-center gap-0.5 text-[10px]"
                                  >
                                    <Globe className="h-3 w-3" /> Web
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })}

                        <button
                          type="button"
                          onClick={() =>
                            onOpenNew({
                              date: currentKey,
                              time: hourLabel,
                              staffId:
                                col.kind === 'staff' &&
                                !col.id.startsWith('__')
                                  ? col.id
                                  : undefined,
                              resourceId:
                                col.kind === 'resource' &&
                                !col.id.startsWith('__')
                                  ? col.id
                                  : undefined,
                            })
                          }
                          className="text-muted-foreground hover:text-primary hidden w-full items-center justify-center gap-1 rounded-md py-1 text-[11px] group-hover:flex"
                        >
                          <Plus className="h-3 w-3" /> Agendar {hourLabel}
                        </button>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* WEEK VIEW */}
      {view === 'week' && (
        <div className="bg-card grid grid-cols-1 gap-3 rounded-2xl border p-4 md:grid-cols-7">
          {weekDays.map((day) => {
            const key = dateKey(day);
            const isToday = key === dateKey(new Date());
            const items = filtered.filter(
              (a) => dateKey(new Date(a.scheduled_start)) === key
            );
            return (
              <div
                key={key}
                className={`flex min-h-[280px] flex-col rounded-xl border p-2.5 ${
                  isToday ? 'border-primary bg-primary/5' : 'bg-background'
                }`}
              >
                <div className="mb-2 flex items-center justify-between border-b pb-2">
                  <div>
                    <p className="text-muted-foreground text-[11px] uppercase">
                      {day.toLocaleDateString('pt-BR', { weekday: 'short' })}
                    </p>
                    <p className="text-base font-bold">{day.getDate()}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenNew({ date: key, time: '09:00' })}
                    className="hover:bg-muted rounded-md p-1"
                    title="Novo agendamento neste dia"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="flex-1 space-y-1.5">
                  {items.map((appt) => (
                    <button
                      key={appt.id}
                      type="button"
                      onClick={() => setSelected(appt)}
                      className="bg-card hover:bg-muted/60 block w-full rounded-lg border p-2 text-left text-xs transition"
                      style={{
                        borderLeftWidth: 3,
                        borderLeftColor:
                          appt.scheduling_services?.color || '#2563eb',
                      }}
                    >
                      <div className="font-semibold">
                        {formatTime(appt.scheduled_start)} ·{' '}
                        {appt.client_name || appt.contacts?.name || appt.title}
                      </div>
                      <p className="text-muted-foreground truncate text-[11px]">
                        {appt.scheduling_services?.name || appt.title}
                      </p>
                    </button>
                  ))}
                  {items.length === 0 && (
                    <p className="text-muted-foreground py-6 text-center text-[11px]">
                      Livre
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* MONTH VIEW */}
      {view === 'month' && (
        <div className="bg-card overflow-hidden rounded-2xl border">
          <div className="grid grid-cols-7 border-b text-center text-xs font-semibold">
            {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((d) => (
              <div key={d} className="text-muted-foreground py-2.5">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {monthDays.map((day) => {
              const key = dateKey(day);
              const inMonth = day.getMonth() === anchorDate.getMonth();
              const isToday = key === dateKey(new Date());
              const items = filtered.filter(
                (a) => dateKey(new Date(a.scheduled_start)) === key
              );
              return (
                <div
                  key={key}
                  className={`min-h-[104px] border-r border-b p-1.5 ${
                    inMonth ? 'bg-background' : 'bg-muted/25 text-muted-foreground'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium ${
                        isToday ? 'bg-primary text-primary-foreground' : ''
                      }`}
                    >
                      {day.getDate()}
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenNew({ date: key, time: '09:00' })}
                      className="text-muted-foreground hover:text-primary p-0.5"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                  <div className="mt-1 space-y-1">
                    {items.slice(0, 3).map((appt) => (
                      <button
                        key={appt.id}
                        type="button"
                        onClick={() => setSelected(appt)}
                        className="bg-muted/60 hover:bg-muted block w-full truncate rounded px-1.5 py-0.5 text-left text-[10px] font-medium"
                        style={{
                          borderLeft: `3px solid ${
                            appt.scheduling_services?.color || '#2563eb'
                          }`,
                        }}
                      >
                        {formatTime(appt.scheduled_start)}{' '}
                        {appt.client_name || appt.contacts?.name || appt.title}
                      </button>
                    ))}
                    {items.length > 3 && (
                      <p className="text-muted-foreground px-1 text-[10px]">
                        +{items.length - 3} mais
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* LIST VIEW */}
      {view === 'list' && (
        <div className="bg-card overflow-x-auto rounded-2xl border">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/40 border-b text-xs uppercase">
              <tr>
                <th className="px-4 py-3">Data / Hora</th>
                <th className="px-4 py-3">{term.clientLabel}</th>
                <th className="px-4 py-3">{term.serviceLabel}</th>
                <th className="px-4 py-3">{term.staffLabel} / {term.resourceLabel}</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Valor</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filtered.map((appt) => {
                const statusMeta =
                  STATUS_META[appt.status] || STATUS_META.scheduled;
                return (
                  <tr
                    key={appt.id}
                    onClick={() => setSelected(appt)}
                    className="hover:bg-muted/30 cursor-pointer"
                  >
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-medium">
                        {new Date(appt.scheduled_start).toLocaleDateString('pt-BR')}
                      </div>
                      <div className="text-muted-foreground text-xs">
                        {formatTime(appt.scheduled_start)} –{' '}
                        {formatTime(appt.scheduled_end)}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">
                        {appt.client_name || appt.contacts?.name || '—'}
                      </div>
                      <div className="text-muted-foreground text-xs">
                        {appt.client_phone || appt.contacts?.phone || ''}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">
                        {appt.scheduling_services?.name || appt.title}
                      </div>
                      {appt.custom_data &&
                        Object.keys(appt.custom_data).length > 0 && (
                          <div className="text-primary/80 text-xs">
                            {Object.entries(appt.custom_data)
                              .filter(([, v]) => v)
                              .slice(0, 2)
                              .map(([k, v]) => `${k}: ${v}`)
                              .join(' · ')}
                          </div>
                        )}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div>{appt.scheduling_staff?.name || '—'}</div>
                      {appt.scheduling_resources?.name && (
                        <div className="text-muted-foreground">
                          {appt.scheduling_resources.name}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-xs font-medium ${statusMeta.badgeClass}`}
                      >
                        {statusMeta.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-medium">
                      {appt.price != null
                        ? `R$ ${Number(appt.price).toFixed(2)}`
                        : '—'}
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className="text-muted-foreground px-4 py-10 text-center"
                  >
                    Nenhum agendamento encontrado neste período.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* DETAIL MODAL */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="bg-background w-full max-w-lg rounded-2xl border p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span
                  className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                    (STATUS_META[selected.status] || STATUS_META.scheduled)
                      .badgeClass
                  }`}
                >
                  {(STATUS_META[selected.status] || STATUS_META.scheduled).label}
                </span>
                <h3 className="mt-2 text-lg font-semibold">{selected.title}</h3>
                <p className="text-muted-foreground mt-0.5 flex items-center gap-1.5 text-sm">
                  <Clock className="h-4 w-4" />
                  {new Date(selected.scheduled_start).toLocaleDateString('pt-BR')}{' '}
                  · {formatTime(selected.scheduled_start)} –{' '}
                  {formatTime(selected.scheduled_end)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="hover:bg-muted rounded-lg p-1.5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2 rounded-xl border p-4 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">{term.clientLabel}:</span>
                <span className="font-medium">
                  {selected.client_name || selected.contacts?.name || '—'}
                </span>
              </div>
              {(selected.client_phone || selected.contacts?.phone) && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">WhatsApp:</span>
                  <a
                    href={`https://wa.me/${String(
                      selected.client_phone || selected.contacts?.phone
                    ).replace(/\D/g, '')}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-emerald-600 hover:underline"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    {selected.client_phone || selected.contacts?.phone}
                  </a>
                </div>
              )}
              {selected.scheduling_staff?.name && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{term.staffLabel}:</span>
                  <span className="font-medium">
                    {selected.scheduling_staff.name}
                  </span>
                </div>
              )}
              {selected.scheduling_resources?.name && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">
                    {term.resourceLabel}:
                  </span>
                  <span className="font-medium">
                    {selected.scheduling_resources.name}
                  </span>
                </div>
              )}
              {selected.price != null && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Valor:</span>
                  <span className="font-semibold">
                    R$ {Number(selected.price).toFixed(2)}
                  </span>
                </div>
              )}
            </div>

            {selected.custom_data &&
              Object.keys(selected.custom_data).length > 0 && (
                <div className="bg-muted/40 mt-3 rounded-xl border p-3.5">
                  <p className="mb-2 text-xs font-semibold uppercase">
                    Dados de {settings.niche_label}
                  </p>
                  <div className="grid gap-1.5 text-sm">
                    {Object.entries(selected.custom_data)
                      .filter(([, v]) => v !== '' && v != null)
                      .map(([k, v]) => {
                        const fieldDef = settings.custom_fields.find(
                          (f) => f.key === k
                        );
                        return (
                          <div key={k} className="flex justify-between gap-2">
                            <span className="text-muted-foreground">
                              {fieldDef?.label || k}:
                            </span>
                            <span className="text-right font-medium">
                              {String(v)}
                            </span>
                          </div>
                        );
                      })}
                  </div>
                </div>
              )}

            {selected.notes && (
              <p className="text-muted-foreground mt-3 rounded-lg border p-3 text-xs">
                {selected.notes}
              </p>
            )}

            {/* Quick status workflow buttons */}
            <div className="mt-5 flex flex-wrap gap-2">
              {selected.status !== 'confirmed' && (
                <button
                  type="button"
                  onClick={async () => {
                    await onStatusChange(selected.id, 'confirmed');
                    setSelected(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" /> Confirmar
                </button>
              )}
              {selected.status !== 'in_progress' && (
                <button
                  type="button"
                  onClick={async () => {
                    await onStatusChange(selected.id, 'in_progress');
                    setSelected(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-700"
                >
                  <Play className="h-3.5 w-3.5" /> Iniciar
                </button>
              )}
              {selected.status !== 'completed' && (
                <button
                  type="button"
                  onClick={async () => {
                    await onStatusChange(selected.id, 'completed');
                    setSelected(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" /> Concluir
                </button>
              )}
              {selected.status !== 'no_show' && (
                <button
                  type="button"
                  onClick={async () => {
                    await onStatusChange(selected.id, 'no_show');
                    setSelected(null);
                  }}
                  className="hover:bg-muted inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-medium"
                >
                  <XCircle className="h-3.5 w-3.5 text-rose-500" /> Falta
                </button>
              )}
              {selected.status !== 'cancelled' && (
                <button
                  type="button"
                  onClick={async () => {
                    await onStatusChange(selected.id, 'cancelled');
                    setSelected(null);
                  }}
                  className="hover:bg-muted inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-medium"
                >
                  Cancelar
                </button>
              )}
            </div>

            <div className="mt-4 flex items-center justify-between border-t pt-4">
              <button
                type="button"
                onClick={async () => {
                  await onDelete(selected.id);
                  setSelected(null);
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:underline"
              >
                <Trash2 className="h-3.5 w-3.5" /> Excluir
              </button>
              <button
                type="button"
                onClick={() => {
                  const item = selected;
                  setSelected(null);
                  onEdit(item);
                }}
                className="bg-primary text-primary-foreground rounded-xl px-4 py-2 text-xs font-medium"
              >
                Editar / Reagendar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
