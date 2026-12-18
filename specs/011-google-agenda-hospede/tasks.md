# Tarefas — Google Agenda do hóspede (spec 011)

Gates de toda task: `tsc --noEmit` (api e site), testes da área, commit isolado, evidência em `evidence.md`.
Antes de commitar: `git diff --cached | grep '^+' | grep -iFf ~/.config/reservada/forbidden-terms.txt` vazio.
Telas passam por revisor separado (1366, 1150, 768, 375, medido por JS).

## Fase 0 — Portão do Google
> 🤖 Modelo: sessão principal (sem código). **PARAR e pedir ao dono** o teste manual.

- [ ] T0.1 Com a conexão de uma conta Google que NÃO está na lista de teste, conferir se aparece o aviso de "app não verificado".
      Resultado em `evidence.md`. Aviso presente = parar a spec e voltar ao dono (alternativa: feed `.ics` por link).
- [ ] T0.2 Dono confirma os tipos de reserva (hospedagem, evento, mesa) e a meta de adesão.

## Fase 1 — Dados e conexão
> 🤖 Modelo: `sonnet` (T1.1 e T1.4 seguem padrão da spec 010)

- [ ] T1.1 Migration 0079 + schema Drizzle das 3 tabelas + journal/snapshot (`bunx drizzle-kit generate --name guest_google_calendar`).
- [ ] T1.2 `guestGoogleVault.ts` (AAD empresa + conta) e `GuestGoogleCalendarService` (connect, callback, disconnect, status).
- [ ] T1.3 Callback por tipo no `googleCalendar.routes.ts` (`kind: 'guest'`, volta ao site) sem mudar o comportamento da equipe
      (teste de regressão dos testes da 010).
- [ ] T1.4 Rotas do hóspede + chave por empresa (`siteSettings.guestGoogleCalendar`, schema, `GET/PUT /v1/company/...`).
- [ ] T1.5 Testes: conectar, trocar de conta, desconectar revoga e apaga, chave desligada responde 404, hóspede A × B.

## Fase 2 — Eventos e fila
> 🤖 Modelo: `sonnet` (T2.1 🧠 desenho da reconciliação: validar com `architect` em `opus` antes de implementar)

- [ ] T2.1 🧠 `guestCalendarEvents.ts` puro: reserva, tipo e status → evento (ou nenhum); `google_event_id` derivado.
- [ ] T2.2 `GuestGoogleCalendarQueue` (SKIP LOCKED, lease 120 s, 6 tentativas, backoff 30 s·2ⁿ até 30 min, `dedupe_key`).
- [ ] T2.3 Reconciliador e gatilhos (`onPublish`, conexão nova, reprocess, rotina diária, exclusão de conta, chave desligada).
- [ ] T2.4 Erro `auth` → `needs_reconnect` + aviso SÓ àquela conta (e-mail do hóspede, uma vez); `calendar_gone` recria.
- [ ] T2.5 Testes com porta falsa: criar, trocar data, cancelar, expirar, pagar, token revogado, agenda apagada, sem duplicar,
      reserva alheia nunca entra, evento sem CPF/telefone/e-mail/valor (inspeção do corpo).

## Fase 3 — Site
> 🤖 Modelo: `sonnet`

- [ ] T3.1 `GoogleCalendarCard` em Perfil com skeleton, estados e botão Desconectar contornado em vermelho (`btn-danger-outline`).
- [ ] T3.2 Textos `account.googleCalendar.*` em pt, en, es, zh-CN (`haiku` pode traduzir, revisão `sonnet`).
- [ ] T3.3 Retorno `?google=ok|erro` tratado e tirado da URL; seção some com provedor desligado.
- [ ] T3.4 Painel: interruptor em Empresa > Reservas ("Agenda Google do hóspede").
- [ ] T3.5 Revisão de telas por revisor separado (medidas e prints em `evidence.md`).

## Fase 4 — Fechamento
> 🤖 Modelo: `sonnet`; T4.1 é `haiku`

- [ ] T4.1 `.ics` com `UID` estável e `SEQUENCE` crescente (e-mail de troca e cancelamento).
- [ ] T4.2 Política de privacidade nos 4 idiomas (finalidade, base consentimento, revogação, token guardado) e `eraseOnRequest`.
- [ ] T4.3 Teste real em produção com conta fora da lista de teste, com a chave ligada só para a empresa do dono.
- [ ] T4.4 Atualizar `CLAUDE.md` do projeto (sem dado de cliente) e `docs/`.
- [ ] T4.5 Revisão final de código por `code-reviewer` (sonnet), CI verde, merge.

## Prompt de execução

```text
/oh-my-claudecode:autopilot Execute a spec specs/011-google-agenda-hospede/ (leia spec.md, plan.md e tasks.md
antes de começar). Uma task por vez, na ordem do tasks.md.
Modelos: Fase 1, 3 e 4 → executor model=sonnet (T3.2 tradução e T4.1 → haiku) · Fase 2 → executor model=sonnet,
com T2.1 🧠 validada por architect (opus) antes de implementar · revisão final → code-reviewer model=sonnet.
Escalada: gate falhou 2x → sobe um nível (haiku→sonnet→opus) e registra em evidence.md.
Cada task fecha com typecheck + testes + commit isolado, evidência em evidence.md.
Pare e pergunte antes de: deploy, migration destrutiva, T0.1 e T0.2 (dependem do dono), qualquer [NEEDS CLARIFICATION].
```
