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

# Evidência — spec 011, Fase 3 (2026-12-18)

- T3.1: `components/account/GoogleCalendarCard.tsx` no Perfil (depois de "Ofertas personalizadas"). Estado = ícone + palavra + cor (`status-pill`: desconectado, preparando, conectado, tentando de novo, com falha, reconectar),
  escolhido por `lib/googleCalendarCard.ts` (`googleCardStateOf`: reconectar > falha > tentando de novo > preparando > conectado). Desconectado: o que vai e o que NUNCA vai, consentimento escrito e "Conectar ao Google Agenda".
  Conectado: conta mascarada, último envio, "Conferir de novo", fila, "tentativa N de 6, próxima às HH:MM" (`formatClock`, 24 h), falhas com motivo e "Tentar de novo" por item, aviso âmbar + "Reconectar".
  "Desconectar" = `btn-danger-outline` (classe nova em `base.css`; o painel não tinha uma com esse nome) com confirmação em dois toques. Atualiza a cada 5 s só enquanto preparando/tentando de novo.
  Sem piscar: skeleton de 280 px (altura mínima do cartão) até a primeira resposta; 404 ou erro na primeira leitura = cartão não desenhado; falha ao atualizar mantém o que está na tela.
- T3.2: `account.googleCalendar.*` nos 4 idiomas (mesmas chaves; zh-CN só com `other` nos plurais; espanhol sem a palavra reservada). 320 testes do site passam (inclui o preload dos 4 idiomas).
- T3.3: `lib/googleReturn.ts` (`captureGoogleReturn` no `main.tsx`, antes do render) lê `?google=ok|erro`, tira da barra (`replaceState` com o `history.state`, sem recarregar) e a `AccountTabs` abre direto em Perfil;
  o cartão mostra o aviso uma vez. Seção some com provedor desligado ou chave da empresa desligada (404).
- T3.4: `GuestGoogleCalendarSection` em Empresa > Reservas (só dono), interruptor "Agenda Google do hóspede" sobre `GET|PUT /v1/company/guest-google-calendar`; avisa quando o provedor do ambiente não está configurado.
- T3.5 (testes): `lib/googleCalendarCard.test.ts` (estados, polling, hora 24 h por fuso) e `lib/googleReturn.test.ts` (3). Site 320 pass, painel 116 pass, `bun run typecheck` limpo nos 3 pacotes, `vite build` do site ok.
  Revisão visual (1366/1150/768/375) NÃO feita: fica para o revisor separado.
- Para o revisor / pendências: (1) `what` e `reason` dos envios vêm do servidor em pt-BR (a API não localiza), então em en/es/zh essas frases ficam em português; (2) a API não expõe no `GET /guests/me`
  se a empresa oferece o recurso, então o skeleton some sem deixar nada quando está desligado (desloca só o bloco abaixo, "Excluir minha conta"); se incomodar, expor o flag em `GuestMe`; (3) o horário da próxima
  tentativa usa o fuso do navegador, não o da empresa.
- T4.4: `CLAUDE.md` ganhou o item "Google Agenda do hóspede (spec 011)" logo depois do da spec 010 (rotas, tabelas, migration 0079, chave por empresa, o que vai e não vai, fila, gatilhos, desconectar/exclusão, `.ics`, testes).
  Não há nota de operação da spec 010 em `docs/` (nenhum arquivo cita o assunto), então nenhuma nota nova foi criada.

## Correções pós-fase 4 (2026-12-18)

