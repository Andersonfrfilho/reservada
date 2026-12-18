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

# Evidência — spec 011, Fase 2 (2026-12-18)

- T2.1: `guestCalendarEvents.ts` (puro) e `guestCalendarReservations.ts` (leitura filtrada por empresa E `guest_account_id`; horários do pacote, endereço e mapa da empresa).
  Um evento por reserva (`googleEventId` da 010, sha256 hex de 40 caracteres, dentro de `[0-9a-v]`). `pending`/`awaiting_payment` = título com "(aguardando pagamento)";
  `confirmed` = definitivo; `cancelled`, `refused`, `expired` e orçamento = nenhum evento. O tipo de entrada nem tem CPF, e-mail, telefone, valores, observações, nascimento,
  acompanhantes ou gênero. Texto em pt-BR (o idioma da reserva não é usado nesta fase).
- T2.2: `guestGoogleCalendarQueue.ts` (`GuestGoogleCalendarWorker`): `FOR UPDATE SKIP LOCKED` + lease de 120 s, 6 tentativas, backoff 30 s·2ⁿ até 30 min, `dedupe_key`
  coalescendo (índice parcial dos pendentes), só ids, job concluído apagado, laço no processo `worker|all` (`main.ts`); sem `port` os jobs ficam parados.
- T2.3: `guestGoogleReconciler.ts`: relê a reserva e cria/atualiza/apaga pelo hash; `setup` cria "Reservas — <empresa>" no fuso da empresa e enfileira `backfill`.
  Gatilhos: `realtimeHub.onPublish` (reserva), conexão nova/reconexão (`setup`), `POST .../google-calendar/reprocess` e `POST .../jobs/:jobId/retry` (auditado
  `guest_google_calendar.reprocessed`, só `retried` e escopo), rotina diária (`next_reconcile_at`; só quem tem reserva à frente ou evento já enviado, os demais só avançam o relógio),
  pedido de exclusão da conta (`eraseOnRequest` chama `forget`) e desligar a chave da empresa (`forgetAllOfCompany`, e o worker também desconecta no próximo job).
- T2.4: erro `auth` marca `needs_reconnect` e os jobs falham; o e-mail "Reconecte o seu Google Agenda" (modelo novo `mail.account.guest-google-calendar-reconnect`, pt-BR, en, es, zh-CN)
  sai uma vez, só na transição `connected -> needs_reconnect`. `calendar_gone` zera agenda e eventos guardados e recria no próximo job. Reconectar devolve os jobs que falharam à fila.
- View `GET .../google-calendar` ganhou `queue {pending, retrying, failed, nextAttemptAt}`, `waiting [{attempts, maximumAttempts, nextAttemptAt}]` e `failedJobs [{what, reason em pt-BR}]` para a tela da Fase 3.
- T2.5: `guestCalendarEvents.test.ts` (6, puro) e `guestGoogleCalendarSync.test.ts` (12, porta falsa): criar, aguardando pagamento -> confirmado no MESMO evento, trocar data, cancelar, expirar,
  repetir job sem duplicar, reserva alheia e reserva sem conta nunca entram, inspeção do corpo (sem nota, telefone, sobrenome, e-mail, valor, CPF), token revogado (um e-mail, reconectar recupera),
  agenda apagada, "tentativa 1 de 6" + próxima, esgotado com motivo, reprocessar (auditado), reprocesso de outro hóspede = 404, rotina diária, exclusão da conta, chave desligada limpa tudo.
  Os testes antigos de mail (`mailRenderer`: 35 modelos, 22 com variantes) e da view da Fase 1 foram ajustados para o modelo novo e os campos novos.
- Limitação conhecida: reservas e hóspedes do teste são criados no banco de teste compartilhado; rodar arquivos juntos no mesmo processo pode estourar o limitador por IP em memória do
  `guestGoogleCalendar.test.ts` (429); cada arquivo passa isolado.

# Evidência — spec 011, Fase 4 (2026-12-18)

- T4.1: o `.ics` do e-mail (`mail/reservationCalendar.ts`, servido por `GET /v1/mail-assets/calendar/:id`) já tinha `UID:<código>@reservada` (estável por reserva);
  agora leva `SEQUENCE` = segundos inteiros de `reservations.updated_at` (nunca decresce, cabe em 32 bits, sem coluna nova), `DTSTAMP` do mesmo instante e `STATUS`.
  O arquivo é montado no momento do download pela situação ATUAL da reserva: cancelada/recusada/expirada sai com `METHOD:CANCEL` + `STATUS:CANCELLED`. Os e-mails de troca de
  data e de cancelamento passaram a anexar o `.ics` (`CALENDAR_TEMPLATES`, `calendar: true` nos dois modelos). Teste puro: `reservationCalendar.test.ts`.
  Pendência do site (outro agente): `apps/frontend-site/src/lib/downloadStayIcs.ts` deve usar o mesmo UID `<código>@reservada` e `SEQUENCE` não menor (ex.: segundos de `updatedAt`
  se a API expuser, senão 0) para o arquivo baixado na Minha conta atualizar o que o e-mail já salvou. Modelos de e-mail já criados em bancos existentes não ganham o anexo
  sozinhos até `make mail-templates UPDATE=1 CONFIRM=1` (o envio em si leva o anexo no payload).
- T4.2: política de privacidade nos 4 idiomas (`legalTemplates.ts|en|es|zh`) com 5 pontos novos: dado coletado (e-mail mascarado, token cifrado, o que vai ao evento e o que nunca vai, só a agenda criada pelo app),
  finalidade e base (consentimento, inciso I, revogável em "Desconectar" ou nas permissões da conta Google), Google como destinatário, retenção (até desconectar ou excluir a conta) e item na lista "O que é apagado".
  `LEGAL_TEMPLATE_UPDATED_ON` = 2026-12-18. `eraseOnRequest` (`app.ts`) já chamava `guestGoogleCalendar.forget` e o teste "o pedido de exclusão da conta desconecta: revoga, apaga a agenda e as linhas"
  (`guestGoogleCalendarSync.test.ts`) já o cobre; `legalPages.test.ts` confere o texto novo nos 4 idiomas e a data.
