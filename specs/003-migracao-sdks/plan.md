# Spec 003 — Migrar o Reservada para os SDKs da casa (rascunho)

> Criada em 2026-11-25 a partir do levantamento de `adatechnology-packages`. Regra do Anderson (2026-11-25): os SDKs
> servem a qualquer app; nada do cliente piloto ou do Reservada entra neles — só configuração, extensão por portas e melhorias
> gerais. Decisão de prazo pendente com o Anderson; a recomendação é entregar com o código atual e migrar depois.

## 1. Mapa pacote → recurso do Reservada

| Pacote | Assume | Como | Esforço |
|---|---|---|---|
| `meta-whatsapp-provider` | Envio à Meta | Já em uso | 0 |
| `meta-whatsapp-contracts` | Limites de botão/lista | Trocar as constantes próprias | 1 h |
| `meta-whatsapp-module` | Webhook, histórico, assumir/devolver, janela de 24 h, SSE | `flowEngine` desligado; o motor do Reservada roda no hook `onMessageReceived`; nonce store e fila por porta, em Postgres | 20–28 h |
| `conversations-ui` | Tela de conversas, simulador, respostas rápidas | Adaptador de API (o do comandada tem ~300 linhas) | 12–18 h |
| `user-module` + `user-ui` | Login e usuários da equipe | Perfis passados por prop; Keycloak é opcional | 10–14 h |
| `notification-module` | Textos do robô e resposta sugerida como modelos versionados | Fila em processo (sem Redis) | 8–12 h |
| `catalog-module` + `products-ui` | Cardápio e pacotes | Depois das melhorias gerais abaixo | 14–20 h |
| `customer-module` | Contatos do WhatsApp | Opcional no Pacote A | 6–8 h |
| `scheduling-*` | Agenda do Pacote B | Não serve ao Pacote A (bloqueia pedido pendente; fora do escopo do Pacote A) | — |

Fica no Reservada (lógica de produto): menu e fluxos do robô, FAQ por palavra-chave, pedidos antecipados, pedidos de
reserva e área do hóspede (até a separação de públicos no `user-module`).

## 2. Melhorias gerais propostas nos SDKs (úteis para qualquer app)

- **meta-whatsapp-module:** migrations também no formato clássico (`meta/_journal.json`), como o `notification-module`
  já faz; adaptador de canal injetável (permite simulador/sandbox sem a Meta); linha de lista com descrição e várias
  seções; `sendInteractive` (botões/lista) no caso de uso de envio, gravando no histórico e validando os limites;
  hook opcional de troca de modo com o autor, para auditoria.
- **user-module:** política de bloqueio por tentativas com evento para auditoria; rota de admin para mudar perfil e
  ativar/desativar; nome e caminho do cookie de refresh configuráveis; cadastro próprio opcional com perfil definido
  pelo app; separação por "público" (equipe × clientes) na mesma empresa.
- **catalog-module:** preço opcional ("sob consulta"); agenda de disponibilidade genérica (dias da semana + janela de
  horário + fuso); `attributes` jsonb como o `customer-module`.
- **scheduling-module (para o Pacote B):** reserva "pedido" que não segura capacidade até confirmar; reservas por
  intervalo de datas / dia inteiro.
- **notification-module:** metadados de modelo para editores (rótulo, descrição, variáveis declaradas) — a conferir.

## 3. Ordem recomendada (depois da entrega do Pacote A)

1. PRs gerais nos SDKs (meta-whatsapp-module e user-module primeiro), com revisão e publicação.
2. `meta-whatsapp-module` na API, migrando as conversas e mensagens existentes.
3. `conversations-ui` no painel.
4. `user-module` + `user-ui` para a equipe.
5. `notification-module` para os textos do robô.
6. `catalog-module` + `customer-module`, depois das melhorias de preço, agenda e atributos.
7. `scheduling-module` junto com a agenda do Pacote B.

Total estimado: 100–140 h, mais os ciclos de revisão e publicação dos pacotes.

## 4. Riscos

- Nenhum app hoje roda o `meta-whatsapp-module` em `Bun.serve` sem Redis: o Reservada seria o primeiro.
- O formato de migrations do `meta-whatsapp-module` provavelmente não roda no drizzle 0.45 (não testado).
- Migração de dados das tabelas próprias (conversas, mensagens, usuários) com o sistema em uso.

## Decisão T3.2 — Área do hóspede (2026-11-26): MANTER a atual
Pergunta: passar o hóspede para o `user-module` 0.4.0 (público `guest`, `signUp`) ou manter `guest_accounts` + `guest_sessions`?

