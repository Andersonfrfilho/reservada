# CLAUDE.md — reservada

Contexto do projeto para a I.A. Atualizar ao fim de toda mudança de arquitetura, rota nova ou regra de negócio
(§14 do `code-standart.md`).

## O que é

Atendimento por WhatsApp + agenda de reservas para hospedagem rural, restaurante e locação de espaço para eventos.
**Produto genérico da Ada** (regra global `~/.claude/rules/rules/generic-products.md`): um repositório para todas as
empresas, um deploy por empresa. Tudo o que é da empresa (nome, marca, fotos, textos, links, localização, horário,
catálogo, FAQ) é dado no banco, editável no painel; o deploy só diz qual é a empresa (`DEFAULT_TENANT_SLUG`, exposto em
runtime por `GET /v1/public/site-config`). Sem configuração, site e painel mostram o nome e a marca do produto
("Reservada"). Em dev a empresa é a **Pousada Exemplo** (fictícia).

## Estado

- **Spec 002 (Pacote A)** implementada (`specs/002-pacote-a/`): robô WhatsApp, painel, site (formulário, área do hóspede,
  aviso do site, `aviso.js`). Contrato da API em `specs/002-pacote-a/api-contract.md`.
- **Spec 003 (migração para os SDKs)** concluída até a T4.2 (`specs/003-migracao-sdks/`; evidência em `evidence.md`,
  lacunas dos SDKs em `design-fase1.md`). Pendente: T4.3 (Railway staging, só com OK do Anderson; roteiro em `plan.md`
  § "Decisão: migrations destrutivas": `pg_dump` antes, histórico de conversas descartado por decisão do dono).
- **Spec 004 (produto genérico)** em execução (`specs/004-produto-generico/`): fases 1–4 feitas (empresa como dado, marca,
  pacote da empresa, limpeza do repositório); faltam a trava contra vazamento (Fase 5) e a publicação (Fase 6).
- **Spec 006 (regras de pacote, unidades, conteúdo rico, Nossa história)** implementada (`specs/006-regras-de-pacote/spec.md`).
- Spec 005 (filiais) e spec 001 (desenho do produto inteiro, Pacotes B e C, com perguntas abertas) ainda não executadas.

## Como rodar (local)

```bash
make install && make dev       # Postgres (compose -p reservada, porta 5442) + migration + seed
make api                       # API em http://localhost:4100 (serve o site em /, /painel e /v1 já compilados)
make panel / make site         # Vite com hot reload em 5180 / 5181 (proxy /v1 → 4100)
make test ENV=test             # bun test (banco reservada_test); sem ENV=test o Makefile exporta o env.dev
make tenant-import PACK=<dir> [DATABASE_URL=<url>] [DRY_RUN=1] [CONFIRM=1]   # importa o pacote (idempotente, com relatório); sem CONFIRM=1 só mostra o destino
make e2e                       # roteiro Playwright (scripts/e2e/README.md)
make demo-seed TENANT=<slug> [FUTURE_BLOCKING=1] [DATABASE_URL=<url>]   # atividade fictícia numa empresa existente (clientes, reservas, pedidos, 15 conversas, avisos)
make demo-clear TENANT=<slug>  # remove exatamente isso (achado pelos telefones DDD 00 `5500900003xxx`); no contêiner: bun src/infra/database/demoData/demoSeed.ts --tenant <slug>
```

Dados de demonstração (`apps/api/src/infra/database/demoData/`): sem tabela nem coluna de marcação, o escopo é o telefone fictício (clientes `5500900003001..020`, conversas de teste com `0` na frente `..021..035`);
conversas passam pelo mesmo caminho do simulador (o robô real responde; o processo força `WHATSAPP_MODE=simulator` e recusa `APP_ENV=production`), depois ganham horários nos últimos dias. Sem `--future-blocking` nenhuma reserva futura segura data
(só recusada/cancelada). Rodar duas vezes não duplica (avisa e para); `demo-clear` apaga conversas, reservas, pedidos, clientes, contatos e avisos (por link) dessa faixa e nada mais. Teste: `src/test/demoData.test.ts` (banco privado, descartado).

Login de dev: `dono@exemplo.local` / `exemplo-dev-2026` (empresa de demonstração "Pousada Exemplo", slug `pousada-exemplo`). Servidor local extra na porta 4120 (`bun src/main.ts` com `envs/env.dev` e `DATABASE_URL`/`DEFAULT_TENANT_SLUG` de outro banco, só para demonstrar um pacote de empresa real ao dono): depois de `make build`, reiniciar o processo para pegar código novo da API. `WHATSAPP_MODE=simulator` em dev: nada sai para a
Meta; o simulador é o do `conversations-ui`, em tela dividida ao lado da conversa (Conversas → "Novo contato de teste"). Em staging/produção `WHATSAPP_MODE=meta` exige
`META_APP_SECRET`, `META_VERIFY_TOKEN`, `META_ACCESS_TOKEN`, `META_PHONE_NUMBER_ID` (boot falha sem eles).

## Arquitetura (Pacote A)

- Um serviço só: `apps/api` (Bun.serve) serve a API `/v1`, o painel (`/painel`), o site (`/`, ou `SITE_BASE_PATH`) e `/aviso.js`. Prioridade de rota: `/v1`, `/painel`, `/aviso.js` e `/v1/*` desconhecido (404) antes do SPA do site. `/reservas/*` responde 301 para o caminho novo (preserva a query) quando `SITE_BASE_PATH` não é `/reservas`.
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
- SDKs da casa (versões exatas, todas do npm; sem sobreposição local de `dist`): api — `catalog-contracts` 0.3.0, `catalog-module` 0.4.0, `content-contracts` 0.2.0,
  `content-module` 0.2.0, `customer-contracts` 0.1.1, `customer-module` 0.1.3, `document-intake` 0.2.0, `login-lockout` 0.2.0, `meta-whatsapp-contracts` 0.13.0,
  `meta-whatsapp-module` 0.16.0, `module-http` 0.3.0, `notification-module` 0.7.0, `secret-envelope` 0.1.0, `user-contracts` 0.6.0, `user-module` 0.6.0; painel — `content-contracts` 0.2.0, `content-ui` 0.4.0,
  `conversations-ui` 0.23.0, `customers-ui` 0.2.0, `document-intake` 0.2.0, `image-editor-ui` 0.2.0, `meta-whatsapp-contracts` 0.13.0, `notification-client` 0.5.0,
  `notification-ui` 0.8.0, `products-ui` 0.6.0, `site-preview-ui` 0.1.0, `user-ui` 0.7.0; site — `content-contracts` 0.2.0, `content-ui` 0.4.0, `document-intake` 0.2.0, `site-preview-ui` 0.1.0. Histórico: em 2026-11-26 o `dist` dos PRs #33-#41 do SDK ficou sobreposto
  em `node_modules` até a publicação; foi removido no mesmo dia (`node_modules` recriado, `bun install --frozen-lockfile` passa).
