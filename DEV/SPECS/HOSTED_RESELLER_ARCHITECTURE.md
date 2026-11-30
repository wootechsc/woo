# Arquitetura de Revenda Hospedada White-Label

## Decisão

Revendas deixam de receber stacks Docker. Uma única aplicação mestre Wootech
atende cada revenda pelo domínio, usando o Supabase e o MinIO cadastrados para
aquele reseller.

## Fluxo alvo

1. O cliente contrata um plano.
2. O onboarding cadastra marca, domínio, Supabase e MinIO.
3. `tenant_hosts` resolve o domínio para `reseller_id`.
4. O backend carrega as credenciais criptografadas de `reseller_data_sources`.
5. Auth, dados e mídia são executados no projeto/storage da própria revenda.
6. Limites e assinatura continuam sendo controlados pelo control plane mestre.

## Implementado nesta fase

- Endpoint `GET/PUT /api/reseller/domain` com validação de hostname, conflito e
  rate limit.
- O PUT grava o host como `pending`, chama `EDGE_DOMAIN_PROVISIONER_URL` com
  payload idempotente de publicação e TLS, e só permite resolver o tenant
  quando o edge confirmar `active`. Assim o cliente não precisa cadastrar a
  cada domínio manualmente na stack.
- Onboarding exige e persiste o domínio da revenda.
- Portal da revenda não exibe mais a aba de geração de stacks/licenças.
- A resolução existente por `tenant_hosts` continua usando as credenciais
  criptografadas de Supabase/MinIO da revenda.
- `tenant_hosts.account_id` permite que um domínio ativo seja associado a uma
  empresa específica da revenda; quando nulo, o domínio representa o portal da
  revenda.
- Hosts públicos desconhecidos não fazem fallback para o control plane: o
  proxy responde `421 Misdirected Request` até que o host esteja ativo.
- A troca de domínio é uma promoção: o host anterior permanece ativo enquanto
  o novo está `pending` e só é desativado após confirmação do edge.

## Próximas fases obrigatórias

1. Integrar o provisioning hospedado idempotente ao ciclo de assinatura.
2. Criar health check/revalidação das credenciais sem expor secrets.
3. Configurar o serviço interno apontado por `EDGE_DOMAIN_PROVISIONER_URL` para
   atualizar a configuração dinâmica do Traefik/Portainer e aguardar o ACME.
4. Migrar canais, jobs e storage para o contexto dinâmico do tenant.
5. Remover do menu e depois descontinuar rotas/código de stacks somente após
   migração dos registros existentes.
6. Adicionar testes negativos de isolamento entre dois Supabase/MinIO.

## Critérios de aceite

- Um domínio cadastrado resolve somente a revenda correta.
- Credenciais nunca são retornadas em claro pela API/UI.
- Um usuário da revenda A não lê dados da revenda B.
- Mídias da revenda A nunca são gravadas no bucket da revenda B.
- Assinatura suspensa bloqueia acesso sem apagar dados.
- Alteração de domínio invalida o hostname anterior e registra auditoria.
