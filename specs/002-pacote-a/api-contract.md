# Contrato da API — Spec 002

Base: `/v1`. JSON em `camelCase`. Sucesso: `{ "data": … }` (listas paginadas: `{ "data": [...], "pagination": {...} }`).
Erro: `{ "error": { "code": "CODIGO", "message": "texto em pt-BR", "details"?: … } }`. O front decide pelo `code`.
Datas: `YYYY-MM-DD`; horários `HH:MM`; instantes ISO 8601. Dinheiro em centavos inteiros (`priceCents`).
Em dev, os fronts falam com a API por proxy do Vite (`/v1` → `http://localhost:4100`), então cookies são do mesmo site.
Docs interativas (dev): `GET /v1/docs` (Scalar) sobre `GET /v1/openapi.json`.

## Autenticação da equipe (painel)

| Método | Rota | Corpo | Resposta |
|---|---|---|---|
| POST | `/v1/auth/login` | `{ email, password }` | `{ accessToken, expiresInSeconds, staff: StaffMe }` + cookie `reservada_refresh` (HttpOnly) |
| POST | `/v1/auth/refresh` | — (cookie) | igual ao login; 401 `UNAUTHENTICATED` se o cookie não vale |
| POST | `/v1/auth/logout` | — | 204 |
| GET | `/v1/me` | — | `StaffMe` |

`StaffMe = { id, name, email, role: 'owner'|'manager'|'front_desk', permissions: string[], tenant: { id, name, slug, timezone }, isSimulatorEnabled: boolean }`.
Rotas da equipe exigem `Authorization: Bearer <accessToken>`. Access token dura 15 min: em 401, chamar `/v1/auth/refresh`
uma vez e repetir; se falhar, voltar ao login. Erros de login: `INVALID_CREDENTIALS` (401), `ACCOUNT_LOCKED` (423,
`details.minutesRemaining`), `ACCOUNT_INACTIVE` (403), `RATE_LIMITED` (429).

Permissões (`permissions` do `StaffMe`): `conversations:manage`, `reservations:manage`, `orders:manage`, `catalog:read`,
`catalog:manage`, `bot:manage`, `settings:manage`, `staff:manage`, `audit:read`, `simulator:use`.
Dono tem todas; gerente todas menos `staff:manage`; recepção: conversations, reservations, orders, catalog:read, simulator.

## Conversas (`conversations:manage`)

| Método | Rota | Corpo / query | Resposta |
|---|---|---|---|
| GET | `/v1/conversations` | `?mode=bot|waiting_human|human&search=` | `ConversationSummary[]` (pedidos de atendente primeiro, depois mais recentes) |
| GET | `/v1/conversations/:id` | — | `ConversationDetail` |
| GET | `/v1/conversations/:id/messages` | `?before=<iso>&limit=50` | `Message[]` (ordem cronológica) |
| POST | `/v1/conversations/:id/takeover` | — | `ConversationDetail` (mode `human`) |
| POST | `/v1/conversations/:id/release` | — | `ConversationDetail` (mode `bot`; o robô manda o menu de novo) |
| POST | `/v1/conversations/:id/messages` | `{ text }` | `Message`; 409 `CONVERSATION_NOT_IN_HUMAN_MODE` se não assumida; 409 `WHATSAPP_WINDOW_CLOSED` fora da janela de 24 h |
| POST | `/v1/conversations/:id/read` | — | 204 (zera não lidas) |
| POST | `/v1/realtime/tickets` | — | `{ ticket }` (vale 60 s) |
| GET | `/v1/realtime/stream?ticket=` | — | SSE: `event: conversation` `data: {"conversationId":"…"}`; `event: reservation`, `event: order` com `{ id }`; `event: ping` a cada 25 s |

