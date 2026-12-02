# Plano — Spec 008

## Onde mora cada peça

Regra `code-standart.md` §2b: o que é de qualquer blog vai para o SDK (`adatechnology-packages`, trio de conteúdo); o
Reservada só configura e responde "quem pode postar".

| Peça | Pacote | Por quê |
|---|---|---|
| Figura com legenda, galeria, parser/renderer | `content-contracts` | Renderer seguro já mora lá (`markdown/renderHtml.ts`) |
| Upload genérico de imagem (`uploadImage`), limites | `content-module` | Hoje só existe `uploadCoverImage`, nome errado para foto do texto |
| Origem do post, autor da comunidade, status de moderação, configuração por empresa, denúncias | `content-module` | Blog com comunidade é genérico |
| Editor multi-foto, redução no navegador, tela cheia, abas, tela "Minhas histórias", fila de moderação | `content-ui` | Telas reaproveitáveis |
| Regra "já se hospedou", login do hóspede, ligação com a área do hóspede, sino, e-mail | Reservada | Lógica de produto |

## Modelo de dados (content-module, migration aditiva)

- `posts`: `origin varchar(12) not null default 'staff'` (`staff` | `community`), `author_account_id varchar(64)` (id opaco
  dado pelo app), `author_display_name varchar(80)`, `review_note varchar(500)`, `terms_accepted_at timestamptz`.
  Status ganha `pending_review` e `rejected` (varchar, sem enum — `code-standart.md` §8).
- `content_settings` (`company_id` pk, `community_moderation` `before`|`after` default `before`,
  `community_daily_limit` int default 3, `max_images_per_post` int default 12).
- `post_reports` (`id`, `company_id`, `post_id`, `reason varchar(300)`, `created_at`, `resolved_at`); sem IP gravado
  (rate limit fica no app).

Índice `(company_id, origin, status, published_at desc)` para as abas.

## Portas novas (o app implementa)

```ts
type CommunityAuthorPort = {
  // Resolve a conta logada a partir da requisição pública; undefined = anônimo.
  resolveAuthor(request: Request): Promise<{ accountId: string; companyId: string; defaultDisplayName: string } | undefined>
  // "Já se hospedou" no Reservada; outro produto decide a própria regra.
  isEligible(params: { companyId: string; accountId: string }): Promise<boolean>
}
```

`ContentHooks` ganha `onCommunityPostSubmitted` e `onCommunityPostReviewed` (o app manda sino e e-mail).

## Rotas novas

- Público autenticado (hóspede): `GET/POST /community/posts`, `PATCH/DELETE /community/posts/:id`,
  `POST /community/images`. Toda rota checa dono do objeto (BOLA) e elegibilidade.
- Público: `GET /posts?origin=staff|community`, `POST /posts/:id/reports`.
- Admin: `POST /posts/:id/approve`, `POST /posts/:id/reject` `{ note }`, `GET/PUT /settings`, `GET /reports`.
- Todas no OpenAPI gerado (já existe `openapi.ts`) e no teste de cobertura de rotas.

## Reservada

- `CommunityAuthorPort`: sessão da área do hóspede (`guestAuth`) → `guest_accounts.id`; elegível = reserva com
  `guest_account_id` = conta, `status = 'confirmed'`, `check_out < hoje` no fuso da empresa.
- Rate limit por IP e por conta nas rotas de autoria e denúncia (`security.md` §3).
- Sino da equipe e e-mail ao hóspede (aprovado / recusado) por modelo do módulo de notificação (`email-templates.md`).
- Painel: Novidades ganha filtro de origem, contador de pendentes e a configuração. Site: abas no blog. Área do hóspede:
  aba "Minhas histórias".
- Pacote da empresa: `news.json` aceita `origin` (sempre `staff` no import; comunidade não se importa).

## Riscos

- Conteúdo impróprio no site do cliente → padrão `aprovar antes`, denúncia, despublicar em um clique.
- Direito de imagem / LGPD → aceite de termos gravado com data, exclusão pelo próprio hóspede, nada de PII exposto.
- Abuso de envio → limite diário, limite de fotos, limite por IP, tamanho revalidado no servidor.
- Escopo comercial: blog de hóspedes não está no contrato do Pacote A nem no aditivo do Pacote C. Fechar a cobrança
  (aditivo) antes de ligar em produção.

## Estimativa

SDK formato de fotos 12–16 h · SDK comunidade 18–24 h · Reservada 14–18 h · verificação e revisão 6–8 h.
Total 50–66 h.
