'use client';

import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  BookmarkCheck,
  Building2,
  Clock,
  Compass,
  ExternalLink,
  Globe,
  HelpCircle,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Plus,
  Search,
  Sliders,
  Sparkles,
  Users,
  Zap,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { PlaceSearchResult } from '@/lib/prospecting/google-maps';
import { formatCnpjMask } from '@/lib/prospecting/radar-presets';
import {
  PROVIDER_DISPLAY_NAMES,
  buildCnpjTodaySearchUrl,
  buildOverpassTurboUrl,
} from './types';

interface MapsTabProps {
  showOnboardingModal: boolean;
  setShowOnboardingModal: (v: boolean) => void;
  mapsQuery: string;
  setMapsQuery: (v: string) => void;
  mapsCity: string;
  setMapsCity: (v: string) => void;
  mapsState: string;
  setMapsState: (v: string) => void;
  mapsProvider: string;
  setMapsProvider: (v: string) => void;
  mapsLoading: boolean;
  mapsResults: PlaceSearchResult[];
  mapsNotice: string | null;
  mapsProviderUsed: string | null;
  mapsOverpassQuery: string | null;
  selectedPlaces: Record<string, boolean>;
  setSelectedPlaces: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  savingPlaces: boolean;
  savingSearch: boolean;
  onSearch: (e: React.FormEvent) => void;
  onSaveSearch: () => void;
  onImportSelected: () => void;
}

