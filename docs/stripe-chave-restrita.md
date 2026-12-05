# Chave restrita da Stripe

A Stripe recomenda a chave restrita (`rk_`) no lugar da secreta completa (`sk_`): se ela vazar, o estrago fica limitado
às permissões dadas. O produto aceita as duas (Empresa > Pagamento > Conexão com a Stripe). Crie uma chave por ambiente
(teste e produção) em Stripe > Desenvolvedores > Chaves de API > "Criar chave restrita".

## Permissões que o produto usa

| Recurso na Stripe | Permissão | Para quê |
| --- | --- | --- |
| PaymentIntents | Gravar | criar, confirmar, atualizar e cancelar cobranças (cartão, Pix, boleto) |
| Customers | Gravar | agrupar os cartões salvos de quem escolheu salvar (sem nome nem e-mail) |
| PaymentMethods | Gravar | ler o cartão salvo e soltar (`detach`) o removido |
| Refunds | Gravar | estorno total ou parcial |
| Charges | Ler | estado do pagamento, meio usado e contestação |
| Balance transactions | Ler | taxa e líquido do pagamento (fechamento) |
| Balance | Ler | o teste da conexão (`GET /v1/balance`) |
| Disputes | Ler | avisos de contestação |

Tudo o mais fica em "Nenhuma". O cadastro do endereço do webhook e a chave publicável (`pk_`) não dependem desta chave.

## Como validar

1. Crie a chave restrita no modo de teste, cole em Empresa > Pagamento e rode "Testar conexão".
2. Faça uma reserva de teste por cartão, Pix e boleto, um estorno e a remoção de um cartão salvo.
3. Em `stripe logs tail` (ou Workbench) procure respostas `403`: cada uma é uma permissão que faltou. Acrescente e repita.
4. Só então crie a equivalente em produção. Depois de trocar, expire a chave secreta antiga.

A chave nunca vai para o código, para o git nem para o chat: quem cola é o dono, no painel (fica selada no banco).
