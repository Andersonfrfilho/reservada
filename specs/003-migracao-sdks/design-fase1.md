# Desenho da Fase 1 (robô e WhatsApp sobre o meta-whatsapp-module)

Escrito em 2026-11-25 a partir do primeiro passe da migração (commit e007307, WIP, ainda não compila).

## Já feito no ramo
- `schema/conversations.ts` → `schema/contacts.ts` (diretório de contatos do app); tabelas próprias `conversations`,
  `messages`, `inbound_messages` saem do schema. `schema/whatsapp.ts`: `whatsapp_webhook_nonces`, `whatsapp_inbound_jobs`
  (de `docs/postgres-only.md` do módulo). `advance_orders.conversation_id` sem FK (guarda o id da sessão do módulo).
- `modules/contacts/contacts.repository.ts`; `modules/whatsapp/postgresNonceStore.ts`.
- `bot/shared/botTexts.constant.ts` com `{{…}}`: `contactFirstName`, `tenantName`, `businessHoursText`, `orderItemName`,
  `orderCode`, `reservationCode`. `order_ask_date` cita *hoje*/*amanhã* (pergunta de data não leva botões).
- Ainda no ramo e a remover: `modules/conversations/*`, `modules/bot/engine/*`.

## Ambiente (importante)
O Postgres `reservada-dev-postgres` (5442) e as portas 4100/5180 são usados por outra sessão. **Não usar** `make dev`,
`make test` nem `db:migrate` com os bancos `reservada`/`reservada_test`. Criar `reservada_sdk` e `reservada_sdk_test`,
rodar `bun` direto com `DATABASE_URL` sobrescrito (conferir que variável explícita vence `--env-file`) e a API em 4110.

## Módulo
- `createMetaWhatsAppModule` com nonce store e fila de entrada em Postgres + laço do worker com `drain()` para testes.
- `runMigrations`: migrations do app, depois `runMetaWhatsAppMigrations({ db, migrate, layout: 'journal' })`.
  `resetDatabase` do teste derruba também o schema `meta_whatsapp`.
- Simulador (fora de produção): credenciais fictícias, `appSecret` aleatório por boot, sem rota de webhook da Meta,
  `features.previewContacts`. Mantém `/v1/simulator/*`: telefone → `toPreviewContact(phone)`,
  `webhook.buildPreviewPayload` (com `profileName`), assina HMAC, `webhook.receive.execute`, drena a fila. DELETE usa
  `conversations.delete`.
- Testes: `config.baseUrl` apontando para um Graph falso em `Bun.serve({ port: 0 })` que grava envios e pode falhar;
  `now` repassado a `flowRunner.now`.
- Tempo real: `RealtimeNotifierInterface` — `conv:<número>` → sessões por número → `REALTIME_EVENT.CONVERSATION
  { conversationId: session.id }` por tenant; ignora eventos `global`.

## Contrato REST do painel (`/v1/conversations/:id`, id = sessão do módulo)
- modo: `human` se a sessão é `human`; `waiting_human` se `humanRequestedAt`; senão `bot`.
- Nome do contato vem de `contacts`, que o hook `onMessageReceived` atualiza com `profileName` (devolve `continue`).
- Assumir, devolver, resposta da equipe (`send.sendText` como agente), lido e janela de 24 h pelos casos de uso do
  módulo; mantém `CONVERSATION_NOT_IN_HUMAN_MODE`; `WindowExpiredError` → `WHATSAPP_WINDOW_CLOSED`.
- Devolver com janela aberta também chama `flows.runner.start({ flowKey: 'released' })`.
- Auditoria pelo `onConversationModeChanged`, com o IP num AsyncLocalStorage posto nas rotas.
- `conversationId` das reservas: buscar em `sessions` do módulo por (tenant, telefone).
- O robô chama `reservationsService.create` mantendo o telefone de simulação como está (o `normalizePhone` recusa `0…`).

## Fluxos (seed idempotente: cria só o que falta, a partir dos textos e opções do tenant)
- `main`: roteia por `returnTo` (vazio / `menu` / `anything_else`), depois `welcomed`: `welcome` (mensagem +
  `set_context {welcomed:true}`) ou `welcome_back` → `menu` (lista com descrições; ids = ações antigas) →
  `flow:lodging`, `flow:events`, `flow:restaurant`, `flow:order`, `flow:reservation`, `faq_check`, `handoff`.
  `anything_else`: botões outras dúvidas / menu / equipe.
- FAQ: `byKeyword` em `menu` e `anything_else` gerado da tabela FAQ em nós `faq_entry_N`, mais `atendente`, `humano`,
  `humana` → `handoff`; `syncFaqRoutes` reescreve só essas partes (seed e após CRUD de FAQ). A lista "Dúvidas
  frequentes" é `dynamic_choice` (`faq_questions`) → ação `load_faq_answer` → mensagem `{{faqAnswer}}`.
- Palavras globais: menu/inicio/voltar/comecar/recomecar/opcoes → `flow:menu` (`set_context returnTo=menu` →
  `flow:main`); oi/ola/bom dia/boa tarde/boa noite → `flow:main`; atendente/humano → handoff. (Se o SDK publicar o modo
  `'word'` das palavras globais, usar para "atendente"/"humano".)
- Handoff: `human_in_hours`/`human_out_of_hours`; `businessHours` em função de `tenant.businessHours`;
  `resolveVariables` dá `tenantName`, `businessHoursText`, `contactFirstName` ("tudo bem" sem nome).
- `rejectionMessages`: `invalid_date` / `past_date` / `invalid_number`.
- Ações do app: `check_packages` (usa `next` para o caso vazio), `describe_package`, `start_reservation`,
  `build_reservation_summary`, `create_reservation_request` (devolve o código), `check_menu`, `describe_menu_category`,
  `start_order`, `check_order_day`, `check_order_time`, `prepare_quantity`, `add_order_item`, `resolve_order_name`,
  `build_order_summary`, `create_advance_order`, `set_context`.
- Provedores dinâmicos: `lodging_packages`, `event_packages` (preço ou "Valor sob consulta"), `reservation_packages`
  (+ "Ainda não sei"), `menu_categories`, `order_categories`, `order_items`.
- "Observação com pular" e "nome com opção do primeiro nome": nós de menu com `unmatchedChoice: 'default'` e
  `contextKey` (botão ou texto livre). Datas: pergunta de data com `minDate: today` e `afterContextKey: checkIn`;
  pessoas: int com min/max.

## Lacunas do SDK encontradas
1. `MessageRepository.listByConversation` ordena ascendente e depois aplica `limit` — devolve as N mais antigas
   (correção geral em PR separado no SDK).
2. Palavras globais só casam exatas (modo `'word'` em PR separado no SDK).
3. Depois do turno reivindicado, envio que falha vai para `onFlowRunnerError` e não é refeito (no máximo uma vez) —
   o teste antigo de reenvio vira teste desse comportamento.
