# Evidência — spec 011, Fase 1 (2026-12-18)

- T1.1: migration `0079_guest_google_calendar` (journal e snapshot), tabelas `guest_google_connections`, `guest_google_events`, `guest_google_jobs`
  (VARCHAR, sem enum). `guest_google_events` e `guest_google_jobs` não têm FK na reserva (a reserva apagada ainda precisa achar o evento para removê-lo).
  Typecheck da api limpo.
- T1.2: `guestGoogleVault.ts` (AAD `empresa:conta`, prefixo próprio, separado do cofre da equipe), `GuestGoogleCalendarService`
  (connect, callback, status, disconnect/forget), `googleCalendarState.ts` (state `guest:` além do formato antigo da equipe, que não mudou).
  Trocar de conta Google zera `calendar_id` e os eventos guardados e revoga o acesso antigo. Desconectar: apaga a agenda criada, revoga, apaga as linhas
  (falha do Google nunca mantém o hóspede conectado; só vai a log sem token).
- T1.3: o callback público despacha pelo tipo do state; `guest` volta a `<PUBLIC_BASE_URL><base>/conta?google=ok|erro`. A 010 não foi editada
  além do despacho em `googleCalendar.routes.ts`; seus 12 testes passam sem alteração.
- T1.4: `GET|POST|DELETE /v1/public/:slug/guests/me/google-calendar` (sessão, ativação da empresa, 10/10 min por IP, empresa e conta vêm da sessão),
  `siteSettings.guestGoogleCalendar.isEnabled` (padrão desligado) e `GET|PUT /v1/company/guest-google-calendar` (`company:manage`; auditoria
  `company.guest_google_calendar_changed` só com o flag). Chave desligada ou provedor `none` = 404 genérico.
- T1.5: `apps/api/src/test/guestGoogleCalendar.test.ts` (12 testes): 404 desligado, 401 sem sessão, conectar e token selado fora da resposta e da auditoria,
  state forjado/erro/código recusado, state da equipe segue ao painel, troca de conta, desconectar revoga e apaga, hóspede A x B, token copiado para
  outra conta não abre, chave desligada no retorno, limite por IP, formulário do Site preserva a chave.
- Medidas: `bun --env-file=../../envs/env.test test` nos 6 arquivos (`guestGoogleCalendar`, `googleCalendar`, `googleCalendarOff`, `googleCalendarAdapter`,
  `googleCalendarEvents`, `siteFormKeepsOtherSettings`): 41 pass, 0 fail, ~20 s. `tsc --noEmit` da api: limpo.
- Não feito (fases seguintes): agenda criada no Google (job `setup`), fila, reconciliador, gatilhos, `eraseOnRequest` e desligar a chave chamando `forget`
  (o método `forget` já existe), site, `.ics`.
