# Segurança — achados e riscos aceitos

Achados priorizados, com data (`security.md` §10).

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

### 2026-12-03 — Resposta do vínculo de conta distingue telefone e e-mail já cadastrados

- `linkAccount` (chamado antes da checagem do cupom) devolve conflito de identidade quando o telefone já tem conta com outro CPF e
  cria a conta quando não tem. É anterior a esta rodada, limitado por `accountFloodLimiter`/`accountLimiter` e pelo bloqueio
  progressivo; não foi alterado aqui. Redesenhar (resposta idêntica nos dois casos) exige decisão de produto.
- E-mail que já pertence a outra conta (telefone ou CPF diferentes) deixou de dar 500 (violação de `guest_accounts_tenant_email_unique`): responde o
  mesmo 409 de identidade do telefone/CPF, para não criar um sinal novo e distinguível.
