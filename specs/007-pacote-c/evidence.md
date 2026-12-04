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

## T1.3 — Regras de reserva e pagamento por empresa

- Onde moram: `tenants.site_settings.bookingRules` (jsonb, mesmo padrão das chaves da empresa; sem migration). Schema zod, padrões e limites em
  `apps/api/src/shared/booking/bookingRules.schema.ts` / `bookingRules.constant.ts`. Leitura para as outras tarefas:
  `resolveBookingRules(stored?: StoredBookingRules): BookingRules` (pura; valor ausente ou inválido volta aos padrões).
- API: `GET/PUT /v1/company/booking-rules` (`modules/company/bookingRules.routes.ts`), permissão `company:manage` (só dono, como as demais chaves da empresa),
  empresa sempre a do token. 400 lista todos os campos inválidos. Documentada no OpenAPI pelo registro de rotas (teste "every route is in the OpenAPI document" verde).
  Auditoria `company.booking_rules_changed` com `before`/`after` (novo `describeChange` em `TenantsService.mutateSiteSettings`).
- Painel: aba "Pagamento" em Empresa (`pages/company/BookingRulesSection.tsx`, `CancellationBandsEditor.tsx`, `bookingRulesDraft.ts`); Stepper, SelectMenu e Toggle da casa.
- Testes: `bookingRules.test.ts` (6) e `bookingRulesRoutes.test.ts` (5). O painel não tem suíte de componentes nem Playwright: verificado no navegador real (abaixo).
- Suíte da API: 1506 pass, 6 fail em 1512 (907 s, máquina com carga 15): os 6 são timeouts de `beforeAll` (30 s) em `botDateText`, `welcomeSurpriseOff`
  e `botLinksAndLocation`; reexecutados sozinhos: 0 falha (46 pass nos 5 arquivos). `bun run typecheck` verde nos três apps.
- Navegador (API 4166 + Vite 5166 desta árvore, banco `reservada_test_pacote_c`, encerrados): aba carrega os valores salvos; faixa repetida mostra o erro no campo; salvar mostra aviso;
  recarregar mantém; 375 px sem rolagem horizontal, botões ≥ 47 px; sem `select`/`input[type=number]` nativos. Captura: `/tmp/claude-1000/-home-miyazaki-Documents-personal-reservada/bb9f0fc1-ed10-46eb-80aa-0f16cd8fc6dc/scratchpad/booking-rules-375.jpg`.
  A janela do Chrome não redimensionou para 1366 (ficou 375/2048): 2048 sem overflow.

### Decisões fora do plano

- Permissão `company:manage` (dono) em vez de dono/gerente: é o RBAC das chaves da empresa e o dinheiro é do dono; GET também exige.
- Prazo da pré-reserva é editado em horas no painel (Stepper de 1 em 1); o valor guardado segue em minutos (mínimo 15). Minutos quebrados são arredondados ao salvar pelo painel.
- Abaixo da última faixa de cancelamento nada é devolvido; não se exige faixa com 0 dias.
- Gancho do sinal por pacote: apenas comentário em `BOOKING_RULES_DEFAULTS.depositPercent`.

## T1.3 — layout das faixas de cancelamento (Empresa → Pagamento)

Medido com Playwright (Chromium headless) em `/painel/empresa#pagamento`, 3 faixas, dono de desenvolvimento.

| Largura | Cruzamentos entre controles da faixa | Menor espaço lateral | Fora do cartão da faixa / da tela | Campo com scrollWidth > clientWidth | Sufixo em 2 linhas | Overflow horizontal do documento | Botão/campo < 44 px | Contraste do "−" desativado |
|---|---|---|---|---|---|---|---|---|
| 1366 | 0 | 24 px | 0 | 0 | 0 | 0 | 0 | 3,4:1 |
| 1150 | 0 | 24 px | 0 | 0 | 0 | 0 | 0 | 3,4:1 |
| 768 | 0 | linhas quebram (Remover à direita) | 0 | 0 | 0 | 0 | 0 | 3,4:1 |
| 375 | 0 | uma coluna, 14 px entre blocos | 0 | 0 | 0 | 0 | 0 | 3,4:1 |

Mudanças: faixa em flex com espaço de 24 px e `Remover` ao fim da linha (48 px de altura); celular (≤ 600 px) um cartão por faixa, título "Faixa N", campos e `Remover` em largura total; stepper com sufixo `nowrap` e botões que não encolhem; "−"/"+" desativado sem `opacity` (cor `--ink-soft` clareada sobre `--surface`, borda `--slate`).

### T1.3 — rodada 2 (revisão independente): todos os Steppers

Playwright, banco próprio, em 1366 / 1150 / 768 / 375. Telas: `/empresa#pagamento` (15 steppers), `/empresa#reservas` (2), `/cardapio/regras` evento, hospedagem e "Por perfil" com perfis automáticos (9), `/reservas` → Nova reserva (2), `/calendario` → Nova temporada (1).

| Verificação (todas as telas e larguras) | Resultado |
|---|---|
| Controles a menos de 4 px um do outro ou sobrepostos | 0 |
| Botão/valor/dica fora do campo, do cartão ou da tela | 0 |
| Campo com scrollWidth > clientWidth | 0 |
| Rótulo ou sufixo em 2 linhas | 0 |
| Overflow horizontal do documento | 0 |
| Botão do stepper < 44 px a 375 | 0 |
| Desativado (stepper, `Remover`, `Salvar`), menor contraste | 3,4:1 (era 2,56:1 no `Remover`) |
| Anel de foco do stepper | 3 px `--teal`, 4,14:1 (era 1,15:1) |
| Faixas: esquerda do stepper de devolução em cada linha | 608 px nas 3 linhas (1366 e 1150) |

Mudanças: stepper ocupa 100 % do campo (máx. 360 px), valor com `min-width: 0` e botões fixos; faixas com largura fixa de 292 px por stepper; formulário da empresa em uma coluna abaixo de 900 px; `.rules-numbers` com 3 colunas só a partir de 1360 px; botões primário, perigo e secundário desativados sem `opacity`.

### Revisor de telas (independente) — commit 8fab286: APROVADO

Rodada 1 (dc4602c) reprovada: steppers estouravam a coluna em 768 px em 3 telas; "Remover" desabilitado 2,56:1.
Rodada 2 (8fab286) aprovada em 1366/1150/768/375 nas 7 telas com stepper; foco 4,14:1; desabilitados ≥ 3,4:1.

**Pendência fora desta mudança (já existia):** botões desabilitados por `opacity` sem contraste mínimo —
paginador `.pager` de Conversas (1,93:1) e Cardápio (2,11:1), que vêm dos pacotes de tela do SDK
(`conversations-ui`, `products-ui`); no painel, `.icon-btn:disabled`, `.range-tab:disabled`, `.gallery-grip:disabled`
e `.cv-workspace-toggle` desabilitado (3,08:1, indistinguível). Corrigir no SDK por PR e no painel numa task própria.

### Suíte completa da API depois de T1.3 + layout (8fab286)

- Rodada completa com a máquina em carga 16–46 (outras sessões): 1530 pass, 11 fail, todas por tempo esgotado
  (5 s nos testes, 30–60 s no `createTestContext`); nenhuma asserção falhou.
- Os arquivos que falharam, rodados à parte: `guestPhoneCpf`, `mailEnvironmentMark`, `securityFollowups`,
  `siteBehavior` → 52 pass, 0 fail; `marketingWhatsapp` → 6/6 em duas repetições (1 falha por tempo na 1ª).
- Antes: `botDateText`, `welcomeSurpriseOff`, `botLinksAndLocation` → 35/35 à parte; a falha deles vinha de um servidor
  de dev deixado ligado no mesmo banco de teste (o `DROP SCHEMA` do contexto esperava a conexão).
- Conclusão: sem regressão; a suíte não aguenta a máquina sobrecarregada (cada arquivo recria o banco inteiro).
  Pendência: rodar a suíte completa de novo com a máquina ociosa antes do staging (T8.2).

## T1.2 — Timers da reserva sobre o SDK `job-queue` (0.1.0)

- Pacotes `@adatechnology/job-queue-contracts` e `@adatechnology/job-queue-module` 0.1.0 (npm), `bun.lock` commitado.
- Migration: `runJobQueueMigrations` em `migrate.ts` (schema `job_queue`, journal próprio `drizzle.job_queue_migrations`, mesmo caminho dos outros módulos do SDK). Nada criado fora do journal; o reset dos testes também derruba `job_queue`.
- Porta `ReservationJobScheduler` (`modules/shared/jobs/`): `schedule` (referência `reservation:<id>`, chave `<kind>:<reservationId>[:<suffix>]`, `ownerRef` = empresa, payload só `tenantId`/`reservationId`) e `cancelPending`. Tipos: `expire_hold`, `charge_balance`, `remind_balance`, `post_sale`, `issue_invoice`, `channel_push`.
- `ReservationsService.setStatus` troca o status e cancela os jobs pendentes **na mesma transação** (`cancelled`, `refused`, `expired`); rollback desfaz os dois.
- Worker: `start()` só em `PROCESS_ROLE` `all`/`worker`, `stop()` no shutdown; no `cron` roda `purgeFinished()` junto das rotinas diárias (a recuperação de lease vencido já é do `runOnce` do worker).
- **Handlers registrados: nenhum.** Os handlers vêm com as tasks de cada efeito (`expire_hold` em T1.7; `charge_balance`/`remind_balance` em T3.4; `post_sale`, `issue_invoice`, `channel_push` nas suas). Até lá, job de tipo sem handler vira `failed` com motivo claro e dispara `onExhausted` — nunca é dado como concluído. Nada agenda esses jobs ainda (o primeiro agendamento é T1.6).
- `onExhausted`: log sem PII (`jobId`, `kind`, `attempts`) + aviso no sino da equipe (`buildJobExhaustedNotice`, categoria `reservation_job`, permissão de reservas, dedupe por job, só ids/texto fixo), mesmo `StaffNotifier` das outras filas.
- Testes: `reservationJobScheduler.test.ts` (fila em memória + relógio falso do SDK: chave, payload, idempotência, cancelar só a reserva certa, cancelado não roda) e `reservationJobs.test.ts` (Postgres de teste: idempotência, cancelar/recusar pela rota do painel, expirar pelo serviço, confirmar não mexe, rollback não deixa job, tipo sem handler → `failed` + aviso). 11/11; mais `reservationHolds`, `api`, `reservationReschedule`, `reservationRequests`, `staffPush`, `reservationClaims` sem regressão (typecheck limpo).

### T1.2 — ajustes da revisão

- Teste de atomicidade: falha forçada depois do `cancelPending` dentro da transação do `setStatus` → status continua `pending` e os 6 jobs continuam `pending`.
- Encerramento: `stopTimeoutMs` do worker em 4 s, para um handler lento não consumir os 10 s do `SHUTDOWN_TIMEOUT_MS` antes do WhatsApp e do banco.
- `onExhausted` loga em `info` (o SDK já loga `job_failed` em erro); o aviso à equipe continua.
- Follow-ups gravados em `tasks.md` (T1.6/T1.7/T3.4): `suffix` por pré-reserva ao rearmar, handlers relendo o status, `reschedule` na troca de data, api migra antes de worker/cron.

## T1.4 — Feriados (`@adatechnology/holidays` 0.1.0)

- SDK no lugar da tabela própria: `shared/time/holidays.ts` perdeu a tabela fixa e o cálculo da Páscoa; `occasionOf` pede o feriado ao calendário do SDK (com facultativos, sem a Quarta-feira de Cinzas, como antes). Nomes passam a vir do SDK (ex.: "Carnaval (segunda-feira)"). Continuam no produto só `daysBetweenIso` e as datas comemorativas da empresa. As cópias no painel (`frontend-panel/src/ui/dateRange/holidays.ts`) e no site não foram tocadas: follow-up.
- Migration `0050_tenant_holidays` (journal Drizzle, rollback no topo do SQL): `tenant_holidays` (id, tenant_id, date, name, is_recurring, created_at), único (tenant, data).
- Rotas `GET/POST /v1/company/holidays`, `DELETE /v1/company/holidays/:holidayId`, `PUT /v1/company/holidays/settings`, todas `company:manage`; escrita sempre pelo tenant do token (id de outra empresa → 404); auditoria `company.holiday_created|removed|settings_changed` (criar/remover na mesma transação do dado).
- Opção por empresa dos facultativos (Carnaval, Corpus Christi): `siteSettings.holidaySettings.includeOptionalNationalHolidays` (zod `holidaySettings.schema.ts`, padrão `false`).
- `HolidayCalendarProvider`: calendário do SDK por empresa e ano (nacionais + facultativos se ligados + municipais; recorrente expande ano−1..ano+1; 29/02 recorrente pulado em ano comum), cache por `tenant:ano`, `invalidate(tenantId)` chamado em criar/remover/opção.
- Regra de preço no pacote: `details.pricing.holiday` opcional `{ adjustment: percent (-90..500) | night_cents, appliesToEve?, appliesToBridge? }`. Pacote sem a chave: parse idêntico e preço inalterado.
- Função pura `priceNights` (`shared/booking/holidayPricing.ts`): noites + calendário + regra → linhas `{ date, baseCents, cents, reason: base|season|holiday|eve|bridge, holidayName }` e total em centavos inteiros. Precedência feriado > véspera > emenda > temporada > base. **Contrato para a T1.5**: o `quoteStay` calcula o preço-base de cada noite (pacote/temporada/perfil) e passa por `priceNights`; `estimatePrice` não foi alterado.
- Testes: `holidayPricing.test.ts` (15: feriado, véspera, véspera de 1º de janeiro, emenda, municipal, facultativo ligado/desligado, recorrente, 29/02, pacote sem regra, schema) e `holidaysRoutes.test.ts` (6: CRUD + auditoria, 409 duplicado, 400, 403 gerente/401, BOLA 404, opção + cache do provider). Regressão: `botDateConfirmation`, `stayRules`, `packageRules`, `bookingRulesRoutes`, `botFlows` → 79/79 com `holidayPricing`. `bun run typecheck` limpo.
- Fora desta task: tela no painel (cadastro de feriados, opção dos facultativos e campo de preço de feriado no pacote) — precisa passar pelo revisor de telas; fica como follow-up.

### T1.4 — ajustes da revisão

- Emenda de 31/12 (segunda antes de terça 01/01): o SDK arquiva a emenda no ano do feriado; `priceNights` consulta `bridgeDays` do ano e do ano seguinte. Teste 2029-12-31.
- Cache do `HolidayCalendarProvider`: TTL de 60 s e versão por empresa (leitura iniciada antes de `invalidate` não grava o calendário velho). O cache é **por processo** (api e worker são serviços separados): `invalidate` só alcança o processo que mudou o dado, o TTL cobre os demais. Testes com relógio injetado e leitura em voo.
- Janela de anos: `calendarForRange({ tenantId, from, to })` expande os feriados municipais em todos os anos do intervalo ± 1; `calendarFor({ year })` passou a usá-lo. Contrato no JSDoc; a T1.5 chama `calendarForRange` sobre o período da estadia.
- `occasionOf` agora recebe o calendário da empresa (opção dos facultativos + municipais): robô, "Testar uma data" e preço concordam. Ligado em `BotFlowServices.holidayCalendars`, `loadOccasions` (um intervalo por chamada) e na rota `/v1/stay-rules/test`. **Decisão:** nomes ao hóspede continuam curtos pelo mapa `FRIENDLY_HOLIDAY_NAMES` (Ano-Novo, Independência, Carnaval); os demais nomes do SDK já coincidem com os antigos; feriado municipal sai como a empresa digitou; Quarta-feira de Cinzas nunca é anunciada. Efeito: Carnaval e Corpus Christi deixam de aparecer no robô quando a empresa não ligou a opção (antes sempre apareciam).
- `night_cents` agora mínimo 1 centavo.
- Pendente de decisão do dono: piso de -90% no percentual (permite desconto de feriado).

## T1.5 — Cotação única (`quoteStay`)

- Núcleo único de preço: `shared/booking/stayPricing.ts` (`priceStay`): preço-base por noite (diária por dia da semana; perfil/composição = preço da estadia repartido em centavos inteiros, as primeiras noites levam a sobra) -> `priceNights` (feriado, véspera, emenda, temporada). Pacote sem regra de feriado: total idêntico ao `estimatePrice` (teste de equivalência por modo). Evento não leva regra de feriado (a regra é de noite de hospedagem).
- Condições de pagamento: `shared/booking/paymentTerms.ts` (puro): sinal = % da empresa ou `details.pricing.depositPercent` do pacote (campo novo, opcional, 1-100); saldo vence N dias antes da entrada; dentro da janela (hoje >= vencimento) o total vira devido agora; boleto só com entrada >= mínimo de dias; validade da pré-reserva por canal (bot usa a regra do WhatsApp); sinal + saldo = total sempre.
- Serviço: `modules/quotes/quoteStay.service.ts` (`QuoteService.quoteStay`, relógio injetado). Reaproveita `preparePackageBooking` (capacidade, dia de entrada, duração fixa, temporada, fechamentos, perfil pela composição) e acrescenta cupom (somente leitura: `resolveCoupon` + `estimateBooking`, nada é resgatado; cupom ruim volta em `coupon.status = invalid` com a mensagem e o preço fica sem desconto), condições de pagamento e a lista `reasons` em pt-BR. Pacote sob consulta: `status: on_request`.
- Rota: `POST /v1/public/:slug/quotes` (pública, 60/min por IP, zod; corpo sem preço, canal ou empresa: canal é sempre `site`, empresa vem do slug; pacote de outra empresa = 404).
- Um só cálculo nos chamadores: `ReservationsService.create/update` (via `preparePackageBooking`, agora com `holidayCalendars`), resumo do robô, oferta de pacotes do robô e "Testar uma data" usam `priceStay`; o site chama a rota (`useStayQuote`) em vez de `estimatePrice` para o total.
- Testes: `paymentTerms.test.ts` (6), `stayPricing.test.ts` (8), `quotes.test.ts` (14: feriado, véspera, feriado municipal, idades, preço nunca do cliente, 404 outra empresa/slug, 400, 429, sinal da empresa e do pacote, saldo dentro/fora da janela, boleto, validade, cupom válido/desconhecido/expirado/futuro). Regressão: ver abaixo.
- Mudanças visíveis ao hóspede: (1) resumo da pré-reserva no site só mostra o valor quando a idade de cada criança está informada (o servidor exige) e depois de ~250 ms (consulta); (2) pacote com regra de feriado passa a cobrar feriado/véspera/emenda no valor estimado (nenhum pacote tem a regra ainda; tela de cadastro é follow-up da T1.4). Tela a passar pelo revisor: pré-reserva do site (`PackageBookingSummary`).
- Decisões: rota em `/v1/public/:slug/quotes` (padrão das rotas públicas; `/v1/quotes` não teria como achar a empresa); oferta automática (campanha sem código) continua aplicada só no resumo do site e no create; o quote só confere cupom digitado. Uso único por pessoa do cupom não entra na cotação (precisa de identidade).

