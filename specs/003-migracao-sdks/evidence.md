# Evidência — spec 003

## Passo 0 — merge feat/logo-staging

- Merge: `83b9fa3` (`git merge --no-ff feat/logo-staging`, commits 6eac812..74993fb).
- Conflito único: `apps/api/src/main.ts`. Os dois lados mexeram nas linhas do `createApplication` e no import de `@/config/environment`.
  Resolução: ficou o lado da feat/sdk-migration (`createApplication` com `userModule: await createStaffUserModule(...)` + `application.initialize()`)
  e entrou do lado da feat/logo-staging o `isProduction: resolveAppEnvironment(environment) === 'production'` no `createStaticHandler`.
  Import final: `{ environment, resolveAppEnvironment }` (`createSender`/`WHATSAPP_MODE` não existem mais nesta branch).
- Gates:
  - `make typecheck`: api, frontend-panel e frontend-site com código 0.
  - `make test ENV=test DATABASE_URL=...reservada_sdk_test`: 41/41. (Uma primeira rodada sem `ENV=test` deu 23 falhas
    `404 Rota não encontrada`: o Makefile exporta o `env.dev`, que vence o `--env-file` do `env.test`. Não era regressão.)
    **Gate de teste desta spec:** `make test ENV=test DATABASE_URL=postgres://…/reservada_sdk_test`.
  - Logo nas telas: a feat/logo-staging só troca o **favicon** (`favicon-staging.svg` fora de produção). O
    `logo-cliente-staging.svg` existe só em o protótipo; painel e site seguem com `logo-cliente.svg`.
  - `make build`: painel e site compilam.
- Logo/favicon: a API na 4120 foi reiniciada (rodava código anterior ao merge). Por HTTP:
  `/painel/favicon.svg` e `/reservas/favicon.svg` respondem 200 com 48193 bytes (o favicon de homologação; o de produção tem 47877);
  `/painel/` e `/reservas/` 200. O selo é escolhido no servidor (`staticFiles.ts`): fora de produção (`resolveAppEnvironment` != `production`,
  ou seja `APP_ENV`/`NODE_ENV`), o pedido de `favicon.svg` serve `favicon-staging.svg`. Em dev local o selo aparece, só produção serve o favicon normal.
- Lacuna: `logo-cliente-staging.svg` existe só em o protótipo (prévia de documentos); as telas do painel e do site continuam com
  `logo-cliente.svg` (200, sem selo; `logo-cliente-staging.svg` dá 404 nos dois). Só o favicon da aba carrega o selo.

## T2b.1 — versões dos SDKs

- api: `meta-whatsapp-contracts` 0.8.0→0.9.0, `meta-whatsapp-module` 0.10.0→0.11.0, `module-http` 0.1.1→0.2.0,
  `notification-module` 0.5.0→0.6.0, `user-contracts`/`user-module` 0.3.0→0.4.0, `catalog-module` 0.2.0→0.3.0.
- painel: `conversations-ui` 0.16.0→0.17.0, `meta-whatsapp-contracts` 0.8.0→0.9.0, `notification-ui` 0.7.2→0.7.3,
  `products-ui` 0.2.0→0.3.0, `user-ui` 0.3.0→0.4.0. Site sem SDK.
- `make typecheck` verde; testes 39/41. As 2 falhas são a negação de escopo do `module-http` 0.2.0, resolvidas na T2b.2
  no commit seguinte. Executado com haiku.

## T2b.2 — escopos de admin

- `apps/api/src/modules/catalog/catalogHttp.ts`: `createCatalogRoutes({ module, scopes: { read: ['admin'], write: ['admin'] } })`;
  comentário "module-http does not check the scope list" trocado por um que diz o que a identidade faz.
- `apps/api/src/modules/notification/notificationModule.ts`: `createNotificationRoutes({ module, scopes: { admin: ['admin'] } })`.
- Tipos lidos (`module-http` 0.2.0 `isScopeSatisfied`, `CatalogRouteScopes`, `NotificationRouteScopes`): a rota exige que algum
  escopo de `requiredScopes` esteja em `auth.scopes`. O `authResolver` do Reservada já só devolve identidade (com `scopes: ['admin']`)
  a quem tem `catalog:manage` (catálogo) ou `bot:manage` (modelos); a recepção recebe `undefined` → 401. Nenhuma permissão nova.
- Teste novo (`apps/api/src/test/api.test.ts`): "front desk gets no identity on the catalog and message-template routes; the owner gets 200"
  — recepção 401/403 e dono 200 em `/v1/catalogs`, `/v1/products`, `/v1/notification-template-definitions`; recepção 401/403 no
  `POST /v1/notification-templates`.
- Gates: `make typecheck` verde (api, painel, site, código 0); `make test ENV=test DATABASE_URL=…/reservada_sdk_test`: 42 pass, 0 fail
  (as 2 falhas da T2b.1, api.test.ts A2.1/A7 e botFlows A5.1, voltaram a passar).
- HTTP na 4120 (API reiniciada, banco reservada_sdk): dono 200 em `/v1/catalogs`, `/v1/products`, `/v1/notification-template-definitions`,
  `/v1/notification-templates`; sem token 401 nas quatro; usuário `front_desk` criado pelo dono (`recep-t2b2@teste.local`, só no banco de dev
  reservada_sdk) recebe 401 em `/v1/catalogs`, `/v1/products`, `/v1/notification-template-definitions`. Sem screenshot.

## T2b.3 — adotar o que veio nos SDKs (#15/#17)

Adotado:
- **a) Horário do pedido antecipado:** `questionType: 'time'` no nó `time` + `validateAnswer` (`createOrderTimeValidator` em `orderActions.ts`)
  que recusa hora sem prato servido no dia. Removidos `check_order_time`, 4 nós do grafo e `parseTimeOfDay`. O grafo `order` do tenant em
  `meta_whatsapp.flow_graphs` do `reservada_sdk` foi apagado para o seed recriar (dado de dev). Diferença de comportamento: "12" solto é recusado.
- **b) Textos por empresa:** resolvedores do runner (`BotTextRenderer.bodyOf`) para fallback, `invalid_date`, `past_date`, `invalid_number`,
  `unsupported_message` e handoff dentro/fora do horário. `invalid_date`, `past_date`, `unsupported_message` entraram em Robô → Textos (46 modelos;
  `ensureTemplateDefinitions` cria os que faltam, sem migration). **Não deu:** `menu_button` (o `listButtonLabel` do nó não é interpolado nem
  resolvido) — lacuna 16, segue texto do código.
- **c) Produtos:** `createCatalogModuleProductsApi` (`/v1`, `authorizedFetch` com renovação de sessão); `catalogName`/`productCount` já vêm do módulo.
  Foto segue na rota própria (`/v1/catalog/images`). O botão de importação por planilha do SDK passa a funcionar (antes dava 501).
- **d) Contato de teste:** só o `simulator` do `ConversationsWorkspace` (`transports.whatsapp` + `createTestContact`, `simulatorTransport.ts`), ponte
  `/v1/simulator/inbound` só fora de produção e só números `0…` (contato real recebe erro claro). Nada próprio de tela: removidos o botão
  "Nova conversa de teste", `ConversationSimulator.tsx`, `testContact.ts`, `.simulator-note`. Corrigida a grade do CSS do painel, que forçava 2
  colunas e jogava o simulador abaixo da lista; agora o simulador abre ao lado da conversa (3 colunas do SDK).
- **e) Redefinir senha:** `PUT /v1/staff/:id/password` (`staff:manage` = dono; `setUserPassword` do módulo, que derruba as sessões; auditoria
  `staff.password_reset`). **Parcial no SDK:** o `user-ui` 0.4.0 só tem `sendPasswordReset` (e-mail), sem campo de senha — lacuna 17. Uso o botão da
  linha ("Redefinir senha") com `NewPasswordDialog` próprio. Último dono: regra de papel/status intocada.
- Lacunas fechadas/abertas: ver "T2b.3 feita" em `design-fase1.md` (6, 7, 11, 12, 15 fechadas; 13 parcial; 16 e 17 novas).

Testes (novos): `botFlows.test.ts` A2.4 (hora "12h30" vira 12:30; "12" e "08h" recusados; hora sem prato recusada em A2.2), A5.4 (textos editados de
data inválida, data passada, localização/sem texto e handoff por "atendente" chegam ao robô; restaurar volta o padrão); `api.test.ts` (dono redefine:
204, login antigo 401/novo 200, auditoria; recepção 403; senha curta 400; id inexistente 404).
Gates: `make typecheck` verde (api, painel, site); `make test ENV=test DATABASE_URL=…/reservada_sdk_test`: 45 pass, 0 fail.

Conferência por texto (Playwright headless, sem screenshot, API reiniciada na 4120 sobre `reservada_sdk`): Robô → Textos lista Data inválida, Data
no passado, Mensagem sem texto, Atendente (no horário) (e não Botão do menu); Usuários mostra "Redefinir senha" e abre o diálogo; Conversas mostra
"Novo contato de teste" (sem "Nova conversa de teste"); ao enviar "oi" o robô responde e o contato aparece como "Contato de teste"; geometria via JS: lista
(x320), conversa (x590) e simulador (x992) lado a lado, mesma altura, nenhum `dialog` aberto; cardápio pagina ("Página 1 de 2", Próxima); rodapé da Ada
presente em Robô, Usuários, Conversas e Cardápio; só dois 401 de `/auth/refresh` antes do login, nenhum erro de página.

## T2b.4 — Lembrar de mim no login do painel
O diff do design assumia as rotas do SDK (`createUserRoutes`), mas o Reservada tem rotas próprias de login/refresh/logout em
`apps/api/src/modules/staff/staff.routes.ts`; por isso o cookie e a escolha são tratados ali, com o formato real do SDK (`m~`/`s~` + `Max-Age`).
- API: `staffUserModule.ts` com `rememberExpiresInSeconds` 30 dias e `sessionExpiresInSeconds` 12 h. `/v1/auth/login` aceita `rememberMe` e o repassa a
  `authenticateLocal`; o cookie leva o prefixo `m~` (lembrado, com `Max-Age`), `s~` (sem marcar, sem `Max-Age` = cookie de sessão) ou nada (campo ausente: padrão
  do SDK, `Max-Age` padrão). `/v1/auth/refresh` lê o prefixo e mantém a escolha na rotação; `/v1/auth/logout` ignora o prefixo. `CookieInstruction.maxAgeSeconds`
  passou a opcional (`cookies.ts` omite `Max-Age`).
- Painel: `authApi.login`, `AuthContext.signIn`, `panelUserApi` e `LoginPage` (`showRememberMe`) levam `rememberMe`.
- Teste novo `refresh cookie follows the remember-me choice at login`: true → `=m~` + `Max-Age=2592000`; false → `=s~` sem `Max-Age`; sem campo → sem prefixo
  e com `Max-Age`; refresh de cookie lembrado devolve `=m~`.
- Gates: `make typecheck` verde; `make test` (reservada_sdk_test) 46 pass, 0 fail.
- Navegador (Playwright headless, sem screenshot, 4120): caixa "Lembrar de mim" e rodapé da Ada no login; login do dono marcado gera cookie
  `reservada_staff_refresh` persistente (expira em ~30 dias, valor `m~…`); recarregar mantém `/painel/conversas`; erros de console: só 401 de `/auth/refresh`
  antes do login (sem cookie), nenhum erro de página.

