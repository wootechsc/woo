'use client';

import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Globe, Loader2, RefreshCw } from 'lucide-react';
import type { SchedulingBookingPageConfig } from '@/lib/scheduling/types';

interface BookingPageSettingsProps {
  initialPage: SchedulingBookingPageConfig | null;
  nicheLabel: string;
  onUpdated: (page: SchedulingBookingPageConfig) => void;
}

export function BookingPageSettings({
  initialPage,
  nicheLabel,
  onUpdated,
}: BookingPageSettingsProps) {
  const [title, setTitle] = useState(
    initialPage?.title || 'Agende seu atendimento'
  );
  const [subtitle, setSubtitle] = useState(
    initialPage?.subtitle || `Reserva online rápida — ${nicheLabel}`
  );
  const [welcomeMessage, setWelcomeMessage] = useState(
    initialPage?.welcome_message || ''
  );
  const [primaryColor, setPrimaryColor] = useState(
    initialPage?.primary_color || '#2563eb'
  );
  const [showPrices, setShowPrices] = useState(
    initialPage?.show_prices !== false
  );
  const [showStaffPicker, setShowStaffPicker] = useState(
    initialPage?.show_staff_picker !== false
  );
  const [isActive, setIsActive] = useState(initialPage?.is_active !== false);
  const [token, setToken] = useState(initialPage?.token || '');
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (initialPage) {
      setTitle(initialPage.title || 'Agende seu atendimento');
      setSubtitle(initialPage.subtitle || '');
      setWelcomeMessage(initialPage.welcome_message || '');
      setPrimaryColor(initialPage.primary_color || '#2563eb');
      setShowPrices(initialPage.show_prices !== false);
      setShowStaffPicker(initialPage.show_staff_picker !== false);
      setIsActive(initialPage.is_active !== false);
      setToken(initialPage.token || '');
    }
  }, [initialPage]);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : '';
  const publicUrl = token ? `${origin}/agenda/${token}` : '';

  async function handleSave(regenerateToken = false) {
    setSaving(true);
    setMessage('');
    try {
      const res = await fetch('/api/scheduling/booking-page', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          subtitle,
          welcome_message: welcomeMessage,
          primary_color: primaryColor,
          show_prices: showPrices,
          show_staff_picker: showStaffPicker,
          is_active: isActive,
          regenerateToken,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage(data.error || 'Erro ao salvar página pública.');
      } else if (data.page) {
        setToken(data.page.token);
        onUpdated(data.page);
        setMessage('Página de agendamento público salva com sucesso!');
      }
    } catch {
      setMessage('Erro de conexão ao salvar.');
    } finally {
      setSaving(false);
    }
  }

  function copyLink() {
    if (!publicUrl) return;
    navigator.clipboard.writeText(publicUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <section className="bg-card space-y-4 rounded-2xl border p-6 lg:col-span-2">
        <div className="flex items-center gap-2 border-b pb-4">
          <Globe className="text-primary h-5 w-5" />
          <div>
            <h3 className="font-semibold">Página Pública de Autoagendamento</h3>
            <p className="text-muted-foreground text-xs">
              Envie este link no WhatsApp, Instagram ou Google Meu Negócio para clientes agendarem sozinhos 24h.
            </p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium sm:col-span-2">
            Título da página
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="bg-background mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal"
            />
          </label>
          <label className="block text-sm font-medium sm:col-span-2">
            Subtítulo
            <input
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              placeholder="Escolha o serviço, data e horário disponíveis"
              className="bg-background mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal"
            />
          </label>
          <label className="block text-sm font-medium sm:col-span-2">
            Mensagem de boas-vindas / instruções
            <textarea
              rows={2}
              value={welcomeMessage}
              onChange={(e) => setWelcomeMessage(e.target.value)}
              placeholder="Ex.: Chegue com 10 minutos de antecedência. Estacionamento no local."
              className="bg-background mt-1 w-full rounded-lg border px-3 py-2 text-sm font-normal"
            />
          </label>
          <label className="block text-sm font-medium">
            Cor principal da marca
            <div className="mt-1 flex items-center gap-2">
              <input
                type="color"
                value={primaryColor}
                onChange={(e) => setPrimaryColor(e.target.value)}
                className="h-9 w-12 cursor-pointer rounded-lg border p-0.5"
              />
              <input
                value={primaryColor}
                onChange={(e) => setPrimaryColor(e.target.value)}
                className="bg-background flex-1 rounded-lg border px-3 py-2 text-xs font-mono"
              />
            </div>
          </label>
        </div>

        <div className="space-y-2 pt-2">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
            />
            Página pública ativa (aceitando novos agendamentos)
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={showPrices}
              onChange={(e) => setShowPrices(e.target.checked)}
            />
            Exibir preços dos serviços para o cliente
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={showStaffPicker}
              onChange={(e) => setShowStaffPicker(e.target.checked)}
            />
            Permitir que o cliente escolha o profissional
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
          {message && (
            <span className="text-xs font-medium text-emerald-600">
              {message}
            </span>
          )}
          <div className="ml-auto flex gap-2">
            {token && (
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave(true)}
                className="hover:bg-muted inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Gerar novo link
              </button>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave(false)}
              className="bg-primary text-primary-foreground inline-flex items-center gap-2 rounded-xl px-5 py-2 text-sm font-medium disabled:opacity-50"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {token ? 'Salvar página pública' : 'Ativar e gerar link público'}
            </button>
          </div>
        </div>
      </section>

      <aside className="bg-card flex flex-col justify-between rounded-2xl border p-6">
        <div>
          <h4 className="font-semibold">Seu Link de Agendamento</h4>
          <p className="text-muted-foreground mt-1 text-xs">
            Os horários livres são calculados em tempo real e novos agendamentos caem direto no seu Calendário e CRM.
          </p>

          {publicUrl ? (
            <div className="mt-4 space-y-3">
              <div className="bg-muted rounded-xl border p-3 font-mono text-xs break-all">
                {publicUrl}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={copyLink}
                  className="bg-foreground text-background inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copied ? 'Copiado!' : 'Copiar link'}
                </button>
                <a
                  href={publicUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="hover:bg-muted inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-medium"
                >
                  <ExternalLink className="h-3.5 w-3.5" /> Abrir
                </a>
              </div>
            </div>
          ) : (
            <div className="bg-muted/40 mt-4 rounded-xl border border-dashed p-5 text-center text-xs">
              Clique em <strong>Ativar e gerar link público</strong> ao lado para criar sua URL exclusiva.
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
