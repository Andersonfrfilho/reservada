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

## Estado (2026-11-25, depois da T1.1)
- T0.1: `meta-whatsapp-module` 0.10.0 e `meta-whatsapp-contracts` 0.8.0 fixos em `apps/api` (o `meta-whatsapp-provider`
  saiu: vem pelo módulo). `conversations-ui` fica para T1.3/T2.2.
- T1.1 feita: `modules/conversations/*` e `modules/bot/engine/*` apagados (o `conversationEngine.test.ts` antigo, base
  dos cenários da T1.2, está em `git show 1ef7ea0:apps/api/src/modules/bot/engine/conversationEngine.test.ts`).
  `bot/shared/bot.types.ts` e `bot/shared/businessHours.ts` (descrição do horário + conversão para o módulo) ficaram.
- Migration `0002_sdk_whatsapp`: cria as tabelas de nonce e fila; derruba só `conversations`, `messages`,
  `inbound_messages` (antes solta a FK de `advance_orders.conversation_id` e zera a coluna).
- Testes: 19/19 em `reservada_sdk_test`. Graph falso em `testApplication.ts` (`config.baseUrl`).
- Rodar: `DATABASE_URL=postgres://reservada:reservada@localhost:5442/reservada_sdk PORT=4110
  PUBLIC_BASE_URL=http://localhost:4110 bun --env-file=../../envs/env.dev src/main.ts` (em `apps/api`; seed: mesmo
  prefixo com `src/infra/database/seed.ts`). Testes: `DATABASE_URL=…/reservada_sdk_test bun --env-file=../../envs/env.test test`.

### Para a T1.2
- Fluxos provisórios em `modules/whatsapp/starterFlows.ts` (`main` = boas-vindas → `flow:menu`; `menu` = lista das
  opções do tenant + FAQ por `byKeyword` + handoff; `released` = texto de devolução → `flow:menu`). Opções que ainda
  não têm fluxo vão para `not_ready`. `ensureStarterFlows` só cria o que falta e roda em `application.initialize()`
  (boot e testes): é o ponto para trocar pelo seed completo (e para o `syncFaqRoutes`).
- Registrar ações e provedores em `createWhatsAppModule` (depois de `createMetaWhatsAppModule`):
  `module.flows!.registerFlowAction(kind, handler)` e `module.flows!.registerDynamicChoiceProvider(key, provider)`.
  Os serviços (`reservationsService`, `advanceOrdersService`, `packagesService`, `menuItemsService`, `botSettings`)
  estão em `app.ts`; passar o que for preciso em `CreateWhatsAppModuleParams`.
- `resolveVariables` já dá `tenantName` e `businessHoursText`; as mensagens de handoff usam o texto padrão do código
  (o texto editado no painel ainda não chega lá — o `FlowHandoffConfig.message` é estático).
- Devolver ao robô chama `flows.runner.start({ flowKey: 'released' })` quando a janela está aberta.
- Palavras globais hoje: menu/inicio/voltar/comecar/recomecar/opcoes → `restart`; atendente/humano/humana → handoff
  (só casam exatas; frase com "atendente" é pega pelo `byKeyword` do nó `menu`).
- Painel: mensagem de entrada que é toque em opção vem com `kind: 'interactive'` (antes era texto); conferir na T2.2.

### Lacunas do SDK vistas na T1.1
4. `MetaWhatsAppDatabase` é `PgAsyncDatabase` (drizzle 1.x); com drizzle 0.45 o tipo some (vira `any` sob
   `skipLibCheck`) — funciona, mas sem checagem de tipo no `db` passado ao módulo.
5. O canal de tempo real `conv:<número>` não leva a empresa; a ponte (`whatsappHooks.ts`) procura as sessões pelo número.

## Estado (2026-11-25, depois da T1.2 e da T1.3)
- Commits: 08fc105 (fluxos), 781c7b7 (testes). `meta-whatsapp-module` 0.11.0 ainda não está no npm (latest 0.10.0):
  "atendente"/"humano" seguem como `byKeyword` nos nós de escolha (frase) e como palavra global exata.
- Grafos (seed `ensureBotFlows` em `starterFlows.ts`, só cria o que falta; código em `modules/whatsapp/flows/`):
  `main` (condição `welcomed` → `welcome`/`welcome_back` → `flow:menu`), `menu`, `anything_else`, `released`, `faq`,
  `lodging`, `events`, `restaurant`, `order`, `reservation`. Todo ramo aparece no editor: as ações gravam
  `checkPassed` e um nó `condition` decide (o `next` devolvido pela ação fica só para "item sumiu, volta à lista").