## T2b.5 — Blog "Novidades" (content-module, content-contracts e content-ui 0.1.0, exatos)
- API: `modules/content/contentModule.ts` (módulo com `adminScopes: ['admin']`, `feed` com `postPathTemplate: '/reservas/novidades/{slug}'`,
  capa na loja `product_images` pela porta `ContentImageStoragePort`; router em `/v1/content` com `publicCompanyResolver` do tenant padrão e
  identidade admin só com a permissão nova `content:manage`: dono e gerente, não a recepção). `runContentMigrations` no `migrate.ts` (schema
  `content`, aditivo). `combineModuleHttp` ganhou o router. `GET /reservas/sitemap.xml` (`sitemap.ts`) junta as páginas do site com os posts
  do módulo. Seed `seedSampleNewsPost`: post de exemplo em rascunho, idempotente por slug.
- Painel: item "Novidades" (`/painel/novidades`, `content:manage`) com `ContentWorkspace`; rodapé da Ada vem do layout.
- Site: `/reservas/novidades` e `/reservas/novidades/:slug` (`PostListPage`/`PostPage`, tema nas cores do site em `styles/news.css`), `buildPostMeta`
  no `<head>`, "Novidades" no topo e no rodapé; botões das redes do cadastro e rodapé da Ada vêm do layout do site.
- Lacunas (18 a 21) em `design-fase1.md` § "T2b.5 feita": todas menores e contornadas.
- Testes novos (`content.test.ts`, 5): rascunho não aparece no público e some de novo ao despublicar; post de outro tenant 404 no público e no admin;
  recepção 401/403 e dono/gerente 200; capa vai para a loja do catálogo e é servida; sitemap só com publicados e seed idempotente em rascunho.
- Gates: `make typecheck` verde (api, painel, site); `make test ENV=test DATABASE_URL=…/reservada_sdk_test`: 51 pass, 0 fail.
- Navegador (Playwright headless, sem screenshot, 4120 sobre `reservada_sdk`): painel do dono lista Novidades (com o rascunho do seed) e abre o
  editor; criado post com capa enviada (URL da loja do catálogo) e salvo como rascunho; `/reservas/novidades` mostra "Nenhum post publicado"
  (rascunho fora); depois de "Publicar agora" a lista traz o post e não o rascunho do seed; link "Novidades" no topo e no rodapé; faixa de redes
  (Instagram, WhatsApp) e rodapé da Ada presentes; o post abre com título, `description`, `canonical`, `og:title`, `og:image` e `og:type=article` no
  `<head>`, botões WhatsApp/Facebook/X/LinkedIn/Copiar link, capa carregada; sitemap inclui o post e não o rascunho; slug inexistente mostra
  "Post não encontrado". Console: só 401 de `/auth/refresh` antes do login e de `/guests/me` (visitante sem conta, já existia) e o 404 esperado do slug inexistente.
  Post de teste despublicado e arquivado depois.


## T2b.6 — Diferenças do site em relação ao protótipo (feito exceto os 2 NEEDS CLARIFICATION)
- Título da Casa: vinha do dado (seed `clientePiloto.seed.ts`, um título de exemplo), não do componente. A constante virou
  `HOUSE_PACKAGE_NAME` (tenant novo já nasce certo). Para tenant existente, `seedPrototypeLodging` chama `applyPrototypeCardDetails`:
  renomeia só se ainda existir o título antigo e o novo estiver livre. Idempotente e aditivo; preço, nota e fotos não mudam.
- Etiquetas de comodidades: `attributes.amenities` (texto separado por vírgula) entra em `PackageInput`/`PackageView`, na vitrine pública
  (`/v1/public/:slug/showcase` ganhou o campo `amenities`) e vira `pills` (ícone check) no card e itens de "O que tem" no detalhe (`buildOffers.ts`).
  products-ui 0.3.0 EDITA `attributes` (editor chave/valor, campo `PRODUCT_OPTIONAL_FIELD.ATTRIBUTES` já ligado no `CatalogPage`): o dono edita a
  chave `amenities` no painel, sem código novo. Seed dos 5 chalés (destaque do protótipo + Chuveiro, Frigobar, Ar ou ventilador), preenchido só
  quando vazio: edição do painel nunca é sobrescrita. Novo `PackagesService.update` (mescla os atributos conhecidos).
- Área do hóspede (`AccountTabs.tsx`, `AccountBookings.tsx`): contagem de dias (`lib/stayCountdown.ts`, relógio de America/Sao_Paulo: "É hoje",
  "Falta 1 dia: é amanhã", "Faltam N dias", "Estadia em andamento"; passada não mostra); "Adicionar à agenda" gera `.ics` no cliente
  (`lib/stayCalendar.ts` + `downloadStayIcs.ts`; dias inteiros cobrindo o check-out; só código, pacote e nº de pessoas, sem nome, telefone ou e-mail;
  alarme de 1 dia antes); "Como chegar" (só em reserva confirmada) abre rota no Google Maps para `SITE_COORDINATES`; abas Reservas e Perfil (somente
  leitura) com teclas de seta.
- Lacunas registradas: (1) o cadastro do tenant NÃO tem endereço nem coordenadas; "Como chegar" usa `SITE_COORDINATES` (centro da cidade do cliente, constante
  do site, a mesma do widget de distância) até o dono mandar o ponto exato, e então vale um campo no cadastro; (2) abas Lembretes e Conversas do
  protótipo ficaram de fora: pedem serviço de lembretes/chat da área do hóspede que o Pacote A não tem (a aba Perfil é só leitura, sem
  preferências nem assinatura de calendário); (3) "Adicionar à agenda" só baixa o `.ics`, sem o atalho do Google Agenda do protótipo; (4) comodidades
  usam um ícone único (check) por etiqueta, o protótipo tinha um ícone por comodidade; (5) a Casa não recebeu etiquetas (o pedido era dos chalés).
- FICOU DE FORA por [NEEDS CLARIFICATION] (aguardam o Anderson): (a) nomes dos eventos (mantidos os atuais do estabelecimento); (b) botões "Pagar" e "Cancelar" da
  área do hóspede (fora do escopo do Pacote A): não foram criados, nem como placeholder.
- Testes novos: `stayAgenda.test.ts` (countdown hoje/amanhã/em dias/passado/em andamento/data inválida, virada de dia UTC x São Paulo; `.ics`: estrutura,
  CRLF, DTEND, escape, linhas <= 75 bytes, sem PII) e `packageCardDetails.test.ts` (título da casa no tenant novo; seed renomeia o título antigo,
  preenche etiquetas vazias, preserva edição e roda 2x sem duplicar; vitrine traz `amenities`). Teste existente da vitrine ganhou a chave `amenities`.
- Gates: `make typecheck` verde (api, painel, site); `make test ENV=test DATABASE_URL=…/reservada_sdk_test`: 62 pass, 0 fail.
- Navegador (Playwright headless, sem screenshot, 4120 sobre `reservada_sdk`, seed rodado antes): `/reservas/produtos` mostra o título da casa (sem o
  título antigo) e as etiquetas (Acessível, Banheira, Chuveiro, Frigobar...); hóspede de teste criado pelo fluxo existente (cadastro + pré-reserva
  casa +9 dias) entra em `/reservas/conta`: abas Reservas e Perfil (Perfil mostra os dados do próprio hóspede, somente leitura), "Faltam 9 dias",
  `.ics` baixado `RES-….ics` com BEGIN/END:VCALENDAR, DTSTART/DTEND de dia inteiro e sem PII; pendente mostra só "Adicionar à agenda"; depois de
  confirmar no painel aparece "Como chegar" com `maps/dir/?api=1&destination=-10,-50`; rodapé "Plataforma Reservada — uma solução Ada
  Technology". Console: só 401 de `/guests/me` antes do login (já existia).

### T2b.6 — decisões do Anderson (2026-11-25)
- Nomes dos eventos: mantidos os do estabelecimento.
- Botões "Pagar" e "Cancelar" da área do hóspede: não aparecem (fora do Pacote A). Implementação de 48b472f já segue isso.


## T3.1 — Pedidos de reserva e pedidos antecipados sobre o catalog-module
- Auditoria: nenhuma leitura restante de tabela ou serviço próprio de pacotes/cardápio. As tabelas antigas não existem mais no schema
  (`apps/api/src/infra/database/schema`: só `product_images`, `advance_orders`, `advance_order_items`, com `package_id`/`menu_item_id` apontando para
  produtos do catálogo, sem FK entre schemas). `PackagesService` e `MenuItemsService` são fachadas finas sobre `catalog-module` (`createProduct`,
  `updateProduct`, listagem por catálogo/seção); `ReservationsService.resolvePackageName` e `AdvanceOrdersService.create` leem `products` do
  `catalog-module`. `/v1/packages` lista pelo `PackagesService` (catálogo). Nenhum código de produção mudou na T3.1.
- Testes novos (`apps/api/src/test/reservationRequests.test.ts`, 5): pedido do site e do painel com pacote do catálogo guardam id e nome do pacote;
  pacote inexistente é recusado (400) no site e no painel; confirmar, recusar e cancelar no painel e enviar a resposta sugerida chega ao Graph falso
  (1 texto, para o telefone do hóspede, corpo igual à sugestão); sem mensagem do hóspede nas últimas 24 h a resposta dá 409 e nada é enviado; pedido
  antecipado com prato do catálogo grava id, nome e preço do catálogo e prato desconhecido é recusado. O canal WhatsApp com pacote do catálogo já era
  coberto por `botFlows.test.ts` (A4.1) e o pedido antecipado pelo robô por A2.2/A2.3.
- Gates: `make typecheck` verde (api, painel, site); `make test ENV=test DATABASE_URL=…/reservada_sdk_test`: 67 pass, 0 fail.
- Navegador (Playwright headless, sem screenshot, 4120 sobre `reservada_sdk`): pedido enviado pelo formulário do site (Reservar, dados, privacidade)
  mostra o código `RES-…` e aparece no painel como Site / Pré-reserva; pedido feito no Simulador da tela dividida de Conversas (Pedido de
  reserva, Hospedagem, um quarto do catálogo, datas, pessoas, nome, sem observação, Enviar pedido) aparece no painel como WhatsApp / Pré-reserva
  com valor R$ <valor>; Confirmar na reserva muda para Confirmada, "Responder pelo WhatsApp" traz o texto sugerido (modelo) e "Enviar" grava a
  mensagem no histórico da conversa do simulador. Rodapé da Ada presente. Console: só 401 de `/auth/refresh` antes do login e de `/guests/me`
  (visitante sem conta, já existia).


## T3.2 — Área do hóspede: decisão MANTER a atual (motivos em `plan.md` "Decisão T3.2")
- Leitura do `user-module` 0.4.0 (README, `user-contracts`, `dist`): `audience`, `lockout` e `signUp` existem e são seguros, mas o módulo não tem
  telefone/atributos por usuário e entrega JWT + refresh em vez de cookie opaco; migrar mudaria o contrato do site e pediria migration destrutiva
  (`guest_accounts`, FK de `reservations`). Nenhum código de produção mudou.
