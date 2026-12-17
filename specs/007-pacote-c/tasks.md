# Tasks — Spec 007

Cada task fecha com `bun run typecheck` + testes do aceite + commit isolado + evidência em `evidence.md`.
Task de tela fecha também com o `feature-review.md` e com o **agente revisor de telas e usabilidade** (§10.2):
outro agente mede por JS em 1366, 1150, 768 e 375 (sobreposição, quebra de texto em campo, overflow, alvos ≥ 44 px,
desabilitado visível) e reprova antes de a tela ser anunciada.
⛔ = para e pergunta. Modelos pelo `model-economy.md`.

## Fase 0 — SDK (`plan.md` §4)
> 🤖 Modelo: `sonnet` · repositório `adatechnology-packages`, uma branch e um PR por pacote. ⛔ merge/publicação.

- [x] Publicados no npm (conferido em 2026-12-03): S1 `job-queue-contracts`/`job-queue-module` 0.1.0 · S7 `holidays` 0.1.0 ·
  S2+S3 `payment-contracts` 0.6.0 + `asaas-payment-provider` 0.2.1 · S4 cobranças no `payment-module` 0.4.1 · S5 `payments-ui` 0.1.0 ·
  S12 `resource-timeline-ui` 0.1.0.
- [ ] Faltam: S6 portais + Beds24 · S9 jornadas · S8 linhas Evolution (o `evolution-whatsapp-provider` 0.3.0 existe; falta a
  gestão de linhas por empresa) · S10 `survey` · S11 NFS-e (`fiscal-provider` 0.9.0 existe; falta a decisão da T6.1) · S13 capacidade.
  Cada um: contrato, testes, README, changeset, linha no `CATALOGO.md`, PR. A task do produto que depende dele
  espera a publicação (ou `bun link` enquanto o PR está aberto).

## Fase 1 — Pré-reserva com prazo e agenda (M1)
> 🤖 Modelo: `sonnet` (T1.4 → `haiku`)

- [x] T1.1 Migration: status `awaiting_payment` e `expired`, `hold_expires_at`, `channel` `ota`,
  `external_source/external_reference` (único por tenant); constraint `reservations_no_overlap` e trigger de claims
  passam a contar `awaiting_payment`. Rollback escrito no topo do SQL. Aceite: migration no journal do Drizzle;
  teste: pré-reserva bloqueia a data; `expired` libera; 20 pré-reservas simultâneas → 1 sucesso e 19 × 409.
- [x] T1.2 Timers da reserva sobre o S1 (`job-queue` do SDK, `plan.md` §4): `expire_hold`, `charge_balance`,
  `remind_balance`, `post_sale`, `issue_invoice`, `channel_push`. Aceite: cancelar a reserva cancela os pendentes.
- [x] T1.3 Regras de pagamento por empresa (prazo por canal, % do sinal, vencimento do saldo, boleto mínimo, caução,
  faixas de cancelamento) em `tenants.settings` validado por zod + tela no painel. Aceite: teste do schema; tela
  salva e recarrega.
- [x] T1.4 Feriados: municipais por empresa (tabela) + nacionais do `shared/time/holidays`; regra de preço de
  feriado no `details.pricing` do pacote. Aceite: teste de cotação em feriado, véspera e emenda. (`haiku`)
- [x] T1.5 Serviço de cotação único (`quoteStay`): pacote + datas + perfil + temporada + feriado + cupom → total,
  sinal, saldo, vencimentos. Site, robô e painel usam o mesmo. Aceite: testes por regra; preço nunca vem do cliente.
- [x] T1.6 Criar pré-reserva (`placeHold`) a partir de site, robô e painel: expira vencidas colidindo, grava a reserva
  `awaiting_payment`, agenda `expire_hold`. Pedido de evento/sob consulta segue `pending`; a equipe converte em
  pré-reserva. Aceite: testes por canal; limite de pré-reservas ativas por contato.
  Follow-ups do T1.2: (a) rearmar timer depois de reabrir a reserva exige `suffix` por pré-reserva (a chave de um job
  cancelado bloqueia o reuso) ou reabrir fica proibido; (b) a troca de data pelo hóspede
  (`reservationReschedule.service.ts`) chama o `reschedule` do SDK nos jobs derivados de data (aqui e em T3.4).
