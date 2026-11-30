'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/use-auth';
import type {
  Reseller,
  ResellerManagedCompany,
  ResellerMember,
} from '@/lib/resellers/types';
import {
  Building,
  ShieldCheck,
  Clock,
  Briefcase,
  Wand2,
  ArrowRight,
  KeyRound,
  CreditCard,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { InfraPanel } from '@/components/reseller/infra-panel';
import { BrandingPanel } from '@/components/reseller/branding-panel';
import { CreateCompanyDialog } from '@/components/reseller/create-company-dialog';
import { PlanManagementPanel } from '@/components/plans/plan-management-panel';
import { ModuleManagementPanel } from '@/components/reseller/module-management-panel';
import { EditCompanyDialog } from '@/components/reseller/edit-company-dialog';

export default function ResellerPortalPage() {
  const t = useTranslations('Reseller.page');
  const { user, enterTenant } = useAuth();
  const searchParams = useSearchParams();

  const [loading, setLoading] = useState(true);
  const [partner, setPartner] = useState<{
    reseller: Reseller;
    membership: ResellerMember;
  } | null>(null);
  const [companies, setCompanies] = useState<ResellerManagedCompany[]>([]);
  const [enteringId, setEnteringId] = useState<string | null>(null);
  const [togglingMedicalId, setTogglingMedicalId] = useState<string | null>(null);
  const [editingCompany, setEditingCompany] = useState<ResellerManagedCompany | null>(null);

  const handleToggleMedicalModule = async (company: ResellerManagedCompany) => {
    setTogglingMedicalId(company.id);
    try {
      const res = await fetch(`/api/reseller/companies/${company.id}/modules`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !company.medicalClinicCommercialEnabled }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Não foi possível alterar o módulo.');
      setCompanies((current) => current.map((item) => item.id === company.id ? { ...item, medicalClinicCommercialEnabled: Boolean(data.enabled) } : item));
      toast.success(Boolean(data.enabled) ? 'Clínica Comercial IA ativada.' : 'Clínica Comercial IA desativada.');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Não foi possível alterar o módulo.'); }
    finally { setTogglingMedicalId(null); }
  };

  const handleEnterTenant = async (id: string, name: string) => {
    try {
      setEnteringId(id);
      await enterTenant(id, name);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Não foi possível acessar a conta.'
      );
      console.error('[ResellerPortalPage] enterTenant error:', err);
    } finally {
      setEnteringId(null);
    }
  };

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);

    try {
      const res = await fetch('/api/reseller/portal', { cache: 'no-store' });
      if (!res.ok) {
        setPartner(null);
        setCompanies([]);
      } else {
        const data = (await res.json()) as {
          reseller: Reseller;
          membership: ResellerMember;
          companies: ResellerManagedCompany[];
        };
        setPartner({ reseller: data.reseller, membership: data.membership });
        setCompanies(data.companies ?? []);
      }
    } catch {
      setPartner(null);
      setCompanies([]);
    }

    setLoading(false);
  }, [user]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (loading) {
    return (
      <div className="flex h-96 items-center justify-center">
        <Clock className="text-muted-foreground h-6 w-6 animate-spin" />
      </div>
    );
  }

  if (!partner) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <div className="bg-muted text-muted-foreground mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl">
          <Briefcase className="h-7 w-7" />
        </div>
        <h1 className="text-foreground text-2xl font-bold">
          {t('restrictedTitle')}
        </h1>
        <p className="text-muted-foreground mt-2">{t('restrictedDesc')}</p>
      </div>
    );
  }

  const isSuperAdmin = partner.membership.role === 'super_admin';
  const needsOnboarding =
    isSuperAdmin && partner.reseller.branding?.onboarding_completed === false;
  const requestedSection = searchParams.get('section');
  const activeSection = requestedSection === 'clients' || requestedSection === 'plans' || requestedSection === 'modules' || requestedSection === 'settings' || requestedSection === 'branding' || requestedSection === 'infra'
    ? requestedSection
    : 'overview';
  const sectionTitle = activeSection === 'overview'
    ? (partner.reseller.branding?.brand_name || partner.reseller.name)
    : activeSection === 'clients'
      ? 'Empresas clientes'
      : activeSection === 'plans'
        ? 'Planos e funções'
        : activeSection === 'modules'
          ? 'Módulos'
          : 'Configurações';

  return (
    <div className="space-y-8 p-6">
      {/* Header */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-foreground text-2xl font-bold tracking-tight">
              {sectionTitle}
            </h1>
            <Badge
              variant="outline"
              className="bg-primary/10 text-primary border-primary/20 text-xs uppercase"
            >
              {isSuperAdmin ? t('roleSuperAdmin') : t('roleSupport')}
            </Badge>
          </div>
          <p className="text-muted-foreground">{t('subtitle')}</p>
        </div>

        <div className="flex items-center gap-2">
          {isSuperAdmin && (
            <Link href="/reseller?section=settings">
              <Button variant="outline" size="sm" className="gap-1.5">
                <Wand2 className="text-primary size-3.5" />
                <span>Assistente de configuração</span>
              </Button>
            </Link>
          )}
          {isSuperAdmin && activeSection === 'clients' && <CreateCompanyDialog onCreated={loadData} />}
        </div>
      </div>

      {/* Onboarding Invitation Banner */}
      {needsOnboarding && activeSection === 'overview' && (
        <div className="border-primary/30 bg-primary/5 flex flex-col items-start justify-between gap-4 rounded-xl border p-4 shadow-xs sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <div className="bg-primary/10 text-primary flex size-10 items-center justify-center rounded-lg">
              <Wand2 className="size-5" />
            </div>
            <div>
              <h3 className="text-foreground font-semibold">
                Configure sua Marca White-Label
              </h3>
              <p className="text-muted-foreground text-xs">
                Personalize o nome da plataforma, logo, paleta de cores e valide
                a conexão do seu Supabase e MinIO isolados.
              </p>
            </div>
          </div>
          <Link href="/reseller/onboarding">
            <Button size="sm" className="shrink-0 gap-1.5">
              <span>Iniciar Onboarding</span>
              <ArrowRight className="size-3.5" />
            </Button>
          </Link>
        </div>
      )}

      <div className="space-y-6">
        {activeSection === 'overview' && <>
          <div className="grid gap-4 md:grid-cols-2">
            <Card className="border-border bg-card">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-muted-foreground text-sm font-medium">
                  {t('companiesTitle')}
                </CardTitle>
                <Building className="text-primary h-4 w-4" />
              </CardHeader>
              <CardContent>
                <div className="text-foreground text-2xl font-bold">
                  {companies.length}
                </div>
                <p className="text-muted-foreground text-xs">
                  {t('companiesDesc')}
                </p>
              </CardContent>
            </Card>

            <Card className="border-border bg-card">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-muted-foreground text-sm font-medium">
                  {t('partnerLicenseTitle')}
                </CardTitle>
                <ShieldCheck className="h-4 w-4 text-emerald-500" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-emerald-500 capitalize">
                  {partner.reseller.status === 'active' ? 'Ativo' : partner.reseller.status === 'suspended' ? 'Suspenso' : 'Período de teste'}
                </div>
                <p className="text-muted-foreground text-xs">
                  {t('partnerLicenseDesc')}
                </p>
              </CardContent>
            </Card>
          </div>

          <Card className="border-border bg-card">
            <CardHeader>
              <CardTitle className="text-lg">{t('clientsTitle')}</CardTitle>
              <CardDescription>{t('clientsDesc')}</CardDescription>
            </CardHeader>
            <CardContent>
              {companies.length === 0 ? (
                <div className="text-muted-foreground py-8 text-center text-sm">
                  {t('clientsEmpty')}
                </div>
              ) : (
                <div className="divide-border divide-y">
                  {companies.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between py-3.5"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="text-foreground font-semibold">
                            {c.name}
                          </span>
                          <Badge
                            variant="secondary"
                            className="text-xs capitalize"
                          >
                            {c.segment}
                          </Badge>
                        </div>
                        <p className="text-muted-foreground text-xs">
                          {t('createdAt', {
                            date: new Date(c.createdAt).toLocaleDateString(),
                          })}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <Badge
                          className={
                            c.subscriptionStatus === 'active'
                              ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-600'
                              : 'bg-muted text-muted-foreground'
                          }
                        >
                          {c.subscriptionStatus === 'active' ? 'Ativo' : c.subscriptionStatus === 'suspended' ? 'Suspenso' : c.subscriptionStatus === 'trial' ? 'Período de teste' : t('subscriptionFallback')}
                        </Badge>
                        <Button
                          size="sm"
                          onClick={() => handleEnterTenant(c.id, c.name)}
                          disabled={enteringId === c.id}
                          className="h-8 cursor-pointer gap-1.5 bg-amber-500 px-3 text-xs font-medium text-white shadow-xs hover:bg-amber-600"
                          title={`Entrar na conta de ${c.name} (Chave de Parceiro)`}
                        >
                          {enteringId === c.id ? (
                            <Clock className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <KeyRound className="h-3.5 w-3.5" />
                          )}
                          <span>Acessar</span>
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => handleToggleMedicalModule(c)} disabled={togglingMedicalId === c.id} className="h-8 gap-1.5 text-xs">
                          {togglingMedicalId === c.id ? <Clock className="size-3.5 animate-spin" /> : null}
                          {c.medicalClinicCommercialEnabled ? 'Clínica IA ativa' : 'Ativar Clínica IA'}
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </>}

        {activeSection === 'clients' && <>
          <Card className="border-border bg-card"><CardHeader><CardTitle>{t('clientsTitle')}</CardTitle><CardDescription>{t('clientsDesc')}</CardDescription></CardHeader><CardContent>{companies.length === 0 ? <div className="text-muted-foreground py-8 text-center text-sm">{t('clientsEmpty')}</div> : <div className="divide-border divide-y">{companies.map((c) => <div key={c.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"><div><div className="flex items-center gap-2"><span className="font-semibold">{c.name}</span><Badge variant="secondary" className="text-xs capitalize">{c.segment}</Badge></div><p className="text-muted-foreground text-xs">{t('createdAt', { date: new Date(c.createdAt).toLocaleDateString() })}</p></div><div className="flex items-center gap-3"><Badge className="border-emerald-500/20 bg-emerald-500/10 text-emerald-600">{c.subscriptionStatus === 'active' ? 'Ativo' : c.subscriptionStatus === 'suspended' ? 'Suspenso' : c.subscriptionStatus === 'trial' ? 'Período de teste' : t('subscriptionFallback')}</Badge><Button size="sm" variant="outline" onClick={() => handleToggleMedicalModule(c)} disabled={togglingMedicalId === c.id} className="h-8 text-xs">{c.medicalClinicCommercialEnabled ? 'Clínica IA ativa' : 'Ativar Clínica IA'}</Button><Button size="sm" variant="outline" onClick={() => setEditingCompany(c)} className="h-8 text-xs">Editar</Button><Button size="sm" onClick={() => handleEnterTenant(c.id, c.name)} disabled={enteringId === c.id} className="gap-1.5 bg-amber-500 text-xs text-white hover:bg-amber-600"><KeyRound className="size-3.5" />Acessar</Button></div></div>)}</div>}</CardContent></Card>
          <EditCompanyDialog company={editingCompany} open={Boolean(editingCompany)} onOpenChange={(open) => { if (!open) setEditingCompany(null); }} onSaved={loadData} />
        </>}

        {activeSection === 'plans' && <PlanManagementPanel />}

        {activeSection === 'modules' && <ModuleManagementPanel />}

        {activeSection === 'settings' && <div className="grid gap-8">
          <BrandingPanel canEdit={isSuperAdmin} />
          <InfraPanel canEdit={isSuperAdmin} />
          <Card className="border-border bg-card"><CardHeader><CardTitle className="flex items-center gap-2"><CreditCard className="size-5 text-primary" />APIs e formas de pagamento</CardTitle><CardDescription>Conecte os provedores usados pela sua revenda e mantenha as credenciais isoladas por tenant.</CardDescription></CardHeader><CardContent><Link href="/settings/integrations"><Button variant="outline">Abrir Central de Integrações</Button></Link></CardContent></Card>
        </div>}
      </div>
    </div>
  );
}