- Respostas rápidas (`meta-whatsapp-module` 0.14.0): rotas `/v1/whatsapp/quick-replies` (`modules/whatsapp/quickRepliesHttp.ts`, no `combineModuleHttp`);
  leitura com `conversations:manage`, escrita só com `bot:manage` (dono e gerente). Painel: picker na conversa e Robô → Respostas rápidas
  (`QuickRepliesWorkspace`). As respostas iniciais vêm do pacote da empresa (`quickReplies.json`, idempotente por atalho). Só texto.
- Grafos do robô: cada um nasce com `seedVersion` (`v1-` + hash do conteúdo) e `ensureBotFlows` chama `flows.reseed` no boot; `syncFaqRoutes` faz o mesmo ao mudar a
  FAQ. Grafo que o dono editou no painel nunca é tocado; os criados antes do campo contam como editados (passo único de recriação em `evidence.md`).
- Localização do estabelecimento ("Como chegar"): o dono cola link do Google Maps (allowlist estrita) ou lat/lng em Painel > Site;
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
  `PUBLIC_BASE_URL`). `GET <base do site>/sitemap.xml` (`modules/content/sitemap.ts`, tratado em `main.ts` antes do estático) junta as
  páginas do site e os posts. Painel: `/painel/novidades` (`NewsPage`, `ContentWorkspace`). Site: `/novidades` (lista, `?page=`,
  `?tag=`) e `/novidades/:slug` (`frontend-site/src/news/`, `buildPostMeta` no `<head>`), link no topo e no rodapé. Os posts do pacote
  (`news.json`: `slug`, `title`, `excerpt`, `body` em markdown, `tags`, `authorName`, `coverFile` em `photos/`, `coverAlt`, `publishedAt`
  ISO com fuso, `status` `published|draft`) entram pelo `content-module` (`tenantPack.newsSync.ts`), idempotentes por slug com relatório
  criado/atualizado/inalterado; capa enviada só quando o post ainda não tem. O `newsPost` do `tenant.json` segue aceito (sempre rascunho).
- Textos do robô e a resposta sugerida da reserva = modelos do `notification-module` (`modules/notification/`; padrão em
  `bot/shared/botTexts.constant.ts` com `{{…}}`). Painel: Robô → Textos (`TemplateDefinitionsEditor`). Os nós dos fluxos
  levam `{{botText_<chave>}}`, resolvido por empresa em `resolveVariables`; erros por tipo de pergunta, handoff e
  `text_too_long` e o rótulo do botão do menu (`menu_button`) também são editáveis.
- Robô (decisões do dono, 2026-11-26): hospedagem e eventos perguntam datas e pessoas antes de listar pacotes e só
  mostram os que comportam o grupo; menu tem "Ver no site" (`PUBLIC_BASE_URL` + base do site + `/produtos`). Nunca prometer
  disponibilidade nem pagamento online (conforme o escopo contratado): valor é "Diária a partir de …, valor final confirmado pela
  equipe". Grafos que o dono editou mandam sobre o seed; os que ninguém editou são atualizados no boot (reseed, ver "Grafos do robô" abaixo).
- Reserva do WhatsApp na área do hóspede (2026-11-26): o robô cria um token de uso único (hash em `reservation_claim_tokens`, 30 dias) e o texto
  `reservation_confirmed` leva `{{reservationClaimUrl}}` (`PUBLIC_BASE_URL<base>/conta?vincular=<token>`). O site lê o token só em memória,
  tira da URL (`history.replaceState`) e, com o hóspede logado, chama `POST /v1/public/:slug/guests/me/reservations/claim` `{ token }`
  (404 genérico, 409 se a reserva é de outra conta, 401 sem login, rate limit). Nunca ligar reserva por telefone digitado no cadastro.
- IP do cliente (rate limit): `TRUSTED_PROXY_HEADER` (`none` padrão, `x-real-ip`, `x-forwarded-for` = último salto) em `infra/http/clientIp.ts`; staging e
  produção usam `x-real-ip` (a borda do Railway sobrescreve; confirmar no staging, ver `evidence.md`). Telefone: `canonicalPhone` (com/sem o nono dígito) liga reserva e conversa.
- Força bruta (2026-11-27, migration 0018 `auth_lockouts`): bloqueio progressivo e persistido por conta, conhecida ou não (HMAC do telefone canônico / e-mail, nunca em claro; migration 0022 `login_lockouts`, tabela do SDK; a `auth_lockouts` da 0018 ficou sem uso e intacta, sem apagar): 5 falhas → 15 min, depois 30, 60 … até 24 h; zera no acerto, no desbloqueio do dono e após 24 h sem falha (`modules/security/loginLockout.service.ts`, fino: sujeito por empresa e `LoginLockedError` → 429 `RateLimitedError`). Vale para o login e o cadastro do hóspede e para o login do painel (a escalada vem do SDK `@adatechnology/login-lockout` 0.2.0; o `user-module` do painel segue com o bloqueio fixo de 15 min dele, e o app soma a escalada por cima). A falha que trava já responde 429 com `Retry-After` e a mensagem "Muitas tentativas. Tente de novo em X min." (`describeWait`); os dois fronts só exibem `error.message`. Auditoria: `guest.login_failed`, `guest.locked`, `staff.lockout` (ator desconhecido, alvo = id da conta ou telefone/e-mail mascarado, IP). Tetos por IP no router: `/v1/public/*` 600/min e `/v1/auth/*` 120/min. IP do cliente só vira chave se for endereço válido (IPv6 por /64).
- Horário do pedido antecipado aceita `12`, `12h`, `12h30`, `12:30` (nó de texto + `parseClockTime` + ação `normalize_order_time`).
- Migrations do app (`apps/api/drizzle`, 0000–0023 (0023 = unidades e regras de pacote, com gatilho e exclusão escritos à mão no fim do SQL gerado), todas com snapshot e entrada no journal; `make db-migrate`): 0012 mesa, 0013 exceções de horário, 0014 perfil e certificado da empresa,
  0015 `media_versions`, 0016 `whatsapp_media_objects` e as tabelas da figurinha (`IF NOT EXISTS`, idempotente em bancos que já as tinham), 0017 `reservation_companions`, 0018 `auth_lockouts`, 0019 `guest_reschedule` (`tenants.guest_reschedule_min_days`/`_max_changes`, `reservations.guest_reschedule_count`), 0021 `reservation_company_billing`. Não há mais tabela criada fora do journal (`ensure*Table` removidos).
  Os SDKs rodam as próprias migrations antes (`runMigrations`). Para gerar: `cd apps/api && bunx drizzle-kit generate --name <nome>`.
- Editor de foto (2026-11-26): `@adatechnology/image-editor-ui` 0.2.0 (npm, declarado no `package.json` do painel).
  Versões de foto em `media_versions` (original intacta, `is_current`, texto alternativo e ponto focal): `POST /v1/settings/photos/:kind/:id/versions` e `/revert`; `GET /v1/public/:slug/site` traz `photoDetails`
  e o site aplica `object-position`. Painel: `PhotoEditorDialog` em Fotos do site, Marca, Minha foto e Usuários.