export function MapsTab({
  showOnboardingModal,
  setShowOnboardingModal,
  mapsQuery,
  setMapsQuery,
  mapsCity,
  setMapsCity,
  mapsState,
  setMapsState,
  mapsProvider,
  setMapsProvider,
  mapsLoading,
  mapsResults,
  mapsNotice,
  mapsProviderUsed,
  mapsOverpassQuery,
  selectedPlaces,
  setSelectedPlaces,
  savingPlaces,
  savingSearch,
  onSearch,
  onSaveSearch,
  onImportSelected,
}: MapsTabProps) {
  const selectedCount = Object.values(selectedPlaces).filter(Boolean).length;

  return (
    <div className="space-y-6">
      {/* Onboarding Banner */}
      <div className="relative overflow-hidden rounded-2xl border border-primary/20 bg-gradient-to-r from-primary/10 via-primary/5 to-transparent p-5 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5 max-w-3xl">
            <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-primary/15 text-primary text-xs font-semibold">
              <Sparkles className="h-3.5 w-3.5" /> Prospecção WooChat Leads
            </div>
            <h3 className="text-base font-semibold text-foreground">
              Busca Instantânea Gratuita já Ativa & Motores de Alta Escala
            </h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              O WooChat já vem pronto para você prospectar <strong className="text-foreground">sem precisar de nenhuma chave de API ou custo adicional</strong> pelo modo <span className="text-primary font-medium">WooChat Instantâneo</span>.
              Deseja alta escala, menor latência ou captura avançada de redes sociais e e-mails corporativos? Conecte os motores dedicados na Central de Integrações.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowOnboardingModal(true)}
              className="text-xs h-9 bg-background/80 hover:bg-background"
            >
              <HelpCircle className="h-3.5 w-3.5 mr-1.5 text-primary" />
              Entenda os Motores
            </Button>
            <Link href="/settings/integrations">
              <Button size="sm" className="text-xs h-9 bg-primary text-primary-foreground">
                <Sliders className="h-3.5 w-3.5 mr-1.5" />
                Gerenciar Chaves
              </Button>
            </Link>
          </div>
        </div>
      </div>

      {/* Search Card */}
      <div className="p-6 rounded-2xl border border-border/70 bg-card shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-semibold text-foreground mb-1">
              Pesquisar Estabelecimentos Comerciais
            </h2>
            <p className="text-xs text-muted-foreground">
              Localize empresas por nicho e cidade. Por padrão utiliza o motor instantâneo gratuito ou seus motores dedicados configurados na{' '}
              <Link href="/settings/integrations" className="text-primary underline">
                Central de Integrações
              </Link>
              .
            </p>
          </div>
          <div className="shrink-0">
            <select
              aria-label="Motor da busca"
              value={mapsProvider}
              onChange={(e) => setMapsProvider(e.target.value)}
              className="rounded-lg border border-input bg-background px-3 py-1.5 text-xs font-medium"
            >
              <option value="auto">Automático (WooChat Smart Router)</option>
              <option value="openstreetmap">WooChat Instantâneo (Gratuito, sem chave)</option>
              <option value="gosom">WooChat Turbo (Motor Dedicado)</option>
              <option value="scraper_kit">WooChat Deep Search (Redes Sociais & Emails)</option>
              <option value="serper">WooChat Cloud Search</option>
              <option value="google_places">WooChat Cloud Places</option>
            </select>
          </div>
        </div>

        <form onSubmit={onSearch} className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div className="sm:col-span-2 space-y-1">
            <Label htmlFor="mapsQuery" className="text-xs">
              Nicho / Segmento / Palavra-chave *
            </Label>
            <Input
              id="mapsQuery"
              placeholder="Ex: Padaria, Clínicas Médicas, Pet Shops"
              value={mapsQuery}
              onChange={(e) => setMapsQuery(e.target.value)}
              className="text-sm"
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="mapsCity" className="text-xs">Cidade</Label>
            <Input
              id="mapsCity"
              placeholder="Ex: São José, Curitiba"
              value={mapsCity}
              onChange={(e) => setMapsCity(e.target.value)}
              className="text-sm"
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="mapsState" className="text-xs">Estado (UF)</Label>
            <div className="flex gap-2">
              <Input
                id="mapsState"
                placeholder="Ex: SC, SP"
                maxLength={2}
                value={mapsState}
                onChange={(e) => setMapsState(e.target.value.toUpperCase())}
                className="text-sm uppercase w-20"
              />
              <Button type="submit" disabled={mapsLoading} className="flex-1 bg-primary text-primary-foreground">
                {mapsLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4 mr-1" />}
                Pesquisar
              </Button>
            </div>
          </div>
        </form>

        {mapsNotice && (
          <div className="mt-4 p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-700 dark:text-amber-300 flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{mapsNotice}</span>
          </div>
        )}

        <div className="mt-4 pt-3 border-t border-border/40 flex flex-wrap items-center gap-2 text-[11px]">
          <span className="text-muted-foreground font-medium mr-1">Ferramentas gratuitas integradas:</span>
          <a
            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
              [mapsQuery || 'pet shop', mapsCity, mapsState].filter(Boolean).join(' ')
            )}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-border/60 hover:bg-muted text-foreground"
          >
            <MapPin className="h-3 w-3 text-emerald-500" /> Google Maps
          </a>
          <a
            href={buildOverpassTurboUrl(mapsOverpassQuery)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-border/60 hover:bg-muted text-foreground"
          >
            <Compass className="h-3 w-3 text-primary" /> Overpass Turbo (OSM)
          </a>
          <a
            href={buildCnpjTodaySearchUrl([mapsQuery, mapsCity, mapsState].filter(Boolean).join(' '))}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-border/60 hover:bg-muted text-foreground"
          >
            <Building2 className="h-3 w-3 text-blue-500" /> CNPJ.Today
          </a>
          <a
            href={`https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(
              [mapsQuery || 'empresa', mapsCity, 'sócio proprietário'].filter(Boolean).join(' ')
            )}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-border/60 hover:bg-muted text-foreground"
          >
            <Users className="h-3 w-3 text-sky-600" /> LinkedIn Sócios
          </a>
        </div>
      </div>

      {/* Results List */}
      {mapsResults.length > 0 && (
        <div className="p-6 rounded-2xl border border-border/70 bg-card space-y-4 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-semibold text-sm text-foreground flex items-center gap-2">
                Empresas Localizadas ({mapsResults.length})
                {mapsProviderUsed && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-primary/10 text-primary font-semibold uppercase">
                    {PROVIDER_DISPLAY_NAMES[mapsProviderUsed] || mapsProviderUsed}
                  </span>
                )}
              </h3>
              <p className="text-xs text-muted-foreground">
                Selecione as empresas para importar para Leads ou salve a pesquisa completa no sistema.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  const allSelected = mapsResults.every((p) => selectedPlaces[p.placeId]);
                  if (allSelected) {
                    setSelectedPlaces({});
                  } else {
                    const all: Record<string, boolean> = {};
                    mapsResults.forEach((p) => (all[p.placeId] = true));
                    setSelectedPlaces(all);
                  }
                }}
                className="text-xs"
              >
                {mapsResults.every((p) => selectedPlaces[p.placeId])
                  ? 'Desmarcar Todas'
                  : 'Selecionar Todas'}
              </Button>

              <Button
                size="sm"
                variant="outline"
                disabled={savingSearch}
                onClick={onSaveSearch}
                className="text-xs"
              >
                {savingSearch ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                ) : (
                  <BookmarkCheck className="h-3.5 w-3.5 mr-1 text-primary" />
                )}
                Salvar Pesquisa no Sistema
              </Button>

              <Button
                size="sm"
                disabled={savingPlaces || selectedCount === 0}
                onClick={onImportSelected}
                className="text-xs bg-primary text-primary-foreground"
              >
                {savingPlaces ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-1" />
                ) : (
                  <Plus className="h-4 w-4 mr-1" />
                )}
                Importar Selecionadas ({selectedCount})
              </Button>
            </div>
          </div>

          <div className="divide-y divide-border/50">
            {mapsResults.map((place) => (
              <div
                key={place.placeId}
                className="py-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-4 hover:bg-muted/30 px-3 rounded-xl transition-all"
              >
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    checked={!!selectedPlaces[place.placeId]}
                    onChange={(e) =>
                      setSelectedPlaces((prev) => ({ ...prev, [place.placeId]: e.target.checked }))
                    }
                    className="mt-1 h-4 w-4 rounded border-border text-primary focus:ring-primary"
                  />

                  <div>
                    <h4 className="font-semibold text-sm text-foreground flex flex-wrap items-center gap-2">
                      {place.name}
                      {place.rating && (
                        <span className="text-[11px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-600 font-medium">
                          ★ {place.rating} ({place.totalRatings || 0})
                        </span>
                      )}
                      {place.types?.[0] && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                          {place.types[0]}
                        </span>
                      )}
                      {place.cnpj && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-mono">
                          CNPJ {formatCnpjMask(place.cnpj)}
                        </span>
                      )}
                    </h4>
                    <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      {place.address}
                    </p>
                    <div className="flex flex-wrap items-center gap-3 mt-1.5 text-xs text-muted-foreground">
                      {place.phone && (
                        <span className="inline-flex items-center gap-1 font-mono text-foreground">
                          <Phone className="h-3 w-3 text-emerald-500" /> {place.phone}
                        </span>
                      )}
                      {place.email && (
                        <span className="inline-flex items-center gap-1">
                          <Mail className="h-3 w-3 text-primary" /> {place.email}
                        </span>
                      )}
                      {place.openingHours && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3 text-amber-500" /> {place.openingHours}
                        </span>
                      )}
                      {place.website && (
                        <a
                          href={place.website.startsWith('http') ? place.website : `https://${place.website}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-primary hover:underline"
                        >
                          <Globe className="h-3 w-3" /> Site
                        </a>
                      )}
                      {place.mapsUrl && (
                        <a
                          href={place.mapsUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 hover:underline"
                        >
                          <ExternalLink className="h-3 w-3" /> OSM
                        </a>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                      `${place.name} ${mapsCity || ''} ${mapsState || ''}`.trim()
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Button size="sm" variant="outline" type="button" className="text-xs h-8">
                      <MapPin className="h-3.5 w-3.5 mr-1 text-emerald-500" />
                      Maps
                    </Button>
                  </a>
                  <a
                    href={`https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(
                      `${place.name} proprietário sócio gerente`
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Button size="sm" variant="outline" type="button" className="text-xs h-8">
                      <Users className="h-3.5 w-3.5 mr-1 text-sky-600" />
                      LinkedIn
                    </Button>
                  </a>
                  <a
                    href={buildCnpjTodaySearchUrl(`${place.name} ${mapsCity || ''}`.trim())}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Button size="sm" variant="outline" type="button" className="text-xs h-8">
                      <Building2 className="h-3.5 w-3.5 mr-1 text-primary" />
                      CNPJ.Today
                    </Button>
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Onboarding Explanatory Modal */}
      <Dialog open={showOnboardingModal} onOpenChange={setShowOnboardingModal}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg">
              <Compass className="h-5 w-5 text-primary" />
              Como Funciona a Prospecção WooChat
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Entenda os diferentes motores de busca e como obter o máximo de resultados para a sua operação comercial.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="p-4 rounded-xl border border-emerald-500/20 bg-emerald-500/5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 uppercase tracking-wide">
                  100% Gratuito & Instantâneo
                </span>
                <span className="text-[11px] text-muted-foreground">Sem necessidade de chaves</span>
              </div>
              <h4 className="text-sm font-semibold text-foreground">Motor WooChat Instantâneo</h4>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Já vem ativado de fábrica no seu sistema! Permite buscar imediatamente empresas por segmento em qualquer cidade do Brasil. Traz nome, endereço, telefone e website sem custos extras de assinatura de dados.
              </p>
            </div>

            <div className="p-4 rounded-xl border border-primary/20 bg-primary/5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold px-2 py-0.5 rounded bg-primary/20 text-primary uppercase tracking-wide">
                  Motores Dedicados (Alta Escala)
                </span>
                <span className="text-[11px] text-muted-foreground">Cadastre instâncias ou chaves no menu Integrações</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-lg border border-border/60 bg-card space-y-1.5">
                  <div className="flex items-center gap-1.5 font-semibold text-foreground">
                    <Zap className="h-4 w-4 text-amber-500" />
                    WooChat Turbo Scraper
                  </div>
                  <p className="text-muted-foreground text-[11px] leading-relaxed">
                    Motor dedicado de alta velocidade. Ideal para prospecções massivas contínuas sem risco de rate-limit.
                  </p>
                </div>

                <div className="p-3 rounded-lg border border-border/60 bg-card space-y-1.5">
                  <div className="flex items-center gap-1.5 font-semibold text-foreground">
                    <Sparkles className="h-4 w-4 text-primary" />
                    WooChat Deep Search Kit
                  </div>
                  <p className="text-muted-foreground text-[11px] leading-relaxed">
                    Varredura profunda: além de dados locais e telefone, acessa automaticamente os sites das empresas para capturar e-mails e redes sociais (Instagram, LinkedIn, Facebook).
                  </p>
                </div>
              </div>
            </div>

            <div className="p-3 rounded-xl border border-border/60 bg-muted/40 space-y-1">
              <h5 className="text-xs font-semibold text-foreground">Motores WooChat Cloud</h5>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                Você também pode conectar chaves de API Cloud diretamente na Central de Integrações para consultar bases em nuvem com alta acurácia de geolocalização.
              </p>
            </div>
          </div>

          <DialogFooter className="flex items-center justify-between sm:justify-between">
            <Button variant="ghost" size="sm" onClick={() => setShowOnboardingModal(false)} className="text-xs">
              Fechar
            </Button>
            <Link href="/settings/integrations">
              <Button size="sm" className="text-xs bg-primary text-primary-foreground">
                Abrir Central de Integrações
                <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
              </Button>
            </Link>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
