# Evolução do CRM (2026)

Este documento cobre as entregas aplicadas nas migrations `139` a `142`.

## 1. Inbox com IA controlável

- Mensagens recebidas são agrupadas em `ai_inbound_batches` (debounce de 8s,
  espera máxima de 20s). O worker durável evita respostas duplicadas e
  mantém o comportamento anterior nos testes (`VITEST` ⇒ debounce 0).
- Pausa/retomada por conversa em `conversations.ai_paused_at`, com auditoria
  em `conversation_ai_events`. O envio manual pelo agente ou pelo celular
  pausa a IA automaticamente.
- Passos de cadência com `requires_human_review` geram rascunhos em
  `cadence_followup_drafts`; o log de envio só é criado após aprovação.

Endpoints:

- `GET|POST /api/inbox/conversations/[id]/ai-control`
- `POST /api/inbox/ai-batches/process` (cron; `INBOX_AI_WORKER_SECRET` ou
  `CRON_SECRET`)
- `GET|POST /api/cadences/followup-drafts`
- `PATCH /api/cadences/followup-drafts/[id]` (`action`: `update|send|discard`)

## 2. Google Calendar / Meet

- OAuth em `/api/google/connect` e `/api/google/callback`; conexões por
  profissional em `google_calendar_connections` com tokens cifrados.
- Disponibilidade mescla os intervalos ocupados do Google. Quando
  `booking_rules.require_google_calendar` está ativo e a consulta falha, a
  API responde `503 GOOGLE_AVAILABILITY_UNAVAILABLE`.
- Reservas passam pela RPC `book_scheduling_meeting`, que serializa por conta
  e revalida conflito na mesma transação. Reagendamento usa
  `reschedule_scheduling_meeting`.
- Sincronização de eventos/Meet é best-effort (`google_sync` na resposta).

Variáveis: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
`GOOGLE_OAUTH_REDIRECT_URI`, `GOOGLE_OAUTH_STATE_SECRET` (opcional).

## 3. Atribuição campanha → receita

- `attribution_links` gera links rastreáveis (`/api/attribution/track?token=...`)
  e `attribution_touches` guarda cada toque (UTMs, `fbclid`/`ctwa_clid`,
  anúncio, criativo).
- O webhook oficial da Meta captura `message.referral` (Click-to-WhatsApp) e
  grava o toque vinculado ao contato/conversa.
- Ao ganhar um deal, um trigger congela a atribuição (primeiro/último toque)
  no próprio deal; vendas antigas não são reescritas.
- Pagamentos confirmados geram `attribution_revenue` idempotente por
  `(provider, provider_event_id)`.

Endpoints:

- `GET /api/attribution/report?from=&to=&campaign=&source=&content=`
- `GET /api/attribution/contact/[id]`
- `GET|POST /api/attribution/links`

O relatório não calcula ROAS porque o Woo não importa investimento de mídia.

## 4. Catálogo, proposta, pedido e Pix

Fluxo: produto → proposta com link público → aceite → pedido → cobrança Pix.

- Produtos: `GET|POST /api/catalog/products`, `PATCH|DELETE /api/catalog/products/[id]`
- Propostas: `GET|POST /api/proposals`, `GET|PATCH|DELETE /api/proposals/[id]`,
  `POST /api/proposals/[id]/send`
- Link público: `/p/[token]` e `GET|POST /api/proposals/public/[token]`
- Pedidos: `GET|POST /api/orders`, `GET|PATCH /api/orders/[id]`,
  `POST /api/orders/[id]/pix`

Preços e totais são sempre recalculados no servidor em centavos. O aceite usa
a RPC `accept_proposal` (idempotente) e cria o pedido com os itens da proposta.
O webhook AbacatePay marca o pedido como pago, ganha o deal vinculado e grava
a receita atribuída.

## Migrations

- `139_inbox_ai_batching_and_control.sql`
- `140_google_calendar_and_atomic_booking.sql`
- `141_attribution_and_revenue.sql`
- `142_catalog_proposals_orders.sql`

Aplique na ordem antes de subir a aplicação.
