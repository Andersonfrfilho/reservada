# Evidência — Spec 008

SDK: `adatechnology-packages-wt/content-photos` (branch `feat/content-photos`, base `origin/main` 67327c31).
App: `reservada-wt/spec-008` (branch `work/spec-008`, base `work/news-images` d4110cf).

## T1.1 — uploadImage genérico (haiku)
- SDK `59aa5d2f` `feat(content-module): generic uploadImage route…`: `POST /posts/images` (`uploadPostImage`), `UploadCoverImageUseCase` vira alias, `CONTENT_IMAGE` (= `COVER_IMAGE`), changeset minor.
- Gates: `pnpm run check` 0 erros; `bun test` 75 pass / 0 fail (route existe só com storage, PNG 201, SVG 400, OpenAPI lista `/v1/posts/images`).
- Limite de 1 MiB mantido (teto de corpo do `module-http`); a redução no navegador (T1.4) é quem faz foto de celular caber.

## T1.2 — figura e galeria no Markdown (sonnet)
- SDK `a4671931` `feat(content-contracts): figure with caption and photo gallery blocks`: blocos `figure`/`gallery` (`paragraphToBlock.ts`), `renderHtml` com `<figure class="adc-figure">` e `<div class="adc-gallery" data-count>`, `plainText` usa a legenda da figura e ignora a galeria. Changeset minor.
- Gates: contracts check limpo + 72 pass; module check + 75 pass; content-ui check + 48 pass.
- Regressão: corpo representativo antigo renderiza byte a byte igual (saída capturada antes da mudança). Mudança visível esperada pela spec: imagem sozinha **com título** passa a ser figura com legenda; sem título continua `<p><img>`.

## T1.3 — galeria e tela cheia no content-ui (sonnet)
- SDK `8cf58d09` `feat(content-ui): photo figures, grid galleries and accessible fullscreen viewer`: `ImageLightbox`, `ZoomableImage`, `lib/imageGallery.ts` (helpers puros), CSS por tokens `--adc`, locales pt-BR/en. Changeset minor.
- Gates: check limpo; `bun test` 56 pass / 0 fail (8 novos); `pnpm run build` ok (rodado de novo depois do commit).
- **Pendente de verificação no app (T1.5/T4.1):** o pacote não tem ambiente DOM de teste, então teclado, foco preso, devolução de foco, gesto de deslizar e trava de rolagem só serão provados no navegador; grade 2/3/4+ e 375 px sem rolagem horizontal idem. Sem portal: ancestral com `transform` quebraria o `position: fixed`; conferir no app.

## T1.4 — "Inserir fotos" (sonnet)
- SDK `114d1a55` + `f7abcfa2`: `PhotoInsertDialog`/`PhotoRow`, `usePhotoBatch`, `lib/reduceImage.ts` (≤ 1600 px, webp 0.82→0.7→0.6, depois 1280 px; **JPEG quando o navegador devolve outro tipo**, caso do Safari), `lib/photoMarkdown.ts`, `runWithConcurrency` (2), porta `uploadImage?` com queda para `uploadCoverImage`. `FilePicker` volta a 5 props.
- Correção pedida na revisão do coordenador: sem o JPEG, iPhone falharia com `photoErrorEncode`.
- Gates: content-ui check + 72 pass + build; prettier e eslint limpos no diff.
- Pendente de navegador: canvas real (EXIF, Safari), arrastar/colar, layout 1366/768/375.

## Fase 1 — PR
- https://github.com/Andersonfrfilho/adatechnology-packages/pull/90 (branch `feat/content-photos`, 5 commits). Contracts 72 · module 75 · ui 72 pass.
- **Parado:** T1.5 precisa das versões publicadas; merge/publicação só com ok escrito do dono.

## Fase 1 — merge
- PR #90 com merge (`7d8268bf`) depois do ok escrito do dono (2026-12-02). Publicação pelo `publish.yml` depois do CI de `main`.

## T2.1 — desenho (architect, opus)
- `design.md` desta spec. Correções ao plano: `status varchar(12)` não cabe `pending_review` (alargar para 16); porta recebe headers (não `Request`); rotas públicas em `/public/posts`; `checkEligibility` devolve `referenceMonth`; tabela `community_images` (bloqueia URL externa em post de hóspede).

