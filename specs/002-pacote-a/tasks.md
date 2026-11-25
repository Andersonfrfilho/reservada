# Tasks — Spec 002 (Pacote A)

Cada task fecha com `bun run typecheck` + testes + commit isolado; evidência em `evidence.md`.
Telas fecham também com verificação no navegador (375 px e desktop) contra `docs/preview`.

## Fase 1 — Esqueleto
> 🤖 Modelo: `sonnet`

- [ ] T1.1 Monorepo Bun, `tsconfig` estrito, `docker-compose.yml` (Postgres, `-p reservada`), `Makefile`, `envs/`.
- [ ] T1.2 Config validada por zod; logger com redação; `AppError`/`DomainError`, `codes.ts`, filtro global. Aceite: A1.8.
- [ ] T1.3 Schema Drizzle + migration + seed por use-case (tenant, dono, textos do robô, menu, FAQ, pacotes, cardápio, aviso).

## Fase 2 — API
> 🤖 Modelo: `sonnet` (T2.3 é 🧠: motor de conversa)

- [ ] T2.1 Staff: login, refresh, logout, perfis, usuários, auditoria. Aceite: A5.1, A5.3.
- [ ] T2.2 Webhook da Meta + fila em `inbound_messages` + processador. Aceite: A1.6, A1.7.
- [ ] T2.3 🧠 Motor de conversa: menu, FAQ, atendente, pacotes, cardápio, pedido antecipado, pedido de reserva. Aceite: A1.1–A1.5, A2.2, A2.3, A3.2, A4.1.
- [ ] T2.4 Conversas no painel: lista, histórico, assumir/devolver, responder, SSE, simulador. Aceite: A5.2, A5.7, A4.4.
- [ ] T2.5 CRUD de cardápio (com foto), pedidos, pacotes, reservas, robô, horário, site. Aceite: A2.1, A2.4, A3.1, A4.3, A5.4, A5.5, A6.1, A7.1.
- [ ] T2.6 Público: formulário, área do hóspede, configuração do site, aviso.js. Aceite: A4.2, A4.5, A7.3.

## Fase 3 — Telas
> 🤖 Modelo: `sonnet`

- [ ] T3.1 Painel: login, conversas, reservas, pedidos, cardápio, pacotes, robô, usuários, site, simulador. Aceite: A5.*, 375 px.
- [ ] T3.2 Site: formulário, área do hóspede, redes, cookies + Pixel/Google, pop-up. Aceite: A4.2, A4.5, A6.2, A6.3, A7.2.

## Fase 4 — Fechamento
> 🤖 Modelo: `sonnet`

- [ ] T4.1 E2E no navegador dos fluxos principais (robô pelo simulador → pré-reserva → painel confirma → hóspede vê).
- [ ] T4.2 Revisão de segurança (§15 do code-standart) e `CLAUDE.md`/`README.md` atualizados.
- [ ] T4.3 ⛔ Railway staging — só com confirmação do Anderson.