- [x] T1.7 Expiração: job `expire_hold` marca `expired`, avisa por WhatsApp/e-mail (idempotente). Aceite: vencida
  não bloqueia novo pedido mesmo com o worker parado; aviso não sai 2×.
  Regra para todo handler (T1.7, T3.4, T5.2...): reler o status da reserva e não fazer nada se estiver encerrada, com
  teste. Runbook: os papéis worker/cron assumem que a api já migrou (só ela roda as migrations).
- [x] T1.8 Painel: grade unidades × dias (mês/semana) com pré-reserva (com contagem regressiva), confirmada, portal,
  bloqueio e feriado; celular em lista por dia. Aceite: e2e em 1366 e 375.

- [x] T1.9 Ofertas automáticas na cotação (`plan.md` §5 P1): `quoteStay` aplica a oferta sem código, mostra "de → por",
  a pré-reserva grava a oferta usada, regra de soma com cupom por oferta. Aceite: testes por oferta; site/robô/painel iguais.
- [x] T1.10 Regra de feriado com piso 0% (`plan.md` §5 P3): `details.pricing.holiday.adjustment` percent ≥ 0. (`haiku`)
- [x] T1.11 Orçamento vira pré-reserva paga com preço negociado (`plan.md` §5 P5): `convertToHold` aceita pedido `quote` pendente com
  `totalCents` obrigatório, sobrepõe capacidade/noites mínimas, sem oferta/cupom, auditoria antes/depois; botão no painel com campo de
  dinheiro da casa, só com pré-reserva paga ligada. Desligado = comportamento antigo. Aceite: testes (com e sem `totalCents`, desligado, corrida de data).
- [x] T1.12 Aviso "pré-reserva expirada" no idioma do contato (`plan.md` §5 P6): pt-BR/en/es/zh-CN no texto e no modelo da Meta. Aceite: teste por idioma e fallback.
- [x] T1.13 Guia do modelo da Meta `reserva_prereserva_expirada` (`plan.md` §5 P7): `docs/whatsapp/templates/reserva_prereserva_expirada.md`. (`haiku`)
- [ ] T1.14 Painel: pendências visuais anteriores ao Pacote C (achados incidentais da revisão de telas de 2026-12-03, apêndice de `screen-review-2026-12-03.md`; não são da branch). (`sonnet`) Itens: (a) folga de 2 px entre itens do menu lateral (1366/1150/768) e entre as abas da barra inferior (375); (b) alvos de toque de 36–40 px em 375 (`a.user-name`, `button.user-avatar-button`, `button.user-signout`, `button.acp-sort`, `button.acp-link`, "Anterior"/"Próxima" de Pacotes); (c) contraste < 3:1 em setas de paginação desabilitadas de Conversas, "Anterior"/"Próxima" de Pacotes, `span.sort-neutral` (seta de ordenação), chips `.cv-workspace-chip--warning`/`.cv-workspace-header__waiting` e `.acp-chip--running`; (d) checkboxes nativos nas listas (Reservas, Clientes, Pacotes, Campanhas, Usuários) trocados pelo componente da casa. Aceite: nova medição por JS em 1366, 1150, 768 e 375 sem esses achados; `bun run typecheck` e testes do painel.

## Fase 2 — Asaas no SDK (M2)
> 🤖 Modelo: `sonnet` · repositório `adatechnology-packages`, branch + changeset. ⛔ merge/publicação.

- [x] T2.1 `payment-contracts`: `CHARGE_KIND.BOLETO`, `maxInstallments`, `payer.document`, `payer.isForeign`,
  `preAuthorize?`/`captureCharge?`. Aceite: testes do contrato; Mercado Pago continua compilando.
- [x] T2.2 `asaas-payment-provider`: cliente (cria/reaproveita customer), Pix (QR + copia-e-cola), link de cartão com
  parcelas, boleto, cancelamento, estorno total/parcial, pré-autorização, webhook com token e idempotência,
  sandbox × produção por config. Aceite: testes contra servidor fake; roteiro manual no sandbox em `evidence.md`.
- [x] T2.3 ⛔ PR aberto; aguardar ok do Anderson para merge e publicação. Até lá o produto usa `bun link`. (Publicado: `payment-contracts` 0.6.0, `asaas-payment-provider` 0.2.1; o produto usa as versões do npm.)

## Fase 3 — Cobranças da reserva (M3)
> 🤖 Modelo: `sonnet`