### T1.5 — ajustes da revisão

- Limite de estadia: `MAXIMUM_STAY_NIGHTS = 60` (`stayPricing.ts`). A rota recusa (400) saída <= entrada, estadia acima do limite e ano > 2100; `priceStay` lança `ValidationError` acima do limite antes de montar qualquer lista (robô e painel passam por ele); `QuoteService` recusa saída <= entrada (evento: saída < entrada). `spreadOverDays` com lista vazia devolve vazio. Cache do `HolidayCalendarProvider` limitado a 200 entradas (vencidas saem primeiro, depois as mais antigas). Teste: 9999-12-31 e 61 noites -> 400 em < 5 s; 300 intervalos de anos -> cache <= 200.
- Cupom: desconto preso a [0, subtotal]; no canal `site` toda recusa (desconhecido, expirado, esgotado, não aplicável) devolve a mesma mensagem (`Cupom inválido ou fora da validade`); canais bot/painel recebem o motivo. Digitar cupom na cotação usa o mesmo limite do teste de cupom (20 a cada 10 min por IP) além dos 60/min da rota.
- Boleto: `boletoHoldExpiresAt` (puro, `paymentTerms.ts`) = vencimento + `boletoExtraBusinessDays` dias úteis do calendário da empresa, até 23:59:59 de Brasília (UTC-3, sem horário de verão). A cotação devolve `boletoHoldExpiresAt` quando o boleto está disponível, **supondo boleto emitido hoje com vencimento em 3 dias** (`BOLETO_ASSUMED_DUE_DAYS`): a regra real de emissão é da T3.x; ao implementá-la, trocar só a data de vencimento. `isPrepaidBookingEnabled = false`: sem sinal, sem validade, sem forma de pagamento (saldo = total, nada cobrado online).
- Robô: leitura de calendário que falha não derruba resumo nem oferta (`findCalendarOrUndefined`: preço sem regra de feriado, aviso no log sem dado pessoal). Linhas itemizadas voltam sempre (como antes), com uma linha "Ajuste de diárias" quando feriado/proporcional mudam o total (chave `stay.rules.priceAdjustment` no API e nos 4 idiomas do site). Mudança visível restante: o resumo do site depende da consulta ao servidor (somente com a idade de cada criança informada) e aparece após ~250 ms.
- OpenAPI: `defineRoute` aceita `responseSchema`; a rota de cotação documenta a resposta 200.
- Testes: `quotes.test.ts` 22, `stayPricing.test.ts` 9, `paymentTerms.test.ts` 10. A cotação de empresa sem pré-reserva paga e o boleto quando o pagamento integral já é devido estão cobertos.

### T1.5 — segunda revisão

- Rota de cotação: o schema só recusa datas invertidas (noites < 0). Quem decide se o mesmo dia é estadia (recusa, 400) ou evento (aceita) é o `QuoteService`. Testado em `quoteLimits.test.ts`.
- Oferta do robô: `ValidationError` de `priceStay` (mais de 60 noites) é capturado por pacote; aquele pacote fica sem estimativa e os demais seguem.
- Edição de reserva no painel (decisão): se a reserva guardada e a nova estadia passam de 60 noites, não reprecifica e mantém o preço guardado (`skipPricing`). Caso contrário reprecifica; esticar uma estadia normal além de 60 noites devolve 400 claro.

## T1.6 — `placeHold` (pré-reserva por site, robô e painel)

- Serviço único `PlaceHoldService` (`modules/reservations/placeHold.service.ts`, guardas em `holdGuards.ts`): `holdOrRequest` (site e robô: com `isPrepaidBookingEnabled` e hospedagem com preço vira `awaiting_payment`; sem a opção, evento, mesa ou pacote sob consulta segue o pedido `pending` de sempre), `placeHold` e `convertToHold` (painel: `pending` -> pré-reserva).
- Preço, sinal, saldo, vencimento e prazo vêm do `QuoteService` (nunca do cliente; o corpo do site ignora `totalCents`, `depositCents`, `holdExpiresAt`). Boleto usa `boletoHoldExpiresAt`; forma fora da lista da cotação -> 400. Sem forma escolhida: a primeira da cotação (Pix).
- Mesma transação (`guardOverlap`, extraído para `reservations/guardOverlap.ts`, com o retry de deadlock da T1.1): trava por contato (advisory), limite de pré-reservas ativas (`maxActiveHoldsPerContact`, padrão 2; contato = telefone normalizado ou e-mail, nunca logado; 409 `ACTIVE_HOLDS_LIMIT_REACHED` em pt-BR), varredura que marca `expired` as pré-reservas vencidas que colidem nos mesmos espaços (cancela os timers delas, auditoria `system` / `hold_deadline`), insert `awaiting_payment` com `hold_expires_at` e o snapshot, e `expire_hold` agendado com `suffix` = instante do prazo (chave por pré-reserva; reabrir não reutiliza a chave de um timer cancelado).
- Migration `0051_reservation_hold_terms` (rollback no topo): `payment_total_cents`, `deposit_cents`, `balance_cents`, `balance_due_on`, `payment_method` (CHECK: forma válida e sinal + saldo = total). `ReservationView.hold` expõe os termos.
- Troca de data pelo hóspede: `ReservationJobScheduler.shiftCheckInDerived` move os timers medidos do check-in (`charge_balance`, `remind_balance`; `expire_hold` e `post_sale` não) pelos mesmos dias, na transação da troca, e o vencimento do saldo guardado acompanha. Hoje nada agenda `charge_balance`/`remind_balance` (T3.4): testado com timers agendados à mão.
- Canais: site `POST /v1/public/:slug/reservation-requests` (corpo aceita `paymentMethod`; resposta traz `hold`; `quote-requests` continua `pending`); robô (a ação `CREATE_RESERVATION_REQUEST` chama `holdOrRequest`; texto novo `reservation_hold_confirmed` nos 4 idiomas, no lugar de `reservation_confirmed`); painel `POST /v1/reservations/:id/hold` (`totalCents` só para pedido sem preço; pedido com preço recusa o valor; auditado em `reservation.status_changed` com antes/depois e `hold`), e `GET /v1/reservations/:id` devolve `canPlaceHold`.
- Testes novos: `placeHold.test.ts` (14), `placeHoldBot.test.ts` (2), `reservationRescheduleJobs.test.ts` (1), +1 em `reservationJobScheduler.test.ts` (5 no arquivo).

### Decisões fora do plano

- **Oferta automática (campanha sem código) não se aplica à pré-reserva**: o preço da pré-reserva é o da cotação, que só conhece cupom digitado; aplicar a oferta no `create` faria cobrar um valor diferente do mostrado. Aberta: decidir se a cotação passa a conhecer a oferta automática.
- **Concorrência** (revisada na correção da T1.6): com a transação do chamador, `withCouponLock` toma o `pg_advisory_xact_lock` na própria conexão (sem transação aninhada em outra conexão e sem fila em processo); isso também tira a armadilha de `SiteBookingsService.createTableBooking`. O limitador de 4 transações simultâneas continua, porque o cupom digitado ainda é resolvido e resgatado pelo módulo de campanhas em conexão própria (segurar 1 e pedir outra com o pool cheio trava); a passagem de vaga do limitador foi corrigida (sem furo entre a saída de uma e a entrada de outra).
- Forma de pagamento: robô e painel usam a padrão (Pix); só a API do site aceita escolher. Sem seletor na tela por enquanto.
- `hasPet` não é gravado na reserva: a conversão pelo painel usa o preço já guardado (estimativa/desconto do pedido), que já considerou o pet.
- Evento e "sob consulta" continuam `pending`; o painel converte (valor definido pela equipe quando o pacote não tem preço).

### Mudanças visíveis (para o revisor de telas)

1. Site, diálogo de pré-reserva, tela de sucesso (`PreReservationSuccess`): com pré-reserva paga, em vez de "A equipe confirma a data e o valor... nenhum pagamento foi feito" mostra "Datas reservadas para você até {prazo}. Sinal de {valor} (valor total: {total})..." (`reservation.preReservation.held`, 4 idiomas). A introdução do diálogo ("Nenhum pagamento é feito aqui") não muda: follow-up quando o site souber que a empresa recebe sinal.
2. Painel, detalhe da reserva: botão "Gerar pré-reserva paga" (só em pedido `pending` de hospedagem/evento com pacote e empresa com a opção ligada; confirmação antes), campo "Valor total da pré-reserva" (MoneyInput) só quando o pedido não tem preço, linha "Pré-reserva paga" (sinal, total, forma, prazo) e, no histórico, as linhas "Valor: ... -> ..." e "Pré-reserva paga: sinal ... de ...".
3. Robô: texto novo da confirmação com prazo e sinal (editável em Robô > Textos).

### Pendências
- Aviso por e-mail ao hóspede ainda diz "pré-reserva recebida/aguardando confirmação" (modelo `guest-prebooking-received`): texto de pré-reserva paga e instruções de pagamento vêm com T1.7/T3.2. **Não ligar `isPrepaidBookingEnabled` em empresa real antes da T3.2** (cobrança).
- Telas não verificadas no navegador nesta task (typecheck verde); passam pelo revisor de telas.

### Correção da T1.6 após a revisão independente (commit seguinte)

- **Colisão de chave do timer (alta)**: o sufixo do `expire_hold` agora é um nonce (uuid) por pré-reserva, gerado a cada agendamento; `schedule` devolve o job e, se ele não estiver `pending`, lança `HoldTimerNotLiveError` (500, vai ao Sentry). Teste: a mesma reserva convertida duas vezes no mesmo dia com boleto (recusada e reaberta entre as duas) tem timer vivo nas duas (2 jobs `expire_hold`, 1 pendente).
- **Varredura (média)**: a pré-reserva varrida **mantém o `expire_hold` vivo** (o handler da T1.7 relê o status e avisa o hóspede uma vez, idempotente); só os outros timers são cancelados (`cancelPending({ keepKinds })`). O uso do cupom da varrida é devolvido **depois do commit** (o módulo de campanhas usa conexão própria e não aceita o executor); falha ao devolver é só registrada em log, nunca derruba a nova pré-reserva. **Resposta à pergunta aberta da T1.7**: o handler tem de tratar reserva já `expired` como "avisar e encerrar".
- **Limite por e-mail (média)**: trava consultiva do telefone e do e-mail do contato, as duas, sempre em ordem alfabética (sem deadlock entre pedidos que dividem uma identidade). Teste: 3 pré-reservas simultâneas do mesmo e-mail com telefones diferentes e limite 1 -> 1 passa.
- **Relógio (média)**: varredura e limite comparam com `now()` do banco; o relógio injetado só vale em teste (`dependencies.now`). O prazo gravado vem da cotação (relógio do app), a comparação é no relógio do banco: os dois precisam de NTP; a diferença é de segundos contra um prazo de horas. Teste: sem relógio injetado, prazo +1 h segura as datas, prazo -1 h libera.
- **Conversão com linha velha (média)**: dentro da transação, a linha travada precisa ser conversível e ter pacote (nunca varre com `packageId` vazio) e o `updatedAt` tem de ser o da linha usada na cotação; senão 409 `RESERVATION_CHANGED_MEANWHILE`. Teste com leitura simulada velha.
- **Baixo**: o id criado e a devolução do cupom ficam por tentativa (também cobrem falha no commit); laço simples no lugar de `Promise.all` numa conexão só (varredura e `shiftCheckInDerived`); o timer deslocado nunca cai no passado (`max(agora, ...)`); `PlaceHoldService` dividido (`placeHold.service.ts` 197 linhas, `holdTerms.ts`, `holdGuards.ts`).
- Testes: `placeHold.test.ts` 19 (eram 14), `reservationJobScheduler.test.ts` 7 (eram 5); demais arquivos afetados (cupom, campanhas, robô, reservas, site, remarcação) verdes.

## T1.7 — `expire_hold` (expiração da pré-reserva)

- Handler `createExpireHoldHandler` (`modules/reservations/holdExpiry.service.ts`), registrado no worker em `app.ts` (referência tardia: o handler precisa do e-mail e do WhatsApp, criados depois da fila; timer que dispara antes disso falha e é repetido pela fila). Relê a reserva com trava de linha e age pelo que encontra: `awaiting_payment` vencida (relógio do banco) → `expired`, auditoria `system` (`from`/`to`, origem `hold_timer`), cancela os demais timers, devolve o uso do cupom depois do commit, publica o evento e avisa o hóspede; já `expired` (varrida por outra pré-reserva) → só avisa; `confirmed`/`cancelled`/`refused`/`pending` → nada; `awaiting_payment` com prazo adiante do timer (há um timer mais novo) → nada; prazo igual ao do timer mas ainda no futuro para o relógio do banco (diferença de relógio) → erro, a fila repete; reserva inexistente → `PermanentJobError`.
- **Idempotência do aviso**: sem coluna nova. A chave é o nonce do timer (`expire_hold:<reserva>:<nonce>`): WhatsApp pela fila durável (`wa:hold-expired:<reserva>:<nonce>`, única por empresa) e e-mail pelo `dedupeKey` do módulo de notificação (`mail:mail.guest.hold-expired:<reserva>:<nonce>`). Retry, entrega dupla e duas execuções simultâneas enfileiram uma vez; um canal falhando não impede o outro (`allSettled`) e o timer repete só o que falhou. Nada de dado pessoal no payload do job nem no log (só ids).
- **WhatsApp**: dentro da janela de 24 h vai o texto editável novo `reservation_hold_expired` (Robô → Textos, com tradução en/es/zh-CN, variáveis `{{reservationCode}}` e `{{bookingUrl}}`); fora dela, o modelo aprovado `reserva_prereserva_expirada` (novo em `RESERVATION_TEMPLATES`, também oferecido à equipe pela tela de modelos quando a reserva está `expired`); sem modelo aprovado na Meta, fica só o e-mail. Em staging/desenvolvimento só registra em log, como os demais avisos ao hóspede. Decisão feita na hora do envio (a janela pode mudar entre o enfileirar e o enviar).
- **E-mail**: modelo `mail.guest.hold-expired` (`templates/guest-hold-expired.html` + en/es/zh-CN, assunto traduzido, cartão-resumo com pílula "Prazo encerrado", botão "Reservar novamente" para o site), semeado como os demais pelo catálogo `mailTemplates.json`. Só vai se a reserva tem e-mail.
- Aviso no sino da equipe: **não feito** (opcional; a grade da T1.8 mostra a pré-reserva vencida e a falha de envio já cai no sino pelo `onExhausted`/fila de saída).
- Resíduos da T1.6: (a) teste de que o cupom digitado da pré-reserva varrida é devolvido depois do commit (`holdExpiry.test.ts`, com campanha e resgate reais); (b) o limite de transações simultâneas do `placeHold` deriva do tamanho do pool (`DATABASE_POOL_SIZE`, 40%, hoje 4 de 10) e o teste garante que 2 conexões por pré-reserva ainda cabem no pool.
- Regressão do aceite: pré-reserva vencida pelo relógio do banco, worker parado, não bloqueia o novo pedido; depois o worker sobe, roda o timer mantido e o aviso sai uma vez (uma segunda entrega não acrescenta nada).
- Testes: `holdExpiry.test.ts` 19 (ramos por status, cupom, idempotência sob retry e execução dupla, varrida avisada uma vez, worker parado e depois ligado, remetente do WhatsApp por janela/modelo/ambiente, pool). `mailRenderer.test.ts` passou de 25 para 26 modelos pt-BR. Typecheck da API limpo.
- **Pendências**: submeter `reserva_prereserva_expirada` (pt_BR, 2 parâmetros) à Meta; o texto do robô sai em português (fora de um turno do robô não há idioma do contato; o e-mail usa o idioma do hóspede).

### T1.7 — ajustes da revisão

- E-mail: `MailService.sendGuestReservationMailOrThrow` (sem engolir erro; o `sendGuestReservationMail` continua sendo o mesmo corpo dentro de `safely`) é o que o aviso usa; falha ao enfileirar rejeita e o timer repete, a chave de dedupe impede o 2º envio. O e-mail só sai com a reserva ainda `expired` (`onlyIfStatus`). Quem perde a corrida na chave de dedupe numa execução simultânea pode ser rejeitado e é repetido.
- Cupom: a devolução (idempotente) roda também no ramo "já expirada" e não é mais engolida; falha rejeita antes do aviso e a repetição recupera. `publish` só depois do cupom e do aviso.
- `HOLD_STATUS.EXPIRED` no lugar do literal; `failNotReady` acima do comentário do roteador.
- `startState` do `sendText` do SDK (meta-whatsapp-module 0.17.0): só é usado em `getOrCreate` quando a sessão **não existe**; sessão existente volta intacta (`index.js` `getOrCreate`). Nada a mudar.
- Testes: `holdExpiry.test.ts` 22 (e-mail que falha 1× → 1 e-mail, cupom que falha 1× → liberado e aviso 1×, e-mail não sai se reaberta).

- Corrida na chave de dedupe: `sendGuestReservationMailOrThrow` trata violação única (23505) no índice `idx_notifications_dedupe` como já enfileirado (`mail/dedupeConflict.ts`, olha a cadeia de `cause`); qualquer outro erro continua rejeitando. Teste de execução dupla volta a exigir as duas resolvidas, 1 e-mail e 1 job de WhatsApp (`holdExpiry.test.ts` 23).

## T1.10 — Regra de feriado com piso 0% (P3)

- `details.pricing.holiday.adjustment` percent agora `0..500` (`packageDetails.schema.ts`); negativo é recusado na escrita (400 no painel). Mensagem: "A regra de feriado só aumenta o preço; desconto por data é oferta".
- Leitura leniente (`readPackageDetails`): pacote guardado com percent negativo lê como 0% (o restante do preço é preservado, em vez de virar "sem regras") e registra um aviso por processo, sem dado pessoal. Nenhum pacote do seed/pack tem a regra.
- Testes em `holidayPricing.test.ts` (19): escrita recusa -1/-90 e aceita 0; leitura de -20 vira 0 e mantém o preço por dia da semana. Regressão `quotes`, `stayPricing`, `paymentTerms` verdes. Typecheck limpo.

## T1.9 — Ofertas automáticas na cotação (P1)