- Ações: `set_context`, `check_options` (o provedor tem opção?), `describe_package`, `describe_menu_category`,
  `load_faq_answer`, `start_order`, `check_order_time`, `prepare_quantity`, `add_order_item`, `resolve_order_name`,
  `build_order_summary`, `create_advance_order`, `start_reservation`, `route_reservation_kind`,
  `set_reservation_package`, `prepare_guest_name`, `use_profile_name`, `build_reservation_summary`,
  `create_reservation_request`. Provedores: `lodging_packages`, `event_packages`, `reservation_packages`,
  `menu_categories`, `order_categories`, `order_items`, `faq_questions`.
- Palavras globais: menu/inicio/voltar/comecar/recomecar/opcoes → `flow:menu`; oi/ola/bom dia/boa tarde/boa noite →
  `restart` (`main`); atendente/humano/humana → handoff. `maxInvalidAnswers: 3` (como o motor antigo: dois avisos, a
  terceira chama a equipe); as checagens do app (horário, quantidade) contam igual (`invalidCount` + nó `retry`).
- `resolveVariables`: `tenantName`, `businessHoursText`, `contactName`, `contactFirstName` (perfil ou `contacts`;
  "tudo bem" sem nome). Os nós de handoff levam os textos editados do tenant em `actionParams`.
- Testes: `src/test/botFlows.test.ts` (14 cenários pelo webhook assinado, relógio fixo) + `api.test.ts`: 33/33 em
  `reservada_sdk_test`; `bunx tsc --noEmit` limpo. `closeDatabase` saiu dos `afterAll` (a conexão serve à execução toda).
- Navegador (Playwright, painel em 4110 sobre `reservada_sdk`): os 5 roteiros passaram; capturas em `docs/shots-003/`
  (ignorado no git). Antes de subir, os grafos provisórios da T1.1 foram removidos do `reservada_sdk` para o seed criar
  os novos.

