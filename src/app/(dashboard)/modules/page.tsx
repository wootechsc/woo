'use client';

import Link from 'next/link';
import {
  ArrowRight,
  Boxes,
  Building2,
  Car,
  Gavel,
  HeartPulse,
  Scissors,
  Settings,
  Store,
} from 'lucide-react';
import { useAuth } from '@/hooks/use-auth';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { VERTICAL_MODULES, type VerticalModuleCode } from '@/lib/verticals/catalog';

const icons: Record<VerticalModuleCode, typeof Building2> = {
  real_estate: Building2,
  medical_clinic: HeartPulse,
  medical_clinic_commercial: HeartPulse,
  legal_services: Gavel,
  automotive: Car,
  barbershop: Scissors,
  construction_store: Store,
};

export default function ModulesPage() {
  const { hasActiveModule, canEditSettings } = useAuth();
  const visibleModules = VERTICAL_MODULES.filter((mod) =>
    hasActiveModule(mod.code)
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Módulos do negócio</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Módulos especializados habilitados para o nicho da sua empresa.
          </p>
        </div>
        {canEditSettings ? (
          <Link href="/settings/segment">
            <Button variant="outline" size="sm" className="gap-2">
              <Settings className="size-4" />
              Gerenciar módulos
            </Button>
          </Link>
        ) : null}
      </div>

      {visibleModules.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <div className="mb-3 flex size-12 items-center justify-center rounded-xl bg-muted text-muted-foreground">
              <Boxes className="size-6" />
            </div>
            <h2 className="text-base font-semibold">
              Nenhum módulo vertical ativo no momento
            </h2>
            <p className="mt-1 max-w-md text-sm text-muted-foreground">
              Os módulos especializados por nicho (como ImobIA, ClínicaIA, AdvogadoIA, AutoIA ou BarbeariaIA) estão ocultos para manter seu menu enxuto.
            </p>
            {canEditSettings ? (
              <Link href="/settings/segment" className="mt-4">
                <Button size="sm">Ativar módulo em Configurações</Button>
              </Link>
            ) : null}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {visibleModules.map((module) => {
            const Icon = icons[module.code] ?? Boxes;
            return (
              <Link
                href={`/modules/${module.slug}`}
                key={module.code}
                className="group"
              >
                <Card className="h-full transition-colors group-hover:border-primary/50">
                  <CardHeader className="flex flex-row items-start justify-between gap-4">
                    <div>
                      <div className="mb-3 flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Icon className="size-5" />
                      </div>
                      <CardTitle>{module.name}</CardTitle>
                    </div>
                    <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-1" />
                  </CardHeader>
                  <CardContent>
                    <p className="text-sm text-muted-foreground">
                      {module.description}
                    </p>
                    <p className="mt-4 text-xs font-medium text-primary">
                      Cadastrar {module.recordLabel}s
                    </p>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