```
ConversationSummary = { id, contact: { id, name, phone, phoneFormatted }, mode, state, lastMessageAt, lastMessagePreview,
  unreadCount, handoffRequestedAt, handoffReason, assignedStaff: { id, name } | null, isWindowOpen }
ConversationDetail = ConversationSummary & { collectedSummary: { label, value }[], windowClosesAt: string | null }
Message = { id, direction: 'inbound'|'outbound', author: 'contact'|'bot'|'staff', staffName: string | null, kind, body,
  options: { id, title, description? }[], createdAt }
```
`kind`: `text`, `buttons`, `list`, `interactive_reply`, `template`, `unsupported`. Em `buttons`/`list` o `body` é o texto e
`options` são as escolhas mostradas; em `interactive_reply` o `body` é o título escolhido. `body` usa `*negrito*` e
`_itálico_` do WhatsApp: o painel renderiza com elementos (nunca `innerHTML`).

## Simulador do WhatsApp (`simulator:use`, só quando `isSimulatorEnabled`)

| Método | Rota | Corpo | Resposta |
|---|---|---|---|
| POST | `/v1/simulator/messages` | `{ phone, name, text }` ou `{ phone, name, replyId, replyTitle }` | `{ conversationId, messages: Message[] }` (todas as mensagens da conversa depois do processamento) |
| GET | `/v1/simulator/conversations?phone=` | — | `{ conversationId, messages: Message[] }` ou `data: null` |
| DELETE | `/v1/simulator/conversations?phone=` | — | 204 (apaga a conversa de teste daquele telefone) |
Desligado → 404 `SIMULATOR_DISABLED`.

## Reservas (`reservations:manage`)

| Método | Rota | Corpo / query | Resposta |
|---|---|---|---|
| GET | `/v1/reservations` | `?status=&channel=&search=&page=1&perPage=20` | `Reservation[]` + `pagination: { total, page, perPage }` |
| GET | `/v1/reservations/:id` | — | `Reservation` + `history: AuditEntry[]` |
| POST | `/v1/reservations` | `ReservationInput` | `Reservation` (canal `panel`) |
| PATCH | `/v1/reservations/:id` | `Partial<ReservationInput>` | `Reservation` |
| POST | `/v1/reservations/:id/status` | `{ status: 'confirmed'|'refused'|'cancelled'|'pending', note? }` | `Reservation` |
| GET | `/v1/reservations/:id/reply-suggestion` | — | `{ conversationId: string | null, text, isWindowOpen }` |
| POST | `/v1/reservations/:id/reply` | `{ text }` | `Message`; abre/usa a conversa do telefone; fora da janela → 409 `WHATSAPP_WINDOW_CLOSED` |

```
ReservationInput = { kind: 'lodging'|'event', packageId: string | null, guestName, guestPhone, guestEmail: string | null,
  checkIn, checkOut: string | null, guests, notes }
Reservation = { id, code, channel: 'whatsapp'|'site'|'panel', kind, status: 'pending'|'confirmed'|'refused'|'cancelled',
  statusNote, packageId, packageName, guestName, guestPhone, guestPhoneFormatted, guestEmail, checkIn, checkOut, guests,
  notes, conversationId: string | null, createdAt, updatedAt }
AuditEntry = { id, action, actorName: string | null, metadata, createdAt }
```

## Pedidos antecipados (`orders:manage`)

| Método | Rota | Corpo / query | Resposta |
|---|---|---|---|
| GET | `/v1/orders` | `?status=&date=` | `AdvanceOrder[]` |
| POST | `/v1/orders/:id/status` | `{ status: 'pending'|'confirmed'|'cancelled'|'delivered' }` | `AdvanceOrder` |

`AdvanceOrder = { id, code, customerName, contactPhoneFormatted, conversationId, scheduledFor, scheduledTime, people, notes, status, totalCents, items: { name, unitPriceCents, quantity }[], createdAt }`

## Cardápio (ler: `catalog:read`; escrever: `catalog:manage`)

