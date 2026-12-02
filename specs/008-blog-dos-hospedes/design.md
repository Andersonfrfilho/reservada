# Desenho — Spec 008, Fase 2 (posts da comunidade no content-module)

Revisão de arquitetura da T2.1 🧠 (architect, opus, 2026-12-02). É a fonte das tasks T2.1–T2.4. Paths relativos a
`adatechnology-packages/packages/`.

## Correções ao `plan.md`

1. `posts.status` é `varchar(12)` (0000_posts.sql:13) e `pending_review` tem 14 caracteres → 0002 alarga para
   `varchar(16)` (`SET DATA TYPE`, só metadado, sem reescrita).
2. Handler de rota não recebe `Request`: `RequestContext` só tem `headers` e `ip` (module-http/src/types.ts:52-66) → a
   porta recebe headers.
3. Rotas públicas ficam em `/public/posts` (publicRoutes.ts:55), não `/posts`.
4. `isEligible` vira `checkEligibility`, que devolve `referenceMonth` (mês da estadia, genérico no SDK).
5. Tabela nova `community_images`: sem ela o hóspede embute qualquer URL externa (pixel de rastreio, conteúdo sem
   moderação no modo `after`).

## 1. Migration 0002 (`0002_community.sql`, drizzle-kit + conferida à mão; só aditiva)

`content.posts`:

| Coluna | Tipo | Null/Default |
|---|---|---|
| `status` | `ALTER COLUMN … SET DATA TYPE varchar(16)` | — |
| `origin` | `varchar(12)` | `NOT NULL DEFAULT 'staff'` |
| `author_account_id` | `varchar(64)` | null |
| `author_display_name` | `varchar(80)` | null |
| `author_reference_month` | `varchar(7)` (`YYYY-MM`) | null — retrato da porta no 1º envio |
| `review_note` | `varchar(500)` | null |
| `terms_accepted_at` | `timestamptz` | null |
| `submitted_at` | `timestamptz` | null — ordem da fila de moderação |
| `pending_revision` | `jsonb` | null |

Índices: `idx_posts_company_origin_status_published (company_id, origin, status, published_at)`;
`idx_posts_community_author_created (company_id, author_account_id, created_at) WHERE origin = 'community'`;
`idx_posts_moderation_queue (company_id, submitted_at) WHERE status = 'pending_review' OR pending_revision IS NOT NULL`.
Sem CHECK nem enum nativo (§8).

`content.content_settings`: `company_id uuid PK`, `community_moderation varchar(8) NOT NULL DEFAULT 'before'`,
`community_daily_limit integer NOT NULL DEFAULT 3`, `max_images_per_post integer NOT NULL DEFAULT 12`,
`updated_at timestamptz NOT NULL DEFAULT now()`. Sem linha = `DEFAULT_CONTENT_SETTINGS`. Limite de fotos só vale para
post da comunidade.

`content.post_reports`: `id uuid PK DEFAULT gen_random_uuid()`, `company_id uuid NOT NULL`,
`post_id uuid NOT NULL REFERENCES posts(id)`, `reason varchar(300) NOT NULL`, `created_at timestamptz NOT NULL DEFAULT now()`,
`resolved_at timestamptz`, `resolved_by varchar(64)`; índice `(company_id, created_at) WHERE resolved_at IS NULL`.
Sem IP, sem identidade de quem denunciou.

`content.community_images`: `id uuid PK`, `company_id uuid NOT NULL`, `account_id varchar(64) NOT NULL`,
`storage_key varchar(512) NOT NULL`, `url varchar(2048) NOT NULL`, `created_at timestamptz NOT NULL DEFAULT now()`,
`UNIQUE (company_id, url)`, índice `(company_id, account_id, created_at)`.

