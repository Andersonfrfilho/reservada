# reservada

Atendimento por WhatsApp e agenda de reservas para hospedagem rural, restaurante e locação de espaço
para eventos. Produto da Ada Technology, irmão do `comandada`.

Produto genérico: um repositório para todas as empresas, um deploy por empresa. A empresa (nome, marca, fotos, textos,
catálogo) é dado no banco, editável no painel; em desenvolvimento a empresa de demonstração é a **Reservada** (fictícia, com a marca do produto).

## O que faz (fase 1)

- Robô no WhatsApp (API oficial da Meta) faz o primeiro atendimento, qualifica o contato e
  entrega ao atendente humano quando precisa.
- Agenda única de unidades (casa, chalés, espaço de eventos) que impede reserva duplicada no banco.
- Pré-reserva com sinal por Pix; a reserva só confirma com o pagamento conferido.
- Painel para o dono ver agenda, reservas e conversas, e assumir o atendimento.

Fora da fase 1: Booking/Airbnb, nota fiscal, Instagram, site. Ver `specs/001-atendimento-e-reservas/spec.md`.

## Specs

| Spec | Situação |
|---|---|
| [001 — Atendimento e reservas](specs/001-atendimento-e-reservas/spec.md) | Desenho dos Pacotes B e C, com perguntas abertas |
| [002 — Pacote A](specs/002-pacote-a/spec.md) | Implementada; versão de testes local pronta |
| [003 — Migração para os SDKs](specs/003-migracao-sdks/plan.md) | Implementada até a T4.2 (revisão aprovada); falta T4.3 (staging) |
| [004 — Produto genérico](specs/004-produto-generico/spec.md) | Em execução: empresa como dado, marca, pacote da empresa |

## Rodar local

```bash
make install && make dev && make api
```

Painel: http://localhost:4100/painel · Site: http://localhost:4100/ · Docs da API: http://localhost:4100/v1/docs

Importar uma empresa: `make tenant-import PACK=<diretório do pacote> [DATABASE_URL=<url>] [DRY_RUN=1] [CONFIRM=1]` (formato `tenant-pack/v1`; exemplo em
`apps/api/src/infra/database/tenant-packs/reservada/`). O deploy escolhe a empresa por `DEFAULT_TENANT_SLUG`.
Posts de Novidades vão em `news.json` (lista de `{ slug, title, excerpt, body, tags, authorName, coverFile, coverAlt, publishedAt, status }`;
`status` é `published` ou `draft`, `coverFile` é uma imagem do pacote).
Sem `CONFIRM=1` o comando só mostra o destino (host:porta/banco, sem usuário nem senha) e a empresa; com `DRY_RUN=1` simula. Nunca aplica migrations
(recusa banco sem elas: rode `make db-migrate` antes, no mesmo `DATABASE_URL`). `DATABASE_URL` tem de ir **na linha do make**: ele vence o `envs/env.dev`;
exportado só no shell, o include do Makefile o sobrescreve e o comando recusa em vez de gravar no banco errado.

Variável de ambiente `GUEST_IDENTITY_PEPPER` (mín. 32 caracteres, obrigatória fora de `NODE_ENV=test`): chave do HMAC do CPF do hóspede (login por telefone + CPF). Gere com
`openssl rand -hex 32`, guarde fora do repositório e **não troque** em ambiente com contas: trocar invalida todos os logins por CPF existentes.

Variáveis de ambiente (ver `envs/env.example`, validadas no boot por `apps/api/src/config/environment.ts`): `PUBLIC_BASE_URL` (obrigatória; origem pública, usada nos links do robô e nas URLs de mídia),
`SECRET_ENVELOPE_KEY` (32 bytes em base64, `openssl rand -base64 32`; obrigatória fora de `NODE_ENV=test`; cifra o certificado digital A1 e a senha dele; guarde uma segunda cópia fora do ambiente e
**não troque** com certificado já enviado) com `SECRET_ENVELOPE_KEY_ID` (padrão `v1`), `EXTRA_ALLOWED_ORIGINS` e `STATIC_ROOT` (opcionais).
