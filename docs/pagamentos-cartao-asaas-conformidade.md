# Cartão digitado no nosso site (Asaas): exceção de conformidade

Data: 2026-12-08. Decisão registrada: Anderson Fernandes, pelo cartão de decisão da conversa do projeto
("Formulário no nosso site"), depois de avisado do impacto abaixo.

## O que muda
- A Stripe recebe o cartão direto do navegador (Payment Element): o número nunca passa pelo nosso servidor.
- A API do Asaas não oferece chave pública nem tokenização no navegador: `POST /v3/creditCard/tokenizeCreditCard` e a
  cobrança com cartão usam a chave secreta e o IP do comprador (`remoteIp`), então o cartão digitado passa pela memória
  da nossa API a cada pagamento (e na tokenização).

## Impacto (PCI DSS)
O produto sai do escopo mais leve (SAQ A, só redireciona/embute a Stripe) para um escopo maior (SAQ A-EP ou SAQ D,
a confirmar com o adquirente/assessor), para o fluxo do Asaas. A Stripe (Apple Pay e Google Pay) continua fora desse escopo.

## Salvaguardas obrigatórias
1. Só em memória: número e CVV nunca vão a banco, fila, log, auditoria, Sentry nem mensagem de erro.
2. Só por HTTPS; rota própria com corpo fora de qualquer registro de requisição.
3. CVV nunca guardado. Depois da primeira cobrança só o token do Asaas fica salvo, cifrado (secret-envelope).
4. Limite de tentativas persistente por IP e por reserva (card testing).
5. Erros genéricos: nunca repetir o conteúdo enviado; log só com ids e códigos.
6. Revisão de segurança antes de produção (`rules/security.md`); produção só com OK explícito do Anderson.
