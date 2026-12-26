# Plano técnico — Spec 007 (Pacote C)

> Segue `code-standart.md` (§2b SDK primeiro, §18 fluxo crítico, §19 bucket), `security.md` e `feature-review.md`.
> Base: branch `feat/generic-product` (produto genérico, SDKs da casa, um serviço com `PROCESS_ROLE`).

## 1. Estado de partida (levantado em 2026-12-02)

| Área | Já existe | Falta |
|---|---|---|
| Agenda | `bookable_resources` + `reservation_resource_claims` com `EXCLUDE` (0023), `blocked_dates`, temporadas (`booking_seasons`), disponibilidade pública | Bloqueio só conta `confirmed`; sem pré-reserva com prazo; sem preço de feriado; sem grade unidades × dias |
| Pagamento | Lista de formas aceitas (exibição) e cupom (`coupon-module`) | Tudo: provedor, cobranças, webhook, saldo, caução, balcão, estorno |
| Portais | — | Tudo |
| Pós-venda | Lembrete e pedido de avaliação por e-mail (`mail/mailJobs.ts`), histórico parcial | Linhas Evolution, despedida, pesquisa, cupom de retorno, agendamento por marco |
| NFS-e | Upload do certificado A1 | Tudo |
| Jobs | Filas Postgres próprias por área (WhatsApp, marketing, notificação) | Timer genérico de reserva (expirar pré-reserva, cobrar saldo, marcos do pós-venda) |

SDK: `payment-contracts` já tem `ChargeProviderPort` (cobrança avulsa, Pix, link, estorno; `mercadopago-payment-provider`
é a referência). Não há provedor Asaas, nem módulo de channel manager. `evolution-whatsapp-provider` e
`fiscal-provider` existem.

## 2. Decisões de arquitetura (🧠, fechadas aqui)

### D1 — Estados da reserva
`pending` (pedido para a equipe: evento, sob consulta) · **`awaiting_payment`** (pré-reserva com `hold_expires_at`) ·
**`payment_confirming`** (pagamento aprovado, aguardando compensação; D1-a) · `confirmed` · **`expired`** · `refused` · `cancelled`. O progresso financeiro não vira estado da reserva: sai da soma
das cobranças (`paid_cents`, `balance_due_cents` derivados), para não multiplicar estados.

- `reservations_no_overlap` e o trigger de `reservation_resource_claims` passam a contar
  `status IN ('awaiting_payment', 'payment_confirming', 'confirmed')` (o terceiro entrou na migration 0054, D1-a). Migration nova recria constraint e trigger; rollback escrito.
- **Prazo vencido nunca segura a data:** a transação que cria uma pré-reserva primeiro marca `expired` as
  pré-reservas vencidas que colidem com as mesmas unidades; o job de expiração (D3) é quem avisa a pessoa.
- Pagamento que chega depois de `expired`: unidade livre → volta para `confirmed`; ocupada → alerta à equipe com
  estorno sugerido (nunca automático).