## T2.1 — modelo de dados e porta (sonnet, desenho do architect)
- SDK `565dad8e` (branch `feat/content-community`, base `7d8268bf`): migration `0002_community.sql` aditiva (`ALTER COLUMN "status" SET DATA TYPE varchar(16)`; `db:generate` de novo = "No schema changes"), tabelas `content_settings`, `post_reports`, `community_images`, contratos, 9 erros com `publicDetails`, `CommunityAuthorPort`, hooks, `collectImageSources`, `toPublic*` só com `origin` + `communityAuthor`.
- Gates: contracts 86 pass · module 86 pass · ui 72 pass; check limpo nos três.
- Migration provada num banco descartável (aplicar 0000–0002, linha antiga lê `origin='staff'`, `pending_review` grava, reaplicar = no-op); banco e papel apagados depois.
- Desvios aceitos: `StatusChip` do content-ui ganhou os status novos (changeset patch); contadores antigos restritos a `origin='staff'` (rascunho de hóspede não infla a aba da equipe); `openReportCount` preenchido na T2.3.

## T2.2 — casos de uso do hóspede (sonnet)
- SDK `23830409`: `CommunityRepository` (advisory lock + janela móvel de 24 h), 8 use cases em `use-cases/community/`, hook `onCommunityPostSubmitted` (só ids), wiring opcional só com `communityAuthor`; `UploadImageUseCase` ganha `keyPrefix` opcional.
- Gates: contracts 86 · module 119 pass (4 skip: SQL sem `CONTENT_TEST_DATABASE_URL`) · ui 72; check limpo.
- SQL de concorrência rodado num banco descartável: 10 criações em paralelo → exatamente 3 gravadas, 7 × 429. **Sem o lock o mesmo teste gravou 10** (o teste pega a corrida). Banco/papel apagados.
- Anotado para a revisão: slug gerado fora da transação (mesmo título em paralelo → 409); teto de upload de 24 h não é atômico; `displayName` ignorado em edição de post publicado no modo `before`.

## T2.3 — moderação, configurações, denúncias (sonnet)
- SDK `92e7395b`: aprovar/recusar/despublicar/arquivar, lote com `allSettled`, configurações (upsert), denúncias (criar/listar/resolver), trava `CommunityPostReadOnlyError` nos use cases da equipe, `openReportCount` numa consulta agrupada por página.
- Gates: contracts 86 · module 173 pass (7 skip SQL) · ui 72; SQL (`community.sql.test.ts`) 5 pass num banco descartável, apagado depois. 20 células da máquina de estados geradas da tabela.
- **Bug achado pelo teste SQL:** o driver Bun SQL grava jsonb como string JSON escalar; `pending_revision ->> 'state'` voltava nulo. Contornado na leitura (`countByStatus`); correção na escrita fica na T2.4. Provável o mesmo em `tag_labels` (pré-existente).

## Fase 1 — CI depois do merge
- **Falha de processo:** o merge do #90 foi feito com a lista de checks ainda vazia (CI não tinha começado). O CI do PR e o do `main` em `7d8268bf` falharam, mas no build do `user-module`/`login-lockout` (drizzle-orm duplicado, TS2742), quebrado antes e corrigido pelo #91 (`3f2ec484`, outra sessão). Regra daqui em diante: merge só com o CI verde.

## T2.4 — rotas, OpenAPI e jsonb (sonnet)
- SDK `a5b2edbb` `fix(content-module): store pending_revision as a jsonb object` (`customType` com `::text::jsonb`; só `::jsonb` não bastou, o Bun reempacota a string) e `94b1ac25` rotas `/community/*` (público + sessão pela porta, `no-store`), moderação/configurações/denúncias no admin, `POST /public/posts/:id/reports` 202, `CONTENT_RATE_LIMITED_OPERATIONS`, README + CATALOGO.
- Gates: contracts 86 · module 184 pass (7 skip SQL) · ui 72; build ok; prettier/eslint limpos. SQL em banco descartável: 21 pass (`jsonb_typeof = 'object'` falhava antes da correção).
- Tabela de rotas: 401 sem sessão e 403 inelegível em toda `/community/*`; sem a porta, rotas iguais às de hoje (snapshot); OpenAPI com todo operationId do módulo completo.
- **Pré-existente, fora do escopo:** `tag_labels` também grava como string JSON (`jsonb_typeof = string`). Registrar para correção à parte.

