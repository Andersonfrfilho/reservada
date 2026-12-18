# Spec 010 — Google Agenda da equipe

Cada atendente ou gerente liga a própria conta Google em **Meu perfil** e passa a ver, numa agenda dedicada criada
nessa conta, o que a equipe precisa no dia a dia. Conexão OAuth feita de dentro da plataforma (nada de iCal).

## O que entra na agenda

Tipos que cada pessoa liga/desliga (todos ligados ao conectar):

| Tipo (`kind`) | Evento | Quando |
|---|---|---|
| `arrivals` | Chegada · Primeiro nome · pacote · N pessoas · código | dia da entrada (dia inteiro), reserva `confirmed` de hospedagem/evento |
| `departures` | Saída · mesmo texto | dia da saída (dia inteiro) |
| `tables` | Mesa · Primeiro nome · N pessoas · código | dia e hora da reserva de mesa (1 h) |
| `orders` | Pedido de pratos · Primeiro nome · N pessoas · código | dia e hora do pedido, não cancelado |
| `visits` | Visita ao espaço · Primeiro nome · código | dia e hora da visita (1 h; sem dia de visita não há evento); pendente aparece "a confirmar" |
| `birthdays` | Aniversário durante a estadia · Primeiro nome · código; Surpresa · ocasião | dia do aniversário dentro da estadia (quem reserva e acompanhantes); dia da entrada para a ocasião especial |

**Nunca** vai ao Google: telefone, e-mail, CPF, gênero, data de nascimento completa ou idade, "algo que você ama",
observações, valores em dinheiro, nome completo. Só primeiro nome, código da reserva, pacote, contagem de pessoas e
a ocasião. O evento leva o link do painel (`/painel/reservas?q=<código>`), onde a equipe vê o resto com permissão.

## Conexão

- Botão **Conectar Google Agenda** em Meu perfil (`reservations:manage`: dono, gerente, recepção).
- `POST /v1/me/google-calendar/connect` devolve a URL de consentimento; `state` assinado (HMAC, 10 min, empresa +
  usuário). Google volta em `GET /v1/google-calendar/oauth/callback` (público, `state` verificado, fail-closed), que
  troca o código, sela o refresh token e redireciona para `/painel/perfil?google=ok|erro`.
- Escopos mínimos: `calendar.app.created` (só as agendas que o próprio app cria) + `openid email` (mostrar qual
  conta está ligada, mascarada). Nunca acesso à agenda pessoal inteira.
- O refresh token fica selado no `secret-envelope` (AAD por empresa + usuário), nunca volta ao navegador nem aparece
  em log. Uma conexão por pessoa (reconectar substitui).
- Agenda dedicada "Reservas — <empresa>" criada na conta da pessoa (fuso da empresa). Desconectar pode apagar a
  agenda ou só deixar de enviar (a agenda é da pessoa).

## Envio (code-standart §18)

- Fila persistente `google_calendar_jobs` (Postgres, `FOR UPDATE SKIP LOCKED` + lease), um job por pessoa e
  entidade (`reservation`, `order`, `visit`) mais `setup` (cria a agenda) e `backfill` (reconcilia o que está à frente).
  Job `pending` igual é coalescido (`dedupe_key`); sem PII no payload, só ids.
- Cada job **reconcilia**: relê a entidade, calcula os eventos desejados (filtrados pelos tipos da pessoa) e compara com
  `google_calendar_events` (chave do evento + hash do conteúdo): cria/atualiza/apaga. Id do evento no Google é
  determinístico (hash), então repetir nunca duplica, nem depois de um crash entre o Google e o banco.
- Retry com backoff (30 s · 2ⁿ, teto 30 min, 6 tentativas). Temporário (rede, 429, 5xx) reenfileira; permanente
  (`invalid_grant`, 403) para: token revogado/expirado marca a conexão `needs_reconnect` e avisa **só aquela pessoa** no sino.
- Gatilhos: reserva, pedido e visita mudam (hook do `realtimeHub`/`VisitsService`), tipos ligados/desligados, conexão
  nova, reprocesso. Rotina de recuperação: lease vencido volta à fila (trava consultiva não é necessária, `SKIP LOCKED`).

## Tela (Meu perfil → Google Agenda)

Situação (conectada / precisa reconectar / desligada neste ambiente), conta mascarada, agenda, interruptores por tipo,
último envio, fila (pendentes, aguardando nova tentativa "N de M, próxima às HH:MM", falhas com o motivo em português),
**Reprocessar** (em massa e por item; auditado: ator, alvo, quando), **Desconectar**.

## Desligado até haver credenciais

`GOOGLE_CALENDAR_PROVIDER` = `none` (padrão: rotas respondem `isAvailable: false`, botão some) | `google` (exige
`GOOGLE_OAUTH_CLIENT_ID` e `GOOGLE_OAUTH_CLIENT_SECRET`, boot falha sem eles) | `fake` (testes/demonstração, recusado
em produção). Redirect URI a cadastrar no Google: `<PANEL_ORIGIN>/v1/google-calendar/oauth/callback`. Tudo foi feito
contra a porta `GoogleCalendarPort`; o adaptador HTTP real (`fetch`, sem SDK novo) fica atrás da mesma porta.

## Decisão em aberto para o dono: Google Workspace ou Gmail comum?

- **Workspace**: o cliente OAuth pode ser do tipo *Interno* — sem verificação do Google, sem limite de usuários de
  teste e sem expiração semanal do token. O admin do Workspace ainda pode restringir apps de terceiros.
- **Gmail comum**: só tipo *Externo*. Em modo **Teste**: até 100 usuários de teste cadastrados à mão e o refresh token
  morre a cada 7 dias (a equipe reconecta toda semana; o produto já mostra "precisa reconectar"). Para sair disso é
  preciso **publicar** o app e passar pela verificação do Google (tela de consentimento, política de privacidade,
  domínio verificado; escopo sensível/restrito pode exigir mais). Confirmar a classificação de `calendar.app.created`
  no console antes de contratar prazo.
- Vale também uma linha na política de privacidade/contrato: nomes dos hóspedes (primeiro nome) passam a existir no
  Google da equipe — ponto para o advogado do dono.

## Fora de escopo

Leitura da agenda (disponibilidade vinda do Google), escrita dos hóspedes, convites a terceiros, uma agenda
compartilhada da empresa, apagar eventos de reservas passadas.
