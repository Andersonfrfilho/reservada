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

## T2.3 (revisão de segurança pendente: acionar o `security-reviewer`)
- Regra do dono aplicada: todo app usa de fallback o nome e a marca do produto ("Reservada" + assets neutros) e, quando a empresa configurou, o nome e a marca dela. Enquanto `site-config`/site carregam (ou falham), site e painel mostram "Reservada" e os assets padrão: título da aba (`Reservada` / `Painel — Reservada`, trocados pelo nome da empresa quando chega), topbar, login do painel (logo e `alt`), rodapé, favicon, aviso embutido (`aviso.js` usa o logo da empresa ou `/reservas/logo.svg`). `DEFAULT_SITE_NAME` passou de "Reservas" para "Reservada". A marca é da empresa (tenant), não de unidade: `siteSettings.brand` fica no tenant, deixando filiais (spec 005) livres para herdar ou sobrescrever.
- Assets padrão desenhados à mão, neutros, sem marca de terceiros: `logo.svg`, `logo-mark.svg`, `logo-light.svg`, `favicon.svg` em `apps/frontend-site/public/` e `apps/frontend-panel/public/` (assets/ no painel).
- Componente único por app (`components/BrandImage.tsx` no site, `ui/BrandImage.tsx` no painel) desenha o logo da empresa ou o padrão e, fora de produção (`site-config.environment !== 'production'`), sobrepõe o 🚧 em SVG, proporcional ao logo. Em produção devolve só a `<img>`. Regra por slot: slot vazio usa o padrão do mesmo slot (a versão clara não herda o logo escuro).
- Favicon de homologação gerado pelo servidor (`infra/http/stagingFavicon.ts`): SVG com o favicon da empresa (ou o padrão) embutido por data URI e o 🚧 por cima, sob CSP `default-src 'none'; img-src data:; sandbox`. Em produção, o favicon da empresa sai direto (SVG sob CSP com sandbox) ou o padrão. `staticFiles.ts` não mapeia mais nome de arquivo nenhum; `scripts/brand/buildStagingBrand.ts` removido (o servidor gera o que ele gerava). Links de ícone sem `type`, porque o favicon da empresa pode ser PNG/WebP.
- Removidos do repositório (apps/): os logos do primeiro cliente e os `favicon-staging.svg` nos dois apps, `favicon.svg` antigo (substituído pelo padrão). Conferido por hash antes de apagar: os 8 arquivos de marca (3 logos e favicon do site, 3 logos e favicon do painel; 3 hashes distintos) estão no pacote privado em `tenant-pack/brand/{site,panel}`; as variantes `-staging` eram geradas e o servidor as gera agora. Nada precisou ser copiado.
- Testes: `staticFiles.test.ts` reescrito (favicon padrão/da empresa, produção e homologação, sem URL externa, logo igual nos dois ambientes). E2E novo (`scripts/e2e/brandChecks.mjs`): sem dados da empresa (site-config bloqueado) site e painel mostram "Reservada" e a marca padrão; com marca enviada o endpoint público devolve as URLs, o site mostra o logo e o nome da empresa no título, o painel mostra o símbolo e `Painel — <nome>`; selo 🚧 visível fora de produção e ausente com `environment: production` (rota interceptada); favicon de homologação com 🚧. Uploads removidos no fim do roteiro.
- typecheck ok; test 212 pass; build ok; e2e 73/73.
- Nota de processo: uma rodada de testes ficou presa por um `bun test` antigo da própria sessão ainda segurando o banco `reservada_sdk_test` (20 a 41 falhas de schema); matei só esse processo e a suíte voltou a 212/212.