- **Elegibilidade reaproveitada, não duplicada**: `CampaignSiteService.findOffer` chama o `findAutomatic` do módulo de cupons com o item real (pacote + preço de tabela), então janela, escopo por pacote, limite de usos, subtotal mínimo e teto de desconto são as regras do módulo; várias ofertas → a de maior desconto. Lê só: o uso é contado quando a reserva resgata.
- **Decisão** (`campaigns/offerDecision.ts`, pura): sem oferta, uma, melhor das duas, oferta × cupom sem soma (maior desconto vence; empate fica com a oferta, que não gasta uso de cupom), oferta que soma (cupom calculado sobre o preço depois da oferta); total nunca abaixo de 0 e `oferta + cupom = tabela − total`.
- **Soma com cupom por oferta**: tabela própria `campaign_offer_settings (tenant_id, campaign_id, stacks_with_coupon default false)` — o módulo de cupons (SDK, fora do alcance sem PR) não tem campo para isso. Migration aditiva `0052_offer_snapshot_in_hold` (rollback no topo). **Sem tela nem rota** para ligar a soma: só por banco; follow-up do painel (formulário de campanha vem do SDK).
- **Cotação** (`quoteStay`): resposta ganha `listPriceCents`, `offer { id, name, discountCents }` (a rota pública devolve só `name` e `discountCents`), `coupon.status` novo `superseded` (cupom válido que perdeu para oferta maior), `discountCents` = oferta + cupom, `totalCents` = tabela − descontos; `subtotalCents` continua igual à tabela. `reasons` diz quem venceu. Sinal e saldo saem do total já descontado (soma exata). Cotação com `fixedTotalCents` (painel, valor já fechado) não aplica oferta.
- **Pré-reserva**: o termo da cotação (`ReservationHoldTerms`) carrega tabela, oferta e `isCouponSuperseded`; `create` resgata exatamente isso: a oferta num pedido próprio do módulo (`orderRef.kind = reservation_offer`, assim oferta e cupom digitado convivem na mesma reserva), o cupom sobre o preço depois da oferta, e confere `total = paymentTotalCents`; divergência (oferta esgotou entre a cotação e a pré-reserva) → 409 `PRICE_CHANGED_MEANWHILE`, nada gravado, usos devolvidos. Snapshot na reserva: `list_price_cents`, `offer_campaign_id`, `offer_name`, `offer_discount_cents`, `coupon_discount_cents` (+ check de coerência). `releaseBooking` devolve o uso do cupom **e** o da oferta: expiração (T1.7), varredura (T1.6), recusa/cancelamento passam a devolver a oferta sem mudar esses caminhos; reabertura resgata de novo oferta e cupom.
- **Site / robô / painel com os mesmos números**: site (`PackageBookingSummary`) deixou de calcular % no navegador: usa `listPriceCents → totalCents` da cotação do servidor ("de R$ X por R$ Y (oferta …)"); o cupom só entra na cotação depois que o campo o validou (cada cotação com código gasta o limite de 20/10 min). Robô: resumo usa `quoteStay` (canal bot) → linhas "Oferta <nome>: -R$", "Desconto de N%: -R$" e "Valor com desconto"; chave nova `offer` nos 4 idiomas do texto do resumo. Painel: linha "Pré-reserva paga" começa com "De R$ X por R$ Y (oferta … + cupom)" quando houve desconto.
- **Fora do que mudou (decisão)**: pedido que **não** vira pré-reserva (empresa sem pré-reserva paga, evento, mesa, sob consulta) segue com a regra antiga de um desconto só (cupom digitado, ou a oferta automática gravada nas colunas de cupom; testes de `campaigns` e a regra de "um uso por pessoa" intactos). Nesses casos a equipe confirma o valor de qualquer jeito; só diverge da cotação quando há cupom digitado **e** oferta (a cotação mostra o maior/soma, o pedido grava o cupom).
- Testes: `offers.test.ts` 15 (puro 2; cotação: sem oferta, uma, vazamento do id, duas → melhor, oferta × cupom nos dois sentidos, soma e total ≥ 0, vencida/futura/desligada/outro pacote; pré-reserva: snapshot, oferta + cupom somando com os dois usos, cupom que perdeu e cupom que ganhou, uso contado e devolvido na expiração com limite 1, 409 com oferta esgotada; paridade site × painel). `botCoupon` ganhou a linha da oferta. `placeHold` ajustado ao formato novo da pré-reserva (campos aditivos).
- Mudanças visíveis para o revisor de telas: (1) site, diálogo de pré-reserva: o resumo passa a "Estimativa: de [R$ tabela] por [R$ final] (oferta X + cupom Y), a equipe confirma o valor" (4 idiomas; antes "com N% de desconto"); sem desconto, texto de antes. (2) painel, detalhe da reserva: prefixo "De R$ … por R$ … (oferta … + cupom)" na linha "Pré-reserva paga". (3) robô: linha "Oferta <nome>: -R$ …" no resumo.
- Pendências / perguntas: (a) **elegibilidade por data da estadia, composição do grupo e canal não existe no módulo de cupons** (a janela vale para o dia em que a reserva é feita); fazer isso é PR no SDK (regras da campanha) — não feito. (b) Tela/rota para ligar "soma com cupom" por oferta. (c) Edição de reserva com oferta no painel recalcula só o cupom (`estimateDiscount`); preço da pré-reserva congelado é da T3.4/P4. (d) Pedido sem pré-reserva com cupom + oferta (acima): unificar exige decidir se as colunas de cupom passam a guardar a oferta separada. (e) Oferta de valor fixo (não percentual) entra na cotação e na pré-reserva (usa o desconto em centavos do módulo); o pedido sem pré-reserva continua só percentual.

### T1.9 / T1.10 — correções da revisão independente (regra do dono: recurso novo nasce DESLIGADO por empresa; desligado = comportamento antigo)

- **Quote = armazenado** (`quoteStay`): a lógica nova (`decideDiscounts`, melhor oferta, soma, "de → por") só roda quando a empresa tem pré-reserva paga ligada **e** o pacote é hospedagem. Em qualquer outro caso a cotação mostra o que o pedido grava: `CampaignSiteService.resolveLegacyDiscount` (cupom digitado vence; senão a campanha automática achada pela sonda, só percentual), função única usada pela criação (`redeemCoupon`) e pela cotação; a campanha automática só aparece se ainda vale para o pacote e o preço reais (mesmo id da sonda), como o resgate exige. Testes (pré-reserva desligada): oferta com escopo de outro pacote e com subtotal mínimo → sem oferta nos dois lados; oferta automática; oferta maior + cupom → vence o cupom nos dois; pessoa que já usou → sem oferta nos dois; total da cotação = total gravado.
- **Uma vez por pessoa para ofertas**: `hasPersonUsedCoupon` conta também `offer_campaign_id`; a cotação recebe `person` (pré-reserva e robô; a rota pública do site não conhece a pessoa e não aplica a regra) e passa `customerRef` ao `findOffer` (limite por cliente do módulo); a pré-reserva confere antes de `redeemQuotedOffer` e, se a vez foi tomada no meio, devolve 409 `PRICE_CHANGED_MEANWHILE`. Cupom digitado de quem já usou aparece como inválido na cotação (mensagem de uso único).
- **Edição de pré-reserva**: reserva com snapshot (`list_price_cents`/oferta) mantém preço estimado e desconto guardados na edição do painel (preço congelado, P4; mudança de preço é da T3.4); snapshot continua coerente. Teste.
- **`releaseBooking`**: solta o uso do cupom sempre e o da oferta só se a linha tem `offer_campaign_id` (`hasOffer`; `releaseCoupon` consulta a linha); as duas liberações rodam com `allSettled` e as falhas sobem juntas (`AggregateError` se as duas falham).
- **Testes novos** (`offers.test.ts` 26, eram 15): liberar por cancelamento/recusa e resgatar de novo na reabertura, varredura por pré-reserva nova nas mesmas noites, `convertToHold` de pedido com desconto guardado (sem 2º uso), corrida real de duas pré-reservas pelo último uso da oferta (1 vence, a outra 409, 1 uso ativo), uma vez por pessoa, edição.
- **Reabertura que não consegue resgatar de novo** (decisão): a equipe decide a reabertura, então a linha fica reaberta (sem 409); a falha sobe como `logger.error` (alerta), não mais `warn`.
- Baixas: `bookingOrderRef` recebe objeto; `redeemQuotedOffer` só trata `OfferUnavailableError` (erro do módulo para oferta indisponível), outros erros sobem. **`stacksWithCoupon` ainda não tem quem grave no painel** (follow-up: formulário de campanha vem do SDK). Configuração órfã ao apagar campanha **não** limpa: a exclusão passa pelas rotas do SDK, sem gancho no produto (a linha é inofensiva; follow-up).
- **T1.10 rollout**: `bun --env-file=<env> src/infra/database/listNegativeHolidayPackages.ts` (somente leitura) lista pacotes com percentual de feriado negativo; rodar antes de ligar o piso em staging/produção. Eles leem como 0% até alguém salvar a regra com valor válido.
- **Flake de `reservationHolds`**: causa = 20 transações simultâneas contra pool de 10 + `deadlock_timeout` sob carga; timeout do arquivo subiu para 90 s. 8/8 verde.

## Revisão, rodada 2: pedido de orçamento grava o que o orçamento mostrou

- Divergência: com pré-pagamento ligado e pacote de hospedagem, o pedido do tipo `quote` (formulário de orçamento do site) era gravado pelo caminho antigo e podia diferir do valor mostrado no caso oferta + cupom.
- `PlaceHoldService.requestQuote` pede o mesmo orçamento do `holdOrRequest` e passa `quoted` (preço de lista, oferta, cupom superado) ao `ReservationsService.create`; a rota `/quote-requests` passa por ele. Pré-pagamento desligado, outro tipo de pacote ou orçamento sem preço: caminho antigo, sem mudança.
- `create` usa `hold ?? quoted` como a decisão do orçamento: oferta resgatada sob `reservation_offer`, cupom digitado sobre o preço após a oferta (ou superado), colunas de snapshot gravadas, liberação/reabertura pelos mesmos tipos de pedido. O pedido de orçamento não tinha estimativa (as regras não precificam), então o preço de lista do orçamento vira o `estimatedPriceCents` dele.
- Efeito: pedido de orçamento com snapshot passa a ser "congelado" na edição de preço (mesma regra do hold, T3.4).
- Testes (`offers.test.ts`, 30): oferta + cupom com empilhamento desligado (160.000) e ligado (144.000): total do orçamento == total gravado, com os usos corretos; recusa devolve oferta e cupom; pré-pagamento desligado não grava snapshot. `botCoupon.test.ts`: resumo do robô ("Valor com desconto") == valor gravado.
- Gates: offers 30, quotes 22, siteBookings 9, campaigns 25, botCoupon 3, placeHold 19 (um arquivo por vez); `bun run typecheck` da api limpo (painel e site não mudaram).

## Revisão, rodada 3: pedido de orçamento volta ao comportamento antigo

- **Decisão** (conservadora): `PlaceHoldService.requestQuote` não precifica, não grava preço/desconto/snapshot, não resgata cupom nem oferta e não entra no bloqueio de uso por pessoa; é o `create` antigo com `requestType: 'quote'`. Saiu o parâmetro `quoted` do `create`. A equipe define o preço depois. Observação: pedido `quote` nunca foi convertível (`isConvertibleRequest` exige `requestType: 'reservation'`); isso não mudou, e há teste que prova a recusa com e sem `totalCents`.
- `redeemQuotedOffer`: quando o desconto resgatado difere do cotado, solta o uso da oferta (`releaseBooking`, `hasOffer: true`) antes do 409.
- Caminho legado (pré-pagamento desligado) com duas campanhas automáticas: a cotação precifica a campanha que `resolveLegacyDiscount` escolhe (`estimateBooking` agora aceita `campaignId`), em vez de comparar com o palpite de `findOffer`.
- Edição de pré-reserva congelada que muda pacote, datas ou pessoas: `FrozenPriceEditRefusedError` (`FROZEN_PRICE_EDIT_REFUSED`, 400, pt-BR). Outras edições seguem.
- `customerRef` da cotação usa `normalizePhone` (mesma chave do `ContactsRepository.upsert` na criação).
- Follow-up já listado: `campaign_offer_settings.stacksWithCoupon` ainda não tem quem grave (painel).
- Gates (um arquivo por vez): offers 34, placeHold 19, placeHoldBot 2, quotes 22, holdExpiry 23, reservationRescheduleJobs 1, reservationHolds 8, botCoupon 3, campaigns 25, quoteLimits 4, reservationReschedule 17; typecheck limpo.

## Rodada 4: decisões P5–P7 e follow-ups da revisão (2026-12-02)

- **Follow-up a** (`reservationReschedule.rules.ts`): a troca de data pelo hóspede **permitia** reserva confirmada com preço fixado (`listPriceCents`/`offerCampaignId`); `awaiting_payment` já era barrado (status). Agora preço fixado → `RESCHEDULE_NOT_ALLOWED` (409, "Fale com a equipe"), no estado mostrado ao hóspede, na validação, no `run` e dentro da transação. Teste novo em `reservationReschedule.test.ts` (18).
- **Follow-up b** (`reservationOffers.ts`): `releaseBooking` do 409 num `try/catch` próprio (`releaseQuietly`), `logger.error` sem PII (só `reservationId` e o erro), e `PriceChangedMeanwhileError` sobe do mesmo jeito. Teste: release que falha ainda dá `PRICE_CHANGED_MEANWHILE`.
- **Follow-up c** (`offers.test.ts`): o teste de duas campanhas automáticas agora afirma o valor exato (cotação = gravado = R$ 1.700,00, a campanha que `resolveLegacyDiscount` escolhe, a global de 15%; o comportamento legado não foi mexido); teste novo de edição de pré-reserva congelada mudando a idade de uma criança → `FROZEN_PRICE_EDIT_REFUSED`. Os b e c saíram no mesmo commit (mesmo arquivo de teste).
- **P6**: aviso "pré-reserva expirada" no idioma do contato. Origem do idioma = `reservations.locale` (a mesma que o e-mail usa; desconhecido → pt-BR). Dentro da janela: `renderBotText` ganhou `locale` opcional (sem ele, igual a antes); fora: o mesmo nome de modelo `reserva_prereserva_expirada` com variante por idioma (`pt_BR`, `en_US`, `es`, `zh_CN`; `HOLD_EXPIRED_VARIANTS`). Só existe com pré-reserva paga ligada (o aviso nasce da expiração de uma pré-reserva): desligado, não há aviso, igual a antes. Teste por idioma e fallback em `holdExpiry.test.ts` (24). Correção na rodada 5: a aprovação é conferida por nome **e** idioma (ver abaixo). Uma rejeição da Meta no envio falha uma vez e gera alerta; não há repetição infinita.
- **P7**: `docs/whatsapp/templates/reserva_prereserva_expirada.md` (categoria UTILITY, quatro idiomas, `{{1}}` nome e `{{2}}` código, exemplos fictícios, sem botão, passo a passo no Business Manager). Nada chama a API da Meta.
- **P5** (`placeHold.service.ts`, `holdGuards.ts`, `holdTerms.ts`, `quoteStay.*`): `isConvertibleRequest` aceita pedido `quote` pendente; para ele `totalCents` é obrigatório (`VALIDATION_FAILED`), o preço guardado não é consultado e o valor digitado vira `paymentTotalCents`, `estimatedPriceCents` e `listPriceCents` (sem oferta, cupom, nem uso resgatado); sinal, saldo e prazo vêm das regras de pagamento da empresa (`quoteStay` com `fixedTotalCents`). Regras do pacote (capacidade, dia de início, noites mínimas) são **sobrepostas** só nesse caso (`isTeamOverride`, que repassa `isQuote` ao `preparePackageBooking`; as datas ficam como digitadas e a depósito-por-pacote não é lido). A data continua protegida pelo banco (constraint de exclusão): conversão em datas ocupadas → 409. Pedido de hospedagem sem saída é recusado (sem saída não há bloqueio de data). O pedido passa a `requestType 'reservation'` (e-mail de confirmação, lembretes e área do hóspede tratam como reserva). Auditoria `reservation.status_changed` com ator, `from/to`, `changes` (inclui `requestType quote→reservation`, `estimatedPriceCents`, `listPriceCents` antes/depois) e `hold`. Desligado (pré-reserva paga off): `NOT_ENABLED`, nada muda; conversão de pedido `reservation` não mudou (inclusive a recusa de preço digitado quando já há valor). Testes novos em `offers.test.ts` (40): preço obrigatório, conversão com pacote estrito e grupo acima da capacidade, sem oferta/cupom, auditoria, data ocupada 409, sem saída, desligado, pedido com preço recusando valor digitado.
- Painel: ver "telas alteradas" abaixo.
- Gates (um arquivo por vez): offers 40, holdExpiry 24, reservationReschedule 18, placeHold 19, quotes 22, reservationHolds 8, quoteLimits 4, placeHoldBot 2; `bun run typecheck` na raiz limpo (api, painel, site).

### Telas alteradas (para o revisor de telas medir)

1. **Painel → Reservas → detalhe da reserva (modal "Reserva <código>"), seção "Ações"**, quando o pedido é de orçamento (chip "Pedido de orçamento"), pré-reserva paga ligada e o pedido está pendente: aparece o campo "Valor total da pré-reserva" (campo de dinheiro da casa, `MoneyInput`) com a dica "Pedido de orçamento: informe o valor negociado…", e o botão "Gerar pré-reserva paga" fica desabilitado até haver valor > 0; o diálogo de confirmação ganha uma frase sobre o valor negociado e a capacidade/noites mínimas. Medir em 1366, 1150, 768 e 375: campo e botões sem encostar, `scrollWidth ≤ clientWidth`, alvos ≥ 44 px no celular, desabilitado com contraste ≥ 3:1. Pedido de reserva comum (com ou sem valor) não muda.
2. Nenhuma outra tela (o aviso de WhatsApp e o guia da Meta não têm tela).

## Rodada 5: correções da revisão de P5 a P7 (2026-12-02)

