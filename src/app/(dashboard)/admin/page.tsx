'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/use-auth';
import { fetchAccountMembers } from '@/lib/account/members';
import { createClient } from '@/lib/supabase/client';
import {
  ShieldCheck,
  Building,
  Users,
  Smartphone,
  GitBranch,
  Zap,
  ArrowRight,
  Clock,
  Sparkles,
  Bot,
  Workflow,
  Radio,
  Settings,
  Lock,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { MembersTab } from '@/components/settings/members-tab';

interface CompanyOverviewStats {
  channelsCount: number;
  membersCount: number;
  dealsCount: number;
  automationsCount: number;
}

export default function CompanyAdminPage() {
  const router = useRouter();
  const {
    account,
    accountRole,
    canManageMembers,
    profileLoading,
  } = useAuth();
  const supabase = createClient();

  const [stats, setStats] = useState<CompanyOverviewStats>({
    channelsCount: 0,
    membersCount: 0,
    dealsCount: 0,
    automationsCount: 0,
  });

  const loadStats = useCallback(async () => {
    if (!account?.id) return;

    try {
      const [
        { count: chCount },
        visibleMembers,
        { count: dCount },
        { count: aCount },
      ] = await Promise.all([
        supabase
          .from('whatsapp_channels')
          .select('*', { count: 'exact', head: true })
          .eq('account_id', account.id),
        fetchAccountMembers(),
        supabase
          .from('deals')
          .select('*', { count: 'exact', head: true })
          .eq('account_id', account.id),
        supabase
          .from('automations')
          .select('*', { count: 'exact', head: true })
          .eq('account_id', account.id),
      ]);

      setStats({
        channelsCount: chCount ?? 0,
        membersCount: visibleMembers.length || 1,
        dealsCount: dCount ?? 0,
        automationsCount: aCount ?? 0,
      });
    } catch (err) {
      console.warn('[CompanyAdminPage] loadStats warning:', err);
    } finally {
    }
  }, [account?.id, supabase]);

  useEffect(() => {
    if (!profileLoading && canManageMembers) {
      loadStats();
    }
  }, [profileLoading, canManageMembers, loadStats]);

  if (profileLoading) {
    return (
      <div className="flex h-96 items-center justify-center">
        <Clock className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  // Security gate: non-admin operators are blocked
  if (!canManageMembers) {
    return (
      <div className="mx-auto max-w-2xl py-16 px-4 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
          <Lock className="h-7 w-7" />
        </div>
        <h1 className="text-2xl font-bold text-foreground">Acesso Restrito</h1>
        <p className="mt-2 text-muted-foreground">
          O Painel Administrativo é exclusivo para o Administrador e Proprietário da organização.
          Como operador, sua área de trabalho operacional é a Caixa de Entrada.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Button onClick={() => router.push('/inbox')} className="gap-2">
            Ir para Atendimento (/inbox)
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8 p-6">
      {/* Executive Header */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between border-b border-border pb-6">
        <div>
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-6 w-6 text-primary" />
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              {account?.name ?? 'Minha Organização'}
            </h1>
            <Badge variant="outline" className="text-xs uppercase bg-primary/10 text-primary border-primary/20">
              {accountRole === 'owner' ? 'Proprietário' : 'Administrador'}
            </Badge>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Painel Executivo: Governança da equipe, canais WhatsApp, esteira comercial e automações corporativas.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/dashboard"
            className={buttonVariants({ variant: 'outline', size: 'sm', className: 'gap-1.5' })}
          >
            <Building className="h-4 w-4 text-primary" />
            Dashboard Comercial
          </Link>
          <Link
            href="/channels"
            className={buttonVariants({ size: 'sm', className: 'gap-1.5 bg-primary text-primary-foreground' })}
          >
            <Smartphone className="h-4 w-4" />
            Canais WhatsApp
          </Link>
        </div>
      </div>

      {/* KPI Overview Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="border-border bg-card hover:border-primary/40 transition-colors">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Canais WhatsApp
            </CardTitle>
            <Smartphone className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="flex items-baseline justify-between">
              <div className="text-2xl font-bold text-foreground">{stats.channelsCount}</div>
              <Badge className="bg-emerald-500/10 text-emerald-500 text-[10px] border-emerald-500/20">
                {stats.channelsCount > 0 ? 'Conectado' : 'Aguardando'}
              </Badge>
            </div>
            <Link
              href="/channels"
              className="mt-2 inline-flex items-center text-xs text-primary hover:underline gap-1"
            >
              Conectar linha QR ou Meta API <ArrowRight className="h-3 w-3" />
            </Link>
          </CardContent>
        </Card>

        <Card className="border-border bg-card hover:border-primary/40 transition-colors">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Equipe Ativa
            </CardTitle>
            <Users className="h-4 w-4 text-emerald-500" />
          </CardHeader>
          <CardContent>
            <div className="flex items-baseline justify-between">
              <div className="text-2xl font-bold text-foreground">{stats.membersCount}</div>
              <span className="text-xs text-muted-foreground">Usuários</span>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Administradores, agentes e visualizadores.
            </p>
          </CardContent>
        </Card>

        <Card className="border-border bg-card hover:border-primary/40 transition-colors">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Funil Comercial
            </CardTitle>
            <GitBranch className="h-4 w-4 text-blue-500" />
          </CardHeader>
          <CardContent>
            <div className="flex items-baseline justify-between">
              <div className="text-2xl font-bold text-foreground">{stats.dealsCount}</div>
              <span className="text-xs text-muted-foreground">Oportunidades</span>
            </div>
            <Link
              href="/pipelines"
              className="mt-2 inline-flex items-center text-xs text-primary hover:underline gap-1"
            >
              Abrir Kanban de Vendas <ArrowRight className="h-3 w-3" />
            </Link>
          </CardContent>
        </Card>

        <Card className="border-border bg-card hover:border-primary/40 transition-colors">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Automações & IA
            </CardTitle>
            <Zap className="h-4 w-4 text-amber-500" />
          </CardHeader>
          <CardContent>
            <div className="flex items-baseline justify-between">
              <div className="text-2xl font-bold text-foreground">{stats.automationsCount}</div>
              <Badge className="bg-amber-500/10 text-amber-500 text-[10px] border-amber-500/20">
                Hermes IA
              </Badge>
            </div>
            <Link
              href="/automations"
              className="mt-2 inline-flex items-center text-xs text-primary hover:underline gap-1"
            >
              Configurar fluxos e gatilhos <ArrowRight className="h-3 w-3" />
            </Link>
          </CardContent>
        </Card>
      </div>

      {/* Tabs: Equipe & Roster | Gestão & Atalhos */}
      <Tabs defaultValue="team" className="w-full">
        <TabsList className="bg-muted p-1">
          <TabsTrigger value="team" className="gap-2">
            <Users className="h-4 w-4" />
            Gestão da Equipe & Convites
          </TabsTrigger>
          <TabsTrigger value="shortcuts" className="gap-2">
            <Sparkles className="h-4 w-4" />
            Módulos Administrativos
          </TabsTrigger>
        </TabsList>

        <TabsContent value="team" className="pt-4">
          <MembersTab />
        </TabsContent>

        <TabsContent value="shortcuts" className="pt-4">
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            <Card className="border-border bg-card">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Smartphone className="h-5 w-5 text-primary" />
                  <CardTitle className="text-base">Central de Canais WhatsApp</CardTitle>
                </div>
                <CardDescription>
                  WABA Meta Cloud API oficial e conexão QR via WooChat API.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Link href="/channels" className={buttonVariants({ variant: 'outline', size: 'sm', className: 'w-full' })}>
                  Acessar Canais
                </Link>
              </CardContent>
            </Card>

            <Card className="border-border bg-card">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Bot className="h-5 w-5 text-purple-500" />
                  <CardTitle className="text-base">IA Hermes & Auto-Resposta</CardTitle>
                </div>
                <CardDescription>
                  Configure a inteligência artificial para atendimento, qualificação e suporte.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Link href="/agents" className={buttonVariants({ variant: 'outline', size: 'sm', className: 'w-full' })}>
                  Configurar Agentes IA
                </Link>
              </CardContent>
            </Card>

            <Card className="border-border bg-card">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Workflow className="h-5 w-5 text-blue-500" />
                  <CardTitle className="text-base">Construtor de Fluxos Visual</CardTitle>
                </div>
                <CardDescription>
                  Editor de árvores de decisão e jornadas interativas para WhatsApp.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Link href="/flows" className={buttonVariants({ variant: 'outline', size: 'sm', className: 'w-full' })}>
                  Abrir Construtor de Fluxos
                </Link>
              </CardContent>
            </Card>

            <Card className="border-border bg-card">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Radio className="h-5 w-5 text-emerald-500" />
                  <CardTitle className="text-base">Disparos em Massa</CardTitle>
                </div>
                <CardDescription>
                  Envios em lote com templates oficiais da Meta e agendamento.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Link href="/broadcasts" className={buttonVariants({ variant: 'outline', size: 'sm', className: 'w-full' })}>
                  Ver Disparos
                </Link>
              </CardContent>
            </Card>

            <Card className="border-border bg-card">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Settings className="h-5 w-5 text-muted-foreground" />
                  <CardTitle className="text-base">Configurações Gerais</CardTitle>
                </div>
                <CardDescription>
                  Segmento de mercado, campos personalizados, tags e chaves de API.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Link href="/settings" className={buttonVariants({ variant: 'outline', size: 'sm', className: 'w-full' })}>
                  Ajustes da Empresa
                </Link>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
