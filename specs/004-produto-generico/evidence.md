# Evidência — Spec 004

## T1.1 (a6c8df8)
- typecheck ok; test 170 pass; build ok; e2e 62/62. Nota: e2e falhou 2x no passo "c" (cartão da reserva após o link do WhatsApp)
  na primeira bateria depois do restart do Docker e passou nas seguintes sem mudança de código; observar se reaparece.

## T1.2
- `tagline`, `cityLabel`, `regionLabel` em `siteSettings` (sem DDL), validados no PUT `/v1/settings/site`, expostos em `/v1/public/:slug/site`, editáveis em painel → Site → Apresentação.
- typecheck ok; test 171 pass; build ok; e2e 62/62.

## T1.3
- Site lê nome, frase, cidade e região do tenant (`useSiteIdentity`): hero, rodapé, redes, compartilhar, títulos, "Como chegar", distância, `.ics`; `index.html` neutro.
- Saiu a lista de destaques do hero (café colonial, piscina...), porque não há dado do tenant para ela; fica para a Fase 3 se o pacote precisar.
- Sobram só nomes de arquivo de logo (`logo-veinha*.svg`, favicon), tratados na Fase 2 (T2.3).
- typecheck ok; test 171 pass; build ok; e2e 62/62.

## T1.4
- Painel: nome do tenant vem da sessão (`staff.tenant.name`), some `TENANT_NAME`; "sítio" virou "estabelecimento" nos textos; título e alt de login neutros ("Reservada"). Placeholders já eram neutros. Sobram só os arquivos de logo (Fase 2).
- typecheck ok; test 171 pass; build ok; e2e 62/62 (o e2e de localização acompanha o novo título).

## T1.5
- Textos padrão do robô sem "sítio" ("assistente virtual", "pago no local"), erro de último dono e exemplo do catálogo (`tenantName` = "Pousada Exemplo") neutros.
- Título do feed de Novidades virou "Novidades": o módulo recebe o título fixo na criação (síncrona), então o nome do tenant não entra ali; o título da página de Novidades no site já usa o nome do tenant (T1.1).
- Textos já gravados no banco não mudam (o banco manda sobre o padrão).
- typecheck ok; test 171 pass; build ok; e2e 62/62.

## T2.1
- Porta `TenantMediaStore` (`modules/media/tenantMedia.store.ts`) com adaptador sobre `product_images` (sem DDL); leitura e remoção sempre filtradas pelo tenant.
- `GET /v1/public/:slug/media/:id`: `Cache-Control` (1 dia), `ETag` (304 com `If-None-Match`), `X-Content-Type-Options: nosniff`, tipo detectado pelos bytes na gravação; mídia de outro tenant ou slug inexistente = 404. SVG, quando existir (T2.2), sai com CSP `default-src 'none'; style-src 'unsafe-inline'; sandbox` e `Content-Disposition: inline`.
- typecheck ok; test 176 pass; build ok; e2e 62/62.
- Nota do e2e: o roteiro falhou por acúmulo de usuários de teste (`e2e-equipe-*`, 22 no banco de dev; o usuário recém-desativado sai da primeira página da lista) e uma vez no passo "c" (mesmo flake da T1.1). Removidos só os usuários de teste `e2e-equipe-*` do banco de dev; depois 62/62. Playwright 1.57.0 instalado em `~/.cache/reservada-playwright` (a instalação apagou do cache compartilhado o Chromium 1148 e o ffmpeg-1010, não usados mais por esta versão).
