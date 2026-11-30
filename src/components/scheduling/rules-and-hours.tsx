'use client';

import { Clock, Copy, Plus, SlidersHorizontal, Tag, Trash2 } from 'lucide-react';
import type {
  SchedulingAvailabilitySlot,
  SchedulingCustomField,
  SchedulingSettings,
} from '@/lib/scheduling/types';

interface RulesAndHoursProps {
  settings: SchedulingSettings;
  availability: SchedulingAvailabilitySlot[];
  onChangeSettings: (next: SchedulingSettings) => void;
  onChangeAvailability: (next: SchedulingAvailabilitySlot[]) => void;
}

const WEEKDAYS = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
];

export function RulesAndHours({
  settings,
  availability,
  onChangeSettings,
  onChangeAvailability,
}: RulesAndHoursProps) {
  function addShift(weekday: number) {
    onChangeAvailability([
      ...availability,
      {
        weekday,
        start_time: '08:00',
        end_time: '18:00',
        timezone: settings.booking_rules.timezone || 'America/Sao_Paulo',
        is_active: true,
      },
    ]);
  }

  function updateShift(
    index: number,
    patch: Partial<SchedulingAvailabilitySlot>
  ) {
    onChangeAvailability(
      availability.map((a, i) => (i === index ? { ...a, ...patch } : a))
    );
  }

  function removeShift(index: number) {
    onChangeAvailability(availability.filter((_, i) => i !== index));
  }

  function copyMondayToWeekdays() {
    const mondayShifts = availability.filter((a) => Number(a.weekday) === 1);
    if (!mondayShifts.length) return;
    const preserved = availability.filter(
      (a) => ![2, 3, 4, 5].includes(Number(a.weekday))
    );
    const copied = [2, 3, 4, 5].flatMap((wd) =>
      mondayShifts.map((m) => ({
        weekday: wd,
        start_time: m.start_time,
        end_time: m.end_time,
        timezone: m.timezone || 'America/Sao_Paulo',
        is_active: true,
      }))
    );
    onChangeAvailability([...preserved, ...copied]);
  }

  function addCustomField() {
    const nextField: SchedulingCustomField = {
      key: `campo_${settings.custom_fields.length + 1}`,
      label: 'Novo campo',
      type: 'text',
      required: false,
      placeholder: '',
    };
    onChangeSettings({
      ...settings,
      custom_fields: [...settings.custom_fields, nextField],
    });
  }

  function updateCustomField(
    index: number,
    patch: Partial<SchedulingCustomField>
  ) {
    onChangeSettings({
      ...settings,
      custom_fields: settings.custom_fields.map((f, i) =>
        i === index ? { ...f, ...patch } : f
      ),
    });
  }

  function removeCustomField(index: number) {
    onChangeSettings({
      ...settings,
      custom_fields: settings.custom_fields.filter((_, i) => i !== index),
    });
  }

  return (
    <div className="space-y-6">
      {/* WEEKLY SHIFTS */}
      <section className="bg-card rounded-2xl border p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
          <div className="flex items-center gap-2">
            <Clock className="text-primary h-5 w-5" />
            <div>
              <h3 className="font-semibold">Turnos e Horários de Atendimento</h3>
              <p className="text-muted-foreground text-xs">
                Adicione múltiplos turnos no mesmo dia para configurar intervalo de almoço (ex.: 08:00–12:00 e 13:30–18:00).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={copyMondayToWeekdays}
            className="hover:bg-muted inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium"
          >
            <Copy className="h-3.5 w-3.5" /> Copiar Segunda para Ter–Sex
          </button>
        </div>

        <div className="mt-4 space-y-2.5">
          {WEEKDAYS.map((dayName, wd) => {
            const shifts = availability
              .map((slot, idx) => ({ slot, idx }))
              .filter(({ slot }) => Number(slot.weekday) === wd);

            return (
              <div
                key={wd}
                className="bg-background flex flex-col gap-2 rounded-xl border p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="w-36 shrink-0 text-sm font-medium">
                  {dayName}
                </div>
                <div className="flex flex-1 flex-wrap items-center gap-2">
                  {shifts.map(({ slot, idx }) => (
                    <div
                      key={idx}
                      className="bg-muted/50 flex items-center gap-1.5 rounded-lg border px-2 py-1"
                    >
                      <input
                        type="time"
                        value={String(slot.start_time).slice(0, 5)}
                        onChange={(e) =>
                          updateShift(idx, { start_time: e.target.value })
                        }
                        className="bg-transparent text-xs font-medium outline-none"
                      />
                      <span className="text-muted-foreground text-xs">às</span>
                      <input
                        type="time"
                        value={String(slot.end_time).slice(0, 5)}
                        onChange={(e) =>
                          updateShift(idx, { end_time: e.target.value })
                        }
                        className="bg-transparent text-xs font-medium outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => removeShift(idx)}
                        className="ml-1 text-rose-500 hover:text-rose-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                  {shifts.length === 0 && (
                    <span className="text-muted-foreground text-xs">
                      Fechado
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => addShift(wd)}
                  className="hover:bg-muted inline-flex items-center gap-1 self-start rounded-lg border px-2.5 py-1 text-xs font-medium sm:self-auto"
                >
                  <Plus className="h-3 w-3" /> Turno
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* TERMINOLOGY & RULES */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="bg-card rounded-2xl border p-5">
          <div className="mb-4 flex items-center gap-2 border-b pb-3">
            <Tag className="h-5 w-5 text-indigo-500" />
            <div>
              <h3 className="font-semibold">Terminologia do Nicho</h3>
              <p className="text-muted-foreground text-xs">
                Adapte os rótulos da agenda e da página pública ao vocabulário do seu negócio.
              </p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium sm:col-span-2">
              Nome do segmento / nicho
              <input
                value={settings.niche_label}
                onChange={(e) =>
                  onChangeSettings({ ...settings, niche_label: e.target.value })
                }
                className="bg-background mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal"
              />
            </label>
            {(
              [
                ['clientLabel', 'Como chama o cliente? (Ex.: Paciente, Tutor)'],
                ['staffLabel', 'Como chama a equipe? (Ex.: Médico, Mecânico)'],
                ['resourceLabel', 'Como chama o recurso? (Ex.: Consultório, Box)'],
                ['serviceLabel', 'Como chama o serviço? (Ex.: Consulta, Revisão)'],
                ['appointmentLabel', 'Como chama o agendamento? (Ex.: OS, Sessão)'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="block text-xs font-medium">
                {label}
                <input
                  value={settings.terminology[key]}
                  onChange={(e) =>
                    onChangeSettings({
                      ...settings,
                      terminology: {
                        ...settings.terminology,
                        [key]: e.target.value,
                      },
                    })
                  }
                  className="bg-background mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal"
                />
              </label>
            ))}
          </div>
        </section>

        <section className="bg-card rounded-2xl border p-5">
          <div className="mb-4 flex items-center gap-2 border-b pb-3">
            <SlidersHorizontal className="h-5 w-5 text-amber-500" />
            <div>
              <h3 className="font-semibold">Regras de Agendamento</h3>
              <p className="text-muted-foreground text-xs">
                Controle intervalos de grade, antecedência mínima e confirmação automática.
              </p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium">
              Intervalo entre horários (min)
              <select
                value={settings.booking_rules.slot_interval_minutes}
                onChange={(e) =>
                  onChangeSettings({
                    ...settings,
                    booking_rules: {
                      ...settings.booking_rules,
                      slot_interval_minutes: Number(e.target.value),
                    },
                  })
                }
                className="bg-background mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal"
              >
                <option value={15}>15 minutos</option>
                <option value={20}>20 minutos</option>
                <option value={30}>30 minutos</option>
                <option value={45}>45 minutos</option>
                <option value={60}>60 minutos</option>
              </select>
            </label>
            <label className="block text-xs font-medium">
              Antecedência mínima (horas)
              <input
                type="number"
                min={0}
                max={168}
                value={settings.booking_rules.min_advance_hours}
                onChange={(e) =>
                  onChangeSettings({
                    ...settings,
                    booking_rules: {
                      ...settings.booking_rules,
                      min_advance_hours: Number(e.target.value),
                    },
                  })
                }
                className="bg-background mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal"
              />
            </label>
            <label className="block text-xs font-medium">
              Janela máxima futura (dias)
              <input
                type="number"
                min={7}
                max={365}
                value={settings.booking_rules.max_advance_days}
                onChange={(e) =>
                  onChangeSettings({
                    ...settings,
                    booking_rules: {
                      ...settings.booking_rules,
                      max_advance_days: Number(e.target.value),
                    },
                  })
                }
                className="bg-background mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal"
              />
            </label>
            <label className="block text-xs font-medium">
              Prazo cancelamento (horas)
              <input
                type="number"
                min={0}
                max={168}
                value={settings.booking_rules.cancellation_hours}
                onChange={(e) =>
                  onChangeSettings({
                    ...settings,
                    booking_rules: {
                      ...settings.booking_rules,
                      cancellation_hours: Number(e.target.value),
                    },
                  })
                }
                className="bg-background mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal"
              />
            </label>
            <label className="mt-2 flex items-center gap-2 text-sm sm:col-span-2">
              <input
                type="checkbox"
                checked={settings.booking_rules.auto_confirm}
                onChange={(e) =>
                  onChangeSettings({
                    ...settings,
                    booking_rules: {
                      ...settings.booking_rules,
                      auto_confirm: e.target.checked,
                    },
                  })
                }
              />
              Confirmar agendamentos automaticamente ao reservar pelo link público
            </label>
          </div>
        </section>
      </div>

      {/* CUSTOM INTAKE FIELDS */}
      <section className="bg-card rounded-2xl border p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
          <div>
            <h3 className="font-semibold">
              Campos Personalizados de Triagem ({settings.custom_fields.length})
            </h3>
            <p className="text-muted-foreground text-xs">
              Ex.: Placa e modelo do veículo (oficina), Convênio e carteirinha (clínica), Nome do pet (veterinária). Aparecem no modal interno, link público e nas ferramentas da IA!
            </p>
          </div>
          <button
            type="button"
            onClick={addCustomField}
            className="bg-primary text-primary-foreground inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium"
          >
            <Plus className="h-3.5 w-3.5" /> Novo campo
          </button>
        </div>

        <div className="mt-4 space-y-2.5">
          {settings.custom_fields.map((cf, idx) => (
            <div
              key={idx}
              className="bg-background grid gap-2.5 rounded-xl border p-3 md:grid-cols-12"
            >
              <input
                value={cf.label}
                onChange={(e) =>
                  updateCustomField(idx, {
                    label: e.target.value,
                    key: e.target.value
                      .toLowerCase()
                      .normalize('NFD')
                      .replace(/[\u0300-\u036f]/g, '')
                      .replace(/[^a-z0-9]+/g, '_')
                      .replace(/^_|_$/g, '') || `campo_${idx + 1}`,
                  })
                }
                placeholder="Rótulo (ex.: Placa do Veículo)"
                className="bg-background rounded-lg border px-2.5 py-1.5 text-xs font-medium md:col-span-3"
              />
              <select
                value={cf.type}
                onChange={(e) =>
                  updateCustomField(idx, {
                    type: e.target.value as SchedulingCustomField['type'],
                  })
                }
                className="bg-background rounded-lg border px-2.5 py-1.5 text-xs md:col-span-2"
              >
                <option value="text">Texto curto</option>
                <option value="textarea">Texto longo</option>
                <option value="number">Número</option>
                <option value="select">Lista de opções</option>
              </select>
              {cf.type === 'select' ? (
                <input
                  value={(cf.options || []).join(', ')}
                  onChange={(e) =>
                    updateCustomField(idx, {
                      options: e.target.value
                        .split(',')
                        .map((o) => o.trim())
                        .filter(Boolean),
                    })
                  }
                  placeholder="Opções separadas por vírgula"
                  className="bg-background rounded-lg border px-2.5 py-1.5 text-xs md:col-span-4"
                />
              ) : (
                <input
                  value={cf.placeholder || ''}
                  onChange={(e) =>
                    updateCustomField(idx, { placeholder: e.target.value })
                  }
                  placeholder="Exemplo / placeholder"
                  className="bg-background rounded-lg border px-2.5 py-1.5 text-xs md:col-span-4"
                />
              )}
              <label className="flex items-center gap-1.5 text-xs md:col-span-2">
                <input
                  type="checkbox"
                  checked={Boolean(cf.required)}
                  onChange={(e) =>
                    updateCustomField(idx, { required: e.target.checked })
                  }
                />
                Obrigatório
              </label>
              <div className="flex justify-end md:col-span-1">
                <button
                  type="button"
                  onClick={() => removeCustomField(idx)}
                  className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-500/10"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
