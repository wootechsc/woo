# Auditoria Técnica e Arquitetural — Implementação de Módulos Verticais para Negócios Locais (`d:\WACRM`)

> **Escopo:** Auditoria integral **somente leitura** do repositório `d:\WACRM` (`woodesk-comercial` v`0.8.0`).
> **Restrições cumpridas:** Nenhum arquivo do repositório foi alterado, nenhuma migration foi executada, nenhuma dependência foi instalada e nenhum segredo/token/credencial foi exposto neste documento.
> **Verificação estática (`typecheck` / `lint` / `test`):** Executada integralmente fora do sandbox Windows — `eslint`: **0 erros** (374 warnings); `tsc --noEmit`: **0 erros em `src/`** (30 erros apenas em cache obsoleto `.next/types/` de rotas Wacalls removidas); `vitest run`: **1.869 / 1.872 testes passando (99,84%)** em 194 arquivos (apenas 3 testes legados desatualizados em `proxy.test.ts` e `account/modules/route.test.ts`). Detalhes na Seção 16.1.

---

## 1. Resumo Executivo

O **Woodesk Comercial (`d:\WACRM`)** já possui uma base SaaS multi-tenant robusta em **Next.js 16.4.6 + React 19.2.4 + TypeScript 6.0.3 + Supabase/PostgreSQL (117 tabelas, 130 migrations, 100% com RLS habilitado) + 176 endpoints de API + 54 telas**. O sistema já entrega em produção atendimento omnichannel WhatsApp (Meta Cloud API oficial + WAHA QR Code), Inbox com Realtime/SLA/Round-Robin, CRM com Kanban e campos customizados, Prospecção B2B, 5 subsistemas de automação/fluxos/cadências/campanhas, IA com RAG híbrido (`pgvector` + FTS), Voicebox (TTS/STT) e uma **agenda nativa multinicho recém-introduzida** (`migrations 119/120/126`).

Contudo, **o sistema ainda não está pronto para comercializar módulos verticais especializados com segurança e profundidade operacional**. A auditoria identificou **6 achados estruturais críticos** que exigem correção antes de iniciar qualquer vertical:

1. **Governança de Módulos Incompleta no Backend e Contraditória no Frontend:** Embora a migration `137_centralized_module_authority.sql` já tenha restringido escritas em `account_modules` ao `mega_admin` e bloqueado `PATCH /api/account/modules` para tenants, apenas **4 de 176 rotas de API** validam `requireModule`/`hasModule` no backend, `getEffectiveAccountModules()` mantém fallback permissivo legado para contas sem assinatura/registros, e o componente frontend `ModuleGate` (`src/components/layout/module-gate.tsx`) ainda exibe fluxo de auto-ativação em 1 clique.
2. **IA Operacional Ainda Embrionária e Sem Governança de Tools:** Existem apenas **7 tools** em `src/lib/ai/tools.ts`, sem loop multi-turn (1 rodada apenas), sem suporte a tool calling na Anthropic, sem validação Zod, sem checagem de módulo habilitado nem de `autonomous_actions`, sem log persistente de execuções de tools, e com vetor de prompt injection via parsing regex `[[ACTION:...]]`. Faltam tools essenciais (confirmar/cancelar/reagendar, cadastrar cliente, solicitar documentos, criar oportunidade, consultar status).
3. **Fragmentação de Motores de Automação Sem Event Bus:** Existem 5 motores paralelos (`automations`, `flows`, `cadences`, `broadcasts`, `webhooks/n8n/engine`) sem um barramento interno de eventos de domínio (`emitDomainEvent`). Webhooks/n8n reconhecem apenas 3 eventos (`message.received`, `message.status_updated`, `conversation.created`), e o webhook do **WAHA não dispara `automations` nem webhooks outbound** (quebra grave de paridade com a Meta API).
4. **Camada de Serviços Operacionais Compartilhados Incompleta:** A agenda nativa (`scheduling_*` + `meetings`) já existe, mas sofre com timezone `-03:00` hardcoded, ausência de lock/exclusion constraint contra dupla reserva, falta de revalidação de conflito no `PATCH`, ausência de bloqueios/férias/feriados, unidades/filiais, lista de espera e reservas temporárias (TTL). Faltam também: preços por profissional/unidade/convênio, pacotes/comissões, orçamentos/propostas, documentos privados com signed URLs de leitura, formulários com upload de arquivos e assinaturas eletrônicas.
5. **Módulos Verticais Atuais São Apenas Cadastros JSONB Genéricos:** A tabela `vertical_records` (`092_vertical_records.sql`) e a API `GET/POST /api/verticals/[module]/records` (sem `PATCH`/`DELETE`, sem busca e sem FK para `contacts`, `deals` ou `meetings`) confirmam exatamente o anti-padrão que deve ser evitado: telas genéricas desconectadas do motor operacional. Mesmo `real_estate` (Imobiliária) possui hoje apenas preset de onboarding + formulário JSONB raso, e **não** um vertical maduro.
6. **Vulnerabilidades de Segurança e Lacunas LGPD:** Foram identificadas falhas críticas/altas de segurança no código atual — destaque para `/api/webhooks/voice/[provider]` com `signature_valid: true` hardcoded, `/api/bot/[id]` permitindo override arbitrário de `system_prompt`/`model` sem auth (billing DoS), impersonation mutando `profiles` e confiando no body do cliente no `exit`, rate limit em memória (`Map`) ignorando o Redis existente, e buckets `chat-media`/`flow-media` públicos (`public = TRUE`), incompatíveis com sigilo médico/jurídico (LGPD Art. 11).

### Alinhamento aos 5 Princípios Inegociáveis e Priorização Comercial

A arquitetura proposta neste relatório bloqueia estruturalmente os 5 erros proibidos:
- **Zero cadastros genéricos isolados:** Todo vertical nasce acoplado a `contacts`, `deals`, `conversations` e à camada compartilhada.
- **Zero motores paralelos:** Um único CRM, uma única Agenda Central, um único Event Bus e um único Tool Registry de IA.
- **Autoridade exclusiva do Mega Admin:** Enforcement obrigatório em RLS + middleware/guard de API + Tool Registry da IA + navegação dinâmica, eliminando auto-ativação por tenant ou revenda.
- **IA operacional real:** Multi-turn tool calling validado por Zod, filtrado por módulos habilitados e auditado em banco, proibindo invenção de preços, horários ou profissionais.
- **Entrega faseada pela priorização comercial da Wootech:** Fundação & Hardening (Fase 0) → Serviços Operacionais Compartilhados (Fase 1) → **1. Clínicas Médicas Comerciais** → **2. Advocacia** → **3. Veterinárias** → **4. Odontologia** → **5. Estética** → **6. Limpeza** → **7. Barbearias e Salões** → **8. Oficinas Mecânicas** → **9. Imobiliárias** → **10. Demais Segmentos**.

---

## 2. Arquitetura Atual

