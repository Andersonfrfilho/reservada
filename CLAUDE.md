# CLAUDE.md — reservada

Contexto do projeto para a I.A. Atualizar ao fim de toda mudança de arquitetura, rota nova ou regra de negócio
(§14 do `code-standart.md`).

## O que é

Atendimento por WhatsApp + agenda de reservas para hospedagem rural, restaurante e locação de espaço para eventos.
Multi-estabelecimento desde o início (`tenant`), mas com um cliente só: Sítio da Véinha.

## Estado

- **Spec 002 (Pacote A) implementada e rodando local** (`specs/002-pacote-a/`): robô WhatsApp, painel, site
  (formulário, área do hóspede, aviso de inauguração, `aviso.js`). Contrato da API em `specs/002-pacote-a/api-contract.md`.
- **Spec 003 (migração para os SDKs) concluída até a T4.2** (`specs/003-migracao-sdks/`; evidência em `evidence.md`,
  lacunas dos SDKs em `design-fase1.md`). Pendentes: T4.3 (Railway staging, só com OK do Anderson; seguir o roteiro de
  `plan.md` § "Decisão: migrations destrutivas" — `pg_dump` antes, histórico de conversas descartado por decisão do
  dono), e remoto git. Em 2026-11-26 entraram os SDKs publicados (PRs #20–#26, ver `evidence.md` § "SDKs publicados em 2026-11-26").
- Spec 001 é o desenho do produto inteiro (Pacotes B e C), com perguntas abertas — não executar ainda.

## Como rodar (local)

```bash
make install && make dev       # Postgres (compose -p reservada, porta 5442) + migration + seed
make api                       # API em http://localhost:4100 (serve /painel e /reservas já compilados)
make panel / make site         # Vite com hot reload em 5180 / 5181 (proxy /v1 → 4100)
make test ENV=test             # bun test (banco reservada_test); sem ENV=test o Makefile exporta o env.dev
make e2e                       # roteiro Playwright (scripts/e2e/README.md)
```

Login de dev: `dono@exemplo.local` / `exemplo-dev-2026` (empresa de demonstração "Pousada Exemplo", slug `pousada-exemplo`). `WHATSAPP_MODE=simulator` em dev: nada sai para a
Meta; o simulador é o do `conversations-ui`, em tela dividida ao lado da conversa (Conversas → "Novo contato de teste"). Em staging/produção `WHATSAPP_MODE=meta` exige
`META_APP_SECRET`, `META_VERIFY_TOKEN`, `META_ACCESS_TOKEN`, `META_PHONE_NUMBER_ID` (boot falha sem eles).

## Arquitetura (Pacote A)

- Um serviço só: `apps/api` (Bun.serve) serve a API `/v1`, o painel (`/painel`), o site (`/reservas`) e `/aviso.js`.
- WhatsApp e robô pelo `@adatechnology/meta-whatsapp-module` (spec 003, T1.1): montagem em
  `apps/api/src/modules/whatsapp/whatsappModule.ts`; nonce e fila de entrada em Postgres (`whatsapp_webhook_nonces`,
  `whatsapp_inbound_jobs`, laço em `postgresInboundQueue.ts` com `drain()` para testes); migrations do módulo no schema
  `meta_whatsapp`, rodadas depois das do app (`runMigrations`). O robô são grafos de fluxo (`features.flowRunner`,
  fuso America/Sao_Paulo, horário do tenant); `starterFlows.ts` cria no boot os grafos que faltam (`main`, `menu`,
  `anything_else`, `released`, `faq`, `lodging`, `events`, `restaurant`, `order`, `reservation`; montados em
  `modules/whatsapp/flows/`) e `syncFaqRoutes` reescreve as respostas por palavra-chave depois de cada mudança na FAQ.
  Ações e provedores de opções do Reservada registrados em `flows/registerBotFlows.ts`. Terceira resposta inválida
  seguida chama a equipe. Conversa do painel = sessão do módulo (`conversations.service.ts`).
  Contatos (nome) em `contacts`, atualizados pelo hook `onMessageReceived`. Simulador: `WHATSAPP_MODE=simulator`,
  `appSecret` aleatório por boot, número de teste com `0` na frente (`toPreviewContact`), sem rota de webhook.
- SDKs da casa (versões exatas): `meta-whatsapp-contracts` 0.11.0, `meta-whatsapp-module` 0.14.0, `conversations-ui` 0.19.1,
  `user-contracts` 0.5.0, `user-module`/`user-ui` 0.5.1, `products-ui` 0.3.1.
- Respostas rápidas (`meta-whatsapp-module` 0.14.0): rotas `/v1/whatsapp/quick-replies` (`modules/whatsapp/quickRepliesHttp.ts`, no `combineModuleHttp`);
  leitura com `conversations:manage`, escrita só com `bot:manage` (dono e gerente). Painel: picker na conversa e Robô → Respostas rápidas
  (`QuickRepliesWorkspace`). As respostas iniciais vêm do pacote da empresa (`quickReplies.json`, idempotente por atalho). Só texto.
- Grafos do robô: cada um nasce com `seedVersion` (`v1-` + hash do conteúdo) e `ensureBotFlows` chama `flows.reseed` no boot; `syncFaqRoutes` faz o mesmo ao mudar a
  FAQ. Grafo que o dono editou no painel nunca é tocado; os criados antes do campo contam como editados (passo único de recriação em `evidence.md`).
- Localização do sítio ("Como chegar"): o dono cola link do Google Maps (allowlist estrita) ou lat/lng em Painel > Site;
  vai em `tenants.site_settings.location` (jsonb, sem coluna) e o público expõe `location` (`null` = sem botão/bloco no
  site). Normalização em `modules/tenants/shared/siteLocation.ts`. Não há coordenada fixa no código do app.
- Envio do robô: `sendRetry` (3 tentativas, só falha de rede; timeout não repete); esgotado, `bot.reply_failed` guarda `attempts` e a conversa vai para a equipe.
- Login "lembrar de mim": `session.rememberMe` do `user-module`; cookie de refresh só com o token (cookie `m~`/`s~` antigo vale uma vez como dica). Teto absoluto de
  sessão (`absoluteExpiresInSeconds`) ligado em 30 dias (valor único do SDK para os dois modos; a sessão não lembrada segue limitada a 12 h por renovação).
  Refresh concorrente: janela de 10 s (`DEFAULT_REFRESH_REUSE_GRACE_SECONDS`); o painel usa um refresh único por aba (`refreshLogin`).
- Painel e login pelos SDKs (spec 003 fase 2): conversas, simulador e fluxos pelo `conversations-ui`; login e
  equipe pelo `user-module` (público `staff`) + `user-ui`; cardápio e pacotes pelo `catalog-module` + `products-ui`
  (rotas do módulo montadas pelo `module-http`, fotos em `product_images`). Estado e lacunas em
  `specs/003-migracao-sdks/design-fase1.md` ("Estado fase 2").
- Blog "Novidades" (T2b.5): `content-module` + `content-contracts` + `content-ui` 0.1.0 (`modules/content/contentModule.ts`; migrations no
  schema `content`, rodadas em `runMigrations`). Rotas do módulo no `combineModuleHttp`, base `/v1/content`: admin `/v1/content/posts*`
  (lista, CRUD, `publish`, `unpublish`, `tags`, `cover-images`) só com a permissão nova `content:manage` (dono e gerente; recepção sem
  identidade) e públicas `/v1/content/public/{posts,posts/:slug,tags,feed.xml,atom.xml,sitemap-entries}` do tenant padrão
  (`DEFAULT_TENANT_SLUG`); cache público de 60 s (padrão do módulo). Capa pela loja do catálogo (`product_images`, URL absoluta com
  `PUBLIC_BASE_URL`). `GET /reservas/sitemap.xml` (`modules/content/sitemap.ts`, tratado em `main.ts` antes do estático) junta as
  páginas do site e os posts. Painel: `/painel/novidades` (`NewsPage`, `ContentWorkspace`). Site: `/reservas/novidades` (lista, `?page=`,
  `?tag=`) e `/reservas/novidades/:slug` (`frontend-site/src/news/`, `buildPostMeta` no `<head>`), link no topo e no rodapé. O post de exemplo
  (`newsPost` do `tenant.json`) entra em rascunho, idempotente por slug.
- Textos do robô e a resposta sugerida da reserva = modelos do `notification-module` (`modules/notification/`; padrão em
  `bot/shared/botTexts.constant.ts` com `{{…}}`). Painel: Robô → Textos (`TemplateDefinitionsEditor`). Os nós dos fluxos
  levam `{{botText_<chave>}}`, resolvido por empresa em `resolveVariables`; erros por tipo de pergunta, handoff e
  `text_too_long` e o rótulo do botão do menu (`menu_button`) também são editáveis.
- Robô (decisões do dono, 2026-11-26): hospedagem e eventos perguntam datas e pessoas antes de listar pacotes e só
  mostram os que comportam o grupo; menu tem "Ver no site" (`PUBLIC_BASE_URL` + `/reservas/produtos`). Nunca prometer
  disponibilidade nem pagamento online (Cláusulas 1.5/1.9): valor é "Diária a partir de …, valor final confirmado pela
  equipe". Grafos que o dono editou mandam sobre o seed; os que ninguém editou são atualizados no boot (reseed, ver "Grafos do robô" abaixo).
- Reserva do WhatsApp na área do hóspede (2026-11-26): o robô cria um token de uso único (hash em `reservation_claim_tokens`, 30 dias) e o texto
  `reservation_confirmed` leva `{{reservationClaimUrl}}` (`PUBLIC_BASE_URL/reservas/conta?vincular=<token>`). O site lê o token só em memória,
  tira da URL (`history.replaceState`) e, com o hóspede logado, chama `POST /v1/public/:slug/guests/me/reservations/claim` `{ token }`
  (404 genérico, 409 se a reserva é de outra conta, 401 sem login, rate limit). Nunca ligar reserva por telefone digitado no cadastro.
- IP do cliente (rate limit): `TRUSTED_PROXY_HEADER` (`none` padrão, `x-real-ip`, `x-forwarded-for` = último salto) em `infra/http/clientIp.ts`; staging e
  produção usam `x-real-ip` (a borda do Railway sobrescreve; confirmar no staging, ver `evidence.md`). Telefone: `canonicalPhone` (com/sem o nono dígito) liga reserva e conversa.
- Horário do pedido antecipado aceita `12`, `12h`, `12h30`, `12:30` (nó de texto + `parseClockTime` + ação `normalize_order_time`).
- Logo de homologação: fora de produção o servidor troca `logo-veinha(-mark|-light).svg` por `-staging` (painel e site), como o favicon.
- Área do hóspede fica fora do `user-module` (decisão T3.2 em `plan.md`): contagem de dias, `.ics`, "Como chegar"
  (coordenada provisória do centro de Ibiraci); sem Pagar/Cancelar (fora do Pacote A).
- `APP_ENV`: com `NODE_ENV=production` aceita só ausente, `staging` (favicon 🚧, simulador permitido) ou `production`.
- **Empresa = pacote** (`tenant-pack/v1`, módulo `apps/api/src/modules/tenantPack/`): tudo o que é de uma empresa (cadastro, site, aviso,
  horário, opções do menu do robô, FAQ, cardápio, pacotes, respostas rápidas, textos do robô editados, marca, fotos e `units`) mora num
  diretório com `tenant.json`, `faq.json`, `menuItems.json`, `packages.json`, `quickReplies.json`, `botTexts.json` (opcional),
  `brand/` e `photos/`. `make tenant-import PACK=<dir> [DRY_RUN=1]` valida o pacote inteiro (todos os erros de uma vez) e aplica pelos
  serviços do produto, idempotente por chave natural (slug, nome do pacote, nome do prato, pergunta, atalho, ação do menu), com
  relatório criado/atualizado/inalterado; imagens passam pelo `TenantMediaStore`. O exemplo completo e versionado é a **Pousada Exemplo**
  (`apps/api/src/infra/database/tenant-packs/pousada-exemplo/`): `make dev` (`db:seed`) importa esse pacote. O pacote de uma empresa real
  fica **fora** do repositório (`ada-technology/projetos-fechados/<cliente>/dados/tenant-pack/`).
  Só a primeira unidade de `units` (sede) é usada hoje; as demais esperam a spec 005.
- Dinheiro em centavos inteiros (exato; a regra de banco proíbe ponto flutuante).

## SDKs da casa primeiro (regra, 2026-11-25)

Antes de escrever qualquer peça de WhatsApp, robô/fluxo, simulador, painel de conversas, login, catálogo, modelos de
mensagem ou agenda, consultar `../adatechnology-packages/docs/CATALOGO.md` e usar o módulo. O Pacote A foi escrito à mão
por engano (só `meta-whatsapp-provider` veio do SDK) e está sendo migrado — plano em `specs/003-migracao-sdks/plan.md`.
Nos SDKs só entra melhoria geral; nada do Sítio ou do Reservada.

## Base reaproveitada

O `../comandada` já tem: webhook da Meta Cloud API, fluxo de conversa, atendente humano assumindo a conversa,
pagamento pelo WhatsApp, painel React. Antes de escrever algo dessas áreas, ver como o comandada resolveu
(`graphify-out/` dele existe). A decisão do que copiar e do que reescrever é a T0.1 da spec 001.

## Regras que mais pesam aqui

- Sem PII em log (telefone mascarado, nunca corpo de mensagem) — `security.md` §1.
- Webhook da Meta valida `X-Hub-Signature-256` com `rawBody`, fail-closed.
- Disponibilidade é garantida pelo banco (constraint de exclusão), nunca só por checagem no código.
- Railway, workspace AdA Technology, ambientes `staging`/`production`.
- **Toda tela fecha com a atribuição da Ada Technology no rodapé, com a marca.** Regra global em
  `~/.claude/rules/ada-branding.md` § "Atribuição no rodapé do produto (software, não documento)"; mesmo padrão do
  `comandada` (`apps/web/src/components/brand/AppFooter.tsx`) e do `transportada` (`Footer.component.tsx` da landing).
  Marca branca: `© <ano> Sítio da Véinha. Todos os direitos reservados.` + `Plataforma Reservada — uma solução
  Ada Technology` (link `https://adatechnology.com.br`, `rel="noreferrer"`, ano do relógio). Telas da própria
  plataforma (índice, painel, WhatsApp): `© <ano> Ada Technology — Reservada`. Marca: `ada-technology.png`, copiada de
  `transportada/apps/frontend-landing/public/icons/` (arquivo canônico da regra global) para
  `docs/preview/assets/icons/`; componente único `docs/preview/assets/ada-attribution.js` + `.css`.
- **Logo da Ada em documentos (propostas, contratos): onde o nome "Ada Technology" já aparece escrito ao lado ou
  abaixo do logo (rodapés), usar só o símbolo** (`docs/preview/assets/icons/ada-technology.png`, a pirâmide), nunca o
  logo completo com "ADA TECHNOLOGY" — senão o nome aparece duas vezes. O logo completo fica só onde o nome não
  está escrito (topbar).
  No rodapé, o nome aparece **uma vez só**: símbolo + a linha "© <ano> Ada Technology. Todos os direitos reservados.",
  sem título "Ada Technology" em negrito.
- **Orçamentos: embutir no preço o custo do plano do Claude pelos meses de desenvolvimento**, proporcional ao uso no
  projeto (horas ÷ 120 h/mês); nunca mostrar como item ao cliente; registrar no orçamento interno o plano e o valor
  embutido. Escala por nível: opção mais básica = Claude Pro (US$ 20/mês); intermediárias = Max 5x (US$ 100/mês);
  a mais completa = Max 20x (US$ 200/mês). Câmbio do dia (PTAX). Entra como custo direto antes da divisão de 50% do
  lucro com a P.O., e o preço sobe para manter a nossa parte.
