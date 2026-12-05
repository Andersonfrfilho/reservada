# Segurança — achados, exceções e riscos aceitos

Achados de segurança do Reservada, com data (regra `security.md` §10). Exceção aceita no CI fica aqui com o motivo e
o que a encerra.

## Exceções da auditoria de dependências

| Desde | Aviso | Severidade | Por que está aceito | O que encerra |
|---|---|---|---|---|
| 2026-12-02 | [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) — zod < 4.6.6 pode esgotar memória ao validar coleções grandes com limite | alta | O produto já usa zod 4.6.7; o aviso vem do zod 3.25.76 exigido pelos contratos dos SDKs da casa (`@adatechnology/*-contracts`, `zod@^3`), e o zod 3 não tem versão corrigida. Entrada externa validada por esses contratos passa antes pelo limite de corpo do servidor. | Migrar os contratos dos SDKs para zod 4 (PR na lib, com ok do dono) e tirar `--ignore` de `AUDIT_EXCEPTIONS` no `.github/workflows/ci-deploy.yml`. |

## Riscos residuais aceitos

### 2026-12-03 — Oferta automática mostrada a preço cheio revela que o contato já a usou

- **O quê:** na cotação e no pedido públicos, um contato que já usou o desconto (uma vez por pessoa) vê o preço cheio, sem a oferta
  automática. Quem digita telefone/e-mail de terceiros pode, comparando com o preço de outro contato, inferir que aquele contato tem
  uma reserva com desconto.
- **Já fechado:** cupom **digitado** no canal `site` responde igual a cupom inválido (mesmo código, status e mensagem), tanto na
  cotação quanto no pedido de reserva; painel e WhatsApp mantêm a mensagem específica.
- **Por que aceito:** o hóspede precisa ver o preço real; o pedido cria uma reserva e é limitado por IP (`requestLimiter`); o dado
  vazado é só "este contato já usou uma oferta", sem nome, valor ou datas.
- **Revisar se:** a oferta passar a ter valor alto ou o limite por IP for relaxado.

### 2026-12-05 — Cotação com o contato digitado revela que o contato já usou o cupom digitado

- **O quê:** a cotação pública aceita `contact` (telefone e/ou e-mail que o visitante já digitou no formulário) e, junto de um cupom
  digitado, diz "Este desconto já foi usado por você em outra reserva" quando esse contato já tem reserva aberta com desconto.
  Quem conhece um código e digita o contato de terceiros descobre que aquele contato usou o desconto.
- **Por que aceito (pedido do dono):** o hóspede via o desconto aplicado na estimativa e só era recusado ao enviar; agora o aviso vem
  na hora, no campo do cupom. O dado revelado é só "este contato já usou o cupom", sem nome, valor ou datas; a cotação com cupom
  tem o mesmo limite apertado da conferência de cupom (`couponLimiter`, por IP) e, com contato, mais um de 10 por hora por IP
  (`couponWithContactLimiter`, 2026-12-05), os dois contados no Postgres (não zeram com reinício nem variam por instância). Sem `contact` (ou com telefone/e-mail incompletos)
  a cotação continua igual a de antes e a recusa do cupom digitado segue idêntica a de cupom inválido.
- **Revisar se:** o desconto passar a ter valor alto, o código for público e muito divulgado, ou o limite por IP for relaxado.

### 2026-12-05 — Revisão do fluxo de pagamento (o que foi fechado e o que sobra)

- **Rota de status** (`GET /v1/public/:slug/reservation-requests/:code/status`): só leitura, exige o token HMAC daquela reserva (4 h);
  token de outra reserva, forjado, vencido ou com sobra no fim = 404 igual ao de código inexistente; não há outro verbo na rota. O
  formato do token agora é conferido por inteiro (`<segundos>.<64 hex>`). Teste: `paymentSecurityGuards.test.ts`.
- **Limites persistentes:** pedido de reserva, status do pagamento, cupom (conferência, cotação e captação) contam em
  `rate_limit_buckets` (chave só como SHA-256, janela fixa alinhada ao relógio). Os demais limites seguem em memória.
- **Agenda bloqueada sem pagar:** pré-reserva do site dura 60 min por padrão e cada conexão (IP) mantém no máximo
  `bookingRules.maxActiveHoldsPerIp` (padrão 4) pré-reservas do site aguardando pagamento, além do limite por contato.
- **Captcha opcional:** Cloudflare Turnstile no formulário de reserva quando `TURNSTILE_SITE_KEY`/`TURNSTILE_SECRET_KEY` existem.
  Token recusado = 400; Cloudflare fora do ar deixa passar (log + Sentry), porque o hóspede não pode perder a reserva por um terceiro.
- **Sobra:** quem troca de IP (rede móvel, VPN) ainda consegue segurar datas por 60 min com vários telefones; o captcha ligado é a
  defesa para isso. O teto por IP pode atingir uma família ou escritório atrás do mesmo IP (o dono ajusta no painel).

### 2026-12-03 — Resposta do vínculo de conta distingue telefone e e-mail já cadastrados

- `linkAccount` (chamado antes da checagem do cupom) devolve conflito de identidade quando o telefone já tem conta com outro CPF e
  cria a conta quando não tem. É anterior a esta rodada, limitado por `accountFloodLimiter`/`accountLimiter` e pelo bloqueio
  progressivo; não foi alterado aqui. Redesenhar (resposta idêntica nos dois casos) exige decisão de produto.
- E-mail que já pertence a outra conta (telefone ou CPF diferentes) deixou de dar 500 (violação de `guest_accounts_tenant_email_unique`): responde o
  mesmo 409 de identidade do telefone/CPF, para não criar um sinal novo e distinguível.
- **Risco aceito (2026-12-03):** a existência de um e-mail continua inferível. Com um telefone novo, um e-mail já cadastrado responde
  409 e um e-mail livre cria a conta e responde 201. Esse caminho é limitado só por `accountFloodLimiter`/`accountLimiter`, não pelo
  bloqueio progressivo (que só conta falha de CPF em telefone já cadastrado). Fechar de vez exige resposta idêntica nos dois casos
  (por exemplo, e-mail de confirmação em ambos), decisão de produto.
- A mensagem do 409 é única e neutra para telefone, CPF e e-mail (`GUEST_IDENTITY_CONFLICT`), sem apontar campo; só a classificação
  pela constraint `guest_accounts_tenant_email_unique` a dispara, qualquer outra violação única volta como erro.
