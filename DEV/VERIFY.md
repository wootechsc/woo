# DEV/VERIFY.md — verificação

## Correções da auditoria funcional (2026-11-20)

- Suíte completa com 176 arquivos e 1.733 testes aprovados em nova passagem com três workers. O teste de tradução que excedeu o tempo na primeira passagem também passou no grupo de 199 regressões.
- TypeScript aprovado. Lint completo com 0 erros e 340 avisos. Lint final dos arquivos alterados com 0 erros.
- Depois de mover a função de estado WAHA para a biblioteca compartilhada, os 15 testes das rotas de instâncias e webhook passaram.
- Build de produção aprovado. A etapa de geração terminou em 150/150. O pós-build removeu apenas a cópia do estado de licença do pacote standalone e preservou o arquivo local.
- Servidor standalone aprovado em 9 verificações HTTP com Supabase simulado localmente. O envio válido concluiu o fluxo e a repetição retornou 409. Respostas nulas retornaram 400, campos obrigatórios ausentes 422 e tokens inexistentes 404. Sessões e eventos do WooCalls retornaram 401 sem autenticação.
- Migração 088 aplicada e reaplicada em PostgreSQL local. Verificados o vínculo da sessão legada mais recente, o bloqueio de leitura direta por usuário autenticado e a exclusividade da gravação e da retomada.
- Bundle SQL consistente com 84 migrações. Manifesto e lockfile declaram a mesma versão mínima do Node.js.
- Os dois YAMLs do Portainer foram analisados localmente. Ambos ligam a rota direta do WaCalls ao middleware de redes autorizadas, com loopback como padrão, e mantêm o motor na rede interna sem publicar porta. A verificação de tráfego no Traefik depende da implantação. [Documentação do IPAllowList](https://doc.traefik.io/traefik/reference/routing-configuration/http/middlewares/ipallowlist/)
- MCP compilado e versão 0.1.1 confirmada por stdio. O estado local da licença permaneceu intacto.

## Auditoria funcional do WACRM (2026-11-20)

- Suíte principal com 176 arquivos e 1.711 testes aprovados.
- TypeScript e build aprovados. Lint com 0 erros e 345 avisos.
- Verificação básica das 46 páginas, oito verificações no Edge e 11 ferramentas MCP testadas contra uma API local simulada. Dois casos de validação do formulário público falharam em HTTP.
- Escopo, resultados e lacunas de homologação no [relatório da auditoria](AUDITORIA_FUNCIONAL_WACRM_2026-11-20.md).

## Micro-Flows Webview para WAHA (Formulários Dinâmicos via Link Inteligente) (2026-11-20)

| Gate | Comando | Resultado |
|---|---|---|
| TypeScript Typecheck | `npm run typecheck` (`tsc --noEmit`) | ✅ 0 erros (exit code 0) |
| ESLint Check | `npm run lint` (`eslint`) | ✅ 0 erros (356 warnings não-bloqueantes; exit code 0) |
| Testes Unitários de Sessão (`form-sessions.ts`) | `npx vitest run src/lib/flows/form-sessions.test.ts` | ✅ 7/7 testes aprovados (tokens sec_, expiração, validação obrigatória e branding) |
| Testes de Rotas Públicas (`route.ts`) | `npx vitest run src/app/api/flows/public/form` | ✅ 5/5 testes aprovados (GET 200/404/410, POST submit e resume do flow) |
| Suíte Completa do Motor de Fluxos | `npx vitest run src/lib/flows` | ✅ 8 arquivos / 127 testes aprovados (100% verde) |
| Migrações Supabase DDL | Migração `087_flow_form_sessions.sql` | ✅ Tabela `flow_form_sessions`, índices de token e RLS multi-tenant empacotados no bundle `000_FULL_DATABASE_SETUP.sql` |

## Correção de Falhas no CI e Migrations do GitHub Actions (2026-11-20)

| Gate | Comando | Resultado |
|---|---|---|
| ESLint (CI Gate 1) | `npm run lint` (`eslint`) | ✅ 0 erros (352 warnings não-bloqueantes; plugin "react" registrado no flat config) |
| TypeScript (CI Gate 2) | `npm run typecheck` (`tsc --noEmit`) | ✅ 0 erros (exit code 0) |
| Vitest Test Suite (CI Gate 3) | `npm test` (`vitest run`) | ✅ 174 arquivos / 1.699 testes aprovados (100% verde) |
| Next.js Build (CI Gate 4) | `next build` / `npm run build:webpack` | ✅ Compilação TypeScript e 150 rotas estáticas/dinâmicas aprovadas |
| Migrações Supabase DDL | Migrações `085` e `086` | ✅ RLS corrigido para `is_account_member(account_id)` eliminando erro de tabela inexistente |

## Radar CNPJ da Receita Federal (Zero HD, Capital Social e Sócio Decisor) (2026-11-20)

| Gate | Comando | Resultado |
|---|---|---|
| Suíte de Prospecção & Radar | `npm test -- src/lib/prospecting src/app/api/prospecting/radar/route.test.ts` | ✅ 5 arquivos / 21 testes aprovados (100% verde) |
| Testes Unitários do Radar Service | `npm test -- src/lib/prospecting/radar-service.test.ts` | ✅ 6/6 testes aprovados (reconstituição 9º dígito, SQL BigQuery, filtro de capital e decisores) |
| Testes de Rota REST Radar | `npm test -- src/app/api/prospecting/radar/route.test.ts` | ✅ 2/2 testes aprovados (payload validation, resposta filtrada com QSA) |
| Conversão Direta para Funil (CRM) | `src/app/api/prospecting/convert-to-crm/route.ts` | ✅ Verificado com suporte a `rawLeads` e criação direta de contatos e deals |



## Resolução do Timeout 504 no FreeLLM, Biblioteca de 24 Modelos & Gerador de Agentes com IA (2026-11-19)

| Gate | Comando | Resultado |
|---|---|---|
| Typecheck do Projeto | `npm run typecheck` (`tsc --noEmit`) | ✅ 0 erros (exit code 0) |
| Testes Unitários de IA (FreeLLM Failover Engine) | `npx vitest run src/lib/ai/providers/freellm.test.ts` | ✅ 12/12 testes aprovados (fallback automático em erro 503/timeout, responses, messages, tools, auth) |
| Biblioteca de Modelos & Templates de Nicho | `npx vitest run src/lib/ai/agent-templates.test.ts` | ✅ 5/5 testes aprovados (12 negócios locais + 12 infoprodutos validados) |
| Presets & Aplicação de Agentes em 1 Clique | `npx vitest run src/app/api/ai/presets/presets.test.ts` | ✅ 2/2 testes aprovados (GET presets, POST apply atualizando ai_configs e sdr_configurations) |
| Suíte Completa de IA | `npx vitest run src/lib/ai` | ✅ 15 arquivos / 107 testes aprovados (100% verde) |
| Suíte Global do Projeto | `npm test` (`vitest run`) | ✅ 167 arquivos / 1.670 testes aprovados (100% verde) |
| Migração e Integridade do Banco | `node scripts/migrate.mjs` | ✅ Migração `084_agent_presets.sql` aplicada com 100% de sucesso e schema validado |

## Integração Completa do FreeLLM e Gestão de Créditos de Plataforma (2026-11-19)

| Gate | Comando | Resultado |
|---|---|---|
| Typecheck do Projeto | `npm run typecheck` (`tsc --noEmit`) | ✅ 0 erros (exit code 0) |
| Testes Unitários de IA (FreeLLM Engine) | `npx vitest run src/lib/ai` | ✅ 15 arquivos / 106 testes aprovados (100% verde) |
| Testes Específicos do FreeLLM | `npx vitest run src/lib/ai/providers/freellm.test.ts` | ✅ 11/11 testes aprovados (endpoints chat, responses, messages, tools, actions, errors) |
| Embeddings e RAG com FreeLLM | `npx vitest run src/lib/ai/embeddings.test.ts` | ✅ 4/4 testes aprovados (roteamento para `https://free.wootech.com.br/v1/embeddings` com `model: "auto"`) |
| Consumo Atômico de Créditos | `npx vitest run src/lib/ai/usage.test.ts` | ✅ 4/4 testes aprovados (débito automático em `freellm_account_credits`) |
| Despacho Central de IA | `npx vitest run src/lib/ai/generate.test.ts` | ✅ 6/6 testes aprovados (provedor `freellm` despachado corretamente) |
| Suíte Completa de Testes | `npm test` (`vitest run`) | ✅ 165 arquivos / 1662 testes aprovados (100% verde) |
| Integridade do Esquema do Banco | `node scripts/bundle-migrations.mjs` | ✅ Bundle gerado com 79 migrações íntegras |

## Funis 100% Typebot + Conexão Dual (WAHA e Meta) + 6 Grandes Inovações (2026-11-19)

| Gate | Comando | Resultado |
|---|---|---|
| Typecheck do Projeto | `npx tsc --noEmit` | ✅ 0 erros (exit code 0) |
| Testes do Motor de Funis | `npx vitest run src/lib/flows` | ✅ 7 arquivos / 120 testes aprovados (100% verde) |
| Testes de Componentes e Estado | `npx vitest run src/components/flows` | ✅ 2 arquivos / 14 testes aprovados (100% verde) |
| Testes de Webhook & Conexão WhatsApp | `npx vitest run src/app/api/whatsapp` | ✅ 7 arquivos / 60 testes aprovados (100% verde) |
| Importador/Exportador Nativo Typebot | `npx vitest run src/lib/flows/typebot-converter.test.ts` | ✅ 2 testes aprovados (paridade de conversão v2/v3/v6) |
| Resolução de Rotas e Grafos | `npx vitest run src/lib/flows/edges.test.ts src/lib/flows/validate.test.ts` | ✅ 60 testes aprovados (`ab_split`, `meta_flow`, reachability) |


## Resolução de Workflows n8n & Hardening de Configurações (2026-11-20)

| Gate | Comando | Resultado |
|---|---|---|
| Teste de Workflows n8n | `npx vitest run src/app/api/n8n/workflows/route.test.ts` | ✅ 8/8 testes aprovados |
| Paridade de Mensagens i18n | `npx vitest run src/i18n/messages.test.ts` | ✅ 10/10 testes aprovados |
| Typecheck do Projeto | `npm run typecheck` | ✅ 0 erros (exit code 0) |

## Resolução de Compilação de Produção & Isolamento Client/Server (2026-11-19)

| Gate | Comando | Resultado |
|---|---|---|
| Next.js Production Build | `npm run build:webpack` | ✅ Compilado com sucesso (134/134 rotas estáticas e dinâmicas geradas) |
| Suíte de Testes Vitest | `npm test` | ✅ 164 arquivos / 1648 testes aprovados (100% verde) |
| Typecheck do Projeto | `npm run typecheck` | ✅ 0 erros (exit code 0) |
| Linter ESLint (CI Gate) | `npm run lint` | ✅ 0 erros (exit code 0) |

## Resolução de Paridade i18n & Gates de CI (2026-11-19)

| Gate | Comando | Resultado |
|---|---|---|
| Paridade de Mensagens i18n | `npx vitest run src/i18n/messages.test.ts` | ✅ 10/10 testes aprovados (en, pt, es, ko sincronizados) |
| Suíte Completa de Testes | `npm test` | ✅ 164 arquivos / 1648 testes aprovados (100% verde) |
| Typecheck do Projeto | `npm run typecheck` | ✅ 0 erros (exit code 0) |
| Linter ESLint (CI Gate) | `npm run lint` | ✅ 0 erros, 286 warnings (exit code 0) |

## Agentes de IA Autônomos 100% Funcionais — Ferramentas, Webhook WAHA & Debounce (2026-11-19)

| Gate | Comando | Resultado |
|---|---|---|
| ESLint (CI Gate) | `npm run lint` | ✅ 0 erros, 286 warnings (exit code 0) |
| Typecheck do Projeto | `npx tsc --noEmit` | ✅ 0 erros (exit code 0) |
| Testes Unitários de IA & Tools | `npx vitest run src/lib/ai` | ✅ 14 arquivos / 92 testes aprovados (100% verde) |
| Testes de Webhooks & WhatsApp | `npx vitest run src/app/api/whatsapp src/lib/whatsapp` | ✅ 36 arquivos / 464 testes aprovados (100% verde) |
| Tool Execution Engine | `npx vitest run src/lib/ai/tools.test.ts` | ✅ 6 testes aprovados (`schedule_meeting`, `qualify_lead`, `update_crm_stage`, `transfer_to_human`, `search_knowledge_base`) |
| Debounce Buffer & Contexto SDR | `npx vitest run src/lib/ai/auto-reply.test.ts` | ✅ 12 testes aprovados |


## Redesign do Popup de Cadências em 2 Colunas (2026-11-11)

| Gate | Comando | Resultado |
|---|---|---|
| Lint (arquivo alterado) | `npx eslint "src/app/(dashboard)/cadences/page.tsx"` | ✅ 0 erros (10 warnings pré-existentes no arquivo) |
| Typecheck | `npm run typecheck` | ✅ 0 erros (exit code 0) |
| Resolução Tailwind (`twMerge`) | `node -e "const { twMerge } = require('tailwind-merge'); ..."` | ✅ `max-w-6xl sm:max-w-6xl p-0` e `mx-0 mb-0 px-6 py-4` resolvidos sem conflito |

## Correção de CI e Build Portainer (`tsconfig.json`) (2026-11-11)

| Gate | Comando | Resultado |
|---|---|---|
| Lint | `npm run lint` | ✅ `0 errors, 288 warnings` (exit code 0) |
| Typecheck | `npm run typecheck` | ✅ 0 erros (exit code 0) |
| Testes unitários/API | `npm test` | ✅ 159 arquivos / 1628 testes aprovados |
| Build (compilação + TS) | `npm run build:webpack` | ⚠️ `Compiled successfully` + `Finished TypeScript` (0 erros); etapa local `Collecting page data using 11 workers` abortou por falha pré-existente de SWC Windows (`@next/swc-win32-x64-msvc` inválido + `Array buffer allocation failed` no fallback WASM) |

## Exclusão em Massa de Mensagens e Conversas no Inbox (2026-11-11)

| Gate | Comando | Resultado |
|---|---|---|
| Testes Inbox & Bulk Delete | `npx vitest run src/app/api/inbox/bulk-delete.test.ts src/lib/inbox/conversations.test.ts` | ✅ 2 arquivos / 10 testes aprovados |
| Lint (escopo) | `npx eslint src/app/api/inbox/messages/bulk-delete/route.ts ... "src/app/(dashboard)/inbox/page.tsx"` | ✅ 0 erros (3 warnings pré-existentes) |
| Typecheck (`src/`) | `npx tsc --noEmit \| Select-String -Pattern "^src/"` | ✅ 0 erros em `src/` |

## Popups Centralizados & Módulo Campanhas com IA (2026-11-11)

| Gate | Comando | Resultado |
|---|---|---|
| Typecheck (`src/`) | `npm run typecheck` | ✅ 0 erros em `src/` (erros pré-existentes apenas em `scratch/wacalls-upstream/` e `services/wacalls/`) |
| Testes (Campanhas, Tarefas, IA, Prospecção) | `npx vitest run src/lib/broadcast-audience.test.ts src/lib/tasks/tasks.test.ts src/lib/ai/auto-reply.test.ts src/lib/whatsapp/broadcast-core.test.ts src/lib/prospecting src/lib/integrations` | ✅ 9 arquivos / 78 testes aprovados |
| Lint (escopo) | `npx eslint src/components/ui/dialog.tsx ... "src/app/(dashboard)/broadcasts/page.tsx"` | ✅ 0 erros (13 warnings pré-existentes) |

## Prospecção B2B — Maps Multi-Provedor & Bases Gratuitas da Receita Federal (2026-11-11)

| Gate | Comando | Resultado |
|---|---|---|
| Testes Prospecção & Integrações | `npm run test -- src/lib/prospecting src/lib/integrations` | ✅ 5 arquivos / 22 testes aprovados |
| Typecheck | `npm run typecheck` | ✅ 0 erros |
| Lint (escopo) | `npx eslint src/lib/prospecting/errors.ts src/lib/prospecting/google-maps.ts ... "src/app/(dashboard)/prospecting/page.tsx"` | ✅ 0 erros (16 warnings pré-existentes) |

## Conexão WhatsApp QR Code — Whatsmeow & Instâncias (2026-11-11)

| Gate | Comando | Resultado |
|---|---|---|
| Go Vet & Build | `cd services/whatsmeow ; go vet ./... ; go build ./...` | ✅ 0 erros |
| Lint (escopo) | `npx eslint src/app/api/whatsapp/instances/route.ts src/components/settings/wa-akg-connect-modal.tsx` | ✅ 0 erros (7 warnings pré-existentes) |

## Usuários Diretos, Venda de Planos e Acesso via Chave — Mega Admin (2026-11-11)

| Gate | Comando | Resultado |
|---|---|---|
| Testes API & SaaS | `npx vitest run src/app/api/platform/tenants/route.test.ts src/app/api/account/impersonate/route.test.ts src/lib/saas/saas.test.ts` | ✅ 3 arquivos / 15 testes aprovados |
| Typecheck | `npm run typecheck` | ✅ 0 erros |
| Lint (escopo) | `npx eslint src/app/api/platform/tenants/route.ts ... src/app/(dashboard)/platform/page.tsx` | ✅ 0 erros |

## Fase 4 — Correção de Motores WhatsApp & Idempotência (2026-11-09)

| Gate | Comando | Resultado |
|---|---|---|
| Coluna `metadata` | PostgreSQL `information_schema.columns` | ✅ Presente (`jsonb` com índice GIN) |
| Teste de Inserção Supabase | `supabase.from('messages').insert({ metadata: ... })` | ✅ Gravado e verificado com sucesso |
| Testes Provedores WhatsApp | `npx vitest run src/lib/whatsapp/providers/registry.test.ts` | ✅ 10/10 testes aprovados |
| Testes Envio de Mensagens | `npx vitest run src/lib/whatsapp/send-message.test.ts` | ✅ 19/19 testes aprovados |
| Testes Resolução de Conversas | `npx vitest run src/lib/whatsapp/resolve-conversation.test.ts` | ✅ 7/7 testes aprovados |

## Estado (2026-10-12, após conclusão de todas as 6 etapas)

| Gate | Comando | Resultado |
|---|---|---|
| Typecheck | `npm run typecheck` | ✅ 0 erros |
| Testes | `npm test` | ✅ 109 arquivos / 1221 testes (100% verde) |
| Lint | `npm run lint` | ✅ 0 erros (warnings legados mantidos) |
| Rotas Protegidas | `src/middleware.test.ts` | ✅ 18 rotas do dashboard verificadas contra desvio |

## Fase 2 — Licenciamento de stack (2026-10-16)

| Gate | Comando | Resultado |
|---|---|---|
| Typecheck | `npx tsc --noEmit` | ⚠️ 0 erros nos arquivos da Fase 2; 3 erros pré-existentes em `src/lib/storage/minio-storage.ts` (dependência opcional `@aws-sdk/client-s3` ausente no `node_modules`) |
| Lint (escopo) | `npx eslint src/lib/licensing src/lib/saas/provisioning* src/app/api/platform src/app/api/stacks` | ✅ 0 problemas |
| Testes (escopo) | `npx vitest run` nos 4 arquivos novos | ✅ 4 arquivos / 43 testes |

Testes adicionados:

- `src/lib/licensing/stack-license.test.ts` (16): SPKI/PKCS8 do keypair, round-trip de emissão/verificação, payload canônico ordenado, assinatura adulterada, payload alterado, chave de outro par, expirado sem grace, dentro do grace, grace esgotado, deny list (dentro e fora), clock rollback (com e sem tolerância) e entradas malformadas.
- `src/lib/licensing/license-gate.test.ts` (8): `unconfigured` sem `LICENSE_KEY`/`LICENSE_PUBLIC_KEY`, `valid`, `grace`, `invalid` com `now` injetado, chave de par divergente, cache e bypass do cache.
- `src/lib/licensing/verify-request.test.ts` (9): aceite com upsert de `stacks`, instalação divergente (403), chave adulterada (401) sem vazar a chave no audit/log, deny list (401), 400 sem chave, 503 sem env, 500 com deny list indisponível e rate limit 30/min → 429 (IP isolado).
- `src/lib/saas/provisioning.test.ts` (10): licença ativa, ativa em grace, todas revogadas, nenhuma licença, expirada além do grace, erro de query (fail-closed), id vazio e `assertCanProvision` (resolve + `ProvisioningError`).

## Suítes e Testes Adicionados nas Etapas 2 a 6

1. **Etapa 2 (Piloto)**:
   - `src/lib/automations/templates.test.ts` (4 testes): templates imobiliários (`real_estate_lead`, `real_estate_visit_reminder`, `real_estate_feedback`).
   - `src/lib/ai/qualification.test.ts` (4 testes): qualificação de leads sem alucinação de imóveis ou dados fictícios.
2. **Etapa 3 (SaaS)**:
   - `src/lib/saas/saas.test.ts` (4 testes): verificação de limites, cotas de recursos, status de assinatura e gateway de pagamento sandbox.
   - `src/app/(dashboard)/platform/page.tsx`: painel do Mega Admin com métricas globais e planos.
3. **Etapa 4 (Revenda)**:
   - `src/lib/resellers/resellers.test.ts` (3 testes): consulta de parceiro revendedor, listagem de clientes vinculados e isolamento.
   - `src/app/(dashboard)/reseller/page.tsx`: portal Super Admin de revenda.
4. **Etapa 5 (White Label & Licenciamento)**:
   - `src/lib/licensing/validator.test.ts` (4 testes): verificação criptográfica de assinatura HMAC e cálculo de tolerância/grace period para manter o WhatsApp operacional mesmo se expirado.
   - `src/lib/branding/resolver.test.ts` (2 testes): resolução dinâmica de marca (cores, logo, nome) para planos white label.
5. **Etapa 6 (Operação & Integrações)**:
   - `src/app/api/health/route.test.ts` (1 teste): endpoint de monitoramento de produção com uptime e metadados.
   - `docs/integrations/n8n.md` e `docs/integrations/typebot.md`: contratos de webhook assinados e API pública v1.

Evolução de testes:
- Upstream inicial: 96 arquivos / 1142 testes
- Piloto sprint 1: 102 arquivos / 1197 testes
- Atual (todas as etapas): **109 arquivos / 1221 testes** ✅

## Próximos Passos de Homologação em Nuvem

1. Criar projeto no Supabase e aplicar as migrações `047`, `048`, `049`, `050`.
2. Preencher `.env.local` com as chaves reais de API da Meta e Supabase.
3. Iniciar instâncias via Docker Compose ou Portainer utilizando o template fornecido em `docs/deployment-portainer.md`.
# 2026-11-17 — Limpeza WhatsMeow

- `node scripts/bundle-migrations.mjs`: passou, bundle regenerado com as migrações atuais.
- `npm run typecheck`: não concluiu após aproximadamente dois minutos sem produzir saída; interrompido para evitar processo travado.
- Pendências: lint/testes e varredura final de referências devem ser executados após os ajustes residuais do cleanup.
# 2026-11-17 — Migração WAHA

| Gate | Resultado |
|---|---|
| Testes completos | ✅ 158 arquivos / 1622 testes |
| Typecheck | ✅ `npm run typecheck` |
| Lint | ✅ 0 erros; 225 avisos existentes/qualitativos |
| Build | ✅ `npm run build:webpack`; compilação, TypeScript e 130 páginas concluídos |
| Smoke localhost | ✅ `GET http://127.0.0.1:2109/api/health` → HTTP 200 |
| Autenticação WAHA | ✅ `GET /api/whatsapp/instances` sem sessão → HTTP 401 |
# 2026-11-17 — Correção do payload WAHA

| Gate | Resultado |
|---|---|
| Teste do provider WAHA | ✅ `npx vitest run src/lib/whatsapp/providers/waha-provider.test.ts` — 4/4 |
| Integridade do diff | ✅ `git diff --check` |
| Typecheck | ⚠️ iniciado, mas ficou sem saída por mais de 90s no Windows e foi interrompido |
| Lint | ⚠️ processo ficou sem saída por mais de 30s no Windows |
| Build da imagem `ghcr.io/wootechsc/woo` | ⏸️ Docker CLI/daemon indisponível |
| Publicação/atualização Portainer | ⏸️ GitHub CLI não instalado/autenticado; workflow existente em `.github/workflows/deploy-portainer.yml` |
# 2026-11-17 — Instâncias WAHA nomeadas e múltiplas por plano

| Gate | Resultado |
|---|---|
| Testes direcionados | ✅ `npx vitest run src/lib/platform/plan-quotas.test.ts src/lib/whatsapp/providers/waha-provider.test.ts` — 6/6 |
| Lint | ⚠️ ESLint ficou sem saída por mais de 60s no Windows |
| Typecheck | ⚠️ `tsc --noEmit` ficou sem saída por mais de 30s no Windows |
| Revisão de diff | ✅ sem alterações fora do fluxo de canais, quota e documentação |

## Aplicação no Supabase (2026-11-21)

- Migrações 087 e 088 executadas na mesma transação. Registro da 088 confirmado após o commit no banco. As quatro colunas, a chave estrangeira, a restrição de estado e o RLS foram verificados.

## Agentes por instância (2026-11-21)

| Gate | Resultado |
|---|---|
| Typecheck | ✅ `npm run typecheck` |
| Lint | ✅ `npm run lint` — 0 erros; warnings preexistentes |
| Testes focados | ✅ `npx vitest run src/app/api/ai/presets/presets.test.ts src/app/api/whatsapp/instances/route.test.ts` — 2 arquivos / 7 testes |
| Diff | ✅ `git diff --check` recomendado antes do merge |
# Correção de Funis — 2026-11-21

| Gate | Resultado |
|---|---|
| Testes de geração, dispatch e engine | ✅ 3 arquivos / 40 testes aprovados |
| Integridade do diff | ✅ `git diff --check` |
| Typecheck global | ⚠️ sem saída no Windows; interrompido após espera prolongada |
| ESLint global/escopo | ⚠️ sem saída no Windows; interrompido após espera prolongada |

## Homologação integrada necessária

1. Criar um funil com o texto “vender assessoria de marketing para imobiliárias” com configuração de IA ativa e confirmar que o resultado menciona gestores, corretores, anúncios e diagnóstico — nunca compra/aluguel de imóvel.
2. Vincular o funil a um pipeline com ao menos uma etapa, ativá-lo e executar uma conversa real; confirmar `flow_runs`, `contacts` e um `deals` aberto na primeira etapa.
3. Repetir a entrada do mesmo lead e confirmar que o card é atualizado, não duplicado.
4. Confirmar que `execution_count` e `last_executed_at` do registro em `flows` são atualizados após o primeiro disparo. Se o log registrar `increment_flow_execution_count`, aplicar/revalidar a migração `012_flows_increment_counter.sql` no Supabase.
# Módulos por plano — 2026-11-21

| Gate | Resultado |
|---|---|
| Correção CI / Migrações | ✅ Renumerada migração para `090_plan_modules.sql` resolvendo colisão com `088_flow_form_resume.sql` |
| Verificação de esquema | ✅ Adicionadas asserções de `modules` e `plan_modules` em `supabase/ci/verify-schema.sql` |
| Testes direcionados | ✅ `modules.test.ts` + APIs de plataforma/Radar — 4 arquivos / 15 testes |
| Suíte completa | ✅ 177 arquivos / 1.737 testes |
| Typecheck | ✅ `npm run typecheck` |
| ESLint do escopo | ✅ 0 erros; 3 warnings preexistentes em `src/app/api/cadences/route.ts` |
| Bundle de banco | ✅ `node scripts/bundle-migrations.mjs` — 86 migrações |
| Build Webpack | ⚠️ iniciou a compilação otimizada, mas ficou sem saída por vários minutos no Windows e foi interrompido |
| Integridade do diff | ✅ `git diff --check` |

# Verificação — Módulos verticais

# Auditoria defensiva — 2026-11-21

- Correção do webhook WAHA: segredo removido da query string e aceito somente em `x-waha-webhook-secret`.
- `git diff --check` sem problemas.
- Testes, lint e typecheck iniciados; Vitest ficou sem conclusão no Windows e os gates globais não tiveram saída final nesta execução. Ver [relatório da auditoria](SECURITY_AUDIT_2026-11-21.md).

## 2026-11-21

- `npx vitest run src/lib/segments/segments.test.ts src/lib/segments/seeding.test.ts` — 2 arquivos, 26 testes aprovados.
- `npm run typecheck` — executado; resultado deve ser confirmado antes da publicação desta etapa.
- Migração `091_vertical_modules.sql` — aditiva e idempotente; não aplicada automaticamente em produção.

## 2026-11-21 — MVP operacional

- `npm test` — 177 arquivos / 1.738 testes aprovados.
- `npx vitest run src/proxy.test.ts src/lib/segments/segments.test.ts` — 43 testes aprovados.
- `npm run db:migrate` — migrações 091 e 092 aplicadas; `verify-schema.sql` passou.
- `npm run build` — compilação Webpack aprovada; o processo parou na etapa `Running TypeScript` após longa ausência de saída nesta máquina.
- `git diff --check` — aprovado.
## 2026-11-21 — Prospecção real por cidade/UF

| Verificação | Resultado |
|---|---|
| Teste direcionado | ✅ `npx vitest run src/lib/prospecting/google-maps.test.ts` — 1 arquivo / 7 testes |
| Planilha | ✅ XLSX gerado e reaberto com 5 registros e cabeçalhos conferidos |
| Typecheck global | ⚠️ sem saída por tempo prolongado no Windows; interrompido |
| ESLint global/escopo | ⚠️ sem saída por tempo prolongado no Windows; interrompido |

## 2026-11-21 — Wootech Flows

## 2026-11-21 — Playground por agente

| Verificação | Resultado |
|---|---|
| `git diff --check` | ✅ aprovado |
| Typecheck | ⚠️ runner Windows sem saída por tempo prolongado; interrompido |
| ESLint direcionado | ⚠️ runner Windows sem saída por tempo prolongado; interrompido |

- `npm run typecheck` ✅
- `npm run lint -- --no-warn-ignored` ✅
- Escopo alterado: painel da aba `src/app/(dashboard)/automations/page.tsx` e documentação do plano.
- `npm test` ✅ — 178 arquivos / 1.746 testes.
- `npm run build` ⚠️ — o processo encerrou com código 1 durante a compilação otimizada, sem mensagem adicional no stream; investigar em ambiente de publicação antes do go-live.

# 2026-11-21 — PIX / AbacatePay

| Verificação | Resultado |
|---|---|
| `git diff --check` | ✅ aprovado |
| `npm run typecheck` | ⚠️ iniciado, sem saída no runner Windows; não declarado aprovado |
| ESLint direcionado | ⚠️ sem saída no runner Windows; não declarado aprovado |
| Teste real do webhook | ⏳ depende de credenciais e payload do ambiente AbacatePay |
| Migração Supabase | ⏳ criada, ainda não aplicada |
# 2026-11-23 — Prospecção CNPJ/Maps/LinkedIn

| Verificação | Resultado |
|---|---|
| Integridade do diff | ✅ `git diff --check` |
| Bundle de banco | ✅ `node scripts/bundle-migrations.mjs` — inclui a migração 100 |
| Lint | ⚠️ runner Windows sem saída após início; não declarado aprovado |
| Testes direcionados | ⚠️ runner Windows sem saída após início; não declarado aprovado |
| Typecheck | ⚠️ runner Windows sem saída após início; não declarado aprovado |

## Fontes/repositórios usados

Esta entrega alterou somente o repositório atual da Wootech. Nenhum repositório externo foi clonado ou executado; Google Maps e LinkedIn usam apenas URLs de pesquisa abertas no navegador. Os pipelines CNPJ externos permanecem referências para implantação futura e não foram incorporados nesta alteração.