- **P5 (MED)** `reservationPackageRules.ts`, `stayRules.ts`: o override da equipe (`isTeamOverride`, pedido de orçamento convertido com `totalCents`) deixou de usar `isQuote`. Pula **somente** capacidade, número mínimo de pessoas, dia da semana de entrada e noites mínimas; datas fechadas, folgas da equipe (entrada e saída), ajuste de temporada/duração fixa e correspondência de perfil continuam valendo. O pedido de orçamento simples (sem override) segue como antes (`isQuote`). Testes em `offers.test.ts`: data fechada recusa e o pedido continua pendente; noites mínimas de regra especial e capacidade/dia de entrada do pacote estrito não impedem; só a rota exige `reservations:manage`.
- **Rota pública (MED)** `quotes.routes.ts` escolhe os campos explicitamente (não espalha mais `context.body`). Teste em `quotes.test.ts`: `isTeamOverride: true, fixedTotalCents: 1` no corpo público dá o preço normal, e a regra de capacidade continua recusando (400).
- **403 em `POST /v1/reservations/:id/hold`**: todos os papéis de equipe (`owner`, `manager`, `front_desk`) têm `reservations:manage`, então nenhum papel real leva 403. O teste cobre 401 sem token e que a definição da rota exige `reservations:manage`.
- **Troca de data (LOW)** `reservationReschedule.rules.ts`: preço fixado (`listPriceCents`/oferta) agora devolve o motivo `price_fixed` (antes `status`), com texto próprio no site em pt-BR, en, es e zh-CN (`account.reschedule.blockedPriceFixed`). Bloquear toda reserva com preço de orçamento/pré-reserva é intencional (preço congelado, P4). O robô continua com o texto genérico "não permite troca" e o botão para a equipe.
- **P6 (LOW)** `approvedTemplates.ts` ganhou `approvedLanguages(nome)`; `guestHoldExpiredWhatsApp.ts` envia na língua do contato se aprovada, senão na variante `pt_BR` se aprovada, senão só e-mail; aprovação desconhecida tenta a língua do contato. Testes em `holdExpiry.test.ts` e `reservationTemplates.test.ts`.
- Gates (um arquivo por vez): offers 43, quotes 23, reservationReschedule 18, holdExpiry 25, placeHold 19, placeHoldBot 2, reservationRescheduleJobs 1, reservationTemplates 5, guestSiteRequestWhatsApp 9, stayRules 10, stayRulesRoutes 7; site `rescheduleRules.test.ts` 4; `bun run typecheck` na raiz limpo.

### Telas alteradas (rodada 5)

1. **Painel → Reservas → detalhe da reserva, confirmação "Gerar pré-reserva paga?"** (só em pedido de orçamento): o texto agora diz que capacidade, dia de entrada e mínimo de noites não são conferidos e que datas fechadas e folgas da empresa continuam valendo (mensagem mais longa no modal).
2. **Site → Minha conta → cartão da reserva, troca de data bloqueada** (reserva com preço fixado): nova linha `blockedPriceFixed` em pt-BR, en, es e zh-CN.

## Rodada 6: override da equipe sem ajuste de duração/temporada; cache negativo de modelos (2026-12-02)

- **MED** `stayRules.ts` (`resolveStayPeriod` aceita `isTeamOverride`), `reservationPackageRules.ts`, `quoteStay.types.ts`: com o override da equipe o período **não** é ajustado por duração fixa nem por temporada; datas fechadas e folgas de saída são validadas nas datas exatamente como digitadas/gravadas (o que a pré-reserva bloqueia). Substitui a parte "ajuste de temporada/duração fixa continuam valendo" da rodada 5. Caminho normal (sem override) inalterado. Testes em `offers.test.ts`: pacote de 2 diárias fixas, pedido de 5 noites, data fechada na noite 4 recusa (pedido segue pendente); sem a data fechada converte e grava 5 noites; cotação normal ainda ajusta para 2 noites. O teste da recusa falha sem a correção.
- **LOW** `approvedTemplates.ts`: falha na consulta de modelos da Meta fica em cache negativo por 60 s (sem nova consulta a cada envio/retry); sucesso limpa a marca. Teste novo `approvedTemplates.test.ts` com `fetch` simulado.
- Gates (um arquivo por vez): offers 45, placeHold 19, quotes 23, reservationReschedule 18, holdExpiry 25, stayRules 10, approvedTemplates 1; `bun run typecheck` na raiz limpo.

## Rodada 7: correções da revisão de telas de 2026-12-02 (todos os itens reprovados, inclusive os anteriores à branch)

- **1 Contraste desabilitado (site)**: tokens `--disabled-fg/-line/-bg/-solid-fg` em `showcase/styles.css`, um só bloco para `.btn`, `.icon-button` e `.stay-action` desabilitados (cor atenuada, `opacity: 1`); removidas as `opacity` soltas em `booking-fields.css` e `account.css`. Texto desabilitado = 55% de `--ink` sobre `--surface` (>= 3:1 no claro; derivado de `--ink`, então acompanha o tema escuro).
- **2 Quebra de texto em campo (375)**: `.field-value`, `.accordion-title` e `.crib-switch-label` em uma linha com reticências (`min-width: 0`); o texto inteiro vai no tooltip da casa (`title` no botão do `DateRangePicker`, do `CompanionsAccordion`, do `WelcomeFields` e do `CribSwitch`).
- **3 Folha em tela cheia (375)**: site `.checkout.portal-dialog` (formulário e sucesso) e painel `.modal`/`.modal-card` (detalhe da reserva e confirmação) ocupam `100dvh` x `100vw` abaixo de 640 px.
- **4 Rodapé no fim**: site `.account-page` vira coluna flex (`main` cresce) e o respiro de 88 px passou do `padding-bottom` da página para o rodapé; painel `.view-area` sem `padding-bottom`, o respiro está no `.app-footer`.
- **5 Alvos de toque**: `.theme-switcher-toggle` e `.account-brand` com 44 px; `.btn-small` do painel com 44 px até 760 px.
- **6 Texto conforme o modo**: a API publica `booking.isPrepaidEnabled` em `GET /v1/public/:slug/site`; o site usa `useIsPrepaidBooking()` (só hospedagem). Com pré-reserva paga ligada: introdução do diálogo, resumo do valor ("Valor: de R$ X por R$ Y (oferta ...). Sinal de R$ D agora; as datas ficam reservadas até o prazo de pagamento.") e dica dos opcionais deixam de prometer "a equipe confirma o valor / nada é cobrado agora". Desligada: textos anteriores, sem mudança. Chaves novas em pt-BR, en, es e zh-CN (`preReservation.introPrepaid`, `packageSummary.priceFirm*`, `addons.priceNotePrepaid`). Teste: `bookingRulesRoutes.test.ts` confere o campo público desligado e ligado.
- **7 Painel**: com a pré-reserva paga o detalhe mostra "Valor da pré-reserva" (total do sinal) e não mostra mais "Estimativa ... a equipe confirma o valor".
- **8 Painel**: a confirmação de "Gerar pré-reserva paga?" usa `isDestructive: false` (botão primário).
- **9 BUG (anterior à branch)**: o efeito de `PreReservationDialog` zerava a saída quando `startRule.endFor` existia mas devolvia `undefined` (pacote sem noites fixas). Agora só corrige a saída quando o início implica uma saída fixa (`fixedEndCorrection` em `packageCalendar.ts`). Teste: `packageRules.test.ts` ("a package without a fixed length keeps the check-out the guest picked...").
- Gates: `bun run typecheck` na raiz limpo; site `bun test` 177 pass; painel `bun test` 18 pass; api (um arquivo por vez) `bookingRulesRoutes` 5, `undecidedPackageOff` 5, `welcomeSurpriseOff` 7, `siteFormKeepsOtherSettings` 2.

### Telas alteradas (rodada 7) para o revisor re-medir

- Site, diálogo de pré-reserva (1366/1150/768/375): `button.icon-button` (passos adultos/crianças), `button.btn.btn-ghost` "Aplicar" (`.foot-actions`), `#portalDates`, `#resCompanion1-trigger`, `#resAddon…`, `#resWelcomeTitle`, textos da introdução, do resumo e dos opcionais (pré-reserva paga ligada e desligada); tela de sucesso em 375 (folha em tela cheia); seleção de saída no calendário em pacote sem noites fixas.
- Site, Minha conta (`.showcase.account-page`): `button.stay-action` "Trocar data" desabilitado, rodapé no fim da página, `button.theme-switcher-toggle`, `a.account-brand` em 375.
- Painel: detalhe da reserva e modal de confirmação em 375 (folha), botão "Adicionar" acompanhante (44 px), confirmação "Gerar pré-reserva paga?" (botão primário), linha de valor após a conversão do orçamento, e rodapé de "Regras de reserva e pagamento" (e de todas as telas) no fim da área rolável.

## Rodada 8: achados da revisão de código das correções de tela

- **Painel**: na tela Conversas compacta (altura <= 820 px) o `.app-footer` tem `padding-bottom: 4px` (`conversations.css`), mantendo a altura da tela.
- **Teste de calendário**: `packageRules.test.ts` cobre temporada que termina no domingo (sexta + saída no meio da semana vai ao domingo), pacote livre sem temporada (mantém a saída), `startRule` indefinido com saída (mantém) e pacote que segura o dia de saída.
- **Tokens**: `--disabled-*` movidos de `showcase/styles.css` para `base.css`, ao lado de `--state-*`.
- **Desabilitado sem opacity**: `.range-tab`, `.quick-pick`, `.page-button` (site e notícias), `.filter-pill`, `.method-option.is-disabled` e botões do som ambiente usam os tokens. Todo `.btn` desabilitado fica cinza (primário e ghost); `.btn-light` e `.btn-small` também.
- **Ocupado x indisponível**: botão com `aria-busy='true'` mantém a cor da marca (opacity 0.8, cursor progress); os envios das pré-reservas e do pedido já definem `aria-busy` ao enviar.
- **Cache do site**: `/v1/public/:slug/site` tem cache de 60 s, então `booking.isPrepaidEnabled` pode atrasar até 60 s depois de o dono mudar o modo. Por isso a introdução do diálogo e a dica dos opcionais também exigem `isPrepaidBookingEnabled` do orçamento quando há orçamento (como o resumo); a busca do orçamento subiu de `PackageBookingSummary` para `PreReservationDialog`.

## Rodada 9: decisões da segunda revisão de telas (N1, O1, O2, O3)

- **N1 (site, calendário)**: `.showcase .day:disabled` usa `--disabled-fg` (55% de `--ink`, tokens de `base.css`) em vez de 35%; dia reservado (`.day.is-held:disabled`) deixa o risco e ganha contorno `--disabled-line` mais listras de `--disabled-bg`, para se distinguir do dia indisponível e do disponível. O site não tem teste de contrato de CSS (nenhum teste lê `.css`), então a verificação é a medida por JS na próxima revisão de telas (alvo: >= 3:1 no claro e no escuro).
- **O1 (texto = resultado real)**: a cotação pública devolve `willHold` (`quoteStay`: pedido de hospedagem com a pré-reserva paga ligada, o mesmo critério de `isHoldable`). `PlaceHoldService.quoteIfHoldable` agora exige `quote.willHold`, então `holdOrRequest` e o texto leem a mesma regra. Cotação `on_request` (pacote sem estimativa de preço) não traz `willHold`: o site mostra os textos antigos ("a equipe confirma o valor"). Site: `isHoldQuote` (`showcase/holdCopy.ts`) decide a introdução, o resumo e a dica dos opcionais; sem cotação ainda, vale o texto antigo. Testes: `quotes.test.ts` (willHold true, `on_request` sem o campo e `holdOrRequest` sem pré-reserva, willHold false com a função desligada); `holdCopy.test.ts` no site.
- **O2 (oferta por pessoa, sem oráculo; decisão de segurança)**: a primeira versão deixava `POST /v1/public/:slug/quotes` aceitar `contactPhone`/`contactEmail` e aplicar a regra de uma oferta por pessoa na cotação. Isso foi **removido**: numa rota pública e sem login, o preço devolvido diria se um telefone/e-mail já usou uma oferta (enumeração, `security.md` e `feature-review.md` §4). A cotação pública agora **não aceita nem usa contato** (chaves desconhecidas são descartadas pelo schema); o diálogo do site não envia contato. A regra continua valendo onde a pessoa é conhecida (bot, painel e criação da pré-reserva). Mantidos: `willHold` (O1) e a mensagem genérica de cupom no canal site. Quando há desconto (oferta automática ou cupom, todos de uso por pessoa), o resumo diz "sujeito a uso por pessoa; confirmado na próxima tela, após o envio" (`priceFirmWithDiscountPerPerson`, pt-BR/en/es/zh-CN; a chave `priceFirmWithDiscount` ficou sem uso e saiu), para o resumo nunca estar firmemente errado. A tela de sucesso/`hold` devolve o preço final real. Testes em `offers.test.ts`: corpo com contato é ignorado (cotação idêntica para contato que já usou e que não usou), cupom lê igual, e contato que já usou a oferta envia: reserva gravada e `hold.totalCents` a preço cheio; `holdCopy.test.ts` cobre o texto por pessoa.
- **O3**: já documentado na rodada 8 (cache de 60 s de `GET /v1/public/:slug/site`); sem mudança.
- **T1.14** registrada em `tasks.md` (pendências visuais anteriores do painel, `sonnet`).
- Gates: `bun run typecheck` na raiz limpo; site `bun test` 185; painel 18; api (um arquivo por vez) quotes 24, offers 47, placeHold 19, siteBookings 9, placeHoldBot 2, holdExpiry 25, bookingRulesRoutes 5, campaigns 25.

### Telas alteradas (rodada 9) para o revisor re-medir

- Site, calendário do diálogo de pré-reserva (1366/1150/768/375, claro e escuro): `.showcase .day:disabled` e `button.day.is-held` (contraste >= 3:1; held distinto de indisponível e de disponível).
- Site, diálogo de pré-reserva: `.portal-note` da introdução, `.package-summary` (resumo do valor) e `.booking-hint` dos opcionais, em pacote precificado e em pacote sem estimativa (pré-reserva paga ligada); resumo com oferta antes e depois de digitar telefone completo.

## Rodada 10: achados da revisão de código independente

- **1 (segurança, bloqueante)**: `POST /v1/public/:slug/reservation-requests` com cupom digitado já usado pelo contato respondia 409 "já foi usado por você", um oráculo anônimo de quem tem reserva com desconto. No canal `site`, `ReservationsService.redeemCoupon` agora lança o mesmo `ValidationError(INVALID_COUPON_MESSAGE, { field: 'couponCode' })` do cupom inválido (mesmo código, status, mensagem e detalhe); painel e WhatsApp mantêm `CouponAlreadyUsedByPersonError`. `RedeemCouponParams` ganhou `channel`. Testes: `campaigns.test.ts` compara o corpo da resposta ao de um cupom inexistente; `offers.test.ts` cobre o caminho de pré-reserva paga (`holdOrRequest` no canal site).
- **linkAccount/resolveRequester**: `linkAccount` roda antes da checagem do cupom e já diferencia telefone cadastrado com outro CPF (409 `GuestIdentityConflictError`) de telefone novo (conta criada, 201). Anterior a esta rodada, limitado por `accountFloodLimiter`/`accountLimiter`/bloqueio progressivo; não redesenhado, registrado em `docs/SECURITY.md` junto do risco aceito da oferta automática a preço cheio (2026-12-03).
- **2**: `quotes.test.ts`: pacote de evento com preço dá `willHold: false`; `holdOrRequest` devolve pedido (não pré-reserva paga) para `kind: 'event'` e para `kind: 'lodging'` com pacote de evento.
- **3**: sem cotação, num site com pré-reserva paga e hospedagem, o diálogo usa `reservation.preReservation.introUndecided` (4 idiomas) e os opcionais a nota neutra; com a cotação, `willHold` decide (`holdOutcomeOf`/`preReservationIntroKey` em `holdCopy.ts`, testados). Pré-reserva paga desligada: texto antigo.
- **4**: `useStayQuote` guarda `{ key, quote }` e `quoteForKey` devolve `undefined` quando a chave atual difere (teste em `useStayQuote.test.ts`).
- **5**: `AddonFields.isPrepaidQuote` obrigatório; `QuoteRequestDialog` e `GuestCompanionsDialog` passam `false`.
- **6**: o ternário `SITE ? INVALID_COUPON_MESSAGE` em `quoteStay.service.ts` **não é morto**: `PlaceHoldService.quoteIfHoldable` cota no canal `site` COM `person`, então o ramo é alcançado no caminho de pré-reserva paga; mantido. `api-contract.md` (cotação, `willHold`, sem contato; cupom genérico no site) e `CLAUDE.md` atualizados.
- Gates: `bun run typecheck` na raiz limpo; site `bun test` 189 pass; painel 18 pass; api (um arquivo por vez) quotes 25, offers 49, siteBookings 9, placeHold 19, campaigns 25, todos 0 fail.

## Rodada 11: achados da revisão de telas r3 (N1b, N2, O5 e textos)

- **N1b + N2 (contraste do desabilitado, site)**: `base.css` (fonte única): `--disabled-fg` 55% -> 66% e `--disabled-bg` 12% -> 10% da `--ink` sobre `--surface`. Afeta `.range-tab:disabled`, `.page-button`, `.filter-pill`, botão do som ambiente, `.quick-pick`, `.day:disabled` e o dígito de `button.day.is-held` sobre as listras (as listras usam `--disabled-bg`; pior caso = `--disabled-fg` sobre `--disabled-bg`). `--disabled-line` e `--disabled-solid-fg` não mudaram.
  Calculado por script (`color-mix` resolvido na mão sobre ink/surface reais; claro = padrão do produto `#12302f`/`#ffffff`; escuro = as 4 paletas noturnas do pacote de demonstração):

  | Tema | Antes (55/12) fg/bg | Depois (66/10) fg/bg | Depois: fg/surface | Tinta habilitada/surface (referência) | bg/surface |
  |---|---|---|---|---|---|
  | claro | 2,76 | **3,96** | 4,78 | 14,10 | 1,21 |
  | escuro navy | 3,61 | **5,05** | 6,63 | 13,53 | 1,31 |
  | escuro verde | 3,54 | **4,93** | 6,50 | 13,11 | 1,32 |
  | escuro quente | 3,58 | **4,99** | 6,55 | 13,31 | 1,31 |
  | escuro ardósia | 3,51 | **4,87** | 6,46 | 12,94 | 1,33 |

  Mínimo 3,96 >= 3. Desabilitado segue distinto do habilitado (texto 4,8 a 6,6 contra 13 a 14 do habilitado; fundo cinza visível 1,2 a 1,3 sobre a superfície; `.day:disabled` mantém o risco). Dia reservado segue distinto do indisponível (listras e contorno, sem risco) e do disponível. O revisor deve re-medir no navegador (claro e escuro, 4 larguras).