- Testes novos (`apps/api/src/test/guestAudience.test.ts`, 4): cookies de equipe (`reservada_staff_refresh`, `/v1/auth`) e de hóspede
  (`reservada_guest`, `/v1/public`) com nomes e caminhos distintos e ambos `HttpOnly`; sessão de hóspede (inclusive com o e-mail do dono) não abre
  rota de equipe (`/v1/reservations`, `/v1/staff`, `/v1/conversations`, `/v1/audit`: 401), nem serve de refresh da equipe, e a senha do hóspede não
  loga como equipe; token e cookie da equipe não abrem `/guests/me` nem `/guests/me/reservations`, enquanto o hóspede lê a própria sessão; cinco
  senhas erradas bloqueiam a conta do hóspede e a senha certa depois não abre sessão.
- Gates: `make typecheck` verde (api, painel, site); `make test ENV=test DATABASE_URL=…/reservada_sdk_test`: 71 pass, 0 fail.
- Navegador (Playwright headless, sem screenshot, 4120 sobre `reservada_sdk`): hóspede criado, entra em `/reservas/conta` (abas Reservas e Perfil, Perfil
  mostra o e-mail), sai e volta ao formulário de login; rodapé "uma solução Ada Technology". Console: só 401 de `/guests/me` antes do login (já existia).


## T3.3 — Site sem mudança de comportamento
- Conferência contra o `main` (`git diff main -- apps/frontend-site`): sem nenhuma diferença em `lib/tracking.ts` (Pixel e Google, só com consentimento),
  `embed/aviso.ts` e `vite.aviso.config.ts` (`/aviso.js`), `lib/announcementDismissal.ts`, `AnnouncementModal.tsx`, `CookieBanner.tsx`,
  `useCookieConsent.ts`, `SocialLinks.tsx`, `lib/socialLinks.ts`, `lib/safeUrl.ts`, `lib/reservationValidation.ts`, `SiteContext.tsx`. Diferenças só
  aditivas: `fetchShowcase` e tipos da vitrine, `useReservationForm(initial)` (valores iniciais do diálogo de pré-reserva), estilos da vitrine,
  favicon por ambiente e dependências do blog. As peças antigas (`SiteLayout`, `ReservationForm`) viraram `ShowcaseLayout` + `SiteOverlays` (aviso,
  banner de cookies, carregamento dos rastreadores) + `PreReservationDialog` (que usa o mesmo `useReservationForm`, com `trackLead` no envio) e a
  faixa de redes/compartilhar continua no layout. Nenhuma regressão encontrada; nenhum código de produção mudou.
- Testes novos (`apps/api/src/test/siteBehavior.test.ts`, 6): `/aviso.js` servido como JavaScript, cross-origin, sem CSP do site; dados públicos
  `/v1/public/:slug/site` trazem redes, Pixel, tag Google e aviso aberto (CORS e cache de 60 s); aviso desligado, futuro e encerrado não chegam ao
  público; Pixel/Google/links/botão do aviso inválidos (`javascript:`, script) dão 400 e o salvo permanece; pedido de evento sem saída entra como
  pendente com telefone normalizado; data passada e e-mail ausente dão 400 sem gravar.
- Gates: `make typecheck` verde (api, painel, site); `make test ENV=test DATABASE_URL=…/reservada_sdk_test`: 77 pass, 0 fail.
- Navegador (Playwright headless, sem screenshot, 4120 sobre `reservada_sdk`; Pixel `1234567890123`, Google `G-ABCD1234` e Facebook configurados
  temporariamente pelo painel/API e restaurados depois, com os domínios de rastreio interceptados): `/reservas/` mostra o aviso do site e o
  banner de cookies; nenhum rastreador antes do consentimento e 2 scripts (Meta e Google) depois de aceitar; botão do aviso fecha e, depois de
  recarregar, o aviso não volta; faixa de redes traz Instagram, Facebook e WhatsApp do cadastro mais compartilhar; `/aviso.js` responde 200; CTA
  Reservar presente (formulário do site já provado na T3.1); rodapé "uma solução Ada Technology". Console: só 401 de `/guests/me` (visitante sem
  conta, já existia).


## T4.1 — Regressão da spec 002 e e2e no navegador

### Regressão: cenários do `main` -> suíte atual
O `main` tem 2 arquivos de teste: `apps/api/src/test/api.test.ts` (17 testes) e `apps/api/src/modules/bot/engine/conversationEngine.test.ts` (11).
Suíte atual: `apps/api/src/test/*.test.ts` (10 arquivos; `api.test.ts` = `A`, `botFlows.test.ts` = `B`, `reservationRequests.test.ts` = `R`,
`siteBehavior.test.ts` = `S`, `guestAudience.test.ts` = `G`, `panelOperations.test.ts` = `P`).

| Critério / cenário do `main` | Teste atual (arquivo: nome) |
|---|---|
| A1.6 GET devolve o desafio só com o verify token certo | A: `A1.6 webhook security > GET answers the challenge…` |
| A1.6 POST sem assinatura válida é recusado e nada é gravado | A: `…POST without a valid signature is rejected…` |
| A1.1/A1.7/A1.8 boas-vindas + menu, id repetido processado uma vez, log sem telefone/texto | A: `A1.1 A1.7 A1.8 inbound processing > first message is answered…` (agora também confere o log) |
| A1.3 FAQ vem da base semeada | A: `A1.3 FAQ answer comes from the seeded knowledge base` |
| A5.2 assumir silencia o robô, resposta da equipe sai, devolver traz o menu, auditoria | A: `A5.2 handoff in the panel > takeover silences…` |
| A5.1 cinco senhas erradas bloqueiam | A: `five wrong passwords lock the account` |
| A5.3 recepção não gerencia usuários nem cardápio, lista reservas | A: `front desk cannot manage users…` |
| A5.3 último dono não se desativa | A: `the last owner cannot be deactivated` |
| A4.2 pedido do site exige consentimento e entra pendente | A: `A4.2 site request needs the privacy consent…` |
| A4.5 hóspede só vê as próprias reservas | A: `A4.5 a guest only sees the reservations…` (+ G: sessão do hóspede separada da equipe) |
| A4.3 mudança de status auditada | A: `A4.3 status change is audited` |
| Regressões de segurança (PATCH parcial, refresh reutilizado, outbox, número estrangeiro) | A: `security review regressions` (4 testes; o do outbox virou "reply that fails after the turn was claimed is not resent" porque a fila é do SDK) |
| A2.1 upload de foto recusa o que não é imagem | A: `photo upload rejects files that are not images and serves…` |
| A7 aviso só dentro do período | A: `the public site shows the announcement only inside its period` (+ S: desligado/futuro/encerrado) |
| Toda rota está no OpenAPI | A: `every route is in the OpenAPI document` |
| A1.1 primeiro contato: saudação pelo nome e menu em lista | B: `A1.1 first message greets by first name…` |
| A1.3 FAQ por palavra-chave sem acento/caixa | B: `A1.3 free text answered from the FAQ by keyword…` (+ lista de FAQ) |
| A1.3 texto desconhecido 2x reapresenta o menu; 3ª chama a equipe | B: `A1.3 unknown text twice…` |
| A1.4 pedir pessoa dentro do horário vai para a fila | B: `A1.4 asking for a person inside business hours…` |
| A1.4 fora do horário avisa o horário e **registra o retorno** | B: `A1.4 out of hours tells the business hours and records the callback request` — **adaptado nesta task**: confere o texto "Deixei seu pedido anotado" e `handoffWithinBusinessHours: false` no contexto (substitui o `handoffReason: 'requested:out_of_hours'` do motor antigo, que agora é do SDK) |
| A1.4 robô calado em espera/humano, "menu" volta | B: `A1.4 the bot stays silent while waiting…` |
| A1.1 saudação dentro de pacotes reapresenta o menu | B: `A1.1 a greeting while browsing packages…` |
| A1.5 "voltar" no meio do fluxo volta ao menu | B: `A1.5 "voltar" in the middle of a flow…` |
| A3.2 pacotes com preço, "sob consulta" e botão reservar | B: `A3.2 packages show price or the quote-only label…` |
| A4.1 coleta e cria pré-reserva (datas inválidas/passadas recusadas; evento sem saída) | B: `A4.1 lodging from a package…` e `A4.1 event from the menu…` |
| A2.2/A2.3 só pratos servidos no dia, pedido gravado | B: `A2.2 and A2.3 only dishes served…` (+ `A2.4 the time is a time question`, `A2.2 a wrong time three times calls the team`) |
| Cenários só da suíte nova (sem par no `main`) | B: textos editados (A5.1/A5.4), A5.2 permissão do editor, A5.3 sugestão de resposta; R: catálogo, janela de 24 h, pedido com prato do catálogo; S: site/Pixel/formulário; G: hóspede isolado; `staticFiles`, `stayAgenda`, `content`, `packageCardDetails` |

Critérios da spec 002 que o `main` nunca testava por nome e agora têm teste (P = `panelOperations.test.ts`, 3 testes novos):

| Critério | Teste novo |
|---|---|
| A2.4 lista de pedidos filtra por status; equipe marca `confirmed`/`delivered`/`cancelled`; auditoria; status inválido 400; pedido inexistente 404 | P: `A2.4 advance orders in the panel > the list filters by status…` |
| A5.5 horário por dia da semana: ler, salvar, dia repetido e faixa invertida 400, sem token 401 | P: `A5.5 business hours > the owner reads and saves…` |
| A5.7 simulador só fora de produção: com `WHATSAPP_MODE=meta` as rotas respondem 404 e nada sai | P: `A5.7 simulator only outside production > …` (o simulador ligado é provado no e2e abaixo) |

Removidos: nenhum cenário do `main` foi removido sem par. Mudanças de forma: o motor de estados puro (`conversationEngine.test.ts`) deixou de existir
(o fluxo é grafo do SDK) e seus 11 cenários passaram a `botFlows.test.ts` pelo webhook assinado.
Critérios fora do alcance de teste de API, cobertos no e2e ou por revisão: A5.6 (375 px; conferido nas tasks do painel), A6.3 (Pixel/Google só após
aceite: T3.3, navegador), A7.2 (pop-up fecha por Esc: e2e `c`).

### E2E no navegador
Script: `scripts/e2e/spec003Regression.mjs` (Playwright headless; `make e2e`; instruções em `scripts/e2e/README.md`). API reiniciada na 4120 sobre
`reservada_sdk` depois de `make build`. Resultado da última execução: **23/23 verificações ok**, console sem erro novo, log do servidor sem telefone,
e-mail nem texto de mensagem.

| Passo | Resultado |
|---|---|
| a) painel (dono), Conversas, "Novo contato de teste" em tela dividida; Pedido de reserva > Hospedagem > um quarto > 20/03/2027 a 22/03/2027 > 3 pessoas > nome > sem observação | OK: resumo com pacote, datas, 3 pessoas e R$ <valor>; "foi anotado" com o código `RES-xxxxx` no chat |
| b) Reservas: pedido em Pré-reserva, canal WhatsApp; Confirmar; "Responder pelo WhatsApp" (texto sugerido cita o código e "confirmada"); Enviar; Ver conversa | OK: a mensagem de confirmação aparece na conversa |
| c) site `/reservas/conta`: cadastro (nome, e-mail, WhatsApp, senha) e entrada; lista vazia; `/reservas/produtos`: aviso do site fecha com Esc, recusa cookies, Reservar logado (datas, pessoas, aceite LGPD); painel mostra canal Site e confirma; recarrega a conta | OK: reserva Confirmada, "Faltam 136 dias", "Adicionar à agenda" baixa `RES-xxxxx.ics` (VCALENDAR com o código, sem nome nem e-mail), "Como chegar" abre a rota do Google Maps em nova aba (`target=_blank`) |
| d) rodapé da Ada em: login do painel, Conversas, Reservas, login da área do hóspede, reservas do hóspede, landing do site | OK (6 telas). Console: só os 401 conhecidos de `/auth/refresh` e `/guests/me` antes do login |