- [x] T3.1 Credencial Asaas por empresa (`secret-envelope`) + tela de conexão com teste de credencial. **Sem
  `reservation_charges`/`reservation_refunds`**: o `payment-module` 0.4.1 já é dono de `payment.charges`,
  `payment.charge_refunds` e `payment.payment_webhook_events`; o produto liga pela `reference = reservation:<id>` e
  `tenantKey = <tenantId>` (decisão e motivo em `plan.md` D2, `code-standart.md` §2b). Tabela do produto:
  `company_payment_connections` (0053). Aceite: credencial nunca volta na API; BOLA; desligado por padrão. Teste:
  `apps/api/src/test/paymentConnection.test.ts`.
  Pendências de SDK (não fazer à mão no produto): (a) S3 `asaas-payment-provider`: `verifyCredentials()` (leitura sem
  efeito, ex. `GET /myAccount`); hoje o produto usa o `GET /payments/:id/refunds` do `refundCharge` com um id inexistente
  (401/403 recusada, 404 aceita); (b) S5 `payments-ui`: `ProviderConnectionForm` não tem campo de seleção nem mostra
  "testada em"/ambiente (a tela do produto desenha esses chips em volta) e o botão "Testar" só chama `onTest` com o que
  foi digitado (o produto salva antes de testar); (c) S4 `payment-module`: nenhum contrato para a credencial por empresa
  (o host decifra no `resolveProvider`), então a tabela de conexão fica no produto até um pacote de "conexão do provedor".
  Revisão de segurança (2026-12-03): o produto agora testa a chave digitada sem guardar (`POST .../test` com `{ apiKey }`) e
  limpa o campo depois de "Salvar" remontando o formulário (`key`). Pendência de SDK (S5 `payments-ui`): `ProviderConnectionForm`
  não deixa a página limpar os campos por si (hoje só por remontagem) e depois de um "Testar" sem salvar o segredo digitado
  segue no estado do formulário até Salvar/recarregar; pedir prop de limpeza (`clearOnSave`/ref) e `onTest` que diga se o valor
  foi guardado. (S3) `verifyCredentials()` removeria a dependência de o 404 do probe vir sem código de erro.
- [x] T3.2 Gerar cobrança (sinal ou total) ao criar a pré-reserva, por forma escolhida; boleto só acima do mínimo.
  Aceite: retry não cria 2ª cobrança (idempotência); cartão recusado mantém a pré-reserva. Teste: `reservationCharge.test.ts`.
  Decisões e pendências: (a) job `create_charge` na mesma transação da pré-reserva (fila do SDK: lease, backoff, 5 tentativas, `onExhausted` avisa a equipe);
  a recuperação de lease vencido e a trava entre instâncias são do worker do SDK `job-queue`, não do produto. (b) Boleto exige CPF/CNPJ e o produto não guarda o
  CPF (só hash): só sai quando o formulário do site manda o CPF na hora. Falha **transitória** da tentativa imediata do site (provedor fora, prazo de 8 s estourado)
  deixa um job que **não consegue** gerar o boleto, porque o retry do worker não tem o CPF: ele termina `failed` (`PAYMENT_CONFIG_INVALID`) na primeira tentativa e alerta a equipe.
  Boleto criado por painel/robô falha do mesmo jeito (`charge_failed`). No site, boleto sem cobrança mostra ao hóspede que o boleto estará na Minha conta/pedir de novo
  (nunca "preparando" para sempre). A T3.9 precisa pedir o CPF ao hóspede na hora de gerar o boleto (rota nova que recebe o CPF só em memória). (c) Cartão à vista (`CARD_LINK_MAX_INSTALLMENTS = 1`): falta regra por empresa de parcelas (T1.3-like) antes de parcelar.
  (d) Pré-reserva reaberta e convertida de novo reaproveita a cobrança `<reserva>:<finalidade>` já existente (falhada/vencida): a T3.3/T3.4 decide como gerar outra
  (ex.: sufixo de tentativa). (e) Aviso ao hóspede de cobrança criada tarde (depois do retry) e o pagamento na Área do hóspede e no robô são da T3.9;
  recusa de cartão (webhook) é da T3.3, que NÃO pode ligar `onChargeFailed` a liberar a pré-reserva. (f) Reprocesso manual do job falho: `queue.retry` do SDK, na tela da T3.8.
  Pendências de SDK: S5 `payments-ui`: locales `es` e `zh-CN` (o produto passa `messages` por idioma e usa pt-BR/en para número e data); S4 `payment-module`: nenhum.