**Revisão de post publicado = coluna `pending_revision` jsonb** `{ title, excerpt, body, state: 'pending'|'rejected',
submittedAt }`, validada por `communityRevisionSchema` na leitura. Linha separada colidiria com os índices únicos de
`slug`/`short_id` (schema.ts:52-53); com uma linha só, a checagem de dono e a aprovação são um UPDATE. O público lê só
as colunas vivas, então o publicado anterior fica no ar.

## 2. Contratos (`content-contracts`)

- `POST_STATUS` + `PENDING_REVIEW: 'pending_review'`, `REJECTED: 'rejected'`. `POST_ORIGIN = { STAFF, COMMUNITY }`.
  `COMMUNITY_MODERATION = { BEFORE: 'before', AFTER: 'after' }`.
- `PostCounts` + `pendingReview` (pending_review + revisões abertas) e `rejected`.
- `Post`/`PostSummary` (painel) + `origin`, `authorAccountId`, `authorDisplayName`, `authorReferenceMonth`, `reviewNote`,
  `termsAcceptedAt`, `submittedAt`, `pendingRevision: CommunityRevision | null`, `openReportCount`.
- `PublicPostSummary` + `origin`, `communityAuthor: { displayName; referenceMonth: string | null } | null`. **Nunca**
  `authorAccountId`, campos de revisão ou `pendingRevision`.
- `CommunityPost` (visão do próprio hóspede): id, shortId, slug, title, excerpt, body, coverImageUrl, status
  (`draft|pending_review|published|rejected`), displayName, reviewNote, pendingRevision, publishedAt, createdAt,
  updatedAt. Nunca vê `archived`.
- `ContentSettings`, `BulkModerationResult = { succeeded: string[]; failed: { id; code; message }[] }`, `PostReport`.

Schemas (`.strict()`):
- `communityDisplayNameSchema`: trim, 2–40; recusa `@`, 5+ dígitos seguidos e `http`.
- `createCommunityPostSchema {title, body, excerpt?, displayName?}` (sem capa/slug/tags/status; capa = 1ª imagem do corpo);
  `updateCommunityPostSchema` (tudo opcional); `submitCommunityPostSchema {termsAccepted: boolean}`.
- `rejectPostSchema {note 1..500}`, `unpublishCommunityPostSchema {note?}`,
  `bulkModerationSchema {action: approve|reject|unpublish|archive, ids uuid[1..100], note?}`.
- `contentSettingsSchema {communityModeration, communityDailyLimit 1..50, maxImagesPerPost 1..30}`.
- `createPostReportSchema {reason 3..300}`.
- `listPostsQuerySchema`/`listPublishedPostsQuerySchema` + `origin: staff|community|all`, **default `staff`** (consumidor
  atual vê o mesmo de hoje).
- `communityRevisionSchema`.

Erros (`ContentError` ganha `publicDetails` opcional; o filtro já suporta, errorFilter.ts:79):

| Classe | Código | HTTP | publicDetails |
|---|---|---|---|
| `CommunityUnauthenticatedError` | `CONTENT_COMMUNITY_UNAUTHENTICATED` | 401 | — |
| `CommunityAuthorNotEligibleError` | `CONTENT_COMMUNITY_AUTHOR_NOT_ELIGIBLE` | 403 | — |
| `CommunityDailyLimitError` | `CONTENT_COMMUNITY_DAILY_LIMIT` | 429 | `{limit, retryAfterSeconds}` |
| `CommunityTermsRequiredError` | `CONTENT_COMMUNITY_TERMS_REQUIRED` | 422 | — |
| `CommunityTooManyImagesError` | `CONTENT_COMMUNITY_TOO_MANY_IMAGES` | 422 | `{max}` |
| `CommunityImageNotAllowedError` | `CONTENT_COMMUNITY_IMAGE_NOT_ALLOWED` | 422 | — |
| `InvalidPostTransitionError` | `CONTENT_INVALID_TRANSITION` | 409 | `{from, action}` |
| `CommunityPostReadOnlyError` | `CONTENT_COMMUNITY_POST_READ_ONLY` | 409 | — |
| `ReportNotFoundError` | `CONTENT_REPORT_NOT_FOUND` | 404 | — |