## T2.5 — abas públicas, selo e denúncia (sonnet)
- SDK `a1c363d3`: `PublicOriginTabs` (`?origem=casa|hospedes`, casa omitido), `CommunityByline` (selo "Hóspede", "por {nome}", "Estadia em <mês>"), `ReportPostDialog`/`ReportPostControl`, porta pública `origin?`, `reportPost?`, `isCommunityEnabled?`. Sem `isCommunityEnabled` a página é a de hoje (cartão da equipe com markup idêntico ao anterior, comparado com a saída antiga).
- Gates: content-ui check · 82 pass · build · prettier/eslint limpos.
- Pendente de navegador (T4.1): layout/toque, setas entre abas, voltar/avançar com roteador real, contraste do selo, foco no diálogo. `ActionDialog` (pré-existente) não prende o foco.

## T2.6 — "Minhas histórias" e moderação no painel (sonnet)
- SDK `942a4691` + `ea544e79` (depois do rebase sobre `0db10441`): `CommunityStoriesPage` e editor do hóspede (termos obrigatórios, motivo da recusa, edição aguardando aprovação), moderação no `ContentWorkspace` (filtro de origem na URL, aba/contador "Aguardando aprovação", atual × proposta, lote com resumo, configurações, denúncias), `usePendingReviewCount`.
- Correção pedida na revisão do coordenador: a aba contava edições pendentes mas não as listava → filtro `pending_review` = status `pending_review` OU revisão `pending` (SQL e fake), testado em Postgres real (6 pass).
- Gates depois do rebase: contracts 86 · module 187 pass (8 skip SQL) · ui 121; check limpo.

## Fase 2 — PR
- https://github.com/Andersonfrfilho/adatechnology-packages/pull/93 (branch `feat/content-community`, 8 commits).
- **Bloqueio fora da spec:** CI de `main` falha desde antes do #90 no build do `user-module` (TS2742, duas instâncias de `drizzle-orm` por peer `zod` 3 × 4 no `login-lockout`); o #91 não resolveu. Nada publica até isso ser corrigido — inclusive a Fase 1 (npm ainda em contracts 0.2.0 / module 0.2.2 / ui 0.4.0).