- **CSS morto**: `.method-option` (9 linhas em `booking-checkout.css`) removido; sem marcação em nenhum arquivo do site nem importação do SDK (grep em `apps` e `packages`).
- **Texto de/por**: `priceFirmWithDiscountPerPerson` agora é "de X por Y" (pt-BR, es), "was X, now Y" (en) e "原价 X，现价 Y" (zh-CN, já lia como de/por). Fora do escopo e deixado: `offerLine` e `estimateWithDiscount` do es ainda dizem "de ... a ...".
- **Sucesso sem o desconto**: `isDiscountMissingFromHold` (`holdCopy.ts`): a tela mostrou total com desconto (`quote.totalCents < listPriceCents`) e o `hold.totalCents` voltou acima dele, ou seja, o contato já tinha usado a oferta. A `PreReservationSuccess` mostra a linha neutra `reservation.preReservation.discountNotApplied` (4 idiomas), sem dizer o motivo. Teste em `holdCopy.test.ts` (verdadeiro, falso com desconto mantido, falso sem desconto/sem hold/`on_request`).
- **Sem preço na tela**: `CouponField` recebe `isPriceShown`; sem cotação precificada (Quarto Duplo, pedido de orçamento) usa `campaign.coupon.launchAutomaticByTeam` ("a equipe considera o desconto no valor que confirmar"), 4 idiomas; com preço mantém "já está aplicado". Opção honesta escolhida: não afirma valor aplicado. Sem teste de componente (o site não tem harness de DOM); a regra é uma escolha de chave por booleano, derivado de `quote?.status === 'priced'`.
- **O5 (500 na conta duplicada)**: `guests.service.ts` `linkAccount`: violação única sem conta no telefone = colisão do e-mail (`guest_accounts_tenant_email_unique`); agora lança `GuestIdentityConflictError` (o mesmo 409 e corpo do conflito telefone/CPF), em vez de 500. Teste novo em `guestPhoneCpf.test.ts` (falha sem a correção com 500, passa com ela; compara status e corpo com o conflito de telefone). `docs/SECURITY.md` estendido para o e-mail.
- Gates: `bun run typecheck` na raiz limpo; site `bun test` 192 pass; painel 18 pass; api (um arquivo por vez) guestAccountMail 11, guestAccountSelfService 22, guestAudience 4, guestPhoneCpf 14, guestSiteRequestWhatsApp 9, siteBookings 9, offers 49, todos 0 fail.

### Telas alteradas (rodada 11) para o revisor re-medir

- Site, todos os controles desabilitados e o calendário (claro e escuro): contraste >= 3:1 do texto.
- Site, diálogo de pré-reserva em pacote sem estimativa: texto do cupom automático; e tela de sucesso para contato que já usou a oferta (linha de desconto não aplicado).

## Rodada 12: achados da revisão de código sobre o conflito de identidade

- **Mensagem do 409**: `GuestIdentityConflictError` deixou de ser ancorada no telefone ("Este telefone já tem cadastro…") e de usar o código `INVALID_CREDENTIALS` (o site a trocava por "E-mail, telefone ou senha não conferem"). Agora tem código próprio `GUEST_IDENTITY_CONFLICT`, texto único e neutro ("Não foi possível concluir com estes dados. Se você já tem cadastro, entre na Área do hóspede com telefone e CPF; se não, confira o telefone e use outro e-mail.") e nenhum `details`/campo. Telefone, CPF e e-mail seguem indistinguíveis. No site, sem campo a mensagem cai em `submitError`, que os diálogos mostram acima das ações (`role="alert"`); traduções em `common.errors.GUEST_IDENTITY_CONFLICT` nos 4 idiomas (pt-BR, en, es, zh-CN). Nenhum teste da API nem do site afirmava o texto antigo.
- **Classificação por constraint**: `isUniqueViolationOf(error, constraint)` (`publicCode.ts`) lê `constraint_name` do erro ou da `cause` (Drizzle embrulha o erro do driver). `linkAccount`: constraint do e-mail (`guest_accounts_tenant_email_unique`) vira `GuestIdentityConflictError`; constraint do telefone (`guest_accounts_tenant_phone_cpf_unique`) segue o caminho da corrida (relê por telefone e confere o CPF); qualquer outra violação única é relançada. Constantes em `guests.service.ts`. Teste do classificador em `uniqueViolation.test.ts`.
- **SECURITY.md**: registrado que a existência do e-mail segue inferível com telefone novo (409 contra 201), limitada só pelos limitadores de inundação/conta e não pelo bloqueio progressivo (2026-12-03).
- **Texto do desconto**: `discountNotApplied` genérico ("O desconto não foi aplicado a esta reserva.") nos 4 idiomas, sem citar a inauguração.

## Rodada 13: N3, overflow horizontal do dialogo de reserva em telefone

- **Causa**: cadeia de grids com coluna `auto` sobre filhos com `white-space: nowrap`. Uma trilha `auto` de grid tem minimo igual ao conteudo minimo do item, e o conteudo minimo de um flex com texto `nowrap` e a largura inteira do texto (`min-width: 0` no rotulo so vale para encolher, nao para o tamanho intrinseco). Medido por sonda (largura `min-content` de cada elemento): `.crib-switch` ("Berco" por opcional) 403 px dentro de `.addon-offer` (grid) dentro de `.addon-fields` (grid) dentro de `.guest-form` (grid) = coluna de 431 px. Segundo contribuinte (451 -> 379): `.field` (campo de datas e seletor de pacote), grid `auto` com o `.field-value` `nowrap` ("sex, 11 dez -> dom, 13 dez"), 359 px. Existe na staging: o commit `e55ab3f` (rotulo do berco) ja esta em `origin/staging`.
- **Correcao (so CSS, sem inline)**: `grid-template-columns: minmax(0, 1fr)` em `.guest-form`, `.addon-fields`, `.addon-offer` e `.field`; `.guest-form > * { min-width: 0 }`; `min-width: 0` em `.crib-switch`. Arquivos: `booking-checkout.css`, `offers.css`, `portal.css`, `booking-fields.css`. Nenhuma sonda isolada resolvia: era preciso a cadeia inteira mais o `.field`.
- **Medidas** (Playwright, 5 larguras x 6 dialogos: Suite 101 com Opcionais, Quarto Familia, Quarto Duplo e Loft, Reserva do espaco, Reserva de mesa; acordeoes de acompanhantes e boas-vindas expandidos): `scrollWidth <= clientWidth` do `.checkout`, do `.checkout-body` e de todo filho com overflow auto/scroll, da pagina, e de campos/botoes; alvos de toque >= 44 px (360 e 375); pares de controles com folga >= 4 px.

  | Largura | `.checkout-body` Suite 101 antes | depois | Demais dialogos (scrollers, pagina) | Alvos < 44 px | Pares < 4 px |
  |---|---|---|---|---|---|
  | 360 | 451/360 | 360/360 | 0 falhas | 0 | 0 |
  | 375 | 451/375 | 375/375 | 0 falhas | 0 | 0 |
  | 768 | 560/560 | 560/560 | 0 falhas | n/a | 1 (artefato) |
  | 1150 | 560/560 | 560/560 | 0 falhas | n/a | 0 |
  | 1366 | 560/560 | 560/560 | 0 falhas | n/a | 1 (artefato) |

  Os 2 pares do dialogo de mesa (768 e 1366: gatilho do acompanhante x "Continuar", folga 0) sao artefato da medida: com o corpo rolado ao topo os dois ficam abaixo da area visivel do corpo mas dentro da janela; a geometria real (rolado) os separa em 290 px. Larguras acima de 640 px nao mudaram (sem rolagem lateral antes nem depois).
- Ambiente: API do worktree na 4220 contra `reservada_pacote_c_review` (sem migration, banco `reservada` nao tocado), encerrada no fim.

## Rodada 14: N4 (cartao de pre-reserva), N5 (categorias do passo Pratos), botao Desconectar e varredura de rolagem lateral

- **Causa N4**: mesma familia do N3. `.stay-card` era grid `1fr` (minimo = conteudo minimo) sobre `.stay-body` (grid `auto`) sobre `.stay-top` (flex sem quebra) com o chip `white-space: nowrap` de 286 px: o cartao ficava com 395 px de conteudo dentro de 341. Segundo caso da mesma cadeia, achado pela varredura: a aba Perfil de "Minha conta" (`.profile-form` > `.profile-column` > `.account-section` em grid `auto`) crescia 420/375 com um e-mail longo, que e uma linha `nowrap` por natureza (texto sem ponto de quebra).
- **Correcao N4 (so CSS)**: `minmax(0, 1fr)` em `.stay-card` (e nas colunas de 768+), `.stay-body`, `.profile-form`, `.profile-column`, `.account-section`; `min-width: 0` em `.stay-top` e `.stay-top h3`; em telefone (<= 639 px) `.stay-top` quebra linha e o chip desce para a linha propria; o chip perdeu o `nowrap` (se nem sozinho couber, o texto quebra dentro da pilula, nunca e cortado); `overflow-wrap: anywhere` em `.stay-line/.stay-code/.stay-countdown` (e-mail longo quebra). Cores das pilulas intactas. De 640 px para cima o `.stay-top` segue em linha unica (conferido: nenhum cartao empilha a 768, 1150 e 1366).
- **Causa N5**: `table-booking.css` mandava `.dish-toolbar .day-chips` em `nowrap` + `overflow-x: auto` (dois blocos `min-width: 900px`, o segundo anulava o `wrap` do primeiro). **Correcao**: `flex-wrap: wrap; gap: 8px` em toda largura, sem rolagem; os dois blocos de media sairam. Mesma decisao aplicada ao outro lugar com a faixa de categorias escondida: abas de secao do cardapio `/cardapio` (`.table-menu-tabs`, "Bebidas" ficava fora: 382/343): `flex-wrap: wrap`, sem rolagem.
- **Desconectar (painel)**: `.btn-small` e 36 px acima de 760 px. `payments.css`: `.payment-connection-actions .btn { min-height: 42px }` (igual aos botoes do SDK, que medem 42 com a borda) e 44 px ate 760 px. Sem inline.
- **Medidas** (Playwright, API do worktree na 4230 contra `reservada_pacote_c_review`; reservas de `/conta` simuladas por interceptacao de rede com todos os estados, titulo e empresa longos):

  | Largura | Cartao `.stay-card` scroll/client (pre-reserva, aguardando pagamento, confirmada, expirada, cancelada, recusada) | Chip pre-reserva | Faixa de chips do passo Pratos | Desconectar | Varredura (todas as rotas e dialogos) |
  |---|---|---|---|---|---|
  | 360 | antes 395/326; depois 326/326 em todos | 286 px, linha propria, dentro do cartao | wrap, 5 chips de 44 px em 2 linhas, gap 8, scroll 320/320 | 44 px | 0 casos novos |
  | 375 | antes 395/341; depois 341/341 em todos | 286 px, linha propria, dentro do cartao | wrap, 44 px, gap 8, scroll 335/335 | 44 px | 0 casos novos |
  | 768 | 734/734, nenhum empilhado | ao lado do titulo (igual a antes) | 1 linha, 44 px, 728/728 | 42 px | so os casos abaixo |
  | 1150 | 886/886, nenhum empilhado | ao lado do titulo | 1 linha, 624/624 | 42 px | idem |
  | 1366 | 886/886, nenhum empilhado | ao lado do titulo | 1 linha, 624/624 | 42 px | idem |

  Pagina `scrollWidth == innerWidth` em `/conta` nas 5 larguras. Alvos de toque dos chips 44 px, folga 8 px.
- **Varredura** (`/tmp/claude-1000/sweep/sweep.mjs`, fora do repositorio): para 11 rotas (`/`, `/produtos`, `/detalhe`, `/nossa-historia`, `/privacidade`, `/termos`, `/exclusao-de-dados`, `/novidades`, `/cardapio`, `/links`, `/conta` com aba Perfil), cada gatilho de dialogo (Reservar, Reservar data, Reservar mesa, Pedir orcamento, acoes do cartao da conta) aberto, com acordeoes expandidos e passos "Continuar", lista todo descendente com `scrollWidth > clientWidth` ou borda direita/esquerda fora da tela, classificando (rolavel, cortado, reticencias, visivel). 360 e 375, claro e escuro, mais 768/1150/1366 claro. O passo Pratos do dialogo de mesa foi medido a parte (`tableflow.mjs`). Resultado depois da correcao, so restam casos deliberados ou falsos positivos:

  | Elemento | Larguras | Classificacao |
  |---|---|---|
  | `nav.nav-strip` (menu superior, 592/336 a 592/351) | 360, 375 | faixa de navegacao de telefone com o menu em folha ao lado; nao alterada, o dono decide se vira quebra |
  | `div.carousel-track` (fotos, `/produtos`), `ul.table-menu-strip` (fotos, `/cardapio`) | 360, 375 | carrossel de fotos deslizavel, deliberado |
  | `span` com reticencias (datas, titulo de acompanhante, rotulo do opcional) | 360, 375 | truncamento com `text-overflow: ellipsis`, esperado |
  | `/links` `.alh-header` 347/343 (SDK `links-ui`) | todas | 4 px dentro do preenchimento da coluna, sem corte nem rolagem |
  | `section.hero` 362/360 | todas | transitorio de animacao de entrada, so aparece logo apos abrir um dialogo; estavel 360/360 |
  | `.checkout-stage/.dish-step` 355/335 no passo Pratos | 360 a 768 | barra de categorias de sangria total (`margin: 0 -20px`) dentro do preenchimento do corpo do dialogo, sem corte |

  Gap de cobertura: a pilula de cobranca pendente do Asaas (`PayerPaymentCard`) so aparece depois da pre-reserva paga (T3.2, desligada por padrao); nao foi alcancada nesta rodada.
- Ambiente: API na 4230 contra `reservada_pacote_c_review` (sem migration; banco `reservada` nao tocado), encerrada no fim; a varredura criou contas de hospede de teste nesse banco de revisao.

## T3.1: conexão do Asaas por empresa (2026-12-03)

- **Decisão**: não criar `reservation_charges`/`reservation_refunds`. O `payment-module` 0.4.1 (migration `0002_payment_charges`, `0003`) já traz
  `payment.charges`, `payment.charge_refunds` e `payment.payment_webhook_events` com idempotência por `tenant_key`, balcão, caução e estorno em duas mãos.
  O produto só liga por `reference = reservation:<id>`. Detalhe em `plan.md` D2. Pacotes: `payment-module` 0.4.1, `payment-contracts` 0.6.0,
  `asaas-payment-provider` 0.2.1 (api) e `payments-ui` 0.1.0 (painel), versões exatas.
- **Migration**: `runPaymentMigrations` no `migrate.ts` (schema `payment`, diário `payment_migrations`) e `0053_company_payment_connections` (aditiva, rollback no topo).
  `resetDatabase` dos testes também derruba o schema `payment`.
- **Credencial**: `company_payment_connections` (uma linha por empresa; chave e token do webhook em envelope AES-256-GCM com AAD por empresa e campo; ambiente
  derivado do prefixo `$aact_hmlg_`/`$aact_prod_`). Rotas `GET/PUT/DELETE /v1/payments/connection` e `POST /v1/payments/connection/test`, só `company:manage` (dono).
  A API devolve `isConfigured`, `provider`, `environment`, `hasWebhookToken`, `lastTestedAt`, `lastTestStatus`, `updatedAt`. Auditoria sem segredo.
- **Desligado por padrão**: sem linha nada muda; a T3.2 vai exigir conexão testada + `isPrepaidBookingEnabled`.
- **Testes** (`paymentConnection.test.ts`, 10 testes, servidor Asaas falso local; nenhuma chamada ao Asaas real): desligado por padrão e tabelas do SDK migradas;
  chave e token nunca voltam, não ficam em claro no banco, nem em log, nem na auditoria; envelope preso à empresa e ao campo; chave fora do padrão, primeira chave
  ausente e token curto recusados sem ecoar a chave; teste de credencial só faz GET e usa a chave guardada; recusada x inacessível; trocar só o token mantém chave e
  último teste, nova chave zera o teste e pode mudar o ambiente; gerente e recepção 403, sem token 401; BOLA (outra empresa não lê, testa, remove nem atualiza,
  e zero chamadas ao Asaas); desconectar apaga os segredos.
- **Tela** (`PaymentConnectionSection`, aba Pagamento da Empresa, só dono, `ProviderConnectionForm` do SDK): medida por Playwright com a conexão salva (1366, 1150, 768, 375):
  overflow horizontal 0, pares de elementos interativos sem sobreposição (folga 4 px), nenhum texto quebrado em campo; alvos de toque em 375 todos >= 44 px; em 768 os campos
  e botões do SDK têm 42 px e "Desconectar" 36 px (regra de 44 px é do celular; fica para o revisor de telas decidir). Screenshot único do estado conectado conferido. A revisão
  por agente separado (feature-review §10.2) ainda não foi feita.
- **Gates**: `bun run typecheck` (3 workspaces) 0 erros; API `paymentConnection.test.ts` 10/10, `company.test.ts` 20/20, `bookingRulesRoutes.test.ts` 5/5; painel 20/20; site 192/192.
- Ambiente: migrations só em `reservada_test_pacote_c`; API temporária na 4311 e Vite na 5311 contra esse banco, encerrados no fim (conexão de teste apagada).

## T3.1 — revisão de segurança independente (2026-12-03)

1. **Testar não sobrescreve mais**: `POST /v1/payments/connection/test` aceita `{ apiKey }` opcional (mesmo Zod do salvar). A chave digitada é provada sem guardar,
   sem gravar `lastTested*` e sem valor na resposta, auditoria (`isCandidate: true`, só status/ambiente) ou log. Sem corpo, testa a guardada. O painel testa o campo se
   preenchido, senão a guardada; só "Salvar" persiste, e a mensagem diz em pt-BR que a chave digitada ainda não foi guardada / que a guardada continua a mesma.
   Teste: candidata recusada deixa chave e `lastTested*` intactos; chave candidata fora de resposta/auditoria/log; 400 para vazio; 422 sem chamada ao Asaas para chave fora do padrão.
2. **Limite**: teste novo do 11º `/test` no minuto → 429 com `Retry-After`. Limitador é por processo; nota em `plan.md` (limite global se passar de uma réplica).
3. **Segredo no estado do formulário**: o `ProviderConnectionForm` não expõe limpeza; após "Salvar" o painel remonta o formulário (`key`), o que zera os campos. Após "Testar" sem salvar o
   valor fica até Salvar/recarregar (necessário para poder salvar). Pendência de SDK em `tasks.md` (T3.1).
