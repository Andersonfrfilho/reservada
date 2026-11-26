# Tasks — Spec 003 (Reservada sobre os SDKs)

> Decisão do Anderson (2026-11-25): corrigir os SDKs e o Reservada passa a usá-los antes da versão de testes.
> PRs gerais em `adatechnology-packages`: #8 catálogo, #9 notificação, #10 usuário, #11 meta-whatsapp, #12 catálogo de
> capacidades (doc), #13 executor de fluxos. As tasks abaixo dependem dessas versões publicadas no npm.
> Critérios de aceite: os mesmos da spec 002 (A1–A7). Os testes da spec 002 continuam valendo como regressão.

## Fase 0 — Dependências
> 🤖 Modelo: `haiku`

- [x] T0.1 Conferir no npm as versões publicadas (`npm view @adatechnology/<pkg> dist-tags`) e fixar as exatas no
  `package.json` de `apps/api`, `apps/frontend-panel` e `apps/frontend-site`. Aceite: `bun install --frozen-lockfile` e
  `bun run typecheck` verdes.

## Fase 1 — WhatsApp e robô
> 🤖 Modelo: `sonnet` (T1.2 é 🧠)

- [x] T1.1 `meta-whatsapp-module` na API: migrations no formato journal, `NonceStoreInterface` e fila de entrada em
  Postgres (exemplo em `docs/postgres-only.md` do módulo), webhook e envio pelo módulo, `features.flowRunner` ligado
  com `timeZone`, `businessHours` vindo do horário cadastrado, palavras globais (menu, atendente), handoff com mensagem
  de dentro e de fora do horário. Remove `modules/conversations` próprio (fila, outbound, views) e `modules/bot/engine`.
- [x] T1.2 🧠 Robô como fluxos publicados por seed (grafo do módulo, editável no editor do painel): menu principal com
  descrições; hospedagem/eventos via `dynamic_choice` de pacotes do catálogo; cardápio por categoria via
  `dynamic_choice`; pedido antecipado (data ≥ hoje, horário, pessoas, itens/quantidade, observação, resumo com
  `{{…}}`, ação `create_advance_order` que devolve o código); pedido de reserva (tipo, pacote, entrada ≥ hoje, saída
  depois da entrada, pessoas, nome, observação, resumo, ação `create_reservation_request` que devolve o código); FAQ por
  `byKeyword`. Textos calorosos com emojis (os da spec 002). Aceite: os cenários de `conversationEngine.test.ts`
  reescritos contra o executor do módulo passam.
- [x] T1.3 Simulador: rota-ponte autenticada (só fora de produção) com `webhook.buildPreviewPayload`,
  `features.previewContacts`, e o `ConversationSimulatorPanel` do `conversations-ui` no painel.

## Fase 2 — Painel e login
> 🤖 Modelo: `sonnet`

- [x] T2.1 `user-module` (público `staff`, bloqueio 5×/15 min, cookie próprio) + `user-ui` no painel; perfis
  owner/manager/front_desk mapeados para as permissões atuais; regra do último dono no Reservada. Remove
  `modules/staff` próprio (mantém a auditoria do Reservada).
- [x] T2.2 `conversations-ui` no painel: workspace de conversas (assumir/devolver, resposta, janela de 24 h), editor de
  fluxos, respostas rápidas. Remove as telas próprias de conversas e simulador.
  Reaberta em 2026-11-26 (lacuna 25: o SDK não tinha respostas rápidas) e fechada no mesmo dia com `meta-whatsapp-module` 0.14.0
  (`/v1/whatsapp/quick-replies`, picker na conversa, Robô → Respostas rápidas, pacote da empresa).
- [x] T2.3 `catalog-module` + `products-ui`: cardápio (categoria = seção, agenda de disponibilidade, foto) e pacotes
  (preço sob consulta, `attributes` com capacidade e o que inclui). Migração dos dados do seed. Remove tabelas e telas
  próprias de cardápio e pacotes.
- [x] T2.4 `notification-module` + `notification-ui`: textos do robô e a resposta sugerida da reserva como modelos
  declarados (`templateDefinitions`), editor `TemplateDefinitionsEditor` no painel. Remove `bot_texts`.