- [x] T3.3 Webhook Asaas → fila → baixa: aprova cobrança, confirma reserva, cancela `expire_hold`, avisa. Pagamento
  tardio (D1). Aceite: webhook repetido confirma 1×; token errado → 401; sem token configurado → rota não sobe.
  **Obrigatório nesta task (achado da revisão da T3.2):** (1) quando a pré-reserva expira ou é cancelada, cancelar a cobrança pendente no provedor (`cancelCharge` do SDK,
  idempotente) para o hóspede não pagar um Pix/boleto/link de uma reserva que já não segura as datas; (2) caminho do **pagamento tardio (D1)**: pagamento aprovado depois
  da expiração (cobrança já cancelada ou ainda paga no provedor) não confirma sozinho: vai para a equipe decidir (reabrir se as datas seguem livres, senão estornar), com
  alerta e registro; teste: pagamento chega depois do `expire_hold` → reserva continua expirada, evento gravado, equipe avisada.
  Decisões e pendências (T3.3): (a) **Conflito resolvido a favor de `plan.md` D1** (instrução do Anderson): pagamento tardio com datas livres **volta a `confirmed`** (auditoria `origin: asaas`, aviso à equipe "reserva reaberta");
  com datas ocupadas (a constraint `reservations_no_overlap` decide, não uma checagem) a reserva **continua `expired`**, o pagamento fica registrado (`approved`) e a equipe é avisada para estornar ou combinar outra data; nunca estorno automático.
  A nota acima ("não confirma sozinho") vale só para o caso de datas ocupadas. (b) Rota própria no produto (`/v1/webhooks/payments/asaas/:companyId`) e não `createChargeRoutes` do SDK: a rota do SDK
  não tem como recusar com 404 a empresa sem token, traduz mal o erro de token (o `PaymentError` não vira 401 no roteador do produto) e não limita tentativas. Pendência de SDK (S4 `payment-module`): `createChargeRoutes` aceitar `tenantKeyOf` assíncrono que devolva `undefined` = 404, e mapear `PaymentError.statusCode`; hoje o produto só chama `ingestWebhook`.
  (c) Autenticação, idempotência pelo id do evento, fila e ganchos são do SDK; o produto escreveu só a baixa (`PaymentSettlementService`), o cancelamento (`cancel_charge`) e a rota. (d) O Asaas não assina nem carimba o aviso: sem janela de tempo para replay; a defesa é a idempotência pelo id do evento e o status só avançar.
  (e) Recusa de cartão fica `failed` e não libera a pré-reserva (sem gancho `onChargeFailed`). Estorno/contestação: só status + aviso à equipe; o fluxo é da T3.7. (f) Reabertura de `expired` não pega de volta o uso do cupom/oferta que o prazo liberou (`releaseCoupon`): se a reserva reaberta tinha cupom, a equipe confere; resolver em T3.4/T3.7 junto do saldo.
  (g) `guardOverlap` também devolve `ReservationDatesUnavailableError` depois de 3 deadlocks: nesse caso raríssimo a baixa responderia "datas ocupadas" por engano (a equipe confere). (h) Cobrança `deposit/full` apenas: `balance`/`security_deposit` (T3.4/T3.5) precisam estender `SETTLING_PURPOSES` e dizer o que confirmam.
  (i) Painel mostra o `webhookUrl` e o passo a passo em `docs/pagamentos-asaas-webhook.md`; a lista de avisos recebidos/falhos com "reprocessar" (`reprocessWebhookEvent`/`reprocessFailedWebhookEvents` do SDK) é da T3.8.
  **Revisão de segurança independente (2026-12-03), corrigida:** limite de IP consultado antes do trabalho; token gerado no servidor ("Gerar token", mostrado uma vez); a baixa só confirma depois de `GET /payments/{id}` no Asaas da empresa; recuperação com trava, espera crescente, teto de 10 tentativas e alerta único; rotas de avisos (`GET /v1/payments/webhook-events`, reprocessar um e em massa, `settings:manage`, auditadas). **Tela de avisos (lista com motivo, botão Reprocessar por aviso e em massa, resumo por item) é da T3.8**: os dados e as rotas já existem.
  **Pendências de SDK (o produto já está correto sem elas):** (1) S3 `asaas-payment-provider`: expor `getPayment` (hoje o produto faz o `GET /payments/{id}` com a chave da empresa em `asaasPaymentVerifier.ts`); (2) S4 `payment-module`: `reprocessFailedWebhookEvents`/`recoverPendingWebhookEvents` aceitarem teto de tentativas e espera por aviso, e um código tipado para "valor divergente" (hoje o produto lê o prefixo `valor divergente` de `lastError`); `StoredCharge` expor `providerPaymentId`; (3) S4: a rota de webhook do SDK com limite por IP consultado antes do trabalho.
  **Verificação antes da baixa (achado pós-revisão):** o módulo move a cobrança para `approved` ao aplicar o aviso, antes do gancho; a checagem no gancho deixava um aviso falso com a cobrança "paga" (hóspede sem Pix, pagamento real ignorado, `cancel_charge` pulando a cobrança). O produto agora verifica no Asaas ANTES de chamar o módulo (`verifiedWebhookProcessor.ts`, no job, no reprocesso manual e na recuperação); não confirmado = aviso `failed` com espera/teto do módulo, um alerta, cobrança intacta. Pendência de SDK (S4 `payment-module`): gancho `verifyBeforeApply` (ou `beforeChargeTransition`) chamado antes de `transitionCharge`, que recusa o aviso sem mudar a cobrança; com ele o `verifiedWebhookProcessor.ts` sai e a verificação deixa de depender de reler `findWebhookEvent`/`findChargeForEvent` por fora. Estorno, contestação e falha (`payment_refunded`/`payment_chargeback`/`payment_failed`) passam pela mesma verificação no produto; o gancho do SDK deve cobrir todo evento que muda o status da cobrança, não só o `approved`.
  **Decisão do dono (2026-12-03, `plan.md` D1-a):** `PAYMENT_CONFIRMED` (aprovado, não compensado) leva a reserva a `payment_confirming` ("Em confirmação", datas bloqueadas, sem expirar); só `PAYMENT_RECEIVED`/`RECEIVED_IN_CASH` verificado no Asaas confirma. Documentado em `docs/pagamentos-asaas-webhook.md`.
