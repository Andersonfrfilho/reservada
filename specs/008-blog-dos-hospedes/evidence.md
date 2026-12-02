# Evidência — Spec 008

SDK: `adatechnology-packages-wt/content-photos` (branch `feat/content-photos`, base `origin/main` 67327c31).
App: `reservada-wt/spec-008` (branch `work/spec-008`, base `work/news-images` d4110cf).

## T1.1 — uploadImage genérico (haiku)
- SDK `59aa5d2f` `feat(content-module): generic uploadImage route…`: `POST /posts/images` (`uploadPostImage`), `UploadCoverImageUseCase` vira alias, `CONTENT_IMAGE` (= `COVER_IMAGE`), changeset minor.
- Gates: `pnpm run check` 0 erros; `bun test` 75 pass / 0 fail (route existe só com storage, PNG 201, SVG 400, OpenAPI lista `/v1/posts/images`).
- Limite de 1 MiB mantido (teto de corpo do `module-http`); a redução no navegador (T1.4) é quem faz foto de celular caber.