- **D1-a (2026-12-03, decisão do Anderson): aprovado não é compensado.** Novo estado **`payment_confirming`** ("Em confirmação"):
  `awaiting_payment` → `payment_confirming` quando o Asaas manda `PAYMENT_CONFIRMED` (verificado); → `confirmed` só quando chega
  `PAYMENT_RECEIVED`/`RECEIVED_IN_CASH` verificado (do Pix, direto de `awaiting_payment`). Bloqueia as datas como os outros dois
  (constraint de exclusão e trigger de claims contam os três; migration `0054`, VARCHAR + check, sem ENUM), não expira (o `expire_hold`
  é cancelado ao entrar e o job só expira `awaiting_payment`) e não é varrido pela expiração preguiçosa. Fora de ordem e repetido são
  seguros (RECEIVED antes de CONFIRMED confirma; CONFIRMED depois de confirmada não muda nada). Pagamento tardio (D1) vale igual:
  datas livres → volta como `payment_confirming`; ocupadas → continua `expired` + alerta, sem estorno automático. Estorno/contestação
  enquanto `payment_confirming`: a reserva não é cancelada sozinha (mesma regra da confirmada), a equipe recebe alerta específico e decide.
  A cobrança no módulo continua `approved` (o módulo funde os dois avisos); o produto acompanha a compensação pelo tipo do aviso guardado.
  Detalhes: `docs/pagamentos-asaas-webhook.md`.
  **Operação (2026-12-03, alinhado com o dono): `payment_confirming` é pago e vivo, vale como `confirmed` para a operação.** Uma constante só,
  `LIVE_RESERVATION_STATUSES` (`reservation.types.ts`), serve a lembrete e pedido de avaliação por e-mail, resumo diário de chegadas e saídas,
  valor estimado do painel, elegibilidade de pedido (hóspede hospedado), plantão do robô, "minha reserva" no WhatsApp (direções, acompanhantes),
  acompanhantes e remarcação pelo hóspede, busca/ficha de clientes, pedido de estadia no site e fichas técnicas. Ficam de fora, de propósito:
  o e-mail e o template WhatsApp "reserva confirmada" (dizem "confirmada"; o hóspede de `payment_confirming` recebe o e-mail próprio de
  "pagamento aprovado, aguardando compensação"), a transição `confirmed` em si, a resposta sugerida do painel (`REPLY_STATUS`) e os dados demo.
  O PAYMENT_RECEIVED fora de ordem confirma de `awaiting_payment`/`payment_confirming`/`expired`; o gancho do CONFIRMED que chega depois de um
  RECEIVED verificado da mesma cobrança confirma em vez de estacionar. Dinheiro compensado numa reserva encerrada (cancelada, recusada, pedido)
  avisa a equipe ("avaliar estorno"), nunca "já confirmada".
- `channel` ganha `ota` e a reserva ganha `external_source`/`external_reference` (único por tenant) para os portais.

### D2 — Pagamento: Asaas no SDK, cobrança da reserva no produto
- **SDK (PR em `adatechnology-packages`):** `@adatechnology/asaas-payment-provider` implementa `PaymentProviderPort` +
  `ChargeProviderPort`. O contrato ganha, de forma geral: `CHARGE_KIND.BOLETO`, `maxInstallments` no link,
  `payer.document` (CPF/CNPJ) e `payer.isForeign`, e `preAuthorize`/`captureCharge` opcionais (caução). Changeset +
  testes contra servidor fake; merge e publicação só com ok escrito do Anderson.
- **Produto:** tabela `reservation_charges` (id, tenant, reservation, purpose `deposit|full|balance|security_deposit`,
  kind `pix|payment_link|boleto|desk`, amount, status `pending|approved|failed|refunded|chargeback|cancelled`,
  provider, provider_charge_id, provider_payment_id, due_at, idempotency_key único, recorded_by, receipt_object_key)
  e `reservation_refunds` (proposta calculada → aprovada por pessoa → enviada; antes/depois na auditoria).
- Webhook `POST /v1/webhooks/payments/asaas`: token `asaas-access-token` comparado com `timingSafeEqual`, rawBody,
  fail-closed, idempotente pelo id do evento; grava e responde 200, processamento na fila.
- Credencial é da empresa (`secret-envelope`, como os tokens de WhatsApp): o dinheiro cai na conta dela.
- Balcão: só registro (débito, dinheiro, transferência com comprovante no bucket); Pix/cartão/boleto à mão → 400.

**Decisão da T3.1 (2026-12-03, `code-standart.md` §2b): o produto NÃO cria `reservation_charges` nem `reservation_refunds`.**
O `@adatechnology/payment-module` 0.4.1 (migration `0002_payment_charges`) já é dono de `payment.charges`,
`payment.charge_refunds` e `payment.payment_webhook_events`, com o que a tabela acima descreve (purpose livre, kind
`pix|payment_link|boleto`, balcão `debit|cash|transfer` com `recorded_by` e `receipt_object_key`, `idempotency_key` único por
`tenant_key`, estorno proposta → aprovada → enviada com os dois atores). Duplicar seria código à mão no lugar do SDK e duas
fontes de verdade para o dinheiro. Só o vínculo é do produto: `reference = reservation:<reservationId>` e
`tenantKey = <tenantId>` (BOLA: toda leitura do módulo é por `tenantKey`, e a rota do produto confere antes que a reserva
é da empresa do token). Mudanças que a T3.1 faz:
- `runPaymentMigrations` entra em `migrate.ts` (schema `payment`, diário próprio `payment_migrations`).
- Tabela do produto `company_payment_connections` (uma linha por empresa): chave de API e token do webhook do Asaas
  **cifrados** com o `secret-envelope` (mesma chave/AAD por empresa e campo do certificado A1; segredo do §5 já permitido
  como cifrado em `security.md`), ambiente derivado do prefixo da chave (`$aact_hmlg_` sandbox, `$aact_prod_` produção),
  resultado do último teste (`last_tested_at`, `last_test_status`). A API só devolve metadado: nunca a chave nem parte dela.
