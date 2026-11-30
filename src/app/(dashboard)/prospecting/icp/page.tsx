'use client';

import { useState, useEffect } from 'react';
import { ModuleGate } from '@/components/layout/module-gate';
import {
  Sparkles,
  Sliders,
  ShieldCheck,
  Building,
  MapPin,
  FileText,
  Save,
  AlertCircle,
  HelpCircle,
  ArrowLeft,
  Loader2,
  Zap,
} from 'lucide-react';
import Link from 'next/link';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface IcpItem {
  id?: string;
  name: string;
  description: string;
  is_active: boolean;
  target_cnaes: string[];
  excluded_cnaes: string[];
  target_states: string[];
  target_cities: string[];
  target_company_sizes: string[];
  min_capital_social: number;
  positive_keywords: string[];
  negative_keywords: string[];
  weights: {
    cnae: number;
    size_and_capital: number;
    location: number;
    ai_semantic: number;
  };
  ai_evaluation_prompt?: string;
}

function IcpSettingsPageContent() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [recalculating, setRecalculating] = useState(false);
  const [selectedIcp, setSelectedIcp] = useState<IcpItem>({
    name: 'ICP Principal B2B',
    description: 'Perfil de cliente corporativo com CNAE compatível e presença digital ativa.',
    is_active: true,
    target_cnaes: ['6201-5/01', '6202-3/00', '6209-1/00', '7020-4/00'],
    excluded_cnaes: ['4711-3/01', '4712-1/00'],
    target_states: ['SP', 'RJ', 'MG', 'PR', 'SC', 'RS'],
    target_cities: [],
    target_company_sizes: ['ME', 'EPP', 'DEMAIS'],
    min_capital_social: 50000,
    positive_keywords: ['B2B', 'software', 'tecnologia', 'consultoria', 'SaaS', 'soluções'],
    negative_keywords: ['varejo', 'pessoa física', 'MEI', 'governamental'],
    weights: {
      cnae: 30,
      size_and_capital: 25,
      location: 15,
      ai_semantic: 30,
    },
    ai_evaluation_prompt:
      'Avalie se a empresa possui modelo de negócios B2B, proposta de valor clara e indícios de investimento em processos comerciais ou digitais.',
  });

  // Inputs for tag lists
  const [cnaeInput, setCnaeInput] = useState('');
  const [posKeywordInput, setPosKeywordInput] = useState('');
  const [negKeywordInput, setNegKeywordInput] = useState('');
  const [stateInput, setStateInput] = useState('');

  useEffect(() => {
    fetchIcps();
  }, []);

  async function fetchIcps() {
    setLoading(true);
    try {
      const res = await fetch('/api/icp/definitions');
      if (res.ok) {
        const data = await res.json();
        const list = data.definitions || data.icps || [];
        if (list.length > 0) {
          setSelectedIcp(list[0]);
        }
      }
    } catch {
      toast.error('Erro ao carregar definições de ICP');
    } finally {
      setLoading(false);
    }
  }

  async function handleSave() {
    if (!selectedIcp.name.trim()) {
      toast.error('Informe o nome do ICP');
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/icp/definitions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(selectedIcp),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Erro ao salvar ICP');
      }

      const saved = await res.json();
      const savedItem = saved.definition || saved.icp;
      if (savedItem) setSelectedIcp(savedItem);
      toast.success('Perfil de ICP salvo com sucesso!');
      fetchIcps();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao salvar perfil');
    } finally {
      setSaving(false);
    }
  }

  async function handleRecalculate() {
    setRecalculating(true);
    try {
      const res = await fetch('/api/icp/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ icpId: selectedIcp.id, limit: 50 }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Erro ao qualificar leads');
      }

      const data = await res.json();
      toast.success(`${data.evaluated} lead(s) qualificados com sucesso pelo ICP!`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro na qualificação');
    } finally {
      setRecalculating(false);
    }
  }

  function addTag(field: 'target_cnaes' | 'positive_keywords' | 'negative_keywords' | 'target_states', val: string) {
    const trimmed = val.trim();
    if (!trimmed) return;
    if (selectedIcp[field].includes(trimmed)) return;
    setSelectedIcp({
      ...selectedIcp,
      [field]: [...selectedIcp[field], trimmed],
    });
  }

  function removeTag(field: 'target_cnaes' | 'positive_keywords' | 'negative_keywords' | 'target_states', tag: string) {
    setSelectedIcp({
      ...selectedIcp,
      [field]: selectedIcp[field].filter((t) => t !== tag),
    });
  }

  const totalWeight =
    selectedIcp.weights.cnae +
    selectedIcp.weights.size_and_capital +
    selectedIcp.weights.location +
    selectedIcp.weights.ai_semantic;

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Link
              href="/prospecting"
              className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Voltar para Prospecção
            </Link>
          </div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Sparkles className="w-6 h-6 text-primary" />
            Perfil de Cliente Ideal (ICP) & Scoring IA
          </h1>
          <p className="text-sm text-muted-foreground">
            Configure regras fiscais, geográficas e semânticas com IA para pontuar leads de 0 a 100 (Tier A, B e C).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            onClick={handleRecalculate}
            disabled={recalculating}
            className="flex items-center gap-2"
          >
            {recalculating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4 text-amber-500" />}
            Qualificar Leads Pendentes
          </Button>
          <Button onClick={handleSave} disabled={saving} className="flex items-center gap-2">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Salvar Regras de ICP
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center p-12 text-muted-foreground">
          <Loader2 className="w-6 h-6 animate-spin mr-2" /> Carregando perfil de ICP...
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main Configuration (2 cols) */}
          <div className="lg:col-span-2 space-y-6">
            {/* Basic Info */}
            <div className="p-5 rounded-xl border bg-card space-y-4">
              <h2 className="text-base font-semibold flex items-center gap-2">
                <FileText className="w-4 h-4 text-primary" /> Identificação do Perfil
              </h2>
              <div className="space-y-3">
                <div>
                  <Label>Nome do Perfil ICP</Label>
                  <Input
                    value={selectedIcp.name}
                    onChange={(e) => setSelectedIcp({ ...selectedIcp, name: e.target.value })}
                    placeholder="Ex: SaaS B2B Médio Porte Brasil"
                  />
                </div>
                <div>
                  <Label>Descrição da Tese Comercial</Label>
                  <Input
                    value={selectedIcp.description}
                    onChange={(e) => setSelectedIcp({ ...selectedIcp, description: e.target.value })}
                    placeholder="Ex: Empresas de tecnologia e serviços B2B com faturamento consolidado"
                  />
                </div>
              </div>
            </div>

            {/* Weights Distribution */}
            <div className="p-5 rounded-xl border bg-card space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-primary" /> Pesos da Pontuação (Total: {totalWeight} pts)
                </h2>
                {totalWeight !== 100 && (
                  <span className="text-xs text-amber-600 bg-amber-50 dark:bg-amber-950/30 px-2 py-0.5 rounded font-medium flex items-center gap-1">
                    <AlertCircle className="w-3 h-3" /> A soma recomendada é 100 pts
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div className="p-3 rounded-lg border bg-muted/20 space-y-2">
                  <div className="flex justify-between font-medium">
                    <span>CNAE / Setor Fiscal</span>
                    <span className="text-primary font-bold">{selectedIcp.weights.cnae} pts</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="60"
                    value={selectedIcp.weights.cnae}
                    onChange={(e) =>
                      setSelectedIcp({
                        ...selectedIcp,
                        weights: { ...selectedIcp.weights, cnae: Number(e.target.value) },
                      })
                    }
                    className="w-full accent-primary"
                  />
                </div>

                <div className="p-3 rounded-lg border bg-muted/20 space-y-2">
                  <div className="flex justify-between font-medium">
                    <span>Porte & Capital Social</span>
                    <span className="text-primary font-bold">{selectedIcp.weights.size_and_capital} pts</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="60"
                    value={selectedIcp.weights.size_and_capital}
                    onChange={(e) =>
                      setSelectedIcp({
                        ...selectedIcp,
                        weights: { ...selectedIcp.weights, size_and_capital: Number(e.target.value) },
                      })
                    }
                    className="w-full accent-primary"
                  />
                </div>

                <div className="p-3 rounded-lg border bg-muted/20 space-y-2">
                  <div className="flex justify-between font-medium">
                    <span>Localização (Estado / Cidade)</span>
                    <span className="text-primary font-bold">{selectedIcp.weights.location} pts</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="60"
                    value={selectedIcp.weights.location}
                    onChange={(e) =>
                      setSelectedIcp({
                        ...selectedIcp,
                        weights: { ...selectedIcp.weights, location: Number(e.target.value) },
                      })
                    }
                    className="w-full accent-primary"
                  />
                </div>

                <div className="p-3 rounded-lg border bg-muted/20 space-y-2">
                  <div className="flex justify-between font-medium">
                    <span>Semântica e Presença Digital (IA)</span>
                    <span className="text-primary font-bold">{selectedIcp.weights.ai_semantic} pts</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="60"
                    value={selectedIcp.weights.ai_semantic}
                    onChange={(e) =>
                      setSelectedIcp({
                        ...selectedIcp,
                        weights: { ...selectedIcp.weights, ai_semantic: Number(e.target.value) },
                      })
                    }
                    className="w-full accent-primary"
                  />
                </div>
              </div>
            </div>

            {/* Fiscal Criteria */}
            <div className="p-5 rounded-xl border bg-card space-y-4">
              <h2 className="text-base font-semibold flex items-center gap-2">
                <Building className="w-4 h-4 text-primary" /> Critérios Fiscais e Porte
              </h2>

              {/* CNAEs */}
              <div className="space-y-2">
                <Label>CNAEs Prioritários (Alvo)</Label>
                <div className="flex gap-2">
                  <Input
                    value={cnaeInput}
                    onChange={(e) => setCnaeInput(e.target.value)}
                    placeholder="Ex: 6201-5/01 ou 6202"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addTag('target_cnaes', cnaeInput);
                        setCnaeInput('');
                      }
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      addTag('target_cnaes', cnaeInput);
                      setCnaeInput('');
                    }}
                  >
                    Adicionar
                  </Button>
                </div>
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {selectedIcp.target_cnaes.map((cnae) => (
                    <span
                      key={cnae}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-mono bg-primary/10 text-primary border border-primary/20"
                    >
                      {cnae}
                      <button
                        type="button"
                        onClick={() => removeTag('target_cnaes', cnae)}
                        className="hover:text-destructive transition-colors ml-1"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                  {selectedIcp.target_cnaes.length === 0 && (
                    <span className="text-xs text-muted-foreground italic">Nenhum CNAE restrito (qualquer CNAE pontua).</span>
                  )}
                </div>
              </div>

              {/* Capital Social & Size */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <div>
                  <Label>Capital Social Mínimo (R$)</Label>
                  <Input
                    type="number"
                    value={selectedIcp.min_capital_social}
                    onChange={(e) =>
                      setSelectedIcp({ ...selectedIcp, min_capital_social: Number(e.target.value) || 0 })
                    }
                    placeholder="50000"
                  />
                  <span className="text-[11px] text-muted-foreground">Empresas abaixo pontuam proporcionalmente.</span>
                </div>

                <div>
                  <Label>Portes Elegíveis (Receita Federal)</Label>
                  <div className="flex gap-2 pt-2">
                    {['ME', 'EPP', 'DEMAIS'].map((porte) => {
                      const active = selectedIcp.target_company_sizes.includes(porte);
                      return (
                        <button
                          key={porte}
                          type="button"
                          onClick={() => {
                            if (active) {
                              setSelectedIcp({
                                ...selectedIcp,
                                target_company_sizes: selectedIcp.target_company_sizes.filter((p) => p !== porte),
                              });
                            } else {
                              setSelectedIcp({
                                ...selectedIcp,
                                target_company_sizes: [...selectedIcp.target_company_sizes, porte],
                              });
                            }
                          }}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                            active
                              ? 'bg-primary text-primary-foreground border-primary'
                              : 'bg-muted/40 text-muted-foreground border-border hover:bg-muted'
                          }`}
                        >
                          {porte}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Geographic Criteria */}
            <div className="p-5 rounded-xl border bg-card space-y-4">
              <h2 className="text-base font-semibold flex items-center gap-2">
                <MapPin className="w-4 h-4 text-primary" /> Estados Alvo (UFs)
              </h2>
              <div className="flex gap-2">
                <Input
                  value={stateInput}
                  onChange={(e) => setStateInput(e.target.value.toUpperCase())}
                  placeholder="Ex: SP, RJ, MG"
                  maxLength={2}
                  className="w-24 uppercase"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addTag('target_states', stateInput);
                      setStateInput('');
                    }
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    addTag('target_states', stateInput);
                    setStateInput('');
                  }}
                >
                  Adicionar UF
                </Button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {selectedIcp.target_states.map((st) => (
                  <span
                    key={st}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-muted border"
                  >
                    {st}
                    <button
                      type="button"
                      onClick={() => removeTag('target_states', st)}
                      className="hover:text-destructive transition-colors ml-1"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            </div>

            {/* AI Semantic & Keywords */}
            <div className="p-5 rounded-xl border bg-card space-y-4">
              <h2 className="text-base font-semibold flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-primary" /> Avaliação Semântica por IA
              </h2>

              {/* Positive Keywords */}
              <div className="space-y-2">
                <Label className="text-emerald-600 dark:text-emerald-400 font-medium">Palavras-chave Positivas (Aumentam Score)</Label>
                <div className="flex gap-2">
                  <Input
                    value={posKeywordInput}
                    onChange={(e) => setPosKeywordInput(e.target.value)}
                    placeholder="Ex: B2B, consultoria, SaaS, exportação"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addTag('positive_keywords', posKeywordInput);
                        setPosKeywordInput('');
                      }
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      addTag('positive_keywords', posKeywordInput);
                      setPosKeywordInput('');
                    }}
                  >
                    Adicionar
                  </Button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {selectedIcp.positive_keywords.map((kw) => (
                    <span
                      key={kw}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                    >
                      +{kw}
                      <button
                        type="button"
                        onClick={() => removeTag('positive_keywords', kw)}
                        className="hover:text-destructive transition-colors ml-1"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              </div>

              {/* Negative Keywords */}
              <div className="space-y-2 pt-2">
                <Label className="text-rose-600 dark:text-rose-400 font-medium">Palavras-chave Negativas (Penalizam Score)</Label>
                <div className="flex gap-2">
                  <Input
                    value={negKeywordInput}
                    onChange={(e) => setNegKeywordInput(e.target.value)}
                    placeholder="Ex: varejo, consumidor final, MEI"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addTag('negative_keywords', negKeywordInput);
                        setNegKeywordInput('');
                      }
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      addTag('negative_keywords', negKeywordInput);
                      setNegKeywordInput('');
                    }}
                  >
                    Adicionar
                  </Button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {selectedIcp.negative_keywords.map((kw) => (
                    <span
                      key={kw}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800"
                    >
                      -{kw}
                      <button
                        type="button"
                        onClick={() => removeTag('negative_keywords', kw)}
                        className="hover:text-destructive transition-colors ml-1"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              </div>

              {/* Custom LLM Prompt */}
              <div className="space-y-1.5 pt-2">
                <Label>Diretrizes Específicas para o Juiz de IA</Label>
                <textarea
                  value={selectedIcp.ai_evaluation_prompt || ''}
                  onChange={(e) => setSelectedIcp({ ...selectedIcp, ai_evaluation_prompt: e.target.value })}
                  placeholder="Instruções para o modelo LLM avaliar o site e presença digital do lead..."
                  rows={3}
                  className="w-full text-sm rounded-lg border bg-background p-3 focus:outline-none focus:ring-2 focus:ring-primary/50"
                />
              </div>
            </div>
          </div>

          {/* Right Sidebar: Rules explanation & Classification Tiers */}
          <div className="space-y-6">
            <div className="p-5 rounded-xl border bg-card space-y-4">
              <h3 className="font-semibold text-sm flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-primary" /> Classificação de Tiers
              </h3>

              <div className="space-y-3">
                <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/20">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-emerald-700 dark:text-emerald-300 text-sm">Tier A — Qualificado</span>
                    <span className="text-xs font-mono px-2 py-0.5 rounded bg-emerald-200/50 dark:bg-emerald-800/50 text-emerald-800 dark:text-emerald-200 font-semibold">
                      75 a 100 pts
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    CNAE aderente, porte adequado, capital compatível e validação semântica confirmada por IA. Apto para cadências automáticas imediatas.
                  </p>
                </div>

                <div className="p-3 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50/50 dark:bg-amber-950/20">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-amber-700 dark:text-amber-300 text-sm">Tier B — Em Análise</span>
                    <span className="text-xs font-mono px-2 py-0.5 rounded bg-amber-200/50 dark:bg-amber-800/50 text-amber-800 dark:text-amber-200 font-semibold">
                      50 a 74 pts
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    Atende a maioria dos critérios fiscais, mas necessita de enriquecimento adicional ou revisão do SDR antes de entrar em fluxo.
                  </p>
                </div>

                <div className="p-3 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50/50 dark:bg-rose-950/20">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-rose-700 dark:text-rose-300 text-sm">Tier C — Desqualificado</span>
                    <span className="text-xs font-mono px-2 py-0.5 rounded bg-rose-200/50 dark:bg-rose-800/50 text-rose-800 dark:text-rose-200 font-semibold">
                      0 a 49 pts
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    Situação cadastral inapta/baixada na Receita Federal, CNAE excludente ou sem alinhamento com a tese comercial.
                  </p>
                </div>
              </div>
            </div>

            <div className="p-5 rounded-xl border bg-muted/30 space-y-3 text-xs text-muted-foreground">
              <h4 className="font-semibold text-foreground text-sm flex items-center gap-1.5">
                <HelpCircle className="w-4 h-4 text-primary" /> Fatos Verificados vs Inferências
              </h4>
              <p>
                O sistema Wootech separa estritamente <strong>fatos fiscais verificados</strong> (dados oficiais da Receita Federal como CNAE, Situação e QSA) de <strong>inferências semânticas da IA</strong> geradas pela leitura do site e redes sociais da empresa.
              </p>
              <p>
                A inteligência artificial nunca inventa faturamento ou dados fiscais não declarados, garantindo conformidade com a LGPD e governança corporativa.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function IcpSettingsPage() {
  return (
    <ModuleGate moduleCode="prospecting">
      <IcpSettingsPageContent />
    </ModuleGate>
  );
}