- [x] T3.4 (2026-12-03: vencimento em dias úteis pelo calendário da empresa; `remind_balance` gera a cobrança do saldo (Pix, ou link se o hóspede escolheu cartão: boleto exige CPF, que não guardamos) e manda `mail.guest.balance-due`; `charge_balance` no fim do dia do vencimento avisa "Saldo vencido" à equipe sem cancelar; saldo pago avisa "Saldo recebido" e não muda a reserva; estado `balance_due`) Saldo: job `charge_balance` no vencimento, `remind_balance` antes; saldo vencido vai para a equipe (não
  cancela). Aceite: dias úteis com feriado no meio.
- [x] T3.5 (2026-12-04: `modules/securityDeposit/`; regra por empresa em `bookingRules.securityDeposit` {mode none|required, valor, `cancellationDeadlineDays`, `guestRules`}; termo do produto com a política de cancelamento (faixas), identificação do titular, registro de entrada e saída e comunicações, versão = hash do texto, texto exato no bucket `tenants/<empresa>/security-deposit-terms/<sha256>.txt`; aceite em `security_deposit_acceptances` (migration 0055) com conta, nome/e-mail/telefone do momento, final do CPF, canal, IP, navegador, versão e hash; site exige o aceite antes da pré-reserva (400 `securityDepositTermVersion`), robô e painel deixam o termo para a Minha conta; cobrança própria `security_deposit` (job `create_security_deposit_charge`, chave `<reserva>:guarantee`) que não confirma a estadia; "Caução recebida" no sino; retenção parcial pelo estorno ou total por `POST /v1/payments/charges/:id/retention`, sempre com motivo de 10+ caracteres; dossiê de contestação para o Asaas (`POST /v1/reservations/:id/dispute-evidence/link`, só dono, A4 de 3 páginas). registro de entrada (com documento com foto conferido) e saída pela equipe, no histórico e no dossiê (`/v1/reservations/:id/stay-records`). Falta: aceite pelo robô (T3.9 parte 2), revisão do texto do termo por advogado) Caução. **Decisão do Anderson (2026-12-04, corrigida no mesmo dia):** a caução vale para a reserva **feita já dentro do prazo de cancelamento** (ex.: prazo de 7 dias e reserva para daqui a 3 dias), não para a reserva que "passa" do prazo. O risco: o hóspede paga no cartão, usa a estadia e depois cancela/contesta a compra no cartão, e a pousada só descobre depois. Por isso: (a) a caução aceita TODAS as formas de pagamento (Pix, cartão, boleto e balcão); (b) as regras da caução ficam escritas para o hóspede num **termo** que ele aceita antes da pré-reserva, com registro que prove o aceite (conta ou contato, data e hora, IP e navegador, canal, versão do termo e o texto exato aceito guardado no bucket privado); (c) a caução é uma cobrança própria (`security_deposit`), separada da estadia (não é receita: não entra em nota fiscal); (d) devolução pelo fluxo de estorno com duas pessoas (T3.7), e reter parte ou tudo exige motivo. O "prazo de cancelamento" depende das regras do Douglas (ainda pendentes): até lá é um número de dias antes da entrada configurável por empresa. Aceite: reserva dentro do prazo sem aceite do termo → 400; com aceite → registro do aceite + cobrança da caução; fora do prazo → nada muda; retenção sem motivo → 400. **Requisito do Anderson (2026-12-04):** o termo e o registro precisam servir de prova numa contestação no cartão (o banco tem de aceitar): política de cancelamento mostrada e aceita antes do pagamento, identificação de quem reservou e prova de uso da estadia.
- [x] T3.6 (2026-12-03: `POST /v1/payments/charges/desk` registra débito, dinheiro ou transferência como cobrança aprovada por uma pessoa (Pix/cartão/boleto → 400), confirma a pré-reserva pelo gancho do módulo e cancela a cobrança aberta do mesmo propósito; comprovante PDF/JPG/PNG até 8 MB em `POST /v1/payments/receipts` no bucket privado (`tenants/<empresa>/receipts/<uuid>`), aberto só por link assinado de 5 min; histórico `reservation.desk_payment`; tela pelo `DeskRecordForm` do `payments-ui`) Balcão: débito, dinheiro, transferência (comprovante no bucket). Aceite: Pix/cartão/boleto à mão → 400.
- [~] T3.7 (parcial, 2026-12-03: proposta pela equipe com valor e motivo, aprovação só do dono e por outra pessoa (o módulo recusa quem propôs: 403), envio ao Asaas, nova tentativa e conferência; cada passo no histórico da reserva (`reservation.refund_step`); tela pelo `RefundsSection` do `payments-ui` no detalhe da cobrança. Falta o valor sugerido pela regra de cancelamento (faixas de 60/30 dias, carta de crédito): as regras ainda não existem no produto) Estorno: cálculo pela regra de cancelamento → aprovação por pessoa autorizada → Asaas. Aceite: perfil sem
  permissão → 403; auditoria com antes/depois.