| Método | Rota | Corpo | Resposta |
|---|---|---|---|
| GET | `/v1/menu-items` | — | `MenuItem[]` (ordenado por categoria e posição) |
| POST | `/v1/menu-items` | `MenuItemInput` | `MenuItem` |
| PUT | `/v1/menu-items/:id` | `MenuItemInput` | `MenuItem` |
| DELETE | `/v1/menu-items/:id` | — | 204 |
| PUT | `/v1/menu-items/:id/photo` | `multipart/form-data` campo `photo` (JPEG/PNG/WebP ≤ 2 MB) | `MenuItem`; erros `PHOTO_TOO_LARGE`, `PHOTO_TYPE_NOT_ALLOWED` |
| DELETE | `/v1/menu-items/:id/photo` | — | `MenuItem` |
| GET | `/v1/public/menu-items/:id/photo` | — | a imagem (pública) |

```
MenuItemInput = { category, name, description, priceCents, isAvailable, weekdays: number[] (0=dom … 6=sáb),
  serveFrom: 'HH:MM' | null, serveUntil: 'HH:MM' | null, position }
MenuItem = MenuItemInput & { id, photoUrl: string | null }
```

## Pacotes (ler: `catalog:read`; escrever: `catalog:manage`)

| GET `/v1/packages` · POST `/v1/packages` · PUT `/v1/packages/:id` · DELETE `/v1/packages/:id` |
|---|

`PackageInput = { category: 'lodging'|'event', name, priceCents: number | null, priceNote, includes, capacity, notes, position, isPaused }`
`Package = PackageInput & { id }`. `priceCents: null` = sob consulta.

## Robô (`bot:manage`)

| Método | Rota | Corpo | Resposta |
|---|---|---|---|
| GET | `/v1/bot/texts` | — | `BotText[]` |
| PUT | `/v1/bot/texts/:key` | `{ body }` | `BotText` |
| POST | `/v1/bot/texts/:key/restore` | — | `BotText` (volta ao texto padrão) |
| — | `/v1/bot/menu-options` | removido na T4.2 | Sem tela no painel e sem efeito no robô em tempo real; as opções do menu vêm do seed (`seedMenuOptions`). |
| GET/POST | `/v1/bot/faq` | `FaqInput` | `FaqEntry[]` / `FaqEntry` |
| PUT/DELETE | `/v1/bot/faq/:id` | `FaqInput` | `FaqEntry` / 204 |

```
BotText = { key, label, description, body, defaultBody, isCustomized, placeholders: string[] }
MenuOptionInput = { title (≤ 24), description (≤ 72), action, replyText, position, isPaused }
action ∈ lodging_packages | event_packages | restaurant_menu | advance_order | reservation_request | site_link | faq | human | text_reply
MenuOption = MenuOptionInput & { id }
FaqInput = { question, answer, keywords: string[], isActive, position }   FaqEntry = FaqInput & { id }
```

## Configurações (`settings:manage`)

| Método | Rota | Corpo | Resposta |
|---|---|---|---|
| GET/PUT | `/v1/settings/business-hours` | `{ entries: { weekday, opensAt, closesAt }[], exceptions?: { date, kind: 'closed'\|'special', label, intervals: { opensAt, closesAt }[] }[] }` | mesmo formato. `entries` é lista plana de intervalos: o mesmo `weekday` pode repetir (pausa para almoço = dois intervalos); por dia: início antes do fim, em ordem e sem sobreposição (400 com o campo). `exceptions` por data vencem a semana (`closed` sem intervalos; `special` com 1 a 6); omitir `exceptions` mantém as salvas. Dia sem entrada = fechado |
| GET | `/v1/public/:slug/business-hours?from&to` | público, sem login (padrão: hoje + 13 dias; até 62 dias; 120/min por IP; cache 30 s) | `{ data: { timezone, today, openNow, weekly: { weekday, intervals }[7], days: { date, weekday, isClosed, source: 'weekly'\|'exception', label, intervals: { opensAt, closesAt }[] }[] } }`. Fim do intervalo é exclusivo; `days` já resolve as exceções (é o que o site e a reserva de mesa devem usar) |
| GET/PUT | `/v1/settings/site` | `SiteSettings` | `SiteSettings` |