- Empresa (2026-11-26): página `/painel/empresa` com abas Identificação, Contato e endereço, Marca, Horário e Certificado (`CompanyPage`); `/v1/company*` exige a permissão `company:manage` (só o dono; a aba Horário também abre para o gerente). Nome fantasia = `tenants.name`; razão social, CNPJ (`isValidCnpj`, módulo puro compartilhado `shared/text/cnpj.ts`), inscrições, contato e endereço em `company_profiles`; cores e par de fontes em `site_settings.theme` (catálogo fechado `FONT_PAIRS`; vazio = visual do produto; o site e o painel aplicam em runtime por `applyTheme`, vindo de `theme` em `GET /v1/public/:slug/site`; cor principal = `--teal-dark`, apoio = `--peach`, contraste ≥ 4,5:1 conferido no servidor). Certificado A1 (.pfx/.p12): `PUT /v1/company/certificate` (multipart `file` + `password`) abre o PKCS#12 (`node-forge`), guarda arquivo e senha cifrados no `@adatechnology/secret-envelope` (AAD por empresa e campo) em `company_certificates`; a senha nunca volta. Chave: `SECRET_ENVELOPE_KEY` (32 bytes em base64, obrigatória fora de `NODE_ENV=test`) e `SECRET_ENVELOPE_KEY_ID`. Aviso de vencimento (30/7/1 dias e vencido, uma vez por marco) em `CertificateExpiryCheck` (laço diário com trava consultiva no Postgres); o envio ao dono é `notifyOwnersOfCertificate`, ainda sem o `notifyStaff` do painel ligado. O certificado serve à NFS-e (pacote futuro).
- Paletas para teste (2026-11-27): `site_settings.themePresets` (lista de `{id, label, tokens}`; tokens `primaryColor`, `accentColor`, `backgroundColor`, `surfaceColor`, `inkColor`, opcionais `lineColor`, `onPrimaryColor`; validação e contraste ≥ 4,5:1 por par em `modules/company/themePresets.ts`). Vêm do pacote (`tenant.json` → `siteSettings.themePresets`) ou de `PUT /v1/company/theme-presets`; `POST /v1/company/theme-presets/:presetId/apply` copia as cores para o tema real (fontes ficam) e `DELETE` remove. `ThemeSettings` ganhou as mesmas cores extras (mapeadas em `applyTheme`: fundo = `--cream`, `--surface`, `--ink`, `--line`, `--on-primary`; fundo escuro ativa `--accent-text`/`--on-light`). A API só manda `themePresets` no site fora de produção; o site mostra o botão flutuante "Testar cores" (`ThemePresetSwitcher`, folha própria por cima do tema salvo, `localStorage`, `?tema=<id>`) só quando `environment` não é `production`. Painel: Empresa > Marca > "Paletas para teste". Parâmetro de rota com nome `id` precisa ser UUID (router): use outro nome.
- Marca por empresa (spec 004): logo, símbolo, versão clara e favicon enviados em Painel > Empresa > Marca (`/v1/settings/brand`), fotos de abertura e galeria em
  Site > Fotos (`/v1/settings/photos`); ficam em `product_images` pelo `TenantMediaStore`, servidas por `/v1/public/:slug/media/:id` (cache, ETag, tipo pelos bytes;
  SVG só por lista fechada que recusa, `modules/media/svgSafety.ts`). Sem marca configurada vale a marca padrão do produto. Logo e favicon são sempre os da empresa (ou o padrão): nenhum selo, nenhuma variante gerada.
  Fora de produção, uma faixa fixa no topo do site e do painel (`EnvironmentBanner`, `role=status`) avisa "Ambiente de homologação — dados de teste".
- Conta do hóspede com **e-mail + senha** (decisão do dono, 2026-11-27, migration 0020): cadastro = nome, telefone, CPF, e-mail e senha (`POST /guests`,
  min. 8 caracteres, recusa senhas comuns e igual ao telefone/e-mail, argon2id via `Bun.password` como o `user-module`); login = **e-mail ou telefone + senha**
  (`POST /guests/login {identifier, password}`). Telefone + CPF **não entra mais**: o CPF só identifica reservas (HMAC-SHA256 com `GUEST_IDENTITY_PEPPER`, obrigatório
  fora de `NODE_ENV=test`, + 3 últimos dígitos) e libera a criação da senha de conta antiga. Reserva do site sem sessão liga a reserva à conta pelo telefone+CPF
  (cria a conta sem senha se for nova) e **não abre sessão**. Conta sem senha: o login por telefone responde 401 `GUEST_PASSWORD_SETUP_REQUIRED` e a tela pede
  "Crie sua senha" (`POST /guests/password-setup {phone, cpf, password, email}`, CPF conferido uma vez sob o mesmo bloqueio). E-mail confirmado por link de uso único
  de 24 h (`POST /guests/email/confirm`, `POST /guests/me/email/resend`); a conta funciona antes de confirmar (faixa no site). "Esqueci minha senha": `POST
  /guests/password-reset/request` (sempre 202; sem e-mail cadastrado a tela manda falar com a equipe pelo WhatsApp) e `/confirm` (link de 1 h, uso único, encerra as sessões,
  confirma o e-mail e levanta o bloqueio). Tokens em `auth_tokens` só como SHA-256 (`modules/mail/authTokens.service.ts`). Bloqueio progressivo igual ao do painel,
  por e-mail (`email:<endereço>`) ou telefone; erro genérico "E-mail, telefone ou senha não conferem". Código: `modules/guests/guestPasswordAuth.service.ts`,
  `guestAuth.routes.ts`, `guestPassword.ts`. Reserva feita pelo WhatsApp continua ligada por link (claim), agora só de dentro da conta logada.
- E-mail pelo SDK da casa (2026-11-27): canal `email` do `notification-module` com `@adatechnology/email-provider` (Resend por HTTP, ou SMTP/Mailpit local). Env:
  `EMAIL_MODE=test|live` (padrão `test`; `live` exige `EMAIL_FROM` e `RESEND_API_KEY` ou `SMTP_URL`, senão o boot falha), `EMAIL_PROVIDER=resend|smtp`, `RESEND_API_KEY`, `SMTP_URL`,
  `EMAIL_FROM`, `EMAIL_REPLY_TO`. Em `test` nada sai do servidor: o driver `capture` grava a mensagem renderizada em `email_outbox`; o painel mostra em Robô > Envios
  ("Capturado (teste)" + "Ver o e-mail"). Modelos: 13 arquivos `.html` em `modules/mail/templates/` (+ `mailTemplates.json` com rótulo, assunto e variáveis), gravados no módulo por
  `make mail-templates` (idempotente; `UPDATE=1 CONFIRM=1` grava versão nova por cima do editado) e editáveis em Robô > E-mails (editor do módulo). Renderer próprio
  (`emailRenderer.ts`): escapa só os valores, recusa modelo inseguro (nunca envia), HTML vindo do sistema só pelas variáveis `logoHtml`, `buttonHtml`, `footerHtml` (cor da
  empresa, logo por `cid:logo`, botões); anexos por URL assinada de vida curta (`/v1/mail-assets/{logo|calendar}/:id`, `.ics` da reserva). Eventos (`mailEvents.ts`): pré-reserva
  recebida/nova pré-reserva, confirmada (com .ics e "Como chegar"), data alterada, cancelada/recusada (por mudança de status, chave de idempotência por reserva+status), alerta de
  bloqueio de acesso; jobs (`mailJobs.ts`, a cada 5 min, chave por reserva ou por dia): lembrete 2 dias antes, avaliação 1 dia após a saída (só com `siteSettings.reviewUrl`),
  resumo diário a partir das 7h (America/Sao_Paulo). Equipe = dono e gerente; cada um desliga em `PUT /notification-preferences` (categoria `mail_staff`). Painel: "Esqueci minha
  senha" (`/v1/auth/password-reset/*`, `user-module` + hook `onPasswordResetRequested`). Dados demo (telefone 5500900003…) nunca geram e-mail. Histórico/reenvio: `GET /v1/message-history`,
  `POST /v1/message-history/resend` (nova tentativa ligada à original, chave `resend:<notificação>:<n>`, auditoria `message.resent`; links de segurança não reenviam).