Achados (sem bug de código):
- O pedido feito **pelo WhatsApp** não aparece na área do hóspede, mesmo com o mesmo telefone: pela A4.5 só a reserva feita logado fica ligada à conta
  (`reservations.guest_account_id`). O roteiro faz a pré-reserva pelo site, já logado, e confirma pelo painel (autorizado pela tarefa). Se o Anderson
  quiser vincular por telefone/e-mail, é decisão de produto nova (spec), não regressão.
- No site, o banner de cookies cobre o botão de envio do diálogo de pré-reserva em 1200x900 até o visitante aceitar ou recusar (o roteiro recusa
  antes). Não bloqueia o uso real (o botão do banner está à vista), registrado para a revisão T4.2.
- O telefone do contato de teste do simulador aparece como `+0559…` na lista de Reservas (número fictício de prévia); só cosmético, já existia na T3.1.

Screenshots de prova (uma por tela, `docs/shots-003/`, ignorado no git): `1-conversa-com-codigo.png`, `2-reserva-confirmada-no-painel.png`,
`3-area-do-hospede.png`.

### Gates
- `make typecheck`: verde (api, painel, site).
- `make test ENV=test DATABASE_URL=postgres://reservada:reservada@localhost:5442/reservada_sdk_test`: **80 pass, 0 fail** (77 antes; +3 de `panelOperations.test.ts`; `botFlows` ganhou asserções no A1.4).


## Conformidade (pós-T4.1)
Origem: relatório do verificador independente (`/tmp/claude-1000/conformidade-003.md`, comparação com proposta, protótipo e fluxos). Contrato: o sistema não
processa pagamento nem garante disponibilidade (conforme o escopo contratado); o pedido é pré-reserva que a equipe confirma. Nomes dos eventos, ausência de Pagar/Cancelar
e simulador só do conversations-ui ficaram como estavam.

| # | Item | Resultado | Teste / prova |
|---|---|---|---|
| 1 | Erro de resposta por tipo de pergunta | **Corrigido.** "Quantas pessoas?" (pedido e reserva) usa o texto de número (`fallback` do nó `people`/`guests`); data passada sem citar saída; saída antes da entrada tem texto próprio (`checkout_before_checkin`, editável em Robô → Textos) | `botFlows.test.ts` › "A4 error texts follow the question asked" (2 testes) |
| 2 | Landing parecia consultar vagas | **Corrigido.** Novos rótulos: "Escolha as datas e peça sua pré-reserva", "Ver opções", "Opções de hospedagem". Quem confirma é a recepção | Conferido no navegador (texto): a landing não traz "Verificar" nem "livre(s)" |
| 3 | A página de detalhe listava meios de pagamento | **Corrigido.** A lista de meios e o percentual de sinal saíram do detalhe e da landing; ficou só um aviso de que o pagamento é acertado com o estabelecimento depois da confirmação. | Navegador (texto): detalhe e landing sem Pix/cartão/boleto/"a confirmar" |
| 4 | Valores | **Corrigido.** Resumo do robô: "Valor: Diária a partir de R$ <valor> (valor final confirmado pela equipe)" (pacote por noite) ou "A partir de …" (demais); card do site: "Diária a partir de R$ 480 · valor final confirmado pela equipe", sem noites × tabela | `botFlows.test.ts` (resumo da Casa e do chalé; `not.toMatch(/Valor: R\$/)`); e2e |
| 5 | Editor de Fluxos "1 erro(s)" | **Corrigido no seed.** Erro: rótulo `✅ {{nameButtonTitle}}` (22 > 20) no validador do SDK, que não interpola variável (lacuna 24 em `design-fase1.md`); avisos: opções 1/2/3 sem destino. Banco de dev: grafos `order` e `reservation` (versão 1, sem edição) apagados e recriados | `seededFlowsValidation.test.ts`: `validateGraph` do conversations-ui em todos os grafos do seed, 0 erro, 0 aviso |
| 6 | Respostas rápidas no painel | **Lacuna, item parado.** UI existe (picker/workspace) mas depende de porta do host; `meta-whatsapp-module` 0.11.0 não tem backend (só o `conversation-module`, outro núcleo, sem rotas). Lacuna 25 em `design-fase1.md`; T2.2 reaberta nesse ponto | — |
| 7 | Capacidade do pacote | **Corrigido.** `parseGuestLimit` lê o 1º número de `capacity` ("até 60 convidados"); `ReservationsService` (site, painel e robô, criar e editar) recusa com 400 "O pacote X comporta até N pessoas"; no robô o validador repergunta com o texto `over_capacity` (editável) | `reservationRequests.test.ts` (site e painel: 5 > 4 recusado, 4 passa); `botFlows.test.ts` (80 > 60 no chat, 60 segue); e2e (3 > 2 num pacote para 2); curl 400 no banco de dev |

Observações:
- O robô só valida a capacidade quando o pacote foi escolhido (quem escolhe "Ainda não sei" não tem limite); sem número em `capacity`, nada é validado.
- Grafos já gravados não mudam com o seed (só cria o que falta): a correção do `fallback` de pessoas e do rótulo do botão vale para banco novo; em banco existente o reseed do boot (0.14.0) cobre, ver "SDKs publicados em 2026-11-26".
- Dependência nova só de teste: `@adatechnology/conversations-ui` 0.17.0 em `devDependencies` da API (mesma versão do painel).
- E2E: o resumo esperado é "Diária a partir de R$ <valor> … valor final confirmado pela equipe"; 3 pessoas num pacote para 2 são recusadas e o fluxo continua com 2.

### Gates (pós-conformidade)
- `make typecheck`: verde (api, painel, site).
- `make test ENV=test DATABASE_URL=postgres://reservada:reservada@localhost:5442/reservada_sdk_test`: **86 pass, 0 fail**.
- `make e2e` (depois de `make build` e de reiniciar a API da 4120): **24/24 verificações ok**.


## Decisões do dono 2026-11-26 (robô)

### A. Link da vitrine (commit `feat: link da vitrine no robô`)
- Menu principal ganhou a opção "🌐 Ver no site" (ação nova `site_link`, migration `0006_site_link_menu_action`): envia o texto `menu_site_link` com `{{catalogUrl}}` e segue para "Posso ajudar em mais algo?".
- O mesmo link (`catalog_link`) fecha a resposta de **hospedagem** (depois dos detalhes do pacote) e a de **cardápio** (depois dos pratos). Eventos não levam o link (pedido do dono cita só hospedagem e cardápio).
- `catalogUrl` = `PUBLIC_BASE_URL` (sem barra final) + `/reservas/produtos` (`CATALOG_PATH`), montada em `whatsappModule.ts`; nada de host fixo. Está declarada no catálogo de variáveis do editor (`VARIABLE_DETAILS`).
- Os dois textos são modelos `bot.menu_site_link` e `bot.catalog_link` do notification-module, editáveis em Robô → Textos. Menu: 8 linhas (limite da lista do WhatsApp é 10); título da opção 14 caracteres (limite 24), descrição 36 (limite 72).
- Testes (`botFlows.test.ts`, "A site link to the catalog"): opção envia a URL certa e volta a "mais algo"; link no fim de hospedagem e de cardápio e ausente em eventos; texto editado chega com a URL preenchida, a variável aparece no catálogo e "Restaurar padrão" volta o original.

### B. Datas e pessoas antes dos pacotes
- Hospedagem: entrada (hoje em diante) -> saída (depois da entrada) -> pessoas (inteiro, 1 a 500). Eventos: data única -> pessoas. Só então a lista, filtrada pelos pacotes que comportam o grupo (mesma leitura `parseGuestLimit` da validação de capacidade da 868204c; pacote sem número em `capacity` aceita qualquer grupo).
- Nenhum pacote comporta: texto `package_none_fit` (editável) com as opções "Chamar a equipe" e "Ver menu". Sem pacote nenhum cadastrado continua `packages_empty`, antes de perguntar qualquer coisa.
- Sem promessa de disponibilidade (conforme o escopo contratado): o texto editável `package_search_intro` avisa que a disponibilidade é confirmada depois pela equipe; nenhuma data é consultada.
- "Quero reservar" reaproveita pacote, datas e pessoas: `start_reservation` guarda `checkIn`/`checkOut`/`guests` quando o preset tem tudo (`datesKnown`) e o grafo `reservation` pula para o nome. Preset sem datas (grafo editado) volta a perguntar. O "Pedido de reserva" direto do menu continua perguntando tudo, na ordem de antes (tipo, pacote, datas, pessoas).
- Erros por tipo (868204c) preservados: data inválida, data passada, saída antes da entrada e número inválido usam os mesmos textos editáveis. A capacidade continua validada no fluxo direto (pacote escolhido antes das pessoas).
- Grafos alterados: `lodging`, `events`, `restaurant`, `menu` (A) e `reservation`. Ação nova do app: `start_package_search` (limpa o contexto de reserva antes de perguntar). `check_options` passou a filtrar por `guests` do contexto.
- Testes (`botFlows.test.ts`, "B packages ask dates and people before the list"): hospedagem (datas, pessoas, lista só dos que cabem, aviso da equipe), evento (data única; "Outros pacotes" mantém as respostas), recusas por tipo, nenhum pacote comporta (evento 300 e hospedagem 40 -> mensagem + equipe), pedido seguinte sem repergunta e resumo com os valores (e linha gravada no banco), pedido direto do menu ainda pergunta tudo. `seededFlowsValidation.test.ts`: 0 erro e 0 aviso.

### Bancos existentes (importante)
Passos para um banco que já tem os grafos do robô (dev, e qualquer ambiente criado antes desta versão):
1. Criar a opção "Ver no site" (idempotente, por ação, já desloca as posições seguintes): `bun run --cwd apps/api db:seed` (roda `seedMenuOptions`). Em staging/produção o `db:seed` também roda `seedPrototypeLodging`, que se recusa em produção.
2. Reiniciar a API: `initialize()` cria o que falta e **atualiza sozinho os grafos que ninguém editou** (reseed por hash do conteúdo; ver "SDKs publicados em 2026-11-26"). Grafos de antes do campo `origin` contam como editados: passo único de recriação na seção citada.
3. Conferir: `SELECT key, origin, version FROM meta_whatsapp.flow_graphs WHERE company_id = ... ORDER BY key;`.

### Gates
- `make typecheck`: verde (api, painel, site).
- `make test ENV=test DATABASE_URL=postgres://reservada:reservada@localhost:5442/reservada_sdk_test`: **95 pass, 0 fail** (89 antes de B; +6 de B). Uma execução isolada falhou 3 testes com a máquina sobrecarregada (58 s); repetida duas vezes, 95/95.
- `make build` e `make e2e` (API da 4120 reiniciada, grafos recriados): **25/25 verificações ok**. O roteiro agora segue o fluxo novo (Hospedagem -> datas -> pessoas -> lista -> um quarto -> Quero reservar); a recusa de 3 pessoas num pacote para 2 saiu do e2e (a lista nem oferece o chalé a 3 pessoas) e segue coberta em `botFlows.test.ts` pelo fluxo direto.

