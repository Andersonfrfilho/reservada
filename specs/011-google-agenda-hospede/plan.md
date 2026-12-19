# Plano — Google Agenda do hóspede (spec 011)

## Arquitetura

- Módulo novo `apps/api/src/modules/guestGoogleCalendar/` (a spec 010 em `modules/googleCalendar/` não é alterada, só importada:
  `GoogleCalendarPort`, `createFakeGoogleCalendar`, `classifyGoogleFailure`, o vault por `secret-envelope`).
- Migration **0079** (próxima depois da 0078), no journal do Drizzle:
  - `guest_google_connections` (empresa, `guest_account_id` único, `status` connected|needs_reconnect, refresh token selado com
    AAD empresa + conta, `calendar_id`, e-mail mascarado, `next_reconcile_at`, `last_synced_at`, `last_error`).
  - `guest_google_events` (conexão, `reservation_id`, `content_hash`, `google_event_id` derivado por sha256 de conexão + reserva).
  - `guest_google_jobs` (`kind` setup|reconcile|backfill, `guest_account_id`, `reservation_id` opcional, lease, tentativas,
    `dedupe_key`; só ids, job concluído é apagado).
- `siteSettings.guestGoogleCalendar.isEnabled` (padrão desligado) e `GET/PUT /v1/company/guest-google-calendar` (`company:manage`).
- OAuth: `state` assinado ganha `kind: 'guest'` (+ conta e empresa, 10 min). O callback público existente despacha pelo tipo;
  `guest` volta ao site (`<PUBLIC_BASE_URL><base>/conta?google=ok|erro`).
- Rotas do hóspede (sessão obrigatória, conta ativa, 10/10 min por IP): `GET|POST|DELETE
  /v1/public/:slug/guests/me/google-calendar` (`POST` = devolve a URL do Google, `DELETE` = desconectar) e `POST .../reprocess`.
- Eventos desejados: função pura `guestCalendarEvents.ts` (reserva → rascunho; tipo, status, datas, horários do pacote,
  "Como chegar" da empresa) e `loadGuestReservations` (só `guest_account_id` da conta, BOLA).
- Reconciliador: relê as reservas da conta, calcula o desejado, compara com `guest_google_events` por hash e cria, atualiza ou
  apaga. Gatilhos: `realtimeHub.onPublish` (reserva), conexão nova, `POST reprocess`, rotina diária, exclusão de conta.
- `eraseOnRequest` e o desligar da chave por empresa chamam o mesmo `disconnect` (revoga, apaga agenda e linhas).
- Site: `GoogleCalendarCard` em Perfil (`frontend-site/src/showcase/components/`), com skeleton do tamanho final, textos em
  `account.googleCalendar.*` nos 4 idiomas, estados: desligado (some), conectar, conectado, reconectar, tentando de novo.
- `.ics`: `UID` estável por reserva e `SEQUENCE` crescente em `reservationCalendarLinks.ts` e no e-mail de troca/cancelamento.

## Riscos e decisões

- Aviso do Google para público geral: tarefa T0.1 é o portão da spec; sem ela não se constrói o resto.
- O token de refresh de hóspede é dado pessoal novo: política de privacidade, exclusão da conta e revogação entram no escopo, não depois.
- Sem `port` (provedor `none`) o worker deixa os jobs parados, nunca fala com um Google de mentira (igual à 010).
- Reserva de outro hóspede nunca entra: toda leitura filtra por `guest_account_id` + empresa (teste obrigatório).
- Falha de agenda apagada no Google (`calendar_gone`) recria; troca de conta Google zera agenda e eventos guardados.

## Decisões que ficam para o dono depois

Pedido de pratos e visitas na agenda do hóspede (fora do escopo desta spec).