- [x] T3.8 (2026-12-04, parte 2: página Painel > Pagamentos com o resumo do dono (`GET /v1/payments/summary?from&to`, só dono: recebido por forma sem a caução e líquido de estornos, a receber = cobranças abertas + saldos ainda não cobrados, cauções em mãos, conversão das pré-reservas pagas do período, estornos e contestações), todas as cobranças pelo `ChargesTable` do `payments-ui` e os avisos do Asaas pelo `WebhookEventsPanel` (`GET /v1/payments/webhook-notices` por página no servidor, busca pelo id do aviso ou código da reserva, motivo em pt-BR, reprocessar um ou em massa); "Gerar a cobrança de novo" para a cobrança que não foi gerada (`POST /v1/reservations/:id/payment/retry`, auditado). Reenviar (e-mail `mail.guest.payment-pending`, 4 idiomas) e Exportar (CSV/XLSX, filtro ou página) ligados em 2026-12-04. Parte 1, 2026-12-03: seção "Pagamentos" no detalhe da reserva com o estado, o motivo em pt-BR, as cobranças do `payments-ui` e o cancelamento de cobrança em aberto, rotas `GET /v1/payments/charges[/:id]` e `POST /v1/payments/charges/:id/cancel`; faltam reenviar, reprocessar em massa e o painel do dono) Painel: pagamentos da reserva com status visível (inclui o motivo estável `failureReason` que `GET /v1/reservations/:id/payment` já devolve quando o job falhou, em pt-BR
  na tela; nunca o texto do provedor), reenviar cobrança, reprocessar em massa (§18). Painel
  do dono: recebido por forma, a receber, conversão. Aceite: e2e com seed conhecido.
