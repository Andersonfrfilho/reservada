# Evidência — Spec 007

Banco dos testes desta árvore: `reservada_test_pacote_c` (o `reservada_test` é de outra árvore). Comando:
`DATABASE_URL=postgres://reservada:reservada@localhost:5442/reservada_test_pacote_c bun --env-file=../../envs/env.test test` em `apps/api`
(a variável de ambiente prevalece sobre o `--env-file`; `envs/env.test` não foi alterado).

## T1.1 — Estados da pré-reserva garantidos pelo banco

- Migration `apps/api/drizzle/0049_reservation_holds.sql` (journal + `meta/0049_snapshot.json` gerados pelo `drizzle-kit generate`;
  o SQL de `reservations_no_overlap` e da função do trigger de claims foi acrescentado à mão, como na 0023). Rollback escrito no topo do SQL.
- `status` ganha `awaiting_payment` e `expired` (VARCHAR + CHECK); `hold_expires_at` obrigatório em `awaiting_payment` (CHECK);
  `channel` ganha `ota`; `external_source/external_reference` (os dois ou nenhum, CHECK) com índice único parcial por empresa.
- `reservations_no_overlap` e `reservation_resource_claims_sync` contam `status IN ('awaiting_payment','confirmed')`; demais condições idênticas.
- Tipos: `RESERVATION_STATUSES`/`RESERVATION_CHANNELS` (API), `ReservationStatus`/`ReservationChannel` (painel), `ReservationStatus` (site),
  rótulos pt-BR e cores (painel, exportação, e-mail/aviso da equipe), filtro da lista de reservas do cliente.
- Consultas que descrevem "datas ocupadas" (`bookableResources` resync, `stayRules`, opções de troca de data) passam a usar `DATE_HOLDING_STATUSES`.
- `POST /v1/reservations/:id/status` só aceita `pending|confirmed|refused|cancelled` (`STAFF_SETTABLE_STATUSES`): pré-reserva e expiração não se criam à mão.
- Testes: `src/test/reservationHolds.test.ts` (8): pré-reserva bloqueia (23P01), `expired` libera, 409 pelo painel, CHECKs, único do portal,
  20 pré-reservas simultâneas, 20 confirmações simultâneas (1×200 e 19×409), claims de espaço compartilhado.
- Suíte completa da API: 1530 pass, 0 fail, 157 arquivos (antes: 1522 em 156; +8 testes novos). `bun run typecheck` verde nos três apps.

### Decisões fora do plano

- **Deadlock em inserções concorrentes.** 20 `INSERT`s simultâneos sobre as mesmas datas terminam com 1 sucesso e 19 falhas, mas as falhas
  podem ser `23P01` (exclusão) ou `40P01` (deadlock entre linhas em andamento; o Postgres escolhe a vítima depois de ~1 s). O teste no nível do
  banco aceita as duas. `guardOverlap` (`reservations.service.ts`) agora repete até 3 vezes em `40P01` e, esgotadas, devolve o mesmo 409;
  o teste pelo painel prova 1×200 e 19×409. **T1.6 (`placeHold`) deve usar o mesmo tratamento** (extrair para `shared` lá, onde houver 2º uso).
- Resposta sugerida ao hóspede (`suggestReply`): sem texto próprio para pré-reserva/expirada ainda; usa `pending`/`cancelled` (T1.7 traz os textos).
- Listas de "reserva ativa" (painel, guest, bot "minha reserva", dashboard, troca de telefone) passam a incluir `awaiting_payment`.
  Não mudei fluxos de criação nem as regras de troca de data/acompanhantes do hóspede (T1.6).

## T1.8 — Agenda do painel (grade unidades × dias)

- API: `GET /v1/reservations/timeline?from&to` (`reservations:manage`; `from` inclusivo, `to` exclusivo, 1 a 100 dias). Lê as ocupações de dias que o banco
  já mantém (`reservation_resource_claims`: pré-reserva `awaiting_payment` e `confirmed`), então a grade mostra exatamente o que bloqueia um pedido novo.
  Linhas: cada unidade (`bookable_resources`) + cada pacote sem unidade ligada; bloqueios = `blocked_dates` `closed` espalhados nas linhas dos pacotes
  (sem pacote = todas); feriados nacionais por `occasionOf`. Teste `reservationTimeline.test.ts` (2): linhas, pré-reserva, portal (`ota`), confirmada, bloqueio, feriado, recorte, 400/401.
- Painel: rota `/agenda` (menu Operação > Agenda), `@adatechnology/resource-timeline-ui` 0.1.1 (exato; 0.1.1 corrige a contagem que vazava da barra curta) com o tema mapeado em `styles/agenda.css` (variáveis `--rtl-*` e
  `rtl-status--hold|confirmed|portal|blocked`). Mapeamento reserva → faixa em `pages/agenda/timelineMapping.ts` (teste: status, contagem regressiva, dica, bloqueio, ordem; 5 testes).
  Clicar na faixa abre o detalhe da reserva; atualiza em tempo real no evento `reservation`.
- Dados de demonstração removíveis: `make agenda-demo TENANT=<slug> [CLEAR=1] [DATABASE_URL=<url>]` (`demoData/agendaFixture.ts`; telefones `5500900004xxx`, bloqueio "Demo agenda: …").
- E2E (Playwright, `scripts/e2e/agendaChecks.mjs`): 48 verificações em 1366, 1150, 768 e 375 px, 0 falhas em duas execuções seguidas: grade (>= 640 px) ou lista por dia (celular), legenda
  com as 4 situações, contagem regressiva ("expira em HH:MM:SS" / "N d HH:MM:SS"), as 4 situações na tela, feriado, dica no foco, detalhe ao clicar/tocar, sem erro no console.
- Medidas (todas as larguras): rolagem horizontal da página 0 px; botões da barra sem sobreposição com folga de 4 px; faixas do mesmo período sem sobreposição;
  375 px: alvos de toque >= 44 px (botões da barra e cartões), um cartão por item, campos empilhados.
- Lacunas do SDK (para um PR geral depois): (1) o texto "expira em 1 d 01:59:58" passa do fim da faixa curta; (2) o rótulo da unidade trunca com "…" sem `title`;
  (3) não há `onItemClick` separado para bloqueio (o host ignora o clique pelo id).