Post de outro dono → `PostNotFoundError` 404 (não revela existência, errors.ts:34). `details` (log) só ids opacos.

`collectImageSources(document): string[]` em `markdown/`: imagens inline, `figure.image`, `gallery.images`. Puro, testado.

## 3. Porta e hooks

```ts
export type CommunityAuthorIdentity = { readonly companyId: string; readonly accountId: string; readonly defaultDisplayName: string }
export type CommunityEligibility = { readonly eligible: false } | { readonly eligible: true; readonly referenceMonth?: string }
export interface CommunityAuthorPort {
  resolveAuthor(params: { readonly headers: Readonly<Record<string, string>> }): Promise<CommunityAuthorIdentity | undefined>
  checkEligibility(params: { readonly companyId: string; readonly accountId: string }): Promise<CommunityEligibility>
}
```

- `ContentModuleProviders.communityAuthor?` + `communityStore?: CommunityStorePort` (padrão: `CommunityRepository`
  Drizzle quando há `db`).
- Sem a porta: nenhum use case/rota de comunidade, moderação, configuração ou denúncia (campos opcionais em `useCases`,
  como `uploadImage` sem storage, ContentModule.ts:149-155). Upload da comunidade exige também `imageStorage`.
- Hooks (só ids; falha suave como notifyPostChanged.ts):
  - `onCommunityPostSubmitted({ companyId, postId, authorAccountId, kind: 'new'|'revision', moderation })` → sino.
  - `onCommunityPostReviewed({ companyId, postId, authorAccountId, decision: approved|rejected|unpublished|archived,
    target: post|revision, actorUserId, statusBefore, statusAfter })` → e-mail ao hóspede e auditoria (origem painel).
  - `onPostReported({ companyId, postId, reportId })`.
  - `onPostChanged` continua em toda escrita (purga de cache; auditoria de origem hóspede).

## 4. Use cases

Toda requisição de comunidade passa por `ResolveCommunityAuthorUseCase.execute({ headers })` →
`CommunityAuthorContext { companyId, accountId, defaultDisplayName, referenceMonth? }`: sem sessão → 401; inelegível →
403. Toda busca usa `(companyId, id, authorAccountId)`; sem match → 404. Tipos em `use-cases/types/community.types.ts`.

T2.2 (hóspede):
- `ListOwnCommunityPosts {author, page, pageSize}` (sem arquivados); `GetOwnCommunityPost {author, id}`.
- `CreateCommunityPost {author, input}`: status `draft`, origin `community`, nome = `input.displayName ?? default`.
  Imagens: todo src deve existir em `community_images` da mesma (empresa, conta), senão `ImageNotAllowed`; contagem ≤
  `maxImagesPerPost`, senão `TooManyImages`. Limite diário numa transação: `pg_advisory_xact_lock(hashtext(companyId||':'||accountId))`,
  conta `origin='community' AND author_account_id=? AND created_at > now()-24h` (qualquer status, **arquivados
  inclusive**), depois insere. **Janela móvel de 24 h** (sem fuso, não se burla na meia-noite);
  `retryAfterSeconds` = created_at mais antigo da janela + 24 h − agora.
- `UpdateOwnCommunityPost {author, id, input}`: revalida imagens. `draft`/`rejected`/`pending_review` → colunas vivas, status
  igual. `published` + `before` → `pending_revision` `pending` + hook submitted (`revision`). `published` + `after` →
  colunas vivas + hook submitted (`revision`, `after`).
- `SubmitCommunityPost {author, id, termsAccepted}`: `!== true` → 422. Só de `draft`/`rejected` (senão 409). Grava
  `terms_accepted_at`, `submitted_at`, `author_reference_month` (se nulo), limpa `review_note`. `before` →
  `pending_review`; `after` → `published` (publishedAt=agora) **só vindo de `draft`**; de `rejected` sempre `pending_review`.