4. **Primeira gravação concorrente**: `INSERT … ON CONFLICT (tenant_id) DO UPDATE` dentro da transação (auditoria `isNew` por `xmax = 0`). Teste: duas gravações simultâneas → 200/200, 1 linha.
5. **Resultado do teste só para a chave testada**: o `UPDATE` de `lastTested*` é condicionado a `sealed_api_key` ainda ser o envelope sondado. Teste: chave trocada durante a sondagem (servidor falso segura a resposta) → `lastTested*` continua nulo.
6. **Sandbox real** (variável `ASAAS_HOMOLOG_<CLIENTE>_TOKEN` do ambiente; valor nunca impresso; script em scratchpad, só status e códigos), `GET /v3/payments/pay_credential_probe/refunds` em `api-sandbox.asaas.com`:
   - chave válida do sandbox: **404**, corpo **vazio** (`application/json`, 0 bytes), **sem código de erro** (mesmo com id no formato real `pay_000000000000`: 404 vazio);
   - chave inválida em formato de sandbox (`$aact_hmlg_` + lixo): **401**, código `invalid_access_token_format`;
   - o mesmo resultado pelo `refundCharge` do SDK (`AsaasApiError.httpStatus`/`providerCodes`).
   Não existe código `invalid_object` no 404 real. O mapeamento ficou: VALID só com **404 sem nenhum código de erro**; 404 com código (intermediário/outra rota) → `unreachable`. Servidor falso passou a
   responder o 404 vazio; modo novo `intermediary` (404 com `route_not_found`) → `unreachable`. Limite conhecido: um 404 vazio de intermediário ainda parece válido; só `verifyCredentials` no SDK (S3) fecha isso.
7. **Contrato**: seção "Conexão de pagamento — Asaas" em `specs/002-pacote-a/api-contract.md` (corpo do `/test`, resposta `test`, 429).
- **Gates**: `bun run typecheck` 0 erros nos 3 workspaces; API `paymentConnection.test.ts` 14/14, `company.test.ts` 20/20; painel e site (ver commit).

## T3.2: cobrança da pré-reserva (2026-12-03)

- **Fluxo**: `placeHold` e `convertToHold` agendam o job `create_charge` na transação da pré-reserva (só se a empresa cobra: conexão `valid` + token do webhook + pré-reserva paga) e tentam criar a cobrança logo depois do commit com o CPF do formulário só em memória; falha da tentativa não derruba a pré-reserva. O job (runAt +2 min) é a fonte da verdade: relê a reserva (fechada/vencida = nada), cria pela chave `<reserva>:<finalidade>` (uma cobrança), classifica erro (indisponível/resultado desconhecido/lock = repete com backoff; recusa permanente = `PermanentJobError`, job `failed`, alerta da equipe pelo `onExhausted` já existente).
- **Dados**: cobrança no `payment.charges` do SDK (`reference = reservation:<id>`, `tenant_key = <empresa>`). Resposta da pré-reserva e rota do hóspede só com Pix/link/boleto, valor e prazo; rota da equipe com `ChargeDto` + tentativas do job.
- **Testes** (`reservationCharge.test.ts`, 16, Asaas falso local `fakeAsaas.ts`): sem conexão/não testada/recusada/sem token = comportamento de hoje (sem job, cobrança, campo ou chamada); Pix, cartão (link à vista, sem customer) e boleto com CPF; total quando saldo 0; boleto dentro do mínimo = 400 sem chamada; repetição e 5 chamadas paralelas = 1 cobrança; provedor fora = pré-reserva criada, `charge_pending`, retry com backoff e depois 1 cobrança; recusa permanente = job `failed`, pré-reserva mantida; boleto sem CPF falha visível; cartão recusado mantém pré-reserva e timer; reserva fechada = timer não faz nada; conversão do painel; processo que morre após o commit + dois workers ao mesmo tempo = 1 cobrança e 1 chamada; sem PII em log/job; BOLA staff (404 outra empresa) e hóspede (outro hóspede, sem sessão, outra empresa).
- **Site**: `PaymentStep` (lazy) com `PayerPaymentCard` do `@adatechnology/payments-ui` 0.1.0 (Pix com QR e botão de copiar, link do cartão, boleto), 4 idiomas (`payment.locale.json`), só quando a API manda `payment`; teste puro `paymentStep.test.ts`. Revisão visual por agente separado (feature-review §10.2) ainda não feita.
- **Gates**: `bun run typecheck` 0 erros; API (um arquivo por vez) reservationCharge 16, placeHold 19, offers 49, siteBookings 9, paymentConnection 14, holdExpiry 25, placeHoldBot 2, reservationHolds 8, todos 0 falhas; site 196/196; painel 21/21. Migrations só em `reservada_test_pacote_c`.


## T3.2 — revisão independente: correções (2026-12-03)

1. **Empresa deixa de cobrar depois da pré-reserva**: `ensureCharge` ainda devolve `disabled`, mas o job (`createChargeJob.handler.ts`) agora lança `PermanentJobError` (`charge unavailable: PAYMENT_CONNECTION_UNAVAILABLE`) → `failed` → `onExhausted` avisa a equipe. Se já existe cobrança pendente, devolve `existing` (sem alerta). Teste: conexão `rejected` após a pré-reserva → job `failed`, estado `charge_failed`; com cobrança existente → `done`.
2. **Prazo da tentativa imediata**: `INLINE_CHARGE_DEADLINE_MS = 8000`; `tryCreateNow` corre `ensureCharge` contra o prazo. Passou: log `charge attempt passed the guest deadline`, resposta `charge_pending`. A tentativa abandonada tem `.then(_, catch)` desde o início (nunca rejeição não tratada) e termina dentro do timeout do próprio provedor (`AbortSignal.timeout` do SDK; a conexão do banco só vive na transação do módulo); o job acha a cobrança pela referência ou espera a trava. Teste com Asaas lento (1,5 s, prazo de 300 ms): resposta < 1,4 s com `charge_pending`, depois 1 cobrança e 1 só `POST /payments`.
3. **Boleto**: `tasks.md` T3.2(b) e T3.9 registram que falha transitória na tentativa imediata deixa job que não consegue (sem CPF) e termina `failed`. Site: boleto sem cobrança (`charge_pending`/`charge_failed`) mostra `payment.boletoLater` (pt-BR, en, es, zh-CN) com link para a Minha conta; nunca "preparando" para sempre. Teste puro em `paymentStep.test.ts`.
4. **Motivo na visão da equipe**: `staffView.failureReason` (só com `charge_failed`), mapeado de `lastError` por lista fechada de códigos (`chargeFailureReason.ts`); texto desconhecido vira `CHARGE_CREATION_FAILED`. `lastError` do job agora guarda só verbo + código (também nos retries). Contrato em `api-contract.md`; tela na T3.8 (nota em `tasks.md`).
5. **Error boundary** (`PaymentStepBoundary.tsx`) em volta do `PaymentStep` lazy: falha de chunk ou render mantém o conteúdo de sucesso e mostra `payment.unavailable` + link para a Minha conta.
6. **Sem polling** no passo do site: a pré-reserva aceita hóspede anônimo (rota de pagamento exige sessão), então o passo em `charge_pending` mostra o link para a Minha conta; a atualização automática lá é da T3.9 (nota em `tasks.md`).
7. **Pagamento já existente no provedor**: teste com Asaas pré-semeado (mesma `externalReference`) → `ensureCharge` = `created` com 0 `POST /payments` e 1 linha local; repetido = `existing`.
8. **Log de erro do provedor**: `describeError` só loga `nome:código` (e agora só código com formato de código). Teste com descrição de erro contendo CPF e e-mail: ausentes de log, `lastError` e visão da equipe.
9. **T3.3** em `tasks.md`: cancelar a cobrança pendente (`cancelCharge` do SDK) quando a pré-reserva expira/é cancelada, e o caminho do pagamento tardio (D1) com teste de aceite.
- **Gates**: `bun run typecheck` 0 erros nos 3 workspaces; site 198/198; painel 21/21; API (um arquivo por vez) reservationCharge 20, placeHold 19, holdExpiry 25, paymentConnection 14, 0 falhas.

## T3.3: webhook do Asaas → fila → baixa (2026-12-03)

- **Rota** `POST /v1/webhooks/payments/asaas/:companyId` (`modules/payments/paymentWebhook.routes.ts`): empresa pelo endereço; sem token guardado / empresa desconhecida / id malformado = **404** igual (fail-closed); token errado, ausente ou quase igual = **401** (30/min por IP depois 429); corpo que não é do Asaas = 400. Autentica o `ingestWebhook` do SDK (`timingSafeEqual` sobre SHA-256 do token), grava uma vez por id do evento (`payment.payment_webhook_events`) e enfileira `payment.process-webhook-event` (payload só `eventId`, `ownerRef` = empresa). A resposta sai antes de qualquer efeito: o teste mostra reserva ainda `awaiting_payment` e cobrança `pending` logo depois do 200.
- **Baixa no worker** (`PaymentSettlementService`, gancho `onChargeApproved` do módulo): `ReservationsService.setStatusBySystem` (novo; trava de linha, `from: awaiting_payment|expired`, `syncCouponWithStatus`, auditoria `actorKind: system`, `origin: asaas`, `reason: charge:<id>`), `cancelPending` dos timers `expire_hold` e `create_charge` na mesma transação, `publish` (e-mail de confirmação do hóspede, dedupe `confirmed`) e aviso à equipe (`buildPaymentNotice`, só código da reserva, dedupe por cobrança+desfecho).
- **Pagamento tardio (D1)**: `expired` + datas livres → `confirmed` (aviso "Pagamento tardio: reserva reaberta"); datas ocupadas por outra pré-reserva → continua `expired`, cobrança `approved`, aviso "datas ocupadas"; reserva cancelada/recusada → só aviso. Sem estorno automático.
- **Cancelar no Asaas ao fechar a reserva**: `scheduleChargeCancellation` agenda `cancel_charge` na transação que expira (timer, varredura) ou cancela/recusa/expira (painel); só empresa com conexão. Handler: relê a reserva (reaberta = nada), `cancelCharge` do SDK em cada cobrança `pending|authorized` (DELETE no Asaas; já cancelada = idempotente; já paga = `ChargeInvalidStateError` ignorado). Recusa do provedor termina o job `failed` e avisa a equipe, sem texto do provedor. `cancelPending` do scheduler preserva `cancel_charge` (`CLOSING_SURVIVOR_JOB_KINDS`).
- **Recuperação**: `paymentWebhookRecovery` (worker, 60 s) chama `recoverPendingWebhookEvents`; o teste apaga o job (processo morreu antes de enfileirar), o worker não resolve, a recuperação reenfileira e o worker baixa.
- **Painel/Docs**: `webhookUrl` no resumo da conexão e campo "Endereço do aviso de pagamento" com Copiar (Empresa > Pagamento); `docs/pagamentos-asaas-webhook.md`; `api-contract.md`; `CLAUDE.md`.
- **Testes** `paymentWebhook.test.ts` (20): 404 fail-closed (sem conexão, sem token, id inválido), `webhookUrl` sem token, 401 (errado/ausente/quase igual) sem gravar nada, 429 de tentativas, 400, baixa só no worker com auditoria `asaas` e timers cancelados, evento repetido e received depois de confirmed = 1 confirmação, dois workers = 1 confirmação, recuperação após queda, cartão recusado mantém a pré-reserva, estorno e chargeback (status + aviso, reserva intacta), empresa B não toca a reserva da A (401 cruzado; evento gravado como `unmatched` na B), cancelamento ao expirar/cancelar (1 DELETE, repetido não repete; provedor recusando = job `failed` + aviso), empresa sem conexão sem job `cancel_charge`, tardio livre/ocupado/reserva cancelada, nenhum dado pessoal/token/chave em log nem payload.
- **Correção de testes antigos** (já falhavam antes, `CREATE_CHARGE` e `CHANNEL_PUSH` entraram sem atualizar a contagem fixa de 6 tipos): `reservationJobs.test.ts` e `reservationJobScheduler.test.ts` agora derivam a contagem de `RESERVATION_JOB_KIND` e esperam `cancel_charge` vivo depois do fechamento.

## T3.3: revisão de segurança independente, correções (2026-12-03)

- **M1** `rateLimiter.check` (sem consumir) antes de qualquer consulta; só o 401 consome. Teste: 30 tokens errados, o 31º com o token certo do mesmo IP = 429 e nada gravado; outro IP = 200. Token do webhook gerado no servidor (`POST /v1/payments/connection/webhook-token`, 32 bytes base64url, mostrado uma vez, `no-store`, auditado sem o valor, substitui o anterior na hora; 409 sem conexão); painel com "Gerar token" (`PaymentWebhookToken.tsx`, o campo de digitar saiu). Tokens já guardados seguem valendo (`PUT` ainda aceita). `TRUSTED_PROXY_HEADER`: já avisa no log com `NODE_ENV=production` e `none`; documentado como obrigatório em staging e produção (Railway não alterado).
- **M3** `AsaasPaymentVerifier`: `GET /payments/{id}` com a chave da empresa (`ASAAS_API_URL` do SDK, `fetch` injetável); exige `RECEIVED|CONFIRMED|RECEIVED_IN_CASH`, valor >= cobrança e mesma `externalReference` (ou o mesmo `paymentLink`). Falha de rede/5xx/401 = lança (o aviso fica pendente e repete, sem alerta); "não" = notifica a equipe uma vez (`unconfirmed`) e lança. Testes: aviso falso (conta não confirma) não baixa, alerta, e o pagamento real depois baixa na nova tentativa; valor menor e status REFUNDED não são aceitos; provedor fora = sem alerta e baixa na tentativa seguinte.
- **M4** Cartão por link: cobrança `link:<id>`, evento com `pay_…` e `payment.paymentLink` casa, confirma e grava `provider_payment_id`; pagamento de outro link citando este no aviso é recusado pela consulta.
- **M2** Recuperação reescrita: trava consultiva, avisos `received` antigos, `unmatched`/`failed` (menos valor divergente) e `applied` sem gancho, com espera 2^n min (teto 6 h) e teto de 10 tentativas; alerta único ao desistir (`dedupeKey` por aviso). Rotas `GET/POST /v1/payments/webhook-events...` (dono e gerente, `settings:manage`), auditadas por aviso, escopo da empresa do token. Testes: teto e alerta único (unmatched e gancho que não conclui), divergente nunca repetido e motivo legível sem texto de erro, duas passadas ao mesmo tempo = 1 tentativa, reprocesso de um aviso (auditoria com ator/IP/estados), em massa com `settled`/`not_settled`/`not_found`, outra empresa 404.
- **L1** A auditoria da mudança de status do sistema entra na mesma transação (`setStatusBySystem`). **L3/L4** comentário da recuperação corrigido (a trava consultiva é o que garante uma instância) e falha persistente do gancho tem teto e um alerta.
- **Info** `PAYMENT_CONFIRMED` x `PAYMENT_RECEIVED` e a exposição a chargeback no cartão: decidida pelo dono em 2026-12-03 (estado `payment_confirming`, ver o fim deste arquivo), antes pendente em `docs/pagamentos-asaas-webhook.md` e `tasks.md`.
- **Pendências de SDK** em `tasks.md` (T3.3): `getPayment` no provedor, teto/espera por aviso no módulo, código tipado de valor divergente, `providerPaymentId` no `StoredCharge`.

- **Gates**: `bun run typecheck` 0 erros nos 3 workspaces; site 198/198; painel 21/21; API (um arquivo por vez) paymentWebhook 35, reservationCharge 20, holdExpiry 25, reservationJobs 8, paymentConnection 14, 0 falhas.

## T3.3: verificação no Asaas antes da cobrança virar `approved` (2026-12-03)

- **Problema**: o módulo marcava a cobrança `approved` ao aplicar o aviso e só depois chamava o gancho que verificava no Asaas; um `PAYMENT_RECEIVED` falso deixava a cobrança paga localmente (Pix/boleto/link sumiam para o hóspede, pagamento real ignorado, `cancel_charge` pulava a cobrança, relatórios errados).
- **Decisão**: opção (a). `verifiedWebhookProcessor.ts` envolve o job `payment.process-webhook-event`, o reprocesso manual e a recuperação: para aviso de pagamento ainda não aplicado, acha a cobrança (`store.findChargeForEvent`), consulta `GET /payments/{id}` (id do próprio aviso, necessário para o link de cartão) e só então chama o módulo. Não confirmado: aviso `failed` (tentativas e espera do módulo, teto e alerta únicos da recuperação), um aviso à equipe por aviso (dedupe pelo id), cobrança `pending` intacta. Fora do ar: `failed` sem alerta, repete. (b) não existe: o módulo 0.4.1 não tem gancho antes da transição; pendência de SDK em `tasks.md`.
- **Mudanças**: o gancho `onChargeApproved` deixou de verificar (já verificado); estado "Asaas não confirma" agora lê `failed` + marca de erro (`paymentWebhookEventState.ts`).
- **Testes** (`paymentWebhook.test.ts`, 37): aviso falso = cobrança `pending` sem `provider_payment_id`, reserva `awaiting_payment`, 1 alerta mesmo após a recuperação; pagamento real depois = `approved` + confirmada; falso + expiração do prazo = DELETE no Asaas e cobrança `failed`; falso e depois real = 1 confirmação; caminho feliz, cartão por link, recuperação e reprocesso seguem passando.
- **Gates**: `bun run typecheck` 0 erros; API (um arquivo por vez) paymentWebhook 37, reservationCharge 20, holdExpiry 25, reservationJobs 8, paymentConnection 14, 0 falhas.

## T3.3: verificação também de estorno, contestação e falha (2026-12-03)

- **Problema**: um estorno/contestação falso (token vazado) era aplicado direto pelo módulo e virava uma cobrança aprovada de verdade em `refunded`/`chargeback` (equipe vê estornado, relatórios errados, lógica de estorno da T3.7 agiria sobre isso).
- **Decisão**: `verifiedWebhookProcessor.ts` verifica todo evento que muda o status (`VERIFIED_EVENTS`): pago (`RECEIVED|CONFIRMED|RECEIVED_IN_CASH`, valor e vínculo, como antes), estorno (`REFUNDED`), contestação (`CHARGEBACK_REQUESTED|CHARGEBACK_DISPUTE|AWAITING_CHARGEBACK_REVERSAL`) e falha (confirmada se o pagamento não existe, foi apagado ou o Asaas não mostra dinheiro recebido/devolvido/contestado; recusa de cartão deixa o pagamento `PENDING` no Asaas, por isso é aceita). Não confirmado: aviso `failed` com espera/teto, cobrança intacta e um aviso à equipe por aviso (`unconfirmed_change`); Asaas fora: `failed` sem alerta. `PAYMENT_OVERDUE` e `PAYMENT_PENDING/AUTHORIZED` não mudam o status da cobrança no módulo: sem verificação. Estorno parcial: o Asaas só manda `PAYMENT_PARTIALLY_REFUNDED`, que o provider do SDK não mapeia (ignorado), então não há aviso a verificar.
- **Testes** (`paymentWebhook.test.ts`, 39): estorno/contestação/falha falsos em cobrança aprovada = continua `approved`, 3 avisos `failed`, 1 alerta por aviso, e o estorno verdadeiro depois é aplicado; estorno verdadeiro e contestação verdadeira aplicados com aviso à equipe; Asaas fora = sem alerta, cobrança intacta.
- **Gates**: `bun run typecheck` 0 erros; API (um arquivo por vez) paymentWebhook 39, reservationCharge 20, holdExpiry 25, paymentConnection 14, 0 falhas.

