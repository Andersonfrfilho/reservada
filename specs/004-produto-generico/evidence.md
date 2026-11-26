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

## T2.2 (revisão de segurança pendente: acionar o `security-reviewer`)
- Painel → Site → Marca: logo, símbolo, versão clara e favicon (`POST/DELETE /v1/settings/brand/:slot`, `GET /v1/settings/brand`), só com `settings:manage` (dono e gerente; recepção recebe 403, sem token 401). IDs em `siteSettings.brand`; o formulário do Site não apaga a marca ao salvar; trocar ou remover apaga a imagem anterior do banco.
- Tipo sempre pelos bytes (nome e Content-Type declarado são ignorados): PNG, WebP, JPEG. Limite de 2 MB (raster) e 256 KB (SVG).
- **Decisão sobre SVG: aceito, por lista fechada que RECUSA (não "limpa")**, em `modules/media/svgSafety.ts`. Só passa documento que um tokenizador estrito reconhece inteiro: elementos e atributos de uma lista curta (sem `script`, `foreignObject`, `style`, `image`, `a`, `animate`/`set`); `href`/`xlink:href` só `#fragmento` local; `url(` só `url(#...)`; valores sem `&`, `\`, `javascript:`, `data:`, `@import`, `expression(`, `src(`; sem DOCTYPE, ENTITY, CDATA nem instrução de processamento; `xmlns` fixo; tags balanceadas, uma raiz, profundidade e contagem limitadas, UTF-8 estrito, sem bytes de controle. Comentários e a declaração XML são removidos e o que se grava é exatamente o texto validado (sem diferença entre validar e servir). Qualquer dúvida = 415 `BRAND_IMAGE_NOT_ALLOWED`. Defesa em profundidade: SVG sai da rota de mídia com `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; sandbox`, `Content-Disposition: inline`, `nosniff`; os apps só o usam em `<img>`. Ponto frágil a olhar na revisão: o tokenizador é escrito à mão (sem biblioteca de DOM); se o revisor não aceitar, o caminho de saída é recusar SVG (basta tirar `allowVector` em `brand.service.ts`).
- Testes de API (`brandUpload.test.ts`): 25 payloads maliciosos recusados no validador e no envio (script, `SCRIPT`, `svg:script`, `on*`, foreignObject, href javascript/externo/data, use externo, image externa, DOCTYPE/ENTITY, entidade numérica, CDATA, style com import/url externa/escape, animate, PI, comentário escondendo tag, duas raízes, raiz não-SVG, tags mal fechadas, atributo duplicado, namespace trocado, byte nulo); tipo falsificado (HTML e GIF com nome/Content-Type de PNG) 415; imagem de 2 MB + 1 recusada; slot inválido 404; 403/401; troca apaga a anterior; salvar o formulário preserva a marca.
- typecheck ok; test 211 pass; build ok; e2e 65/65 (novas: logo enviado aparece no painel, SVG com script recusado, SVG simples aceito).