- Recurso **desligado por padrão**: sem linha em `company_payment_connections` nada muda (sem cobrança, sem webhook, sem
  tela nova para o hóspede); a T3.2 só gera cobrança com conexão testada e `isPrepaidBookingEnabled` ligado.
- `resolveProvider` do `createChargeModule` (a T3.2 cria o módulo) usa `PaymentConnectionService.loadProviderConfig`.
- Tela: `ProviderConnectionForm` do `payments-ui` (SDK) na página Empresa, aba Pagamento, só para o dono.
- Teste de credencial: o provedor 0.2.1 não tem `verifyCredentials`; o produto faz uma leitura sem efeito pelo próprio
  SDK (`refundCharge` de um id inexistente começa por `GET /payments/:id/refunds`): 401/403 → chave recusada, 404 → chave
  aceita. Pendência de SDK registrada em `tasks.md` (S3: `verifyCredentials`), sem HTTP à mão no produto.
- Revisão de segurança da T3.1 (2026-12-03): o teste aceita uma chave candidata (`{ apiKey }`) que não é guardada; só "Salvar"
  persiste. O limitador de 10 testes/min é **por processo** (memória): se a API passar de uma réplica, precisa de limite
  global (Redis ou tabela) antes disso, senão o teto real vira 10 × réplicas.

### D3 — Timers da reserva: tabela `reservation_jobs`
Um job por efeito (`expire_hold`, `charge_balance`, `remind_balance`, `post_sale:<marco>`, `issue_invoice`,
`channel_push`), com `run_at`, `idempotency_key` único, `attempts`, `lease_until`, `last_error`; worker com
`FOR UPDATE SKIP LOCKED`, backoff e alerta ao esgotar. Criado na mesma transação que muda a reserva; cancelar a
reserva cancela os pendentes. Fica no produto (`modules/shared/jobs`) atrás de uma porta; **candidato a SDK** quando
outro produto precisar (registrar em `specs/003` lacunas).

### D4 — Portais: porta `ChannelManager` + adaptador Beds24
```ts
type ChannelManager = {
  pushAvailability(params): Promise<void>   // unidades × dias livres/ocupados
  pushRates(params): Promise<void>          // preço por dia (temporada/feriado)
  parseBookingWebhook(params): Promise<ChannelBookingEvent>
  listBookingsSince(params): Promise<ChannelBookingEvent[]>  // reconciliação a cada 10 min
}
```
- Beds24 V2: refresh token da empresa guardado cifrado; token de acesso renovado antes de vencer.
- Mapeamento recurso do Reservada ↔ room da Beds24 no painel.
- Reserva do portal entra como `confirmed`, `channel = 'ota'`, pela **mesma constraint**; colisão (23P01) vira alerta
  "conflito de datas" com as duas reservas, nunca descarte silencioso.
- Toda mudança na agenda enfileira `channel_push` (coalescido por recurso, 1 por minuto).
- Fica no produto até existir um segundo channel manager; porta já pensada para o Channex.

Decisões da implementação (T4.2–T4.4, 2026-12-04):
- **Sinal por trigger, não por chamada no código.** Quem muda disponibilidade ou preço (site, robô, painel, expiração, pagamento, importação) passa por muitos caminhos; um trigger em `reservations`, `blocked_dates`, `booking_seasons`,
  `staff_days_off`, `package_resources`, `tenant_holidays` e `channel_room_links` grava uma linha em `channel_push_signals` (só insere, nunca atualiza: ninguém espera ninguém) quando a empresa tem conexão. O preço/regra do pacote
  mora no schema do `catalog-module`, sem trigger nosso: `PackagesService.onChanged` grava o mesmo sinal. O laço do worker (15 s) apaga os sinais e agenda **um** `channel_push` por empresa e minuto
  (`channel_push:<empresa>:<balde de 60 s>`, roda no fim do balde); o job refaz tudo de hoje a +365 dias e manda **uma** chamada com todos os quartos. Latência medida: 45 s.
