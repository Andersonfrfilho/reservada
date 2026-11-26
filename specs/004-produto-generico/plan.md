# Plano — Spec 004 (produto genérico)

## Decisões

1. **Um deploy por empresa, um repositório para todas** (Anderson, 2026-11-26). Variáveis por deploy:
   `DEFAULT_TENANT_SLUG`, `PUBLIC_BASE_URL`, `SEED_OWNER_*`. O código continua multi-tenant no banco.
2. **Empresa = dado.** Tudo que hoje é constante de cliente vira campo do tenant (`tenants` e `siteSettings`), editável
   no painel. Campos novos em `siteSettings` (jsonb, sem DDL): `tagline`, `cityLabel`, `regionLabel`, `heroPhotoIds`,
   `galleryPhotoIds`, `brand { logoId, markId, lightId, faviconId }`. Campos que pedirem coluna/índice entram em migration
   **aditiva**.
3. **Imagens da empresa** (logos, favicon, fotos da vitrine e galeria) usam a loja de imagens já existente
   (`product_images`, bytea) atrás de uma porta `TenantMediaStore`; rota pública `/v1/public/:slug/media/:id` com
   `Cache-Control` e checagem de tipo por bytes (SVG só para logo/favicon, sanitizado: sem `script`, `on*`,
   `foreignObject`, `href` externo).
4. **Site descobre o tenant em runtime:** `GET /v1/public/site-config` devolve `{ tenantSlug }` a partir de
   `DEFAULT_TENANT_SLUG`; o bundle do site não tem slug.
5. **Selo de homologação genérico:** o servidor deixa de trocar arquivos por nome; `GET /v1/public/site-config` também diz
   `environment: 'staging' | 'production'`; painel e site sobrepõem o 🚧 ao logo (componente único por app). O favicon de
   homologação continua sendo trocado pelo servidor, mas a partir do favicon da empresa (sobreposição SVG gerada) ou do
   favicon padrão.
6. **Pacote da empresa** (`tenant-pack/v1`): schema zod em `apps/api/src/modules/tenantPack/`; importação pelos serviços
   (`tenantsService`, `siteSettingsService`, `packagesService`, `menuItemsService`, `faqService`, respostas rápidas do
   módulo, `notification` para textos, `TenantMediaStore`). Idempotente por chave natural (slug do tenant, nome do pacote,
   nome do prato, pergunta da FAQ, atalho). O exemplo versionado é a Pousada Exemplo em
   `apps/api/src/infra/database/tenant-packs/pousada-exemplo/`; o `make dev` importa esse pacote (o seed atual some).
7. **Extração do primeiro cliente:** um script único (não versionado depois) gera o pacote do primeiro cliente a partir
   do seed atual + fotos + logos, numa pasta **fora** do worktree (`~/Documents/personal/ada-technology/projetos-fechados/<cliente>/dados/`), e um
   teste local de equivalência importa esse pacote num banco descartável e compara com o seed antigo. Só depois o seed e
   os arquivos do cliente saem do repositório.
8. **Trava** `scripts/guard/forbiddenTerms.ts` + teste: lê termos de `FORBIDDEN_TERMS_FILE` (padrão
   `~/.config/reservada/forbidden-terms.txt`) ou `FORBIDDEN_TERMS` (CI); falha com a lista de arquivos e linhas (sem
   imprimir o termo por inteiro no CI). Padrões fixos genéricos versionados: nomes de arquivo comerciais.
9. **Histórico novo:** só no fim. Bundle completo (`git bundle create --all`) primeiro, guardado no privado; depois
   `git checkout --orphan public-main` do estado limpo, um commit, push para o repositório público. O repositório local
   passa a ter `origin` = público; as branches antigas ficam só no bundle.
10. **Documentos:** comerciais e protótipo vão para o privado. Specs 001–003 anonimizadas ("cliente piloto"), sem
    tabelas de preço/lucro. Regra comercial do `CLAUDE.md` vai para o privado (o repositório de regras `ia` é público:
    não vai para lá).

## Riscos

- Copy do site é extensa (≈32 arquivos): risco de esquecer texto → a trava (R5) com os termos reais pega.
- SVG enviado pelo painel é vetor de XSS → sanitização + `Content-Security-Policy` e `Content-Type` corretos na rota
  de mídia; preferir PNG/WebP para o favicon se a sanitização ficar frágil.
- Testes que importam `SEED_TENANT` mudam em massa (mecânico).
- Reescrever o histórico local afeta a outra sessão que usa `~/Documents/personal/reservada` (branch
  `feat/logo-staging`, já mergeada): avisar antes do corte.

## Modelos (model-economy)

| Fase | Modelo |
|---|---|
| 1 Dados da empresa em runtime (API + site + painel) | `sonnet` |
| 2 Marca por empresa e mídia | `sonnet` (sanitização de SVG 🧠 revisada por `security-reviewer`) |
| 3 Pacote da empresa + importação + extração do primeiro cliente | `sonnet` |
| 4 Limpeza (renomes, Pousada Exemplo nos testes/envs/e2e, specs anonimizadas) | `haiku` (T4.3 specs → `sonnet`) |
| 5 Trava + varredura independente | `sonnet`; varredura por `verifier` que não escreveu o código |
| 6 Publicação (bundle, histórico novo, repositório público) | orquestrador, com o OK final do Anderson |
