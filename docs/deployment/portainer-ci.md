# Deploy automático no Portainer (GitHub Actions)

O repositório `wootechsc/woo` publica a aplicação num cluster Docker
Swarm gerido pelo **Portainer** (core.wootech.com.br).

O workflow `.github/workflows/deploy-portainer.yml` faz o ciclo completo:

```
push na main  →  build da imagem  →  push para o GHCR  →  API do Portainer  →  stack ativa
```

1. **Build** — `docker buildx` constrói `wacrm-main/Dockerfile` (Next.js
   standalone) com cache do GitHub Actions.
2. **Publicação** — a imagem vai para `ghcr.io/wootechsc/woo` com três
   tags: `latest`, o SHA do commit e o nome da branch.
3. **Deploy** — `scripts/portainer-deploy.sh` fala com a API do Portainer
   (2.39): prepara o compose de produção, **cria a stack se ela ainda não
   existir** ou **atualiza-a** se já existir (a própria API redeploya a
   stack) e espera que a stack fique ativa.

---

## 1. Segredos do GitHub

Settings → Secrets and variables → Actions → **New repository secret**.

### Portainer (obrigatórios)

| Segredo | Onde se obtém |
| --- | --- |
| `PORTAINER_URL` | Endereço do Portainer, com a porta: `https://core.wootech.com.br` |
| `PORTAINER_API_KEY` | Portainer **Business Edition**: a chave de API do utilizador. Alternativa: `PORTAINER_USERNAME` + `PORTAINER_PASSWORD` (via `POST /api/auth`) |
| `NEXT_PUBLIC_SUPABASE_URL` | Project Settings → API, no Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Project Settings → API, no Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | Project Settings → API → `service_role` |
| `SUPABASE_JWT_SECRET` | Project Settings → API → `JWT Secret` |
| `DATABASE_URL` | Project Settings → Database → connection string |
| `ENCRYPTION_KEY` | 64 caracteres hex (**a mesma** que a instância em produção, senão a cifragem dos tokens fica ilegível) |
| `META_APP_SECRET` | app secret da app da Meta (pode ter vários separados por vírgula) |
| `AUTOMATION_CRON_SECRET` | Segredo do agendador (cron interno da app) |
| `WA_AKG_API_KEY` | Chave partilhada com o motor WA-AKG |

Opccionais: `DOCKER_REGISTRY_USERNAME` e `DOCKER_REGISTRY_PASSWORD` — só
necessários se o pacote do GHCR for privado (é o caso: nasce privado). O
script regista essas credenciais no Portainer (Registries) para o
`docker pull` da imagem. Se preferir, torne o pacote público em
*Package settings → Change visibility → Public* e deixe de usar estes dois
segredos.

### Variáveis do GitHub (não são segredos)

Settings → Secrets and variables → Actions → **Variables** tab.

| Variável | Predefinição | Para que serve |
| --- | --- | --- |
| `PORTAINER_ENDPOINT_ID` | `1` | Id do endpoint (Swarm) no Portainer |
| `PORTAINER_STACK_NAME` | `woocrm` | Nome da stack |
| `PORTAINER_STACK_TYPE` | `swarm` | `swarm` ou `standalone` |
| `PORTAINER_AUTODEPLOY` | — | Só com `true` é que o job de deploy corre (com a stack criada à mão, deixa a variável por definir) |
| `NEXT_PUBLIC_SITE_URL` | `https://woocrm.wootech.com.br` | Embutido no bundle do cliente |
| `NEXT_PUBLIC_APP_LOCALE` | `pt` | Idioma da UI |
| `NEXT_PUBLIC_BRAND_NAME` | `Wootech CRM` | Marca |
| `NEXT_PUBLIC_BRAND_SHORT` | `Wootech` | Marca curta |
| `NEXT_PUBLIC_BRAND_ORG` | `Wootech` | Organização |
| `NEXT_PUBLIC_BRAND_URL` | `https://wootech.com.br` | URL da marca |
| `APP_HEALTH_URL` | `https://woocrm.wootech.com.br/api/health` | Verificação no fim do deploy |

---

## 2. Pré-requisitos no Portainer