## T4.2 — correções da revisão (2026-11-26)
Revisão independente pediu mudanças; abaixo cada achado e onde foi tratado. As migrations 0002-0006 não foram aplicadas em ambiente compartilhado, então a 0005 foi editada no lugar (sem migration nova). O `DROP` da 0002 e o plano de rollback seguem aguardando decisão do dono.

### Code review
| Achado | Tratamento |
|---|---|
| H1 variáveis antigas em `bot_texts` | `0005`: `replace()` em cadeia no INSERT...SELECT (`{nome}`, `{estabelecimento}`, `{horario}`, `{prato}`, `{codigo}`); `{codigo}` vira `{{orderCode}}` em `order_confirmed` e `{{reservationCode}}` nas demais. Teste: `migrationWithData.test.ts`. |
| M4 teste de migração com dados | `migrationWithData.test.ts`: aplica os SDKs e as migrations do app em ordem pelo `_journal.json`, para na 0001, grava linhas no formato do main (staff, cardápio, pacote, textos com variáveis antigas, reserva apontando para o pacote), aplica o resto e confere ids preservados, e-mail em minúsculas, textos traduzidos por chave e tabelas antigas removidas. |
| M1a pedido e itens na mesma transação | `AdvanceOrdersService.create` envolve pedido (com savepoint do código) e itens numa transação. Teste: `panelOperations.test.ts` ("M1 advance order is atomic", executor que falha na escrita dos itens: nenhum pedido sobra). |
| M1b falha de envio do robô só no log | `onFlowRunnerError` (estágios em que a resposta se perdeu) grava `bot.reply_failed` na atividade do painel (alvo = id opaco da conversa, sem telefone) e **pede atendimento humano** (`requestHuman`, exceto no estágio `handoff`, que já falhou nisso). Rótulo na tela de atividade. Teste: `api.test.ts` (Graph falso falhando: evento gravado, sem o número, conversa em "aguardando atendimento"). |
| M1b pergunta aberta: retry duplica a reserva? | **Não.** O módulo marca a mensagem como tratada (`claim`) antes de rodar o fluxo e entrega o erro por `onFlowRunnerError` em vez de relançar; o job do `InboundWorker` termina e nada reexecuta a ação. Teste: `botFlows.test.ts` ("M1 a failure after the reservation was created": Graph falha na confirmação, 1 reserva, job concluído, `drain()` extra não cria outra). Sem chave de idempotência (não há caminho que repita a ação). Pedidos antecipados: mesmo caminho, mesma conclusão. |
| M1b lacuna do SDK | Registrada em `design-fase1.md` (retry de envio no `meta-whatsapp-module`). |
| M2 / segurança M2 fila | `InboundWorker.runMaintenance()`: `purgeExpiredNonces` e apagar jobs com `attempts >= 8` e mais de 7 dias; roda no primeiro ciclo depois do boot e a cada hora. Job que esgota as tentativas loga `error` (só `kind` e `attempts`). Teste: `inboundWorker.test.ts`. |
| M3 rotas de menu sem tela | Rotas `/v1/bot/menu-options` e CRUD do service removidos (contrato 002 atualizado). `BotSettingsService.ensureMenuOptions` (idempotente, por ação) usado pelo seed de tenant novo e pelo novo `seedMenuOptions` (roda no `db:seed`). Teste: `reviewFixes.test.ts`. Passos para bancos existentes: seção "Bancos existentes". |
| M5 timeout de teste | `apps/api/bunfig.toml` com `[test] timeout = 30000`. |
| M6 / segurança L5 cookie `m~`/`s~` | **Mantido e registrado.** O `user-module` 0.4.0 exporta `buildRefreshTokenCookie` (que devolve a string de `Set-Cookie` e força `Secure`, o router do Reservada usa instruções de cookie) e `parseCookieHeader`, mas **não** exporta o parser do prefixo (`parseRefreshCookieValue` é interno). Trocar só a emissão deixaria o prefixo em dois lugares. A flag não é gravada no servidor (lacuna do SDK em `design-fase1.md`). |
| L1 código morto | Removidos `parseBrazilianDate` (com `RELATIVE_DAYS`, `buildIsoDate`, `addDays`) e `FALLBACK_LIMIT_BEFORE_HANDOFF`. Varredura de exports sem nenhuma referência: nada mais. |
| L2 fuso único | `BUSINESS_TIME_ZONE` em `shared/time/dates.ts`, usado pelo catálogo, pelo runner do robô, pelo módulo de notificação e pelo seed do tenant. Não dá para ser por tenant no runner: `timeZone` é configuração única do módulo (o horário de atendimento já usa o fuso do tenant). |
| L3 hospedagem exige saída > entrada | `ReservationsService` (site e painel): lodging sem saída ou com saída <= entrada vira 400; evento continua podendo não ter saída. Teste: `reviewFixes.test.ts`. |
| L5 FAQ com sinal | Texto neutro, sem valor nem forma: quem trata do pagamento é a equipe, depois da confirmação. |
| L5 `BUILD_RESERVATION_SUMMARY` engolia erro | `findPackageOrUndefined` trata só `NotFoundError`; o resto propaga (o mesmo no validador de limite de pessoas). |
| L5 último dono atômico | `StaffUsersService.update`: transação com `pg_advisory_xact_lock` por tenant em torno de checagem + alteração (a segunda demissão espera e enxerga o resultado da primeira). Teste: `reviewFixes.test.ts` (duas demissões simultâneas, uma falha com `LastOwnerError`). |
| L5 paginação de mensagens | Serviço é do Reservada: `GET /v1/conversations/:id/messages` aceita `beforeId` e pagina por `(createdAt, id)`. O painel (`conversations-ui` 0.17.0) só envia `before` (timestamp em ms), então ele ainda pode pular mensagens com o mesmo instante; pedido ao SDK registrado em `design-fase1.md`. Teste: `reviewFixes.test.ts`. |

### Segurança
| Achado | Tratamento |
|---|---|
| L2 `APP_ENV` com `NODE_ENV=production` | `environment.ts` exige `APP_ENV` ausente ou `production`. Teste: `environment.test.ts`. **Efeito:** o `envs/env.example` de staging trazia `NODE_ENV=production` + `APP_ENV=staging`; a linha foi trocada por um comentário. Staging passa a rodar como produção (docs/OpenAPI fora, simulador proibido, sem chalés de protótipo) a menos que o dono decida outra forma de marcar staging. |
| L3 `seedPrototypeLodging` | Recusa em produção (`created: 0`). Teste: `reviewFixes.test.ts`. |
| L7 zod nas ações do robô | `flows/actionInputs.ts`: `create_reservation_request` (datas ISO válidas, pessoas 1..500, nome <= 120, observação <= 1000) e `create_advance_order` (data, hora `HH:MM`, pessoas, nome, observação, itens com uuid e quantidade 1..50). Entrada fora do limite segue o ramo `whenIncomplete`. Teste: `botFlows.test.ts` (nome com 130 caracteres não grava reserva). |
| L8 `;` no `.ics` | `stayCalendar.ts` escapa `;` como `\\;`. Teste: `stayAgenda.test.ts`. |
| M1 `x-real-ip` | **Pendência da T4.3, sem alteração de código:** conferir se a borda do Railway sobrescreve `x-real-ip`; se não, usar o último salto do `x-forwarded-for` (hoje `main.ts` confia em `x-real-ip` primeiro). |

### Gates da T4.2
- `make typecheck`: verde (api, painel, site).
- `make test ENV=test DATABASE_URL=postgres://reservada:reservada@localhost:5442/reservada_sdk_test`: **114 pass, 0 fail** (99 antes da T4.2). Uma execução intermediária falhou 2 testes (`schema "meta_whatsapp" already exists` no teste de migração); repetida 3 vezes, 114/114 (suspeita: outra execução no mesmo banco de teste ao mesmo tempo).
- `make build`: verde. API da 4120 reiniciada; `make e2e`: **25/25 verificações ok**. Uma execução anterior falhou na etapa C porque a reserva do site caiu na 2ª página da lista do painel (20 confirmadas acumuladas no banco de dev); o roteiro agora filtra a lista pelo código.
- Commits intermediários não compilam sozinhos: `whatsappModule.ts` (commit do M1) já importa `BUSINESS_TIME_ZONE`, definido no commit seguinte de limpeza. A árvore final passa nos gates.

### T4.2 — ajustes do orquestrador
- H2 / segurança L4: decisão do Anderson (perder o histórico de conversas) e roteiro de backup/volta registrados em
  `plan.md` § "Decisão: migrations destrutivas".
- Segurança L2 revisto: a primeira correção proibia `APP_ENV=staging` com `NODE_ENV=production`, o que faria o
  staging (mesma imagem Docker) perder o favicon 🚧 do Passo 0 e o simulador. Agora com `NODE_ENV=production` o
  `APP_ENV` só pode ser ausente, `staging` ou `production` (dev/test recusados); produção continua recusando o
  simulador. `envs/env.example` volta a ter `APP_ENV=staging`. Testes em `environment.test.ts`; 115/115.
- Commits intermediários da correção (`c076917`…`f16a3b3`) não compilam isolados (import antecipado de
  `BUSINESS_TIME_ZONE`); a ponta compila e passa.

## T4.2 — re-revisão (APPROVE) e N1/N3

A re-revisão aprovou a T4.2 e apontou cinco itens (N1–N5). N1 e N3 foram corrigidos; N2, N4 e N5 ficam como pendências registradas.

| Item | Situação | Tratamento |
|---|---|---|
| N1 cursor `beforeId` das mensagens | Corrigido | `conversations.service.ts` (`olderThanMessage`) compara `(created_at, id) < (select created_at, id ... where id = $1)` no SQL, sem passar por `Date` (ms) — irmã com mesmo instante em µs não some. Teste em `reviewFixes.test.ts`: mensagens inseridas num único `INSERT` com o `created_at` padrão do banco (1 timestamp distinto, conferido), paginadas de 2 em 2 sem perder nenhuma. |
| N2 reservas de hospedagem antigas | Pendência | Conferir antes de produção se há reservas de hospedagem antigas com saída nula ou igual à entrada. |
| N3 observação/nome sem limite no nó | Corrigido | O runner do SDK (meta-whatsapp-module 0.10.0) **ignora `validation` em nó de menu** (só `question` valida), então `maxLength` no nó `notes` não teria efeito. Em vez disso: ação genérica `check_text_length` + nós `*_length` (`textLengthGuardNodes` em `flowNodes.ts`) depois do texto livre; acima do limite o robô responde o texto `text_too_long` (editável no painel), limpa o campo e pergunta de novo no mesmo passo (conta para o handoff). Cobre `notes` (1000) do pedido e da reserva e o nome digitado no nó `name` da reserva (120; `name_typed` e o nome do pedido já eram `question` com `maxLength: 120`). Testes em `botFlows.test.ts` (observação de 1001 caracteres recusada nos dois fluxos; o fluxo segue no passo). `seededFlowsValidation`: 0 erro/0 aviso. Dev `reservada_sdk`: grafos `order` e `reservation` apagados e recriados pelo seed; API da 4120 reiniciada. |
| N4 `seedMenuOptions` | Pendência | Recria a opção de menu removida pelo dono. |
| N5 teste de migração | Pendência | Exige banco de teste exclusivo (não rodar duas execuções no mesmo banco). |