- E-mail fora de produção sai marcado (2026-11-27; `APP_ENV` decide, produção limpa, sem env nova): `withEnvironmentMark` (`modules/mail/mailEnvironmentMark.ts`) envolve o driver escolhido em `selectEmailDriver` (captura e live) e, para `APP_ENV` ≠ `production`, prefixa o assunto com "[Teste] " (uma vez só, também no reenvio), põe a faixa âmbar "Ambiente de homologação — dados de teste" (tabela e estilo inline, mesmas cores da `EnvironmentBanner` do painel) no topo do corpo HTML e `[Ambiente de homologação — dados de teste]` na primeira linha do texto, e soma a tag `env=<APP_ENV>` e o cabeçalho `X-Environment`. A prévia (`POST /v1/mail-templates/preview`, `isEnvironmentMarked`) aplica a MESMA função, então prévia = enviado. Nome do remetente (`EMAIL_FROM`, ex. "… [Teste] <…>") é do dono, por variável no staging. A tag `template=<chave>` e o `markEmailForEnvironment` oficial vêm do PR adatechnology-packages#48 (notification-contracts/email-provider/notification-module, não publicado): até publicar, a cópia local faz a marca e o provedor publicado (0.1.6) ainda ignora `tags`/`headers`. Testes: `mailEnvironmentMark.test.ts`.
- Datas ocupadas (2026-11-26): só reserva `confirmed` segura noites; a constraint `reservations_no_overlap` (btree_gist, migration 0010: mesmo
  tenant+pacote, hospedagem `[entrada, saída)`, evento do dia inicial até o final inclusive) é a garantia, e `ReservationsService` traduz a violação
  (23P01) em 409 `RESERVATION_DATES_UNAVAILABLE`. Público e sem PII: `GET /v1/public/:slug/packages/:id/booked-dates?from&to` →
  `{data:{packageId,ranges:[{from,to}]}}` (`to` exclusivo, período ≤ 400 dias, cache 30 s, 120/min por IP) e o lote
  `GET /v1/public/:slug/occupied-packages?from&to` → `{data:{packageIds}}`. O site risca os dias ocupados e não deixa a faixa cruzá-los.
  `POST /v1/public/:slug/quote-requests` (e-mail opcional) grava a reserva com `request_type='quote'` (painel mostra "Pedido de orçamento").
- Área do hóspede fica fora do `user-module` (decisão T3.2 em `plan.md`): contagem de dias, `.ics`, "Como chegar"
  (a coordenada vem da localização cadastrada pela empresa); sem Pagar/Cancelar (fora do Pacote A).
- `SITE_BASE_PATH` (padrão `/`): onde o site é servido; começa com `/`, sem barra final (exceto `/`), sem `..`. O bundle é igual para qualquer base: o servidor injeta `<meta name="site-base-path">` e reescreve os caminhos de asset do `index.html`; `site-config` devolve `basePath`.
- `APP_ENV`: com `NODE_ENV=production` aceita só ausente, `staging` (faixa de homologação, simulador permitido) ou `production`.
- **Empresa = pacote** (`tenant-pack/v1`, módulo `apps/api/src/modules/tenantPack/`): tudo o que é de uma empresa (cadastro, site, aviso,
  horário, opções do menu do robô, FAQ, cardápio, pacotes, respostas rápidas, textos do robô editados, marca, fotos e `units`) mora num
  diretório com `tenant.json`, `faq.json`, `menuItems.json`, `packages.json`, `quickReplies.json`, `botTexts.json` e `news.json` (opcionais),
  `brand/` e `photos/`. `make tenant-import PACK=<dir> [DRY_RUN=1] [CONFIRM=1]` valida o pacote inteiro (todos os erros de uma vez) e aplica pelos
  serviços do produto, idempotente por chave natural (slug, nome do pacote, nome do prato, pergunta, atalho, ação do menu), com
  relatório criado/atualizado/inalterado; imagens passam pelo `TenantMediaStore`. O exemplo completo e versionado é a **Pousada Exemplo**
  (`apps/api/src/infra/database/tenant-packs/pousada-exemplo/`): `make dev` (`db:seed`) importa esse pacote. O pacote de uma empresa real
  fica **fora** do repositório (`ada-technology/projetos-fechados/<cliente>/dados/tenant-pack/`).
  Só a primeira unidade de `units` (sede) é usada hoje; as demais esperam a spec 005.
- Horário de atendimento (2026-11-26): vários intervalos por dia (pausa para almoço) e exceções por data. `tenants.business_hours` (jsonb) é a lista plana de
  intervalos (o mesmo `weekday` repete; dado antigo, um por dia, continua válido) e `tenants.business_exceptions` (jsonb, migration 0013) guarda as datas
  `closed` ou `special`. Regra de negócio em `modules/tenants/shared/businessSchedule.ts` (`resolveBusinessDay`, `isOpenAt`: fim exclusivo, fuso do tenant) e zod em
  `businessSchedule.schema.ts` (API e pacote da empresa). O `meta-whatsapp-module` já aceita várias janelas por dia e `closedDates`; o horário especial de uma data é
  resolvido no app, no momento da checagem (`toModuleBusinessHours`), sem mudar o SDK. Reserva de mesa lê por `tableBookingHours.ts`; o site, por
  `GET /v1/public/:slug/business-hours`. Painel: seção `BusinessHoursSection` (aba Horário da página Empresa; `/painel/horario` redireciona para `/painel/empresa#horario`).