### 2.1 Stack Tecnológica e Dependências (`package.json`)
| Camada | Tecnologia / Versão | Arquivo / Evidência |
|---|---|---|
| **Linguagem** | TypeScript `6.0.3` (`strict: true`, target `ES2017`) | [tsconfig.json](file:///d:/WACRM/tsconfig.json) |
| **Framework Full-Stack** | Next.js `16.4.6` (`output: "standalone"`, `--webpack`), React `19.2.4` | [package.json](file:///d:/WACRM/package.json), [next.config.ts](file:///d:/WACRM/next.config.ts) |
| **UI / Design System** | Tailwind CSS v4, `shadcn` (`base-nova`), `@base-ui/react` `^1.9.0`, `lucide-react`, `recharts`, `sonner` | [components.json](file:///d:/WACRM/components.json), [globals.css](file:///d:/WACRM/src/app/globals.css) |
| **Editores Visuais / DnD** | `@xyflow/react` `^13.0.3`, `@dagrejs/dagre` `^3.1.4`, `@dnd-kit/core` + `sortable` | `src/components/flows/`, `src/components/pipelines/` |
| **i18n** | `next-intl` `^4.16.2` (`en`, `pt`, `es`, `ko`) | [request.ts](file:///d:/WACRM/src/i18n/request.ts), `messages/*.json` |
| **Banco de Dados & Client** | PostgreSQL / Supabase (`@supabase/supabase-js` `~2.109.0`, `@supabase/ssr` `0.12.0`, `pg` `8.23.1`). **Sem ORM no app principal** (Prisma 7 apenas em `services/garimpo`) | `src/lib/supabase/`, `supabase/migrations/` |
| **Storage de Arquivos** | MinIO/S3 (`@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`) + Supabase Storage | `src/lib/storage/provider.ts` |
| **E-mail** | Resend (`^6.40.1`) + Nodemailer SMTP (`^10.5.0`) | `src/lib/email/` |
| **Áudio / Mídia** | `opus-recorder`, `qrcode`, `xlsx` | `src/lib/audio/`, `src/lib/voice/` |
| **Qualidade & Testes** | Vitest `4.1.12` (178 arquivos `*.test.ts(x)`), ESLint `9.39.5`, Prettier `3.10.1` | [vitest.config.ts](file:///d:/WACRM/vitest.config.ts), [eslint.config.mjs](file:///d:/WACRM/eslint.config.mjs) |

### 2.2 Estrutura de Diretórios
- `src/app/` — App Router: `(auth)/`, `(dashboard)/` (empresa, `/reseller/*`, `/platform/*`), `(public)/agenda/[token]`, `/bot/[id]`, `/f/[token]`, `/join/[token]`, e `api/` (**176 route handlers**).
- `src/lib/` — 44 módulos de domínio (`account`, `ai`, `api`, `api-keys`, `auth`, `automations`, `branding`, `cadences`, `calendar`, `contacts`, `conversations`, `crypto`, `dashboard`, `deals`, `email`, `engine`, `flows`, `google-business`, `i18n`, `icp`, `inbox`, `integrations`, `licensing`, `media`, `n8n`, `navigation`, `net`, `notifications`, `platform`, `prospecting`, `resellers`, `routing`, `saas`, `scheduling`, `segments`, `stacks`, `storage`, `supabase`, `tasks`, `tenancy`, `verticals`, `voice`, `webhooks`, `whatsapp`, `whatsapp-api`).
- `src/components/` — Componentes UI (`ui/` com 21 primitivos), layout, inbox, pipelines, flows, scheduling, broadcasts, contacts, settings, reseller, platform, dashboard, voice.
- `src/proxy.ts` — Middleware Next.js 16 (resolução multi-host, sessão Supabase Auth, bloqueio de `/platform` em hosts whitelabel).
- `src/instrumentation.ts` — Gate de licenciamento no boot Node.js (`initLicenseGate`, `assertBootControl` via `.woodesk/license/last-seen.json`).
- `supabase/migrations/` — **130 arquivos SQL** (`001_initial_schema.sql` até `137_centralized_module_authority.sql`).
- `services/` — Microsserviços auxiliares:
  - `services/garimpo/` (Next.js 16 + Prisma 7) com `servicos/rastro/` (Playwright Google Maps scraper, porta `4310`) e `servicos/whatsapp/` (Baileys).
  - `services/cnpj-pipeline/` (Python 3.12 ETL Receita Federal → Postgres).
  - `services/whatsmeow/` (esqueleto vazio sem código Go).
- `mcp-server/` — Servidor MCP standalone (`woodesk-mcp` v0.1.1) expondo API `/api/v1/*` para clientes externos de IA.
- `scripts/` — Migrations (`migrate.mjs`), deploy Portainer (`portainer-deploy.sh`), promoção de Mega Admin (`promote-master-admin.mjs`), validação whitelabel.

### 2.3 Infraestrutura Docker, Filas, Cache e Deploy
- **Build (`Dockerfile`)**: Multi-stage `node:22-alpine` não-root (`nextjs:nextjs`), `output: standalone`, sem embutir credenciais Supabase na imagem.
- **Produção (`docker-compose.portainer.yml`)**: Docker Swarm/Portainer na rede `woo-network` com **Traefik + Let's Encrypt**:
  - `woocrm-app` (`:3000`), `woocrm-waha` (NOWEB/Baileys, volume `/app/.sessions`), `woocrm-redis` (`redis:7-alpine`, AOF — **subutilizado pelo app principal**, que ainda usa rate-limit e debounce em memória!), `woocrm-gmaps-scraper`, `woocrm-voicebox` (Kokoro TTS/STT `:17493`), `typebot-builder`/`typebot-viewer`/`typebot-db`, `woocrm-hub` (registry cache).
  - **Agendamento/Filas (`woocrm-cron`)**: Container Alpine `crond` chamando via HTTP (`Bearer $CRON_SECRET`): `/api/automations/cron` (1m), `/api/flows/cron` (1m), `/api/cadences/queue` (1m), `/api/stacks/heartbeat` (5m). **Não há fila BullMQ/Redis ativa no app principal** (apenas no stack opcional `docker-compose.engine.yml` do Woodesk Automation Engine / ChatbotX).
  - **Storage**: MinIO S3 externo (`STORAGE_PROVIDER=minio`) com fallback para Supabase Storage.
- **Multi-tenancy Híbrido**: Banco compartilhado isolado por `account_id` + RLS **combinado** com suporte a bancos dedicados por revenda resolvidos dinamicamente pelo header `Host` em `src/proxy.ts` + `src/lib/tenancy/tenant-resolver.ts` (`tenant_hosts` → `reseller_data_sources`).

---

## 3. Diagrama dos Componentes

### 3.1 Arquitetura Atual (As-Is)
```mermaid
flowchart TB
    subgraph Clients["Clientes & Canais Externos"]
        Browser["Browser / PWA (Next.js UI)"]
        Meta["Meta WhatsApp Cloud API"]
        WAHA["WAHA (QR Code / NOWEB)"]
        Pub["Páginas Públicas (/agenda, /f, /bot)"]
        MCP["MCP Clients / API v1"]
    end

    subgraph Edge["Borda & Proxy (Traefik + src/proxy.ts)"]
        Proxy["Next.js 16 Proxy (Tenant Host Resolver + Auth Session)"]
    end

    subgraph App["Woodesk Comercial (Next.js 16 Standalone - 176 API Routes)"]
        MegaAdmin["Mega Admin (/platform) & Reseller (/reseller)"]
        CoreCRM["CRM (Contacts, Pipelines, Deals, Tasks)"]
        Inbox["Inbox & Routing (Round-Robin, SLA)"]
        Auto5["5 Motores Paralelos (Automations, Flows, Cadences, Broadcasts, Webhooks/n8n)"]
        AI["IA Engine (4 Providers, RAG pgvector+FTS, 7 Tools)"]
        Sched["Agenda Nativa (scheduling_* + meetings)"]
        Vert["Vertical Records (JSONB genérico)"]
        Pay["Billing (MP, PagBank, AbacatePay Pix)"]
    end

    subgraph Data["Dados, Storage & Serviços Auxiliares"]
        Supa["Supabase PostgreSQL (117 Tabelas + RLS + Realtime + pgvector)"]
        MinIO["MinIO S3 / Supabase Storage (buckets públicos)"]
        Redis["Redis 7 (Provisionado, mas não usado no RateLimit/Filas)"]
        Cron["woocrm-cron (HTTP 1m/5m)"]
        Voice["Voicebox TTS/STT (:17493)"]
        Prosp["Rastro/GMaps/CNPJ ETL"]
    end

    Browser --> Proxy
    Pub --> Proxy
    Meta --> App
    WAHA --> App
    MCP --> App
    Proxy --> App
    Cron --> Auto5
    App --> Supa
    App --> MinIO
    App --> Voice
    App --> Prosp
    App -.->|"Subutilizado"| Redis
```

### 3.2 Arquitetura Alvo em 3 Camadas (To-Be — Alinhada à Visão Wootech)
```mermaid
flowchart TD
    subgraph Gov["Governança Exclusiva: Mega Admin Control Plane"]
        Catalog["Catálogo de Módulos & Dependências"]
        Lic["Licenciamento por Empresa (account_modules + limites + trial + audit)"]
        Guard["Module Enforcement Gate (RLS + API Guard + AI Tool Filter + Dynamic Nav)"]
    end

    subgraph L1["Camada 1 — WACRM Core (Reutilização 100%)"]
        C1["CRM (Contacts, Deals, Pipelines, Tasks)"]
        C2["WhatsApp (Meta + WAHA) & Inbox"]
        C3["IA (Multi-turn Tool Calling + RAG)"]
        C4["Event Bus Interno (emitDomainEvent)"]
        C5["Automações, Flows, Follow-up, Cadências, Campanhas, Voz"]
    end

    subgraph L2["Camada 2 — Serviços Operacionais Compartilhados"]
        S1["Agenda Central (Concorrência, TTL, Timezone, Bloqueios, Unidades)"]
        S2["Profissionais & Especialidades"]
        S3["Serviços, Catálogo & Preços Dinâmicos (Prof/Unidade/Convênio)"]
        S4["Documentos Privados (Signed URLs, Checklist, Assinatura)"]
        S5["Unidades / Filiais"]
        S6["Orçamentos & Propostas"]
        S7["Pagamentos & Cobranças (Sinal/Pix/Cartão)"]
        S8["Eventos de Domínio (appointment.*, quote.*, document.*, payment.*)"]
    end

    subgraph L3["Camada 3 — Módulos Verticais Especializados (Ativados pelo Mega Admin)"]
        V1["1. Clínicas Médicas"]
        V2["2. Advocacia"]
        V3["3. Veterinárias"]
        V4["4. Odontologia"]
        V5["5. Estética"]
        V6["6. Limpeza"]
        V7["7. Barbearias & Salões"]
        V8["8. Oficinas Mecânicas"]
        V9["9. Imobiliárias"]
        V10["10. Demais (Psicologia, Nutrição, Academias, Escolas, Assistência, Home Care, Consultorias, Residenciais)"]
    end

    Gov ==> Guard
    Guard --> L1
    Guard --> L2
    Guard --> L3
    L1 <--> L2
    L2 <--> L3
```

### 3.3 Fluxo Operacional de IA com Tool Calling (Exemplo: Clínica Médica)
```mermaid
sequenceDiagram
    actor Paciente as Paciente (WhatsApp)
    participant WA as Webhook Meta/WAHA
    participant AI as AI Orchestrator (Multi-Turn + Zod)
    participant Gate as Module & Permission Guard
    participant Tools as Tool Registry (Operacional)
    participant DB as Postgres (Agenda + CRM)
    participant Bus as Domain Event Bus

    Paciente->>WA: "Boa tarde! O Dr. Paulo atende amanhã? Quanto custa?"
    WA->>AI: Contexto + Contato + Módulo ativo (medical_clinic_commercial)
    AI->>Gate: Validar módulo + allowlist do agente
    Gate-->>AI: Autorizado (read_professional, read_price, check_availability)
    AI->>Tools: get_professional("Dr. Paulo")
    AI->>Tools: get_service_price(service="Consulta", professional="Dr. Paulo")
    AI->>Tools: check_availability(professional="Dr. Paulo", date="amanhã")
    Tools->>DB: Consultas reais com account_id + timezone da unidade
    DB-->>Tools: R$ 350,00 | Slots: 10:00, 15:30
    Tools-->>AI: Dados verificados (proibido inventar)
    AI-->>Paciente: "A consulta particular com o Dr. Paulo custa R$ 350. Amanhã temos 10h e 15h30. Qual prefere?"
    Paciente->>WA: "Pode ser às 15h30."
    WA->>AI: Turno de confirmação
    AI->>Tools: hold_slot(TTL 5m) -> book_appointment(idempotency_key)
    Tools->>DB: INSERT meetings (EXCLUSION constraint anti-dupla reserva) + UPDATE deal stage
    Tools->>Bus: emitDomainEvent("appointment.created", payload)
    Bus->>WA: Dispara automação de confirmação / lembrete 24h
    AI-->>Paciente: "Pronto! Sua consulta está agendada para amanhã, às 15h30."
```

---

## 4. Inventário de Funcionalidades (Classificação Obrigatória — Seção 17)

Legenda obrigatória: **EXISTENTE E FUNCIONAL** | **EXISTENTE PARCIALMENTE** | **EXISTENTE APENAS NO FRONTEND** | **EXISTENTE APENAS NO BACKEND** | **SIMULADA OU MOCKADA** | **INEXISTENTE** | **NÃO VERIFICADA** | **NECESSITA REFATORAÇÃO**.

| Domínio | Funcionalidade | Classificação | Evidências (Arquivos, Endpoints, Tabelas) |
|---|---|---|---|
| **Comunicação** | WhatsApp Meta Cloud API (texto, mídia, templates, interativos, reações, BSUID) | **EXISTENTE E FUNCIONAL** | `src/lib/whatsapp/providers/meta-provider.ts`, `/api/whatsapp/webhook`, `whatsapp_config`, `whatsapp_channels`, `message_templates` |
| **Comunicação** | WhatsApp WAHA Não Oficial (multi-instância, QR Code, voz, `@lid`, sync) | **EXISTENTE E FUNCIONAL** | `src/lib/whatsapp/providers/waha-provider.ts`, `/api/whatsapp/instances`, `/api/whatsapp/webhooks/waha`, `whatsapp_channels` |
| **Comunicação** | Paridade Webhook WAHA ↔ Automações/Webhooks Outbound | **NECESSITA REFATORAÇÃO** | `src/app/api/whatsapp/webhooks/waha/route.ts` não chama `runAutomationsForTrigger`, `resumeAwaitingReply` nem `dispatchWebhookEvent` |
| **Comunicação** | Inbox Realtime, filtros, SLA, Round-Robin, Quick Replies, gravação Opus | **EXISTENTE E FUNCIONAL** | `src/app/(dashboard)/inbox/page.tsx`, `src/lib/routing/round-robin.ts`, `conversations`, `messages`, `quick_replies`, `member_presence` |
| **Comunicação** | Deduplicação de mensagens (`wamid`) e contatos (9º dígito BR / BSUID) | **EXISTENTE E FUNCIONAL** | `037_webhook_broadcast_reliability.sql`, `022_contact_phone_dedup.sql`, `src/lib/contacts/dedupe.ts`, `src/lib/whatsapp/wa-identity.ts` |
| **Comunicação** | Departamentos / Setores de atendimento | **EXISTENTE APENAS NO BACKEND** | Tabelas/colunas `team_sectors`, `profiles.sector_id`, `conversations.sector_id` criadas na migration `107`, **0 referências em `src/`** |
| **Comunicação** | Janela de 24h Meta | **EXISTENTE PARCIALMENTE** | Bloqueada no composer (`message-composer.tsx`), mas `send-message.ts` não pré-valida no backend |
| **Comunicação** | Consentimento (Opt-in/Opt-out) para WhatsApp | **INEXISTENTE** | Existe apenas `email_suppression_list` (E-mail) e `voice_do_not_call` (Voz); nada em WhatsApp |
| **Comunicação** | Mensagens agendadas (1-to-1 e Broadcasts agendados) | **EXISTENTE PARCIALMENTE** | Coluna `broadcasts.scheduled_at` existe, mas envio é imediato client-side; 1-to-1 agendado é **INEXISTENTE** |
| **Comunicação** | E-mail Outbound (Resend/SMTP) + Webchat + Voicebox TTS/STT | **EXISTENTE E FUNCIONAL** | `src/lib/email/*`, `/api/webchat/message`, `src/lib/voice/voicebox-client.ts`, `/api/voice/*` |
| **Comunicação** | Chamadas VoIP / Wacalls | **EXISTENTE APENAS NO BACKEND** | Tabelas `voice_calls*` (`109`) e `/api/webhooks/voice/[provider]` ativos, módulo desativado na `123_remove_wacalls.sql` |
| **CRM** | Contatos, Tags, Campos Customizados, Notas, Importação CSV | **EXISTENTE E FUNCIONAL** | `contacts`, `tags`, `custom_fields`, `contact_custom_values`, `contact_notes`, `/contacts` |
| **CRM** | Pipelines, Kanban DnD, Deals, Motivos de Perda, Origem, Tarefas | **EXISTENTE E FUNCIONAL** | `pipelines`, `pipeline_stages`, `deals`, `deal_events`, `tasks`, `/pipelines`, `/tasks` |
| **CRM** | Prospecção B2B (GMaps, Radar CNPJ, ICP, Enriquecimento, Conversão) | **EXISTENTE E FUNCIONAL** | `companies`, `prospecting_leads`, `icp_definitions`, `/prospecting`, `/api/prospecting/*` |
| **CRM** | Empresas vinculadas ao CRM (`contacts`/`deals`) | **EXISTENTE PARCIALMENTE** | `companies` só vincula a `prospecting_leads`; `contacts.company` é texto livre sem FK |
| **CRM** | Entidade Clientes (pós-venda), Orçamentos, Propostas e Contratos | **INEXISTENTE** | Apenas nomes de estágios de pipeline ou texto livre em `vertical_records` |
| **IA** | Provedores (OpenAI, Anthropic, OpenAI-compatible, FreeLLM) + Créditos | **EXISTENTE E FUNCIONAL** | `src/lib/ai/providers/*`, `ai_configs`, `freellm_account_credits`, `platform_freellm_config` |
| **IA** | Agentes/Presets por nicho, SDR BANT, Playground, Draft | **EXISTENTE E FUNCIONAL** | `ai_agent_presets`, `sdr_configurations`, `sdr_qualifications`, `/agents`, `/ai/sdr` |
| **IA** | RAG Híbrido (`pgvector` HNSW + FTS) | **EXISTENTE PARCIALMENTE** | `ai_knowledge_documents`, `ai_knowledge_chunks`, `src/lib/ai/knowledge.ts` — só texto colado (sem PDF/DOCX/URL, sem overlap, global por conta) |
| **IA** | Function Calling / Tool Calling Operacional | **NECESSITA REFATORAÇÃO** | Apenas 7 tools em `src/lib/ai/tools.ts`, 1 rodada sem loop, Anthropic sem tools, sem Zod, sem checagem de módulo/allowlist, fallback regex `[[ACTION:...]]` inseguro, sem log de execução |
| **IA** | Limite de turnos de IA por conversa | **NECESSITA REFATORAÇÃO** | `131_unlimited_ai_reply_slots.sql` removeu o teto por conversa em `auto-reply.ts` |
| **Automações** | Flows Visuais (`@xyflow/react`, 31 nós, Typebot-compat, Micro-forms) | **EXISTENTE E FUNCIONAL** | `src/lib/flows/engine.ts`, `flows`, `flow_nodes`, `flow_runs`, `flow_form_sessions`, `/flows` |
| **Automações** | Regras de Automação (8 triggers, 14 ações, `wait`/`wait_for_reply`) | **EXISTENTE PARCIALMENTE** | `src/lib/automations/engine.ts`, `automations`, `/api/automations/cron` — sem retry, sem cancelamento de `wait` ao responder, ausente no WAHA |
| **Automações** | Cadências / Follow-up Sequencial com Stop-on-Reply | **NECESSITA REFATORAÇÃO** | `src/lib/cadences/engine.ts`, `/api/cadences/queue` — sem lock anti-duplicidade, sem retry, só executa `whatsapp`/`email`, não itera hosted multi-DB |
| **Automações** | Event Bus Interno de Domínio (para eventos verticais) | **INEXISTENTE** | Webhooks/n8n suportam apenas 3 eventos fixos; acoplamento direto por função |
| **Agenda** | Calendário interno, serviços, profissionais, recursos físicos, página pública | **EXISTENTE E FUNCIONAL** | `meetings`, `scheduling_*` (`119`/`120`/`126`), `/agenda`, `/agenda/[token]`, `src/lib/scheduling/slots.ts` |
| **Agenda** | Concorrência, Timezone real, Revalidação no reagendamento, Cancelamento online | **NECESSITA REFATORAÇÃO** | Offset `-03:00` hardcoded, sem constraint de exclusão no Postgres, `PATCH` não revalida conflito, `cancellation_hours` não enforçado |
| **Agenda** | Bloqueios/Férias/Feriados, Unidades, Recorrência, Lista de Espera, TTL Hold | **INEXISTENTE** | Nenhuma tabela, API ou UI |
| **Agenda** | Integração Google Calendar / Outlook / Cal.com | **EXISTENTE PARCIALMENTE** | Apenas `POST` unidirecional em `/api/calendar/book` (desconectado de `/api/scheduling/*`), sem OAuth refresh/busy-slots; Outlook **INEXISTENTE** |
| **Serviços/Preços** | Catálogo básico de serviços (preço único, duração, buffer) | **EXISTENTE E FUNCIONAL** | `scheduling_services`, `catalog-manager.tsx` |
| **Serviços/Preços** | Preços por profissional/unidade/convênio, Produtos/SKU, Pacotes, Comissões | **INEXISTENTE** | Apenas coluna única `scheduling_services.price` |
| **Pagamentos** | Billing SaaS (Mercado Pago + PagBank) e Pix em Fluxos (AbacatePay) | **EXISTENTE E FUNCIONAL** | `src/lib/platform/billing.ts`, `settle_billing_checkout` (`122`), `src/lib/payments/abacatepay.ts`, `pix_payments` |
| **Pagamentos** | Stone / Infinito Pay | **EXISTENTE PARCIALMENTE** | Schema/UI existem (`platform_payment_connections`), mas `billing.ts` rejeita em runtime |
| **Pagamentos** | Stripe / Asaas (`src/lib/saas/gateway.ts`) | **SIMULADA OU MOCKADA** | Apenas `sandbox` simulado; `stripe` e `asaas` lançam erro |
| **Documentos** | Upload de mídia (Supabase Storage + MinIO presigned `PUT`) e Micro-forms | **EXISTENTE E FUNCIONAL** | `src/lib/storage/*`, `/api/media/presign`, `/f/[token]`, `flow_form_sessions` |
| **Documentos** | Documentos privados (Signed `GET`), Solicitação/Checklist, Upload em Form, Versões, Assinatura Eletrônica, Geração de PDF | **INEXISTENTE** | Buckets `chat-media`/`flow-media` são `public = TRUE`; sem lib de PDF nem assinatura eletrônica |
| **Mega Admin** | Painel `/platform/*` (tenants, revendas, planos, módulos, licenças, auditoria) | **EXISTENTE E FUNCIONAL** | 11 telas em `src/app/(dashboard)/platform/*`, 15 APIs em `/api/platform/*` |
| **Mega Admin** | Autoridade centralizada de módulos (RLS `account_modules`) | **EXISTENTE PARCIALMENTE** | `137_centralized_module_authority.sql` e `403` em `/api/account/modules` + `/api/reseller/companies/[id]/modules`, mas só **4/176** APIs checam módulo, fallback permissivo em `getEffectiveAccountModules()` e `ModuleGate` no front ainda oferece auto-ativação |
| **Verticais** | Módulos verticais (7 slugs em `vertical_records`) | **EXISTENTE PARCIALMENTE** | `092_vertical_records.sql`, `GET/POST /api/verticals/[module]/records` (sem `PATCH`/`DELETE`, sem relação com CRM/Agenda) |
| **Qualidade** | `typecheck`, `lint`, `vitest run` no ambiente local | **EXISTENTE PARCIALMENTE** | `eslint`: 0 erros (374 warnings); `tsc --noEmit`: 0 erros em `src/` (30 erros apenas em cache obsoleto `.next/types/` de rotas Wacalls removidas); `vitest run`: 1.869/1.872 passando (3 falhas em testes legados desatualizados de `/calls` e `/api/account/modules`) |

---

## 5. Inventário de APIs (176 Route Handlers em `src/app/api/`)

| Grupo de Rotas | Qtd | Principais Endpoints | Auth / Guard Aplicado | Module / Quota Gate |
|---|---|---|---|---|
| **Plataforma (Mega Admin)** | 15 | `/api/platform/{tenants,resellers,plans,modules,licenses,licenses/verify,payment-connections,freellm,emails/test,whatsapp-api,audit,stacks}` | `requirePlatformRole('mega_admin'\|'support')` (13), `410` (1), Pública (1: `licenses/verify`) | N/A (Control Plane) |
| **Revendas (Reseller)** | 11 | `/api/reseller/{companies,companies/[id]/modules,branding,domains,infra/test,plans,onboarding,stack}` | `requireResellerRole` / `requireResellerSuperAdmin`; `/modules` retorna `403` fixo | N/A |
| **Conta, Auth & Membros** | 14 | `/api/account/{modules,routing,impersonate,members,invitations}`, `/api/auth/*` | `getCurrentAccount()` / `requireRole()` / `requireCompanyAdmin()` | `/account/modules` bloqueia `PATCH` de módulos (`403`) |
| **WhatsApp & Canais** | 18 | `/api/whatsapp/{send,react,webhook,webhooks/waha,instances,config,sync,broadcast,broadcast/[id]/resume,templates/*,media/*}` | Sessão / HMAC Meta / `x-waha-webhook-secret` | `checkAccountQuota` em `instances`; **sem `requireModule`** em `broadcast`/`send` |
| **Inbox, Contatos & CRM** | 12 | `/api/inbox/{conversations,messages}/bulk-delete`, `/api/contacts/[id]/tags`, `/api/crm/stage-trigger`, `/api/quick-replies/*`, `/api/analytics/outbound` | `getCurrentAccount()` | **Sem `requireModule`** |
| **IA & RAG & SDR** | 14 | `/api/ai/{config,test,usage,draft,playground,generate-agent,autoreply/[id]}`, `/api/ai/presets/*`, `/api/ai/knowledge/*`, `/api/ai/sdr/*` | `getCurrentAccount()` | Apenas `/api/ai/config` usa `requireModule('ai_agents')` (**13 rotas sem gate!**) |
| **Automações, Flows, n8n, Engine** | 21 | `/api/automations/*`, `/api/flows/*`, `/api/n8n/*`, `/api/engine/*` | `getCurrentAccount()` / `CRON_SECRET` / webhook secret | **Nenhuma usa `requireModule`** |
| **Cadências, Email & Prospecção** | 18 | `/api/cadences/*`, `/api/email/*`, `/api/prospecting/*`, `/api/icp/*` | `getCurrentAccount()` / `CRON_SECRET` | Apenas `/api/cadences` e `/api/prospecting/radar` usam `requireModule` |
| **Agenda & Calendário** | 7 | `/api/scheduling/{config,slots,appointments,booking-page,public/[token],ai-draft}`, `/api/calendar/book` | `getCurrentAccount()` / Token público | **Sem `requireModule`** |
| **Verticais** | 1 | `/api/verticals/[module]/records` (`GET`, `POST`) | `getCurrentAccount()` | Usa `requireModule` (1 das 4 rotas!) |
| **Voz & Voicebox** | 6 | `/api/voice/{config,channels,profiles,stt,tts}`, `/api/webhooks/voice/[provider]` | `getCurrentAccount()` (**webhook sem validação de assinatura!**) | **Sem `requireModule`** |
| **Pagamentos & Billing** | 4 | `/api/billing/checkout`, `/api/webhooks/payments/[provider]`, `/api/payments/webhooks/abacatepay` | Sessão / Consulta API provedor / HMAC AbacatePay | N/A |
| **Storage, Webchat & Públicas** | 7 | `/api/media/presign`, `/api/webchat/message`, `/api/bot/[id]`, `/api/public/branding`, `/api/flows/public/form/[token]` | Sessão / `x-webchat-key` / Pública (`/api/bot/[id]` sem rate-limit) | N/A |
| **API Pública v1** | 10 | `/api/v1/{contacts,conversations,messages,broadcasts,leads,whoami}` | Bearer `woodesk_live_*` + scopes + `requireWhatsAppApiAccess` | Gate próprio de API |
| **Outros (Notificações, Stacks, Health, etc.)** | 18 | `/api/notifications/*`, `/api/stacks/heartbeat`, `/api/health`, `/api/google-business/*`, `/api/integrations/*`, `/api/webhooks/*` | Misto (`getCurrentAccount` / `CRON_SECRET` / público) | Parcial (`enforcePlanLimit` em apenas 8 rotas no sistema todo) |

> **Diagnóstico de Enforcement:** **61 de 176** rotas utilizam `supabaseAdmin()` (bypass de RLS), exigindo validação rigorosa de `account_id`, `role` e `module_code` na camada de aplicação — hoje presente em apenas **4 rotas** para módulos e **8 rotas** para limites de plano.

---

## 6. Inventário de Tabelas (117 Tabelas em 130 Migrations)

Todas as **117 tabelas** possuem `ENABLE ROW LEVEL SECURITY` ativo (`supabase/migrations/001` a `137`).

| Domínio | Qtd | Tabelas (e Migration de Origem) |
|---|---|---|
| **Identidade, Contas & Equipe** | 7 | `accounts` (017), `profiles` (001), `account_invitations` (017), `member_presence` (024), `team_sectors` (107), `email_verification_tokens` (064), `password_reset_tokens` (064) |
| **CRM, Contatos, Funis & Verticais** | 12 | `contacts`, `tags`, `contact_tags`, `custom_fields`, `contact_custom_values`, `contact_notes`, `pipelines`, `pipeline_stages`, `deals` (001), `tasks`, `deal_events` (047), `vertical_records` (092) |
| **Inbox, Mensagens & WhatsApp** | 9 | `conversations`, `messages`, `whatsapp_config`, `message_templates`, `broadcasts`, `broadcast_recipients` (001), `message_reactions` (009), `quick_replies` (035), `whatsapp_channels` (047) |
| **Automações, Flows, n8n & Engine** | 15 | `automations`, `automation_steps`, `automation_logs`, `automation_pending_executions` (006), `flows`, `flow_nodes`, `flow_runs`, `flow_run_events` (010), `flow_form_sessions` (087), `n8n_connections`, `n8n_workflows`, `n8n_executions` (056), `woodesk_engine_configs`, `woodesk_flow_bindings`, `woodesk_engine_logs` (086) |
| **IA, RAG, SDR & FreeLLM** | 10 | `ai_configs` (029), `ai_knowledge_documents`, `ai_knowledge_chunks` (030), `ai_usage_log` (033), `sdr_configurations`, `sdr_qualifications`, `meetings` (076), `freellm_account_credits`, `platform_freellm_config` (083), `ai_agent_presets` (084) |
| **Prospecção, ICP, Cadências, Email & GMN** | 15 | `companies`, `prospecting_lists`, `prospecting_leads` (072), `icp_definitions`, `lead_qualifications` (073), `cadences`, `cadence_steps`, `cadence_enrollments`, `cadence_logs` (074), `email_messages`, `email_suppression_list` (075), `place_categories`, `place_locations`, `google_business_configs` (085), `prospecting_searches` (101) |
| **Voicebox & Voice SDR** | 10 | `voicebox_configs` (093), `voicebox_profiles`, `voicebox_channel_bindings` (097), `voice_provider_accounts`, `voice_campaigns`, `voice_campaign_contacts`, `voice_calls`, `voice_call_events`, `voice_do_not_call`, `voice_transcripts` (109) |
| **Agenda Nativa** | 7 | `scheduling_services`, `scheduling_staff`, `scheduling_staff_services`, `scheduling_availability` (119), `scheduling_booking_pages` (120), `scheduling_settings`, `scheduling_resources` (126) |
| **API Pública, Webhooks & Integrações** | 4 | `api_keys` (026), `notifications` (027), `webhook_endpoints` (028), `tenant_integrations` (071) |
| **Plataforma SaaS, Planos, Módulos & Billing** | 17 | `platform_members`, `plans`, `plan_limits`, `subscriptions`, `usage_counters`, `audit_log` (048), `modules`, `plan_modules` (090), `account_modules` (108/137), `pix_payments` (095), `platform_payment_connections` (110), `billing_checkout_sessions`, `payment_webhook_events` (112), `whatsapp_api_plans`, `whatsapp_api_plan_limits`, `whatsapp_api_subscriptions`, `whatsapp_api_usage_counters` (118) |
| **Revendas, White-Label & Licenciamento** | 11 | `resellers`, `reseller_members` (049), `licenses`, `brand_settings` (050), `stack_licenses`, `license_denials`, `stacks` (051), `reseller_data_sources` (052), `tenant_hosts` (053), `stack_access_credentials` (059), `whatsapp_api_reseller_settings` (121) |

---

## 7. Relacionamentos do Banco de Dados

```mermaid
erDiagram
    resellers ||--o{ accounts : "reseller_id"
    resellers ||--o{ reseller_members : "reseller_id"
    resellers ||--o| reseller_data_sources : "reseller_id"
    resellers ||--o{ tenant_hosts : "reseller_id"

    plans ||--o{ plan_limits : "plan_id"
    plans ||--o{ plan_modules : "plan_id"
    modules ||--o{ plan_modules : "module_code"
    accounts ||--o{ subscriptions : "account_id"
    plans ||--o{ subscriptions : "plan_id"
    accounts ||--o{ account_modules : "account_id"
    modules ||--o{ account_modules : "module_code"

    accounts ||--o{ profiles : "account_id"
    accounts ||--o{ contacts : "account_id"
    accounts ||--o{ conversations : "account_id"
    accounts ||--o{ pipelines : "account_id"
    accounts ||--o{ deals : "account_id"
    accounts ||--o{ meetings : "account_id"
    accounts ||--o{ scheduling_services : "account_id"
    accounts ||--o{ scheduling_staff : "account_id"
    accounts ||--o{ scheduling_resources : "account_id"
    accounts ||--o{ vertical_records : "account_id"

    contacts ||--o{ conversations : "contact_id"
    conversations ||--o{ messages : "conversation_id"
    contacts ||--o{ deals : "contact_id"
    pipelines ||--o{ pipeline_stages : "pipeline_id"
    pipeline_stages ||--o{ deals : "stage_id"
    contacts ||--o{ tasks : "contact_id"
    deals ||--o{ tasks : "deal_id"

    contacts ||--o{ meetings : "contact_id"
    deals ||--o{ meetings : "deal_id"
    scheduling_services ||--o{ meetings : "service_id"
    scheduling_staff ||--o{ meetings : "staff_id"
    scheduling_resources ||--o{ meetings : "resource_id"
    scheduling_staff ||--o{ scheduling_staff_services : "staff_id"
    scheduling_services ||--o{ scheduling_staff_services : "service_id"
    scheduling_staff ||--o{ scheduling_availability : "staff_id"
```

**Observação crítica de modelagem:** `vertical_records` tem apenas `account_id`, **sem FK para `contacts`, `deals`, `conversations` ou `meetings`**. Da mesma forma, `place_locations` não tem FK com `scheduling_*` nem `meetings`, e `companies` não tem FK com `contacts` nem `deals`.

---

## 8. Inventário de Telas (54 Páginas em `src/app/`)

| Contexto | Qtd | Rotas de Página |
|---|---|---|
| **Raiz** | 1 | `/` |
| **Autenticação `(auth)/`** | 5 | `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/verify-email` |
| **Públicas / Externas** | 4 | `/agenda/[token]`, `/bot/[id]`, `/f/[token]`, `/join/[token]` |
| **Dashboard Empresa `(dashboard)/`** | 31 | `/admin`, `/dashboard`, `/inbox`, `/notifications`, `/contacts`, `/tasks`, `/pipelines`, `/agenda`, `/channels`, `/agents`, `/ai/sdr`, `/automations`, `/automations/new`, `/automations/[id]/edit`, `/automations/[id]/logs`, `/automations/engine`, `/broadcasts`, `/broadcasts/new`, `/broadcasts/[id]`, `/cadences`, `/flows`, `/flows/[id]`, `/flows/[id]/runs`, `/modules`, `/modules/[module]`, `/prospecting`, `/prospecting/icp`, `/settings`, `/settings/integrations`, `/settings/members`, `/settings/quick-replies`, `/settings/routing`, `/settings/segment` |
| **Portal Revenda `(dashboard)/reseller/`** | 2 | `/reseller`, `/reseller/onboarding` |
| **Mega Admin `(dashboard)/platform/`** | 11 | `/platform`, `/platform/audit`, `/platform/emails`, `/platform/freellm`, `/platform/licenses`, `/platform/modules`, `/platform/payment-connections`, `/platform/plans`, `/platform/resellers`, `/platform/tenants`, `/platform/whatsapp-api` |

**Design System & Navegação (`src/components/layout/`):**
- `Sidebar` recolhível (`240px` ↔ `68px`, auto-recolhe em `/inbox` e `/flows/[id]`), `Header`, `BottomNav` mobile (`lg:hidden`), `BrandProvider` (white-label por revenda/domínio via CSS vars `oklch`), 2 modos (`light`/`dark`) e 6 acentos.
- `buildCompanyNavItems` (`src/lib/navigation/company-nav.ts`) agrupa a navegação em `support`, `crm`, `campaigns`, `channels`, `ai`, `settings` e exibe módulos verticais dinamicamente (0 ativos = oculto; 1 ativo = link direto `/modules/<slug>`; 2+ ativos = `/modules`).
- **i18n parcial:** `next-intl` usa `NEXT_PUBLIC_APP_LOCALE` estático (sem seletor por usuário/conta) e diversas telas novas (`agenda`, `platform/*`, `reseller/*`, `module-gate.tsx`) têm strings PT-BR hardcoded.

---

## 9. Inventário de Permissões

| Camada | Entidade / Tabela | Roles / Hierarquia | Funções de Verificação | Lacunas Identificadas |
|---|---|---|---|---|
| **Plataforma (Mega Admin)** | `platform_members` | `mega_admin`, `support` | SQL `is_platform_member(role)` (`SECURITY DEFINER`); TS `requirePlatformRole()` | Sem `layout.tsx` server-side em `/platform/*` (gate apenas client-side nas páginas, embora APIs estejam protegidas) |
| **Revenda** | `reseller_members` | `super_admin`, `support` | TS `requireResellerRole()`, `requireResellerSuperAdmin()` | Sem `layout.tsx` server-side em `/reseller/*`; cookie de impersonation sem assinatura HMAC |
| **Empresa (Tenant)** | `profiles.account_role` | `owner` (6) > `admin` (5) > `coordinator` (4) > `supervisor`/`bko`/`quality` (3) > `agent` (2) > `viewer` (1) | SQL `is_account_member(account_id, min_role)`; TS `requireRole()`, `requireCompanyAdmin()`, `<RequireRole>` | Visibilidade de conversas bem aplicada (`agent`/`viewer` só veem atribuídas), mas não há **RBAC granular por recurso/módulo** nem **separação de dados clínicos/jurídicos sensíveis** (um recepcionista `agent` ou `admin` veria tudo se não houver escopo clínico) |
| **Módulos & Planos** | `modules`, `plan_modules`, `account_modules` | `enabled`, `disabled`, `suspended`, `trial`, `expired` | TS `requireModule()`, `hasModule()`, `hasActiveModule()`, `<ModuleGate>` | Apenas **4/176 APIs** checam módulo; `getEffectiveAccountModules()` tem fallback permissivo legado; `<ModuleGate>` ainda tenta oferecer auto-ativação |
| **API Pública v1** | `api_keys` | Scopes por chave (`woodesk_live_*`) + `requireWhatsAppApiAccess` | `src/lib/auth/api-context.ts` | Adequado para escopo WhatsApp API |

---

## 10. Inventário de Ferramentas da IA

### 10.1 Tools Existentes Hoje (`src/lib/ai/tool-definitions.ts` e `src/lib/ai/tools.ts`)
| # | Tool | O que faz hoje | Falhas / Limitações Críticas |
|---|---|---|---|
| 1 | `classify_conversation` | Atualiza `conversations.commercial_classification` (`contact`/`opportunity`) | Requer `confidence >= 0.7`; sem log de auditoria |
| 2 | `check_availability` | Consulta `scheduling_*` + `meetings` e retorna slots, `services_catalog` e `staff_list` | Exige `date` obrigatório; timezone `-03:00` hardcoded; não verifica módulo |
| 3 | `schedule_meeting` | Insere em `meetings` (`source: 'ai_agent'`) | Só valida conflito se `staff_name` der match exato; se data inválida, agenda silenciosamente para `now + 24h`!; sem lock anti-dupla reserva |
| 4 | `qualify_lead` | Calcula BANT e faz upsert em `sdr_qualifications` | Não valida módulo SDR/IA |
| 5 | `update_crm_stage` | Move `deals.stage_id` por match parcial de nome | Falha se não houver deal; query de update sem `.eq('account_id', ctx.accountId)` (defense-in-depth ausente) |
| 6 | `transfer_to_human` | Desativa IA e atribui para `handoffAgentId` global | Não escolhe setor/fila/especialista; update sem `.eq('account_id', ctx.accountId)` |
| 7 | `search_knowledge_base` | Executa `retrieveKnowledge` (pgvector + FTS) | KB global por conta (não segmentada por agente/módulo) |

### 10.2 Lacunas Estruturais da IA & Tools Necessárias para Módulos Verticais
- **Gargalos do motor atual:** Apenas **1 rodada** de tool calling (sem loop multi-step); **Anthropic não suporta tools**; sem validação **Zod**; `autonomous_actions` de `ai_agent_presets` é ignorado; fallback inline `[[ACTION:...]]` vulnerável a prompt injection; `ai_usage_log` não grava tool calls nem erros; teto de respostas por conversa removido na migration `131`.
- **Tools obrigatórias a implementar (respeitando `account_modules` e regras de negócio):**
  - `list_professionals` / `get_professional` (por especialidade, unidade, serviço)
  - `list_services` / `get_service_price` (preço real por profissional, unidade e convênio/particular)
  - `check_availability` (refatorada: timezone da unidade, bloqueios/férias/feriados, sem exigir data única)
  - `hold_slot` / `create_appointment` (com `idempotency_key`, lock transacional e validação estrita de data)
  - `confirm_appointment`, `cancel_appointment` (respeitando `cancellation_hours`), `reschedule_appointment`
  - `upsert_customer_profile` (cadastrar/atualizar contato + vínculo vertical sem duplicar)
  - `request_documents` (gera link seguro de coleta com upload e checklist)
  - `create_opportunity` (cria deal no funil/etapa correta vinculado ao contato/conversa)
  - `route_to_department` (encaminha para setor/fila/especialista específico)
  - `get_request_status` (consulta status de agendamento, orçamento, documento ou caso/OS)

---

## 11. Inventário de Automações

| Subsistema | Arquivos Principais | Tabelas | Gatilhos / Nós | Lacunas Críticas |
|---|---|---|---|---|
| **1. Automations Engine** | `src/lib/automations/engine.ts`, `/api/automations/cron` | `automations`, `automation_steps`, `automation_logs`, `automation_pending_executions` | 8 triggers (`new_message_received`, `first_inbound_message`, `keyword_match`, `new_contact_created`, `conversation_assigned`, `tag_added`, `time_based`, `interactive_reply`), 14 ações | **Não é chamado pelo webhook WAHA**; `wait` não cancela se lead responder; sem retry automático |
| **2. Flows Engine (`@xyflow/react`)** | `src/lib/flows/engine.ts`, `/api/flows/cron`, `/f/[token]` | `flows`, `flow_nodes`, `flow_runs`, `flow_run_events`, `flow_form_sessions` | 3 triggers (`keyword`, `first_inbound_message`, `manual`), **31 tipos de nós** (Typebot-compat, Pix AbacatePay, Micro-forms) | Não possui trigger por eventos de domínio (`domain_event`) |
| **3. Cadências (Follow-up)** | `src/lib/cadences/engine.ts`, `stop-on-reply.ts`, `/api/cadences/queue` | `cadences`, `cadence_steps`, `cadence_enrollments`, `cadence_logs` | Sequências multi-passo com `stop_on_reply`, horário comercial e IA opcional | **Sem lock otimista na fila** (risco de envio duplicado em crons concorrentes); avança passo mesmo em falha; só executa `whatsapp`/`email`; não itera hosted multi-DB |
| **4. Broadcasts / Campanhas** | `src/lib/whatsapp/broadcast-core.ts`, `broadcast-resume.ts` | `broadcasts`, `broadcast_recipients` | Disparo em massa com retomada (`delivery_locked_at`) e `replyAgent` | Disparo inicial roda client-side no browser; sem agendamento futuro server-side nem recorrência |
| **5. Webhooks Outbound, n8n & Woodesk Engine** | `src/lib/webhooks/deliver.ts`, `src/lib/n8n/dispatch.ts`, `src/lib/engine/*` | `webhook_endpoints`, `n8n_*`, `woodesk_engine_*` | Apenas **3 eventos** (`message.received`, `message.status_updated`, `conversation.created`) | Vocabulário fechado; webhooks outbound ausentes no WAHA |

> **Templates por Segmento:** `src/lib/automations/templates.ts` tem apenas 7 templates estáticos e `src/lib/segments/seeding.ts` faz seeding apenas de pipeline + `custom_fields`, sem provisionar automações, flows ou cadências por vertical.

---

## 12. Inventário de Integrações

| Categoria | Integração | Status | Evidência |
|---|---|---|---|
| **Mensageria** | Meta WhatsApp Business Cloud API | **Funcional** | `src/lib/whatsapp/providers/meta-provider.ts` |
| **Mensageria** | WAHA (NOWEB/Baileys) | **Funcional** | `src/lib/whatsapp/providers/waha-provider.ts`, `docker-compose.waha.yml` |
| **IA** | OpenAI, Anthropic, OpenAI-compatible, FreeLLM | **Funcional** (Anthropic sem tools) | `src/lib/ai/providers/*`, `src/lib/ai/freellm-platform.ts` |
| **Voz / Áudio** | Voicebox (Kokoro TTS/STT), Whisper/Groq STT | **Funcional** | `src/lib/voice/voicebox-client.ts`, `src/lib/audio/*` |
| **Pagamentos** | Mercado Pago & PagBank (Planos SaaS) | **Funcional** | `src/lib/platform/billing.ts`, `settle_billing_checkout` |
| **Pagamentos** | AbacatePay (Pix em Fluxos) | **Funcional** | `src/lib/payments/abacatepay.ts`, `/api/payments/webhooks/abacatepay` |
| **Pagamentos** | Stone / Infinito Pay | **Parcial (bloqueado em runtime)** | `platform_payment_connections` + erro explícito em `billing.ts` |
| **Pagamentos** | Stripe / Asaas | **Simulado / Stub** | `src/lib/saas/gateway.ts` |
| **Storage** | MinIO S3 & Supabase Storage | **Funcional** (buckets públicos) | `src/lib/storage/*`, `/api/media/presign` |
| **E-mail** | Resend & SMTP (Nodemailer) | **Funcional (outbound)** | `src/lib/email/*` |
| **Automação Externa** | n8n, Typebot, Woodesk Engine (ChatbotX), MCP Server | **Funcional** | `src/lib/n8n/*`, `src/lib/flows/typebot-converter.ts`, `src/lib/engine/*`, `mcp-server/` |
| **Prospecção** | Google Maps Scraper (`gosom` / `rastro`), CNPJ ETL, Google Business | **Funcional** | `services/garimpo/`, `services/cnpj-pipeline/`, `src/lib/prospecting/*`, `085` |
| **Calendário Externo** | Google Calendar / Cal.com / Calendly | **Parcial (unidirecional / desconectado)** | `src/lib/calendar/booking.ts` (sem OAuth refresh, sem busy-slots, fora de `/api/scheduling/*`) |

---

## 13. Funcionalidades Reutilizáveis (Core + Base Compartilhada)

1. **Comunicação Unificada:** `sendMessageToConversation`, abstração `WhatsAppProvider` (Meta + WAHA), deduplicação de mensagens (`wamid`) e contatos (9º dígito BR / BSUID), Inbox Realtime, SLA, Round-Robin, Quick Replies, Voicebox TTS/STT, E-mail transacional.
2. **CRM Core:** `contacts`, `tags`, `custom_fields`, `contact_notes`, `pipelines`, `pipeline_stages`, `deals`, `deal_events`, `tasks`, Kanban DnD e Analytics de funil.
3. **Motor de Fluxos Visuais (`@xyflow/react`) & Micro-Forms (`/f/[token]`):** Excelente base para triagens clínicas, jurídicas, veterinárias e orçamentárias (bastando adicionar tipo de campo `file` privado e trigger `domain_event`).
4. **Agenda Nativa Multinicho (`scheduling_*` + `meetings` + `/agenda/[token]`):** Base direta para o Motor Central de Agendamentos após endurecimento de concorrência, timezone, bloqueios e unidades.
5. **Infraestrutura Multi-tenant & White-label:** RLS 100%, `tenant_hosts`, `BrandProvider`, `audit_log`, `plans`/`subscriptions`/`account_modules` (`137`), `platform_payment_connections` (Mercado Pago/PagBank) e Pix AbacatePay.

---

## 14. Funcionalidades Inexistentes (Lacunas Críticas para os Módulos Verticais)

1. **Event Bus Interno (`emitDomainEvent`)** conectando eventos operacionais (`appointment.*`, `quote.*`, `document.*`, `payment.*`, `legal_case.*`, `vaccination.due`, `module.*`) aos motores de automação, flows, cadências e webhooks.
2. **Motor de Agenda Enterprise:** bloqueios/férias/feriados, horários por unidade/filial, reservas temporárias com TTL (`slot_holds`), constraint de exclusão contra dupla reserva, idempotência, recorrência, lista de espera, link de confirmação/cancelamento/reagendamento pelo cliente e sync bidirecional Google/Outlook Calendar.
3. **Catálogo Avançado, Preços Dinâmicos, Orçamentos e Cobrança Operacional:** tabela de produtos/SKU, subcategorias, preços por profissional/unidade/convênio, pacotes/sessões, descontos/cupons, comissões, orçamentos/propostas (`quotes` + `quote_items`), cobrança recorrente e faturas (`invoices`) vinculadas ao cliente final.
4. **Gestão Documental Segura & LGPD:** buckets privados com signed URLs temporárias (`GET`), upload de arquivos em formulários públicos (`/f/[token]`), checklist de solicitação/validação de documentos, versionamento, retenção/expurgo automático, geração de PDFs/contratos, assinatura eletrônica, opt-in/opt-out de WhatsApp e fluxo de portabilidade/anonimização (Art. 18 LGPD).
5. **Governança Operacional da IA:** loop multi-turn de tool calling, validação Zod, filtro dinâmico de tools por `account_modules` e `autonomous_actions`, log auditável de chamadas/erros de IA, suporte a tools na Anthropic e upload de PDF/DOCX na KB segmentada por agente.
6. **UI/API de Departamentos/Setores (`team_sectors`)** e roteamento/transferência para filas especializadas.
7. **Entidades Especializadas por Vertical** (pacientes/prontuários restritos, tutores/pets/vacinas, clientes jurídicos/casos/prazos, veículos/OS, imóveis/proprietários/visitas, etc.) com separação de sigilo.

---

## 15. Duplicidades Identificadas

| # | Duplicidade | Evidência no Código | Impacto | Recomendação |
|---|---|---|---|---|
| 1 | **`whatsapp_config` vs. `whatsapp_channels`** | `001` vs. `047`/`079`/`080`; resolução em cascata em `send-message.ts` e `broadcast/route.ts` | Complexidade extra em todo envio e webhook | Consolidar gradualmente sobre `whatsapp_channels` como fonte única |
| 2 | **`meetings` (`/api/calendar/book`) vs. Agenda Nativa (`/api/scheduling/*`)** | `src/lib/calendar/booking.ts` (legado SDR) vs. `src/lib/scheduling/slots.ts` | Google Calendar unidirecional preso ao endpoint legado, desconectado da agenda nativa | Unificar sobre um único `SchedulingService` usando `meetings` + `scheduling_*` |
| 3 | **`prospecting_leads` vs. `contacts` e `companies` vs. `contacts.company`** | `072` vs. `001`; conversão cria cópia sem FK `contact_id` nem `contacts.company_id` | Divergência cadastral após conversão de lead para CRM | Adicionar FKs opcionais `prospecting_leads.contact_id` e `contacts.company_id` |
| 4 | **Configuração de IA em `ai_configs` vs. `tenant_integrations`** | `src/lib/ai/providers/*` lê `ai_configs`, enquanto `sdr-agent.ts` e `cadences/engine.ts` leem `tenant_integrations ('ai_provider')` | Chaves e provedores divergentes entre Auto-Reply, SDR e Cadências | Unificar resolução de provedor de IA em um único `resolveAccountAiClient()` |
| 5 | **3 Engines de Criptografia AES-256-GCM** | `src/lib/crypto/secrets.ts`, `src/lib/whatsapp/encryption.ts`, `src/lib/integrations/crypto.ts` | Chaves e formatos distintos (`CREDENTIALS_MASTER_KEY` vs `ENCRYPTION_KEY`), fallback `0x42` em dev | Consolidar em um único pacote `src/lib/crypto/vault.ts` com envelope versionado |
| 6 | **5 Motores de Automação/Disparo sem Orquestração Comum** | `automations`, `flows`, `cadences`, `broadcasts`, `webhooks/n8n/engine` | Paridade quebrada (WAHA sem `automations`), duplicidade de lógica de envio e logs dispersos | Manter especialidades, mas acoplar todos ao `emitDomainEvent` e à fila unificada |

---

## 16. Dívidas Técnicas & Status das Verificações Estáticas

### 16.1 Status de `typecheck`, `lint` e `test` (Verificados Integralmente Fora do Sandbox)
Em conformidade com a ressalva técnica da solicitação, executamos os três comandos diretamente sobre o repositório `d:\WACRM` (somente leitura, sem alterar nenhum arquivo):

- **`npm run lint` (`eslint`) — APROVADO (Exit Code 0):**
  - **0 erros**, **374 warnings** (16 auto-corrigíveis com `--fix`; maioria `@typescript-eslint/no-explicit-any`, `no-unused-vars` e regras `react-hooks/*` configuradas como `warn` em `eslint.config.mjs`).
- **`npm run typecheck` (`tsc --noEmit`) — 0 ERROS EM `src/` (Exit Code 1 por cache `.next` obsoleto):**
  - **Nenhum erro de tipagem no código-fonte `src/`.**
  - Os **30 erros reportados** estão 100% restritos aos arquivos gerados obsoletos `.next/types/` e `.next/dev/types/` que ainda referenciam rotas removidas do Wacalls (`src/app/(dashboard)/calls/page.js`, `src/app/(dashboard)/voice-campaigns/page.js`, `src/app/api/voice-campaigns/**`, `src/app/api/woocalls/**`). Limpar `.next/` e regenerar o build resolve todos os 30 erros imediatamente.
- **`npm run test` (`vitest run`) — 1.869 / 1.872 TESTES PASSANDO (99,84%, Exit Code 1):**
  - **194 arquivos de teste** executados em `78,55s`: **192 arquivos passaram**, **2 arquivos falharam** (3 testes no total).
  - As **3 falhas são testes legados desatualizados** que ainda esperam comportamentos anteriores às migrations `123` (remoção de Wacalls) e `137` (centralização de módulos no Mega Admin):
    1. `src/proxy.test.ts:181` — `redirects a signed-out visitor from /calls to /login`: recebeu `200`, esperava `307` (a rota `/calls` foi removida).
    2. `src/app/api/account/modules/route.test.ts:155` — `PATCH toggles a single module`: recebeu `403`, esperava `400` (o endpoint agora bloqueia corretamente com `403` a alteração de módulos pelo tenant).
    3. `src/app/api/account/modules/route.test.ts:206` — `PATCH applies niche preset`: esperava chamada a `applyNicheModules`, que deixou de ser invocada pelo tenant após a centralização no Mega Admin (`137`).
- **Ação imediata no início da Fase 0:** Limpar o cache `.next/types/` e atualizar os 3 testes legados (`proxy.test.ts` e `account/modules/route.test.ts`) para atingir **100% verde** (`0 erros` em `tsc`, `eslint` e `vitest`) antes das implementações.

### 16.2 Principais Dívidas Técnicas no Código
1. **Numeração de migrations inconsistente:** Dois arquivos com prefixo `136_` (`136_repair_storage_select_policies.sql` e `136_whatsapp_import_period.sql`) e saltos (`063`, `067–069`, `124`, `128`).
2. **Paridade quebrada no webhook WAHA:** `src/app/api/whatsapp/webhooks/waha/route.ts` não executa `resumeAwaitingReply`, `runAutomationsForTrigger` nem `dispatchWebhookEvent`.
3. **Concorrência na fila de cadências:** `src/app/api/cadences/queue/route.ts` não faz lock otimista (duas execuções do cron duplicam envios), avança passo mesmo após falha e não itera bancos dedicados (`getHostedTenantAdminClients()`).
4. **Broadcast inicial no browser:** `src/components/broadcasts/step4-schedule-send.tsx` executa o loop inicial de envio no cliente (fechar a aba interrompe).
5. **Estado em memória em ambiente escalável:** `src/lib/rate-limit.ts` (`new Map()`) e `pendingDebounce` em `src/lib/ai/auto-reply.ts` não sobrevivem a múltiplas réplicas, mesmo com `woocrm-redis` provisionado no `docker-compose.portainer.yml`.
6. **Timezone `-03:00` hardcoded na Agenda:** Presente em `src/lib/scheduling/slots.ts`, `slots/route.ts`, `public/[token]/route.ts` e `src/lib/ai/tools.ts`, ignorando o campo `timezone` salvo em `scheduling_availability` e `scheduling_settings`.
7. **Inconsistência de `deposit_amount`:** Coluna existe em `scheduling_services` (`126`), mas `POST /api/scheduling/config` não a persiste.
8. **i18n incompleto e estático:** Locale fixo em env (`NEXT_PUBLIC_APP_LOCALE`) e strings PT-BR hardcoded em telas recentes (`agenda`, `platform/*`, `reseller/*`, `module-gate.tsx`).
9. **Dashboard com agregação client-side:** `src/lib/dashboard/queries.ts` agrega no cliente em vez de views/RPCs materializadas (risco de degradação com alto volume).
10. **Resquícios de código morto/descontinuado:** `services/whatsmeow/` (pastas vazias), `src/lib/saas/gateway.ts` (stub Stripe/Asaas), módulo `calls` removido na `123` mas com rotas/tabelas ainda ativas.

---

## 17. Vulnerabilidades Identificadas & Auditoria de Segurança e LGPD

### 17.1 Vulnerabilidades Técnicas Encontradas
| Severidade | Achado | Localização Exata | Risco / Exploração | Correção Obrigatória |
|---|---|---|---|---|
| **CRÍTICA** | **Webhook de Voz sem validação de assinatura** | `src/app/api/webhooks/voice/[provider]/route.ts` (L13) | Grava `signature_valid: true` hardcoded usando `supabaseAdmin()`. Qualquer atacante forja eventos de chamadas e adultera `voice_calls`/`voice_campaign_contacts`. | Implementar validação HMAC/secret por provedor ou desativar/remover o endpoint se Wacalls estiver descontinuado. |
| **ALTA** | **Abuso de IA (Prompt Injection + Billing DoS) e exposição de fluxos em `/api/bot/[id]`** | `src/app/api/bot/[id]/route.ts` | Endpoint público sem rate limit. `GET` expõe `account_id` e `flow_nodes` mesmo de fluxos `draft`/`paused`. `POST` (`ai_chat`) aceita `body.system_prompt` e `body.model` arbitrários, consumindo créditos de IA da conta. | Restringir `GET` a fluxos publicados (sem `account_id`), remover override de `system_prompt`/`model` do body e aplicar rate limit em Redis. |
| **ALTA** | **Bypass de Módulos e Cotas via Chamada Direta às APIs** | 172 de 176 rotas em `src/app/api/**` + `getEffectiveAccountModules()` | Tenants sem módulo contratado (ex.: `flows`, `automations`, `broadcasts`, `scheduling`, `ai_agents`, `prospecting`) podem operar diretamente pelas APIs; contas sem assinatura herdam acesso permissivo legado. | Aplicar `requireModule()` + `enforceAccountOperational()` em 100% das APIs de módulos e remover fallback permissivo legado (`fail-closed`). |
| **ALTA** | **Impersonation mutando `profiles` e confiando no body no `exit`** | `src/app/api/account/impersonate/route.ts` | `enter` sobrescreve `profiles.account_id`/`account_role` no banco; `exit` lê `originalAccountId`/`originalAccountRole` do body cliente; cookie `RESELLER_IMPERSONATION_COOKIE` sem assinatura HMAC. | Substituir por token/cookie assinado (HMAC/JWT) com `impersonated_account_id` em sessão temporária sem mutar `profiles`. |
| **ALTA** | **Prompt Injection via `[[ACTION:...]]` + Tools IA sem isolamento/validação** | `src/lib/ai/tools.ts`, `src/lib/ai/providers/*.ts` | Parsing regex de `[[ACTION:...]]` no texto do LLM; `executeAgentTool` usa `supabaseAdmin()` sem checar `account_modules` nem `autonomous_actions`; updates em `deals`/`conversations` sem `.eq('account_id', ctx.accountId)`. | Eliminar `[[ACTION:...]]`, usar apenas native tool calling validado com Zod, filtrar tools por módulo/allowlist e exigir `.eq('account_id', ctx.accountId)` em toda query. |
| **MÉDIA** | **Proteção apenas client-side nas páginas `/platform/*`, `/reseller/*` e `/admin`** | `src/app/(dashboard)/platform/`, `reseller/`, `admin/` | Ausência de Server Component `layout.tsx` validando role antes de renderizar o shell da página. | Adicionar `layout.tsx` server-side com `requirePlatformRole` / `requireResellerRole` / `requireCompanyAdmin` + `redirect()`. |
| **MÉDIA** | **Rate Limit em memória (`Map`)** | `src/lib/rate-limit.ts` | Ineficaz em reinícios ou múltiplas réplicas no Docker Swarm; ausente em rotas públicas críticas. | Migrar para `woocrm-redis` (sliding window) e aplicar em todas as rotas públicas (`/api/bot`, `/api/scheduling/public`, `/api/flows/public`, `/api/webchat`). |
| **MÉDIA** | **Buckets de Storage Públicos (`public = TRUE`)** | `supabase/migrations/016`, `023`, `src/lib/storage/*` | `chat-media` e `flow-media` retornam `publicUrl` direta sem expiração — incompatível com laudos médicos, exames, receitas e peças jurídicas. | Criar bucket privado `sensitive-docs` (`public = FALSE`) acessível exclusivamente via Signed `GET` URLs de curta duração (60–300s) + log de acesso. |
| **BAIXA** | **Comparação não constant-time de assinatura de licença e chave fallback `0x42`** | `src/lib/licensing/validator.ts`, `src/lib/integrations/crypto.ts` | Comparação HMAC com `===` (timing attack) e fallback de chave fixa em não-produção. | Usar `crypto.timingSafeEqual` e exigir chave explícita (ou erro) fora de testes unitários. |

### 17.2 Auditoria LGPD & Sigilo Clínico/Jurídico
- **Estado atual:** RLS em 100% das tabelas, AES-256-GCM para credenciais, `audit_log` ativo, `email_suppression_list` e `voice_do_not_call`.
- **Lacunas críticas para negócios locais regulamentados (Clínicas, Psicologia, Odontologia, Advocacia):**
  1. **Ausência de separação de dados sensíveis (Art. 5º II e Art. 11 LGPD / CFM / OAB):** Hoje não há distinção de acesso entre **dados operacionais/comerciais** (nome, telefone, horário da consulta, valor, status do lead — visíveis para recepção, comercial e IA) e **dados clínicos/jurídicos restritos** (anamnese, prontuário, exames, CID, estratégia processual, peças sigilosas — restritos exclusivamente ao profissional responsável ou perfil clínico/jurídico autorizado, **nunca expostos ao agente de IA comercial nem à recepção**).
  2. **Sem opt-in/opt-out de WhatsApp:** Não existe registro de base legal/consentimento nem supressão automática quando o contato responde `"SAIR"`/`"PARAR"`.
  3. **Sem atendimento automatizado ao Art. 18 LGPD:** Faltam endpoints para exportação estruturada dos dados do titular (portabilidade) e anonimização em cascata (direito ao esquecimento) preservando obrigações legais de guarda (ex.: prontuário médico por 20 anos — Lei 13.787/2018).
  4. **`audit_log` sem IP/User-Agent e sem log de leitura de dados sensíveis:** Obrigatório auditar quem visualizou ou baixou documentos médicos/jurídicos.

---

## 18. Proposta de Arquitetura Modular (3 Camadas)

A arquitetura alvo preserva 100% do investimento existente no WACRM e organiza o sistema em **3 camadas estritas**, eliminando motores paralelos e cadastros JSONB desconectados:

### Camada 1 — WACRM Core (Já Existente — Reutilização Integral)
- Comunicação (Meta + WAHA), Inbox, Routing/Setores, CRM (`contacts`, `deals`, `pipelines`, `tasks`), IA (RAG + Multi-turn Tool Orchestrator), Automações, Flows, Cadências, Broadcasts, Voicebox e Multi-tenancy/White-label.

### Camada 2 — Serviços Operacionais Compartilhados (Evolução do que já existe)
Todos os 17 segmentos consomem os **mesmos 8 serviços compartilhados**, com terminologia adaptada via dicionário de vertical (sem duplicar tabelas ou motores):
1. **Unidades / Filiais (`business_units`):** Estende/integra `place_locations` com endereço, fuso horário (`IANA`, ex.: `America/Sao_Paulo`), horário padrão e vínculo com profissionais, recursos e agendamentos.
2. **Agenda Central (`meetings` + `scheduling_*` endurecida):**
   - `scheduling_exceptions` (bloqueios pontuais, férias, feriados por unidade/profissional/recurso).
   - `scheduling_slot_holds` (reservas temporárias com TTL de 5–10 min durante atendimento humano/IA/público).
   - `scheduling_waitlist` (lista de espera com disparo automático via Event Bus quando houver cancelamento).
   - `scheduling_recurrences` (séries recorrentes para psicologia, fisioterapia, limpeza semanal, academia, aulas).
   - Constraint de exclusão (`EXCLUDE USING gist` com `btree_gist`) por `staff_id` e `resource_id` + `idempotency_key` único contra dupla reserva.
   - Link público com token assinado para o cliente confirmar, cancelar (respeitando `cancellation_hours`) ou reagendar.
3. **Profissionais & Especialidades (`scheduling_staff` + `specialties`):** Registro profissional (CRM/OAB/CRMV/CRO/CRP/CRN), unidade(s) de atuação, serviços habilitados e vínculo opcional com usuário do sistema (`user_id`) para RBAC clínico/jurídico.
4. **Catálogo de Serviços, Produtos & Preços Dinâmicos:**
   - Evolução de `scheduling_services` + `service_categories` (hierárquica) + `catalog_products` (SKU, estoque opcional para vet/estética/oficina/barbearia).
   - `service_price_rules` (preço por profissional, unidade, convênio/plano de saúde `insurance_plans` ou faixa de horário).
   - `service_packages` e `customer_packages` (pacotes de sessões: estética, psicologia, limpeza, fisioterapia, banho&tosa).
   - `commission_rules` (comissão por profissional/serviço).
5. **Orçamentos & Propostas (`quotes`, `quote_items`):** Vinculados a `contact_id` e `deal_id`, com status (`draft`, `sent`, `viewed`, `approved`, `rejected`, `expired`), link público de aprovação, validade e conversão automática em agendamento/OS/cobrança.
6. **Pagamentos & Cobranças Operacionais (`customer_charges`):** Reaproveita os conectores já existentes (AbacatePay Pix, Mercado Pago, PagBank) para cobrar sinal de agendamento (`deposit_amount`), orçamentos aprovados e mensalidades/pacotes, disparando `payment.pending` / `payment.received`.
7. **Documentos Privados & Coleta (`customer_documents`, `document_requests`):**
   - Bucket privado (`sensitive-docs`, `public = FALSE`) com Signed `GET` URLs temporárias (TTL 120s) e auditoria de leitura.
   - Extensão dos Micro-Forms (`/f/[token]`) com tipo de campo `file` para coleta segura de exames, RG/CPF, procurações, carteirinhas de convênio, fotos de sinistro/veículo.
   - Camada de **classificação de sensibilidade (`operational` vs `restricted_clinical` vs `restricted_legal`)**: a IA comercial e a recepção **nunca** têm permissão de leitura sobre registros `restricted_*`.
8. **Event Bus Interno (`domain_events` + `emitDomainEvent`):** Barramento único que persiste o evento (outbox transacional) e faz fan-out assíncrono para `automations`, `flows`, `cadences` (incluindo cancelamento reativo), `webhooks` e `n8n`.

### Camada 3 — Módulos Verticais Especializados (Plugin Pattern)
Cada módulo vertical é um pacote autocontido (`src/modules/<vertical_code>/`) que registra declarativamente:
- **Entidades relacionais leves** (sempre com `account_id` + FK para `contacts(id)` e/ou `deals(id)` e/ou `meetings(id)`, **nunca** duplicando cadastro de pessoa).
- **Sub-rotas e abas integradas** (ex.: aba "Prontuário/Convênio" no detalhe do contato ou tela dedicada no menu dinâmico).
- **Tools de IA específicas** (registradas no Tool Registry e ativadas automaticamente apenas se o módulo estiver ativo).
- **Eventos e Templates de Automação/Fluxo/Cadência** (provisionados no onboarding do vertical).
- **Regras de RBAC e Sigilo** (ex.: `clinical_record:read` restrito a `professional`/`owner` autorizado).

> **Migração de `vertical_records`:** A tabela `vertical_records` (`092`) deve ser **descontinuada para novos verticais** (mantida apenas em modo de compatibilidade para leitura de dados legados até migração controlada).

---

## 19. Proposta de Licenciamento e Controle Exclusivo pelo Mega Admin

### 19.1 Modelo de Dados (Evolução sobre `modules`, `plan_modules`, `account_modules` da Migration `137`)
1. **`modules` (Catálogo Global — gerido apenas pelo Mega Admin):**
   - Adicionar `category` (`core` | `shared_service` | `vertical`), `dependencies TEXT[]` (ex.: `medical_clinic_commercial` depende de `['scheduling', 'ai_agents']`), `version TEXT`, `is_billable BOOLEAN`, `default_limits JSONB`.
2. **`account_modules` (Licenciamento por Empresa — autoridade exclusiva `mega_admin`):**
   - Manter e reforçar colunas da migration `137`: `status` (`enabled` | `disabled` | `suspended` | `trial` | `expired`), `starts_at`, `expires_at`, `trial_ends_at`, `limits_override JSONB` (ex.: `max_professionals`, `max_units`, `max_ai_tool_calls_monthly`), `granted_by`, `reason`, `module_version`.
   - **Preservação de dados na desativação/suspensão:** Alterar `status` para `disabled`/`suspended`/`expired` **jamais exclui dados** das tabelas do módulo; apenas bloqueia leitura/escrita operacional (com opção de exportação administrativa pelo Mega Admin).
3. **`account_module_history` (Histórico Imutável de Licenciamento):**
   - Registra cada ativação, trial, renovação, alteração de limite, suspensão ou revogação (`account_id`, `module_code`, `previous_status`, `new_status`, `actor_id`, `actor_role`, `reason`, `created_at`).
4. **Controle de Revendas:**
   - Revendas (`reseller_members`) **permanecem bloqueadas (`403`)** de ativar/desativar módulos diretamente, podendo apenas visualizar o status licenciado de suas empresas ou abrir solicitação ao Mega Admin (suporte futuro a delegação explícita controlada por flag `resellers.can_manage_modules BOOLEAN DEFAULT FALSE` + teto de licenças pré-contratadas).

### 19.2 Validação em Todas as 5 Camadas (Fail-Closed)
1. **Banco de Dados (RLS):** Políticas de escrita em `account_modules` restritas a `is_platform_member('mega_admin')`; políticas das tabelas verticais validam `is_account_module_active(account_id, '<module_code>')` (função `STABLE SECURITY DEFINER` com cache por transação).
2. **Backend / APIs:** Helper central `requireModule(ctx, moduleCode)` aplicado obrigatoriamente em **100% das rotas** de módulos e serviços pagos; **remover o fallback permissivo legado** de `getEffectiveAccountModules()` (contas sem assinatura/módulo explícito = `false`, exceto módulos `core` como `crm` e `inbox`).
3. **Motor de IA (Tool Registry):** `getAllowedToolsForAccount(accountId, agentPreset)` só injeta no prompt/schema da LLM as tools cujos módulos estão `enabled`/`trial` vigentes **e** autorizados em `autonomous_actions`. A execução valida novamente antes de rodar.
4. **Event Bus & Automações:** Ao disparar `module.disabled` ou `module.suspended`, pausar gatilhos e fluxos dependentes do módulo sem apagá-los.
5. **Frontend (`Sidebar` + `ModuleGate`):** Remover completamente o botão de auto-ativação em 1 clique de `src/components/layout/module-gate.tsx`. Quando um módulo não estiver licenciado, ocultar no menu (ou exibir tela de bloqueio informativo "Solicite ativação ao administrador da plataforma").

---

## 20. Proposta de Integração dos Módulos (Sem Duplicação)

1. **Comunicação (WhatsApp Meta + WAHA + Inbox):** Todos os módulos enviam mensagens exclusivamente via `sendMessageToConversation()` (`src/lib/whatsapp/send-message.ts`), respeitando janela de 24h (com pré-validação backend em canais Meta + fallback automático para template aprovado) e nova tabela `whatsapp_opt_outs`. Corrigir imediatamente o webhook WAHA para invocar o pipeline completo de entrada.
2. **CRM (Cadastro Único de Pessoa):** Todo paciente, tutor, cliente jurídico, aluno, proprietário ou comprador **é um registro em `contacts`**. A tabela específica do vertical guarda apenas os atributos especializados + `contact_id REFERENCES contacts(id)`. Agendamentos, orçamentos e casos vinculam-se diretamente a `deal_id` (oportunidade comercial) e `contact_id`.
3. **Event Bus Unificado (`emitDomainEvent`):** Eventos padronizados emitidos pelos serviços compartilhados e verticais:
   - Agenda: `appointment.created`, `appointment.confirmed`, `appointment.cancelled`, `appointment.rescheduled`, `appointment.no_show`, `appointment.completed`
   - Comercial/Financeiro: `customer.created`, `quote.created`, `quote.approved`, `payment.pending`, `payment.received`
   - Documentos: `document.requested`, `document.received`
   - Verticais: `legal_case.created`, `vaccination.due`, `service_order.updated`, `property_visit.scheduled`
   - Governança: `module.enabled`, `module.disabled`
4. **IA Operacional (Tool Registry + Multi-Turn Loop):**
   - Refatorar `generateReply()` para suportar loop multi-turn (máx. 4 iterações por turno) em **todos os provedores** (incluindo Anthropic via `tool_use`).
   - Validar argumentos com **Zod** (rejeitando datas inválidas sem fallback `now + 24h`).
   - Persistir cada execução em `ai_tool_executions` (`account_id`, `conversation_id`, `tool_name`, `input_sanitized`, `output_status`, `latency_ms`, `error`).
   - Grounding estrito: system prompt + schema exigem que preços, horários e profissionais venham **exclusivamente** de retorno de tool no turno atual.
5. **Navegação Dinâmica no Frontend:** Manter os grupos enxutos atuais do `Sidebar` (`Atendimento`, `CRM`, `Agenda`, `Automações`, `IA`, `Configurações`) e injetar **1 seção contextual do segmento ativo** (ex.: em Clínica Médica: *Pacientes, Profissionais & Convênios, Serviços & Preços, Documentos*) sem inflar menus nem alterar o design system `shadcn`/`@base-ui`/`oklch`.

---

## 21. Matriz de Reaproveitamento por Segmento (17 Segmentos — Seção 13)

Todos os 17 segmentos reutilizam **100% do Core** (WhatsApp Meta/WAHA, Inbox, CRM `contacts`/`deals`/`tasks`, IA Multi-turn, Event Bus, Automações/Flows/Cadências) e **80–95% da Camada Compartilhada** (Agenda Central, Profissionais, Serviços/Preços, Unidades, Orçamentos, Pagamentos, Documentos Privados). Abaixo, o delta real de cada segmento:

| # | Segmento | Reaproveitamento Core + Compartilhado | Entidades / Tabelas Específicas Necessárias | Relacionamentos-Chave | Telas & APIs Específicas | Tools IA & Eventos Específicos | Dependências & Riscos Técnicos |
|---|---|---|---|---|---|---|---|
| **1** | **Clínicas Médicas Comerciais** *(Prioridade 1)* | Agenda, Profissionais (CRM), Unidades, Preços por convênio/médico, Documentos privados, Orçamentos, Pagamentos (sinal) | `medical_patients` (dados básicos + `insurance_plan_id`), `insurance_plans` (convênios), `medical_records_restricted` (prontuário/anamnese com RBAC isolado) | `medical_patients.contact_id -> contacts`, `meetings.service_id/staff_id/unit_id`, `deals.contact_id` | Ficha do Paciente (aba operacional vs. aba clínica restrita), Gestão de Convênios; `/api/verticals/medical/*` | `check_insurance_coverage`, `get_service_price`, `book_appointment`, `request_documents` (carteirinha/pedido médico); `appointment.*`, `document.requested` | **Risco Alto (LGPD/CFM):** Isolamento rígido de prontuário e exames; IA nunca acessa dados clínicos restritos |
| **2** | **Escritórios de Advocacia** *(Prioridade 2)* | CRM (funil jurídico), Agenda (consultas), Micro-forms triagem, Documentos privados, Orçamentos/Honorários, Pagamentos, Setores (áreas jurídicas) | `legal_cases` (número CNJ, área, fase, advogado, sigilo), `legal_deadlines` (prazos), `legal_case_documents` | `legal_cases.contact_id -> contacts`, `legal_cases.deal_id -> deals`, `legal_cases.responsible_staff_id -> scheduling_staff` | Gestão de Casos/Processos, Triagem Jurídica, Checklist Documental, Prazos; `/api/verticals/legal/*` | `triage_legal_area`, `request_documents`, `route_to_department`, `get_request_status`; `legal_case.created`, `document.received` | **Risco Alto (Sigilo OAB):** Peças e provas em bucket privado com acesso restrito por advogado/caso; IA não emite parecer jurídico |
| **3** | **Clínicas Veterinárias** *(Prioridade 3)* | Agenda (consultas/cirurgias/banho), Profissionais (CRMV), Recursos (salas/mesas), Preços/Produtos, Documentos, Recorrência | `vet_pets` (espécie, raça, peso, nascimento, microchip), `vet_vaccinations` (vacina, data, próximo reforço), `vet_clinical_notes` | `vet_pets.tutor_contact_id -> contacts`, `meetings.custom_data.pet_id -> vet_pets` | Ficha do Tutor + Pets, Carteira de Vacinação & Alertas de Reforço; `/api/verticals/vet/*` | `list_customer_pets`, `register_pet`, `book_appointment` (com `pet_id`); `vaccination.due`, `appointment.completed` | **Risco Médio:** Múltiplos pets por tutor no mesmo número de WhatsApp (IA precisa desambiguar qual pet) |
| **4** | **Clínicas Odontológicas** *(Prioridade 4)* | Idêntico a Clínicas Médicas + Orçamentos multi-item (planos de tratamento), Pagamentos parcelados/sinal, Recorrência (manutenção) | `dental_treatment_plans` (odontograma/etapas vinculado a `quotes`), `dental_records_restricted` | `dental_treatment_plans.contact_id -> contacts`, `quote_id -> quotes` | Plano de Tratamento / Odontograma simplificado, Retornos periódicos; `/api/verticals/dental/*` | `get_service_price`, `book_appointment`, `get_quote_status`; `quote.approved`, `appointment.completed` | **Risco Médio/Alto:** LGPD saúde + múltiplas sessões encadeadas por plano de tratamento |
| **5** | **Clínicas de Estética** *(Prioridade 5)* | Agenda, Recursos (cabines/aparelhos), Pacotes de sessões (`customer_packages`), Orçamentos, Documentos (termo de consentimento/fotos antes-depois), Pagamentos | `aesthetic_protocols` (protocolos/contraindicações), `aesthetic_assessments` (anamnese estética restrita) | `customer_packages.contact_id -> contacts`, `meetings.resource_id` (aparelho) | Controle de Sessões/Pacotes, Termos de Consentimento; `/api/verticals/aesthetics/*` | `check_package_balance`, `book_appointment` (com alocação de equipamento); `appointment.completed`, `quote.approved` | **Risco Médio:** Conflito duplo (profissional + aparelho/cabine) e privacidade de fotos corporais |
| **6** | **Psicologia** *(Prioridade 10)* | Agenda com **recorrência semanal**, Pacotes/mensalidades, Pagamentos (Pix antes da sessão), Link de teleatendimento | `psychology_records_restricted` (prontuário criptografado de acesso exclusivo do psicólogo titular) | `psychology_records_restricted.contact_id -> contacts`, `staff_id -> scheduling_staff` | Agenda Recorrente, Notas Clínicas Privadas (bloqueadas até para `admin` se configurado); `/api/verticals/psychology/*` | `book_appointment`, `reschedule_appointment`, `cancel_appointment` (regra de 24h); `appointment.rescheduled`, `payment.pending` | **Risco Alto (CFP/Sigilo Absoluto):** Nem recepção nem outros profissionais podem ler prontuário psicológico |
| **7** | **Nutrição** *(Prioridade 10)* | Agenda (consulta + retorno), Micro-forms (anamnese alimentar), Documentos privados (plano alimentar PDF), Recorrência | `nutrition_assessments` (medidas/peso/bioimpedância), `nutrition_plans` (anexos privados) | `nutrition_assessments.contact_id -> contacts` | Evolução de Medidas, Envio de Plano Alimentar; `/api/verticals/nutrition/*` | `book_appointment`, `request_documents` (exames); `appointment.completed` (dispara lembrete de retorno 30d) | **Risco Baixo/Médio:** LGPD dados de saúde |
| **8** | **Barbearias e Salões** *(Prioridade 7)* | Agenda rápida, Profissionais (barbeiros/cabeleireiros), Preços por profissional, Pacotes/Clubes de assinatura, Comissões, Página pública `/agenda/[token]` | `loyalty_clubs` / `customer_packages` (reutilizando camada compartilhada; quase zero tabelas extras!) | `meetings.staff_id/service_id`, `commission_rules` | Painel de Comissões, Clube/Assinatura, Reagendamento 1-clique; `/api/verticals/salon/*` | `list_professionals`, `check_availability`, `book_appointment`, `cancel_appointment`; `appointment.no_show`, `appointment.completed` | **Risco Baixo:** Alta frequência e agendamentos curtos (15–30m) exigem resposta rápida da IA e prevenção de no-show |
| **9** | **Academias** *(Prioridade 10)* | CRM (aulas experimentais), Agenda (aulas coletivas com `capacity > 1` + avaliação física), Planos/Recorrência, Pagamentos | `gym_memberships` (matrícula, plano, status financeiro), `gym_class_enrollments` (vagas por horário) | `gym_memberships.contact_id -> contacts`, `scheduling_resources.capacity` | Gestão de Matrículas, Grade de Aulas Coletivas; `/api/verticals/gym/*` | `list_services` (planos/aulas), `book_appointment` (aula experimental); `payment.pending`, `appointment.no_show` | **Risco Médio:** Agenda precisa suportar capacidade coletiva (N alunos no mesmo slot) |
| **10** | **Oficinas Mecânicas** *(Prioridade 8)* | Agenda (box/elevador via `scheduling_resources`), Orçamentos (`quotes` com peças + mão de obra), Pagamentos, Documentos (fotos do veículo) | `auto_vehicles` (placa, modelo, ano, km), `auto_service_orders` (OS vinculada a `quotes`, status na oficina) | `auto_vehicles.contact_id -> contacts`, `auto_service_orders.vehicle_id`, `quote_id -> quotes` | Cadastro de Veículos, Quadro de OS (Recepção → Diagnóstico → Aprovação → Execução → Pronto); `/api/verticals/automotive/*` | `register_vehicle`, `get_request_status` (status da OS), `book_appointment`; `quote.created`, `quote.approved`, `service_order.ready` | **Risco Médio:** Aprovação de orçamento pelo WhatsApp precisa atualizar OS automaticamente |
| **11** | **Empresas de Limpeza** *(Prioridade 6)* | Agenda com **recorrência** (semanal/quinzenal), Equipes/Profissionais, Unidades/Zonas, Orçamentos (por m²/cômodos via Micro-form), Pagamentos Pix | `cleaning_properties` (endereço, tipo, m², cômodos, instruções de acesso), `cleaning_checklists` | `cleaning_properties.contact_id -> contacts`, `meetings.custom_data.property_id` | Calculadora de Orçamento, Escala de Diaristas/Equipes; `/api/verticals/cleaning/*` | `calculate_quote` (regras determinísticas, nunca inventado), `book_appointment`, `reschedule_appointment`; `quote.approved`, `appointment.confirmed` | **Risco Médio:** Cálculo de preço por m²/cômodos deve ser determinístico via tool (proibido LLM estimar valor) |
| **12** | **Escolas e Cursos** *(Prioridade 10)* | CRM (funil de matrículas), Agenda (aulas experimentais/entrevistas), Micro-forms (matrícula), Documentos privados, Pagamentos recorrentes | `edu_courses`, `edu_cohorts` (turmas/vagas), `edu_enrollments` (aluno + responsável financeiro) | `edu_enrollments.student_contact_id -> contacts`, `guardian_contact_id -> contacts` | Gestão de Cursos/Turmas, Matrículas e Documentação; `/api/verticals/education/*` | `list_courses_and_cohorts`, `book_appointment` (visita/aula teste), `request_documents`; `document.received`, `payment.received` | **Risco Médio:** Separação entre contato do responsável (pagador) e aluno (menor de idade — LGPD Art. 14) |
| **13** | **Imobiliárias** *(Prioridade 9)* | CRM (Funil imobiliário já existente em `segments/catalog.ts`), Agenda (visitas com corretor), Micro-forms (ficha cadastral), Documentos privados | `re_properties` (código, tipo, finalidade, preço, endereço, fotos, proprietário, status), `re_property_visits` (vínculo `meetings` + `re_properties`) | `re_properties.owner_contact_id -> contacts`, `deals.custom_data / deal_properties`, `meetings` | Carteira de Imóveis com busca/matching, Agenda de Visitas vinculada ao imóvel; `/api/verticals/real-estate/*` | `search_properties` (filtros reais), `book_appointment` (visita ao imóvel), `request_documents`; `appointment.completed` (feedback de visita) | **Risco Alto:** Evitar escopo gigante (portais XML/financeiro de aluguel); focar primeiro em catálogo + matching IA + visitas |
| **14** | **Assistência Técnica** *(Prioridade 10)* | Idêntico a Oficinas Mecânicas (Orçamentos, Aprovação via WhatsApp, Documentos/Fotos, Pagamentos) | `tech_devices` (marca, modelo, serial/IMEI), `tech_service_orders` (OS com diagnóstico, garantia, status) | `tech_devices.contact_id -> contacts`, `tech_service_orders.quote_id -> quotes` | Balcão/OS de Assistência, Consulta de Status; `/api/verticals/tech-repair/*` | `get_request_status` (consulta OS por código/telefone), `create_opportunity`; `quote.created`, `quote.approved` | **Risco Baixo/Médio:** Compartilha quase toda a engine de OS com Oficinas Mecânicas |
| **15** | **Home Care** *(Prioridade 10)* | Agenda com **escalas/plantões recorrentes**, Profissionais (enfermeiros/cuidadores), Documentos privados, Orçamentos, Pagamentos | `homecare_patients` (endereço, grau de dependência), `homecare_shifts` (escalas vinculadas a `meetings`), `homecare_care_logs` (restrito) | `homecare_patients.contact_id -> contacts` (família/responsável) | Escala de Plantões, Ficha do Paciente/Responsável; `/api/verticals/homecare/*` | `request_documents` (prescrição), `create_opportunity`, `route_to_department`; `appointment.confirmed`, `quote.approved` | **Risco Alto (Saúde + Escalas):** Controle de substituição de plantonista e sigilo clínico |
| **16** | **Consultorias** *(Prioridade 10)* | CRM B2B (`companies` + `deals`), Agenda (reuniões diagnóstico), Orçamentos/Propostas, Documentos, Pagamentos | Quase 100% atendido pela Camada Compartilhada + `consulting_engagements` (escopo, horas, entregáveis) | `consulting_engagements.deal_id -> deals`, `contact_id -> contacts` | Propostas & Projetos/Horas; `/api/verticals/consulting/*` | `book_appointment` (diagnóstico), `get_request_status`, `create_opportunity`; `quote.created`, `quote.approved` | **Risco Baixo:** Altíssimo reaproveitamento do CRM B2B + Propostas |
| **17** | **Prestadores de Serviços Residenciais** *(Prioridade 10)* | Agenda (visita técnica + execução por região), Orçamentos, Fotos via WhatsApp/Micro-form, Pagamentos Pix | `field_service_jobs` (endereço, tipo de reparo, visita/execução, garantia) — pode compartilhar engine de OS com Limpeza/Assistência | `field_service_jobs.contact_id -> contacts`, `quote_id -> quotes`, `meeting_id -> meetings` | Ordem de Serviço Residencial, Agenda por Região; `/api/verticals/field-services/*` | `book_appointment` (visita técnica), `create_opportunity`, `get_request_status`; `quote.approved`, `appointment.confirmed` | **Risco Baixo/Médio:** Deslocamento entre atendimentos exige `buffer_minutes` configurável |

---

## 22. Dependências Entre Funcionalidades

```mermaid
flowchart LR
    F0["Fase 0: Hardening Segurança + Module Authority (100% APIs) + CI Verde"] --> F1A["Event Bus (emitDomainEvent) + Paridade WAHA"]
    F0 --> F1B["Agenda Central Enterprise (Lock, Timezone, Bloqueios, Unidades, TTL)"]
    F0 --> F1C["AI Tool Engine v2 (Multi-turn, Zod, Anthropic, Audit Log, Module Filter)"]
    F0 --> F1D["Catálogo/Preços Dinâmicos + Orçamentos + Documentos Privados (Signed GET)"]

    F1A --> V_MED["Vertical 1: Clínicas Médicas"]
    F1B --> V_MED
    F1C --> V_MED
    F1D --> V_MED

    F1A --> V_LEG["Vertical 2: Advocacia"]
    F1C --> V_LEG
    F1D --> V_LEG

    V_MED --> V_VET["Vertical 3: Veterinárias"]
    V_MED --> V_DENT["Vertical 4: Odontologia"]
    V_MED --> V_EST["Vertical 5: Estética"]
    F1B --> V_LIMP["Vertical 6: Limpeza & 7: Barbearias"]
    F1D --> V_AUTO["Vertical 8: Oficinas & 14: Assistência"]
    F1B --> V_IMOB["Vertical 9: Imobiliárias"]
```

---

## 23. Riscos de Implementação

| Risco | Probabilidade | Impacto | Mitigação |
|---|---|---|---|
| **Vazamento de dados clínicos/jurídicos via IA ou recepção** | Alta (se não isolado desde o início) | Crítico (LGPD/CFM/OAB) | Tabelas `*_restricted` separadas, RLS por papel clínico/profissional, bucket privado com Signed `GET` URL, zero acesso da IA comercial a dados clínicos |
| **Dupla reserva (overbooking) sob concorrência IA + Página Pública + Recepção** | Alta | Alto | Constraint `EXCLUDE USING gist` no Postgres + `scheduling_slot_holds` com TTL + `idempotency_key` obrigatório |
| **Alucinação de preços, convênios ou horários pela IA** | Média/Alta | Alto | Multi-turn tool calling obrigatório com validação Zod; proibir resposta de preço/horário sem tool result no turno; temperatura baixa (`<= 0.2`) em fluxos transacionais |
| **Quebra de clientes atuais ao remover fallback permissivo de `account_modules`** | Média | Alto | Migration de backfill explícito de `account_modules` para todas as contas ativas existentes antes de virar a chave para `fail-closed` |
| **Explosão de escopo tentando construir 17 verticais simultaneamente** | Alta | Crítico | Gate rígido por fase comercial: só avançar para o vertical N+1 após o vertical N estar comercializável ponta a ponta (cadastro + agenda/operação + IA com tools + automação) |
| **Regressões ocultas por falta de baseline de `typecheck`/`lint`/`test`** | Média | Alto | Rodar e zerar erros de `tsc`, `eslint` e `vitest` em ambiente nativo/CI antes do primeiro commit da Fase 0 |

---

## 24. Estratégia de Migrations Futuras

1. **Corrigir e travar convenção de nomenclatura:** Encerrar o padrão de prefixos duplicados (como os dois `136_*`) adotando sequência estrita ou timestamp `YYYYMMDDHHMMSS_descricao.sql` compatível com `scripts/migrate.mjs`.
2. **Padrão Expand-and-Contract (Zero-Downtime):**
   - Nunca fazer `DROP COLUMN` ou `ALTER COLUMN TYPE` destrutivo em produção no mesmo deploy do código.
   - Passo 1 (Expand): adicionar novas tabelas/colunas nullable + índices `CONCURRENTLY` + backfill idempotente (ex.: preencher `account_modules` das contas atuais).
   - Passo 2 (Deploy): código passa a ler/escrever no novo schema.
   - Passo 3 (Contract): aplicar `NOT NULL` / constraints e remover legado após validação em produção.
3. **Checklist obrigatório em toda migration:**
   - `ENABLE ROW LEVEL SECURITY` em 100% das novas tabelas.
   - `account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE` + índice composto `(account_id, ...)`.
   - Políticas RLS explícitas diferenciando `is_platform_member('mega_admin')`, `is_account_member(...)` e `is_account_module_active(...)`.
   - Testar aplicação limpa do zero (`001` → última) e upgrade incremental sobre snapshot de produção.

---

## 25. Estratégia de Testes

1. **Baseline Obrigatório (Pré-Fase 0):** Executar fora do sandbox Windows (ou em CI Linux) `npm run typecheck`, `npm run lint` e `npm run test` (178 suítes existentes) e registrar baseline verde.
2. **Testes Unitários (Vitest):**
   - `computeAvailableSlots` com múltiplos fusos horários (`America/Sao_Paulo`, `America/Manaus`, `UTC`), bloqueios, férias, feriados, buffer e capacidade > 1.
   - Validação Zod e allowlist de todas as tools de IA (incluindo rejeição de datas inválidas e bloqueio quando módulo está `disabled`/`suspended`/`expired`).
   - Cálculo determinístico de preços (por profissional, unidade, convênio, pacote).
3. **Testes de Segurança & Isolamento Multi-Tenant:**
   - Matriz automatizada de endpoints verificando: usuário sem módulo recebe `403`; revenda tentando ativar módulo recebe `403`; tenant A tentando acessar `id` do tenant B recebe `404`/`403`; recepcionista tentando ler `medical_records_restricted` recebe `403`.
   - Testes de assinatura HMAC em webhooks (Meta, WAHA, Pagamentos, Voz) e rate limit em rotas públicas (`/api/bot/[id]`, `/api/scheduling/public/[token]`).
4. **Testes de Concorrência (Banco real / Supabase local):**
   - Disparo paralelo de 10 requisições simultâneas de `book_appointment` no mesmo horário/profissional garantindo exatamente **1 sucesso e 9 conflitos (`409`)**.
   - Disparo paralelo de `/api/cadences/queue` garantindo **0 envios duplicados**.
5. **Testes E2E (Playwright) por Vertical:**
   - Fluxo ponta a ponta da vertical: Mega Admin ativa módulo → Empresa configura profissionais/serviços/preços/horários → Cliente envia mensagem no WhatsApp → IA consulta tools reais e agenda → CRM atualiza etapa → Event Bus dispara confirmação → Mega Admin desativa módulo e dados permanecem íntegros porém inacessíveis.

---

## 26. Estratégia de Rollback

1. **Rollback de Código (Aplicação):** Imagens versionadas por tag imutável (`ghcr.io/wootechsc/woo:v0.x.y`, evitando depender apenas de `:latest` no `docker-compose.portainer.yml`), permitindo rollback imediato no Portainer/Swarm para a imagem anterior.
2. **Rollback de Módulos (Instantâneo sem Deploy):** Como todo módulo vertical é controlado por `account_modules.status` no Mega Admin, qualquer incidente em um vertical pode ser contido em segundos mudando o status para `suspended`/`disabled` — **sem perda de dados** e sem afetar o WACRM Core.
3. **Rollback de Banco de Dados:** Como migrations seguem o padrão *Expand-and-Contract* (aditivas na janela de release), o código da versão anterior continua operando normalmente sobre o banco atualizado, evitando `DROP` destrutivo em emergências. Backups pré-migration (pg_dump / snapshot Supabase) obrigatórios antes de cada release de fase.
4. **Rollback de IA / Tool Calling:** Feature flag global/por conta para alternar entre Tool Engine v2 e modo fallback seguro (handoff humano) caso haja anomalia de provedor externo.

---

## 27. Roadmap de Implementação por Fases

Alinhado à **priorização comercial da Wootech** e respeitando estritamente as dependências técnicas:

### Fase 0 — Baseline, Hardening de Segurança & Autoridade Central de Módulos *(Pré-requisito obrigatório)*
- **Validação de baseline:** Executar e corrigir `typecheck`, `lint` e `vitest` em ambiente nativo/CI.
- **Correções críticas de segurança:** Assinatura em `/api/webhooks/voice/[provider]` (ou desativação), fechamento de `/api/bot/[id]`, refatoração de `/api/account/impersonate` para sessão assinada, migração do rate limit para `woocrm-redis`, remoção de `[[ACTION:...]]` e `timingSafeEqual` em `licensing/validator.ts`.
- **Autoridade exclusiva do Mega Admin:** Backfill seguro de `account_modules`, remoção do fallback permissivo legado, aplicação de `requireModule()` em 100% das rotas de módulos, criação de `account_module_history`, remoção da auto-ativação em `ModuleGate` e adição de `layout.tsx` server-side em `/platform` e `/reseller`.
- **Paridade & Confiabilidade Core:** Conectar webhook WAHA a `automations`/`resumeAwaitingReply`/`dispatchWebhookEvent`; adicionar lock otimista e multi-DB em `/api/cadences/queue`; padronizar sequência de migrations.

### Fase 1 — Camada de Serviços Operacionais Compartilhados & AI Tool Engine v2
- **Event Bus Interno (`emitDomainEvent`):** Outbox + fan-out para `automations`, `flows`, `cadences` e `webhooks`/`n8n` com catálogo completo de eventos de domínio.
- **Agenda Central Enterprise:** Timezone real por unidade (`business_units`), `scheduling_exceptions` (bloqueios/férias/feriados), `scheduling_slot_holds` (TTL), constraint `EXCLUDE USING gist` + `idempotency_key`, revalidação no `PATCH`, recorrência, lista de espera e link de confirmação/cancelamento/reagendamento pelo cliente.
- **Serviços, Preços, Orçamentos & Pagamentos:** `service_price_rules` (profissional/unidade/convênio), `service_packages`/`customer_packages`, `quotes`/`quote_items`, persistência de `deposit_amount` + integração com AbacatePay/Mercado Pago/PagBank.
- **Documentos Privados & LGPD:** Bucket privado `sensitive-docs` com Signed `GET` URLs + log de leitura, upload `file` nos Micro-Forms `/f/[token]`, checklist `document_requests`, opt-out de WhatsApp (`whatsapp_opt_outs`) e separação de permissões `operational` vs. `restricted_*`.
- **AI Tool Engine v2:** Loop multi-turn (OpenAI + Anthropic + OpenAI-compatible + FreeLLM), schemas Zod, filtro dinâmico por `account_modules` e `autonomous_actions`, tabela `ai_tool_executions`, e pacote base de 12+ tools operacionais reais.
- **Departamentos/Setores:** Expor API e UI sobre `team_sectors` (`107`) para roteamento e transferência por especialidade/área.

### Fase 2 — Vertical #1: Clínicas Médicas Comerciais *(Produto Comercializável Completo)*
- Cadastro de médicos (CRM), especialidades, unidades, convênios (`insurance_plans`), tabela de preços por médico/convênio, procedimentos e preparo.
- Ficha do paciente vinculada a `contacts` com separação rígida entre aba operacional e prontuário/exames restritos (`medical_records_restricted`).
- Fluxo completo de IA via WhatsApp (consulta médico/preço/convênio/horário → reserva TTL → efetiva agendamento → atualiza CRM → dispara lembrete/confirmação + coleta de carteirinha/pedido médico via `/f/[token]`).
- Templates prontos de automação (confirmação 24h, lembrete 2h, resgate de no-show, retorno).

### Fase 3 — Vertical #2: Escritórios de Advocacia
- Cadastro de advogados (OAB), áreas jurídicas (via `team_sectors`), serviços e honorários.
- Entidades `legal_cases`, `legal_deadlines` e `legal_case_documents` (sigilo OAB em bucket privado).
- Triagem jurídica automatizada via IA + Micro-forms com upload de documentos, criação de oportunidade/caso, encaminhamento por área jurídica e consulta de status.

### Fase 4 — Verticais #3 (Veterinárias) e #4 (Odontologia)
- **Veterinárias:** Entidades `vet_pets` (múltiplos pets por tutor em `contacts`), `vet_vaccinations` com automação recorrente `vaccination.due`, agendamento por pet + sala/recurso.
- **Odontologia:** Reaproveitamento de 90% de Clínicas Médicas + `dental_treatment_plans` acoplado a `quotes` (orçamento multi-etapa) e retornos semestrais automáticos.

### Fase 5 — Verticais #5 (Estética), #6 (Limpeza), #7 (Barbearias e Salões) e #8 (Oficinas Mecânicas)
- **Estética:** Controle de pacotes de sessões + alocação dupla (profissional + aparelho/cabine) + termos de consentimento.
- **Limpeza:** Calculadora determinística de orçamento (m²/cômodos) + recorrência semanal/quinzenal + escalas.
- **Barbearias e Salões:** Agendamento rápido 1-clique + clube/assinatura + painel de comissões.
- **Oficinas Mecânicas:** `auto_vehicles` + `auto_service_orders` (OS) + aprovação de orçamento pelo WhatsApp + consulta de status via IA.

### Fase 6 — Vertical #9 (Imobiliárias) e #10 (Demais Segmentos)
- **Imobiliárias:** Substituição do `vertical_records` raso por `re_properties` + matching determinístico via IA + agendamento de visitas vinculadas a imóvel/corretor + coleta documental.
- **Demais Segmentos (Psicologia, Nutrição, Academias, Escolas/Cursos, Assistência Técnica, Home Care, Consultorias, Serviços Residenciais):** Entregas rápidas por reaproveitamento da engine de Saúde/Sigilo (Psicologia/Nutrição/Home Care), engine de OS (Assistência/Residenciais), engine de Capacidade/Matrículas (Academias/Escolas) e engine B2B/Propostas (Consultorias).

---

> **Status Final:** Auditoria concluída sem nenhuma modificação no repositório, banco de dados ou ambiente. **Execução interrompida aguardando sua revisão e autorização expressa para iniciar a Fase 0.**