- **Cota:** erro temporário volta para a fila (backoff dela); `ChannelSyncRateLimitedError` agenda um job novo na hora que o provider mandou (`retryAfterSeconds`); recusa permanente marca a conexão `error`, avisa no sino (1×/dia) e para o job.
- **Rede de segurança:** envio completo a cada 6 h e leitura a cada 10 min, por *lease* em `channel_connections` (`next_full_push_at`, `next_pull_at` avançam ao reservar o trabalho: uma instância executa, queda é refeita no vencimento).
- **Reserva do portal:** quarto ↔ unidade é **um para um** (`channel_room_links`: único por empresa+pacote e por empresa+quarto); quarto sem ligação não cria reserva e avisa. Entra como `confirmed`, `channel = 'ota'`, `external_source = 'beds24'`,
  pela mesma tabela e pela mesma constraint de datas (sem `preparePackageBooking`: o portal já validou as regras dele). Hóspede = "Reserva <portal>", sem telefone nem e-mail (a Beds24 não manda dado pessoal); crianças entram
  somadas nas pessoas (sem idade inventada). **Colisão** (23P01): a reserva do portal fica `pending` (não segura data) com a nota "Conflito de datas com <código>", e o sino leva os dois códigos; nunca descarte silencioso.
  Cancelamento no portal cancela por `setStatusBySystem` (origem `channel`); cancelada aqui pela equipe não reabre sozinha. Bloqueio da Beds24 e pedido pendente são ignorados com motivo explícito.
- **Webhook** `POST /v1/channels/beds24/webhook?company=<id>`: público, a empresa vem do endereço, o segredo (cabeçalho `x-beds24-webhook-secret` ou `?secret=`) é da empresa e é conferido pelo provider em tempo constante, que relê a reserva na API;
  404 para empresa sem conexão, 401 para segredo errado/ausente (limite apertado por IP), mesmo `ChannelBookingApplier` da reconciliação (idempotente).
