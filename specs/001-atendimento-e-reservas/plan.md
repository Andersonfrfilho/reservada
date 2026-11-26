# Plano técnico — Spec 001

> Segue `code-standart.md`, `security.md` e `railway-projects.md`. Decisões marcadas 🧠 são da Fase 0 e podem
> mudar este plano.

## 1. Arquitetura

```
WhatsApp ──► Meta Cloud API ──► api-reservations (Bun.serve)
                                  │  POST /v1/webhooks/whatsapp  (HMAC, rawBody, 200 imediato)
                                  ▼
                               Redis/BullMQ ──► worker-conversations
                                  │                 │ motor de conversa (máquina de estados)
                                  │                 │ IA só para pergunta fora do roteiro (base de conhecimento)
                                  │                 ▼
                                  │            Meta Cloud API (envio)
                                  ▼
                               PostgreSQL (Drizzle)
                                  ▲
frontend-panel (React + Vite) ────┘  agenda, reservas, conversas, assumir atendimento (WebSocket)
cron-holds ─► expira pré-reservas vencidas, cobra/lembra saldo + caução, avisa saldo vencido e dispara lembretes agendados
provedor de pagamento (Pix, cartão, boleto) ─► POST /v1/webhooks/payments
```

Monorepo Bun:

```
apps/
  api-reservations/
  worker-conversations/
  cron-holds/
  frontend-panel/
packages/            # só se algo for partilhado com o comandada (T0.1)
envs/  docker-compose.yml  Makefile
```

## 2. Módulos da API

| Módulo | Responsabilidade |
|---|---|
| `Tenants` | Estabelecimento, horário de atendimento, configurações (prazo do hold, % do sinal) |
| `Units` | Unidades reserváveis por período (casa, chalé, espaço de evento), capacidade, tipo |
| `Products` | Catálogo de serviços com capacidade diária (turnos do restaurante, extras), preço, pausa de venda |
| `Packages` | Pacotes de preço fixo por faixa de dia, janela de horário, capacidade, unidades que ocupa, % de sinal e caução (cada pacote tem a sua janela e as unidades que ocupa); temporada e feriado em `package_prices` |
| `Availability` | Consulta de livre/ocupado considerando **todas** as unidades do pacote; cálculo de preço |
| `Reservations` | Hold, confirmação, cancelamento, bloqueio manual; regras de cancelamento |
| `Payments` | Sinal, saldo + caução, devolução de caução, estorno e carta de crédito; cobrança por forma (Pix, cartão, boleto) no provedor; registro manual de balcão (débito, dinheiro, transferência) |
| `Holidays` | Feriados nacionais carregados, municipais cadastrados, sugestão de feriado prolongado |
| `Reminders` | Lembretes por template, ligados e desligados por tenant |
| `Conversations` | Contatos, conversas, mensagens, estado do fluxo, handoff |
| `KnowledgeBase` | FAQ e regras usadas pela IA |
| `Auth` / `Staff` | Usuários, convite, desativação; RBAC por perfil fixo (`owner`, `manager`, `front_desk`, `finance`) e matriz de permissões em código |
| `Audit` | Trilha de ações sensíveis |

## 3. Modelo de dados (núcleo)

Identificadores em inglês; VARCHAR no lugar de ENUM; UUID v7 nas PKs.

