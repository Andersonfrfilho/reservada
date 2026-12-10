# Asaas em produção — o que configurar

Levantamento de 2026-12-10, depois da aprovação da conta Asaas de produção. Nenhum valor secreto fica neste arquivo.

## Como o Asaas está ligado hoje (staging e código)

O Asaas **não usa variável de ambiente do Railway**. A chave de API e o token do webhook são dados da empresa:
entram pelo painel (Empresa > Pagamento), ficam selados no `secret-envelope` (tabela `company_payment_connections`,
AAD por empresa) e nunca voltam por rota nenhuma.

| Item | Como é hoje |
|---|---|
| Chave de API | Painel > Empresa > Pagamento > conexão Asaas. O ambiente vem do prefixo da chave: `$aact_hmlg_` = sandbox, `$aact_prod_` = produção (`paymentConnection.service.ts`). |
| URL base da API | Sai do ambiente da chave (`ASAAS_API_URL[environment]` do `@adatechnology/asaas-payment-provider`): sandbox `https://api-sandbox.asaas.com/v3`, produção `https://api.asaas.com/v3`. Não há variável. |
| Token do webhook | Gerado pelo próprio sistema (32 bytes, `POST` de gerar token, mostrado uma única vez; só a cópia selada fica). O dono cola esse token no Asaas. |
| URL do webhook | `https://<api>/v1/webhooks/payments/asaas/<companyId>`. Cabeçalho `asaas-access-token`. A empresa vem do endereço, nunca do corpo. Empresa sem token = 404. O painel mostra a URL pronta. |
| Teste da conexão | `GET /finance/balance` (só leitura); resultado fica em `lastTestStatus`. A cobrança só liga com teste `valid` + token do webhook salvo. |
| Roteamento | `bookingRules.paymentGateway = 'asaas'` (padrão do produto). Pix, boleto e cartão vão ao Asaas; Stripe fica para Apple Pay/Google Pay no futuro. |
| Liga/desliga | `bookingRules.isPrepaidBookingEnabled` (padrão `false`; Empresa > Pagamento). |
| Cartão | Digitado no nosso site, só em memória (`docs/pagamentos-cartao-asaas-conformidade.md`). Parcelas sem juros: `cardMaxInstallments` 6, `cardMinInstallmentCents` R$ 100. |
| Pix | Desconto de 3% (`pixDiscountPercent`) aplicado só na cobrança. |
| Estorno parcelado | `POST /installments/:id/refund` (`asaasInstallmentRefund.ts`). **Ainda não conferido no sandbox.** |
| Split | Não usado no código hoje. |
| NFS-e pelo Asaas | Removida do projeto em 2026-12-05. |

Variáveis de ambiente que o Asaas **depende** (já existem para outras partes; só conferir que a produção as tem):
`SECRET_ENVELOPE_KEY` e `SECRET_ENVELOPE_KEY_ID` (sem elas a chave não sela), `PUBLIC_BASE_URL` (monta a URL do webhook mostrada no painel) e `TRUSTED_PROXY_HEADER=x-real-ip` (limite por IP do webhook e do cartão).

## Endereços de produção

- API: `api.sitiodaveinha.com.br` (staging: `api.staging.sitiodaveinha.com.br`).
- Webhook: `https://api.sitiodaveinha.com.br/v1/webhooks/payments/asaas/<id da empresa em produção>`.

## O que falta em produção

Nada de código novo é necessário para ligar o Asaas. Falta configuração e conferência:

1. **Do Anderson/Douglas (no Asaas):** chave de API de produção (`$aact_prod_…`) gerada em Integrações > Chaves de API.
   Em Integrações > Segurança, liberar o que a conta bloqueia por padrão e conferir a lista de IPs permitidos, se houver.
2. **No painel de produção** (Empresa > Pagamento): colar a chave, clicar em testar (precisa dar `valid`, ambiente `production`),
   gerar o token do webhook.
3. **No Asaas de produção:** criar o webhook com a URL acima, o token gerado, **fila sequencial ligada**, e-mail de alerta
   e eventos de cobrança (`PAYMENT_*`). O Asaas pausa a fila depois de 15 falhas seguidas.
4. **Liberações da conta Asaas:** confirmar com o suporte (a) cartão de crédito habilitado, (b) parcelamento até 6x,
   (c) boleto e Pix, (d) pagador estrangeiro, se o hóspede estrangeiro for pagar pelo Asaas (a doc não diz a taxa).
5. **Variáveis do Railway (produção):** conferir por nome, sem imprimir valor, que `api` tem `SECRET_ENVELOPE_KEY`,
   `SECRET_ENVELOPE_KEY_ID`, `PUBLIC_BASE_URL` e `TRUSTED_PROXY_HEADER`, e que a chave do envelope de produção é própria
   (não a do staging).
6. **Dados da empresa em produção:** `isPrepaidBookingEnabled` (só no fim, depois do teste), regras de parcelas, Pix com
   desconto, caução (`securityDeposit`).
7. **Revisão de segurança do cartão digitado** (`rules/security.md`) e decisão sobre o escopo PCI, exigidas pelo
   documento de conformidade antes da produção. Estorno parcelado ainda sem teste no sandbox.
8. **Teste real de ponta a ponta** com valor baixo: Pix de R$ 1 a R$ 5, depois cartão e estorno, conferindo a baixa pelo
   webhook e o item "recebido" no Fechamento.
9. **Monitoramento:** conferir o painel Pagamentos > avisos do webhook e o Sentry depois do primeiro pagamento.

## Ordem de execução sugerida

1 → 2 → 3 → teste (item 8 com Pix) → 4/7 → ligar `isPrepaidBookingEnabled` por último.
Qualquer gravação em produção (chave, token, variáveis, chave `isPrepaidBookingEnabled`) só com ok explícito do Anderson.