- **Convite:** `GET /authentication/setup` (convite de 24 h → refresh token) é a única chamada HTTP no produto (o provider não tem função para ela); lacuna do SDK registrada na lista abaixo.
- **No SDK:** `planBookingSync` e `nextPushWindow` vêm do `@adatechnology/channel-sync-module` 0.2.0 (adatechnology-packages#109); o Reservada não mantém cópia.

Várias propriedades por empresa (2026-12-26, migration 0080):
- **Modelo:** uma linha de `channel_connections` por (empresa, propriedade), com `id` próprio; `channel_room_links.connection_id` (some junto com a conexão). Uma unidade continua em um quarto só. Quem fica em qual propriedade é dado do painel.
- **Conta e segredo:** cada conexão guarda a própria cópia selada do refresh token, em vez de uma tabela de contas: uma propriedade pode estar em outra conta, renovar ou desconectar uma não mexe nas outras, e não há registro
  compartilhado para apagar. Para não gerar um convite por propriedade, `fromConnectionId` abre o acesso já guardado e o sela de novo para a nova. Custo aceito: acesso revogado na Beds24 é renovado propriedade por propriedade. AAD = empresa + conexão; na linha migrada
  (`id = tenant_id`) continua sendo só a empresa, por isso nada precisou ser selado de novo.
- **Webhook:** mesmo endereço (`?company=`), um segredo por conexão. O segredo que confere identifica a conexão; o `propertyId` do corpo não decide nada. Sem conexão = 404, nenhum confere = 401.
- **Roteamento:** conexão + quarto. O envio da Beds24 manda só o `roomId`, sinal de que o número é global nela, mas o código não depende disso.
- **Isolamento:** job, lease, erro e aviso por conexão; chamadas do painel a várias propriedades usam `allSettled` e devolvem `failures` (só erro quando todas falham).
- **Rollback:** voltar o código antigo exige desfazer a 0080 (SQL no cabeçalho do arquivo, exercitado por `channelPropertiesMigration.test.ts`), só com no máximo uma propriedade por empresa; antes, desconectar as extras no painel. Linha com `id` diferente do `tenant_id` precisa ser conectada de novo.

### D5 — Pós-venda pelas linhas Evolution
`evolution-whatsapp-provider` com 2 instâncias (teste/produção) por empresa, conexão por QR no painel. Envio só para
reserva ativa, intervalo mínimo entre envios, opt-out por palavra ("SAIR") gravado no contato. Textos editáveis no
módulo de notificação (`notification-module`, mesmo padrão do e-mail).

### D6 — NFS-e pelo Asaas
`POST /invoices` do Asaas ligado ao pagamento (`payment`), com código de serviço e alíquota da empresa. Gatilho por
configuração (ao confirmar o pagamento ou manual). Se o município não for atendido pelo Asaas, cai para
`fiscal-provider` (NFS-e Nacional) — decisão na T6.1 com os dados fiscais.

## 3. Ordem (roteiro)

| Marco | Conteúdo | Depende de | Estimativa |
|---|---|---|---|
| M1 | Pré-reserva com prazo, timers, preço de feriado, grade da agenda | — | 40 h |
| M2 | Asaas no SDK (provedor + contrato) | chave sandbox | 25 h |
| M3 | Cobranças da reserva: sinal/saldo/caução/balcão/estorno, webhook, área do hóspede, painel do dono | M1, M2 | 60 h |
| M4 | Beds24 | M1, conta Beds24 | 35 h |
| M5 | Pós-venda Evolution | M1, linha de teste | 30 h |
| M6 | NFS-e | M3, dados fiscais | 15 h |
| M7 | Chat no site, capacidade de extras, documentos do hóspede | M1 | 30 h |
| M8 | Staging, e2e da versão testável, auditoria §15 | tudo | 20 h |

Total ≈ 255 h em 8 semanas: só cabe com M2/M4/M5 em paralelo a M3 (agentes separados, worktrees separados).

## 4. O que vai para o SDK × o que fica no produto (mapa de 2026-12-02)

Regra: o que outro produto (comandada, transportada, quickcart, ada-technology) usaria vai para
`adatechnology-packages` por PR (branch + changeset + testes); o Reservada só configura. Merge e publicação só com
ok escrito do Anderson, **um PR por vez** (`feature-review.md` §7).

### SDK — novo ou evolução

| # | Pacote | Novo/evolução | O que entra | Quem mais usa |
|---|---|---|---|---|
| S1 | `job-queue-contracts` + `job-queue` (adaptador Postgres) | novo | Timer durável por referência: `schedule({ kind, runAt, reference, idempotencyKey })`, `cancelByReference`, worker `SKIP LOCKED` + lease, backoff, limite, gancho `onExhausted`, consulta de status e reprocesso | comandada (pedido), transportada (prazos), notification-module pode migrar a fila dele |
| S2 | `payment-contracts` | evolução | `CHARGE_KIND.BOLETO`, `maxInstallments`, `payer.document`, `payer.isForeign`, `preAuthorize?`/`captureCharge?` | todos os provedores |
| S3 | `asaas-payment-provider` | novo | Pix, link de cartão parcelado, boleto, estorno, pré-autorização, webhook com token | qualquer produto que cobre no Brasil |
| S4 | `payment-module` — cobranças avulsas | evolução | Tabela de cobranças por referência do host, webhook idempotente com baixa, registro manual (balcão), estorno com aprovação (proposta → aprovada → enviada), eventos `onChargeApproved/Failed/Refunded`, credencial por empresa | comandada (pedido pelo WhatsApp), quickcart |
| S5 | `payments-ui` | novo | Lista de cobranças com status, reenviar, reprocessar em massa, aprovar estorno, conectar a conta do provedor; componente do pagador (Pix copia-e-cola + QR, link) | idem |
| S6 | `channel-manager-contracts` + `beds24-channel-provider` | novo | Porta de portais: disponibilidade, preço, reservas (webhook + listagem desde), mapeamento de quartos; Channex depois como 2º adaptador | qualquer produto de hospedagem |
| S7 | `holidays` | novo | Feriados nacionais (fixos e móveis) + municipais injetados, dias úteis, emendas | transportada (prazos), reservada (preço, vencimento do saldo) |
| S8 | `evolution-whatsapp-provider` + `whatsapp-lines-ui` | evolução + novo | Gestão de instância (criar, QR, estado, reconectar) e tela "linhas do WhatsApp" | transportada |
| S9 | `notification-module` — jornadas | evolução | Mensagens por marco relativo a uma data (D-3 da entrada, D+1 da saída), cancelamento por referência, limite de envio por linha, opt-out por palavra | transportada, comandada |
| S10 | `survey` (contracts/module/ui) | novo | Pesquisa de satisfação por link com token, nota + comentário, resultados | todos |
| S11 | Porta de NFS-e (`fiscal-provider`) | evolução | `ServiceInvoiceIssuerPort` (emitir, cancelar, consultar) com adaptador NFS-e Nacional (já existe) e adaptador Asaas | comandada, quickcart |
| S12 | `resource-timeline-ui` | novo | Grade recursos × dias com faixas (status, cor, tooltip), mês/semana, lista no celular | transportada (veículos), comandada (mesas) |
| S13 | `catalog-module` — capacidade por dia | evolução | Vagas por dia/turno e pausa de venda por produto | comandada (turnos) |

Já existe e só se usa: `web-chat-widget` (chat no site), `object-storage-provider` (documentos), `coupon-module`,
`secret-envelope` (credenciais), `notification-module` (modelos e envio).

### Produto — fica no Reservada

- Estados da reserva, pré-reserva e constraint de exclusão (T1.1, feito).
- Cotação de hospedagem (`quoteStay`): pacote, temporada, feriado, perfil, cupom.
- Política de sinal, saldo, caução e faixas de cancelamento por empresa; o que cobrar e quando (usa S1 e S4).
- Casar reserva do portal com a agenda e alertar conflito (usa S6).
- Quais marcos de pós-venda existem e os textos padrão (usa S9, S10).
- Regra de quando emitir a nota (usa S11); painel do dono.

### Impacto no prazo

Cerca de +45 h (contratos, READMEs, changesets e PRs) e uma fila de 13 PRs, um por vez, que dependem do seu ok.
Ordem dos PRs pelo caminho crítico: S1 → S7 → S2+S3 → S4 → S5 → S6 → S12 → S9 → S8 → S10 → S11 → S13.

## 5. Decisões de produto de 2026-12-02 (Anderson)

Tomadas seguindo a prática das grandes plataformas (Booking, Airbnb, Decolar, gateways de pagamento):

| # | Decisão | Onde entra |
|---|---|---|
| P1 | **Oferta automática entra na cotação.** O preço mostrado é o preço pago, com o desconto à vista ("de → por"); a pré-reserva grava qual oferta usou; somar com cupom digitado é regra de cada oferta. | Task nova antes da T3.2 |
| P2 | **A forma de pagamento é escolhida por quem paga, no link do Asaas**, entre as formas que a regra permite (boleto só com entrada a N+ dias). Robô e site mandam o link; só o painel (balcão) tem seletor. | T3.2, T3.9 |
| P3 | **Regra de feriado só aumenta o preço** (piso 0%). Desconto por data é oferta, não regra de feriado. | Ajuste do schema da T1.4 |
| P4 | **Reserva confirmada tem preço congelado.** Mudar data, pacote ou grupo mostra o preço novo e a diferença e só grava com confirmação da equipe; a diferença vira cobrança complementar ou estorno. Antes de confirmar, recalcula livremente. | T3.4, T3.7 |
| P5 | **A equipe converte um pedido de ORÇAMENTO (`requestType 'quote'`, pendente) em pré-reserva paga com o preço negociado digitado por ela** (`convertToHold` com `totalCents`). Quem converte está sobrepondo a regra de propósito: capacidade e noites mínimas do pedido podem ser violadas **quando há `totalCents` explícito**; a disponibilidade de data continua garantida pela constraint do banco. Preço de lista = `totalCents`, sem oferta nem cupom automáticos, condições de pagamento calculadas pelas regras da empresa. Botão no painel ("Gerar pré-reserva paga", valor obrigatório no campo de dinheiro da casa), só com `isPrepaidBookingEnabled`; trilha de auditoria com antes/depois e ator. | T1.11 |
| P6 | **O aviso de WhatsApp "pré-reserva expirada" segue o idioma do contato**, mesma origem do e-mail (`locale` da reserva; português se desconhecido): pt-BR, en, es, zh-CN, no texto editável e no modelo da Meta. | T1.12 |
| P7 | **O modelo da Meta `reserva_prereserva_expirada` é submetido pelo dono.** O repositório traz o guia (`docs/whatsapp/templates/reserva_prereserva_expirada.md`: categoria, idiomas, variáveis, exemplos fictícios, passo a passo); o sistema não chama a API da Meta. | T1.13 |