- O cluster **Swarm** tem de existir e estar ligado a um endpoint.
- A rede externa `woo-network` (usada pelo `woocrm-app` e pelas labels do
  Traefik) tem de existir no cluster:
  ```bash
  docker network create woo-network
  ```
- O utilizador/token do GitHub precisa de permissão de administrador no
  Portainer (criar e atualizar stacks).

---

## 3. Como usar

- **Automático**: cada `push` na `main` que toque em `wacrm-main/**`,
  `docker-compose.portainer.yml` ou no próprio workflow constrói e publica
  a imagem no GHCR.
- **Deploy pela API** (opcional): só corre se a variável
  `PORTAINER_AUTODEPLOY` estiver a `true`. Com a stack criada à mão na UI
  do Portainer, basta ter a imagem publicada.
- **Manual**: separador *Actions* → *Deploy (Portainer)* → **Run workflow**
  (o campo opcional `stack_image` publica uma tag específica).

### Stack criada manualmente no Portainer

Não cole a stack sem configurar o registry. O pacote `ghcr.io/wootechsc/woo`
é privado por padrão e o Docker apresenta `not found` quando tenta puxá-lo sem
autenticação. Registe `ghcr.io` em *Registries* no Portainer usando um PAT do
GitHub com `read:packages` e defina a variável `WOOCRM_IMAGE` da stack para a
tag SHA publicada pelo workflow, por exemplo:

```text
ghcr.io/wootechsc/woo:sha-<GITHUB_SHA>
```

As stacks oficiais agora aceitam `${WOOCRM_IMAGE}`; isso permite trocar a
versão no Portainer sem editar o YAML e evita depender de `latest`.

---

## 4. Testar o script sem publicar

O script sabe trabalhar sem tocar na stack:

```bash
DRY_RUN=1 \
PORTAINER_URL=https://core.wootech.com.br \
PORTAINER_API_KEY=fake \
PORTAINER_ENDPOINT_ID=1 \
STACK_IMAGE=ghcr.io/wootechsc/woo:teste \
STACK_ENV_FILE=./stack.env \
  bash scripts/portainer-deploy.sh
```

Imprime o compose preparado, o ambiente e o corpo do pedido, e sai sem
chamar a API. Requer `curl`, `jq` e `yq` (mikefarah v4).

---

## 5. Diagnóstico

| Sintoma | Causa provável |
| --- | --- |
| `falta a ferramenta 'yq'` | O runner não tem yq — o workflow instala-o; em máquina local, instale o yq v4 |
| `a autenticação na Portainer não devolveu um token` | `PORTAINER_API_KEY` inválida ou `PORTAINER_USERNAME`/`PASSWORD` errados |
| `o endpoint N não expõe um SwarmID` | O endpoint não é um cluster Swarm — ajuste `PORTAINER_ENDPOINT_TYPE`/use `standalone` |
| `o bloco build: continua no compose preparado` | O serviço deixou de se chamar `woocrm-app` no compose |
| A stack fica criada mas o container não sobe | O `docker pull` da imagem falhou (pacote privado sem credenciais) ou falta a rede `woo-network` |

Ver o estado do deploy: separador **Actions** → o run → os logs de cada
passo. O passo final verifica `APP_HEALTH_URL` e avisa se a aplicação
ainda não responder.

---

## 6. Notas de segurança

- Nenhum segredo é escrito no repositório: o workflow só os referencia
  por nome e o ficheiro de ambiente temporário é apagado no fim do runner.
- As chaves de servidor (`SUPABASE_SERVICE_ROLE_KEY`, `ENCRYPTION_KEY`,
  `META_APP_SECRET`…) **não** entram na imagem: são lidas em runtime.
  Só os `NEXT_PUBLIC_*` são embutidos no bundle do cliente no build — são
  públicos por definição.
- O pacote do GHCR nasce **privado**. A imagem só é puxada pelo cluster
  com credenciais (registadas no Portainer a partir de
  `DOCKER_REGISTRY_USERNAME` / `DOCKER_REGISTRY_PASSWORD`). Se tornar o
  pacote público, pode apagar esses dois segredos — o pull passa a ser
  anónimo.