```
SiteSettings = { socialLinks: { instagram?, facebook?, tiktok?, youtube?, whatsapp? }, metaPixelId, googleTagId,
  announcement: { isEnabled, title, message, discountText, conditions, buttonLabel, buttonUrl, startsOn, endsOn } }
```

## Usuários (`staff:manage`) e atividade (`audit:read`)

| GET `/v1/staff` · POST `/v1/staff` `{ name, email, password, role }` · PATCH `/v1/staff/:id` `{ name?, role?, status?, password? }` |
|---|

`StaffUser = { id, name, email, role, status: 'active'|'inactive', lastLoginAt, createdAt }`. Erros: `EMAIL_ALREADY_USED`, `LAST_OWNER`.
`GET /v1/audit?page=` → `AuditEntry[]` + `targetKind`, `targetId`.

## Conexão de pagamento — Asaas (`company:manage`, só o dono)

Nenhuma rota devolve a chave nem o token do webhook: só metadado (`isConfigured`, `provider`, `environment`, `hasWebhookToken`, `lastTestedAt`, `lastTestStatus`, `updatedAt`).

- `GET /v1/payments/connection`: resumo da conexão da empresa (`{ isConfigured: false }` quando não há).
- `PUT /v1/payments/connection`: `{ apiKey?, webhookToken? }`; o que ficar de fora continua guardado; chave nova zera o último teste. Primeira gravação concorrente vira uma linha só.
- `POST /v1/payments/connection/test`: corpo opcional `{ apiKey }`.
  - Com `apiKey`: prova a chave digitada **sem guardar** e sem mexer em `lastTested*`; o valor nunca volta na resposta, nem vai para auditoria ou log; fora do padrão `$aact_hmlg_`/`$aact_prod_` → 422 sem chamar o Asaas.
  - Sem corpo: testa a chave guardada e grava `lastTested*` só se a chave guardada ainda é a testada.
  - Resposta: o resumo da conexão mais `test: { status: valid|rejected|unreachable, environment, isCandidate }`.
  - Limite de 10 por minuto por usuário: o 11º → 429 com `Retry-After`.
- `POST /v1/payments/connection/webhook-token` (`company:manage`): o servidor gera o token do webhook (32 bytes aleatórios, base64url) e o devolve **uma única vez** (201, `cache-control: no-store`, resumo + `webhookToken`); guarda só a cópia cifrada, substitui o anterior na hora e audita (`payment_connection.webhook_token_generated`, sem o valor). 409 sem conexão; 5 por minuto por usuário. O painel não oferece mais digitar o token; `PUT` ainda aceita `webhookToken` por compatibilidade.
- `DELETE /v1/payments/connection`: apaga a chave e o token guardados (409 se não havia conexão).

`GET`/`PUT`/`POST .../test` ganham `webhookUrl` (só com conexão): o endereço que o dono cola no Asaas, `<PUBLIC_BASE_URL>/v1/webhooks/payments/asaas/<id-da-empresa>`. Passo a passo em `docs/pagamentos-asaas-webhook.md`.

### Aviso de pagamento — `POST /v1/webhooks/payments/asaas/:companyId` (público; autenticado pelo token da empresa)

- Cabeçalho `asaas-access-token` = token do webhook guardado da empresa; corpo = evento do Asaas (`{ id, event, dateCreated, payment: { id, value, billingType, externalReference, paymentLink } }`). A empresa vem do endereço, nunca do corpo.
- 200 `{ data: { received: true, duplicate } }`: gravado uma vez por `id` do evento e enfileirado; a baixa roda no worker. 401 token ausente/errado (30/min por IP, depois 429). 400 corpo que não é um evento do Asaas. 404 empresa desconhecida, id malformado ou **sem token guardado** (a rota não existe para ela). 413 corpo acima do limite do módulo. 503 se o Asaas não puder ser consultado para identificar a cobrança (o Asaas reenvia).
- O limite de tentativas erradas por IP é consultado **antes** de qualquer consulta (429 mesmo com o token certo; só o 401 o gasta). Em staging e produção `TRUSTED_PROXY_HEADER` precisa estar definido, senão todo cliente tem o IP do proxy.
- Efeitos (worker; antes de confirmar a reserva o worker consulta o pagamento no Asaas da empresa e só segue se ele confirma, com o mesmo valor e a mesma referência): `PAYMENT_CONFIRMED`/`PAYMENT_RECEIVED` baixam a cobrança e confirmam a pré-reserva (auditoria `origin: asaas`); depois do prazo, reabrem se as datas seguem livres, senão só avisam a equipe; recusa de cartão marca a cobrança `failed` e mantém a pré-reserva; estorno e contestação mudam o status da cobrança e avisam a equipe.

