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

## T4.1 — Prova de conceito da Beds24 (parte de documentação, 2026-12-03)

Fonte: OpenAPI da API V2 (`https://api.beds24.com/v2/apiV2.yaml`, baixado em 03/12/2026) e wiki da Beds24 (categorias API V2,
Webhooks, Inventory Webhooks, Marketplace for Integration Partners, Despegar, Channel Manager Capabilities). Sem conta de teste:
a parte "na conta" (token, rooms, calendário, preço, reserva e webhook reais) continua aberta.

| Ponto | Achado | Efeito no desenho |
|---|---|---|
| Cota | 100 créditos a cada 5 min **por conta** (todos os tokens dividem); custo varia por chamada; 200 por € 10/mês. Cabeçalhos `X-FiveMinCreditLimit-Remaining/-ResetsIn`, `X-RequestCost`; estouro = 429 ou "Usage limit exceeded" | `channel_push` coalescido por quarto, um POST com todos os quartos; o provider devolve a cota e lança `ChannelSyncRateLimitedError(retryAfterSeconds)` |
| Sandbox | **Não existe** | Teste numa conta real com anúncio de teste (T8.1) |
| Autenticação | Convite (24 h) → refresh token (expira com 30 dias sem uso) → token de 24 h. Parceiro do Marketplace: token de organização + `token:p<propertyId>`, cliente ativa com um clique | Provider aceita os dois; Marketplace exige cadastro da Ada como parceira (formulário pelo suporte, a critério da Beds24) |
| Calendário | `POST /inventory/rooms/calendar` por faixa `from`–`to`: `numAvail`, `minStay`, `maxStay`, `override` (`blackout`, `noCheckIn`, `noCheckOut`, `noCheckInOrCheckOut`), `price1`–`price16` | Tradução do pacote para diária e restrições (abaixo) |
| Preço | Regra de preço **não se cria** pela API; sem preço diário configurado o calendário fica vazio e o portal não recebe disponibilidade | Na ativação, configurar na conta um preço diário (slot 1) uma vez, à mão |
| Webhook de reserva | V2 por POST com JSON (opção "sem dados pessoais"), atraso médio de 1 min, **sem assinatura** | Segredo próprio na URL/cabeçalho + reler a reserva na API; reconciliação a cada 10 min por `modifiedFrom` |
| Decolar | Coberta: conexão bidirecional "Despegar / Decolar" (canal `despegar`): exporta disponibilidade, preço, estadia mín./máx., importa reservas, alterações e cancelamentos. Importação em ~15 min; **não** aceita fechado para entrada/saída | Na Decolar a regra "entra qua/qui/sex, sai domingo" não passa: o mínimo por dia segura parte; confirmar com o suporte se a Decolar Brasil aceita novas propriedades pela Beds24 |
| Booking.com / Airbnb / Expedia | API bidirecional, importação instantânea, CTA/CTD e mín./máx. suportados | Sem ressalva |

SDK: `@adatechnology/scheduling-contracts` ganhou `ChannelSyncPort` e saiu `@adatechnology/beds24-channel-provider`
(adatechnology-packages#106, draft, 15 testes com fetch falso).

### Tradução pacote → diária e restrições (`modules/channels/`)

`buildChannelInventory` usa o mesmo resolvedor do site e do robô (`resolveStayRules`/`resolveStayPeriod`/`estimatePrice`) para cada dia de
entrada: dia sem entrada = `closedToArrival`; estadia fixa = `minStay = maxStay = noites`; saída só nos dias em que alguma estadia termina
(ou depois do mínimo, nas flexíveis) e nunca em folga de saída = `closedToDeparture`; data fechada = `closed`; noite ocupada = `available 0`.
Diária = total da menor estadia que cobre a noite ÷ noites. Toda entrada cuja soma das diárias no portal difere do preço do pacote vai para
`priceMismatches` (a tela mostra antes de ligar); preço "sob consulta" fecha a entrada (`unpricedArrivals`).
Exemplo (`channelInventory.test.ts`): R$ 4.500 por 2 diárias, temporada qua/qui/sex → domingo, vira R$ 2.250 por noite e fecha certo nas três
entradas (R$ 9.000, R$ 6.750, R$ 4.500); preço fixo que não cresce com as noites aparece como divergência em quarta e quinta.
`bun test src/test/channelInventory.test.ts`: 5 pass; `bun run typecheck` (api) verde.

### T4.1 — Teste ao vivo na conta de teste (2026-12-03, 20:59 UTC)

Conta Beds24 de teste da Ada (propriedade de teste, 1 quarto com 1 unidade). Convite com bookings (all), bookings-financial
(read), inventory (all), properties (read), channels (read); bookings-personal desmarcado. O convite foi trocado por refresh
token e guardado fora do git (`~/.config/reservada/beds24-test.env`, modo 600); nenhum segredo saiu em log ou mensagem.
Roteiro: `beds24-channel-provider` (PR #106) com `credentials.kind = 'refreshToken'`.

| Passo | Resultado |
|---|---|
| `listRooms` | 1 quarto, `unitCount` 1 |
| `pushInventory` 6 dias (diária R$ 225, mín./máx. 4/3/2 qua–sex, sem entrada sáb–dom, segunda fechada) | aceito; cota informada pela resposta: 96,9 de 100 créditos (o POST custou ~3,1) |
| Calendário lido de volta | igual ao enviado: faixas juntadas (`06–07` numa só), `noCheckIn`, `blackout` com `numAvail 0`, `price1` 225. Dia sem `minStay/maxStay` volta 1/365 (padrão do quarto) |
| Reserva criada pela API (2 adultos, R$ 450) | `getBooking` devolve `confirmed`, canal `direct`, `totalCents 45000`, unidade 1, sem nenhum dado pessoal |
| Reconciliação (`listBookingsModifiedSince` 10 min) | encontra a reserva |
| Cancelamento | `getBooking` devolve `cancelled` (a reconciliação vê cancelamentos) |

Observações: créditos vêm com casas decimais (96,9); a cota não apareceu nos cabeçalhos de `GET /authentication/token` e do
calendário, só no POST (o provider trata ausência como "sem informação"). Webhook não foi testado: precisa de URL pública
(fica para o staging, T8.1). Reserva de teste cancelada; o calendário de março/2027 da conta de teste ficou com os valores do teste.