O que o 0.4.0 cobre, e é seguro: `audience` por instância (o índice único, toda leitura e toda escrita levam o público; o `aud` do JWT
muda; refresh de um público não abre sessão no outro), `lockout` com hooks e `signUp` com perfil fixado pelo app. A separação equipe × hóspede
na mesma empresa estaria resolvida. Mesmo assim, migrar hoje **não é viável sem mudar comportamento visível ou sem migration destrutiva**:

1. **Telefone e dados do hóspede.** `user.users` não tem telefone nem atributos livres (`UserProfile`: id, e-mail, nome, perfil, empresa,
   ativo). A área do hóspede mostra o telefone, o pré-reserva o usa e `GuestMe` o devolve. Exigiria tabela própria ao lado, a mesma
   `guest_accounts` com outro nome.
2. **Modelo de sessão.** O hóspede tem cookie opaco de 30 dias (`reservada_guest`, `Path=/v1/public`) e o site só conhece cookie. O módulo
   entrega token de acesso JWT (15 min) + cookie de refresh em `/auth/*`: o site precisaria guardar o token em memória, renovar e mudar o
   contrato `/v1/public/:slug/guests*` (`api-contract.md`). É mudança visível e de contrato, fora do "sem mudar comportamento".
3. **Dados existentes e FK.** `reservations.guest_account_id` aponta para `guest_accounts`. Migrar contas para `user.users` pede copiar as
   linhas (os hashes são `Bun.password`, compatíveis nos dois lados), remapear os ids e trocar a FK; aposentar as tabelas é `DROP`, e migration
   destrutiva só com OK do dono. Mantendo as duas fontes, o risco é maior que o ganho.
4. **Sem ganho de segurança.** O código atual já tem o que o módulo ofereceria: bloqueio após 5 tentativas (15 min, `UPDATE` atômico), hash
   com verificação fantasma contra enumeração por tempo, cookie `HttpOnly` com caminho próprio, e nenhuma ligação com a identidade da equipe
   (equipe é JWT do módulo `staff`; hóspede não tem JWT). Provado por testes novos (`guestAudience.test.ts`).

Mudaria a decisão: o `user-module` oferecer atributos por usuário (ou telefone) e sessão por cookie opaco, ou o Anderson aprovar a mudança de
contrato do site e a migration de dados. Lacunas gerais registradas em `design-fase1.md` (22 e 23); nada do cliente piloto entra no SDK.

## Decisão: login do hóspede por telefone + CPF (2026-11-26, dono)
Substitui o login provisório e-mail/senha. Conta criada na pré-reserva (nome, telefone, CPF; e-mail opcional). Login = telefone + CPF, só leitura das
próprias reservas. Migration aditiva `0011` (`email`/`password_hash` anuláveis, `cpf_hash`, `cpf_last_digits`, índice único parcial tenant+telefone).
Contas e-mail/senha existentes: linhas mantidas, **sem entrada pela tela** (sem CPF não há como migrá-las; o hóspede refaz o acesso por uma nova
pré-reserva). Segurança: HMAC com pepper de ambiente (sem criptografia de coluna, regra da casa), `timingSafeEqual` sobre digests, resposta única
"Telefone ou CPF não conferem", bloqueio por telefone (conta existente ou não), limite por IP e IP+telefone. Risco aceito: telefone e CPF são
semipúblicos; mitigado pelo bloqueio e por expor só dados do próprio hóspede. O bloqueio por telefone permite negar o login de um hóspede por 15 min.

## Decisão: migrations destrutivas (T4.2, 2026-11-26)

Decidido pelo Anderson: **aceita-se perder o histórico de conversas e mensagens** do Pacote A (tabelas próprias
`conversations`, `messages`, `inbound_messages`, derrubadas pela `0002_sdk_whatsapp`). Não há conversa real ainda; o
robô recomeça cada contato do zero. Equipe (`0003`), cardápio/pacotes/fotos (`0004`) e textos editados do robô
(`0005`, com as variáveis traduzidas) são copiados com os mesmos ids; as tabelas de origem saem depois da cópia.

Roteiro obrigatório em qualquer banco com dados (T4.3 e produção):
1. **Antes:** `pg_dump -Fc` do banco inteiro, guardado fora do Railway (nome com data e commit), e conferir que o
   arquivo restaura (`pg_restore --list`).
2. Deploy da branch; as migrations 0002–0006 rodam no boot. Conferir: login da equipe, cardápio e pacotes no painel,
   Robô → Textos com os textos editados, simulador/WhatsApp respondendo.
3. Passos de "Bancos existentes" do `evidence.md` (grafos afetados recriados pelo seed).
4. **Volta:** parar o serviço, `pg_restore --clean --if-exists` do dump do passo 1 num banco novo (ou no mesmo, vazio),
   e redeploy do commit do `main` anterior ao merge. Nada das tabelas do SDK precisa ser preservado na volta.
