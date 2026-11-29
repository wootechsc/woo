# AUDITORIA TÉCNICA COMPLETA DO WOOCHAT — ECOSSISTEMA WOOTECH

**Data da Auditoria:** 22 de Outubro de 2026  
**Versão Auditada:** WooChat / Woodesk Comercial v0.8.0  
**Perfil do Auditor:** Arquiteto de Software Sênior, Engenheiro Full-Stack & Especialista em SaaS Multitenant  
**Repositório Base:** `https://github.com/fluowai/woochat` (derivado de `wacrm` por Arnas Donauskas, MIT License)  
**Status da Auditoria:** Concluída com Evidências de Código, Infraestrutura e Banco de Dados  

---

## 1. VISÃO GERAL EXECUTIVA & ARQUITETURA DO SISTEMA

### 1.1 Contexto e Identidade do Produto
O **WooChat** (também registrado na base como **Woodesk Comercial**) é a plataforma central de comunicação, atendimento multicanal, CRM de vendas e automação orientada a eventos da **Wootech**. O produto opera sob um modelo de negócio híbrido dividido em três frentes de monetização:
1. **SaaS Direto:** Assinatura para clientes finais operando na nuvem gerenciada Wootech.
2. **Revenda Normal:** Parceiros comerciais que distribuem o software para subcontas corporativas.
3. **Revenda White-Label:** Operações autônomas onde o revendedor customiza logotipo, paleta de cores (CSS Variables), domínio próprio, trava de licença criptográfica e infraestrutura de dados dedicada (Supabase e MinIO isolados por revenda).