### Gates
- `make typecheck`: verde (api, painel, site).
- `make test ENV=test DATABASE_URL=postgres://reservada:reservada@localhost:5442/reservada_sdk_test`: **117 pass, 0 fail**.
- `make build`: verde. `make e2e` (PLAYWRIGHT_DIR=/tmp/claude-1000/pw): **25/25 verificações ok**.


## Correções pós-merge (2026-11-26)

### G1 — Ajustes
**a) Horário do pedido antecipado.** O SDK (`meta-whatsapp-contracts` 0.9.0, `parseFlowTime`) recusa hora sem minutos ("12") e o
`validateAnswer` do módulo só roda depois, sem poder trocar o valor. Não há gancho para normalizar a entrada antes do runner.
Solução no app: o nó `time` do grafo `order` virou pergunta de texto (limite 20 caracteres, palavras de atendimento mantidas),
`createOrderTimeValidator` interpreta a resposta com `parseClockTime` (`12`, `8`, `12h`, `12h30`, `12:30`) e a ação
`normalize_order_time` grava `HH:MM`. Continua recusado: hora sem prato servido, "meia-noite", "25h". Lacuna geral para o SDK: aceitar hora
inteira sem sufixo na pergunta de horário (ou um gancho de normalização). Testes via webhook em `botFlows.test.ts` (A2.4, A2.5).
Banco existente: o reseed do boot atualiza o grafo `order` (0.14.0); antes disso era apagar a linha e reiniciar (feito em `reservada_sdk`).

**b) IP do cliente.** Fonte: docs.railway.com/networking/public-networking/specs-and-limits ("`X-Real-IP` for identifying client's remote IP").
A documentação oficial **não diz** se a borda sobrescreve cópias do cliente nem cita `X-Forwarded-For`. Respostas de funcionários do Railway no
fórum (station.railway.com, "Which client-address headers does the Railway edge set, and are caller copies replaced?" e "Does the edge strip
client X-Forwarded-For?") dizem que a borda pública sobrescreve `X-Real-IP`, `X-Forwarded-For`, `X-Forwarded-Proto` e `X-Forwarded-Host`, mas uma
resposta antiga dizia que o `X-Forwarded-For` é anexado ao fim; não há contrato escrito nem CIDR da borda. Por isso: `resolveClientIp`
(`infra/http/clientIp.ts`) só confia no cabeçalho escolhido por `TRUSTED_PROXY_HEADER` (`none` padrão = IP do socket, `x-real-ip`, ou
`x-forwarded-for` = último salto, nunca o primeiro). `envs/env.example` (staging/produção) usa `x-real-ip`. **Pendência da T4.3:** medir no
staging que `X-Real-IP` forjado pelo cliente não chega à API (curl com `X-Real-IP: 1.2.3.4` e conferir o IP visto), e pedir confirmação por escrito ao Railway.
Testes (`clientIp.test.ts`): header forjado não muda a chave nos três modos; padrão `none`; valor inválido recusado no schema.

**c) Telefone sem o 9.** `canonicalPhone` / `canonicalPhoneSql` (`shared/text/formatters.ts`): celular BR (55 + DDD + 8 dígitos começando em 6–9) vira a forma
com o nono dígito; fixo e número de fora ficam. Usado no vínculo reserva↔conversa (`ReservationsService.toViews`) e em
`ConversationsService.sessionForPhone` (de onde sai `windowStateForPhone`). Teste: `phoneCanonical.test.ts` (as duas formas, nos dois sentidos).

**d) Limpeza do `reservada_sdk` (só este banco, transação única).** Contagens apagadas na 1ª passada: `reservations` 40, `advance_orders` 2,
`advance_order_items` 2, `guest_accounts` 16, `guest_sessions` 20, `contacts` 80, `meta_whatsapp.sessions` 66, `meta_whatsapp.messages` 1130,
`whatsapp_webhook_nonces` 10, `audit_events` 70 (alvo reserva/conversa e os do usuário de teste), usuário de teste da equipe 1 (+ 1 refresh token),
post de teste arquivado 1. Os códigos citados (RES-FJN34, RES-V38AH, RES-YGH4R, PED-SWPDY) estavam entre eles; todo o conteúdo era de teste
(o seed não cria reserva, pedido, contato nem hóspede). Mantidos: dono, cardápio, pacotes, textos, grafos do robô, post de exemplo em rascunho.
Como o `make e2e` cria dados a cada rodada, a mesma limpeza rodou de novo ao fim (7 reservas, 4 contas de hóspede, 7 contatos, 4 sessões, 108 mensagens, 14 eventos de auditoria).

Gates G1: `make typecheck` verde; `make test` (banco `reservada_sdk_test`) 126/126 ao fim do G1; `make build`; API da 4120 reiniciada; `make e2e` 25/25.

### G2 — Reserva do WhatsApp na área do hóspede
- **Desenho.** Ao criar a reserva pelo robô (`create_reservation_request`) o app emite um token de uso único (`randomBytes(32)`, 256 bits), guarda só o
  SHA-256 em `reservation_claim_tokens` (migration **0007**, aditiva; amarrado a tenant e reserva; expira em 30 dias) e o texto `reservation_confirmed`
  (editável em Robô → Textos) leva `{{reservationClaimUrl}}` = `PUBLIC_BASE_URL/reservas/conta?vincular=<token>` com "Acompanhe sua reserva no site 👉 …".
  A variável está no catálogo do editor (`VARIABLE_DETAILS`). Migration **0008** (dados) atualiza só o texto padrão da versão 1 intacto de `bot.reservation_confirmed`;
  texto já editado pelo dono fica como está (bancos existentes: "Restaurar padrão" traz o link).
- **Rota.** `POST /v1/public/:slug/guests/me/reservations/claim` `{ token }` (segue o prefixo `/v1/public/:slug/guests/me/*` dos demais; o cookie do hóspede tem `Path=/v1/public`,
  então `/v1/guests/me/...` do pedido não receberia a sessão). 200 `{ code }`; token inexistente, expirado, usado ou de outro tenant → 404 genérico; reserva já de outra conta → 409
  (`RESERVATION_ALREADY_LINKED`; o uso do token é desfeito, a transação volta); sem login → 401 (token não é consumido); rate limit 10 por 10 min por IP.
  Mesma conta de novo na mesma reserva é aceito (idempotente), mas o token só vale uma vez.
- **Site.** `captureClaimToken()` (em `main.tsx`, antes do React e dos trackers) lê `?vincular=`, guarda **só em memória** e remove da URL com `history.replaceState`; o token não vai a Pixel/Google
  (`tracking.ts` só carrega depois) nem fica em storage; `Referrer-Policy` do servidor já é `strict-origin-when-cross-origin`. Sem login, `/reservas/conta` mostra o aviso e preserva o token pelo login/cadastro (sem recarregar a página);
  logado, `useReservationClaim` faz o POST, mostra "Reserva RES-… ligada à sua conta." (ou a mensagem de link inválido/outra conta) e a lista passa a mostrar a reserva como as demais.
- **Testes.** `reservationClaims.test.ts`: caminho feliz (só o hash no banco, validade de 30 dias, reserva na área do hóspede), token reutilizado, expirado, desconhecido, de outro tenant, reserva já de outra conta (409, token intacto),
  sem login (401, token intacto), rate limit. `botFlows.test.ts`: o link aparece na mensagem do robô e o token não aparece em nenhuma linha de log (sink em DEBUG durante a confirmação).
  E2E (29 verificações): reserva pelo simulador → link no chat → hóspede cadastra → abre o link → reserva aparece, token some da barra, mesmo link de novo é recusado.
- **Riscos residuais.** O link com token fica na mensagem do chat (transcript do módulo, visível à equipe) e no histórico do WhatsApp do cliente; quem tiver o link e uma conta vincula a reserva — por isso o uso único e os 30 dias.
  O log de acesso da borda do Railway talvez grave a query de `/reservas/conta` (não confirmado). O token vale uma vez e só o hash dele fica no banco.

### G3 — Logo 🚧 fora de produção
`staticFiles.ts` troca, fora de produção, `logo-cliente.svg`, `logo-cliente-mark.svg`, `logo-cliente-light.svg` (e o favicon) pelas variantes `-staging` no mesmo caminho, em `/reservas/*` e `/painel/assets/*`; a troca não recebe cache imutável.
A fonte é o protótipo, copiada para `apps/frontend-site/public/` e `apps/frontend-panel/public/assets/`; `-mark-staging` (viewBox `0 10 1120 1270`, para o selo caber no recorte) e `-light-staging`
(cor `#fbe6dc`) são derivados dela por `sed`. Usos conferidos: topbar do site e do painel (mark), login do painel, rodapé, aviso do site e `aviso.js` (logo), hero (light), conta (logo e mark).
Conferência por HTTP (API da 4120, `APP_ENV` de desenvolvimento): os seis caminhos acima respondem 200 com o 🚧 e `Cache-Control: public, max-age=300`; os bundles do site e do painel só referenciam os nomes de sempre (a troca é do servidor).
Testes: `staticFiles.test.ts` (produção serve os logos de sempre; fora de produção serve os `-staging` em site e painel; cache não imutável).

### Gates finais
- `make typecheck`: verde. `make test ENV=test DATABASE_URL=postgres://reservada:reservada@localhost:5442/reservada_sdk_test`: **137 pass, 0 fail**.
- `make build`: verde. API da 4120 reiniciada (migrations 0007 e 0008 aplicadas em `reservada_sdk`); `make e2e`: **29/29 verificações ok**.

## Revisão de segurança pós-merge (APPROVE) e ajustes
Revisão dos commits `1ea0ee6..7ff0bc3`, aprovada com ajustes. Testes novos em `apps/api/src/test/securityFollowups.test.ts`.

| # | Achado | Feito | Teste |
|---|---|---|---|
| 1 | Claim consumia o limite antes de autenticar | `guests.routes.ts`: `guestOf` primeiro, depois `claimLimiter.consume(`${ip}:${guestId}`)` | flood anônimo (401) não gasta o orçamento do hóspede logado; dois hóspedes no mesmo IP têm orçamentos separados |
| 2 | Limite por IP derruba todos atrás do proxy | Login da equipe, login e cadastro do hóspede: limite apertado (o de antes) passou para `${ip}:${e-mail minúsculo}`; o por IP ficou como trava de enxurrada (60 por janela). Bloqueio por conta (5x/15 min) intocado. Pedido de reserva do site segue por IP, sem e-mail (registrado em comentário no código) | mesmo e-mail repetido leva 429, outro e-mail no mesmo IP não (login equipe, login hóspede, cadastro) |
| 3 | Proxy não confiável em produção | `main.ts`: `logger.warn` (sem PII) com `NODE_ENV=production` e `TRUSTED_PROXY_HEADER=none`; `envs/env.example` com `x-real-ip` e comentário da T4.3 | sem teste (aviso de boot) |
| 4 | Tokens pendentes acumulavam | `issue()` invalida os pendentes da reserva na mesma transação; `setStatus` para `cancelled`/`refused` invalida os pendentes; `runMaintenance` apaga expirados há mais de 30 dias | novo link invalida o antigo; cancelada e recusada dão 404 sem vincular; manutenção apaga só os com mais de 30 dias |
| 5 | Mais de uma sessão por número | `sessionForPhone`: `orderBy(desc(updatedAt)).limit(1)`; junção de `toViews`: `selectDistinctOn(contacts.id)` ordenado por `updatedAt` desc | duas sessões do mesmo número: ambas as rotas escolhem a mais recente, e a lista não duplica a reserva |
| 6 | Concorrência no claim | já era atômico (`UPDATE ... WHERE used_at IS NULL RETURNING`); agora provado | dois claims simultâneos (`Promise.all`) do mesmo token: um 200, outro 404, reserva ligada uma vez |

