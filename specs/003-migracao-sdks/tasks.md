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
- [ ] T1.2 🧠 Robô como fluxos publicados por seed (grafo do módulo, editável no editor do painel): menu principal com
  descrições; hospedagem/eventos via `dynamic_choice` de pacotes do catálogo; cardápio por categoria via
  `dynamic_choice`; pedido antecipado (data ≥ hoje, horário, pessoas, itens/quantidade, observação, resumo com
  `{{…}}`, ação `create_advance_order` que devolve o código); pedido de reserva (tipo, pacote, entrada ≥ hoje, saída
  depois da entrada, pessoas, nome, observação, resumo, ação `create_reservation_request` que devolve o código); FAQ por
  `byKeyword`. Textos calorosos com emojis (os da spec 002). Aceite: os cenários de `conversationEngine.test.ts`
  reescritos contra o executor do módulo passam.
- [ ] T1.3 Simulador: rota-ponte autenticada (só fora de produção) com `webhook.buildPreviewPayload`,
  `features.previewContacts`, e o `ConversationSimulatorPanel` do `conversations-ui` no painel.

## Fase 2 — Painel e login
> 🤖 Modelo: `sonnet`

- [ ] T2.1 `user-module` (público `staff`, bloqueio 5×/15 min, cookie próprio) + `user-ui` no painel; perfis
  owner/manager/front_desk mapeados para as permissões atuais; regra do último dono no Reservada. Remove
  `modules/staff` próprio (mantém a auditoria do Reservada).
- [ ] T2.2 `conversations-ui` no painel: workspace de conversas (assumir/devolver, resposta, janela de 24 h), editor de
  fluxos, respostas rápidas. Remove as telas próprias de conversas e simulador.
- [ ] T2.3 `catalog-module` + `products-ui`: cardápio (categoria = seção, agenda de disponibilidade, foto) e pacotes
  (preço sob consulta, `attributes` com capacidade e o que inclui). Migração dos dados do seed. Remove tabelas e telas
  próprias de cardápio e pacotes.
- [ ] T2.4 `notification-module` + `notification-ui`: textos do robô e a resposta sugerida da reserva como modelos
  declarados (`templateDefinitions`), editor `TemplateDefinitionsEditor` no painel. Remove `bot_texts`.

## Fase 3 — Fica no Reservada (lógica de produto)
> 🤖 Modelo: `sonnet`

- [ ] T3.1 Pedidos de reserva (canais WhatsApp, site e painel; confirmar/recusar/cancelar; resposta pelo WhatsApp) e
  pedidos antecipados, agora lendo pacotes e pratos do `catalog-module`.
- [ ] T3.2 Área do hóspede: `user-module` com público `guest` e cadastro aberto (`signUp`), ou manter a atual se a
  separação de públicos não cobrir — decidir e registrar no `plan.md`.
- [ ] T3.3 Site (formulário, aviso de inauguração, redes, Pixel/Google) sem mudança de comportamento.

## Fase 4 — Fechamento
> 🤖 Modelo: `sonnet`

- [ ] T4.1 Regressão: testes da spec 002 adaptados + e2e no navegador (simulador → pré-reserva → painel → hóspede).
- [ ] T4.2 Revisão independente (segurança e regressão) e `CLAUDE.md`/`README.md` atualizados.
- [ ] T4.3 ⛔ Railway staging — só com OK do Anderson.