- [x] T3.9 (2026-12-04, parte 2: o robô pergunta a forma de pagamento (Pix, cartão de crédito e, com antecedência, boleto; pedido do Anderson para mandar também o link do cartão) e, depois do código da pré-reserva paga, manda o texto "Para pagar por Pix…" e o código Pix copia e cola sozinho numa mensagem (ou o botão "Pagar com cartão" com o link), e, dentro do prazo de cancelamento, o texto da caução com o botão "Ler e aceitar" que leva à área do hóspede (textos editáveis `reservation_pay_pix`, `reservation_pay_card`, `reservation_security_deposit`, 4 idiomas); boleto que não saiu: a Minha conta pede o CPF de quem paga e gera o boleto na hora (`POST /v1/public/:slug/guests/me/reservations/:code/payment/boleto`, CPF nunca guardado, 5 por 10 min). Parte 1, 2026-12-03: "Pagamento" no cartão da reserva em Minha conta (`StayPayment`) mostra o sinal da pré-reserva ou o saldo da estadia confirmada, com Pix copia-e-cola/QR e link do cartão, e "Atualizar"; textos próprios do saldo nos 4 idiomas. Faltam: CPF do hóspede para gerar o boleto que não saiu, comprovante, atualização automática do `charge_pending` e o pagamento pelo robô) Área do hóspede e robô: pagar sinal/saldo (Pix copia-e-cola, link de cartão), comprovante. Também: pedir o CPF do hóspede para gerar o boleto que
  não saiu na pré-reserva (T3.2(b)); a tela de pagamento na Minha conta atualiza sozinha o `charge_pending` (o hóspede do site pode estar anônimo na pré-reserva,
  então o passo do site só aponta para a Minha conta). Aceite: e2e
  pré-reserva → Pix sandbox → confirmada.

## Fase 4 — Beds24 (M4)
> 🤖 Modelo: `sonnet` (T4.1 🧠 valida limites da API na conta de teste)

- [x] T4.1 🧠 (documentação e conta de teste em 03/12, ver `evidence.md`; webhook fica para o staging) Prova de conceito na conta de teste: token, rooms, calendário, preços, reservas, webhook. Registrar
  limites (taxa, atraso) e se Decolar aparece. Saída: notas em `evidence.md`.