| Tabela | Campos principais |
|---|---|
| `tenants` | id, name, timezone, business_hours (jsonb), settings (jsonb) |
| `units` | id, tenant_id, kind (`lodging`/`event_space`/`restaurant_table`), name, capacity, is_active |
| `packages` | id, tenant_id, name, kind, weekday_mask, start_time, end_time, nights, min_guests, max_guests, price_cents, deposit_pct, security_deposit_cents, is_quote_only |
| `package_units` | package_id, unit_id — as unidades que o pacote ocupa |
| `package_prices` | package_id, valid_from, valid_until, weekday_mask, price_cents — só para temporada, feriado ou preço por dia |
| `holidays` | tenant_id, date, name — feriados móveis e datas especiais; usado no preço e no cálculo de dias úteis (vencimento do saldo) |
| `reservations` | id, tenant_id, contact_id, status (`hold`/`deposit_paid`/`confirmed`/`completed`/`cancelled`/`expired`/`blocked`), stay (`tstzrange`), total_cents, deposit_cents, hold_expires_at, channel (`whatsapp`/`site`/`phone`/`instagram`/`desk`), created_by_staff_id, package_id, guests, balance_due_on, security_deposit_cents, contract_signed_at, date_changed_at |
| `reservation_units` | reservation_id, unit_id, stay (`tstzrange`), status — **com a constraint de exclusão** |
| `payments` | id, reservation_id, amount_cents, method (`pix`/`credit_card`/`boleto`/`debit_card`/`cash`/`transfer`), installments, status (`pending`/`paid`/`failed`/`refunded`/`chargeback`), due_at, provider_reference, idempotency_key, recorded_by_staff_id, confirmed_at, purpose (`deposit`/`full`/`balance`/`security_deposit`/`security_refund`/`refund`) |
| `credit_notes` | id, reservation_id, amount_cents, valid_until (validade configurável), used_at — carta de crédito do cancelamento na faixa que a política da empresa define |
| `inspections` | id, reservation_id, kind (`check_in`/`check_out`), result, notes, photo_keys, security_refund_cents, staff_id |
| `service_products` | id, tenant_id, category (`restaurant`/`extra`), name, price_cents, price_unit (`person`/`stay`/`night`), daily_capacity, open_weekdays, is_paused |
| `service_bookings` | id, product_id, reservation_id (opcional), date, quantity — capacidade garantida por linha de contador por (product_id, date) com `SELECT … FOR UPDATE` |
| `staff` | id, tenant_id, name, contact, role, status (`invited`/`active`/`inactive`), invite_expires_at, last_access_at |
| `reminder_settings` | tenant_id, kind, channel (`whatsapp`/`email`), is_enabled |
| `contacts` | id, tenant_id, phone (E.164, sem cifra — `security.md` §5), name; único por (tenant_id, phone) |
| `conversations` | id, contact_id, state, outcome, assigned_staff_id, collected_data (jsonb) |
| `messages` | id, conversation_id, direction, meta_message_id (idempotência), body, created_at |
| `audit_events` | id, actor_id, action, target, ip, created_at |

A janela de cada reserva vem do pacote (início e fim definidos pela empresa), por exemplo `[sex 10h, dom 18h)`.

### Overbooking impossível no banco

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE reservation_units ADD CONSTRAINT reservation_units_no_overlap
  EXCLUDE USING gist (unit_id WITH =, stay WITH &&)
  WHERE (status IN ('hold', 'deposit_paid', 'confirmed', 'blocked'));
