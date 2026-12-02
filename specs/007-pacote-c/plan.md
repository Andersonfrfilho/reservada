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
`confirmed` · **`expired`** · `refused` · `cancelled`. O progresso financeiro não vira estado da reserva: sai da soma
das cobranças (`paid_cents`, `balance_due_cents` derivados), para não multiplicar estados.

- `reservations_no_overlap` e o trigger de `reservation_resource_claims` passam a contar
  `status IN ('awaiting_payment', 'confirmed')`. Migration nova recria constraint e trigger; rollback escrito.
- **Prazo vencido nunca segura a data:** a transação que cria uma pré-reserva primeiro marca `expired` as
  pré-reservas vencidas que colidem com as mesmas unidades; o job de expiração (D3) é quem avisa a pessoa.
- Pagamento que chega depois de `expired`: unidade livre → volta para `confirmed`; ocupada → alerta à equipe com
  estorno sugerido (nunca automático).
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