- Clientes (2026-11-26): `customer-module` 0.1.3 + `customers-ui` 0.1.0 (`modules/customers/`; migrations no schema `customer`, rodadas em `runMigrations`).
  Rotas do módulo no `combineModuleHttp`, base `/v1/clients` (`/customers`, `/customer-settings`): leitura `customers:read` (dono, gerente, recepção), escrita
  `customers:write` (dono, gerente), catálogo de campos e máscara do telefone só o dono; `companyId` sempre do token (BOLA por objeto). Lista própria
  `GET /v1/clients/list` (busca por nome, e-mail, telefone só dígitos com `canonicalPhone` e documento; ordenação; filtro "Possui" e-mail/reservas/conversas),
  histórico `GET /v1/clients/customers/:id/activity` (reservas, pedidos, conversas e conta do site pelo telefone canônico) e `POST /v1/clients/backfill`.
  `CustomersSyncService` liga tudo por telefone sem duplicar: hook `ContactsRepository.onUpserted` (WhatsApp, reserva, pedido), `GuestsService.onAccountCreated`
  e backfill idempotente no boot (`initialize`). Contato de teste (começa com 0) nunca vira cliente. Documento nunca sai em claro (`maskCustomerDocuments`); o CPF
  da conta do site só existe como hash + 3 últimos dígitos. Painel: `/painel/clientes[/:id|/campos]` (`ClientsPage`, lista com `DataTable`).
- Documentos e Conexão do WhatsApp (2026-11-26): arquivos das conversas pelo `meta-whatsapp-module` (`documents`) com `PostgresMediaStorage` (tabela
  `whatsapp_media_objects`, migration 0016) e hook `onMediaReceived` -> `ingestInboundMedia`. Download por link
  assinado de 5 min (`mediaUrlSigner.ts`, `GET /v1/whatsapp/files/:token`, `nosniff`, `Content-Disposition`); lista `GET /v1/whatsapp/documents` (busca, tipo, período, quem
  enviou; `conversations:manage`), link `GET /v1/whatsapp/documents/url`, exclusão só `bot:manage`. Simulador: `POST /v1/preview/media` + comandos `media`/`audio`
  (`features.previewMedia`, só `WHATSAPP_MODE=simulator`). `GET /v1/whatsapp/connection` (`bot:manage`) mostra modo de teste ou credenciais configuradas, sem segredo.
  Painel: grupo "WhatsApp" no menu (Conversas, Documentos `/painel/documentos`, Respostas rápidas `/painel/whatsapp/respostas`, Conexão `/painel/whatsapp/conexao`);
  `SdkSelectSkin` troca o `<select>` nativo das telas dos SDKs pelo `SelectMenu`.
- Sino da equipe (2026-11-26): `notification-module` (canal inbox, SSE em `/v1/notifications/stream`) + `notification-ui` (`NotificationBell`/`NotificationList`) no topo do painel
  (`notification/NotificationCenter.tsx`). Avisos pelo `StaffNotifier.notifyStaff({ tenantId, category, title, link, message?, dedupeKey? })`
  (`modules/notification/`, também em `application.services.notifyStaff`): destinatários = equipe ativa com a permissão da categoria
  (`CATEGORY_PERMISSION`; certificado = só dono). Emitido por `ReservationsService.onCreated`, `AdvanceOrdersService.onCreated` e o hook `human-requested`;
  best effort, sem CPF/telefone no texto. Som e aviso do navegador: por aparelho (localStorage), permissão só no clique.
- Prévia dos modelos e avisos no navegador (2026-11-27; `notification-ui` 0.8.0 e `notification-module` 0.7.0, publicados). Prévia: `POST /v1/mail-templates/preview` (`bot:manage`, `{key, subject?, body}`) renderiza o modelo com o MESMO renderer do envio (`createEmailTemplateRenderer`) e as variáveis de HTML do sistema montadas por `buildSystemHtmlVariables` (única fonte para envio e prévia), com nome, cor, logo (link assinado de 10 min no lugar do `cid:`) e um pacote REAL da empresa; devolve `{html, subject, url}`; o `url` (`GET /v1/mail-assets/template-preview/:id`, id UUID, assinado, 10 min, guardado em memória por `TemplatePreviewStore`) serve o documento com CSP própria (`style-src 'unsafe-inline'`, `sandbox`), porque um `srcDoc` herdaria a CSP do painel e perderia todo `style=""`. Painel: Notificações → Modelos de e-mail e Robô → Textos usam `TemplateDefinitionsEditor` com `loadEmailPreview`, seletor de tamanho (Computador/Tablet/Celular; iPhone/Android nos canais de aparelho), tokens `--adn-*` na paleta (`styles/notification.css`) e a lista como `TemplateListTable` (busca primeiro, zebra, total, paginação; o módulo entrega todas as mensagens, então busca/ordem/página rodam no cliente). Push web: env `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (`mailto:` ou `https://`; os três juntos ou nenhum, sem eles o botão some e nada é enviado; par de dev em `envs/env.dev`, staging e produção com par próprio). `selectPushDriver` (`@adatechnology/push-provider` `createWebPushProvider`), rotas do módulo `/v1/push/vapid-public-key` e `/v1/notification-devices` (POST registra, DELETE remove; por usuário, vários aparelhos; 410 do navegador desativa o aparelho), `StaffNotifier` manda `inbox` + `push` quando o driver existe (modelo `staff.notice` também no canal `push`). Painel: `public/sw.js` (escopo `/painel/`, sem `fetch`, nada de API em cache, clique abre o link só dentro do painel), `notification/PushSwitch.tsx` no sino ("Avisos no navegador", pedido de permissão só no clique; estados bloqueado e sem suporte); CSP do painel ganhou `worker-src 'self'`. O `url` do clique vem do `data.url` do `notification-module` 0.7.0; sem ele o clique abre a home do painel. Testes: `mailTemplatePreview.test.ts`, `staffPush.test.ts`, `panelServiceWorker.test.ts`.
- Prévia ao vivo do site (Painel > Site; 2026-11-27): a lógica genérica é o SDK `@adatechnology/site-preview-ui` 0.1.0 (painel: `useSitePreviewChannel`, `usePreviewPan`, `computePreviewScale`; site: `createPreviewGuest` de `@adatechnology/site-preview-ui/guest`; sem cópias locais). Cada área editável tem a própria chave `data-preview-field` (`tagline`, `place`, `heroHighlights`, `restaurant`, `stay`, `values`, `photos.hero`, `photos.gallery`, `socialLinks`, `location`, `announcement`; chave repetida leva sempre ao primeiro elemento: foi o defeito das fotos, que ia ao topo). O foco da prévia só muda ao focar um campo ou rolar o formulário (nunca ao soltar o foco, salvar ou abrir janela de foto); a rolagem da prévia fica em `sessionStorage` e volta depois de trocar de página; foto nova manda `refresh` e o site busca os dados de novo sem recarregar. Teste: `node scripts/e2e/sitePreviewChecks.mjs` (`PLAYWRIGHT_DIR`, `OWNER_EMAIL`, `OWNER_PASSWORD`). Horário e link de avaliação ficam em Empresa, fora da página Site, e não têm seção na prévia.
- Reserva de mesa e pedido pelo site (2026-11-26, migration 0012): "Reservar mesa" (landing e detalhe do restaurante) abre `TableBookingDialog` (dia no seletor em modo `isSingleDate`
  só nos dias abertos, horário em faixas de 30 min dentro do funcionamento, pessoas, nome, telefone, CPF sem sessão, mensagem, pratos opcionais com quantidade e observação).
  `POST /v1/public/:slug/table-bookings` cria reserva `kind='restaurant'` (`reservations.reserved_time` HH:MM, sem pacote, fora da constraint de sobreposição) e, com pratos,
  um pedido `channel='site'` ligado a ela (`advance_orders.reservation_id`, `advance_order_items.note`); tudo em `SiteBookingsService`
  (`modules/reservations/siteBookings.service.ts`), com as mesmas regras do robô: data de hoje em diante, horário dentro de `tableBookingHours.ts` (único leitor do horário) e prato
  servido no dia e hora (`availableItems`). `GET /v1/public/:slug/menu?date&time` lista os pratos servidos então. Hóspede logado com hospedagem pede pratos em
  `POST /v1/public/:slug/guests/me/orders` (`reservationCode` da própria estadia, dia dentro da estadia). Painel: filtro Tipo em Reservas (`?kind=`, etiqueta "Mesa", confirmar/recusar como as demais)
  e filtro/etiqueta Canal em Pedidos (`?channel=whatsapp|site`), com link para a reserva. Pagamento sempre no local.
