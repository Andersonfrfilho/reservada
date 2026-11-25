# Plano técnico — Spec 002 (Pacote A)

## 1. Arquitetura

```
WhatsApp ─► Meta Cloud API ─► api (Bun.serve)  POST /v1/webhooks/whatsapp (HMAC no corpo cru)
                                 │ grava inbound_messages (unique wa_message_id) e responde 200
                                 ▼
                          InboundProcessor (no mesmo processo)
                                 │ advisory lock por conversa · retry com backoff · varredura a cada 15 s
                                 ▼
                          ConversationEngine (máquina de estados) ─► MessageSender
                                                                      ├ MetaCloudMessageSender (prod/staging)
                                                                      └ RecordingMessageSender (dev: só grava)
                                 ▲
frontend-panel (React + Vite) ───┤  /painel   — equipe (JWT 15 min + refresh em cookie HttpOnly), SSE de conversas
frontend-site  (React + Vite) ───┘  /reservas — formulário, área do hóspede, aviso de inauguração (+ /aviso.js)
PostgreSQL (Drizzle)
```

Um serviço só no Railway (api servindo os dois fronts estáticos) + Postgres. Sem Redis nesta fase: a fila é a própria
tabela `inbound_messages` (gravada antes de processar, `processed_at` nulo = pendente), o que cumpre "não perder
mensagem" com um serviço a menos para pagar e operar.

## 2. Decisão de reuso do comandada (T0.1 da spec 001, recorte do Pacote A)

| Peça | Decisão | Motivo |
|---|---|---|
| Cliente da Meta (envio de texto, botões, lista, template) | `@adatechnology/meta-whatsapp-provider` (npm) | Pacote pequeno, tipado, já usado em produção no comandada |
| Validação de assinatura do webhook | Reescrita (15 linhas, `timingSafeEqual`) | O `meta-whatsapp-module` traz fluxo, sessões e schema próprios que não cabem aqui |
| Motor de conversa | Reescrito como máquina de estados em código + textos no banco | O do comandada é n8n/grafo de fluxo; o Pacote A pede menu editável, não editor de fluxo |
| Painel | Reescrito, mesma linguagem visual do `docs/preview` | Domínio diferente (reservas, cardápio, pacotes) |

## 3. Monorepo

```
apps/api            Bun.serve, Drizzle, zod, jose — módulos em src/modules/<Modulo>/
apps/frontend-panel React 19 + Vite, react-router
apps/frontend-site  React 19 + Vite (formulário, área do hóspede) + aviso.js
envs/ docker-compose.yml Makefile
```

Módulos da API: `Tenants` (configurações, horário, redes, aviso), `Staff` (usuários, login, refresh), `Audit`,
`Conversations` (contatos, conversas, mensagens, assumir/devolver, simulador), `Bot` (textos, opções do menu, FAQ,
motor), `Menu` (cardápio, pedidos antecipados), `Packages`, `Reservations`, `Guests` (área do hóspede),
`Webhooks` (Meta).

## 4. Modelo de dados

| Tabela | Campos principais |
|---|---|
| `tenants` | id, slug, name, timezone, business_hours (jsonb), site_settings (jsonb: redes, pixel, google tag, aviso) |
| `staff_users` | id, tenant_id, name, email (único por tenant), password_hash, role, status (`active`/`inactive`), failed_logins, locked_until |
| `staff_sessions` | id, staff_id, refresh_hash, expires_at, revoked_at |
| `audit_events` | id, tenant_id, actor_kind, actor_id, action, target_kind, target_id, ip, metadata, created_at |
| `bot_texts` | tenant_id, key, body — único (tenant_id, key) |
| `bot_menu_options` | id, tenant_id, position, title, description, action, reply_text, is_paused |
| `faq_entries` | id, tenant_id, question, answer, keywords (text[]), is_active |
| `contacts` | id, tenant_id, phone (E.164), name — único (tenant_id, phone) |
| `conversations` | id, tenant_id, contact_id, mode (`bot`/`waiting_human`/`human`), state, collected_data (jsonb), assigned_staff_id, last_inbound_at, last_message_at, handoff_requested_at |
| `messages` | id, conversation_id, direction (`inbound`/`outbound`), author (`contact`/`bot`/`staff`), staff_id, kind, body, payload (jsonb), wa_message_id, created_at |
| `inbound_messages` | id, tenant_id, wa_message_id (único), payload, attempts, next_attempt_at, processed_at, last_error |
| `menu_items` | id, tenant_id, category, name, description, price_cents, photo (bytea), photo_mime, is_available, weekdays (int[]), serve_from, serve_until, position |
| `advance_orders` | id, tenant_id, contact_id, conversation_id, scheduled_for (date), scheduled_time, notes, status, total_cents |
| `advance_order_items` | id, order_id, menu_item_id, name, unit_price_cents, quantity |
| `packages` | id, tenant_id, category (`lodging`/`event`), name, price_cents (nulo = sob consulta), price_note, includes, capacity, notes, position, is_paused |
| `guest_accounts` | id, tenant_id, name, email (único por tenant), phone, password_hash |
| `guest_sessions` | id, guest_id, token_hash, expires_at |
| `reservations` | id, tenant_id, code, contact_id, guest_account_id, channel (`whatsapp`/`site`/`panel`), kind (`lodging`/`event`), package_id, guest_name, guest_phone, guest_email, check_in, check_out, guests, notes, status, status_note, created_by_staff_id |

Status com VARCHAR + `CHECK`. Telefone em E.164 sem cifra (regra de criptografia de 2026-11-05).

## 5. Motor de conversa

- Estado em `conversations.state` (`menu`, `reservation.name`, `reservation.kind`, … `order.items`, …), dados em
  `collected_data`. Cada passo é uma função pura `(input, context) → { replies, nextState, data, effects }`; os
  efeitos (criar reserva, criar pedido, pedir atendente) são executados pelo processador numa transação.
- Comandos globais antes de qualquer passo: menu/início/voltar, atendente/humano.
- Respostas interativas: `list_reply`/`button_reply` com ids estáveis (`menu:<optionId>`, `pkg:<id>`, `item:<id>`).
  Limites da Meta respeitados: lista ≤ 10 linhas (paginação "Ver mais"), título de linha ≤ 24, botão ≤ 20, até 3 botões.
- Datas: `dd/mm`, `dd/mm/aa`, `dd/mm/aaaa`, "hoje", "amanhã", no fuso do tenant.
- FAQ: normaliza (NFD sem acento, minúsculas), pontua por palavra-chave contida no texto, vence a maior pontuação.

## 6. Segurança

- Webhook fail-closed (sem `META_APP_SECRET` o boot falha em staging/produção; em dev o webhook real fica desligado
  e o simulador assume). Rate limit em login, formulário, cadastro do hóspede e webhook.
- Senhas com `Bun.password` (argon2id). Refresh e sessão do hóspede guardados só como hash SHA-256.
- Toda consulta filtra por `tenant_id`; o hóspede só lê `reservations.guest_account_id = sessão`.
- Logger JSON com redação central (`phone` → `****1234`; `body`, `text`, `password`, `authorization`, `cookie` →
  `[REDACTED]`). 500 sem stack ao cliente.
- Headers de segurança em toda resposta; CSP no site permitindo só Meta Pixel e Google Tag.

## 7. Implantação (depois de validado local, com confirmação do Anderson)

Railway, workspace AdA Technology, projeto `reservada`, ambientes `staging`/`production`, serviço `api` + `Postgres`.
