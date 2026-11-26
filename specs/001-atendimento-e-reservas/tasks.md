# Tasks — Spec 001

Cada task fecha com: `bun run typecheck` + o aceite da própria task + commit isolado + evidência em `evidence.md`.
Task de front fecha também com o e2e do painel (Playwright) em viewport de 375 px.
Classificação de modelo pelo `model-economy.md` §1. ⛔ = o autopilot para e pergunta.

## Fase 0 — Decisões e contas
> 🤖 Modelo: `opus` (T0.1–T0.3 e T0.5 são 🧠: produzem decisões que o resto herda) · T0.4 é com o cliente

- [ ] **T0.1 🧠 Reuso do comandada.** Ler o `../comandada` (começar por `graphify-out/GRAPH_REPORT.md`) e decidir,
  peça por peça (cliente Meta, assinatura do webhook, handoff, pagamento, painel), copiar / extrair para `packages/`
  / reescrever. Saída: `docs/adr/0001-reuso-comandada.md`. Aceite: ADR com tabela peça × decisão × motivo.
- [ ] **T0.2 🧠 Modelo de dados e disponibilidade.** Fechar o schema do `plan.md` §3 com Q1, Q3 e Q12: unidades,
  grupos, janela de cada `kind`, modelo separado do restaurante, trigger de propagação de status.
  Saída: `docs/adr/0002-modelo-de-reservas.md`. Aceite: ADR + diagrama ER + casos de borda (saída/entrada no mesmo
  dia, evento sobre hold, fuso, Pix tardio).
- [ ] **T0.3 🧠 Pagamento.** Escolher o provedor com Pix, cartão parcelado e boleto (Q6): taxas, checkout hospedado,
  webhook, estorno, chargeback, prazo de compensação do boleto. Saída: `docs/adr/0003-pagamento.md`. Aceite: ADR com
  tabela provedor × forma × taxa × prazo × estorno, e o hold por forma de pagamento.
- [ ] **T0.5 🧠 Acesso da equipe.** Login por código (WhatsApp × e-mail, custo do template), perfis fixos e matriz de
  permissões (`spec.md` H9). Saída: `docs/adr/0004-acesso-da-equipe.md`. Aceite: matriz perfil × rota no ADR.
- [ ] **T0.4 ⛔ Conta Meta do cliente.** Meta Business verificada (CNPJ), WABA, app com permissões, decisão do número
  (Q7). Aceite: WABA ativa e número de teste ligado ao app. **Começar já: leva dias.**

## Fase 1 — Esqueleto
> 🤖 Modelo: `haiku` (T1.4 → `sonnet`)