- `GET /v1/public/:slug/guests/me` traz `googleCalendarAvailable` (chave da empresa ligada E provedor configurado, mesma regra `GuestGoogleCalendarService.isAvailable` das rotas do hóspede). O site monta `GoogleCalendarCard` só com `true` (`isGoogleCardOffered`, decidido na primeira renderização; sem o recurso nada é desenhado, sem skeleton que some). Login, cadastro e criação de senha releem `/guests/me` (`withAccountFlags`), porque suas respostas não carregam o campo. Testes: `guestGoogleCalendar.test.ts` (liga/desliga a chave; provedor `none` com a chave ligada), `lib/googleCalendarCard.test.ts`.
- `.ics` do site igual ao da API: UID `<código>@reservada` (já era), `SEQUENCE` = segundos inteiros de `updatedAt`, `DTSTAMP` = `updatedAt`, e `METHOD:CANCEL` + `STATUS:CANCELLED` para `cancelled|refused|expired`. `GuestReservationView` expõe `updatedAt` (ISO, sem dado pessoal). Teste: `lib/stayCalendar.test.ts`.

## Correções da revisão (2026-12-18)

Método: app local (API com `GOOGLE_CALENDAR_PROVIDER=fake`, Vite do site), medido por JS. A extensão do Chrome perdeu a conexão durante a rodada; as medidas saíram de Playwright headless com viewports reais (1366, 1150, 768, 375). Tema escuro emulado por variáveis CSS (o demo não tem paleta noturna). A API foi reiniciada entre fases para zerar limitadores em memória. CLS contado a partir do aparecimento do skeleton.

| Achado | Commit | Antes | Depois |
|---|---|---|---|
| 1 limitador | 65491214 | GET/DELETE sob 10/10 min | GET 120/10 min; POST 10/10 min; DELETE só teto 60/10 min. Teste: 20 GET 200, 11o POST 429, DELETE 204 |
| 2 borda vermelha | 8160ca38, 07e92f42 | borda transparente, cor ink | borda 2px vermelho escuro, cor `--danger-ink` |
| 3 erro some | d0ae2157 | cartão some em qualquer erro | só 404 esconde; erro mostra "Indisponível" + "Tentar de novo" (recupera ao clicar) |
| 4 skeleton | f6b8dd69, 07e92f42 | 280 px fixo, CLS 0,138 | cartão fantasma do estado provável (`googleCalendarConnected` em `/guests/me`): desconectado 456→456 (1366), 667→667 (375); conectado 199→199, 251→251; CLS 0 |
| 5 rótulos | 63a06565 | 2 linhas, 73 px em 375 | 1 linha nos 4 idiomas e 4 larguras; sem overflow |
| 6 contraste | a83cadac, 07e92f42 | claro: falha 6,48, Desconectado 5,44; escuro: 1,92 e 2,74 | claro: 9,68 / 10,29; escuro: 4,52 / 9,21; botão ocupado 6,9 (claro) e 9,18 (escuro), opacity 1 |
| 7 i18n | 395cf41d | pt-BR em en/es/zh | API devolve `whatKey`/`reasonKey`; site traduz nos 4 idiomas, pt-BR segue como fallback |
| 8 foco | 90b1120e | foco vai a BODY | foco em "Cancelar" ao abrir; "Desconectar" ao cancelar; "Conectar" ao desconectar; pergunta `role=alert` |
| 9-11 | 7b0c76cc | pílula no h3, "Reconectar", Tentar de novo sem token | pílula fora do h3 (nome "Google Agenda"), "Reconexão necessária", sem retry por item em reconexão |
| 12 | 7b0c76cc | rótulo repetido | rótulo corrigido |

Largura (altura do cartão ghost→final): 1150 desconectado 499→499; 768 desconectado 425→425, conectado 192→192; overflow 0 em todas; folga mínima entre botões 10 px.

Pendências:
- Painel: `.toggle` compartilhado (trilho 1,44:1, anel de foco âmbar) não foi alterado (componente global).
- Estados "falha" e "reconexão" têm altura diferente do fantasma (199→485/490 em 1366), pois o estado da fila é desconhecido antes da leitura; ocorre abaixo da dobra, CLS medido 0.
- `bun test src/test/guestGoogleCalendar` em um só processo dá 429 cruzado entre arquivos (limitador do callback compartilhado, já existia na base); cada arquivo passa isolado (15 e 12 testes).