- `DeleteOwnCommunityPost {author, id}`: arquivo anonimizado — `archived`, `title='—'`, `body=''`, excerpt/capa/nome/
  `pending_revision`/`review_note` nulos; mantém `author_account_id` e `created_at` (limite) e reserva slug/shortId.
- `UploadCommunityImage {author, bytes, mimeType}`: validação do `UploadImageUseCase`; chave
  `content/community/<companyId>/<uuid>.<ext>`; registra em `community_images`; teto 24 h = `dailyLimit × maxImagesPerPost`.

T2.3 (equipe; `companyId`/`actorUserId` do `auth`; toda ação dispara `onCommunityPostReviewed` e `onPostChanged`):
- `ApproveCommunityPost`: `pending_review` → `published` (publishedAt=agora); `published` com revisão → copia a revisão
  para as colunas vivas e zera `pending_revision`; resto 409.
- `RejectCommunityPost {note}`: `pending_review` → `rejected` + nota; revisão pendente → `state='rejected'` + nota, post
  vivo continua.
- `UnpublishCommunityPost {note?}`: `published` → `rejected`. `ArchiveCommunityPost`: qualquer → `archived`.
- `ModerateCommunityPostsInBulk {action, ids, note?}` → `BulkModerationResult` com `Promise.allSettled`.
- `GetContentSettings` / `UpdateContentSettings` (upsert). `CreatePostReport {companyId, postId, reason}` (post da
  comunidade **e** público, senão 404). `ListPostReports {status: open|resolved, page, pageSize}`, `ResolvePostReport`.
- Trava nos use cases da equipe: `updatePost`, `publishPost`, `unpublishPost`, `saveAsTemplate`, `createFromTemplate`,
  `republishPost` em `origin=community` → `CommunityPostReadOnlyError`. `countPosts` + `pendingReview`, `rejected`.

Máquina de estados (comunidade):

| De | Editar (hóspede) | Enviar | Excluir (hóspede) | Aprovar | Recusar | Despublicar | Arquivar (equipe) |
|---|---|---|---|---|---|---|---|
| draft | draft | pending_review / published (after) | archived* | 409 | 409 | 409 | archived |
| pending_review | pending_review | 409 | archived* | published | rejected | 409 | archived |
| published | before: revisão · after: vivo | 409 | archived* | só revisão | só revisão | rejected | archived |
| rejected | rejected | pending_review | archived* | 409 | 409 | 409 | archived |
| archived | 404 | 404 | 404 | 409 | 409 | 409 | idempotente |

\* anonimizado.

## 5. Rotas (T2.4)

Comunidade (escopo `public`, autenticação pela porta no handler, `Cache-Control: no-store`; só com `communityAuthor`):
`GET/POST /community/posts` (`listOwnCommunityPosts`, `createCommunityPost`), `GET/PATCH/DELETE /community/posts/:id`
(`getOwnCommunityPost`, `updateOwnCommunityPost`, `deleteOwnCommunityPost`), `POST /community/posts/:id/submit`
(`submitCommunityPost`), `POST /community/images` (`uploadCommunityImage`, só com `imageStorage`).

Público: `GET /public/posts?origin=staff|community|all` (default `staff`); `GET /public/posts/:slug` serve as duas
origens; `POST /public/posts/:id/reports` → 202 `no-store` (`createPostReport`, só com `communityAuthor`). RSS/Atom só
equipe; sitemap com as duas.

Admin (`adminScopes`): `POST /posts/:id/approve`, `/posts/:id/reject`, `/posts/:id/unpublish-community`,
`POST /posts/moderation`, `GET/PUT /settings`, `GET /reports`, `POST /reports/:id/resolve`. `GET /posts` + filtro `origin`.