- [x] T4.2 (2026-12-04, `evidence.md`; convite trocado no servidor, token selado, ligações no painel em Empresa → Portais) Porta `ChannelSyncPort` (SDK `scheduling-contracts`) + adaptador `beds24-channel-provider` (adatechnology-packages#106) + credencial por empresa + mapeamento recurso ↔ room no painel.
- [x] T4.5 Tradução pacote → diária, estadia mín./máx., sem entrada/sem saída, com divergências de preço (`modules/channels/`, sobre o `@adatechnology/channel-sync-module` 0.1.0).
- [x] T4.3 (2026-12-04; ao vivo na conta de teste: mudança na agenda chegou à Beds24 em 45 s) Push de disponibilidade e preço coalescido (`channel_push`). Aceite: mudança na agenda chega à Beds24 1×.
- [x] T4.4 (2026-12-04; webhook e reconciliação testados com porta falsa; ao vivo só a leitura) Reservas do portal: webhook + reconciliação a cada 10 min; entra pela constraint; conflito → alerta.
  Aceite: reserva duplicada do portal entra 1×; colisão gera alerta com as duas reservas.
- [x] T4.6 (2026-12-09) Acréscimo único nos preços enviados aos portais (gross-up: `preço / (1 − acréscimo)`, para a comissão não comer o preço do site) e tabela editável de comissões (Airbnb 16%, Booking 15%, Decolar 15%, Expedia vazia). `channel_connections.portal_markup_basis_points` / `portal_commissions` (migration 0072), `PUT /v1/channels/pricing`, bloco "Comissões dos portais" em Empresa → Portais. Aplicado em `channelInventory.ts` antes do SDK (o SDK segue só traduzindo estadia em diária).

## Fase 5 — Pós-venda (M5)
> 🤖 Modelo: `sonnet`

- [x] T5.1 Linhas Evolution por empresa (teste/produção), conexão por QR no painel, estado da linha visível. (2026-12-04: tela em WhatsApp → Conexão; servidor Evolution do staging no projeto do Railway. Pendência de SDK: `createInstance`/`logout`/dono da instância no `evolution-whatsapp-provider`, hoje no adaptador do produto, como no TransportAdA.)
- [x] T5.2 Marcos agendados por reserva (lembrete D-N, boas-vindas, despedida, avaliação, pesquisa, cupom de retorno) (2026-12-04: lembrete antes da entrada, boas-vindas, despedida, avaliação e cupom de retorno, configuráveis em WhatsApp → Pós-venda; saem pela linha Evolution conectada, com intervalo de 30 s por linha, link para não receber e status/Reenviar no painel. A pesquisa fica para a T5.3.)
  com textos no módulo de notificação; liga/desliga por marco. Aceite: reserva cancelada cancela os marcos; opt-out.
- [ ] T5.3 Pesquisa de satisfação com resultado no painel; histórico do hóspede (estadias, pagamentos, notas).

## Fase 6 — NFS-e (M6)
> 🤖 Modelo: `sonnet` (T6.1 ⛔ com os dados fiscais)

- [x] T6.1 ⛔ Conferir se o município do cliente é atendido pela NFS-e do Asaas; senão, `fiscal-provider`. (2026-12-04: o município do cliente piloto é conveniado ao Emissor Nacional desde 01/01/2026, planilha oficial de aderentes de 24/11/2026; o Asaas emite pelo Portal Nacional com `municipalServiceCode`. Decisão: Asaas.)
- [x] T6.2 Emissão por pagamento (automática/manual), cancelamento, PDF/XML no painel e na área do hóspede. (2026-12-04, testado com Asaas simulado; falta a nota real com os dados fiscais do cliente e a conta de produção. Pendências: pagamento no balcão não emite pela integração; lista sem busca e exportação; SDK sem porta de NFS-e, adaptador no produto.)

## Fase 7 — Site e catálogo (M7)
> 🤖 Modelo: `sonnet`

- [x] T7.1 Chat no site com o mesmo motor do robô (canal `site`), consultando a mesma agenda. (2026-12-04: site e Minha conta, conversas separadas por canal no painel; marca da empresa no widget espera a publicação do adatechnology-packages#111.)
- [ ] T7.2 Extras/restaurante com capacidade por dia/turno e pausa de venda.
- [ ] T7.3 Documentos do hóspede no bucket (link assinado) na área do hóspede.

## Fase 8 — Versão testável (M8)
> 🤖 Modelo: `sonnet` · ⛔ deploy

- [ ] T8.1 Staging com sandbox Asaas, Beds24 de teste e linha Evolution de teste.
- [ ] T8.2 E2E dos critérios do `spec.md` §7; auditoria §15 e `security.md`.

- [ ] Pendência de SDK (S5 `payments-ui`, rodada 15): (a) `.apy-button` usado como `<a>` perde a cor para o `a { color }` do app host (especificidade): o SDK deve fixar `color` com seletor que vença (ex.: `.apy-root .apy-button`) ou aceitar `--apy-link-color`; (b) documentar o par `--apy-surface`/`--apy-text` como obrigatório para esquemas escuros; (c) bloco "valor para copiar" somente leitura (quebra de linha, monoespaçado, Copiar) em `ProviderConnectionForm`/painel, hoje feito no produto (`ConnectionValue`). O produto já contorna os três pelo tema (`payment.css`) e por `ConnectionValue`.

- [ ] Pendência de SDK (rodada 16, nenhum módulo do catálogo tem stepper de andamento nem barra de progresso; só `resource-timeline-ui`, que é outra coisa): **stepper genérico** em `@adatechnology/*-ui` (ou módulo novo) com etapas numeradas, estado por etapa (feita, atual, futura, desvio com cor própria), barra de progresso, dica por etapa (hover, foco, toque), vertical no celular, `ol` com `aria-current="step"` e `progress` com `aria-valuetext`, tematizado por tokens. O produto tem hoje uma cópia por front (`apps/frontend-site/src/showcase/components/ReservationJourney.tsx` e `apps/frontend-panel/src/ui/ReservationJourney.tsx`, mesma máquina de etapas em `lib/reservationJourney.ts`); ao subir para o SDK, as duas viram configuração (etapas, textos, caminho). Também no SDK: tooltip largo do painel (popup no `dialog` aberto, dentro da viewport) no lugar do `Tooltip` com `isWide`.

## Prompt de execução

Pendente: dados do cliente do `spec.md` §5 (não bloqueiam a Fase 1).

```text
/oh-my-claudecode:autopilot Execute a spec specs/007-pacote-c/ no worktree reservada-wt/pacote-c (leia spec.md,
plan.md e tasks.md antes). Uma task por vez, na ordem. Modelos: Fase 1 → executor model=sonnet (T1.4 haiku) ·
Fases 2–7 → executor model=sonnet · T4.1 🧠 → opus · revisão final → code-reviewer model=sonnet.
Escalada: gate falhou 2x → sobe um nível e registra em evidence.md. Cada task fecha com bun run typecheck + testes +
commit isolado, evidência em evidence.md. Pare e pergunte antes de: deploy, merge/publicação no SDK, migration
destrutiva, gravar dados em staging/produção, e nas tasks ⛔.
```
