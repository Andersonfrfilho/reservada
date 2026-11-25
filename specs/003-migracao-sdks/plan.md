# Spec 003 — Migrar o Reservada para os SDKs da casa (rascunho)

> Criada em 2026-11-25 a partir do levantamento de `adatechnology-packages`. Regra do Anderson (2026-11-25): os SDKs
> servem a qualquer app; nada do Sítio ou do Reservada entra neles — só configuração, extensão por portas e melhorias
> gerais. Decisão de data pendente com o Anderson; a recomendação é entregar 03/12 com o código atual e migrar depois.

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
| `scheduling-*` | Agenda do Pacote B | Não serve ao Pacote A (bloqueia pedido pendente; Cláusula 1.9) | — |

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

## 3. Ordem recomendada (depois de 03/12)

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
