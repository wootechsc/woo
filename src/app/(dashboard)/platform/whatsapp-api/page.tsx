'use client';

import { useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Building2, CheckCircle2, Clock, Radio, RefreshCw, ShieldCheck } from 'lucide-react';

type Plan = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  price_cents: number;
  currency: string;
  interval: string;
  is_active: boolean;
  whatsapp_api_plan_limits?: Array<{ max_messages_monthly: number; max_channels: number; max_requests_per_minute: number; max_webhooks: number }>;
};

type Reseller = {
  id: string;
  name: string;
  slug: string;
  status: string;
  whatsapp_api_reseller_settings?: Array<{ status: string; margin_percent: number; whatsapp_api_plans?: { code: string; name: string } }>;
};

export default function WhatsAppApiAdminPage() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [resellers, setResellers] = useState<Reseller[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function load() {
    setLoading(true);
    const response = await fetch('/api/platform/whatsapp-api');
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) setError(payload.error ?? 'Não foi possível carregar a gestão da Minha API.');
    else { setPlans(payload.plans ?? []); setResellers(payload.resellers ?? []); setError(''); }
    setLoading(false);
  }

  useEffect(() => { void load(); }, []);

  if (loading) return <div className="flex h-96 items-center justify-center"><Clock className="size-6 animate-spin text-muted-foreground" /></div>;
  if (error) return <Card><CardContent className="py-10 text-center text-destructive">{error}</CardContent></Card>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="mb-2 flex items-center gap-2"><Badge className="gap-1 bg-orange-500/10 text-orange-600"><Radio className="size-3" /> Produto API WhatsApp</Badge><span className="text-xs text-muted-foreground">minhaapi.wootech.com.br</span></div>
          <h1 className="text-2xl font-bold tracking-tight">Gestão da Minha API</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">Planos, limites e revendas exclusivamente da API WhatsApp. Esta área não altera os planos do CRM.</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()} className="gap-2"><RefreshCw className="size-4" /> Atualizar</Button>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {plans.map((plan) => {
          const limit = plan.whatsapp_api_plan_limits?.[0];
          return <Card key={plan.id} className="border-orange-500/20">
            <CardHeader><div className="flex items-center justify-between gap-2"><CardTitle className="text-base">{plan.name}</CardTitle><Badge variant="outline">{plan.code}</Badge></div><CardDescription>{plan.description}</CardDescription></CardHeader>
            <CardContent className="space-y-2 text-sm"><div className="text-2xl font-bold">R$ {(plan.price_cents / 100).toFixed(2).replace('.', ',')}<span className="text-xs font-normal text-muted-foreground">/{plan.interval === 'month' ? 'mês' : 'ano'}</span></div><div className="space-y-1 text-muted-foreground"><p>{limit?.max_messages_monthly.toLocaleString('pt-BR')} mensagens/mês</p><p>{limit?.max_channels} número(s) · {limit?.max_requests_per_minute} req/min</p><p>{limit?.max_webhooks} webhook(s)</p></div></CardContent>
          </Card>;
        })}
      </div>

      <Card><CardHeader><CardTitle className="flex items-center gap-2 text-lg"><Building2 className="size-5" /> Revendas habilitadas para Minha API</CardTitle><CardDescription>O parceiro pode revender a API sem receber os planos ou módulos do CRM.</CardDescription></CardHeader><CardContent>
        {resellers.length === 0 ? <div className="py-8 text-center text-sm text-muted-foreground">Nenhuma revenda cadastrada.</div> : <div className="space-y-3">{resellers.map((reseller) => { const setting = reseller.whatsapp_api_reseller_settings?.[0]; return <div key={reseller.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"><div><p className="font-medium">{reseller.name}</p><p className="text-xs text-muted-foreground">{reseller.slug}</p></div><div className="flex items-center gap-2 text-xs"><Badge variant="outline">{setting?.whatsapp_api_plans?.name ?? 'API não habilitada'}</Badge>{setting ? <Badge className="gap-1 bg-emerald-500/10 text-emerald-600"><CheckCircle2 className="size-3" /> {setting.margin_percent}% margem</Badge> : <Badge variant="secondary">Aguardando configuração</Badge>}</div></div>; })}</div>}
      </CardContent></Card>

      <div className="flex items-center gap-2 rounded-lg border border-orange-500/20 bg-orange-500/5 p-4 text-sm text-muted-foreground"><ShieldCheck className="size-5 shrink-0 text-orange-500" /><span>O cliente final acessa somente <strong>https://minhaapi.wootech.com.br</strong>. O Mega Admin continua em <strong>/platform</strong> e esta tela em <strong>/platform/whatsapp-api</strong>.</span></div>
    </div>
  );
}