**Pendência T4.3:** medir em staging o `X-Real-IP` forjado contra a borda do Railway; se o valor forjado passar, trocar para `x-forwarded-for`.

Gates: `make typecheck` verde; `make test` (banco `reservada_sdk_test`) 148 pass, 0 fail; `make build` verde; API da 4120 reiniciada; `make e2e` 29/29.
Limpeza do `reservada_sdk` pós-e2e (transação única): 1 token de vínculo, 2 reservas, 1 conta e 1 sessão de hóspede, 2 contatos, 1 sessão e 27 mensagens do WhatsApp, 10 nonces, 160 eventos de auditoria, 13 refresh tokens. Engano na limpeza: o único usuário da equipe era o dono do seed (não havia usuário de teste da equipe nesta rodada) e foi apagado; recriado com `createInitialOwner` (mesmos e-mail e senha de dev, id novo), login conferido. Perdeu-se só o histórico de auditoria e sessões de dev.

## SDKs publicados em 2026-11-26 (PRs #20–#26)
Versões: `meta-whatsapp-contracts` 0.11.0, `meta-whatsapp-module` 0.14.0, `conversations-ui` 0.19.0, `user-contracts`/`user-module`/`user-ui` 0.5.0
(exatas, sem `^`). `catalog-*`, `notification-module`, `content-*`, `products-ui`, `module-http` e `meta-whatsapp-provider` não têm versão nova;
`notification-ui` 0.7.6 e `notification-contracts`/`notification-client` 0.6.0/0.5.0 saíram, mas nada disto é pedido como peer: ficaram como estavam.
(Aviso: um teste isolado deste trabalho rodou por engano contra `reservada_test`; as demais execuções usaram `reservada_sdk_test` pelo `make`.)

### 1. Respostas rápidas (#20, lacuna 25, T2.2 reaberta e fechada)
- API: `modules/whatsapp/quickRepliesHttp.ts` monta `createMetaWhatsAppQuickReplyRoutes` em `/v1/whatsapp` pelo mesmo `combineModuleHttp`. Escopos próprios:
  leitura (`quick-replies:read`) para quem tem `conversations:manage`; escrita (`quick-replies:write`) só com `bot:manage` (dono e gerente). Sem login, sem identidade.
  Migration do módulo (`meta_whatsapp.quick_replies`) já roda em `runMetaWhatsAppMigrations`.
- Painel: `conversations/quickRepliesApi.ts` (`createMetaWhatsAppQuickRepliesClient` com `authorizedFetch`) espalhado no `conversationsSdkApi` (botão de raio e `/atalho`
  no composer) e aba Robô → Respostas rápidas (`QuickRepliesWorkspace`).
- Seed `seedQuickReplies` (`db:seed`): 5 textos do estabelecimento (`ola`, `momento`, `reserva`, `pedido`, `obrigado`), sem prometer disponibilidade nem pagamento; idempotente por atalho.
- Testes (`quickReplies.test.ts`): dono cria/edita/apaga; recepção lista e leva 401/403 ao escrever; atalho repetido 409; sem login nega; outro tenant invisível e 404 em PUT/DELETE; seed roda uma vez.

### 2. Seed dos grafos (#22, lacuna "seedVersion")
- `ensureBotFlows` cria cada grafo com `seedVersion` e, se ele já existe, chama `module.flows.reseed.execute` (boot). A versão é `v1-` + 16 hex do SHA-256 do conteúdo semeado
  (`label`, `startNodeId`, `nodes`): qualquer mudança no código, nas FAQ ou nas opções do menu atualiza sozinha os grafos que o dono nunca editou, sem número para lembrar de subir.
- `syncFaqRoutes` (depois de mudar a FAQ) faz o mesmo para `menu` e `anything_else`: grafo ainda `seed` é reseedado (continua `seed`); só o editado recebe o remendo das respostas por `save`.
- Grafos que já existem no banco **contam como `edited`** (a migration do módulo põe `origin = 'edited'`). Passo único de recriação (perde edições do dono nesses grafos; fazer uma vez por banco,
  trocar o slug se não for o padrão), depois reiniciar a API para o `initialize()` recriar como `seed`:
  ```sql
  DELETE FROM meta_whatsapp.flow_graphs
  WHERE company_id = (SELECT id FROM tenants WHERE slug = '<slug-do-cliente>');
  ```
  Conferir: `SELECT key, origin, seed_version FROM meta_whatsapp.flow_graphs ORDER BY key;` (10 linhas, `origin = 'seed'`). As instruções antigas de "apagar 5 grafos" foram trocadas por este passo.
- Testes (`flowsReseed.test.ts`): grafo criado como `seed` com versão; versão antiga é atualizada; grafo editado pelo dono não é tocado; criar pergunta na FAQ mantém o `menu` como `seed` e com a resposta nova.

### 3. Rótulos com variável (#21, lacunas 16 e 24)
- `variableExamples` no `FlowsWorkspace` (`pages/bot/FlowsTab.tsx`): `nameButtonTitle` (exemplo "Maria Aparecida") e `botText_menu_button` ("Ver opções"). A variável do botão de nome voltou ao nome claro
  `nameButtonTitle` (`✅ {{nameButtonTitle}}`), já que o validador mede o exemplo, não o `{{…}}` cru.
- `menu_button` deixou de ser texto fixo: saiu de `STATIC_BOT_TEXT_KEYS` (constante removida), o nó do menu leva `{{botText_menu_button}}` e o texto é editável em Robô → Textos (limite de 20 caracteres no rótulo;
  interpolado acima disso a lista sai numerada, regra do SDK). A migration 0005 continua sem copiar `menu_button` do banco antigo (nenhum ambiente compartilhado o tinha); vale o padrão "Ver opções".
- `seededFlowsValidation.test.ts` passa os mesmos exemplos: **0 erro e 0 aviso** nos 10 grafos. Teste novo A5.5: texto editado vira o rótulo do botão da lista no Graph falso e restaurar volta a "Ver opções".
- O reseed do item 2 troca o `menu` e os grafos com `{{buttonName}}` (`reservation`) sozinho nos bancos já recriados.

### 4. Reenvio do envio de saída (#23, lacuna 26)
- `features.flowRunner.sendRetry = SEND_RETRY` (`flows/botFlows.constant.ts`): os padrões do SDK escritos (3 tentativas, 500 ms dobrando, teto 5 s). Decisão mantida: **timeout não repete** (a Meta pode ter aceitado a mensagem e a Cloud API
  não tem chave de idempotência); recusa da Meta (inclusive 503 com corpo JSON) também sobe na primeira.
- `onFlowRunnerError` só dispara com as tentativas esgotadas; a atividade `bot.reply_failed` passa a guardar `attempts`, `messageKind` e `isTransient` (de `details.send`) e a conversa vai para "aguardando atendimento".
- Testes (`api.test.ts`, com `failures.connectionDrops` no Graph falso: o `fetch` rejeita antes de chegar ao servidor, como queda de rede): cai 1x -> a resposta chega, sem `bot.reply_failed` e sem pedir humano;
  cai sempre -> 3 tentativas, `bot.reply_failed` com `attempts: 3, isTransient: true` e humano chamado. O teste antigo do 503 (recusa, sem retry) segue valendo.

### Extra. Reveal da landing deixava 15 de 29 `[data-reveal]` com `opacity: 0` (achado de `animacoes-003.md`)
- Causa: `useRevealOnScroll` marcava os elementos com `data-reveal-observed` no DOM; o `StrictMode` roda o efeito duas vezes, o 1º observer era desconectado e o 2º pulava os já marcados.
- Correção (`frontend-site/src/showcase/hooks/useRevealOnScroll.ts`): a marca saiu do DOM; cada execução do efeito guarda os observados num `WeakSet` próprio, então é idempotente. O `MutationObserver` segue reobservando o que entra depois (cartões do catálogo) e
  `prefers-reduced-motion`/sem `IntersectionObserver` continua tornando tudo visível sem animação.
- `make e2e`: etapa nova `e` (`stepReveal`) rola a landing até o fim em passos de 400 px, esperando 300 ms, e exige 0 elementos `[data-reveal]` com opacidade computada 0 contra o build servido na 4120.

### 5. Usuários (#24, lacunas 13, 17 e 27)
- Painel: `teamApi.setTeamMemberPassword` (PUT `/v1/staff/:id/password`) no lugar do diálogo próprio; `NewPasswordDialog.tsx` removido (foi junto no commit do reveal, `e8e00b5`); o formulário é o `TeamMemberPasswordForm` do `user-ui`, com rótulos em pt-BR acentuado.
- API: `staff.routes.ts` sem a cópia dos prefixos `m~`/`s~`: o cookie leva só o token, `Max-Age` some quando `session.rememberMe === false`; a leitura usa `parseRefreshCookieValue` (cookie antigo vale como dica na 1ª renovação e volta sem prefixo). `sameSite: 'strict'` na config do módulo (já era Strict na emissão).
- **Bug do SDK que impediu o teto absoluto:** `refreshToken.absoluteExpiresInSeconds` (30 dias) fez `/v1/auth/refresh` responder 500 (`ERR_INVALID_ARG_TYPE` do postgres-js: o `rotate` interpola um `Date` em `sql` cru). Primeira ocorrência, causa confirmada ao remover a opção (4 falhas viram 160/160). Fica desligado até o SDK corrigir; lembrado = 30 dias por renovação, sem lembrar = 12 h.
- `buildRefreshTokenCookie` do SDK não usado (força `Secure`; o router decide pela `PUBLIC_BASE_URL`).
- Testes: cookie sem prefixo nos dois casos, escolha mantida na renovação, cookie `m~` antigo aceito uma vez.

### 6. Cursor das mensagens (#25, lacuna 28)
- `conversationsSdkApi.fetchMessages` repassa `beforeId`. A rota `/v1/conversations/:id/messages` só aceitava `before` em ISO e o UI manda milissegundos: o schema agora aceita os dois (`beforeSchema`); com `beforeId` o cursor é `(createdAt, id)`.
- Teste (`reviewFixes.test.ts`): 5 mensagens no mesmo instante paginadas de 2 em 2 com `before=<ms>&beforeId=<id>`: nenhuma pulada nem repetida.

## Animações (2026-11-26)