Rate limit fica no app: o módulo exporta `CONTENT_RATE_LIMITED_OPERATIONS = ['createCommunityPost',
'updateOwnCommunityPost','submitCommunityPost','uploadCommunityImage','createPostReport'] as const`; o app envolve esses
handlers da tabela de rotas (por IP e, na autoria, por conta). `Retry-After` é do app (o filtro não põe header); o 429
do módulo leva `retryAfterSeconds` em `publicDetails`.

OpenAPI: rotas da comunidade aparecem como `public` sem bloco de segurança (limite do module-http/openapi.ts:42); o
`summary` diz "exige a sessão do hóspede (CommunityAuthorPort)". Teste "toda rota no documento" estendido com módulo
completo (`communityAuthor` + `imageStorage` + feed).

## 6. Não fazer

- Deixar o drizzle-kit dropar e recriar `status` (tem de ser `SET DATA TYPE varchar(16)`; rodar `db:generate` de novo
  esperando `no_changes`). CHECK/enum nativo. Mexer em `postPublicCondition` (a lista `published|scheduled` já esconde os
  status novos, conditions.ts:68-77).
- Expor `authorAccountId`, `reviewNote`, `pendingRevision` ou `termsAcceptedAt` em `toPublic*`; logar nome exibido,
  título ou corpo.
- Default `origin=all` nas listas. Equipe editar, agendar ou virar modelo um post da comunidade.
- Checar elegibilidade só na criação (é em toda requisição). Contar o limite diário sem o advisory lock.
- Lacunas aceitas: imagens de posts anonimizados ficam no bucket (chaves em `community_images` para varredura futura);
  sem header `Retry-After` vindo do módulo.

## 7. Testes que provam as invariantes

1. Migration: linhas antigas leem `origin='staff'`; gravar `pending_review` funciona; 0002 duas vezes = no-op pelo journal.
2. `pending_review`/`rejected`/`draft` da comunidade fora de `/public/posts` e `/public/posts/:slug` (estender `isolation.test.ts`).
3. Publicado + revisão pendente: público lê o antigo; depois de aprovar, o novo.
4. Conta B em GET/PATCH/submit/DELETE do post de A → 404; outra empresa → 404.
5. `resolveAuthor` undefined → 401 em toda `/community/*`; `eligible:false` → 403 em toda (tabela de rotas).
6. Limite: 3 passam, 4º → 429 com `retryAfterSeconds`; excluir e criar → 429; 10 criações em paralelo → exatamente 3 (SQL).
7. Relógio fixo: 24 h + 1 s depois do mais antigo, criar volta a funcionar.
8. `termsAccepted:false`/ausente → 422 e nada muda no banco.
9. 13 imagens com limite 12 → 422; URL externa → 422 `IMAGE_NOT_ALLOWED`; URL de upload de outra conta → 422.
10. Modos: `before` → `pending_review`; `after` → `published`; `after` reenviando de `rejected` → `pending_review`.
11. Cada célula 409 da máquina de estados, gerada da tabela.
12. Lote com 1 id inválido de 3 → 2 ok, 1 falha com código; lote não aborta.
13. `updatePost`/`publishPost`/`saveAsTemplate` em post da comunidade → 409 `READ_ONLY`.
14. Denúncia em post da equipe ou da comunidade não publicado → 404; publicado → 202 + `onPostReported`.
15. PII: contrato público, meta do logger (espião no `LoggerPort`) e payload dos hooks sem `displayName`, `title`, `body`;
    contrato público sem `authorAccountId`.
16. Nome `a@b.com`, `11999998888`, `http://x` → 400.
17. Sem `communityAuthor`: tabela de rotas igual à de hoje (snapshot de operationIds); `useCases.createCommunityPost` indefinido.
18. Excluir: arquivado, corpo vazio, nome nulo, slug reservado; `GetOwnCommunityPost` → 404.
19. `collectImageSources` conta inline, figura e galeria.
20. OpenAPI: todo operationId do módulo completo aparece no documento.