## T3.3: aprovado não é compensado, estado `payment_confirming` (2026-12-03)

- **Decisão do dono** (D1-a em `plan.md`, `docs/pagamentos-asaas-webhook.md`): `PAYMENT_CONFIRMED` verificado leva `awaiting_payment` → `payment_confirming` ("Em confirmação"); só `PAYMENT_RECEIVED`/`RECEIVED_IN_CASH` verificado no Asaas confirma (do Pix, direto de `awaiting_payment`).
- **Dados**: migration `0054_reservation_payment_confirming` (check de status em VARCHAR, constraint de exclusão e trigger de claims contam `awaiting_payment`, `payment_confirming`, `confirmed`; rollback escrito no arquivo). Não expira: `expire_hold` é cancelado ao entrar e o job só expira `awaiting_payment`.
- **Fluxo**: o módulo de cobranças funde os dois avisos e ignora o segundo (sem gancho), então o produto lê o tipo do aviso guardado (`settledApprovalLookup.ts`) e o `verifiedWebhookProcessor` aplica `settleCleared` depois do módulo; `PAYMENT_RECEIVED` exige `RECEIVED|RECEIVED_IN_CASH` no Asaas (`EXPECTED_PAYMENT_STATE.SETTLED`). Estorno/contestação em `payment_confirming`: reserva fica, alerta próprio à equipe.
- **Telas/textos**: rótulo "Em confirmação" na API (rótulos, exportação, WhatsApp, e-mail novo `mail.guest.payment-confirming` em pt-BR/en/es/zh-CN, aviso à equipe), painel (rótulos, tom `teal`, filtros, ações Confirmar/Cancelar), site (chip com texto e dica traduzidos em pt-BR/en/es/zh-CN).
- **Testes** (`paymentWebhook.test.ts`, 47): CONFIRMED → payment_confirming (auditoria, timers, datas bloqueadas depois do prazo, aviso), RECEIVED depois → confirmed 1×, RECEIVED primeiro, duplicados, Pix direto, RECEIVED forjado (conta só `CONFIRMED`), `RECEIVED_IN_CASH`, estorno em confirmação, pagamento tardio (datas livres e ocupadas).

## Rodada 15: P3 (botao de cartao ilegivel), P4 (cartao escuro), P1/P2 (campos do webhook), nota duplicada, botao do WhatsApp a 360

- **P3 causa**: `.showcase a { color: var(--teal-dark) }` (0,1,1) vencia `.apy-button` (0,1,0): texto e fundo ambos `rgb(20,100,102)`. **Correcao** (`styles/showcase/payment.css`): `.showcase .guest-payment .apy-button{,--ghost,--danger,--done}` (0,3,0) devolvem a cor do token, sem `!important` e sem estilo inline. Os `<a>` do SDK no cartao sao so os `.apy-button` (cartao e PDF do boleto).
- **P4 causa**: `--apy-surface` fixo em `var(--white)`. **Correcao**: todos os `--apy-*` seguem os tokens do tema da empresa: surface `var(--surface, var(--white))`, text `--ink`, muted `--ink-soft`, border `--line`, accent `--teal-dark`, on-accent `var(--on-primary, #fff)`, danger `--state-bad-fg`, success `--state-ok-fg`, warning `var(--amber-text, var(--amber-ink))`.
- **P1/P2**: `ConnectionValue` (`<output>` rotulado, `tabIndex=0`, monoespacado, `overflow-wrap:anywhere`, largura total) no lugar dos dois `input readonly`; Copiar e "Ja colei no Asaas" ficam na linha de baixo (44 px no celular).
- **Nota duplicada**: removido o link "Acompanhar em Minha conta" de `PaymentStep` e `PaymentStepBoundary` (os textos ja citam a Minha conta); fica so o botao primario. `onClose` saiu das duas props.
- **360, "Confirmar pelo WhatsApp"**: quebrava em 2 linhas (260 px de largura util, botao de 74 px). `account.css`: ate 380 px, `padding-inline: 12px`, 0.95rem, `nowrap` no `.phone-verification .btn`; agora 243x48 em 360 e 375. O "Testar cores" e um controle `position: fixed` da homologacao (bottom 88 px no celular): o botao deixou de crescer, mas um fixo sempre pode cobrir conteudo que rola por baixo; folga fixa nao e garantivel por CSS do conteudo.
- **Medidas** (Playwright, API do worktree na 4231 contra `reservada_pacote_c_review`, payloads de pagamento interceptados; passo de pagamento com Pix, cartao e boleto, 360/375/768/1150/1366, claro e "Ceu estrelado"): contraste de todo texto do cartao >= minimo (4,5; 3 para texto grande) em 30/30 combinacoes; menor razao do cartao 6,9 (claro, botao) e 7,87 (escuro); antes: 1,01 a 1,75 no escuro e 1,00 no botao. 0 overflow lateral, 0 controle nativo no cartao, alvos de toque do SDK >= 44 no celular. Pendente/falha/boleto depois: sem cartao, so a nota (sem link duplicado), cabem em todas as larguras.
- **Painel** (5 larguras): URL e token inteiros (`textContent` igual ao valor), `scrollWidth <= clientWidth`, pagina sem rolagem lateral; URL ocupa 106 px de altura a 360/375, 85 a 768, 64 a 1150, 43 a 1366; token 64/43; 0 `input readonly`; botoes e campo da chave >= 44 px no celular.
- **Gates**: `bun run typecheck` 0 erros; site 198/198; painel 21/21. Pendencia de SDK registrada em `tasks.md`.

## T3.3: correções da revisão independente de `payment_confirming` (2026-12-03)

- **1 (alto) corrida RECEIVED × gancho do CONFIRMED**: `PaymentSettlementService.settleCleared` agora confirma de `awaiting_payment`, `payment_confirming` e `expired` (mesmo caminho `confirmOrExplain` do gancho: datas ocupadas e reserva encerrada são explicadas). `settledApprovalLookup` faz o gancho do CONFIRMED confirmar quando já existe um RECEIVED verificado (`applied`/`ignored`, mesma cobrança) em vez de estacionar em `payment_confirming`. Testes nas duas ordens (`paymentWebhook.test.ts`): gancho do CONFIRMED interrompido, RECEIVED confirma, gancho tardio não muda nada e não grava `payment_confirming`; e RECEIVED verificado antes do gancho tardio.
- **2 (alto) `payment_confirming` vale como `confirmed` na operação** (plan D1-a): `LIVE_RESERVATION_STATUSES` em `reservation.types.ts`. Trocados: `mail/mailJobs.ts` (lembrete, avaliação, resumo diário), `dashboard.service.ts` (`estimatedValue`; sem quebra "aguardando compensação", o painel mostra preço de tabela, não dinheiro recebido), `orderEligibility.guard.ts`, `whatsapp/flows/onCallActions.ts`, `reservationCompanions.service.ts`, `reservationReschedule.rules.ts`, `customers/customerSearch.routes.ts`, `customerRecord.queries.ts`, `siteBookings.service.ts`, `recipes.constant.ts`, `myReservationActions.ts` (direções), `reservationTemplates.ts` (só `lembrete_chegada`). Deixados de fora de propósito: `mailEvents.ts` (é a transição para confirmed; o e-mail de payment_confirming é outro), template `reserva_confirmada` (texto "está confirmada ✅"), `REPLY_STATUS` em `reservations.routes.ts` (resposta sugerida do painel, já tratava como pendente), `myReservationData.ts` (já tem o texto próprio), `guestAccountSelfService`, `holdExpiry` e `agenda` do painel (já incluem), `HELD_STATUSES` do painel (também serve a pedidos antecipados), estados de pedido (`advance_orders`, outra tabela), dados demo, `STAFF_SETTABLE_STATUSES`. Testes: lembrete, avaliação e resumo diário com `payment_confirming` (`reservationMail.test.ts`), elegibilidade de pedido (`birthDateRoutes.test.ts`).
- **3 (médio)** rollback da `0054` devolve `payment_confirming` como `confirmed`, com nota de que o dinheiro ainda não compensou.
- **4 (médio)** RECEIVED numa reserva cancelada/recusada/pedido: aviso novo "Dinheiro compensado numa reserva encerrada" (avaliar estorno), nunca `ALREADY_CONFIRMED`; teste com cancelamento durante `payment_confirming`.
- **5 (baixo)** `settledApprovalLookup`: só id `local:` vale como compensado; id sem aviso guardado ou de outra empresa (`tenantKey`) é `false`. Teste.
- **6 (baixo)** falha da baixa depois de o módulo marcar o RECEIVED como `ignored`: a recuperação não reprocessa `ignored`, mas o próprio job do aviso se repete e, esgotado, dispara o alerta "Uma tarefa automática de reserva falhou"; o reprocesso manual (que roda `settleCleared` também para `ignored`) fecha o caso. Coberto por teste (job esgotado → alerta → reprocesso confirma).

## Rodada 16: diagrama de andamento da reserva (etapas + barra de progresso + dica em cada status)

- **Pedido do dono (2026-12-03)**: mostrar a jornada da reserva como diagrama de etapas com barra de progresso e dica em todo status: tela de sucesso da pré-reserva (site), "Minha conta" (cartões), detalhe da reserva e listas do painel (pílula com dica).
- **Catálogo de SDKs** (`origin/main:docs/CATALOGO.md`, sem tocar o repositório): não há stepper, progresso nem timeline de andamento (só `resource-timeline-ui`, que é grade de recursos) e o tooltip da casa já existe nos dois fronts. Construído **um componente por front** (`apps/frontend-site/src/showcase/components/ReservationJourney.tsx`, `apps/frontend-panel/src/ui/ReservationJourney.tsx`) sobre a mesma máquina de etapas (`lib/reservationJourney.ts`, testada); pendência de SDK em `tasks.md` (stepper genérico).
- **Caminhos**: pré-pagamento ligado = Pré-reserva → Pagamento → Em confirmação → Confirmada (`awaiting_payment` = etapa 2 atual; `payment_confirming` = etapa 3; `confirmed` = tudo feito); desligado = Pedido → Confirmada. Desvios com cor e orientação: Expirada (âmbar), Cancelada (neutro), Recusada (vermelho); no painel também Estornada e Contestada (lidas das cobranças em `GET /v1/reservations/:id/payment`). Barra: `<progress>` (papel `progressbar` nativo, `aria-valuetext` "Etapa 3 de 4: Em confirmação"), preenchida até o centro da etapa atual (38 % / 63 % / 100 %; pedido 25 %); desvio = barra na cor do desvio.
- **Dicas**: texto por etapa e, em Pagamento e Em confirmação, a frase da forma de pagar (Pix confirma ao receber; boleto compensa em 1 a 3 dias úteis; cartão espera a operadora). Cada etapa tem alvo focável com `data-tip` (site, tooltip da casa) ou popup (painel); a dica da etapa atual também fica escrita embaixo do diagrama. Site em pt-BR/en/es/zh-CN (`journey.locale.json`); a lista legada `ReservationList` agora usa `showcase.stays.status.*`/`statusHint.*` em vez do rótulo pt-BR da API.
- **API**: estado de pagamento novo `clearing` (cobrança aprovada com a reserva em `payment_confirming`; `paid` só depois da compensação) em `GET /v1/reservations/:id/payment` e na visão do hóspede; linha "Pagamento aprovado, aguardando compensação" (`payment.clearing`) na tela de pagamento do site. Lista do hóspede ganhou `paymentMethod` e `holdExpiresAt` (null no caminho do pedido): é o que escolhe o caminho do diagrama. Contrato atualizado.
- **Tooltip largo do painel**: o `Tooltip` do painel era só CSS (`white-space: nowrap`, cortado por qualquer ancestral com rolagem); `isWide` abre um popup posicionado na página (dentro do `<dialog>` aberto, senão a camada superior o esconde), acompanha a rolagem, abre por hover, foco e toque. Pílula em cartão do celular (dentro de `button`) é só hover.
- **Medidas** (Playwright, API do worktree na 4232 contra `reservada_pacote_c_review`, lista de reservas e pagamento interceptados para ter todos os estados; um navegador, em sequência). Site: Minha conta com 8 cartões (pix/cartão/boleto, pedido, expirada, cancelada, recusada) e sucesso da pré-reserva (Pix, boleto, cartão, pedido sem pré-pagamento, aprovado em compensação) em **360, 375, 768, 1150, 1366 × claro e "Céu estrelado"** (pt-BR) e **360 e 1366 × en, es, zh-CN**; 16 execuções × 106 verificações = **1696/1696**. Painel (claro): lista (pílulas) e detalhe de 10 estados (inclui estorno e contestação) em 5 larguras = **775/775**.

| Medida | Resultado |
|---|---|
| página e todo descendente rolável: `scrollWidth <= clientWidth`; nada além da borda; ancestral sem rolagem lateral | 0 violações em todas as execuções |
| alvos (etapas) ≥ 44 x 44 | 146/146 conjuntos de etapas |
| folga entre vizinhos interativos | menor folga 4,0 px (alvo: ≥ 4) |
| contraste de texto (rótulos, nota, número do marcador) | pior 4,79 (alvo 4,5) |
| contraste de UI (anel/preenchimento do marcador, ícone, barra x trilho) | pior 3,76 (alvo 3) |
| dicas (foco + hover em cada etapa e pílula): abre, texto não vazio, dentro da viewport, não coberta (`elementFromPoint`) | 1462 aberturas, 0 falhas |
| estrutura: `ol` + um `aria-current="step"` + `progress` com `aria-label`/`aria-valuetext`; alvos com `tabindex 0` | todas |
| layout: vertical até 439 px de largura útil (360, 375, cartão), horizontal acima (768 em diante) | conforme |
| erros de console/página e de rede (fora o 404 das sugestões das reservas sintéticas do teste) | 0 |

- **Achados do caminho**: (1) folga de 2 px entre etapas → alvos com 2 px de margem (4 px entre vizinhos); (2) trilho entre marcadores vazava da etapa (`scrollWidth > clientWidth` a 768+) → cada etapa desenha só a sua metade; (3) anel das etapas futuras com 1,84:1 → `color-mix` de 58 % da tinta; (4) a primeira dica no foco não abria no teste porque o foco por script não é `:focus-visible` (o teste passou a pressionar uma tecla antes; o teclado real abre); (5) popup do painel precisa viver dentro do `<dialog>` (camada superior) e acompanhar a rolagem (o foco rola a página).
- **Gates**: `bun run typecheck` 0 erros nos 3 workspaces; site 206/206; painel 28/28; API (um arquivo por vez) reservationCharge 20, paymentWebhook 51 (47 + 4 de outro trabalho no mesmo worktree), api 31, 0 falhas.
- **Não feito / notas**: o site não tem tela de detalhe de uma estadia (o cartão de "Minha conta" é o detalhe), então o diagrama está nos cartões; o painel foi medido só no claro (pedido). Dois agentes mexem neste worktree: os commits desta rodada usam caminhos explícitos.

## Rodada 17 (correção dos achados das duas revisões: diagrama de andamento, dicas, estado `clearing`/`refunded`)

Sem navegador nesta rodada: as correções de interação (Esc, toque, popup alcançável) estão cobertas por teste de lógica pura e precisam do revisor de telas (1366, 375, toque real).

| # | Achado | Como foi corrigido (ou por que não) | Commit |
|---|---|---|---|
| 1 | Esc numa dica aberta fechava a reserva inteira | `attachTooltipDismiss` (captura, `preventDefault` + `stopPropagation`) só enquanto a dica está aberta; sem dica aberta o Esc segue pelo `cancel` do `Modal` | 30f83b0 |
| 2 | Estorno/contestação em `payment_confirming` seguia mostrando "aguardando compensação" ao hóspede | API: estado de pagamento `refunded` (rota do hóspede) e `paymentOutcome` (`received`/`issue`/`null`) na lista do hóspede, só das reservas dele; site: desvio `refunded` ("Pagamento estornado", 4 idiomas); `PaymentStep` fica oculto em `refunded` | 64f4766, 9f582f8 |
| 3 | Tela de sucesso: "Pague o sinal" com pagamento `clearing` | `journeyInputOfPayment`: `clearing` = Em confirmação, `paid` = Confirmada, `refunded` = desvio; prazo só em `awaiting_payment` | 9f582f8 |
| 4 | Dica do painel abria e fechava em ~14 ms ao tocar | Pointer events com `pointerType`; toque alterna, toque fora fecha; foco só abre com `:focus-visible` (o toque não abre por foco e depois fecha) | 30f83b0 |
| 5 | Estorno antigo sobrepunha pagamento novo aprovado | `journeyFactsOfCharges`: qualquer cobrança aprovada anula o desvio | 7ca39e1 |
| 6 | Confirmada pela equipe sem pagamento marcava "Pagamento" como feito; `pending` com pré-reserva prometia datas bloqueadas | Painel (cobranças) e site (`paymentOutcome` nulo): caminho "Pré-reserva → Confirmada"; `pending` com pré-reserva é pedido simples. Pagamento desconhecido (leitura falhou/carregando) mantém o caminho completo | 7ca39e1, 9f582f8 |
| 7 | Popup do painel não era alcançável pelo ponteiro (WCAG 1.4.13) | `pointer-events` ligado + atraso de fechamento de 150 ms. **Não feito no site**: a dica compartilhada `lib/tooltip.ts` segue só com `pointer-events: none` (o achado era do painel) | 30f83b0 |
| 8 | Chip de status e dicas das etapas só por hover, sem descrição anunciada | `TipTarget`: `tabIndex 0` + `aria-describedby` apontando para o texto (oculto); `lib/tooltip.ts` não sobrescreve nem remove a descrição própria | 9f582f8 |
| 9 | `holdExpiresAt` sem uso | Passado ao cartão de "Minha conta" como prazo para pagar (`formatHoldDeadline`: 24 h, fuso da empresa, idioma do site) | 9f582f8 |
| 10 | `WideTooltip` > 40 linhas, dois componentes no arquivo | `Tooltip`, `WideTooltip`, `tooltipPlacement`, `tooltipDismiss`; `loadPaymentFacts` tirado do `ReservationDetail` (196 → 184 linhas) | 30f83b0, 7ca39e1 |
| 11 | Testes | API `guestPaymentState.test.ts` (5: ready, clearing, refunded, paid, confirmada sem pagamento, na rota do hóspede e na lista); `api.test.ts` com `paymentOutcome`; derivação (site 17, painel 15); `holdDeadline`; `tooltipDismiss` (4: Esc engolido, outras teclas, toque fora, limpeza dos ouvintes). O painel não tem ambiente de componente (sem DOM), por isso o teste do Esc é da lógica pura | todos |
| 12 | F3: pílula dentro do cartão da lista (mobile) só com mouse | Mantido: o cartão é um botão, tocar abre o detalhe, onde a dica existe | — |