### Avisos de pagamento parados — `/v1/payments/webhook-events` (staff, `settings:manage`)

- `GET ?scope=attention|all&limit=` (padrão `attention`, 50, máx. 100): `WebhookEventView[]` = `{ id, providerEventType, state, reason, isGivenUp, canReprocess, attempts, amountCents, receivedAt, processedAt }`. `state`: `queued|done|ignored|unmatched|amount_mismatch|failed|provider_not_confirming|provider_unreachable|settlement_pending`; `reason` em pt-BR simples (nunca o texto de erro guardado).
- `POST /:eventId/reprocess`: `{ eventId, outcome: settled|not_settled, state, reason }`; 404 se o aviso não é da empresa do token. `POST /reprocess` com `{ eventIds?: uuid[1..50] }` (sem corpo: todos os pendentes até 50): `{ attempted, settled, results[] }` com `not_found` para id de outra empresa ou inexistente. 10 por minuto por usuário. Cada aviso reprocessado grava `payment_webhook_event.reprocessed` (ator, alvo, IP, hora, estado antes e depois).

## Público (site) — `/v1/public/:tenantSlug/...` (slug do cliente piloto: `<slug-do-cliente>`)

| Método | Rota | Corpo | Resposta |
|---|---|---|---|
| GET | `/v1/public/:slug/site` | — | `{ name, socialLinks, metaPixelId, googleTagId, announcement: Announcement | null, packages: { lodging: PublicPackage[], event: PublicPackage[] } }` (`announcement` só vem dentro do período e ligado) |
| POST | `/v1/public/:slug/reservation-requests` | `{ kind, packageId, guestName, guestPhone, guestEmail?, guestCpf, checkIn, checkOut, guests, notes, acceptsPrivacy: true }` (`guestEmail` opcional; `guestCpf` obrigatório sem sessão, CPF com dígitos verificadores) | 201 `{ code, status: 'pending' }`. Com sessão liga à conta dela; sem sessão cria a conta (telefone + CPF) ou entra na existente e devolve o cookie. Telefone já existente com outro CPF: 409 `INVALID_CREDENTIALS` genérico ("entre na Área do hóspede com telefone e CPF"); 429 `RATE_LIMITED` após o bloqueio. Cupom digitado: código inexistente, vencido ou **já usado por esse contato** respondem igual (400 `VALIDATION_ERROR`, "Cupom inválido ou fora da validade", campo `couponCode`); a mensagem específica "já foi usado por você" só existe no painel e no WhatsApp (2026-12-03) |
| POST | `/v1/public/:slug/quotes` | `{ packageId, checkIn, checkOut, adults, childrenAges, hasPet?, priceOptionKey?, couponCode? }` — sem campos de contato (telefone/e-mail são ignorados: a cotação pública não sabe quem pergunta) | 200 `{ status: 'priced' | 'on_request', ... }`; `priced` traz diárias, total, sinal, saldo, `offer`, `coupon` e `willHold` (true só para hospedagem com preço e pré-reserva paga ligada, a mesma regra que o pedido usa para segurar as datas; ausente em `on_request`). Cupom recusado por qualquer motivo lê igual no canal `site` |
| POST | `/v1/public/:slug/guests` | `{ name, phone, cpf }` | 201 (nova) ou 200 (mesmo telefone + CPF) `GuestMe` + cookie de sessão; 400 CPF inválido; 409 telefone com outro CPF |
| POST | `/v1/public/:slug/guests/login` | `{ phone, cpf }` | `GuestMe` + cookie. Falha: 401 `INVALID_CREDENTIALS` "Telefone ou CPF não conferem" (igual para telefone inexistente, CPF errado e formato inválido). 5 falhas por telefone (existente ou não) bloqueiam 15 min: 429 `RATE_LIMITED`; também limite por IP e por IP + telefone |
| POST | `/v1/public/:slug/guests/logout` | — | 204 |
| GET | `/v1/public/:slug/guests/me` | — | `GuestMe`; 401 sem sessão |
| GET | `/v1/public/:slug/guests/me/reservations` | — | `GuestReservation[]` |