## T2.4
- Painel → Site → Fotos: enviar, ordenar (botões) e remover, em duas áreas: foto de abertura (`siteSettings.heroPhotoIds`, até 5; a primeira é o fundo do topo) e galeria (`galleryPhotoIds`, até 24). Rotas `GET/POST/PUT /v1/settings/photos[/:kind]` e `DELETE .../:kind/:id`, só com `settings:manage`; só PNG/WebP/JPEG (SVG recusado nas fotos), 2 MB; reordenar exige exatamente as fotos atuais. Escrita sob trava de linha do tenant (`TenantsService.mutateSiteSettings`, transação com `FOR UPDATE`): envios simultâneos ficam todos (teste com 3 envios em paralelo); salvar o formulário do Site preserva marca e fotos.
- Site lê as fotos do endpoint público (`photos.hero`, `photos.gallery`). Sem foto configurada o bloco some: sem `<img>` no topo, sem seção Galeria, sem imagem lateral de Eventos e do Restaurante (usam as duas primeiras da galeria quando existem), cartões e página de detalhe sem carrossel/mosaico, cartão de reserva da conta sem imagem. Todas as fotos fixas do primeiro cliente saíram do código (`offerPhotos.constant.ts` ficou só com rótulos; `buildOffers` usa só a foto do item do catálogo ou dos pratos).
- Removidos: `apps/frontend-site/public/photos/` (25 arquivos) e `seed-data/photos/` (5). Conferido por hash antes: todos estão no pacote privado em `tenant-pack/photos`; nada precisou ser copiado. O seed do protótipo (que lia as 5 fotos de chalé) agora cria os chalés sem foto; o seed inteiro sai na Fase 3.
- E2E (`photoChecks.mjs`): sem fotos a landing não tem foto de abertura, galeria nem imagem de outro cliente; fotos enviadas pelo painel (abertura e 2 na galeria, ordem trocada) aparecem na landing; fotos removidas no fim.
- typecheck ok; test 221 pass; build ok; e2e 76/76. Flakes do ambiente vistos nas rodadas de e2e (sem mudança de código entre elas): passo "c" (cartão da reserva após o link do WhatsApp, o mesmo da T1.1) em 4 de 8 rodadas na Fase 2, e um `ERR_NETWORK_CHANGED` da fonte do Google no console. Cada um passou na rodada seguinte.

## Correções da revisão de segurança (T2.1/T2.2, APPROVE) — fecham a Fase 2
- **Dimensões**: `modules/media/imageDimensions.ts` lê largura e altura só do cabeçalho (PNG IHDR; JPEG SOF; WebP VP8, VP8L e VP8X) e a gravação de mídia da empresa (marca e fotos) recusa lado acima de 4096 px ou mais de 16 megapixels com `IMAGE_DIMENSIONS_NOT_ALLOWED` (413, mensagem clara); cabeçalho ilegível também é recusado (antes de aceitar às cegas). Testes com cabeçalho forjado gigante em PNG (inclusive 4 bilhões de largura), JPEG e os três tipos de WebP, mais os casos de borda aceitos (4096 × 3906 ≈ 16 Mpx); via API a recusa é 413 e nada fica gravado.
- **Atomicidade**: `BrandService` (e o novo `SitePhotosService`) gravam a imagem, apontam o slot e apagam a anterior numa transação sob `SELECT … FOR UPDATE` da linha do tenant (`TenantsService.mutateSiteSettings`; a porta `TenantMediaStore` aceita o executor da transação). Teste concorrente: logo e símbolo enviados juntos ficam os dois; três envios no mesmo slot terminam com uma imagem só; em ambos a contagem de linhas em `product_images` confere (nenhuma órfã).
- **SVG `<use>`**: no máximo 20 por documento, e nenhum aponta para elemento que contém `<use>` (nem para outro `<use>`, nem para o grupo que o contém). Testes: 4 payloads recusados e o caso de 20 aceito.
- **Cache da mídia pública**: mantido em 24 h (`Cache-Control: public, max-age=86400`, com ETag). Imagem removida ou trocada pode continuar em cache de navegador/CDN por até 24 h; as URLs mudam a cada envio (o id é novo), então só a imagem removida fica visível além do prazo, nunca a nova trocada por velha.
- typecheck ok; test 245 pass; build ok; e2e 76/76.
