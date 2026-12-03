# Aviso de pagamento do Asaas (webhook por empresa)

Para o pagamento baixar a reserva sozinho, a conta do Asaas da empresa precisa avisar o Reservada. Cada empresa tem **o seu endereço** e **o seu token**; um não vale para a outra.

## Como o dono configura (uma vez, por empresa)

1. No painel: **Empresa > Pagamento > Conexão com o Asaas**. Cole a chave de API, defina um **token do webhook** (mínimo de 32 caracteres, aleatório; guarde-o num cofre de senhas) e clique em **Salvar**.
2. Ainda ali, copie o **Endereço do aviso de pagamento**. Tem a forma `https://<endereço-do-site>/v1/webhooks/payments/asaas/<id-da-empresa>`.
3. No Asaas: **Integrações > Webhooks > Criar webhook** (sandbox e produção são contas separadas, repita nas duas):
   - **URL**: o endereço copiado no passo 2.
   - **Token de autenticação**: o mesmo token do passo 1 (o Asaas o envia no cabeçalho `asaas-access-token`).
   - **Versão da API**: v3. **Fila de sincronização**: ligada (o Asaas guarda e reenvia o que falhar).
   - **Eventos de cobrança**: marque `PAYMENT_CONFIRMED`, `PAYMENT_RECEIVED`, `PAYMENT_REFUNDED`, `PAYMENT_CHARGEBACK_REQUESTED`, `PAYMENT_CHARGEBACK_DISPUTE`, `PAYMENT_DELETED`, `PAYMENT_CREDIT_CARD_CAPTURE_REFUSED`, `PAYMENT_REPROVED_BY_RISK_ANALYSIS` (os demais são aceitos e ignorados).
4. Teste: pague uma cobrança do sandbox; a reserva passa a **confirmada** em poucos segundos e a equipe recebe o aviso "Pagamento recebido".

Sem token guardado a rota **não existe** para a empresa (404): o aviso nunca é aceito sem autenticação. Trocar o token no painel exige trocar também no Asaas.

## O que acontece com cada aviso

| Situação | Resultado |
|---|---|
| Token errado ou ausente | 401. Nada é gravado. 30 erros por minuto no mesmo endereço IP → 429. |
| Empresa sem token guardado, desconhecida ou id malformado | 404, igual nos três casos. |
| Aviso válido | 200 na hora; o aviso é gravado uma vez pelo id do evento do Asaas e enfileirado. Reenvio do mesmo evento → 200 com `duplicate: true`, sem efeito novo. |
| Pagamento aprovado e pré-reserva aguardando | Cobrança `approved`, reserva `confirmed` (auditoria com origem `asaas`), timers `expire_hold` e `create_charge` cancelados, e-mail de confirmação ao hóspede, aviso à equipe. |
| Pagamento aprovado **depois** do prazo (reserva `expired`) | Datas ainda livres: a reserva volta a `confirmed` e a equipe é avisada ("Pagamento tardio: reserva reaberta"). Datas já ocupadas: a reserva **continua expirada**, o pagamento fica registrado e a equipe é avisada para estornar ou combinar outra data. Nunca há estorno automático. |
| Pagamento de reserva cancelada, recusada ou ainda só um pedido | Nada muda na reserva; a equipe é avisada. |
| Cartão recusado (`...CAPTURE_REFUSED`, `...REPROVED...`) | Cobrança `failed`; a pré-reserva **continua segurando as datas** até o prazo. |
| Estorno ou contestação (`PAYMENT_REFUNDED`, `PAYMENT_CHARGEBACK_*`) | Status da cobrança vira `refunded`/`chargeback`; a equipe é avisada. O fluxo de estorno é da T3.7. |

Quando a pré-reserva expira ou é cancelada/recusada, a cobrança Pix/boleto/link ainda aberta é **cancelada no Asaas** por um job (`cancel_charge`), para o hóspede não pagar uma reserva que já não segura as datas.

## Segurança e operação

- O token é comparado em tempo constante sobre resumos de tamanho fixo (SDK `asaas-payment-provider`); a empresa vem do endereço, nunca do corpo do aviso. Um aviso de outra empresa não casa com cobrança desta (o módulo de cobranças sempre filtra por empresa).
- O Asaas não assina nem carimba o aviso: não há janela de tempo para recusar replay. A proteção é a idempotência pelo id do evento (um replay não repete efeito) e o fato de o status da cobrança só avançar.
- Logs e payloads de job levam só ids (reserva, cobrança, evento). Nenhum dado do hóspede, token ou chave.
- Se o processo cair depois de gravar o aviso e antes de enfileirar, a rotina de recuperação do worker (a cada minuto, avisos com mais de 5 minutos) enfileira de novo. Aviso que falha no job (valor divergente, cobrança ainda desconhecida) aparece na lista de falhas da fila e alerta a equipe quando as tentativas acabam.