```
PublicPackage = { id, name, priceCents: number | null, priceNote, includes, capacity }
GuestMe = { id, name, email: string | null, phone, cpfMasked: string | null }  // cpfMasked: "***.***.**9-01"; o login só dá leitura das reservas do próprio hóspede (sem pagar/cancelar)
GuestReservation = { code, kind, packageName, checkIn, checkOut, guests, status, statusLabel, paymentMethod, holdExpiresAt, createdAt }  (paymentMethod e holdExpiresAt só em pré-reserva paga; null no caminho do pedido: o diagrama de andamento do site usa isso)
statusLabel: pending → "Pré-reserva (aguardando confirmação)", confirmed → "Confirmada", refused → "Recusada", cancelled → "Cancelada"
```
Aviso no site atual: `<script src="https://<api>/aviso.js" data-tenant="<slug-do-cliente>" async></script>`.

## Cobrança da pré-reserva (spec 007, T3.2)

Só existe para a empresa com conexão do Asaas **testada (`valid`)**, com o token do webhook guardado e `isPrepaidBookingEnabled`; sem isso nada muda (sem campo `payment`, sem job, sem cobrança).

- `POST /v1/public/:slug/reservation-requests` (pré-reserva): a resposta ganha `payment` quando a empresa cobra. `payment = { state, charges[] }`:
  `state` = `ready` (cobrança pronta para pagar) | `charge_pending` ("cobrança pendente": sendo gerada, com retry durável) | `charge_failed` | `paid` | `clearing` | `none`. `clearing` = cobrança aprovada com a reserva ainda em `payment_confirming` ("aprovado, aguardando compensação"); `paid` só depois da compensação (reserva confirmada). Vale também para `GET /v1/reservations/:id/payment`.
  `charges[]` (só o que o hóspede precisa): `purpose` (`deposit`|`full`), `kind` (`pix`|`payment_link`|`boleto`), `status`, `amountCents`, `currency`, `dueAt`, `pix {copyPaste, qrCodeBase64}`, `paymentUrl` (link do cartão), `boleto {url, identificationField}`. Nunca id da cobrança, id do provedor, chave de idempotência, referência nem empresa.
  O CPF digitado no formulário vai ao Asaas só nesta chamada (boleto exige; nunca é guardado, nem em job nem em log).
- `GET /v1/public/:slug/guests/me/reservations/:code/payment` (sessão do hóspede): mesma forma. Reserva de outro hóspede ou de outra empresa: 404.
- `GET /v1/reservations/:id/payment` (`reservations:manage`): `{ state, charges: ChargeDto[], creation: { attempts, maxAttempts, nextAttemptAt } | null, failureReason: string | null }` (`failureReason`: código estável do job falho, ex. `PAYMENT_CONFIG_INVALID`, `PAYMENT_CONNECTION_UNAVAILABLE`; só com `state = charge_failed`, nunca texto do provedor); reserva de outra empresa: 404.
- Valor: sinal (`deposit`) ou total (`full`, quando o saldo é 0) = `depositCents` da pré-reserva; forma: Pix → Pix, `card` → link de cartão (à vista), `boleto` → boleto (vence em 3 dias; só quando a regra de mínimo de dias deixa a pré-reserva usar boleto).