- [ ] T1.1 Monorepo Bun com `apps/api-reservations`, `apps/worker-conversations`, `apps/cron-holds`,
  `apps/frontend-panel`; `tsconfig` estrito (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`).
  Aceite: `bun run typecheck` verde em todos.
- [ ] T1.2 `docker-compose.yml` (Postgres, Redis, mock da Meta) + `Makefile` com `PROJECT_NAME` e `-p` em todo
  `docker compose`; `envs/env.dev`, `env.test`, `env.test.e2e`. Aceite: `make up && make down` sem erro.
- [ ] T1.3 Config de ambiente validada por zod no boot de cada app. Aceite: teste `boot falha sem variável`.
- [ ] T1.4 Logger estruturado com redação central (telefone mascarado, headers sensíveis), `AppError`/`DomainError`,
  `shared/errors/codes.ts`, Exception Filter global. Aceite: teste de que telefone e corpo de mensagem não saem no
  log; teste de que 500 não devolve stack.
- [ ] T1.5 Drizzle + Drizzle Kit, `customType` para `tstzrange`, migration inicial, seed por use-case.
  Aceite: `make db-migrate` verde em banco limpo.

## Fase 2 — Agenda e reservas
> 🤖 Modelo: `sonnet` (T2.8 e T2.9 → `haiku`; T2.2 vira 🧠 se o teste de concorrência falhar)

- [ ] T2.1 `tenants`, `units`, `packages`, `package_units`, `package_prices`, `holidays` + rotas CRUD (owner). Aceite: testes de rota
  feliz/falha e de BOLA (tenant A não lê unidade do tenant B).
- [ ] T2.2 `reservations` + `reservation_units`, migration SQL manual com `btree_gist` e `EXCLUDE`, trigger de
  propagação de status, `23P01` → `UNIT_UNAVAILABLE` (409). Aceite: (a) 20 holds simultâneos na mesma unidade e
  período → 1 sucesso e 19 × 409; (b) cancelar a reserva libera as unidades filhas; (c) saída e entrada no mesmo
  dia passam.
- [ ] T2.3 `Availability` por pacote: pacotes que cabem no pedido, livres em **todas** as unidades do pacote, com o
  preço fixo na data local do tenant. Aceite: 80 convidados → pacote de 100; festa na casa dia útil × fim de semana;
  pacote de evento de dia útil não bloqueia chalés; pacote completo bloqueia todos os chalés; pacote sob consulta → preço `undefined`.
- [ ] T2.4 Hold (prazo configurável, padrão 24 h) → `deposit_paid` → `confirmed` (contrato) → `completed`; cancelamento pelas faixas da política da empresa
  e carta de crédito; troca de data conforme a política. Limite de holds ativos por contato. Aceite: testes nas fronteiras de cada faixa (a fronteira exata segue Q11b); troca além do limite da política → 422; troca fora da antecedência → 422; troca para faixa mais cara cobra
  a diferença; teste do limite de holds.
- [ ] T2.5 Bloqueio manual e reserva de pacote em todas as suas unidades numa transação. Aceite: evento sobre
  hospedagem confirmada → 409; pacote completo sobre chalé com hold → 409.
- [ ] T2.7 `Products`: `service_products` e `service_bookings` com capacidade por dia/turno e pausa de venda.
  Aceite: 10 reservas simultâneas no último lugar do turno → 1 sucesso; produto pausado não aparece na consulta.
- [ ] T2.8 `Holidays`: carga de feriados nacionais (2 anos) por seed via use-case, cadastro de municipais, sugestão de
  feriado prolongado com vaga. Aceite: teste da sugestão para feriado na quinta (emenda) e na segunda. (`haiku`)
- [ ] T2.9 Canal de origem na reserva (automático para WhatsApp/site, escolhido para telefone/Instagram/balcão).
  Aceite: reserva manual sem canal → 400. (`haiku`)
- [ ] T2.6 Expiração de hold: na transação do novo hold, job BullMQ com delay e `cron-holds` como rede de segurança;
  aviso ao contato idempotente. Aceite: hold vencido não bloqueia novo hold mesmo com o cron parado.

## Fase 3 — WhatsApp
> 🤖 Modelo: `sonnet`

- [ ] T3.1 `POST /v1/webhooks/whatsapp`: verificação GET da Meta, HMAC com `rawBody`, fail-closed, 200 imediato,
  job com unique em `meta_message_id`. Aceite: assinatura inválida → 401; mesma mensagem 2× → 1 job; sem segredo,
  boot falha.
- [ ] T3.2 Cliente de envio da Meta (texto, botões ≤ 3, lista, template) com chave de idempotência por envio, conforme
  T0.1. Aceite: retry do job não gera segundo POST ao mock da Meta.
- [ ] T3.3 Motor de conversa: máquina de estados, trava por conversa, caminho Hospedagem até a oferta e o hold
  (H1, H3). Aceite: teste de fluxo completo no mock; duas mensagens simultâneas não corrompem o estado.
- [ ] T3.4 Caminhos Eventos e Restaurante (H1, H2; evento sempre termina em handoff). Aceite: testes de fluxo, e
  todo fim de conversa grava um `outcome`.
- [ ] T3.5 IA para texto livre e pergunta fora do roteiro com `KnowledgeBase`. Aceite: teste de que preço, data e
  disponibilidade nunca saem da IA; sem resposta na base → handoff.
- [ ] T3.6 Handoff: atendente assume, robô cala, devolução; horário de atendimento; pedido de retorno; auditoria.
  Aceite: teste de que o robô não responde conversa assumida; evento de auditoria gravado.
- [ ] T3.7 Templates: confirmação, lembrete de hold, expiração, **retorno do atendente**, cobrança de saldo + caução,
  lembrete de saldo e devolução de caução. Textos no repositório + submissão na WABA (depende de T0.4). Aceite: os 7
  aprovados na Meta.
- [ ] T3.8 Escolha da forma de pagamento na conversa (Pix, cartão, boleto quando permitido) e envio da cobrança.
  Aceite: entrada dentro do prazo mínimo configurado não oferece boleto; cartão recusado mantém o hold.
- [ ] T3.9 Lembretes automáticos (`spec.md` H12): templates, agendamento por job com delay, liga/desliga por tenant.
  Aceite: lembrete desligado não envia; reserva cancelada cancela os lembretes pendentes.

## Fase 4 — Pagamento
> 🤖 Modelo: `sonnet` (T4.6 → `haiku`)

- [ ] T4.1 Cobrança por forma conforme T0.3 (Pix com sinal, cartão total parcelado por link, boleto total), com
  vencimento ligado ao hold e chave de idempotência; webhook do provedor com assinatura. Aceite: retry não cria
  segunda cobrança; webhook repetido não confirma 2×; número de cartão nunca chega à API (teste de contrato).
- [ ] T4.2 Confirmação manual de Pix no painel (fallback), com auditoria. Aceite: teste de rota + auditoria.
- [ ] T4.3 Pagamento tardio (qualquer forma): unidade livre → confirma; ocupada → handoff com estorno indicado.
  Aceite: os dois casos testados.
- [ ] T4.4 Estorno pelo painel (Dono/Financeiro) com valor calculado pela regra de cancelamento, ou carta de crédito
  de 12 meses: Pix e cartão pelo provedor; boleto, dinheiro e transferência só registrados. Aceite: perfil Recepção
  recebe 403; auditoria gravada; carta de crédito usada numa nova reserva abate o valor.
- [ ] T4.4b Saldo + caução: cobrança com a antecedência configurada antes do vencimento (saldo vence N dias úteis antes da chegada), lembretes, saldo
  vencido vai ao atendente; vistoria de saída registra o resultado e devolve a caução por Pix no prazo configurado ou retém com
  motivo e foto (Q18). Aceite: dias úteis com feriado no meio; saldo vencido não cancela; retenção exige motivo.
- [ ] T4.5 Boleto: hold até vencimento + compensação; boleto vencido expira o hold. Chargeback de cartão vira alerta
  para o Financeiro. Aceite: os dois casos testados contra o mock do provedor.
- [ ] T4.6 Registro de pagamento de balcão (débito, dinheiro, transferência) com auditoria. Aceite: Pix/cartão/boleto
  não podem ser lançados à mão (400).
- [ ] T4.7 **H4 ponta a ponta:** conversa → hold → Pix → confirmação; conversa → cartão 6x → confirmação; conversa →
  hold → vencimento → aviso. Aceite: e2e contra mock da Meta e do provedor.

## Fase 5 — Painel
> 🤖 Modelo: `sonnet` (T5.8 → `haiku`)

- [ ] T5.1 Login por código (T0.5), RBAC com os 4 perfis, access token ≤ 15 min, refresh em cookie `HttpOnly`.
  Aceite: e2e de login; Recepção recebe 403 em rota de preço e de estorno.
- [ ] T5.2 Agenda por unidade (mês/semana) com hold, confirmada, bloqueio, evento; barra da tarde da entrada à manhã
  da saída, resumo do dia, linha de ocupação, feriados. Aceite: e2e cria bloqueio e vê na agenda em 375 px.
- [ ] T5.3 Fila de conversas (qualificadas primeiro), conversa ao vivo por WebSocket, assumir/devolver.
  Aceite: e2e assume, responde e devolve.
- [ ] T5.4 Painel do dono: reservas do mês, ocupação, recebido por forma de pagamento, funil por `outcome`.
  Aceite: e2e com seed conhecido mostra os números esperados.
- [ ] T5.5 Lista de reservas com canal, forma de pagamento, parcelas, pago e saldo; filtros; reserva manual com
  canal e pagamento de balcão. Aceite: e2e filtra por canal e por forma.
- [ ] T5.6 Usuários: lista, convite com validade, desativar/reativar, matriz de perfis (leitura), tela de atividade.
  Aceite: e2e convida, o convidado entra, é desativado e perde o acesso na hora.
- [ ] T5.7 Produtos: catálogo por categoria, editar preço (auditado), pausar venda, grade produto × dia (14/30).
  Aceite: e2e muda preço e a nova cotação do robô usa o preço novo; produto pausado some da grade de venda.
- [ ] T5.8 Lembretes: liga/desliga por tipo e canal, com contagem do mês. Aceite: e2e desliga e o job não envia. (`haiku`)

## Fase 6 — Go-live
> 🤖 Modelo: `sonnet`

- [ ] T6.1 ⛔ Railway: projeto `reservada` no workspace AdA Technology, `staging`/`production`, `Postgres`/`Redis`.
  Aceite: projeto aparece em Infra → Custos.
- [ ] T6.2 Purga de retenção (conversas e mensagens além do prazo do `spec.md` §9) em `cron-holds`.
  Aceite: teste apaga só o que passou do prazo.
- [ ] T6.3 Métrica de tempo de primeira resposta (recebido → enviado) no painel do dono. Aceite: e2e com valor do seed.
- [ ] T6.4 Auditoria do `code-standart.md` §15 e `security.md`. Aceite: checklist em `evidence.md`.
- [ ] T6.5 Carga dos dados reais (unidades, preços, FAQ) por seed via use-case; ponta a ponta com o número de teste.
- [ ] T6.6 ⛔ Migração do número do cliente para a API oficial (Q7), com o cliente, em horário combinado.

## Prompt de execução

**Ainda não há prompt de autopilot:** a spec tem `[NEEDS CLARIFICATION]` aberto (`spec.md` §8). Q1, Q3 e Q5 foram
respondidas pelo documento de regras de locação do cliente piloto; Q2, Q11 e Q12 em parte.
O que cada pergunta bloqueia:

- T0.2: Q12, Q17. T0.3: Q6, Q18. T0.4: Q7. T0.5: Q13.
- Fase 2: Q2 (temporada e feriado), Q11b, Q14, Q15, Q16.
- Fase 3: Q4.
- Orçamento: Q9, Q10.

Podem rodar já, sem depender do cliente: **T0.1** (reuso do comandada) e o início de **T0.4** (pedir a verificação
da conta Meta).