## Correção do main do SDK (ok escrito do dono, 2026-12-02)
- PR #95 `fix(login-lockout): pin the drizzle-orm peer to zod 3…`: `zod ^3` como devDependency do `login-lockout`; lockfile resolve `drizzle-orm(…)(zod@3.25.76)`. `pnpm run build:all` local ok. O #91 tinha corrigido à mão e o #92 desfez.
- CI do #95 em andamento quando a espera em segundo plano foi encerrada pelo sistema por falta de memória (30 GB, ~2 GB livres). Não reiniciada.
- Worktree `content-photos` removido (mesclado no #90).

## Próximos passos (ordem)
1. #95 com CI verde → merge → CI do `main` verde → `publish.yml` publica a Fase 1.
2. #93 (Fase 2) com CI verde → merge → publicação.
3. Fase 3 (T3.1–T3.5) no Reservada com as versões novas; depois T1.5 junto (subir versões, `uploadImage`).
4. Fase 4 com o revisor de telas (1366/768/375: sobreposição, overflow, quebra de texto em campo, alvo de toque).

## Publicação
- `main` destravado por outra sessão: #96 (mesma correção do zod no `login-lockout`) e #97 (teste do job-queue que travava o `bun test`). Nosso #95 fechado como duplicado.
- **Fase 1 publicada**: content-contracts 0.3.0 · content-module 0.3.0 · content-ui 0.5.0.
- #93 rebaseado sobre `51438ddc`, gates locais de novo (86 · 187 · 121), **CI verde (7 min)**, merge `d2ad6651` com o ok escrito do dono.

## T1.5 — Reservada com o SDK da Fase 1 (sonnet)
- `47cbde2`: content-contracts 0.3.0 · content-module 0.3.0 · content-ui 0.5.0 (+ `module-http` 0.4.0, exigido pelo content-module 0.3.0); painel com `uploadImage` → `POST /v1/content/posts/images` (habilita "Inserir fotos"); importador do pacote usa `uploadImage` nas fotos do corpo e `uploadCoverImage` na capa; teste da rota (png 201, svg 400, sem token 401/403).
- `20871b7`: regra `.news-prose img` do site não se aplica mais dentro de `.adc-figure`/`.adc-gallery`/`.adc-lightbox` (o CSS do content-ui já era carregado pelo `NewsProvider`, escopado em `.adc-root`).
- Gates: typecheck dos 3 apps ok; API 702 pass / 0 fail (`cd apps/api && bun --env-file=../../envs/env.test test`); build do painel e do site ok.
- **Pré-existentes, fora da spec:** `make test` falha ("refusing to reset a non-test database": `bun run --cwd` não resolve o `--env-file` relativo); `make guard` acusa 7 termos proibidos em `apps/api/src/test/mailTemplatePreview.test.ts` e `apps/frontend-site/src/lib/stayCalendarLinks.test.ts` (igual sem as mudanças desta task).
- Visual (galeria, tela cheia, "Inserir fotos", fotos do pacote importado) fica para a T4.1.

## Conteúdo do cliente (fora do repositório) e importador
- Os 3 posts do cliente já estavam no pacote da empresa (`projetos-fechados/.../tenant-pack/news.json`); as 5 fotos de WhatsApp de 2026-12-02 conferidas uma a uma contra as do pacote (todas usadas). Legenda posta nas 2 fotos do corpo (backup `news.json.bak-2026-12-02-legendas`).
- `140fe68` `fix(tenant-pack): photo captions in a news body survive the import`: o padrão de imagem do importador recusava `![alt](photos/x.webp "legenda")` (foto não subia e ficava com caminho local). Teste novo; 5 pass.

## T3.1 / T3.2 — porta do hóspede e rate limit (sonnet)
- `49ca2ef`: `GuestCommunityAuthor` (cookie `reservada_guest` validado por `GuestsService.authenticate`; elegível = reserva `confirmed` com check-out antes de hoje no fuso do tenant; `referenceMonth` = mês do check-in da estadia mais recente; nome "Maria S."). SDK 0.4.0/0.4.0/0.6.0. API 712 pass.
- `16d83e3`: rate limit nas operações de `CONTENT_RATE_LIMITED_OPERATIONS` com o `createRateLimiter` da app; 429 + `Retry-After`. IP real passado aos roteadores dos módulos. API 715 pass.
- Decisões do coordenador (em andamento): cookie do hóspede continua `Path=/v1/public` (não alargar); rotas da comunidade servidas em `/v1/public/content/community/*`. Upload de foto com limite próprio (60/h conta, 120/h IP).

- `395a3c9`: rotas da comunidade também em `/v1/public/content/community/*` (cookie `Path=/v1/public` mantido; teste de ida e volta do cookie); upload com limite próprio (60/h conta, 120/h IP). API 719 pass.

## T3.3 — sino e e-mails (sonnet)
- `b0b7dc9`: `communityHooks.ts`; sino categoria `content` (sem título nem nome: o aviso vai por push a provedor externo); e-mails `community-post-approved.html` / `community-post-rejected.html` (tabelas, estilos inline) no catálogo, variáveis `postTitle`, `decisionTitle`, `decisionText`, `reviewNote` no editor; auditoria `content.community.reviewed` (origem painel) em `audit_events`.
- Gates: typecheck ok; 6 testes novos; API 726 pass / 1 fail (`reservationMail.test.ts:190`, intermitente pré-existente: o `replace` da assinatura às vezes não muda nada). `make mail-templates` **não** rodado em banco nenhum.
- Ressalva: o payload do e-mail leva primeiro nome, título e nota, como todos os e-mails atuais do app (chave de deduplicação só com ids). "Só ids" exigiria mudança no módulo de notificação.

## T3.4 — telas (sonnet)
- `4307595` painel (moderação em Novidades, contador no menu, inclusive na folha "Mais"); `d236107` site (abas `?origem=hospedes`, byline de hóspede, "Denunciar", aba "Minhas histórias" em `/conta?aba=historias`, visível só se `GET …/community/posts?pageSize=1` = 200); `ac04be2` auditoria das ações do hóspede (origem `guest`, só ids e status).
- Gates: typecheck ok; API 730 pass; site 30 pass (11 novos dos adaptadores); build ok; guard só os 7 pré-existentes.
- Lacuna do SDK (registrar para PR genérico): content-ui 0.6.0 não exporta `CommunityByline`/`ReportPostControl`; o app escreveu `GuestByline`/`GuestPostReport`.

## Tela da história (pedido do dono, 2026-12-02)
- "Capricha na tela com animações, pois é uma história": abertura com zoom lento, barra de progresso, revelação ao rolar, capitular e citação em destaque; tudo desligado com "reduzir movimento". Todos os posts suave; tag "Nossa história" com destaque maior (padrão proposto, sem objeção).

- `8bda7c6` página de leitura (`storyPost.ts`, `scrollReveal.ts`, `useScrollReveal.ts`, `ReadingProgress.tsx`); `2bc7e5d` foto única não é cortada (`object-fit: contain`, até 80vh) — o retrato do fundador ficaria sem a cabeça no corte 3:2.
- Importador (`140fe68`): a legenda `![alt](foto "legenda")` sobrevivia só sem título; corrigido, com teste.

## T3.5 — dados de demonstração (sonnet)
- `5bca6ba`: 5 hóspedes fictícios (`@exemplo.test`), posts publicados ×3, pendente, recusado e um com revisão pendente; uma denúncia. `make demo-clear` remove tudo (conferido por contagem antes/depois).

## T4.1 — revisão de telas (sonnet, em andamento)
- Banco isolado `reservada_spec008` no mesmo container, API em porta própria; o banco de dev das outras sessões não é tocado.

## Decisão do dono (2026-12-02): história publicada é pública
- História e fotos publicadas ficam públicas no site, e o hóspede é avisado antes de enviar: aviso no topo do editor e ao lado das fotos ("ficarão públicas no site"), dizendo se aparece na hora (modo "Publicar direto") ou depois da aprovação. É também o 1º item dos termos, que passam à versão 2.
- Fotos de post excluído, arquivado ou recusado (ou retiradas por uma revisão) são apagadas. As fotos de post publicado continuam públicas.
- Continua pendente: os bytes das fotos estão no Postgres, não no bucket (`code-standart.md` §19). É uma lacuna aceita no design.md e a migração depende de decisão à parte.

## T4.1–T4.3 — revisões e correções
- Revisão de telas (sonnet), medida em 1366, 768 e 375:
  - passou: história, foto inteira, revelação ao rolar, visualizador de fotos, galeria, abas, moderação, limites e respostas públicas sem PII;
  - corrigido: miniaturas bloqueadas pela CSP (`blob:`), contraste do título no celular e contador do menu depois da moderação.
- Auditoria de segurança: nada crítico nem alto; os 6 médios foram corrigidos no app e no SDK.
- Revisão de código: 2 altos e 8 médios, corrigidos no PR #99 do SDK (content-module 0.5.0, contracts 0.5.0, ui 0.7.0) e no app.
- Pendências que não bloqueiam:
  - contador "Publicados" do painel conta só os posts da equipe (precisa de PR no SDK);
  - alvos de toque < 44 px em botões e caixas de seleção do SDK;
  - nome do post na lista de denúncias;
  - `Retry-After` no 429 do limite diário;
  - objeto do bucket fica órfão quando a foto é apagada.

## Staging (ok do dono, 2026-12-02)
- PR #1 (`work/spec-008` → `staging`), CI verde, deploy dos 5 serviços ok.
- Conteúdo do cliente: só os 3 posts e as 5 fotos, importados por `syncNews`.
  - O pacote inteiro desfaria edições feitas no painel do staging (estadia, Nossa história, restaurante, redes); isso foi conferido por diferença das chaves antes.
  - O pacote foi copiado para o contêiner da api, porque o banco não é exposto, e apagado depois.
- Conferido no ar:
  - 5 fotos com 200 `image/webp`;
  - em 1366 e 375: modo história, barra de progresso, título legível, foto do fundador inteira (0,562 contra 0,563), legenda, visualizador de fotos e nada escondido depois de rolar;
  - 0 erros no console.
