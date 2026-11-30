'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import Link from 'next/link';
import {
  ShieldAlert,
  Building2,
  CreditCard,
  Radio,
  Clock,
  Layers,
  KeyRound,
  Users,
  Activity,
  Server,
  Network,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

interface PlatformMetric {
  totalAccounts: number;
  activeSubscriptions: number;
  totalChannels: number;
}

export default function PlatformAdminPage() {
  const {
    user,
    isMegaAdmin: authIsMegaAdmin,
    loading: authLoading,
  } = useAuth();
  const supabase = createClient();

  const [loading, setLoading] = useState(true);
  const [isMegaAdmin, setIsMegaAdmin] = useState(false);
  const [metrics, setMetrics] = useState<PlatformMetric>({
    totalAccounts: 0,
    activeSubscriptions: 0,
    totalChannels: 0,
  });
  const [resellersCount, setResellersCount] = useState(0);

  useEffect(() => {
    async function loadPlatformData() {
      if (!user) return;
      setLoading(true);

      const { data: member } = await supabase
        .from('platform_members')
        .select('role')
        .eq('user_id', user.id)
        .maybeSingle();

      const userIsMega =
        (member && member.role === 'mega_admin') || authIsMegaAdmin;

      if (userIsMega) {
        setIsMegaAdmin(true);

        const { count: accountsCount } = await supabase
          .from('accounts')
          .select('*', { count: 'exact', head: true });

        const { count: subsCount } = await supabase
          .from('subscriptions')
          .select('*', { count: 'exact', head: true })
          .eq('status', 'active');

        const { count: channelsCount } = await supabase
          .from('whatsapp_channels')
          .select('*', { count: 'exact', head: true });

        const { count: resCount } = await supabase
          .from('resellers')
          .select('*', { count: 'exact', head: true });

        setMetrics({
          totalAccounts: accountsCount ?? 0,
          activeSubscriptions: subsCount ?? 0,
          totalChannels: channelsCount ?? 0,
        });

        setResellersCount(resCount ?? 0);
      } else {
        setIsMegaAdmin(false);
      }

      setLoading(false);
    }

    loadPlatformData();
  }, [user, supabase, authIsMegaAdmin]);

  if (loading || authLoading) {
    return (
      <div className="flex h-96 items-center justify-center">
        <Clock className="text-muted-foreground h-6 w-6 animate-spin" />
      </div>
    );
  }

  if (!isMegaAdmin) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <div className="bg-destructive/10 text-destructive mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl">
          <ShieldAlert className="h-7 w-7" />
        </div>
        <h1 className="text-foreground text-2xl font-bold">
          Acesso Restrito ao Mega Admin
        </h1>
        <p className="text-muted-foreground mt-2">
          Esta área é restrita a administradores globais da infraestrutura SaaS
          Wootech.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Global Metrics Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="border-border bg-card">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-muted-foreground text-xs font-medium">
              Total de Contas (Tenants)
            </CardTitle>
            <Users className="text-primary h-4 w-4" />
          </CardHeader>
          <CardContent>
            <div className="text-foreground text-2xl font-bold">
              {metrics.totalAccounts}
            </div>
            <p className="text-muted-foreground mt-1 text-xs">
              Empresas registradas no cluster
            </p>
          </CardContent>
        </Card>

        <Card className="border-border bg-card">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-muted-foreground text-xs font-medium">
              Revendas White Label
            </CardTitle>
            <Building2 className="h-4 w-4 text-emerald-500" />
          </CardHeader>
          <CardContent>
            <div className="text-foreground text-2xl font-bold">
              {resellersCount}
            </div>
            <p className="text-muted-foreground mt-1 text-xs">
              Parceiros com portal ativo
            </p>
          </CardContent>
        </Card>

        <Card className="border-border bg-card">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-muted-foreground text-xs font-medium">
              Assinaturas Ativas
            </CardTitle>
            <CreditCard className="h-4 w-4 text-blue-500" />
          </CardHeader>
          <CardContent>
            <div className="text-foreground text-2xl font-bold">
              {metrics.activeSubscriptions}
            </div>
            <p className="text-muted-foreground mt-1 text-xs">
              Planos adimplentes
            </p>
          </CardContent>
        </Card>

        <Card className="border-border bg-card">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-muted-foreground text-xs font-medium">
              Canais WhatsApp Conectados
            </CardTitle>
            <Radio className="h-4 w-4 text-amber-500" />
          </CardHeader>
          <CardContent>
            <div className="text-foreground text-2xl font-bold">
              {metrics.totalChannels}
            </div>
            <p className="text-muted-foreground mt-1 text-xs">
              Instâncias WooChat API & Meta Cloud
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Cluster Swarm & Network Health Card */}
      <Card className="border-border bg-card">
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <Server className="text-primary h-5 w-5" />
              <div>
                <CardTitle className="text-base font-semibold">
                  Infraestrutura Docker Swarm & Rede Overlay
                </CardTitle>
                <CardDescription className="text-xs">
                  Topologia de microsserviços rodando no cluster de produção
                  core.wootech.com.br
                </CardDescription>
              </div>
            </div>
            <Badge className="gap-1.5 self-start border-emerald-500/30 bg-emerald-500/10 text-emerald-600 sm:self-center dark:text-emerald-400">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
              Cluster Operacional
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 pt-2 sm:grid-cols-2 lg:grid-cols-4">
            <div className="border-border/60 bg-muted/30 space-y-1 rounded-lg border p-3">
              <div className="text-muted-foreground flex items-center gap-1.5 text-xs">
                <Network className="text-primary h-3.5 w-3.5" />
                <span>Rede Overlay</span>
              </div>
              <p className="text-foreground text-sm font-bold">woo-network</p>
              <p className="text-muted-foreground truncate font-mono text-[11px]">
                ID: 90dc9qtro0euu4ype94xoawb7
              </p>
            </div>

            <div className="border-border/60 bg-muted/30 space-y-1 rounded-lg border p-3">
              <div className="text-muted-foreground flex items-center gap-1.5 text-xs">
                <Server className="h-3.5 w-3.5 text-blue-500" />
                <span>Nó Gerenciador</span>
              </div>
              <p className="text-foreground text-sm font-bold">woo-core-01</p>
              <p className="text-muted-foreground text-[11px]">
                Portainer Swarm Manager
              </p>
            </div>

            <div className="border-border/60 bg-muted/30 space-y-1 rounded-lg border p-3">
              <div className="text-muted-foreground flex items-center gap-1.5 text-xs">
                <Radio className="h-3.5 w-3.5 text-emerald-500" />
                <span>WhatsApp Engine</span>
              </div>
              <p className="text-foreground text-sm font-bold">
                WooChat API :3000
              </p>
              <p className="text-muted-foreground text-[11px]">
                Conexão WhatsApp QR Code
              </p>
            </div>

            <div className="border-border/60 bg-muted/30 space-y-1 rounded-lg border p-3">
              <div className="text-muted-foreground flex items-center gap-1.5 text-xs">
                <Activity className="h-3.5 w-3.5 text-amber-500" />
                <span>Motor VoIP / Voz</span>
              </div>
              <p className="text-foreground text-sm font-bold">
                Voz: indisponível
              </p>
              <p className="text-muted-foreground text-[11px]">
                WebRTC Calling Daemon
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Modules Quick Navigation Hub */}
      <div className="grid gap-6 md:grid-cols-2">
        {/* Module 1: Revendas Parceiras */}
        <Card className="border-border bg-card flex flex-col justify-between">
          <CardHeader>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Building2 className="text-primary h-5 w-5" />
                <CardTitle className="text-lg">
                  Revendas Parceiras (White Label)
                </CardTitle>
              </div>
              <Badge variant="outline" className="text-xs font-semibold">
                {resellersCount} Parceiro(s)
              </Badge>
            </div>
            <CardDescription className="mt-1 text-xs">
              Cadastre novas organizações parceiras para revender a plataforma
              com domínio e marca próprios.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="border-border/50 bg-muted/20 text-muted-foreground space-y-1.5 rounded-lg border p-3 text-xs">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                <span>
                  Isolamento total de base por tenancy com `reseller_id`
                </span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                <span>
                  Provisionamento automático de contas clientes e
                  administradores
                </span>
              </div>
            </div>
            <Link href="/platform/resellers" className="block w-full">
              <Button variant="default" className="w-full gap-2 text-xs">
                <span>Abrir Gestão de Revendas</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </CardContent>
        </Card>

        {/* Module 2: Licenças & Stacks */}
        <Card className="border-border bg-card flex flex-col justify-between">
          <CardHeader>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="text-primary h-5 w-5" />
                <CardTitle className="text-lg">
                  Licenças Criptográficas & Stacks
                </CardTitle>
              </div>
              <Badge variant="outline" className="text-xs font-semibold">
                Ed25519 & Swarm
              </Badge>
            </div>
            <CardDescription className="mt-1 text-xs">
              Gere chaves de ativação offline, gerencie nós do cluster e
              provisione ambientes dedicados.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="border-border/50 bg-muted/20 text-muted-foreground space-y-1.5 rounded-lg border p-3 text-xs">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                <span>
                  Assinatura de licenças de 30/90/365 dias ou Vitalícia
                </span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                <span>Heartbeat automático e revogação remota de nós</span>
              </div>
            </div>
            <Link href="/platform/licenses" className="block w-full">
              <Button variant="default" className="w-full gap-2 text-xs">
                <span>Abrir Licenças & Clusters</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </CardContent>
        </Card>

        {/* Module 3: Planos & Cotas */}
        <Card className="border-border bg-card flex flex-col justify-between">
          <CardHeader>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers className="text-primary h-5 w-5" />
                <CardTitle className="text-lg">
                  Planos Oficiais & Cotas
                </CardTitle>
              </div>
              <Badge variant="outline" className="text-xs font-semibold">
                Starter / Pro / Enterprise
              </Badge>
            </div>
            <CardDescription className="mt-1 text-xs">
              Configuração central de cotas de usuários, números de WhatsApp,
              contatos e limites de IA.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="border-border/50 bg-muted/20 text-muted-foreground space-y-1.5 rounded-lg border p-3 text-xs">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                <span>
                  Controle rigoroso no middleware de rotas e envio de mensagens
                </span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                <span>
                  Políticas de upgrade e expansão de capacidade por tenant
                </span>
              </div>
            </div>
            <Link href="/platform/plans" className="block w-full">
              <Button variant="default" className="w-full gap-2 text-xs">
                <span>Ver Planos & Cotas</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </CardContent>
        </Card>

        {/* Module 4: Tenants & Governança */}
        <Card className="border-border bg-card flex flex-col justify-between">
          <CardHeader>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="text-primary h-5 w-5" />
                <CardTitle className="text-lg">
                  Usuários Diretos, Planos & Contas
                </CardTitle>
              </div>
              <Badge variant="outline" className="text-xs font-semibold">
                {metrics.totalAccounts} Ativos
              </Badge>
            </div>
            <CardDescription className="mt-1 text-xs">
              Crie usuários normais sem revenda com planos, gerencie assinaturas
              e acesse contas de clientes via chave para suporte.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="border-border/50 bg-muted/20 text-muted-foreground space-y-1.5 rounded-lg border p-3 text-xs">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                <span>
                  Abas separadas para usuários diretos e contas de revendas
                </span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                <span>
                  Botão de acesso rápido (chave) para suporte ao cliente
                </span>
              </div>
            </div>
            <Link href="/platform/tenants" className="block w-full">
              <Button variant="default" className="w-full gap-2 text-xs">
                <span>Gerenciar Usuários & Contas</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