- **Gates**: `bun run typecheck` 0 erros nos 3 workspaces; site 218/218; painel 40/40; API (um arquivo por vez, `reservada_test_pacote_c`) guestPaymentState 5, api 31, reservationCharge 20, paymentWebhook 51, 0 falhas.
- **Em aberto**: revisão de tela de toque real (Chrome Android/Safari iOS) e do popup hoverable; leitura de cobranças que falha na lista do hóspede vira `paymentOutcome: null` (a confirmada some o passo de pagamento, nunca afirma um pagamento).

## Rodada 18 (revisão da rodada 17: consultas, pagamento desconhecido, estorno x confirmada, dicas, fuso)

| # | Achado | Correção | Commit |
|---|---|---|---|
| 1 | "Minha conta" lia as cobranças uma reserva por vez (N+1) | `loadGuestPaymentOutcomes` (`modules/payments/guestPaymentOutcomes.ts`): uma consulta só na tabela `payment.charges` (`tenant_key` + `reference IN (...)`), só para reservas `payment_confirming`/`confirmed` com forma de pagamento; `ReservationChargeService.paymentOutcomeOf` saiu | 68bc1a5 |
| 2 | Leitura das cobranças que falhava virava "sem pagamento" (caminho "Pré-reserva → Confirmada") | Falha = `paymentOutcome: 'unknown'` para as reservas elegíveis, `logger.error` (só contagem) e `reportUnexpectedError` (Sentry); site trata `unknown` como desconhecido (caminho completo, nunca desvio). Painel: `loadPaymentFacts` manda o erro ao Sentry (`captureException`) e segue desconhecido | 68bc1a5, b38034d |
| 3 | "Pagamento estornado" no diagrama com o chip "Confirmada" | O status da reserva decide: estorno/contestação só desvia enquanto a reserva está `payment_confirming`; em `confirmed` sem pagamento de pé vale "Pré-reserva → Confirmada" (site e painel) | b38034d |
| 4 | Dica não abria no toque do Safari iOS (o `click` chega sem `pointerType`) | Site e painel guardam o `pointerType` do `pointerdown` e usam no `click` | 49d7c32 |
| 5 | Tocar/clicar no texto da dica a fechava (painel: o evento do portal chega ao gatilho e o `blur` fechava) | Painel: clique dentro do popup não alterna, popup `tabIndex=-1` e o `blur` só fecha quando o foco sai dos dois. Site: `pointerdown` e `focusout` dentro da dica não fecham | 49d7c32 |
| 6 | Dica do site não alcançável pelo ponteiro (WCAG 1.4.13) | `pointer-events: auto` com a dica visível e atraso de 150 ms ao sair; passar do elemento para a dica não fecha | 49d7c32 |
| 7 | Prazo e cartão de pagamento fixos em São Paulo | `GET /site` manda `timeZone` (fuso da empresa); `useCompanyTimeZone` (padrão do produto enquanto carrega); `formatHoldDeadline({expiresAt, timeZone})`, `PaymentStep` | 0bdc141 |
| 8 | Arquivos acima de 200 linhas | `reservationPaymentState.ts` (estado puro, 46) tirado do `reservationCharge.service.ts` (215 → 182); `guestReservationView.ts` (51) tirado do `guests.service.ts` (240 → 199). Ficam acima, sem mudança de estrutura nesta rodada: `app.ts` (raiz de composição), `api/types.ts` do site, `tenants.routes.ts`, `api.test.ts` | 203343d |

- **Gates**: typecheck 0 erros (api, site, painel); site 221/221; painel 41/41; API (um arquivo por vez, `reservada_test_pacote_c`) guestPaymentOutcomes 3, guestPaymentState 5, reservationCharge 20, api 31, paymentWebhook 51, 0 falhas.
- **Tela** (servidor próprio na 4235 com o build do HEAD, banco `reservada_pacote_c_review`, lista do hóspede interceptada): 1366 e 375, confirmada+estorno = "Pré-reserva → Confirmada" sem desvio, confirmada+desconhecido e em confirmação+desconhecido = caminho completo, em confirmação+estorno = desvio "Pagamento estornado"; 0 px de rolagem horizontal; 1366: dica abre no hover, fica com o ponteiro em cima e ao clicar no texto, fecha fora; 375 (toque): abre no toque e fica ao tocar no texto. Toque real em iPhone não testado (Playwright emula Chromium).
- **Em aberto**: `lib/stayCountdown.ts` ("Faltam N dias") ainda usa São Paulo fixo.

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

### T4.5 — Conversão no SDK (2026-12-03)

Pedido do Anderson: o genérico fica no SDK. A transformação estadias → diária, estadia mín./máx., sem entrada/saída, fechado
e divergências virou `@adatechnology/channel-sync-module` 0.1.0 (adatechnology-packages#108). O Reservada mantém só
`channelStays.ts` (quais estadias cada pacote vende e por quanto, pelo resolvedor do site e do robô) e passa ao SDK as
estadias, a ocupação, os dias fechados e as folgas de saída. `channelInventory.test.ts` segue com os mesmos 5 casos verdes.

## T3.5 Caução com termo de aceite e dossiê de contestação (2026-12-04)

- Decisão do Anderson (corrigida no mesmo dia): caução para a reserva feita **dentro** do prazo de cancelamento; risco = pagar no cartão, usar a estadia e contestar. Requisito seguinte: o termo e o registro têm de servir de prova para o banco numa contestação.
- Pesquisa (fontes públicas, não as regras das bandeiras em si): o Asaas aceita defesa em PDF de até 10 páginas e 2 MB, até 11 arquivos pela API; as adquirentes pedem prova de que a política de cancelamento foi mostrada e aceita **antes** do pagamento, identificação de quem reservou (dados, IP, conta) e prova de uso (registro de entrada, ficha assinada). O Compelling Evidence 3.0 da Visa vale só para o código 10.4 e depende de casar dados de transações anteriores; não é garantido para este caso.
- Testes: `securityDeposit.test.ts` 10/10 (regra e limites do prazo; versão por hash; cotação; 400 sem aceite e com versão antiga; aceite com conta, IP, navegador, identidade do momento e texto no bucket; cobrança própria `security_deposit`; aceite na Minha conta só pelo dono da reserva, uma vez; "Caução recebida" sem mudar a reserva; retenção sem motivo = 400; dossiê por link assinado, sem script, com auditoria). Suítes de pagamento reexecutadas: reservationCharge, paymentWebhook, placeHold, quotes, holds, bookingRules, guestPayment* verdes.
- Revisão de tela no servidor local (4235, banco `reservada_caucao_review`), 1366 e 375, medida por script (Playwright): 25/25 — configuração da caução no painel sem sobreposição nem rolagem lateral e salva; no site o bloco do termo aparece só dentro do prazo, valor e prazo por extenso sem chave crua, erro ancorado no campo ao enviar sem aceite, texto do termo rolável (≤ 260 px) e sem sobreposição, pré-reserva criada com o aceite; no painel o bloco mostra canal, IP, versão e o link do texto, sem sobreposição; o dossiê abre com reserva, hóspede, termo, pagamentos e histórico (A4, 3 páginas, 47 KB em PDF). Ajustes feitos na revisão: ícone do botão do termo (o sprite do site não tem `file-text`; usado `eye`/`eye-off`), prova do aceite no painel com o ícone na mesma linha do texto, telefone do dossiê formatado.
- Pendências: aceite do termo pelo robô (T3.9 parte 2); **registro de entrada e saída do hóspede** (prova de uso, o ponto mais fraco numa contestação); revisão do texto do termo por advogado antes de valer em produção.
- Entrada e saída (prova de uso), mesmo dia: `securityDeposit.test.ts` 11/11 (reserva não confirmada, antes do dia da chegada, sem documento conferido e saída antes da entrada = 400; repetido = 409; o dossiê mostra os registros). Tela em 1366/375 medida por script: bloco explica para que serve, diálogo com erro na chave do documento (corrigido: antes caía no campo de observação), registros listados com quem e documento conferido, sem sobreposição nem rolagem lateral.

## T3.8 parte 2 — Painel do dono e reprocessar pagamentos (2026-12-04)

- `paymentsDashboard.test.ts` 4/4: resumo (recebido por forma, líquido de estorno; a receber; conversão; saldo a cobrar), permissão e período inválido; "Gerar a cobrança de novo" depois de uma recusa, auditado, e recusado quando a cobrança já existe; avisos por página com total, sem o texto de erro guardado, filtro por situação validado.
- Tela em 1366, 768 e 375 (servidor local 4235), medida por script: resumo, cobranças e avisos aparecem sem texto cru (`undefined`, `NaN`), sem sobreposição no resumo, sem rolagem lateral. Ajuste feito na revisão: título do resumo no mesmo tamanho do título "Cobranças" do SDK e espaço entre as seções.

## T3.9 parte 2 e aviso de estorno por WhatsApp (2026-12-04)

- `placeHoldBot.test.ts` 3/3: com a conta do Asaas ligada, o robô manda o texto do Pix, o código copia e cola sozinho e, dentro do prazo de cancelamento, o texto da caução com o valor (sem `{{` sobrando); sem conexão o caminho antigo segue igual.
- `paymentsDashboard.test.ts`: boleto pela Minha conta só do dono da reserva (404 para outro hóspede), CPF inválido = 400, boleto gerado com o CPF digitado e nada guardado na reserva; aviso de estorno por WhatsApp sai dentro da janela e não sai fora dela.
- `paymentWebhook.test.ts`: o estorno põe um job `aviso_estorno_pagamento` na fila durável; a contestação não.
- Regressão do robô: botFlows, botLanguage, botLinksAndLocation, botParty, botSummaryAndFix, botCoupon, botTableCrossSell e botMyReservation verdes.
- Forma de pagamento no robô (mesmo dia, pedido do Anderson): `placeHoldBot.test.ts` 4/4 (pergunta "Como prefere pagar?"; Pix manda o código; cartão manda o link do Asaas e grava `paymentMethod: card`); regressão do robô verde (botFlows, botSummaryAndFix, botCoupon, botParty, botMyReservation, botLanguage, botPackageRules, botSeason, placeHold).
- Reenviar e Exportar das cobranças (2026-12-04): `paymentsDashboard.test.ts` 7/7 (reenvio de cobrança aberta manda o e-mail sem `{{`, auditado; paga = 400; exportação CSV só com os ids da página e sem e-mail do pagador); `mailRenderer` 99/99 com o modelo novo nos 4 idiomas.
- Minha conta ao vivo (2026-12-04): `siteBookings.test.ts` 10/10 (lista só os pedidos do próprio hóspede, com itens e situação, sem contato; 401 sem sessão); `guestLiveChanges.test.ts`; tela em 1366/375 por script: pedidos com itens/total/situação, troca de situação anunciada sem recarregar e pílulas com brilho, sem rolagem lateral.

- Push do hóspede com o site fechado (2026-12-04): `guestPush.test.ts` 1/1 (chave pública exposta; 401 sem sessão; 400 com endpoint sem https; confirmar a reserva entrega exatamente um push ao aparelho do hóspede); site `bun test` 249/249; typecheck api e site; `googleTagCsp.test.ts` com o `worker-src 'self'` novo.
- T5.1 Linhas de pós-venda por QR (2026-12-04): `evolutionLines.test.ts` 1/1 (criação com a chave global, token da instância guardado cifrado, QR e código de pareamento com o token da instância, estado Conectada com o final do número, desconectar, 404 para linha inexistente). Tela em 1366/768/375 contra servidor Evolution simulado: QR abre e cabe na tela, fecha sozinho quando o celular conecta, sem sobreposição nem rolagem lateral, alvos ≥ 44 px.


## T4.2–T4.4 Beds24 no ar: envio automático e reservas do portal (2026-12-04)

- Migration `0057_channel_sync` (aditiva; reversão escrita no cabeçalho): `channel_connections` (token e segredo do webhook selados com o secret-envelope, AAD por empresa+campo), `channel_room_links`, `channel_push_signals` e a função/triggers `channel_push_signal`.
- Testes (`bun test`, banco próprio `reservada_test_beds24sync`, porta falsa, a Beds24 nunca é chamada): `channelSync.test.ts` 16/16 e `channelPlan.test.ts` 4/4. Conexão: resposta e auditoria sem token, linha selada que não abre em outra empresa nem no outro campo,
  credencial recusada não é guardada, convite trocado no servidor e nunca devolvido, ligações recusam quarto/unidade inexistente e duplicata. Envio: mudanças do mesmo minuto = 1 sinal = 1 job (chave por balde); handler manda 1 chamada com os 2 quartos,
  365 dias, noite tomada com `available 0`; temporário volta para a fila, cota agenda job novo no horário do provider, recusa marca `error` e avisa; preço de pacote também gera sinal; empresa sem conexão não gera sinal. Reservas do portal: entra 1×, alteração move datas,
  cancelamento libera (repetido não faz nada), colisão vira `pending` + aviso com os dois códigos e não repete, quarto sem unidade avisa, bloqueio/pendente ignorados, leitura pede `last_pull_at − 5 min` e o laço do worker a executa.
  Webhook: sem empresa 404, empresa inexistente 404, segredo ausente/errado 401, certo (cabeçalho ou `?secret=`) aplica 1×; desconectar apaga conexão e ligações e o webhook passa a 404.
- Regressão: `staffNotifications`, `migrationWithData`, `channelInventory`, `reservationHolds`, `reservationJobs`, `reservationTimeline`, `stayRulesRoutes`, `packageRules`, `paymentConnection`, `api` verdes (66 + 51); `bun run typecheck` nos três apps; painel `bun test` 52/52.
- **Ao vivo na conta de teste da Ada** (propriedade 372435, quarto 766783; token só lido do arquivo local, nada impresso): conectar por refresh token 200; `listRooms` 1 quarto; ligar a unidade → primeiro envio **30 s depois**; leitura de reservas rodou sozinha (a reconciliação encontrou `last_pull_at`);
  reserva criada no banco → próximo envio **45 s depois**, sem nenhuma ação humana, status `active`. A unidade de demonstração está "sob consulta", então o resumo mostrou 365 entradas fechadas (aparece na tela como aviso, sem divergência de preço).
  Fica por provar no staging: o webhook real da Beds24 (precisa de URL pública) e uma reserva criada num portal de verdade.
- Tela (Empresa → Portais, servidor local, 1366 e 375, medida por script): sem sobreposição nem rolagem lateral, alvos ≥ 44 px no celular; mostra propriedade, estado, último envio, última leitura, falha em português, divergências e entradas fechadas (amostra de 20 com o total),
  teste de conexão, desconectar, ligação unidade ↔ quarto (SelectMenu da casa, quarto já usado fica desabilitado) e o endereço + segredo do webhook (o segredo aparece uma vez).
- Pendências: webhook real no staging (T8.1); a Beds24 só aceita o segredo em cabeçalho se a conta permitir cabeçalho customizado, senão vai em `?secret=` na URL (aparece em log de acesso da borda); reservas do portal ficam com telefone vazio (a Beds24 não manda dado pessoal): conferir no staging que nenhum aviso ao hóspede tenta sair para elas.
- T6.2 NFS-e pelo Asaas (2026-12-04): `serviceInvoices.test.ts` 4/4 (cadastro fiscal recusa sem certificado quando a prefeitura pede; nota pedida pelo painel é agendada com código, nome do serviço e ISS, sem nome do hóspede, autorizada, PDF/XML copiados ao bucket e abertos por link de 5 min; link adulterado 404; aviso INVOICE_* do webhook aceito; hóspede vê a nota da própria reserva e 401 sem sessão; recusa do Asaas deixa `error` com o motivo, "Enviar de novo" emite, cancelamento pedido). Pagamentos 120/120 sem regressão. Telas (Empresa > Pagamento > Nota fiscal e Pagamentos > Notas fiscais) em 1366/768/375: sem sobreposição nem rolagem lateral.
- T7.1 Chat do site (2026-12-04): `siteChat.test.ts` 4/4 em APP_ENV=production (desligado por padrão: 404; visitante fala com o robô, botão tocado pelo título vira a resposta, nada para a Meta; conversa aparece no painel com canal `webchat`, equipe assume e responde e o visitante lê; Minha conta reabre a mesma conversa, canal `portal`; WhatsApp de contato normalizado). Testes do robô 275/275 sem regressão com a pergunta nova. Tela com o widget do PR #111 (build local) em 1366 e 375: marca e cores da empresa, boas-vindas e botões do robô, sem rolagem lateral.
- Página Integrações (2026-12-04): `GET /v1/integrations/overview` (`company:manage`, só metadados) + painel `/painel/integracoes` (Empresa). `integrationsOverview.test.ts` 7/7 (sem conexão, 401, ambiente do Asaas e nenhum segredo na resposta, recebendo / sem reservas / não ligado, janela de 90 dias, portal gravado pelo applier, outra empresa não aparece), `channelSync.test.ts` 16/16, painel 57/57, typecheck das 3 apps. Medido por JS em 1366/1150/768/375: sem sobreposição, sem rolagem horizontal da página, alvos ≥ 44 px no celular (1150 rola só dentro da tabela). Prints fora do git. Limites: o portal vem das reservas recebidas (migration 0060 `reservations.external_channel`, reservas antigas ficam sem portal); "último envio" por produto é o da conexão (a Beds24 não devolve resultado por quarto); sem `listed` do Airbnb nem exportação CSV/Excel (lista curta).
- T5.2 Mensagens de pós-venda (2026-12-04): `postSale.test.ts` 5/5 (hora local pelo fuso da empresa; desligado por padrão não agenda nada; ligado, a reserva confirmada agenda e envia os 5 marcos pela linha com o rodapé e o link de não receber; não receber marca os pendentes como pulados e cancelar a reserva também; sem linha conectada fica `failed` e "Reenviar" envia). `evolutionLines.test.ts`, `reservationJobs`, `reservationJobScheduler`, `botLanguage`, `migrationWithData`, `tenantPackImport` verdes; typecheck api, painel e site. Migration 0061 aditiva com reversão no cabeçalho. Exceção do Anderson: só as linhas Evolution enviam fora da janela de 24 h; o número oficial não entra.