### Diferenças do comportamento antigo
- Pedido antecipado sempre passa por categoria → prato (antes, até 10 pratos iam direto para a lista).
- Data do pedido sem botões Hoje/Amanhã (o texto cita *hoje*/*amanhã*, aceitos digitados).
- Pacote único sai como lista de um item (antes, mensagem com botão "Ver detalhes").
- "Posso ajudar em mais algo?" tem três botões (outras dúvidas, menu, equipe); antes eram dois.
- Saudação no meio de um fluxo mostra "Que bom te ver de novo" + menu (antes, só o menu).
- Mensagens de nova tentativa (`invalid_date`, `past_date`, `invalid_number`, `fallback`, `unsupported_message`) e a
  do handoff por palavra global/excesso de inválidas usam o texto padrão do código (config do runner é estática).
- Mudar opções do menu em Robô → Menu não altera mais o grafo `menu` já criado (o menu passa a ser editado no editor de
  fluxos, T2.2). Só a FAQ é sincronizada.
- (2026-11-26) Hospedagem e eventos perguntam datas e número de pessoas **antes** da lista e mostram só os pacotes que
  comportam o grupo (antes, a lista vinha primeiro e as datas só no pedido). "Quero reservar" reaproveita o que já foi
  respondido; o "Pedido de reserva" do menu continua perguntando tudo. Nenhum pacote comporta: mensagem + equipe. O texto
  avisa que a equipe confirma as datas (sem consulta de disponibilidade).
- (2026-11-26) Menu com opção "Ver no site" (ação `site_link`) e link da vitrine (`PUBLIC_BASE_URL` + `/reservas/produtos`,
  variável `catalogUrl`) no fim das respostas de hospedagem e de cardápio; textos `menu_site_link` e `catalog_link`.
- (2026-11-26) Grafos já gravados não mudavam; desde o `meta-whatsapp-module` 0.14.0 o boot os atualiza sozinho (lacuna do `seedVersion`
  fechada; ver `evidence.md`, "SDKs publicados em 2026-11-26"). Só os grafos criados antes do campo precisam do passo único de recriação.

### Lacunas do SDK vistas na T1.2
6. Sem `questionType` de horário: horário do pedido é texto + ação do app (`check_order_time`), com contagem de
   inválidas refeita no grafo.
7. `rejectionMessages`, `defaultFallbackMessage` e `handoff.message` são estáticos; falta resolvedor por empresa.
8. `next` devolvido por uma ação não aparece no grafo: o editor não enxerga o ramo (contornado com `condition`).
9. Rótulo de opção é interpolado no envio, mas o casamento de texto digitado usa o rótulo cru (`{{…}}`).

## Estado fase 2 (2026-11-25)
- Commits: b85b85d (T2.2), 6d04cc9 (T2.1), ad5ffad (T2.3). Testes 35/35 em `reservada_sdk_test`; `tsc` limpo nos três apps.
- **T2.2** `conversations-ui` 0.16.0: `ConversationsWorkspace` sobre `/v1/conversations` (respostas no formato do SDK:
  `ConversationSummary`, `MessagePayload`, `/context`); SSE do Reservada como `SSEProvider` (evento `conversation` →
  `message`, chave = id da sessão ou número). Resumo coletado = `ConversationContextPanel` (todos os campos do caminho;
  pendentes como não informados) em `renderAboveTranscript`. Simulador no padrão da casa: `simulator` do workspace
  ("Simular cliente (dev)") abre o `ConversationSimulatorPanel` ao lado da conversa; ponte `POST /v1/simulator/inbound`
  (comando do `createPreviewBridgeClient` + `profileName`, só números de teste `0…`); "Nova conversa de teste" no
  cabeçalho abre um contato novo. Robô → Fluxos: `FlowsWorkspace` sobre `GET/PUT /v1/flows`, `/v1/flows/live-positions`
  (sem criar/excluir: as ações do app dependem das chaves do seed). Resumo no chat no formato do protótipo
  (`reservationReceipt`/`orderReceipt`). Painel ganhou Tailwind 3 (o pacote usa classes Tailwind; `blue` → teal).
- **T2.1** `user-module` 0.3.0 / `user-ui` 0.3.0: público `staff`, empresa = tenant, bloqueio 5×/15 min, cookie
  `reservada_staff_refresh` em `/v1/auth`, reuso estrito. Migration 0003 copia `staff_users` (mesmo id e hash).
  Painel: `SignInScreen` e `TeamWorkspace`. Trocar a senha de outra pessoa saiu (o módulo não tem rota de admin para
  isso; o fluxo de redefinição precisa de provedor de e-mail).
- **T2.3** `catalog-module` 0.2.0 / `products-ui` 0.2.0: catálogos "Cardápio" e "Pacotes"; rotas do módulo montadas
  pelo `module-http` como fallback do router, só com `catalog:manage` (a recepção perdeu a tela do cardápio; o
  formulário de reserva usa `/v1/packages`, só leitura). Foto: `product_images` (bytea) + `/v1/catalog/images`, sem
  bucket; trocar pela porta de imagem do módulo muda só `productImages.ts`. Migration 0004 copia cardápio, pacotes e
  fotos com os mesmos ids. Antes do boot no `reservada_sdk`, os grafos `reservation` e `order` foram apagados para o
  seed recriar com o resumo novo (a versão do banco manda).

### T2.4 feita (notification-module + notification-ui)
- `meta-whatsapp-module` continua 0.10.0 no npm: **sem resolvedores de texto por empresa** (`FlowConfigText` é estático).
  Por isso os textos entram pelas variáveis do fluxo: os nós levam `{{botText_<chave>}}` (`flows/flowTexts.ts`) e
  `resolveVariables` devolve, por mensagem, o texto da versão ativa de cada modelo, já com `{{contactFirstName}}` etc.
  (`notification/botTextRenderer.ts`, uma consulta `listTemplateEditorItems`). Os três textos que citam algo do fluxo
  (`order_ask_quantity`, `order_confirmed`, `reservation_confirmed`) são renderizados pelas ações
  (`prepare_quantity`, `create_advance_order`, `create_reservation_request`) e gravados no contexto com o mesmo nome;
  `package_quote_only` é renderizado nas ações/provedores de pacotes.
- `modules/notification/`: `templates.constant.ts` (chaves `bot.<chave>` e `reservation.reply.<status>`, canal
  whatsapp, pt-BR), `templateDefinitions.ts` (definições a partir de `botTexts.constant.ts`, variáveis com descrição e
  exemplo; 4 respostas sugeridas de reserva), `notificationModule.ts` (módulo com fila em processo, sem canais; só as
  rotas `/notification-template*` montadas, com `bot:manage`; `ensureTemplateDefinitions` no `initialize()`).
- `suggestReply` agora é renderizado pelo modelo `reservation.reply.<status>`.
- Ficam como texto do código (o runner só aceita config estática): `menu_button`, `invalid_date`, `past_date`,
  `unsupported_message`, e o texto do handoff por palavra global/excesso de inválidas (lacuna 7). Saíram do editor.
- Migration 0005 copia `bot_texts` (menos essas 4 chaves) para `notification.templates` (versão 1) e apaga a tabela.
  Grafos já gravados têm o texto antigo: o reseed do boot (0.14.0) os atualiza; os criados antes do campo `origin` entram uma vez pelo
  passo de recriação do `evidence.md`.
- Painel: Robô → Textos = `TemplateDefinitionsEditor` (`pages/bot/TextsTab.tsx`, cliente em
  `notification/notificationClient.ts`, QueryClient próprio, tokens em `styles/notification.css`). Saíram `BotTextsTab`,
  `MessageBubble`, `chat.css`, tipo `BotText`, rotas `/v1/bot/texts*` e a tabela.
- Testes 38/38 em `reservada_sdk_test` (A5: texto editado chega ao robô, restaurar padrão, acesso sem login, resposta
  sugerida). Navegador: capturas `docs/shots-004/t24-*.png`.
- Lacuna 14: o editor de fluxos mostra o texto do nó como `{{botText_welcome}}`; o caminho de edição é o modelo.
  Lacuna 15: sem resolvedor por empresa no runner, mensagens de nova tentativa e a do handoff global seguem fixas.

### Lacunas do SDK vistas na fase 2
10. `module-http` não confere a lista de escopos em rota `admin`: o host precisa negar identidade a quem não pode
    escrever (não há escopo só de leitura nas rotas do catálogo).
11. Rotas do `catalog-module` respondem `{ data, pagination }`, e o `products-ui` espera `{ data, total, page,
    pageSize, totalPages }`; a listagem não traz `catalogName` e `productCount` do catálogo vem 0.
12. `conversations-ui`: o simulador do workspace só abre sobre uma conversa já existente (não há "novo contato de
    teste"); o contexto do `ConversationsWorkspace` não aceita rótulos do `ConversationContextPanel` (por isso o
    resumo vai em `renderAboveTranscript`); o cabeçalho mostra `contactId` como telefone quando ele existe.
13. `user-module`: sem troca de senha de outra pessoa pelo admin; `sameSite` não aceita `strict`.

## Lembrar de mim (APLICADO na T2b.4, 2026-11-26; as rotas próprias do Reservada tratam o cookie `m~`/`s~`, ver evidence.md)

Pedido do dono: "cadê o lembrar-me" no login do painel. SDK: PR draft `adatechnology-packages#18`
(`feat/user-remember-me`, minor em `user-contracts`/`user-module`/`user-ui`). Nada abaixo compila contra
`user-ui` 0.3.0 publicado (`showRememberMe` e `SignInParams.rememberMe` não existem), então fica como diff
para aplicar depois da publicação e do bump das três dependências.

1. `apps/api/src/modules/staff/staffUserModule.ts`, em `refreshToken` (opcional; sem isso valem os padrões
   do SDK: lembrado = 30 dias, sem marcar = cookie de sessão, 24 h no servidor):
   ```diff
   -        cookieName: STAFF_REFRESH_COOKIE, cookiePath: STAFF_REFRESH_COOKIE_PATH, sameSite: 'lax', reuseGraceSeconds: REFRESH_REUSE_GRACE_SECONDS,
   +        cookieName: STAFF_REFRESH_COOKIE, cookiePath: STAFF_REFRESH_COOKIE_PATH, sameSite: 'lax', reuseGraceSeconds: REFRESH_REUSE_GRACE_SECONDS,
   +        rememberExpiresInSeconds: 30 * 24 * 60 * 60, sessionExpiresInSeconds: 12 * 60 * 60,
   ```
2. `apps/frontend-panel/src/api/authApi.ts`: `login(params: { email: string; password: string; rememberMe?: boolean })`
   (o `body: params` já repassa o campo).
3. `apps/frontend-panel/src/auth/AuthContext.tsx`: tipo de `signIn` (interface e `useCallback`) ganha
   `rememberMe?: boolean`.
4. `apps/frontend-panel/src/auth/panelUserApi.ts`:
   ```diff
   -export function createPanelUserApi(signIn: (params: { email: string; password: string }) => Promise<StaffMe>): UserApi {
   +export function createPanelUserApi(signIn: (params: { email: string; password: string; rememberMe?: boolean }) => Promise<StaffMe>): UserApi {
   -      const staff = await signIn({ email: params.email.trim(), password: params.password });
   +      const staff = await signIn({ email: params.email.trim(), password: params.password, ...(params.rememberMe === undefined ? {} : { rememberMe: params.rememberMe }) });
   ```
5. `apps/frontend-panel/src/pages/LoginPage.tsx`: `<SignInScreen showRememberMe labels={LOGIN_LABELS} ... />`
   (o rótulo padrão "Lembrar de mim" serve). Estilo da caixa: usa as classes `brand-*` do SDK; só mexer em
   `styles/login.css` se o visual novo do painel exigir.
6. `apps/api/src/test/api.test.ts`: login com `rememberMe: true` devolve `Set-Cookie` com `m~` e `Max-Age`;
   `false` devolve `s~` sem `Max-Age`; sem o campo, o cookie é o de hoje. O `restoreSession` (`/v1/auth/refresh`)
   já funciona porque o cookie carrega a escolha.

## T2b.3 feita (2026-11-26): lacunas fechadas com os SDKs novos
- **6 fechada.** `questionType: 'time'` + `validateAnswer` (`createOrderTimeValidator`: recusa horário em que nenhum prato é servido no dia).
  Saíram a ação `check_order_time`, os nós `check_time`/`time_ok`/`time_retry`/`invalid_time` e `parseTimeOfDay`. O nó `time` leva
  `fallbackMessage` = `{{botText_invalid_time}}` (editável). Diferença: número solto ("12") agora é recusado (regra do pacote).
- **7 fechada, com uma sobra.** `defaultFallbackMessage`, `rejectionMessages`, `nonTextAnswerMessage` e `handoff.message/outOfHoursMessage`
  são resolvedores por empresa (`BotTextRenderer.bodyOf`, texto editado em Robô → Textos, `{{…}}` preenchido pelo runner).
  `invalid_date`, `past_date`, `unsupported_message` e o handoff por palavra global/excesso de inválidas agora são editáveis.
- **11 fechada.** `createCatalogModuleProductsApi` (`baseUrl: '/v1'`, `fetch` com renovação de sessão); a listagem já traz `catalogName`
  e `productCount`. Só o upload de foto segue próprio (`/v1/catalog/images`).
- **12 fechada.** `simulator.transports` + `createTestContact` do `ConversationsWorkspace`; o painel do simulador abre ao lado da
  conversa (grade de 3 colunas do SDK). Saíram o botão "Nova conversa de teste", `ConversationSimulator.tsx` e `testContact.ts`.
  O resumo coletado continua em `renderAboveTranscript` (0.17 tem `contextLabels`; troca possível depois, fora desta task).
- **13 parcial.** O `user-module` 0.4.0 tem `PUT /admin/users/:id/password`, mas o `user-ui` 0.4.0 só oferece `sendPasswordReset(userId)`
  (e-mail), sem entrada de senha. O Reservada usa esse botão da linha ("Redefinir senha") com um diálogo próprio que pede a senha e chama
  `PUT /v1/staff/:id/password` (só `staff:manage`, ou seja o dono; auditoria `staff.password_reset`).
- **16 (nova).** O `listButtonLabel` do nó não é interpolado nem aceita resolvedor (`FlowRunnerConfig.listButtonLabel` é texto fixo):
  `menu_button` segue como texto do código. Pedido geral ao SDK: aceitar `{{chave}}`/resolvedor no rótulo do botão da lista.
  **16 FECHADA (2026-11-26, `meta-whatsapp-module` 0.14.0, PR #21):** `listButtonLabel` interpola `{{chave}}`; `menu_button` é o modelo editável `bot.menu_button` (Robô → Textos), nó com `{{botText_menu_button}}`.
- **17 (nova).** `user-ui`: falta ação "Definir nova senha" (com campo de senha) ligada ao `setUserPassword` do módulo.
- Tipos: `{{…}}` em modelo só vale com variável declarada no texto padrão (o editor recusa as outras com 400).
  **13 e 17 FECHADAS (2026-11-26, `user-ui` 0.5.0, PR #24):** `setTeamMemberPassword` + `TeamMemberPasswordForm`; `sameSite: 'strict'` aceito.

## T2b.5 feita (2026-11-26): blog Novidades com content-module/ui 0.1.0
- **18 (menor, contornada).** Em `ContentImageStoragePort`, o `upload({ buffer, mimeType, key })` não traz o `companyId`; o Reservada extrai o id da
  chave (`content/posts/<companyId>/<arquivo>`, penúltimo segmento) para gravar na loja `product_images` (que guarda o `tenantId`).
  Funciona, mas depende do formato da chave. Pedido geral ao SDK: passar `companyId` no `upload` (e no `delete`).
- **19 (menor).** A capa só aceita URL absoluta `http(s)` (`httpUrlSchema`), então a loja própria devolve `PUBLIC_BASE_URL` + caminho; com
  bucket seria a URL do bucket. Sem ação; só registrado.
- **20 (menor).** Cabeçalho do `<head>` é do host: `buildPostMeta` devolve só os dados (título já com o nome do site, canonical, Open Graph);
  o Reservada escreve as tags no `<head>` em `news/applyPostMeta.ts` (SPA, sem SSR: rastreadores que não rodam JavaScript não veem as
  tags; pré-renderizar o post fica fora desta task).
- **21 (menor).** `PostPage` traz o próprio bloco "Compartilhar"; o rodapé de redes do site já tem o seu ("Compartilhe", da página), então a
  página do post mostra os dois. Sem ação.
- Cache público de 60 s das rotas `/public/*` (padrão do módulo): post publicado/despublicado leva até 1 min para aparecer/sumir no site.


## T3.2 decidida (2026-11-26): área do hóspede fica no Reservada (ver "Decisão T3.2" no `plan.md`)
- **22 (geral, bloqueia a migração).** `user-module`: sem atributos por usuário (telefone, preferências). Pedido geral: coluna `attributes jsonb`
  (como `customer-module`/`catalog-module`) em `signUp`, no perfil e na atualização.
- **23 (geral, bloqueia a migração).** `user-module`: sessão só por JWT de acesso + cookie de refresh. Apps de site público que usam só cookie
  opaco de sessão não migram sem mudar o contrato do front. Pedido geral: modo "sessão por cookie" (token opaco rotativo, resolução no servidor)
  como alternativa ao JWT para o público de clientes.


## Conformidade (pós-T4.1): editor de Fluxos abria com "1 erro(s)" (2026-11-26)
- Causa: o validador do editor (`validateGraph`, `@adatechnology/conversations-ui/flows`) conta o texto do botão com o `{{variável}}` ainda escrito:
  `✅ {{nameButtonTitle}}` (22 caracteres) passava dos 20 de botão da Meta, embora em tempo de execução o título seja truncado a 20. Os 3 avisos eram
  as opções 1/2/3 do nó `quantity` sem destino em `byAnswer` (o destino era só o `default`).
- Corrigido no seed: variável renomeada para `{{buttonName}}` (`✅ {{buttonName}}` = 16) e `byAnswer` com 1, 2 e 3 → `add`.
  Teste: `seededFlowsValidation.test.ts` roda o validador do SDK sobre todos os grafos do seed (0 erro, 0 aviso).
- **24 (menor, geral).** `validateGraph` mede o rótulo de botão/linha sem interpolar variáveis: um rótulo com `{{variável}}` longa dá erro falso. Pedido ao SDK:
  ignorar `{{…}}` na contagem (ou contar o tamanho do exemplo da variável). Contornado com nome de variável curto.
  **24 FECHADA (2026-11-26, `conversations-ui` 0.19.0, PR #21):** `FlowsWorkspace`/`validateGraph` aceitam `variableExamples`; o painel passa `{ nameButtonTitle, botText_menu_button }` (`FlowsTab.tsx`) e a variável do botão de nome voltou a `nameButtonTitle`.
- Grafos já gravados no banco: o reseed do boot atualiza os que ninguém editou (0.14.0); em banco anterior ao campo `origin`, usar o passo único do
  `evidence.md` ("SDKs publicados em 2026-11-26").

## Conformidade (pós-T4.1): respostas rápidas no painel (2026-11-26)
- **25 (geral, bloqueia a T2.2 nesse ponto).** O `conversations-ui` 0.17.0 traz `QuickRepliesPicker`/`QuickRepliesWorkspace`, mas ambos leem e gravam por uma
  porta do host (`listQuickReplies`, `createQuickReply`, `updateQuickReply`, `deleteQuickReply`, `uploadQuickReplyAttachment`) e o `meta-whatsapp-module` 0.11.0 não
  tem tabela, caso de uso nem rota de respostas rápidas. O armazenamento está só no `conversation-module` 0.4.x (`createQuickReply`, `reorderQuickReplies`), que é
  outro núcleo (conversas e mensagens próprias, "não são o mesmo módulo" no CATALOGO) e não entrega rotas. Ligar o picker exigiria tabela e rotas do próprio Reservada
  (backend que o SDK não oferece para sessões do `meta-whatsapp-module`); pedido geral ao SDK: respostas rápidas por empresa no `meta-whatsapp-module`
  (ou `conversation-module` exportando só esse recurso, com rotas via `module-http`). Item parado, sem código; T2.2 reaberta nesse ponto.
- **25 FECHADA (2026-11-26, `meta-whatsapp-module` 0.14.0 / `conversations-ui` 0.19.0, PR #20).** `createMetaWhatsAppQuickReplyRoutes` montado em `/v1/whatsapp`
  (`modules/whatsapp/quickRepliesHttp.ts`): leitura com `conversations:manage`, escrita com `bot:manage` (dono e gerente). Painel: picker na conversa
  (`createMetaWhatsAppQuickRepliesClient` espalhado no `conversationsSdkApi`) e Robô → Respostas rápidas (`QuickRepliesWorkspace`). Só texto (sem anexos).

### Lacuna do SDK vista em 2026-11-26 (FECHADA: `meta-whatsapp-module` 0.14.0, PR #22; `origin` + `seedVersion` + `flows.reseed`)
- Grafo sem origem/versão do seed: `FlowGraphData` só tem `version`. O produto não consegue atualizar grafos que o dono
  nunca editou quando o seed muda (hoje: apagar e recriar). Sugestão geral para o `meta-whatsapp-module`: `seedVersion`
  (ou `origin`) no grafo, preservado ao salvar, para o `ensure` do produto comparar.

## T4.2 — lacunas gerais registradas (2026-11-26)
- **26 (geral).** `meta-whatsapp-module`: falha de envio da resposta do robô não tem retentativa. O runner entrega o erro por `onFlowRunnerError` e a mensagem
  fica tratada; o contato espera sem resposta. O Reservada só consegue avisar a equipe (evento `bot.reply_failed` e conversa em "aguardando atendimento").
  Pedido: retentativa com limite e backoff do envio de saída (ou um estado de saída "não entregue" que a fila do host possa reenviar).
  **26 FECHADA (2026-11-26, `meta-whatsapp-module` 0.14.0, PR #23):** `sendRetry` (3 tentativas, 500 ms dobrando até 5 s; só falha de rede, timeout não repete) e `details.send` no `onFlowRunnerError`.
- **27 (geral).** `user-module`: `rememberMe` deve viver no refresh token (registro no servidor), não no prefixo `m~`/`s~` do valor do cookie, e a sessão precisa de um
  teto absoluto (hoje cada renovação por "lembrar de mim" renova o prazo inteiro). O parser do prefixo não é exportado e `buildRefreshTokenCookie` devolve a string de
  `Set-Cookie` já com `Secure`; o Reservada mantém a cópia local dos prefixos em `staff.routes.ts` até o SDK resolver.
  **27 PARCIAL (2026-11-26, `user-module` 0.5.0, PR #24):** `rememberMe` agora vive no refresh token e o Reservada usa `session.rememberMe` + `parseRefreshCookieValue` (sem prefixo próprio; cookie antigo vale como dica uma vez). **Teto absoluto NÃO ligado:** com `refreshToken.absoluteExpiresInSeconds` o `rotate` do SDK interpola um `Date` em `sql` cru e o postgres-js lança `ERR_INVALID_ARG_TYPE` (`/v1/auth/refresh` responde 500; reproduzido nos testes). Bug do SDK para corrigir (usar `.toISOString()`/parâmetro tipado) antes de ligar. O `buildRefreshTokenCookie` do SDK também não foi usado: ele devolve `Set-Cookie` com `Secure` fixo e o router do Reservada decide `Secure` pela `PUBLIC_BASE_URL` (mesmos atributos).
- **28 (geral).** `conversations-ui`: a paginação de mensagens manda só `before` (timestamp em ms). O Reservada já aceita `beforeId`; pedido ao UI: enviar o id
  da mensagem mais antiga da tela como cursor, para a ordem `(createdAt, id)` valer ponta a ponta.
  **28 FECHADA (2026-11-26, `conversations-ui` 0.19.0, PR #25):** o painel envia `beforeId` junto com `before` (ms); a rota passou a aceitar `before` em milissegundos além de ISO (antes responderia 400).

## Novidades: editor (publicado: content-ui 0.4.0, products-ui 0.5.0, conversations-ui 0.23.0)

SDK PR #33 (`feat/content-ui-editor`): content-ui minor (barra de formatação, emoji, imagem no corpo por upload, seletor de arquivo em pt-BR, `showFormattingToolbar`, `renderDateTimeInput`), products-ui minor (`renderTimeInput`), conversations-ui minor (`renderDateInput`).

Feito no app (commit `ec1f686`, depende da versão publicada): `apps/frontend-panel/src/ui/DateTimeInput.tsx` (SingleDatePicker + TimeInput 24h do painel) injetado em `NewsPage`:

```tsx
<ContentWorkspace newPostDefaults={...} renderDateTimeInput={(props) => <DateTimeInput {...props} />} />
```

Verificado localmente com o `dist` do PR sobreposto em `node_modules/.bun/@adatechnology+content-ui@0.1.0+*/…/content-ui/dist` (original em `dist.orig`; `node_modules` é ignorado pelo git). Ao publicar: subir a versão de `@adatechnology/content-ui` em `apps/frontend-panel/package.json` + lockfile, e apagar `dist.orig`.

Pendente do mesmo PR (mesmo padrão, após publicar products-ui / conversations-ui):
- `ProductForm renderTimeInput={({ id, label, value, onChange }) => <Field…><TimeInput aria-label={label} value={value} onChange={onChange} /></Field>}`
- `DocumentsWorkspace renderDateInput={({ label, value, onChange }) => <SingleDatePicker id={label} value={value} onChange={onChange} />}`

## Editor de foto (publicado: image-editor-ui 0.2.0, declarado no painel)

Pedido do dono (2026-11-26): "cadê o editar foto?". Pacote geral novo `@adatechnology/image-editor-ui` 0.1.0, em PR rascunho
no `adatechnology-packages` (#38, ramo `feat/image-editor-ui`). **Dependência pendente:** enquanto o PR não é mesclado e publicado
no npm, o `apps/frontend-panel/package.json` e o `bun.lock` **não** o declaram (declarar quebraria o `bun install` de quem clona).

Para ver o editor agora (cópia local, não versionada; `node_modules` é ignorado):

```bash
cd ~/Documents/personal/adatechnology-packages-wt/image-editor-ui/packages/frontend/image-editor-ui
pnpm install && pnpm build
mkdir -p ~/Documents/personal/reservada-wt/sdk-migration/apps/frontend-panel/node_modules/@adatechnology/image-editor-ui
cp -r dist package.json ~/Documents/personal/reservada-wt/sdk-migration/apps/frontend-panel/node_modules/@adatechnology/image-editor-ui/
# depois: make build (ou o vite do painel)
```

Ao publicar: `cd apps/frontend-panel && bun add @adatechnology/image-editor-ui@0.1.0` e commitar `package.json` + `bun.lock`.

O que entrou no Reservada:
- **API (migration 0015, aditiva):** tabela `media_versions` (`asset_id` = id estável da foto nas listas do site, `media_id` = bytes da versão em `product_images`,
  `is_original`, `is_current`, `alt_text`, `focal_x/y`, `edit` jsonb). Foto sem linhas = nunca editada (sem backfill). A original nunca é alterada.
  Rotas: `POST /v1/settings/photos/:kind/:id/versions` (multipart `file` + `edit`, valida o JSON no zod), `POST .../:id/revert`; `GET /v1/settings/photos`
  devolve `originalUrl`, `altText`, `focalPoint`, `versionCount`, `isEdited`, `edit`. Remover a foto apaga original e versões.
  `GET /v1/public/:slug/site` ganha `photoDetails` (`{altText, focalPoint}` em paralelo a `photos`). Testes: `mediaVersions.test.ts`.
- **Painel:** `ui/PhotoEditorDialog.tsx` (+ `photoEditor.css`, paleta do painel), ligado a: fotos do site (gancho `onEdit` do `ImageGalleryManager`), marca
  (`BrandUploader`, miniatura clicável; sem versões: o envio substitui a imagem), "Minha foto" (`OwnAvatar`) e Usuários (`onEditAvatar` do `TeamWorkspace`, user-ui #34).
- **Site:** `focalPositionStyle` aplica `object-position` na abertura (`HeroSection`, `PageHero`) e na galeria, e o texto alternativo da galeria.

Lacunas: avatar e marca não têm versões (só a foto atual); `products-ui` não expõe gancho para editar a foto do produto (pedir `onEditImage` ao SDK);
a miniatura da galeria ainda não abre o editor ao clicar (só o botão "Editar"; ajuste de uma linha no `GalleryCard`, arquivo do `ImageGalleryManager`).

## Lista de produtos em tabela (2026-11-26)

Pedido do dono: "em produtos falta paginação, lista zebrada com colunas e filtros". Entregue no SDK (draft PR no `adatechnology-packages`, ramo `feat/products-list-table`, base `origin/main`) como opt-in:
`<ProductsWorkspace listing={...} />` (products-ui) + `GET /products` com `catalogIds`, `sectionIds`, `priceOnRequest`, `sortBy`, `sortDirection` e `sectionName` (catalog-module/contracts).
No painel: `CatalogPage` liga `listing` com `SelectMenu`/`MultiSelectMenu` (`renderSelect`/`renderMultiSelect`), estado na URL (`parseProductsListQuery`/`serializeProductsListQuery`) e aviso único por lote (`updateProducts`/`deleteProducts`).
Encaixe de exportação pronto (`renderExport`), ainda sem ligar: falta a área `products` em `exports/exportRoutes.ts` (`listPath: '/v1/products'`) — é do agente do `ExportMenu`.

**Bump feito em 2026-11-26** (versões publicadas): `@adatechnology/products-ui` 0.3.1 → **0.4.0**, `@adatechnology/catalog-module` 0.3.0 → **0.4.0**, `@adatechnology/catalog-contracts` 0.2.0 → **0.3.0**
(minor de cada um pelo changeset; confirmar com `npm view`). Sobreposições locais removidas; `CatalogPage.tsx` usa exports da versão publicada. Lacuna: `ProductsWorkspace` não repassa `renderTimeInput` ao `ProductForm`, e `DocumentsWorkspace renderDateInput` não é usado (`dateFilter={false}`, o período é o `PeriodFilter` do painel).
