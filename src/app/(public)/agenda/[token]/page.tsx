'use client';
import { useEffect, useState } from 'react';

interface PublicAgendaService {
  id: string;
  name: string;
  duration_minutes: number;
  price: number | null;
}

interface PublicAgendaData {
  title: string;
  services: PublicAgendaService[];
}

export default function PublicAgenda({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const [token, setToken] = useState('');
  const [data, setData] = useState<PublicAgendaData | null>(null);
  const [form, setForm] = useState({
    name: '',
    phone: '',
    email: '',
    serviceId: '',
    scheduledStart: '',
  });
  const [message, setMessage] = useState('');
  useEffect(() => {
    params.then(({ token: value }) => {
      setToken(value);
      fetch(`/api/scheduling/public/${value}`)
        .then((r) => r.json())
        .then(setData);
    });
  }, [params]);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const r = await fetch(`/api/scheduling/public/${token}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    });
    const d = await r.json();
    setMessage(d.error || 'Agendamento confirmado!');
  }
  if (!data)
    return <main className="mx-auto max-w-xl p-6">Carregando agenda…</main>;
  return (
    <main className="mx-auto max-w-xl space-y-6 p-6">
      <div>
        <h1 className="text-3xl font-semibold">{data.title}</h1>
        <p className="text-muted-foreground mt-1">
          Escolha o serviço e envie seus dados para reservar.
        </p>
      </div>
      <form onSubmit={submit} className="space-y-4 rounded-2xl border p-5">
        {(['name', 'phone', 'email', 'scheduledStart'] as const).map((key) => {
          const labels = {
            name: 'Nome',
            phone: 'WhatsApp',
            email: 'E-mail',
            scheduledStart: 'Data e horário ISO',
          };
          return (
            <label key={key} className="block text-sm">
              {labels[key]}
              <input
                required={key !== 'email'}
                type={
                  key === 'email'
                    ? 'email'
                    : key === 'scheduledStart'
                      ? 'datetime-local'
                      : 'text'
                }
                value={form[key]}
                onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                className="mt-1 w-full rounded-lg border p-2"
              />
            </label>
          );
        })}
        <label className="block text-sm">
          Serviço
          <select
            required
            value={form.serviceId}
            onChange={(e) => setForm({ ...form, serviceId: e.target.value })}
            className="mt-1 w-full rounded-lg border p-2"
          >
            <option value="">Selecione</option>
            {data.services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} — {s.duration_minutes} min
                {s.price ? ` — R$ ${Number(s.price).toFixed(2)}` : ''}
              </option>
            ))}
          </select>
        </label>
        <button className="w-full rounded-xl bg-black px-4 py-3 font-medium text-white">
          Confirmar agendamento
        </button>
        {message && <p className="text-sm">{message}</p>}
      </form>
    </main>
  );
}