## Fase 2b — Versões novas dos SDKs, blog e lembrar de mim
> 🤖 Modelo: `sonnet` (T2b.1 → `haiku`)
>
> SDKs publicados em 2026-11-26 (PRs #14–#19): `meta-whatsapp-module` 0.11.0, `meta-whatsapp-contracts` 0.9.0,
> `conversations-ui` 0.17.0, `catalog-module` 0.3.0, `notification-module` 0.6.0, `notification-ui` 0.7.3,
> `module-http` 0.2.0, `products-ui` 0.3.0, `user-contracts`/`user-module`/`user-ui` 0.4.0,
> `content-contracts`/`content-module`/`content-ui` 0.1.0. Conferir com `npm view` antes de fixar.

- [x] T2b.1 Fixar as versões exatas acima nos `package.json` de `apps/*`; `bun install`; `make typecheck` e `make test`
  verdes, corrigindo só quebra mecânica de tipo.
- [x] T2b.2 Escopos de admin (module-http 0.2.0 nega rota de admin sem escopo): `buildCatalogHttp` passa
  `scopes: { read: ['admin'], write: ['admin'] }` a `createCatalogRoutes`; `buildNotificationHttp` passa
  `scopes: { admin: ['admin'] }`. Teste de API: recepção (sem `catalog:manage`) recebe 401/403 nas rotas do catálogo;
  dono recebe 200. Apagar o comentário "module-http does not check the scope list" de `catalogHttp.ts`.
- [x] T2b.3 Adotar o que veio no #15/#17: pergunta de horário do fluxo no lugar da validação própria do pedido
  antecipado; os 4 textos que ficaram no código (botão do menu, data inválida, data passada, mensagem sem texto) viram
  textos por empresa editáveis em Robô → Textos; `createCatalogModuleProductsApi` do products-ui no lugar do adaptador
  próprio de paginação; "Novo contato de teste" do preview; redefinir senha de outro usuário na tela de Usuários.
  Nada disso muda comportamento visível além de passar a ser editável.
- [x] T2b.4 Lembrar de mim no login do painel: aplicar o diff de `design-fase1.md` § "Lembrar de mim" (lembrado 30 dias,
  sem marcar 12 h) e os testes do item 6 de lá.
- [x] T2b.5 Blog "Novidades": `content-module` (migrations no `migrate.ts`, router montado no `combineModuleHttp`,
  `adminScopes: ['admin']`, identidade só para quem tem a permissão nova `content:manage` — dono e gerente, não a
  recepção; `publicCompanyResolver` pelo tenant padrão; `feed` com `postPathTemplate: '/reservas/novidades/{slug}'`;
  capa pela mesma loja de fotos do catálogo, se couber na porta `ContentImageStoragePort`). Painel: item de menu
  "Novidades" com `ContentWorkspace`. Site: `/reservas/novidades` (lista) e `/reservas/novidades/:slug` (post com
  compartilhar), `buildPostMeta` no `<head>`, link "Novidades" no topo e no rodapé, botões das redes do cadastro.
  Sitemap do site junta `/public/sitemap-entries`. Seed: um post de exemplo em rascunho. Testes: post rascunho não
  aparece no público; post de outro tenant 404; recepção sem acesso ao admin.
- [x] T2b.6 Diferenças do site em relação ao protótipo (o protótipo): título do card da casa vindo do cadastro do pacote;
  etiquetas de comodidades nos cards dos chalés a partir de `attributes.amenities` do catálogo (editável no
  products-ui); contagem de dias até a estadia e botões "Adicionar à agenda" (arquivo .ics) e "Como chegar" (link de
  mapa) na área do hóspede, com as abas do protótipo. Decidido pelo Anderson (2026-11-25): nomes dos eventos ficam os do cadastro da empresa; botões "Pagar" e "Cancelar" não
  aparecem na área do hóspede (fora do Pacote A).

## Fase 3 — Fica no Reservada (lógica de produto)
> 🤖 Modelo: `sonnet`

- [x] T3.1 Pedidos de reserva (canais WhatsApp, site e painel; confirmar/recusar/cancelar; resposta pelo WhatsApp) e
  pedidos antecipados, agora lendo pacotes e pratos do `catalog-module`.
- [x] T3.2 Área do hóspede: `user-module` com público `guest` e cadastro aberto (`signUp`), ou manter a atual se a
  separação de públicos não cobrir — decidir e registrar no `plan.md`.
- [x] T3.3 Site (formulário, aviso de inauguração, redes, Pixel/Google) sem mudança de comportamento.

## Fase 4 — Fechamento
> 🤖 Modelo: `sonnet`

- [x] T4.1 Regressão: testes da spec 002 adaptados + e2e no navegador (simulador → pré-reserva → painel → hóspede).
- [x] T4.2 Revisão independente (segurança e regressão) e `CLAUDE.md`/`README.md` atualizados.
- [ ] T4.3 ⛔ Railway staging — só com OK do Anderson.

## Prompt de execução

```text
/oh-my-claudecode:autopilot Execute a spec specs/003-migracao-sdks/ no worktree
~/Documents/personal/reservada-wt/sdk-migration (branch feat/sdk-migration). Leia spec/plan.md, tasks.md e
design-fase1.md antes de tocar em código. Uma task por vez, na ordem: T2b.1 → T2b.6, T3.1 → T3.3, T4.1, T4.2.
Modelos: T2b.1 → executor model=haiku · T2b.2–T2b.6, Fase 3 e T4.1 → executor model=sonnet ·
T4.2 → code-reviewer + security-reviewer model=sonnet (revisão independente, nunca quem escreveu).
Escalada: gate falhou 2x → sobe um nível (haiku→sonnet→opus) e registra em evidence.md.
Cada task fecha com `make typecheck` + `make test` verdes, conferência no navegador por texto (read_page/console,
screenshot só no fim) na instância local da porta 4120, commit isolado e evidência em
specs/003-migracao-sdks/evidence.md.
Regras do projeto: SDK da casa antes de código à mão; nada específico do cliente piloto entra nos SDKs (lacuna geral = PR em
adatechnology-packages, sem merge sem OK); sem PII em log; toda tela com o rodapé da Ada; login centralizado.
Pare e pergunte antes de: merge de PR nos SDKs, deploy/Railway (T4.3), migration destrutiva, e os dois
[NEEDS CLARIFICATION] da T2b.6 (nomes dos eventos; botões Pagar/Cancelar) — siga com o resto da task sem eles.
Ao fim: atualize CLAUDE.md, marque as tasks, e entregue a lista do que validar no painel e no site.
```