- Figurinha de boas-vindas (2026-11-26): o nó `welcome_sticker` (ação `send_sticker`) abre o grafo `main`; `createWelcomeStickerAction` manda um WebP estático 512x512 (≤100 KB, fundo transparente, `sendMedia({ asSticker: true })`) gerado
  com `sharp` (módulo `modules/bot/welcomeSticker/`) a partir do **logo** da empresa, ou do **símbolo** quando o logo é largo (proporção > 1,5) ou só há símbolo. Sem logo nem símbolo não envia nada (nunca usa a marca do produto).
  Guardada em `product_images` e regerada sozinha quando a imagem da marca muda (`source_key`) ou em "Gerar de novo". Ajustes por empresa em Robô → Figurinha (`/v1/bot/welcome-sticker`, `bot:manage`): ligada por padrão, "só no
  primeiro contato" (padrão; `welcome_sticker_deliveries` com claim atômico por telefone) ou "a cada nova conversa". Tabelas `welcome_sticker_settings`/`welcome_sticker_deliveries` na migration 0016
  (schema em `infra/database/schema/welcomeSticker.ts`). O transcript guarda `payload.mediaUrl` (link público estável) e `conversationViews` o repassa. Depende do contracts/provider/module com `asSticker` (PR draft no adatechnology-packages,
  branch `feat/send-sticker`); quando sair, trocar o corpo de `welcomeStickerAction.ts` por `createSendStickerAction`.
