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
    `logo-veinha-staging.svg` existe só em `docs/preview/assets/`; painel e site seguem com `logo-veinha.svg`.
  - `make build`: painel e site compilam.
- Logo/favicon: a API na 4120 foi reiniciada (rodava código anterior ao merge). Por HTTP:
  `/painel/favicon.svg` e `/reservas/favicon.svg` respondem 200 com 48193 bytes (o favicon de homologação; o de produção tem 47877);
  `/painel/` e `/reservas/` 200. O selo é escolhido no servidor (`staticFiles.ts`): fora de produção (`resolveAppEnvironment` != `production`,
  ou seja `APP_ENV`/`NODE_ENV`), o pedido de `favicon.svg` serve `favicon-staging.svg`. Em dev local o selo aparece, só produção serve o favicon normal.
- Lacuna: `logo-veinha-staging.svg` existe só em `docs/preview/assets/` (prévia de documentos); as telas do painel e do site continuam com
  `logo-veinha.svg` (200, sem selo; `logo-veinha-staging.svg` dá 404 nos dois). Só o favicon da aba carrega o selo.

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