```

- **Fonte única de status e período:** `reservation_units` guarda `status` e `stay`; um trigger propaga a mudança de
  `reservations.status` para as linhas filhas, e um teste garante a propagação. Sem isso a garantia fura em silêncio.
- **Drizzle não expressa `tstzrange` nem `EXCLUDE`:** `customType` para o range e migration SQL escrita à mão
  (com `btree_gist`). SQLSTATE `23P01` → `UnitUnavailableError` (409, `UNIT_UNAVAILABLE`).
- **Expiração sem atraso:** a transação que cria um hold primeiro marca `expired` os holds vencidos das mesmas
  unidades; um job BullMQ com delay em `hold_expires_at` expira e avisa; o `cron-holds` é só rede de segurança.
- **Janela por tipo** (fechada no ADR da T0.2): hospedagem `[entrada D, saída D+n)` com os horários da empresa; evento com janela de montagem e
  devolução própria (Q12); restaurante e extras **fora** desta constraint — são capacidade por dia/turno em
  `service_bookings`.
- **Hold por forma de pagamento:** Pix e cartão 2 h; boleto até `due_at` + prazo de compensação (T0.3).
- Saída e entrada no mesmo dia não colidem; tudo no fuso do tenant.

## 4. Motor de conversa

- Máquina de estados declarativa por caminho (hospedagem, eventos, restaurante), com botões/listas da Meta.
- Estado em `conversations.state`; cada mensagem é um job idempotente (unique em `meta_message_id`).
- **Uma mensagem por vez por conversa:** o job trava a conversa (`SELECT … FOR UPDATE` ou advisory lock) antes de
  ler o estado; mensagens rápidas ou fora de ordem não corrompem o fluxo.
- **Efeito externo idempotente:** cada envio à Meta e cada cobrança Pix têm chave de idempotência gravada antes da
  chamada; retry do BullMQ não duplica mensagem nem cobrança.
- IA (modelo barato, ex. Haiku) **só** para: classificar intenção em texto livre e responder pergunta fora do
  roteiro com base em `KnowledgeBase`. Preço, data e disponibilidade sempre vêm do banco, nunca da IA.
- Janela de 24 h da Meta: mensagem depois dela só por template aprovado (lembrete de hold, confirmação).

## 5. Pagamento (🧠 T0.3)

- **Provedor único** com Pix dinâmico, cartão com parcelamento (link/checkout hospedado) e boleto, todos com webhook:
  Asaas, Mercado Pago ou Pagar.me (Q6). Checkout hospedado deixa o sistema fora do escopo PCI: o número do cartão
  nunca passa pela nossa API nem pelo painel.
- Conta no CNPJ da empresa; taxa do provedor é da empresa (ou repassada, Q6).
- Status do provedor mapeados para `payments.status`, incluindo `chargeback` em cartão (vira tarefa para o Financeiro).
- **Balcão** (débito, dinheiro, transferência) é só registro manual com auditoria; nenhuma integração com maquininha
  na fase 1.
- **Fallback:** confirmação manual de Pix no painel continua disponível se o provedor ficar fora.

## 6. Reuso do comandada (🧠 T0.1)

O `comandada` já tem webhook Meta, handoff para atendente, pagamento pelo WhatsApp e painel. Mas mistura n8n
com API própria e usa uWebSockets.js (proibido em app Bun pelo `code-standart.md` §2). A T0.1 decide, peça por
peça: copiar, extrair para `packages/` ou reescrever. Hipótese: extrair o cliente da Meta Cloud API e a validação
de assinatura para um pacote; reescrever o motor de conversa como máquina de estados no worker (sem n8n).

## 7. Segurança

- Webhooks: HMAC sobre `rawBody`; sem segredo → rota não sobe. A assinatura da Meta não traz timestamp: replay é
  barrado pelo unique em `meta_message_id`. Webhook do provedor Pix usa a janela/nonce que o provedor oferecer.
- Logger com redação central; telefone só mascarado (`****3897`); corpo de mensagem nunca em log.
- RBAC por objeto: toda consulta filtra por `tenant_id` do token.
- Rate limit no webhook, no login e em tudo que chama Meta ou IA.
- Painel: access token ≤ 15 min, refresh em cookie `HttpOnly`; entrada por código de uso único (WhatsApp ou e-mail),
  com limite de tentativas e bloqueio auditado (T0.5).
- Permissão checada na API por rota e por objeto; esconder botão na UI não é controle de acesso.
- Estorno, mudança de preço, convite e desativação de usuário gravam `audit_events`.

## 8. Implantação

- Railway, workspace AdA Technology, projeto `reservada`, ambientes `staging` e `production`, bancos `Postgres`
  e `Redis` com nome padrão.
- Número WhatsApp de teste da Meta em staging; número do cliente só em produção (Q7).
- Templates (confirmação, lembrete de hold, expiração, retorno do atendente) são aprovados **na WABA do cliente**,
  não no número de teste. Isso exige a conta Meta Business do cliente verificada (CNPJ) — T0.4, cedo: leva dias.

## 9. Custos recorrentes a repassar no orçamento

| Item | Ordem de grandeza | Observação |
|---|---|---|
| Railway (api, worker, cron, front, Postgres, Redis) | conferir no painel após staging | Por ambiente |
| Meta — conversas | Conversa de serviço iniciada pelo cliente é gratuita; template de utilidade/marketing é cobrado | Lembretes e confirmações fora da janela custam |
| IA | Baixo se usada só fora do roteiro | Depende de Q9 |
| Provedor de pagamento | Pix ~1%, cartão ~3–5% + antecipação, boleto tarifa fixa | Pago pela empresa ou repassado (Q6) |
| Código de login por WhatsApp | Template de autenticação cobrado por envio | Alternativa sem custo: e-mail |