### 1.2 Stack Tecnológico Principal
A análise detalhada do arquivo [`package.json`](file:///c:/Users/paulo/OneDrive/Área de Trabalho/WACRM/wacrm-main/package.json) e das configurações de build confirmou a seguinte composição:

* **Framework Full-Stack:** Next.js `16.3.8` (App Router, Server Actions, Route Handlers, Turbopack / Webpack).
* **Biblioteca de Interface:** React `19.2.4` e React DOM `19.2.4`.
* **Linguagem & Tipagem:** TypeScript `6.x` com verificação estrita (`tsc --noEmit`).
* **Design System & Estilização:** Tailwind CSS `v4` com suporte a PostCSS 8, `@base-ui/react` (v1.8.0), `lucide-react` (v1.52.0), `tw-animate-css` e `class-variance-authority`.
* **Gráficos e Visualização:** `recharts` (v3.10.1) e componentes Tremor encapsulados.
* **Internacionalização:** `next-intl` (v4.14.8) com locale canônico configurável (`NEXT_PUBLIC_APP_LOCALE=pt`).
* **Banco de Dados & Autenticação:** Supabase Client & Server SSR (`@supabase/ssr` v0.12.0, `@supabase/supabase-js` ~2.109.0).
* **Armazenamento de Objetos (S3):** AWS SDK S3 (`@aws-sdk/client-s3` v3.700.0, `@aws-sdk/s3-request-presigner`).
* **Editor de Fluxos Visuais:** `@xyflow/react` (v12.11.3) e `@dagrejs/dagre` (v3.1.1).
* **Interações Drag-and-Drop:** `@dnd-kit/core` (v6.3.1), `@dnd-kit/sortable` (v10.0.0).
* **Suíte de Testes Automatizados:** Vitest `v4.1.11` (138 arquivos de teste, **1.549 testes unitários e de integração com 100% de aprovação**).

---

## 2. INFRAESTRUTURA DOCKER SWARM & TOPOLOGIA DE SERVIÇOS

A auditoria do arquivo de implantação oficial [`docker-compose.portainer.yml`](file:///c:/Users/paulo/OneDrive/Área de Trabalho/WACRM/docker-compose.portainer.yml) revelou uma arquitetura robusta em contêineres orquestrada via Docker Swarm sobre o cluster `core.wootech.com.br` (`woo-core-01`) conectado à rede overlay externa `woo-network`:

```mermaid
graph TD
    Client([Usuários / Navegadores]) -->|HTTPS / WSS| Traefik[Traefik Reverse Proxy & Let's Encrypt]
    
    subgraph "Swarm Overlay Network (woo-network)"
        Traefik -->|Host: woochat.wootech.com.br| App[woocrm-app: Next.js 16 :3000]
        Traefik -->|PathPrefix: /wa-api| WAHUB[woocrm-wa-akg: WooHub Baileys :3001]
        Traefik -->|PathPrefix: /calls/ws| WACALLS[woocrm-wacalls: WooCalls Go WebRTC :8080]
        Traefik -->|Host: builder.woocrm.wootech.com.br| FBuilder[typebot-builder: WooFunnel Builder :3000]
        Traefik -->|Host: bot.woocrm.wootech.com.br| FViewer[typebot-viewer: WooFunnel Viewer :3000]
        Traefik -->|Host: hub.wootech.com.br| HUB[woocrm-hub: Docker Registry v2 :5000]
        
        App --> Redis[(woocrm-redis: Redis 7 Alpine :6379)]
        App --> Supabase[(Supabase Cloud AWS sa-east-1)]
        App --> Cron[woocrm-cron: Agendador HTTP Crond]
        
        Cron -->|/api/automations/cron| App
        Cron -->|/api/flows/cron| App
        Cron -->|/api/stacks/heartbeat| App
        
        WAHUB -->|Schema: woohub| Supabase
        WACALLS -->|Webhooks / Chamadas| App
        
        FBuilder --> FDB[(typebot-db: PostgreSQL 16)]
        FViewer --> FDB
    end
```

### 2.1 Análise dos 9 Serviços em Produção
1. **`woocrm-app` (Imagem: `ghcr.io/wootechsc/woo:latest`):** Aplicação Next.js 16 compilada em modo standalone, operando na porta interna 3000.
2. **`woocrm-wa-akg` (Imagem: `ghcr.io/fluowai/woohubapi2:latest`):** Motor WhatsApp baseado no Baileys (Node 20), expondo API REST e WebSocket na porta 3001. Conecta-se diretamente ao Supabase sob o schema isolado `woohub`.
3. **`woocrm-wacalls` (Imagem: `ghcr.io/fluowai/woocalls:latest`):** Daemon em linguagem Go para sinalização VoIP e intermediação WebRTC de áudio (porta 8080).
4. **`woocrm-redis` (Imagem: `redis:7-alpine`):** Cache volátil, gerenciamento de locks distribuídos e pub/sub em memória com persistência AOF.
5. **`woocrm-cron` (Imagem: `alpine:latest`):** Daemon cron interno executando curl autenticado (`AUTOMATION_CRON_SECRET`) a cada 60 segundos para processar steps de automação pendentes, fluxos agendados e heartbeats de licença.
6. **`typebot-db` (Imagem: `postgres:16-alpine`):** Instância dedicada PostgreSQL 16 para o motor de funis Typebot.
7. **`typebot-builder` (Imagem: `ghcr.io/fluowai/woofunnel-builder:latest`):** Construtor visual de funis e fluxogramas conversacionais white-label.
8. **`typebot-viewer` (Imagem: `ghcr.io/fluowai/woofunnel-viewer:latest`):** Runtime de execução pública dos fluxos conversacionais integrados.
9. **`woocrm-hub` (Imagem: `registry:2`):** Proxy reverso de registro autenticado que faz cache e entrega imagens privadas do GHCR sob `hub.wootech.com.br`, permitindo que stacks on-premise façam pull sem credenciais do GitHub.

---

## 3. BANCO DE DADOS, MIGRATIONS & ISOLAMENTO MULTITENANT

### 3.1 Volume e Estrutura de Migrações
A persistência do sistema é gerenciada via Supabase PostgreSQL, consolidando **61 migrações incrementais** (do arquivo `001_initial_schema.sql` ao `061_whatsapp_channels_woocalls.sql`), espelhadas no arquivo mestre [`supabase/migrations/000_FULL_DATABASE_SETUP.sql`](file:///c:/Users/paulo/OneDrive/Área de Trabalho/WACRM/wacrm-main/supabase/migrations/000_FULL_DATABASE_SETUP.sql) com 7.248 linhas de código SQL.

### 3.2 Hierarquia de 4 Níveis (Four-Tier Roles)
A autenticação e autorização foram auditadas nas migrações `017_account_sharing.sql`, `048_woodesk_saas_platform.sql`, `049_woodesk_resellers.sql` e `058_hierarchical_audit_actor_role.sql`:

| Nível / Papel | Tabela de Vínculo | Rota de Acesso | Escopo de Visibilidade |
| :--- | :--- | :--- | :--- |
| **Mega Admin** | `platform_members` (`role IN ('admin', 'support')`) | `/platform/*` | Global: todas as revendas, todas as contas, auditoria irrestrita e emissão master de licenças. |
| **Super Admin** | `reseller_members` (`role IN ('super_admin', 'support')`) | `/reseller/*` | Revenda: subcontas de clientes vinculadas à sua revenda, métricas de consumo e infraestrutura dedicada. |
| **Company Admin** | `account_members` (`role IN ('owner', 'admin')`) | `/admin/*`, `/dashboard` | Tenant: gestão de atendentes, canais, automações, funis e configurações da empresa. |
| **Operador / Agente** | `account_members` (`role IN ('agent', 'viewer')`) | `/inbox`, `/calls`, `/contacts`, `/pipelines`, `/tasks` | Operacional: conversas atribuídas ou abertas, negócios no CRM e tarefas diárias. |

### 3.3 Políticas de Segurança RLS (Row Level Security)
* **Ativação:** Todas as 55 tabelas do sistema possuem `ALTER TABLE ... ENABLE ROW LEVEL SECURITY`.
* **Funções de Verificação:** A segurança é garantida no nível do PostgreSQL através das funções `is_account_member(account_id, min_role)`, `is_reseller_member(reseller_id, min_role)` e `is_platform_member(min_role)`.
* **Isolamento de Credenciais Criptografadas:** Na migração `057_n8n_rls_hardening.sql` e `052_reseller_data_sources.sql`, o privilégio `SELECT` foi removido de papéis `anon` e `authenticated` para colunas com sufixo `_enc` (chaves de API e tokens protegidos por cifra AES-256-GCM app-side).

---

## 4. AUDITORIA DETALHADA POR SUBSISTEMA

### 4.1 Atendimento e Caixa de Entrada (Inbox)
* **Localização Principal:** [`src/app/(dashboard)/inbox/page.tsx`](file:///c:/Users/paulo/OneDrive/Área de Trabalho/WACRM/wacrm-main/src/app/(dashboard)/inbox/page.tsx) e [`src/components/inbox/`](file:///c:/Users/paulo/OneDrive/Área de Trabalho/WACRM/wacrm-main/src/components/inbox/).
* **Status:** **Implementado e Validado.**
* **Evidências:**
  * Componentes modulares: `conversation-list.tsx`, `message-thread.tsx`, `message-composer.tsx`, `contact-sidebar.tsx`.
  * Suporte a múltiplos tipos de mensagem: texto, áudio gravado em Opus (`opus-recorder`), imagens, vídeos, PDFs e documentos interativos (`interactive-messages.ts`).
  * Indicadores visuais de status: enviado, entregue (dois ticks cinzas), lido (dois ticks azuis) e falha com motivo decodificado (`error_code`, `error_title`, `error_details` na migração `042_message_failure_reason.sql`).
  * Respostas rápidas com atalho de teclado (`/`) e busca preditiva (`quick-reply-picker.tsx` e tabela `quick_replies`).
  * Atribuição de atendentes: dropdown em tempo real (`assigned_agent_id`) e política de visibilidade restrita (`059_conversation_assignment_visibility.sql`).
* **Lacunas Identificadas:**
  * Ausência de SLA automático com alerta visual de tempo de espera expirado.
  * Ausência de filas de distribuição automática (round-robin entre atendentes conectados).

### 4.2 Canais de Comunicação
* **WhatsApp Meta Cloud API (Oficial):**
  * **Status:** **Implementado e Validado.**
  * **Evidências:** [`src/lib/whatsapp/meta-api.ts`](file:///c:/Users/paulo/OneDrive/Área de Trabalho/WACRM/wacrm-main/src/lib/whatsapp/meta-api.ts), webhooks em [`src/app/api/whatsapp/webhook/route.ts`](file:///c:/Users/paulo/OneDrive/Área de Trabalho/WACRM/wacrm-main/src/app/api/whatsapp/webhook/route.ts), validação de assinatura HMAC SHA-256 (`src/lib/whatsapp/webhook-signature.ts`).
* **WhatsApp QR Code (WooHub / WA-AKG Baileys):**
  * **Status:** **Implementado e Conectado via Microserviço.**
  * **Evidências:** Daemon `woocrm-wa-akg:3001`, webhook `/api/whatsapp/webhooks/wa-akg`, migração `055_whatsapp_config_wa_akg_provider.sql`.
* **Voz WhatsApp & Telefonia (WooCalls):**
  * **Status:** **Parcialmente Implementado (Esqueleto de Sinalização).**
  * **Evidências:** Rota de ponte [`src/app/api/woocalls/session/route.ts`](file:///c:/Users/paulo/OneDrive/Área de Trabalho/WACRM/wacrm-main/src/app/api/woocalls/session/route.ts) e cliente [`src/lib/calls/wacalls-client.ts`](file:///c:/Users/paulo/OneDrive/Área de Trabalho/WACRM/wacrm-main/src/lib/calls/wacalls-client.ts).
  * **Risco Crítico:** Em `wacalls-client.ts`, as transições de status (`calling` -> `ringing` -> `connected`) contêm fallbacks de temporizador simulados via `setTimeout` (1.5s e 3.5s). O objeto `RTCPeerConnection` não possui instância ativa com negociação SDP completa (offer/answer) e a lista de chamadas recentes em `src/app/(dashboard)/calls/page.tsx` consome um array fixo de dados mockados (`MOCK_RECENT_CALLS`). Não existe tabela de log de ligações no banco de dados.
* **Canais Inexistentes (Ausentes no Código):**
  * **Instagram Direct:** Não implementado (apenas string em catálogo de origens de lead).
  * **Facebook Messenger:** Não implementado.
  * **Telegram:** Não implementado.
  * **E-mail (IMAP/SMTP Atendimento):** Não implementado (E-mail é usado exclusivamente para autenticação Supabase GoTrue).
  * **Web Chat / Livechat para Sites:** Não implementado.
  * **SMS:** Não implementado.

### 4.3 CRM e Operação Comercial
* **Localização Principal:** [`src/app/(dashboard)/pipelines/page.tsx`](file:///c:/Users/paulo/OneDrive/Área de Trabalho/WACRM/wacrm-main/src/app/(dashboard)/pipelines/page.tsx), [`src/app/(dashboard)/tasks/page.tsx`](file:///c:/Users/paulo/OneDrive/Área de Trabalho/WACRM/wacrm-main/src/app/(dashboard)/tasks/page.tsx), [`src/lib/api/v1/leads.ts`](file:///c:/Users/paulo/OneDrive/Área de Trabalho/WACRM/wacrm-main/src/lib/api/v1/leads.ts).
* **Status:** **Implementado e Validado.**
* **Evidências:**
  * Quadro Kanban de negócios (`PipelineBoard` com `@dnd-kit`), estágios configuráveis (`pipeline_stages`) e valores ponderados.
  * Histórico de transição de negócios auditado na tabela `deal_events` (`src/lib/deals/deal-events.ts`).
  * Módulo de tarefas operacionais (`tasks`), com prioridades, datas de vencimento e checklist.
  * Endpoint público de ingestão de leads v1 (`POST /api/v1/leads`) com deduplicação telefônica internacional no formato E.164 (`+55...`), aplicação automática de tags e atribuição ao primeiro estágio do funil padrão.
  * Integração nativa com n8n (`n8n_connections`, `n8n_workflows`, `n8n_executions` nas migrações `056` e `057`) permitindo disparar fluxos externos em eventos de CRM.
  * Suporte a templates segmentados (ex: funil imobiliário de 8 etapas).
* **Lacunas Identificadas:**
  * Ausência de regra de distribuição automática de leads novos (Round-Robin entre corretores/vendedores).
  * Deduplicação restrita ao número de telefone; ausência de conferência de CPF/CNPJ e e-mail no lead.

### 4.4 Inteligência Artificial (Motor Hermes)
* **Localização Principal:** [`src/lib/ai/`](file:///c:/Users/paulo/OneDrive/Área de Trabalho/WACRM/wacrm-main/src/lib/ai/) e [`src/app/api/ai/`](file:///c:/Users/paulo/OneDrive/Área de Trabalho/WACRM/wacrm-main/src/app/api/ai/).
* **Status:** **Implementado e Validado.**
* **Evidências:**
  * **Auto-Reply com Travas de Segurança (`auto-reply.ts`):** Disparado via webhook Meta. Cede a vez imediatamente caso haja atendente humano atribuído (`assigned_agent_id`), fluxo ativo ou automação disparada, respeitando limite máximo de mensagens por conversa.
  * **RAG Híbrido (`knowledge.ts`):** Busca semântica via embeddings vetoriais (`match_ai_knowledge_semantic` com pgvector) combinada com busca textual clássica (PostgreSQL Full-Text Search via `match_ai_knowledge_fts`).
  * **Suporte Multi-Provedor (`src/lib/ai/providers/`):** OpenAI, Anthropic, Groq e qualquer API compatível com o padrão OpenAI.
  * **Qualificação de Leads (`qualification.ts`):** Prompt estruturado com saída estrita em JSON contendo intenção (`buy`, `rent`, `sell`, `invest`), orçamento máximo, urgência e próxima ação recomendada.
  * **Controle de Consumo:** Tabela `ai_usage_log` registrando tokens de entrada, saída e latência por conta.
  * **Servidor MCP Embutido (`mcp-server/`):** Expõe ferramentas de leitura/escrita do CRM para assistentes externos (Claude Desktop, Cursor).

### 4.5 Voz e Síntese de Áudio (Voicebox Integration)
* **Localização Principal:** [`src/lib/voice/voicebox-client.ts`](file:///c:/Users/paulo/OneDrive/Área de Trabalho/WACRM/wacrm-main/src/lib/voice/voicebox-client.ts), [`src/app/api/voice/tts/route.ts`](file:///c:/Users/paulo/OneDrive/Área de Trabalho/WACRM/wacrm-main/src/app/api/voice/tts/route.ts), [`src/components/voice/voice-synthesizer-modal.tsx`](file:///c:/Users/paulo/OneDrive/Área de Trabalho/WACRM/wacrm-main/src/components/voice/voice-synthesizer-modal.tsx).
* **Status:** **Parcialmente Implementado (UI e Client Prontos; Backend Daemon Ausente).**
* **Evidências:**
  * Modal visual embutido no compositor de mensagens (`message-composer.tsx`) permitindo digitar texto, escolher perfil de voz e sintetizar áudio.
  * Cliente `voicebox-client.ts` configurado para chamar `VOICEBOX_BASE_URL/api/tts` e `VOICEBOX_BASE_URL/api/stt` com fallback de transcrição para Groq/OpenAI Whisper.
  * **Lacuna Comprovada:** O contêiner do Voicebox **não está configurado** no `docker-compose.portainer.yml`. Ao chamar a API sem o daemon rodando, a rota falha com erro de conexão recusada.

### 4.6 White-Label, SaaS e Governança de Stacks
* **Localização Principal:** [`src/lib/licensing/`](file:///c:/Users/paulo/OneDrive/Área de Trabalho/WACRM/wacrm-main/src/lib/licensing/), [`src/lib/resellers/`](file:///c:/Users/paulo/OneDrive/Área de Trabalho/WACRM/wacrm-main/src/lib/resellers/), [`src/app/(dashboard)/reseller/`](file:///c:/Users/paulo/OneDrive/Área de Trabalho/WACRM/wacrm-main/src/app/(dashboard)/reseller/).
* **Status:** **Implementado e Validado.**
* **Evidências:**
  * **Domain Lock Criptográfico:** Assinatura digital Ed25519 embutida em tokens JWT de licença (`stack_licenses`), validada no boot (`boot-gate.ts`) contra a variável `SITE_URL` do contêiner.
  * **Isolamento de Papéis:** Bloqueio estrito no middleware (`src/proxy.ts`), impedindo que instâncias white-label acessem rotas `/platform/*` e redirecionando para `/reseller`.
  * **Customização de Marca:** Coluna `branding` em `resellers` (migração `060`), injetando variáveis CSS (`--primary`, `--ring`) dinamicamente no DOM através de `BrandProvider`.
  * **Wizard de Onboarding:** Página interativa `/reseller/onboarding` para configuração de logo, paleta de cores e teste de conexão Supabase/MinIO.

---

## 5. TABELA SINTÉTICA DE CONFORMIDADE ARQUITETURAL

| Área Funcional | Componente | Status Atual | Evidência Principal |
| :--- | :--- | :--- | :--- |
| **Atendimento** | Caixa de Entrada Compartilhada | Implementado e Validado | [`src/components/inbox/message-thread.tsx`](file:///c:/Users/paulo/OneDrive/Área de Trabalho/WACRM/wacrm-main/src/components/inbox/message-thread.tsx) |
| **Atendimento** | SLA e Filas Automáticas | Ausente | Sem tabelas ou cron de SLA no banco |
| **Canais** | WhatsApp Meta Cloud API | Implementado e Validado | [`src/lib/whatsapp/meta-api.ts`](file:///c:/Users/paulo/OneDrive/Área de Trabalho/WACRM/wacrm-main/src/lib/whatsapp/meta-api.ts) |
| **Canais** | WhatsApp WooHub (Baileys) | Implementado e Validado | `woocrm-wa-akg:3001` + `055_whatsapp_config_wa_akg_provider.sql` |
| **Canais** | WhatsApp WooCalls (Voz) | Parcial / Esqueleto | [`src/lib/calls/wacalls-client.ts`](file:///c:/Users/paulo/OneDrive/Área de Trabalho/WACRM/wacrm-main/src/lib/calls/wacalls-client.ts) (simulação temporizada) |
| **Canais** | Instagram / Telegram / E-mail | Ausente | Sem rotas, webhooks ou migrations |
| **CRM** | Kanban de Negócios (Deals) | Implementado e Validado | [`src/components/pipelines/pipeline-board.tsx`](file:///c:/Users/paulo/OneDrive/Área de Trabalho/WACRM/wacrm-main/src/components/pipelines/pipeline-board.tsx) |
| **CRM** | Distribuição Round-Robin | Ausente | Sem algoritmo de rodízio de leads |
| **IA** | Auto-Reply Seguro & RAG | Implementado e Validado | [`src/lib/ai/auto-reply.ts`](file:///c:/Users/paulo/OneDrive/Área de Trabalho/WACRM/wacrm-main/src/lib/ai/auto-reply.ts) + pgvector |
| **Voz** | Síntese de Voz (Voicebox) | Parcial (UI pronta, Daemon OFF) | [`src/components/voice/voice-synthesizer-modal.tsx`](file:///c:/Users/paulo/OneDrive/Área de Trabalho/WACRM/wacrm-main/src/components/voice/voice-synthesizer-modal.tsx) |
| **SaaS** | White-Label & Domain Lock | Implementado e Validado | [`src/lib/licensing/boot-gate.ts`](file:///c:/Users/paulo/OneDrive/Área de Trabalho/WACRM/wacrm-main/src/lib/licensing/boot-gate.ts) |
| **Cobrança** | Gateway Stripe / Asaas | Apenas Interface (Sandbox) | [`src/lib/saas/gateway.ts`](file:///c:/Users/paulo/OneDrive/Área de Trabalho/WACRM/wacrm-main/src/lib/saas/gateway.ts) |
