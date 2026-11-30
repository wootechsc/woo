'use client';

import { Plus, Trash2, Layers, Users, Building2 } from 'lucide-react';
import type {
  SchedulingResourceItem,
  SchedulingServiceItem,
  SchedulingSettings,
  SchedulingStaffItem,
} from '@/lib/scheduling/types';

interface CatalogManagerProps {
  settings: SchedulingSettings;
  services: SchedulingServiceItem[];
  staff: SchedulingStaffItem[];
  resources: SchedulingResourceItem[];
  onChangeServices: (next: SchedulingServiceItem[]) => void;
  onChangeStaff: (next: SchedulingStaffItem[]) => void;
  onChangeResources: (next: SchedulingResourceItem[]) => void;
}

const COLORS = [
  '#2563eb',
  '#10b981',
  '#f59e0b',
  '#ec4899',
  '#8b5cf6',
  '#06b6d4',
  '#dc2626',
  '#0f172a',
];

export function CatalogManager({
  settings,
  services,
  staff,
  resources,
  onChangeServices,
  onChangeStaff,
  onChangeResources,
}: CatalogManagerProps) {
  const term = settings.terminology;

  function addService() {
    onChangeServices([
      ...services,
      {
        name: `Novo ${term.serviceLabel}`,
        category: 'Geral',
        duration_minutes: 60,
        buffer_minutes: 10,
        price: 150,
        color: COLORS[services.length % COLORS.length],
        requires_resource: resources.length > 0,
        is_active: true,
      },
    ]);
  }

  function updateService(index: number, patch: Partial<SchedulingServiceItem>) {
    onChangeServices(
      services.map((s, i) => (i === index ? { ...s, ...patch } : s))
    );
  }

  function removeService(index: number) {
    onChangeServices(services.filter((_, i) => i !== index));
  }

  function addStaff() {
    onChangeStaff([
      ...staff,
      {
        name: `Novo ${term.staffLabel}`,
        role: term.staffLabel,
        specialty: '',
        color: COLORS[(staff.length + 1) % COLORS.length],
        is_active: true,
        service_ids: services.map((s) => s.id).filter(Boolean) as string[],
      },
    ]);
  }

  function updateStaff(index: number, patch: Partial<SchedulingStaffItem>) {
    onChangeStaff(staff.map((st, i) => (i === index ? { ...st, ...patch } : st)));
  }

  function removeStaff(index: number) {
    onChangeStaff(staff.filter((_, i) => i !== index));
  }

  function toggleStaffService(staffIndex: number, serviceId: string) {
    const member = staff[staffIndex];
    const current = member.service_ids ?? [];
    const nextIds = current.includes(serviceId)
      ? current.filter((id) => id !== serviceId)
      : [...current, serviceId];
    updateStaff(staffIndex, { service_ids: nextIds });
  }

  function addResource() {
    onChangeResources([
      ...resources,
      {
        name: `${term.resourceLabel} 0${resources.length + 1}`,
        resource_type: 'room',
        capacity: 1,
        color: COLORS[(resources.length + 2) % COLORS.length],
        is_active: true,
      },
    ]);
  }

  function updateResource(index: number, patch: Partial<SchedulingResourceItem>) {
    onChangeResources(
      resources.map((r, i) => (i === index ? { ...r, ...patch } : r))
    );
  }

  function removeResource(index: number) {
    onChangeResources(resources.filter((_, i) => i !== index));
  }

  return (
    <div className="space-y-8">
      {/* SERVICES */}
      <section className="bg-card rounded-2xl border p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
          <div className="flex items-center gap-2">
            <Layers className="text-primary h-5 w-5" />
            <div>
              <h3 className="font-semibold">
                {term.serviceLabel}s ({services.length})
              </h3>
              <p className="text-muted-foreground text-xs">
                Defina duração, intervalo (buffer), preço, categoria e cor na agenda.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={addService}
            className="bg-primary text-primary-foreground inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium"
          >
            <Plus className="h-3.5 w-3.5" /> Adicionar {term.serviceLabel}
          </button>
        </div>

        <div className="mt-4 space-y-3">
          {services.map((svc, idx) => (
            <div
              key={svc.id || idx}
              className="bg-background grid gap-3 rounded-xl border p-4 md:grid-cols-12"
            >
              <div className="flex items-center gap-2 md:col-span-3">
                <input
                  type="color"
                  value={svc.color || '#2563eb'}
                  onChange={(e) => updateService(idx, { color: e.target.value })}
                  className="h-9 w-9 shrink-0 cursor-pointer rounded-lg border p-0.5"
                  title="Cor na agenda"
                />
                <input
                  value={svc.name}
                  onChange={(e) => updateService(idx, { name: e.target.value })}
                  placeholder="Nome do serviço"
                  className="bg-background w-full rounded-lg border px-2.5 py-1.5 text-sm font-medium"
                />
              </div>
              <div className="md:col-span-2">
                <input
                  value={svc.category || ''}
                  onChange={(e) => updateService(idx, { category: e.target.value })}
                  placeholder="Categoria"
                  className="bg-background w-full rounded-lg border px-2.5 py-1.5 text-xs"
                />
              </div>
              <div className="md:col-span-2">
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={5}
                    max={1440}
                    value={svc.duration_minutes}
                    onChange={(e) =>
                      updateService(idx, {
                        duration_minutes: Number(e.target.value) || 30,
                      })
                    }
                    className="bg-background w-full rounded-lg border px-2.5 py-1.5 text-xs"
                  />
                  <span className="text-muted-foreground text-[11px]">min</span>
                </div>
              </div>
              <div className="md:col-span-2">
                <div className="flex items-center gap-1">
                  <span className="text-muted-foreground text-[11px]">R$</span>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={svc.price ?? ''}
                    onChange={(e) =>
                      updateService(idx, {
                        price: e.target.value === '' ? null : Number(e.target.value),
                      })
                    }
                    placeholder="Sob consulta"
                    className="bg-background w-full rounded-lg border px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>
              <div className="flex items-center gap-2 md:col-span-2">
                <label className="flex items-center gap-1.5 text-xs">
                  <input
                    type="checkbox"
                    checked={Boolean(svc.requires_resource)}
                    onChange={(e) =>
                      updateService(idx, { requires_resource: e.target.checked })
                    }
                  />
                  Usa {term.resourceLabel.split('/')[0].trim()}
                </label>
              </div>
              <div className="flex items-center justify-end md:col-span-1">
                <button
                  type="button"
                  onClick={() => removeService(idx)}
                  className="rounded-lg p-2 text-rose-600 hover:bg-rose-500/10"
                  title="Remover"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
          {services.length === 0 && (
            <p className="text-muted-foreground py-6 text-center text-sm">
              Nenhum serviço cadastrado ainda. Adicione manualmente ou use a aba IA & Nichos.
            </p>
          )}
        </div>
      </section>

      {/* STAFF */}
      <section className="bg-card rounded-2xl border p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-emerald-500" />
            <div>
              <h3 className="font-semibold">
                {term.staffLabel} ({staff.length})
              </h3>
              <p className="text-muted-foreground text-xs">
                Cada profissional pode ter sua própria coluna na agenda e realizar serviços específicos.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={addStaff}
            className="bg-primary text-primary-foreground inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium"
          >
            <Plus className="h-3.5 w-3.5" /> Adicionar {term.staffLabel}
          </button>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {staff.map((member, idx) => (
            <div
              key={member.id || idx}
              className="bg-background space-y-3 rounded-xl border p-4"
            >
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={member.color || '#10b981'}
                  onChange={(e) => updateStaff(idx, { color: e.target.value })}
                  className="h-9 w-9 shrink-0 cursor-pointer rounded-lg border p-0.5"
                />
                <input
                  value={member.name}
                  onChange={(e) => updateStaff(idx, { name: e.target.value })}
                  placeholder="Nome completo"
                  className="bg-background flex-1 rounded-lg border px-2.5 py-1.5 text-sm font-medium"
                />
                <button
                  type="button"
                  onClick={() => removeStaff(idx)}
                  className="rounded-lg p-2 text-rose-600 hover:bg-rose-500/10"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={member.role || ''}
                  onChange={(e) => updateStaff(idx, { role: e.target.value })}
                  placeholder="Cargo (ex.: Médico, Mecânico)"
                  className="bg-background rounded-lg border px-2.5 py-1.5 text-xs"
                />
                <input
                  value={member.specialty || ''}
                  onChange={(e) =>
                    updateStaff(idx, { specialty: e.target.value })
                  }
                  placeholder="Especialidade"
                  className="bg-background rounded-lg border px-2.5 py-1.5 text-xs"
                />
              </div>

              {services.some((s) => s.id) && (
                <div>
                  <p className="text-muted-foreground mb-1.5 text-[11px] font-medium">
                    Serviços realizados por {member.name || 'este profissional'}:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {services
                      .filter((s) => s.id)
                      .map((svc) => {
                        const checked =
                          !member.service_ids?.length ||
                          member.service_ids.includes(svc.id!);
                        return (
                          <button
                            key={svc.id}
                            type="button"
                            onClick={() => toggleStaffService(idx, svc.id!)}
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                              checked
                                ? 'bg-primary/15 text-primary border-primary/40'
                                : 'text-muted-foreground'
                            }`}
                          >
                            {svc.name}
                          </button>
                        );
                      })}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* PHYSICAL RESOURCES */}
      <section className="bg-card rounded-2xl border p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
          <div className="flex items-center gap-2">
            <Building2 className="h-5 w-5 text-indigo-500" />
            <div>
              <h3 className="font-semibold">
                {term.resourceLabel}s ({resources.length})
              </h3>
              <p className="text-muted-foreground text-xs">
                Salas de consultório, boxes com elevador, cadeiras, cabines ou equipamentos que não podem ter choque de horário.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={addResource}
            className="bg-primary text-primary-foreground inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium"
          >
            <Plus className="h-3.5 w-3.5" /> Adicionar {term.resourceLabel}
          </button>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {resources.map((res, idx) => (
            <div
              key={res.id || idx}
              className="bg-background flex items-center gap-2 rounded-xl border p-3"
            >
              <input
                type="color"
                value={res.color || '#6366f1'}
                onChange={(e) => updateResource(idx, { color: e.target.value })}
                className="h-8 w-8 shrink-0 cursor-pointer rounded border p-0.5"
              />
              <div className="flex-1 space-y-1.5">
                <input
                  value={res.name}
                  onChange={(e) => updateResource(idx, { name: e.target.value })}
                  placeholder="Nome do recurso"
                  className="bg-background w-full rounded-lg border px-2 py-1 text-xs font-medium"
                />
                <div className="flex gap-1.5">
                  <select
                    value={res.resource_type}
                    onChange={(e) =>
                      updateResource(idx, { resource_type: e.target.value })
                    }
                    className="bg-background flex-1 rounded-lg border px-2 py-1 text-[11px]"
                  >
                    <option value="room">Sala / Consultório</option>
                    <option value="box">Box / Elevador</option>
                    <option value="chair">Cadeira / Estação</option>
                    <option value="cabin">Cabine</option>
                    <option value="equipment">Equipamento</option>
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={res.capacity}
                    onChange={(e) =>
                      updateResource(idx, {
                        capacity: Number(e.target.value) || 1,
                      })
                    }
                    className="bg-background w-14 rounded-lg border px-2 py-1 text-[11px]"
                    title="Capacidade simultânea"
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => removeResource(idx)}
                className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-500/10"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