- Exportação de listas (2026-11-26): `GET /v1/exports/<área>?format=csv|xlsx&scope=all|page&<filtros da lista>` (`reservations`, `orders`, `customers`, `audit`, `documents`, `staff`; `modules/exports/`, `shared/http/listExport.ts`). Roda o handler da própria lista (mesma permissão, busca, filtros e ordenação), CSV em streaming (BOM, `;`, vírgula decimal, aspa simples antes de `=+-@`), XLSX por `write-excel-file`; teto de 20.000 linhas (422 `EXPORT_TOO_LARGE`), 20 pedidos/min por usuário, auditoria `list.exported` (área, formato, escopo, linhas, filtros; a busca vira `[informada]`). Painel: `ExportMenu` + total em `FilterBar` (Reservas, Pedidos, Clientes, Atividade). Documentos e Usuários têm o endpoint e esperam o slot `renderExport` do PR draft adatechnology-packages#40 (Novidades também, sem endpoint ainda); Conversas filtra em memória no SDK, falta lista paginada no servidor.
- Robô, mensagens ricas (2026-11-26): "Posso ajudar em mais algo?" tem Ver menu, Chamar a equipe e Não, obrigado (`goodbye`, encerra); `{{horarioAtendimento}}` e `{{statusAgora}}`
  (`modules/bot/shared/businessHoursSummary.ts`, pelo horário e exceções da empresa) valem em qualquer texto do robô e no catálogo do editor; "Quantas pessoas" é lista (1 a 6, 7 a 10, mais de 10, limitada pela
  capacidade dos pacotes; número digitado vale; `peopleNodes.ts`/`peopleActions.ts`); links são botão `cta_url` e "Como chegar" é localização nativa de `site_settings.location` (ações `send_cta_url`/`send_location`
  do SDK; `ctaUrlNode`/`locationNodes`); resumo em blocos com Confirmar/Corrigir/Cancelar (`summaryBuilders.ts`), código sozinho em monoespaçado, e a oferta única de mesa depois da hospedagem
  (grafo `table`, `tableActions.ts`, mesma reserva `restaurant` do site). Textos já salvos de uma empresa não mudam sozinhos: "Restaurar padrão" em Robô → Textos. Depende do `meta-whatsapp-module` 0.16.0 (palavras globais `cancel`/`back`, `cta_url` e localização; PR #36 do SDK).
- Acompanhantes da reserva (2026-11-27, migration 0017; site e painel, ver "Acompanhantes no site" abaixo; o robô só abre a área do hóspede): tabela `reservation_companions` (nome, `age_group` adult|child em VARCHAR, `child_age` 0-17 só de criança, restrição alimentar ≤200, observação ≤300, `position`; apaga em cascata com a reserva). Máximo = pessoas da reserva − 1 (quem reserva conta como uma); baixar as pessoas abaixo da lista é recusado. Lista inteira por PUT (idempotente; igual ao que está salvo não grava nem audita). Equipe: `GET|PUT /v1/reservations/:id/companions` (`reservations:manage`). Hóspede: `GET|PUT /v1/public/:slug/guests/me/reservations/:code/companions` só da própria reserva (404 igual ao de código inexistente) e só em `pending`/`confirmed` com entrada de hoje em diante (409 `COMPANIONS_LOCKED`; 400 `COMPANIONS_LIMIT_EXCEEDED`). Auditoria `reservation.companions_changed` com `{previousCount, count}` (nunca nomes). Lista de reservas traz `companionsCount`; detalhe traz `companions`. Campo novo (documento, nascimento) = uma coluna + uma linha em `reservationCompanion.types.ts`. Painel: seção "Acompanhantes" no detalhe (`CompanionsSection`/`CompanionsDialog`) e selo `+N` ao lado das pessoas na lista. Demo: `demoCompanions.ts` (apagado em cascata pelo `demo-clear`).
- Histórico com antes/depois e troca de data pelo hóspede (2026-11-27, migration 0019): `ReservationsService.update`/`setStatus` gravam em `audit_events.metadata` `{origin: panel|guest|whatsapp, changes: [{field, from, to}]}` (`reservationChanges.ts`; campos checkIn, checkOut, reservedTime, guests, packageName, guestName, status; notes, telefone e e-mail só `{field}`, sem valor). O painel mostra "Datas: 4–6 dez → 11–13 dez", "Pessoas: 2 → 4" e a origem (`lib/historyChanges.ts`). Troca de data pelo hóspede (`ReservationRescheduleService`, rotas em `guests/guestReschedule.routes.ts`): `GET .../guests/me/reschedule-states` (código → estado), `GET|POST .../guests/me/reservations/:code/reschedule` (POST: `{checkIn, checkOut|null, time|null}`); só da própria reserva (404), hospedagem e mesa, `pending`/`confirmed` (mantém o status), até `tenants.guest_reschedule_min_days` (padrão 2) antes da entrada e `guest_reschedule_max_changes` (padrão 2; 0 desliga) por reserva (`reservations.guest_reschedule_count`). Datas livres = nenhuma reserva `confirmed` nem pedido `pending` de outro (não-orçamento) na mesma unidade, checado numa transação com `pg_advisory_xact_lock` por unidade (a constraint só cobre `confirmed`, e segue como rede); mesa só valida horário de funcionamento. Erros 409 `RESCHEDULE_NOT_ALLOWED|TOO_LATE|LIMIT_REACHED|RESERVATION_DATES_UNAVAILABLE`. Auditoria `reservation.rescheduled_by_guest`, aviso no sino ("Hóspede trocou a data · RES-X") e evento em tempo real. Regras editáveis em Painel > Empresa > Reservas (`PUT /v1/company/reservation-rules`, `GET /v1/company` traz `reservationRules`). Site: "Trocar data" no cartão da Área do hóspede (`RescheduleDialog`; diferença de preço só informativa, pela tabela de referência).
- Robô, "Minha reserva" (2026-11-27): quem tem reserva `pending`/`confirmed` com última noite hoje ou depois (achada pelo número do WhatsApp: `reservationPhoneOf`, mesma normalização com que o robô grava a reserva, nono dígito indiferente) recebe o menu `menu_guest` (o `menu` com "🧳 Minha reserva" na frente; os demais, até nove, mantêm a ordem). Toda volta ao menu passa por `menu_entry` (ação `check_my_reservations`: nenhuma → `menu`; uma → aviso `menu_my_reservation_one` ("Vi que você tem uma reserva para 4–6 dez (Casa do Lago)") e `menu_guest`; várias → `menu_guest`); boas-vindas, "Ver menu", `menu`/`início` e a devolvida pela equipe apontam para `flow:menu_entry`. Grafo `my_reservation` (`flows/myReservationFlow.ts`, ações em `myReservationActions.ts` e `myRescheduleActions.ts`): lista para escolher quando há várias; resumo em blocos (tipo, pacote, datas com dia da semana e feriado, pessoas, acompanhantes informados, situação em palavras), código sozinho em monoespaçado e opções por tipo (hospedagem: Trocar data, Acompanhantes, Pedir pratos, Como chegar, Falar com a equipe, Nova reserva, Voltar; mesa: sem Acompanhantes nem Pedir pratos; evento: sem Trocar data nem Pedir pratos, que a regra do hóspede não cobre). Trocar data reusa `ReservationRescheduleService` (`describeForPhone`, `validateNewSlot`, `rescheduleByPhone`: mesmas regras de prazo/limite/datas livres do site, o número identifica o hóspede), pergunta as datas com a confirmação de dia da semana/feriado, recusa datas ocupadas antes do resumo (terceira recusa chama a equipe), mostra Hoje/Depois, Confirmar/Corrigir/Cancelar, e grava na auditoria `origin: whatsapp` (ator `system`, sem conta de hóspede). Acompanhantes manda `cta_url` para a área do hóspede (link de vínculo se a reserva ainda não tem conta; nada de nome, CPF ou idade no chat). Pedir pratos entra no grafo `order` com o preset da estadia (`orderStayPreset` vira `orderStayActive` no `start_order`: dia entre os dias da estadia, nome e pessoas já preenchidos, pedido ligado a `reservation_id`). Como chegar: localização nativa só com a reserva confirmada (pendente avisa que manda depois). Textos editáveis em Robô → Textos (`menu_my_reservation_one`, `my_reservation_*`, `my_reschedule_*`, `date_confirm_table`), variáveis no catálogo (`reservationDates`, `packageName`, `newDates`, `statusWord`, `minimumDays`, `daysWord`, `maximumChanges`, `changesWord`, `reason`). Testes: `botMyReservation.test.ts`; matriz em `docs/bot-e2e-matrix.md`. Texto já salvo de uma empresa não muda sozinho; os textos novos nascem do padrão.
- Acompanhantes no site e reserva em nome de empresa (2026-11-27, migration 0021; decisões do dono): o formulário do site ganhou o passo opcional "Quem vai com você?" (`CompanionsEditor`, só com mais de 1 pessoa) e, na Área do hóspede, a ação "Acompanhantes" (`GuestCompanionsDialog`, mesma rota PUT do hóspede). Os acompanhantes e a empresa vão no próprio `POST /reservation-requests` (e `/quote-requests`): `companions[]` e `billing: {kind:'company', cnpj, legalName?}` (o hóspede do pedido ainda não tem sessão). Empresa: `GET /v1/public/:slug/company-lookup/:cnpj` e a reserva consultam o BrasilAPI no servidor (`CnpjLookupService`, timeout 4 s, resposta validada por zod, cache de 24 h em memória; testes injetam `cnpjFetch`, nunca chamam a rede); situação diferente de ATIVA = 422 `COMPANY_CNPJ_NOT_ACTIVE`; consulta fora do ar = razão social digitada e `billing_cnpj_verified=false`. Colunas novas: `reservations.billing_kind` (`person|company`), `billing_cnpj`, `billing_legal_name`, `billing_trade_name`, `billing_cnpj_status`, `billing_cnpj_verified`, `billing_address` (jsonb) e `reservation_companions.document_kind|document_value|phone`. Reserva de empresa: TODO acompanhante (criança também) exige documento (CPF/CNPJ detectado e validado, ou RG de 4 a 20 caracteres) e adulto exige celular (`reservationCompanion.rules.ts`, regra pura em `shared/text/companionDocument.ts` usada por API, painel e site); reserva pessoal descarta documento e telefone. Documento NÃO é cifrado (decisão de segurança §5): proteção por acesso e máscara; staff e hóspede só recebem `documentMasked` (`maskBrazilianDocumentForDisplay`, últimos 2–4), e para manter um documento guardado o PUT manda o `id` sem `document`. Auditoria sem documento nem telefone. Lista de reservas: filtro `?billing=company|person`, busca por nome fantasia/razão social, colunas Empresa/Razão social/CNPJ/CNPJ verificado e "Documentos dos acompanhantes" (mascarados) no CSV/XLSX; ficha do cliente traz `companyTradeName`; o resumo "Minha reserva" do robô cita a empresa (reserva de empresa só pelo site; o robô não cria). Funções de CPF/CNPJ/nome vêm do `@adatechnology/document-intake` 0.2.0 (api, painel e site; `lib/brazilianDocuments.ts` do painel e do site só reexporta, mais as funções de acompanhante de `shared/text/companionDocument.ts`); nomes de hóspede, quem reserva e acompanhante passam por `normalizePersonName` na borda (o nome editado na ficha do cliente é do SDK `customer-module`, fora do app). Painel: bloco da empresa no detalhe (`CompanyBlock`), documentos mascarados e celular nos acompanhantes, filtro "Reserva em nome de". Link de avaliação: Painel > Empresa > Reservas (`PUT /v1/company/review-link`, https ou vazio; `GET /v1/company` traz `reviewUrl`; salvar o formulário do Site não apaga). Pendente: criar reserva de empresa pelo painel (`ReservationForm`).
- Regras de pacote e unidades (spec 006, migration 0023): `attributes.details` do produto do catálogo guarda `booking` (dias de início,
  duração fixa em noites/dias, horários de entrada/saída ou do evento, mín./máx. de pessoas, vagas), `pricing` (`fixed`, `weekday` = faixas por dia
  da semana, `profile` = perfis como casal/casal com pet) e `content` (comodidades com ícone, inclusos, notas, galeria), validado por
  `modules/catalog/packageDetails.schema.ts`; tipos e regras puras em `shared/booking/` (`packageDetails.types.ts`, `packageBookingRules.ts`), usados
  por API, painel e site (import relativo). Unidades = espaços reserváveis (`bookable_resources`; no painel "Unidades", não confundir com filial da
  spec 005) ligadas aos pacotes por `package_resources` (`holds_checkout_day`: a saída também ocupa o dia). Garantia no banco: o gatilho
  `reservations_resource_claims` grava em `reservation_resource_claims` os dias que cada reserva `confirmed` segura em cada unidade (pacote sem
  unidade = ele mesmo), com `EXCLUDE USING gist` (tenant, unidade, período); a violação vira o 409 de sempre. Mudar as unidades de um pacote reaplica
  o gatilho às reservas confirmadas na mesma transação (conflito = 409 `RESOURCE_LINKS_CONFLICT`). `ReservationsService` (todos os canais) aplica
  `preparePackageBooking`: dia de início e mínimo/máximo de pessoas (400), duração fixa ajusta a saída, perfil validado, estimativa gravada em
  `reservations.price_option_key|label` e `estimated_price_cents` (preço único não tem estimativa: pode ser por noite); pedido de orçamento não é
  barrado. Troca de data pelo hóspede segue as mesmas regras. Rotas: `GET /v1/package-rules`, `PUT /v1/package-rules/:id` `{details, resourceIds,
  holdsCheckoutDay}`, `GET|POST /v1/units`, `PATCH|DELETE /v1/units/:id` (`catalog:manage`); `booked-dates` e `occupied-packages` agora seguem as
  unidades; a vitrine pública traz `details` e `holdsCheckoutDay`. Painel: abas em Cardápio e pacotes → "Regras dos pacotes" (`/painel/cardapio/regras`,
  resumo em linguagem simples, dias, horários, pessoas, vagas, preço único/por dia/por perfil, unidades ocupadas e quem bloqueia junto, comodidades,
  inclusos, notas, fotos) e "Unidades" (`/painel/cardapio/unidades`); detalhe da reserva mostra opção e estimativa. Site: detalhe com preços por
  perfil/dia, horários, comodidades, notas e galeria; calendário só libera os dias de início e fecha a duração fixa (`packageCalendar.ts`); pedido com
  "Opção" e estimativa. Robô: lista só pacotes que aceitam a data, o grupo e estão livres; cartão com horários e tabela de preços; duração fixa pula a
  pergunta da saída; pergunta "Qual opção?" (perfis); data de início errada é recusada (`package_start_day`). Pacote da empresa: `tenant.json`
  `resources`, `packages.json` `details` (com `content.galleryFiles`), `resources`, `holdsCheckoutDay`. O pacote é dono das fotos dos seus pacotes: capa e galeria ficam exatamente como listadas (mesmos bytes = intocadas), foto que saiu da lista é tirada e a mídia apagada, com contagem `removido` no relatório (`packagePhotos`, `photos`; `tenantPack.packageMedia.ts`). Tirar a capa escreve `catalog.products.image_url = NULL` direto (`ProductPhotoCleaner`): o `catalog-module` só aceita URL em `imageUrl` (lacuna do SDK). Sem foto real, o site mostra o símbolo da marca (`PhotoPlaceholder`), nunca foto de banco de imagens. "Nossa história": `site_settings.about`
  (`isEnabled`, `title`, `summary`, `body` em markdown), editada em Painel > Site (`MarkdownEditor` do `content-ui`; também `PUT /v1/settings/about`),
  página `/nossa-historia` no site com link no topo e no rodapé. O robô responde sobre a história pela FAQ (palavras-chave), não pela página.
- Dinheiro em centavos inteiros (exato; a regra de banco proíbe ponto flutuante).

## SDKs da casa primeiro (regra, 2026-11-25)

Antes de escrever qualquer peça de WhatsApp, robô/fluxo, simulador, painel de conversas, login, catálogo, modelos de
mensagem ou agenda, consultar `../adatechnology-packages/docs/CATALOGO.md` e usar o módulo. O Pacote A foi escrito à mão
por engano (só `meta-whatsapp-provider` veio do SDK) e está sendo migrado — plano em `specs/003-migracao-sdks/plan.md`.
Nos SDKs só entra melhoria geral; nada de empresa específica nem do Reservada.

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
  `~/.claude/rules/rules/ada-branding.md` § "Atribuição no rodapé do produto (software, não documento)". Marca branca:
  `© <ano> <nome da empresa>. Todos os direitos reservados.` + `Plataforma Reservada — uma solução Ada Technology` (link
  `https://adatechnology.com.br`, `rel="noreferrer"`, ano do relógio); telas da própria plataforma: `© <ano> Ada Technology — Reservada`.
  Implementação: `AdaAttribution.tsx` (site) e `AdaFooter.tsx` (painel), com `ada-technology.png` em `public/`.

## Empresa contratante nunca entra no código (regra global `generic-products.md`)

- Nome, cidade, domínio, telefone, fotos, logo ou qualquer dado de empresa real: **proibido** em seed, teste, e2e, comentário,
  spec, evidência, commit e nome de arquivo. Specs e docs dizem "cliente piloto"; testes usam a Pousada Exemplo, telefones
  com DDD fictício `00`.
- Orçamento, proposta, contrato, margem, divisão de lucro e custo de ferramenta embutido no preço não ficam no repositório.
- O pacote de uma empresa real (`tenant-pack/v1`), os documentos comerciais e o protótipo ficam em
  `~/Documents/personal/ada-technology/projetos-fechados/<cliente>/` (`comercial/`, `dados/tenant-pack/`, `prototipo/`,
  `historico/`), fora do git. Para subir uma empresa: `make tenant-import PACK=<dir> DATABASE_URL=<url> CONFIRM=1` e `DEFAULT_TENANT_SLUG` no deploy.
  O import imprime o destino mascarado (host:porta/banco) e o slug antes de gravar, exige `CONFIRM=1`/`--yes`, recusa banco sem migrations e nunca as aplica.
  `DATABASE_URL` vai na linha do make (vence o `env.dev`); exportado só no shell o Makefile recusa (o include o sobrescreve). `bun --env-file` já deixa a variável de ambiente vencer.
- Antes de commitar: `git diff --cached | grep '^+' | grep -iFf ~/.config/reservada/forbidden-terms.txt` tem de sair vazio.
