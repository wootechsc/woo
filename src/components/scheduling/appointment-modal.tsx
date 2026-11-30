'use client';

import { useEffect, useMemo, useState } from 'react';
import { Calendar, Clock, Loader2, Sparkles, X } from 'lucide-react';
import type {
  SchedulingAppointment,
  SchedulingResourceItem,
  SchedulingServiceItem,
  SchedulingSettings,
  SchedulingStaffItem,
} from '@/lib/scheduling/types';

interface SlotOption {
  label: string;
  startIso: string;
  endIso: string;
  availableStaffIds: string[];
  availableResourceIds: string[];
}

interface AppointmentModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  settings: SchedulingSettings;
  services: SchedulingServiceItem[];
  staff: SchedulingStaffItem[];
  resources: SchedulingResourceItem[];
  initialDate?: string;
  initialTime?: string;
  initialStaffId?: string;
  initialResourceId?: string;
  editing?: SchedulingAppointment | null;
}

function toLocalDateStr(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function toLocalTimeStr(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function AppointmentModal({
  open,
  onClose,
  onSaved,
  settings,
  services,
  staff,
  resources,
  initialDate,
  initialTime,
  initialStaffId,
  initialResourceId,
  editing,
}: AppointmentModalProps) {
  const term = settings.terminology;

  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [staffId, setStaffId] = useState('');
  const [resourceId, setResourceId] = useState('');
  const [date, setDate] = useState(toLocalDateStr());
  const [time, setTime] = useState('09:00');
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [price, setPrice] = useState<string>('');
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState<string>('confirmed');
  const [customData, setCustomData] = useState<Record<string, string>>({});
  const [slots, setSlots] = useState<SlotOption[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    if (editing) {
      setClientName(editing.client_name || editing.contacts?.name || '');
      setClientPhone(editing.client_phone || editing.contacts?.phone || '');
      setServiceId(editing.service_id || '');
      setStaffId(editing.staff_id || '');
      setResourceId(editing.resource_id || '');
      setDate(toLocalDateStr(editing.scheduled_start));
      setTime(toLocalTimeStr(editing.scheduled_start));
      const diffMin = Math.max(
        15,
        Math.round(
          (new Date(editing.scheduled_end).getTime() -
            new Date(editing.scheduled_start).getTime()) /
            60000
        )
      );
      setDurationMinutes(diffMin);
      setPrice(editing.price != null ? String(editing.price) : '');
      setTitle(editing.title || '');
      setNotes(editing.notes || '');
      setStatus(editing.status || 'scheduled');
      const cd: Record<string, string> = {};
      if (editing.custom_data && typeof editing.custom_data === 'object') {
        for (const [k, v] of Object.entries(editing.custom_data)) {
          cd[k] = v == null ? '' : String(v);
        }
      }
      setCustomData(cd);
    } else {
      const firstSvc = services[0];
      setClientName('');
      setClientPhone('');
      setServiceId(firstSvc?.id || '');
      setStaffId(initialStaffId || staff[0]?.id || '');
      setResourceId(initialResourceId || resources[0]?.id || '');
      setDate(initialDate || toLocalDateStr());
      setTime(initialTime || '09:00');
      setDurationMinutes(firstSvc?.duration_minutes || 60);
      setPrice(firstSvc?.price != null ? String(firstSvc.price) : '');
      setTitle('');
      setNotes('');
      setStatus(settings.booking_rules.auto_confirm ? 'confirmed' : 'scheduled');
      setCustomData({});
    }
  }, [
    open,
    editing,
    initialDate,
    initialTime,
    initialStaffId,
    initialResourceId,
    services,
    staff,
    resources,
    settings.booking_rules.auto_confirm,
  ]);

  const selectedService = useMemo(
    () => services.find((s) => s.id === serviceId),
    [services, serviceId]
  );

  // Fetch suggested available slots when date/service/staff changes
  useEffect(() => {
    if (!open || !date) return;
    let cancelled = false;
    setLoadingSlots(true);
    const params = new URLSearchParams({ date });
    if (serviceId) params.set('serviceId', serviceId);
    if (staffId) params.set('staffId', staffId);
    fetch(`/api/scheduling/slots?${params.toString()}`)
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) setSlots(Array.isArray(data?.slots) ? data.slots : []);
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
  }, [open, date, serviceId, staffId]);

  if (!open) return null;

  function handleServiceChange(nextId: string) {
    setServiceId(nextId);
    const svc = services.find((s) => s.id === nextId);
    if (svc) {
      setDurationMinutes(svc.duration_minutes || 60);
      if (svc.price != null) setPrice(String(svc.price));
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');

    const startDate = new Date(`${date}T${time}:00-03:00`);
    const endDate = new Date(startDate.getTime() + durationMinutes * 60000);
    const computedTitle =
      title.trim() ||
      [selectedService?.name || term.appointmentLabel, clientName.trim()]
        .filter(Boolean)
        .join(' — ');

    try {
      const res = await fetch('/api/scheduling/appointments', {
        method: editing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(editing ? { id: editing.id } : {}),
          title: computedTitle,
          clientName: clientName.trim() || null,
          clientPhone: clientPhone.trim() || null,
          serviceId: serviceId || null,
          staffId: staffId || null,
          resourceId: resourceId || null,
          scheduledStart: startDate.toISOString(),
          scheduledEnd: endDate.toISOString(),
          price: price === '' ? null : Number(price),
          status,
          notes: notes.trim() || null,
          customData,
          source: editing?.source || 'manual',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Não foi possível salvar o agendamento.');
        setSaving(false);
        return;
      }
      setSaving(false);
      onSaved();
      onClose();
    } catch {
      setError('Erro de conexão ao salvar agendamento.');
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="bg-background flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border shadow-2xl">
        <div className="flex items-center justify-between border-b px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold">
              {editing
                ? `Editar ${term.appointmentLabel}`
                : `Novo ${term.appointmentLabel}`}
            </h2>
            <p className="text-muted-foreground text-xs">
              Nicho ativo: {settings.niche_label}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="hover:bg-muted rounded-lg p-2"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 overflow-y-auto p-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium">
              {term.clientLabel} *
              <input
                required
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder={`Nome do ${term.clientLabel.toLowerCase()}`}
                className="bg-background mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal"
              />
            </label>
            <label className="block text-sm font-medium">
              WhatsApp / Telefone
              <input
                value={clientPhone}
                onChange={(e) => setClientPhone(e.target.value)}
                placeholder="(11) 99999-9999"
                className="bg-background mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal"
              />
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium">
              {term.serviceLabel}
              <select
                value={serviceId}
                onChange={(e) => handleServiceChange(e.target.value)}
                className="bg-background mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal"
              >
                <option value="">Personalizado / Sem serviço</option>
                {services.map((s) => (
                  <option key={s.id || s.name} value={s.id || ''}>
                    {s.name} ({s.duration_minutes}min
                    {s.price != null ? ` · R$ ${Number(s.price).toFixed(2)}` : ''})
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-sm font-medium">
              {term.staffLabel}
              <select
                value={staffId}
                onChange={(e) => setStaffId(e.target.value)}
                className="bg-background mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal"
              >
                <option value="">Qualquer disponível</option>
                {staff.map((st) => (
                  <option key={st.id || st.name} value={st.id || ''}>
                    {st.name}
                    {st.specialty ? ` — ${st.specialty}` : ''}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <label className="block text-sm font-medium">
              {term.resourceLabel}
              <select
                value={resourceId}
                onChange={(e) => setResourceId(e.target.value)}
                className="bg-background mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal"
              >
                <option value="">Sem recurso fixo</option>
                {resources.map((r) => (
                  <option key={r.id || r.name} value={r.id || ''}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-medium">
              Duração (min)
              <input
                type="number"
                min={5}
                max={720}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value) || 30)}
                className="bg-background mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal"
              />
            </label>
            <label className="block text-sm font-medium">
              Valor (R$)
              <input
                type="number"
                step="0.01"
                min={0}
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="0,00"
                className="bg-background mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal"
              />
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <label className="block text-sm font-medium">
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5" /> Data *
              </span>
              <input
                required
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="bg-background mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal"
              />
            </label>
            <label className="block text-sm font-medium">
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" /> Horário *
              </span>
              <input
                required
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="bg-background mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal"
              />
            </label>
            <label className="block text-sm font-medium">
              Status
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="bg-background mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal"
              >
                <option value="scheduled">Agendado</option>
                <option value="confirmed">Confirmado</option>
                <option value="in_progress">Em atendimento</option>
                <option value="completed">Concluído</option>
                <option value="no_show">Não compareceu</option>
                <option value="cancelled">Cancelado</option>
              </select>
            </label>
          </div>

          {/* Real-time available slots bar */}
          <div className="bg-muted/40 rounded-xl border p-3">
            <div className="flex items-center justify-between text-xs font-medium">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="text-primary h-3.5 w-3.5" />
                Horários livres sugeridos para {date}
              </span>
              {loadingSlots && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            </div>
            {slots.length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {slots.slice(0, 18).map((slot) => (
                  <button
                    key={slot.label}
                    type="button"
                    onClick={() => setTime(slot.label)}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                      time === slot.label
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-background hover:bg-muted'
                    }`}
                  >
                    {slot.label}
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-muted-foreground mt-1 text-xs">
                {loadingSlots
                  ? 'Calculando disponibilidade…'
                  : 'Nenhum slot automático encontrado para este dia (você ainda pode definir o horário manualmente acima).'}
              </p>
            )}
          </div>

          {/* Dynamic Niche Custom Fields */}
          {settings.custom_fields.length > 0 && (
            <div className="space-y-3 rounded-xl border p-4">
              <p className="text-xs font-semibold tracking-wide uppercase">
                Campos específicos — {settings.niche_label}
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                {settings.custom_fields.map((field) => (
                  <label
                    key={field.key}
                    className={`block text-sm font-medium ${
                      field.type === 'textarea' ? 'sm:col-span-2' : ''
                    }`}
                  >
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
                        className="bg-background mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal"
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
                        className="bg-background mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal"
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
                        className="bg-background mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal"
                      />
                    )}
                  </label>
                ))}
              </div>
            </div>
          )}

          <label className="block text-sm font-medium">
            Observações internas
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Informações adicionais, preparo, histórico…"
              className="bg-background mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal"
            />
          </label>

          {error && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-600 dark:text-red-400">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t pt-4">
            <button
              type="button"
              onClick={onClose}
              className="hover:bg-muted rounded-xl border px-4 py-2 text-sm font-medium"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="bg-primary text-primary-foreground inline-flex items-center gap-2 rounded-xl px-5 py-2 text-sm font-medium disabled:opacity-50"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {editing ? 'Salvar alterações' : `Confirmar ${term.appointmentLabel}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
