'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  Clock,
  Loader2,
  User,
} from 'lucide-react';
import type {
  SchedulingCustomField,
  SchedulingTerminology,
} from '@/lib/scheduling/types';

interface PublicService {
  id: string;
  name: string;
  description?: string | null;
  category?: string | null;
  duration_minutes: number;
  price: number | null;
  color?: string;
  preparation_notes?: string | null;
}

interface PublicStaff {
  id: string;
  name: string;
  role?: string | null;
  specialty?: string | null;
  color?: string;
  service_ids: string[];
}

interface PublicSlot {
  label: string;
  startIso: string;
  endIso: string;
  availableStaffIds: string[];
  availableResourceIds: string[];
}

interface PublicAgendaData {
  title: string;
  subtitle?: string | null;
  welcome_message?: string | null;
  primary_color: string;
  show_prices: boolean;
  show_staff_picker: boolean;
  settings: {
    niche_label: string;
    terminology: SchedulingTerminology;
    custom_fields: SchedulingCustomField[];
  };
  services: PublicService[];
  staff: PublicStaff[];
}

function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export default function PublicAgenda({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const [token, setToken] = useState('');
  const [data, setData] = useState<PublicAgendaData | null>(null);
  const [loadError, setLoadError] = useState('');

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [serviceId, setServiceId] = useState('');
  const [staffId, setStaffId] = useState('');
  const [date, setDate] = useState(todayStr);
  const [slots, setSlots] = useState<PublicSlot[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<PublicSlot | null>(null);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [notes, setNotes] = useState('');
  const [customData, setCustomData] = useState<Record<string, string>>({});

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  useEffect(() => {
    params.then(({ token: value }) => {
      setToken(value);
      fetch(`/api/scheduling/public/${value}`)
        .then(async (r) => {
          const json = await r.json();
          if (!r.ok) {
            setLoadError(json.error || 'Agenda indisponível.');
          } else {
            setData(json);
          }
        })
        .catch(() => setLoadError('Não foi possível carregar a agenda.'));
    });
  }, [params]);

  useEffect(() => {
    if (!token || !serviceId || !date) return;
    let cancelled = false;
    setLoadingSlots(true);
    setSelectedSlot(null);
    const qs = new URLSearchParams({ date, serviceId });
    if (staffId) qs.set('staffId', staffId);
    fetch(`/api/scheduling/public/${token}?${qs.toString()}`)
      .then((r) => r.json())
      .then((json) => {
        if (!cancelled) {
          setSlots(Array.isArray(json.availableSlots) ? json.availableSlots : []);
        }
      })
      .catch(() => {
        if (!cancelled) setSlots([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingSlots(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, serviceId, staffId, date]);

  const selectedService = useMemo(
    () => data?.services.find((s) => s.id === serviceId),
    [data, serviceId]
  );

  const eligibleStaff = useMemo(() => {
    if (!data) return [];
    return data.staff.filter(
      (st) => !st.service_ids?.length || st.service_ids.includes(serviceId)
    );
  }, [data, serviceId]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedSlot || !serviceId) return;
    setSubmitting(true);
    setSubmitError('');

    try {
      const res = await fetch(`/api/scheduling/public/${token}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          phone,
          email: email || undefined,
          serviceId,
          staffId: staffId || selectedSlot.availableStaffIds[0] || undefined,
          resourceId: selectedSlot.availableResourceIds[0] || undefined,
          scheduledStart: selectedSlot.startIso,
          notes: notes || undefined,
          customData,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setSubmitError(json.error || 'Não foi possível concluir o agendamento.');
      } else {
        setStep(4);
      }
    } catch {
      setSubmitError('Erro de conexão ao confirmar agendamento.');
    } finally {
      setSubmitting(false);
    }
  }

  if (loadError) {
    return (
      <main className="mx-auto max-w-lg p-8 text-center">
        <h1 className="text-xl font-semibold">Ops!</h1>
        <p className="text-muted-foreground mt-2 text-sm">{loadError}</p>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="text-muted-foreground flex min-h-[60vh] items-center justify-center gap-2 p-6 text-sm">
        <Loader2 className="h-5 w-5 animate-spin" /> Carregando agenda…
      </main>
    );
  }

  const term = data.settings.terminology;
  const accent = data.primary_color || '#2563eb';

  return (
    <main className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
      {/* HEADER */}
      <header className="mb-6 text-center">
        <div
          className="mx-auto mb-3 inline-flex h-12 w-12 items-center justify-center rounded-2xl text-white shadow-sm"
          style={{ backgroundColor: accent }}
        >
          <CalendarDays className="h-6 w-6" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          {data.title}
        </h1>
        {data.subtitle && (
          <p className="text-muted-foreground mt-1 text-sm">{data.subtitle}</p>
        )}
        {data.welcome_message && (
          <p className="bg-muted/50 mx-auto mt-3 max-w-xl rounded-xl border px-4 py-2.5 text-xs">
            {data.welcome_message}
          </p>
        )}
      </header>

      {/* STEP INDICATOR */}
      {step < 4 && (
        <div className="mb-6 flex items-center justify-center gap-2 text-xs font-medium">
          {[
            [1, `1. ${term.serviceLabel}`],
            [2, '2. Data e Horário'],
            [3, '3. Seus Dados'],
          ].map(([num, label]) => (
            <span
              key={num}
              className={`rounded-full px-3 py-1 ${
                step === num
                  ? 'text-white'
                  : step > Number(num)
                    ? 'bg-emerald-500/15 text-emerald-700'
                    : 'bg-muted text-muted-foreground'
              }`}
              style={step === num ? { backgroundColor: accent } : undefined}
            >
              {label}
            </span>
          ))}
        </div>
      )}

      {/* STEP 1: CHOOSE SERVICE */}
      {step === 1 && (
        <section className="space-y-3">
          {data.services.map((svc) => (
            <button
              key={svc.id}
              type="button"
              onClick={() => {
                setServiceId(svc.id);
                setStaffId('');
                setStep(2);
              }}
              className="bg-card hover:border-primary flex w-full items-center justify-between gap-4 rounded-2xl border p-4 text-left transition hover:shadow-sm"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: svc.color || accent }}
                  />
                  <h2 className="font-semibold">{svc.name}</h2>
                </div>
                {svc.description && (
                  <p className="text-muted-foreground mt-1 text-xs">
                    {svc.description}
                  </p>
                )}
                <p className="text-muted-foreground mt-1.5 inline-flex items-center gap-1 text-xs">
                  <Clock className="h-3.5 w-3.5" /> {svc.duration_minutes} min
                </p>
              </div>
              {data.show_prices && svc.price != null && (
                <div className="shrink-0 text-right font-semibold">
                  {Number(svc.price) === 0
                    ? 'Gratuito'
                    : `R$ ${Number(svc.price).toFixed(2)}`}
                </div>
              )}
            </button>
          ))}
          {data.services.length === 0 && (
            <p className="text-muted-foreground py-12 text-center text-sm">
              Nenhum serviço disponível no momento.
            </p>
          )}
        </section>
      )}

      {/* STEP 2: CHOOSE STAFF, DATE & SLOT */}
      {step === 2 && selectedService && (
        <section className="bg-card space-y-5 rounded-2xl border p-6">
          <div className="flex items-center justify-between border-b pb-3">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-xs font-medium"
            >
              <ChevronLeft className="h-4 w-4" /> Trocar {term.serviceLabel.toLowerCase()}
            </button>
            <span className="text-xs font-semibold">
              {selectedService.name} ({selectedService.duration_minutes} min)
            </span>
          </div>

          {data.show_staff_picker && eligibleStaff.length > 0 && (
            <div>
              <label className="mb-2 block text-xs font-semibold uppercase">
                {term.staffLabel} (opcional)
              </label>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setStaffId('')}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium ${
                    staffId === '' ? 'border-primary bg-primary/10 text-primary' : ''
                  }`}
                >
                  Qualquer disponível
                </button>
                {eligibleStaff.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setStaffId(st.id)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium ${
                      staffId === st.id
                        ? 'border-primary bg-primary/10 text-primary'
                        : ''
                    }`}
                  >
                    <User className="h-3.5 w-3.5" />
                    {st.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold uppercase">
              Escolha a data
              <input
                type="date"
                min={todayStr()}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="bg-background mt-2 w-full rounded-xl border px-3 py-2.5 text-sm font-normal"
              />
            </label>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase">
                Horários disponíveis
              </span>
              {loadingSlots && <Loader2 className="h-4 w-4 animate-spin" />}
            </div>

            {slots.length > 0 ? (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {slots.map((slot) => {
                  const isChosen = selectedSlot?.label === slot.label;
                  return (
                    <button
                      key={slot.label}
                      type="button"
                      onClick={() => setSelectedSlot(slot)}
                      className={`rounded-xl border py-2.5 text-sm font-semibold transition ${
                        isChosen ? 'text-white shadow-xs' : 'hover:bg-muted'
                      }`}
                      style={
                        isChosen
                          ? { backgroundColor: accent, borderColor: accent }
                          : undefined
                      }
                    >
                      {slot.label}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="bg-muted/40 text-muted-foreground rounded-xl border p-4 text-center text-xs">
                {loadingSlots
                  ? 'Buscando horários livres…'
                  : 'Nenhum horário disponível nesta data. Tente outro dia.'}
              </p>
            )}
          </div>

          <button
            type="button"
            disabled={!selectedSlot}
            onClick={() => setStep(3)}
            className="w-full rounded-xl py-3 text-sm font-semibold text-white disabled:opacity-40"
            style={{ backgroundColor: accent }}
          >
            Continuar
          </button>
        </section>
      )}

      {/* STEP 3: CLIENT DETAILS + NICHE CUSTOM FIELDS */}
      {step === 3 && selectedService && selectedSlot && (
        <form
          onSubmit={handleSubmit}
          className="bg-card space-y-4 rounded-2xl border p-6"
        >
          <div className="flex items-center justify-between border-b pb-3">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-xs font-medium"
            >
              <ChevronLeft className="h-4 w-4" /> Alterar horário
            </button>
            <span className="text-xs font-semibold">
              {date} às {selectedSlot.label}
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-medium sm:col-span-2">
              Nome completo ({term.clientLabel}) *
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="bg-background mt-1 w-full rounded-xl border px-3 py-2.5 text-sm font-normal"
              />
            </label>
            <label className="block text-sm font-medium">
              WhatsApp *
              <input
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="(11) 99999-9999"
                className="bg-background mt-1 w-full rounded-xl border px-3 py-2.5 text-sm font-normal"
              />
            </label>
            <label className="block text-sm font-medium">
              E-mail (opcional)
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="bg-background mt-1 w-full rounded-xl border px-3 py-2.5 text-sm font-normal"
              />
            </label>
          </div>

          {data.settings.custom_fields.length > 0 && (
            <div className="space-y-3 border-t pt-4">
              <p className="text-xs font-semibold uppercase">
                Informações adicionais
              </p>
              {data.settings.custom_fields.map((field) => (
                <label key={field.key} className="block text-sm font-medium">
                  {field.label}
                  {field.required ? ' *' : ''}
                  {field.type === 'select' && field.options?.length ? (
                    <select
                      required={field.required}
                      value={customData[field.key] || ''}
                      onChange={(e) =>
                        setCustomData((prev) => ({
                          ...prev,
                          [field.key]: e.target.value,
                        }))
                      }
                      className="bg-background mt-1 w-full rounded-xl border px-3 py-2.5 text-sm font-normal"
                    >
                      <option value="">Selecione…</option>
                      {field.options.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  ) : field.type === 'textarea' ? (
                    <textarea
                      required={field.required}
                      rows={2}
                      value={customData[field.key] || ''}
                      onChange={(e) =>
                        setCustomData((prev) => ({
                          ...prev,
                          [field.key]: e.target.value,
                        }))
                      }
                      placeholder={field.placeholder || ''}
                      className="bg-background mt-1 w-full rounded-xl border px-3 py-2.5 text-sm font-normal"
                    />
                  ) : (
                    <input
                      required={field.required}
                      type={field.type === 'number' ? 'number' : 'text'}
                      value={customData[field.key] || ''}
                      onChange={(e) =>
                        setCustomData((prev) => ({
                          ...prev,
                          [field.key]: e.target.value,
                        }))
                      }
                      placeholder={field.placeholder || ''}
                      className="bg-background mt-1 w-full rounded-xl border px-3 py-2.5 text-sm font-normal"
                    />
                  )}
                </label>
              ))}
            </div>
          )}

          <label className="block text-sm font-medium">
            Observações (opcional)
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="bg-background mt-1 w-full rounded-xl border px-3 py-2.5 text-sm font-normal"
            />
          </label>

          {submitError && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs font-medium text-rose-600">
              {submitError}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold text-white disabled:opacity-50"
            style={{ backgroundColor: accent }}
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Confirmar {term.appointmentLabel}
          </button>
        </form>
      )}

      {/* STEP 4: CONFIRMATION */}
      {step === 4 && selectedService && selectedSlot && (
        <section className="bg-card rounded-2xl border p-8 text-center">
          <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-500" />
          <h2 className="mt-3 text-2xl font-bold">
            {term.appointmentLabel} confirmado!
          </h2>
          <p className="text-muted-foreground mt-1 text-sm">
            Obrigado, <strong>{name}</strong>. Seu horário foi reservado com sucesso.
          </p>
          <div className="bg-muted/40 mx-auto mt-5 max-w-sm space-y-1.5 rounded-xl border p-4 text-left text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">{term.serviceLabel}:</span>
              <span className="font-medium">{selectedService.name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Data:</span>
              <span className="font-medium">{date}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Horário:</span>
              <span className="font-medium">{selectedSlot.label}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setStep(1);
              setSelectedSlot(null);
            }}
            className="hover:bg-muted mt-6 rounded-xl border px-4 py-2 text-xs font-medium"
          >
            Fazer outro agendamento
          </button>
        </section>
      )}
    </main>
  );
}