Base: relatório medido `animacoes-003.md`. Só `transform`/`opacity` (e cor em transição curta); nenhuma dependência nova. Durações em tokens únicos por app: `--motion-fast` 150 ms, `--motion-base` 250 ms, `--motion-slow` 600 ms (site: `frontend-site/src/styles/motion-tokens.css`; painel: `frontend-panel/src/styles/motion.css`). Com `prefers-reduced-motion: reduce` os tokens viram `0s` e as animações/transições são zeradas; o JS (`lib/motion.ts` de cada app) lê os mesmos tokens, então atrasos de saída e animações por Web Animations API também zeram.

### Site
- Resultados de disponibilidade: `stagger-in` (slide-in 500 ms, 80 ms por cartão, teto 400 ms) em `AvailabilityResults.tsx`; o contêiner remonta a cada mudança de datas/hóspedes (nova busca).
- Abas da área do hóspede: `.tab-panel` slide-in 250 ms (`account.css`), painel remonta por aba; transição de cor das abas passou a 250 ms.
- "Link copiado" (`ShareButtons.tsx`): ícone vira check com pop (250 ms), toast `.site-shell .toast` entra 250 ms, fica 1,5 s e sai em 150 ms.
- aviso do site: saída com fade 150 ms (`AnnouncementModal.tsx`, `announcement.css`); o embed `aviso.js` não ganhou saída.
- Banner de cookies: entrada rise-in 250 ms e saída 150 ms (`CookieBanner.tsx`, `layout.css`, com regra de movimento reduzido no próprio arquivo).
- Pré-reserva: botão "Enviar" com `aria-busy` e spinner; erro de campo com slide-in 250 ms; foco no primeiro campo inválido; login com erro em slide-in; abas Entrar/Criar conta com transição de cor.
- CSS morto do chat removido de `landing-chat.css` (ficou só `.chat-fab`, `pulse` e a regra mobile do FAB).

### Painel
- Modais (`.modal[open]`): sheet-up 250 ms (24 px + fade) e fade do fundo 250 ms (`::backdrop`), inclusive "Nova reserva".
- Toast: entrada 250 ms e saída 150 ms (`Toast.tsx`, classe `is-leaving`).
- Chips `.chip-*`: transição de cor 250 ms; `Chip.tsx` dá pop (scale .85 -> 1, 250 ms) quando o tom muda (status da reserva).
- Botões de salvar/enviar com `aria-busy` e spinner (Reservas, Site, Horário, FAQ, Resposta no WhatsApp).
- Horário: campos do dia fechado ficam desabilitados com opacidade .5 em 150 ms; prévia do aviso entra em slide-in ao ligar/desligar o aviso.

### Sugestões extras (seção 5.2)
- Feitas no app: 1 (código `RES-` com pop 250 ms e botão do WhatsApp pulsando 2 vezes), 3 (chip de status), 5 (toast de link copiado), 6 (erro de campo e foco no primeiro inválido).
- Não feita: parte da 3 (contador de pendentes na barra lateral; o painel não tem esse contador). Dependem de SDK: 2 e 4.

### Ficou para os SDKs (PR geral, não editado aqui)
- user-ui: thumb do switch com `translate-x` em vez de `left`, `focus-visible`, `motion-reduce`.
- products-ui: transição de cor na trilha do switch; `transition-transform` no lugar de `transition-all`; fade ao abrir o editor de horários; realce da linha nova (sugestão 4).
- conversations-ui: `transition` de cor nos chips de filtro; badge "aguardando" com pop e pulso único no card (sugestão 2).
- content-ui: fade-up curto dos cartões de Novidades.
- Não aplicável: "Ver opções" com carregando (o botão só abre a pré-reserva, sem espera) e total de noites trocando com fade (a caixa de reserva não calcula total); indicador deslizante das abas de login ficou como transição de cor.

### Verificação
- `make e2e` (51/51) mede por `getComputedStyle`/`getAnimations`: cascata (7 itens, atrasos 0/80/.../400 ms), aba da conta slide-in 0.25 s, modal "Nova reserva" com `sheet-up` e `fade-scrim::backdrop`, toast do painel `toast-in` 0.25 s e `toast-out` 0.15 s até sair, toast de link copiado idem, aviso e banner saindo (0.15 s), chips com transição de cor, e com `reducedMotion: 'reduce'` landing, toast e modal do painel com `document.getAnimations().length === 0`.

## Sessão: refresh concorrente (2026-11-26)
- Causa: `REFRESH_REUSE_GRACE_SECONDS = 0`; dois refresh do mesmo cookie ao mesmo tempo (duas abas, ou `StrictMode`) faziam o perdedor virar "reuso" e o módulo apagava todos os refresh tokens do usuário.
- API (`staffUserModule.ts`): janela de 10 s (`DEFAULT_REFRESH_REUSE_GRACE_SECONDS` do SDK); dentro dela o perdedor só recebe 401; fora dela o reuso continua revogando todas as sessões.
- Painel: `restoreSession` e `refreshSession` passam pelo mesmo single-flight (`refreshLogin` em `api/http.ts`); em 401 espera 300 ms e tenta uma vez de novo antes de ir ao login.
- Testes de API: dois refresh concorrentes com o mesmo cookie = um 200 e um 401, o cookie rotacionado e outra sessão do mesmo usuário seguem válidos; reuso depois da janela (marcador recuado 11 s no banco, já que o relógio do SDK não é injetável) revoga tudo, inclusive outra sessão.
- e2e (`sessionChecks.mjs`): duas abas do painel no mesmo contexto recarregadas juntas, 3 rodadas, continuam logadas.
- Pendente (aguarda o `@adatechnology/user-module` 0.5.1 no npm): subir a versão e ligar o teto absoluto.

## SDKs 0.5.1 / switches (2026-11-26)
- Versões exatas: `user-module` 0.5.1 (API), `user-ui` 0.5.1, `products-ui` 0.3.1, `conversations-ui` 0.19.1 (painel e dependência da API); `user-contracts` ficou em 0.5.0 (sem versão nova pedida).
- Teto absoluto ligado em `staffUserModule.ts`: `refreshToken.absoluteExpiresInSeconds` = 30 dias. O SDK aceita um valor único (não há valor por modo), então vale o mais longo para as duas sessões; a não lembrada continua com 12 h por renovação.
- Testes de API: refresh com teto ligado = 200; sessão com `session_started_at` de 31 dias atrás = 401 (duas vezes, sem virar "reuso") e outra sessão do mesmo usuário continua em 200; o caso concorrente (grace 10 s) e o reuso fora da janela seguem passando (163 testes).
- e2e (`switchChecks.mjs`), 57/57:
  - user-ui (Usuários, usuário de teste criado pela API): thumb com `transition: transform` 150 ms e trilha com transição de cor 150 ms; com `reducedMotion: 'reduce'` as duas viram `none`/0 s e nenhum `transitionrun` dispara.
  - products-ui (Cardápio, formulário "Novo produto" aberto e descartado, nada gravado): trilha com transição de cor e thumb (`::after`) com transform, 150 ms; no clique disparam `transform` e cores; com reduce, sem transição.
- Achado para o SDK (user-ui 0.5.1): depois do PATCH a linha é remontada, então ao clicar só a cor transiciona e o thumb salta (medido: só `transitionrun` de `background-color`, o elemento do switch é outro nó). Pede `key` estável por usuário (e `aria-label` fora da identidade do nó). O e2e não exige a transição do thumb no clique, só a configuração e a troca de estado.
- Limpeza: não existe DELETE de equipe na API; os usuários `e2e-equipe-*@example.test` (e seus refresh tokens) foram apagados direto no banco `reservada_sdk`, com o resto dos dados do e2e (hóspedes, reservas, contatos). Dono intacto.

## Localização do estabelecimento editável (2026-11-26)
- Problema: "Como chegar" apontava para `SITE_COORDINATES` (centro da cidade do cliente, constante no app); o endereço real não existe no repositório. O dono agora informa o ponto no painel e a constante saiu do código do app (fica só no protótipo o protótipo).
- API: `siteSettings.location` (jsonb existente, campo opcional: **não há DDL**, então não há migration nova; as migrations rodaram sem pendência em `reservada_sdk`). Guarda `latitude`, `longitude`, `mapsUrl` e `routeUrl` já montado. Normalização em `modules/tenants/shared/siteLocation.ts`, chamada pelo Zod de `PUT /v1/settings/site` (só `settings:manage`).
- Entrada aceita: link do Google Maps e/ou latitude+longitude. Link: só `https`, sem usuário/senha/porta, host em allowlist estrita (`maps.app.goo.gl`; `google.com`, `www.google.com`, `maps.google.com`, `google.com.br`, `www.google.com.br` com caminho `/maps…`). Coordenadas lidas de `?q=`/`query=`/`destination=`/`ll=`, de `/@lat,lng,` e de `!3d…!4d…`; faixas -90..90 e -180..180; latitude sem longitude é recusada. Coordenada digitada vale mais que a do link. Link curto não é resolvido (sem chamada externa): é guardado e usado direto; com coordenadas, `routeUrl` = `https://www.google.com/maps/dir/?api=1&destination=lat,lng`.
- Público (`GET /v1/public/:slug/site`): `location` = `null` ou `{ latitude, longitude, routeUrl }` (o link original não sai).
- Painel (Site): cartão "Localização do estabelecimento" (link, latitude, longitude, texto de ajuda de como copiar o link no Google Maps, botão "Abrir no mapa" com a prévia). Achado corrigido de passagem: a validação do painel recusava o WhatsApp do seed (`<whatsapp do cliente>`, número e não URL) e **impedia salvar qualquer coisa na tela Site**; o campo WhatsApp deixou de exigir URL no cliente (o servidor sempre aceitou).
- Site: `useSiteLocation()` alimenta "Como chegar" da reserva confirmada (área do hóspede), o bloco da landing e o `DistanceWidget` (distância só com coordenadas; só o botão de rota com link curto). Sem localização nada disso aparece. Seed sem localização.
- Testes de API (`siteBehavior.test.ts`): sem localização o público recebe `null`; lat/lng viram rota; três formas de link longo; link curto; recusas com 400 (lat 91, lng -181, coordenada sozinha, host alheio, subdomínio enganoso, `http`, `javascript:`, usuário/senha, `/search`, lat -95 no link) sem alterar o valor salvo; recepção não altera; limpar os campos remove.
- Gates: `make typecheck` ok; `make test ENV=test DATABASE_URL=…/reservada_sdk_test` 169 pass, 0 fail (uma rodada anterior teve 4 falhas de `beforeAll` por tempo esgotado com o banco ocupado; repetida, passou); `make build` ok; API da 4120 reiniciada; `make e2e` 62/62: sem localização o botão e o bloco da landing somem; o e2e preenche latitude/longitude de teste pelo painel (prévia "Abrir no mapa" conferida), o link do hóspede e o da landing apontam para ela, e o valor anterior é restaurado no `finally`. O e2e usa `page.route` na rota `/site` para não ler o cache público de 60 s. Uma rodada intermediária falhou no vínculo do WhatsApp (passo anterior a esta mudança) e passou na repetição.
- Faxina do `reservada_sdk` depois do e2e: reservas 7, hóspedes 4 e sessões 4, contatos 7, mensagens 126, sessões do WhatsApp 9, nonces 40, mensagens de fila 0, usuários `e2e-equipe-*` 2 (+ tokens), eventos de auditoria 242 (a limpeza zerou a tabela inteira, não só os do e2e: perdeu-se o histórico de auditoria de dev). Dono intacto; sem localização configurada no banco (valor original).

