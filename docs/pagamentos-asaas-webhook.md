# Aviso de pagamento do Asaas (webhook por empresa)

Para o pagamento baixar a reserva sozinho, a conta do Asaas da empresa precisa avisar o Reservada. Cada empresa tem **o seu endereço** e **o seu token**; um não vale para a outra.

## Como o dono configura (uma vez, por empresa)

1. No painel: **Empresa > Pagamento > Conexão com o Asaas**. Cole a chave de API e clique em **Salvar**. Depois clique em **Gerar token**: o servidor cria um token aleatório de 32 bytes (base64url, 43 caracteres), guarda só a cópia cifrada e mostra o valor **uma única vez**, para você copiar e colar no Asaas (passo 3). Não volta a ser mostrado; **Gerar novo token** substitui o anterior na hora (o Asaas passa a ser recusado até receber o novo) e fica na auditoria sem o valor. Tokens já guardados continuam valendo.
2. Ainda ali, copie o **Endereço do aviso de pagamento**. Tem a forma `https://<endereço-do-site>/v1/webhooks/payments/asaas/<id-da-empresa>`.
3. No Asaas: **Integrações > Webhooks > Criar webhook** (sandbox e produção são contas separadas, repita nas duas):
   - **URL**: o endereço copiado no passo 2.
   - **Token de autenticação**: o mesmo token do passo 1 (o Asaas o envia no cabeçalho `asaas-access-token`).
   - **Versão da API**: v3. **Fila de sincronização**: ligada (o Asaas guarda e reenvia o que falhar).
   - **Eventos de cobrança**: marque `PAYMENT_CONFIRMED`, `PAYMENT_RECEIVED`, `PAYMENT_REFUNDED`, `PAYMENT_CHARGEBACK_REQUESTED`, `PAYMENT_CHARGEBACK_DISPUTE`, `PAYMENT_DELETED`, `PAYMENT_CREDIT_CARD_CAPTURE_REFUSED`, `PAYMENT_REPROVED_BY_RISK_ANALYSIS` (os demais são aceitos e ignorados).
   - **Eventos de nota fiscal** (NFS-e, M6): marque também `INVOICE_CREATED`, `INVOICE_SYNCHRONIZED`, `INVOICE_AUTHORIZED`, `INVOICE_CANCELED`, `INVOICE_CANCELLATION_DENIED` e `INVOICE_ERROR` no mesmo webhook. O aviso só faz o sistema consultar a nota no Asaas de novo (o conteúdo do aviso nunca é usado); sem eles a nota se atualiza pela consulta periódica.
4. Teste: pague uma cobrança do sandbox; a reserva passa a **confirmada** em poucos segundos e a equipe recebe o aviso "Pagamento recebido".

Sem token guardado a rota **não existe** para a empresa (404): o aviso nunca é aceito sem autenticação. Trocar o token no painel exige trocar também no Asaas.

### Obrigatório em staging e produção: `TRUSTED_PROXY_HEADER`

O limite de tentativas com token errado é por endereço IP. Atrás do proxy do Railway, sem `TRUSTED_PROXY_HEADER` (`x-real-ip` ou `x-forwarded-for`), todo cliente aparece com o IP do proxy: um atacante gasta o limite de todos e o próprio Asaas passa a receber 429. O serviço avisa no log ao subir com `NODE_ENV=production` e `TRUSTED_PROXY_HEADER=none` (staging também roda com `NODE_ENV=production`). **A variável precisa estar definida nos serviços `api` de staging e de produção** (decisão de infraestrutura, não alterada por esta mudança). O limite é consultado **antes** de qualquer trabalho: endereço que já gastou 30 tentativas erradas na janela recebe 429 mesmo com o token certo; só um 401 gasta o limite.

## O que acontece com cada aviso

| Situação | Resultado |
|---|---|
| Token errado ou ausente | 401. Nada é gravado. Depois de 30 erros por minuto no mesmo endereço IP, o endereço recebe 429 antes de qualquer consulta, mesmo com o token certo. |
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
- **O Asaas tem a palavra final.** O aviso é só uma afirmação (o token pode vazar). Antes de confirmar a reserva o worker consulta `GET /payments/{id}` no Asaas da empresa, com a chave dela, e exige: status `RECEIVED`, `CONFIRMED` ou `RECEIVED_IN_CASH` (para `PAYMENT_RECEIVED`, só `RECEIVED` ou `RECEIVED_IN_CASH`); valor igual ou maior que o da cobrança; e a mesma referência da cobrança (pagamento de link de cartão: o mesmo link). Se o Asaas não confirma, a reserva **não** é confirmada, a equipe é avisada uma vez ("Aviso de pagamento não confirmado no Asaas") e o aviso fica pendente para nova tentativa. Se o Asaas não puder ser consultado (rede, 5xx), é só nova tentativa, sem alerta.
- **Recuperação** (worker, a cada minuto, uma instância por vez por trava consultiva do Postgres): reprocessa avisos gravados e nunca tratados (mais de 5 minutos), sem cobrança correspondente, falhos e aplicados cuja reserva não foi atualizada. Espera crescente entre tentativas (2^n minutos, até 6 h) e **teto de 10 tentativas**; ao chegar no teto a equipe é avisada **uma vez** ("Um aviso de pagamento não pôde ser processado") e dali em diante só uma pessoa o move. Valor divergente (menor que o da cobrança) nunca é repetido sozinho. Um aviso falso que o Asaas não confirma e depois vira pagamento real se resolve numa nova tentativa; passado o teto, pelo reprocesso manual.
- **Avisos parados e reprocesso** (dono e gerente, `settings:manage`; a tela é da T3.8): `GET /v1/payments/webhook-events` (por padrão só os que pedem atenção; `?scope=all` para todos) devolve estado, motivo em linguagem simples, tentativas e se desistiu; `POST /v1/payments/webhook-events/:eventId/reprocess` e `POST /v1/payments/webhook-events/reprocess` (corpo opcional `{ eventIds }`, até 50; sem corpo, todos os pendentes) devolvem um resumo por aviso (`settled`, `not_settled`, `not_found`). Cada aviso reprocessado grava auditoria com ator, alvo, IP e hora (estado antes e depois). Só os avisos da empresa do token; de outra empresa responde 404/`not_found`.

## Decisão do dono (2026-12-03): aprovado não é compensado

`PAYMENT_CONFIRMED` (pagamento aprovado, dinheiro ainda não compensou: é o caso do **cartão**) **não confirma** a reserva. Ela vai de "Aguardando pagamento" para **"Em confirmação"** (`payment_confirming`): as datas seguem bloqueadas como numa pré-reserva e numa confirmada, o prazo do sinal deixa de correr (o job `expire_hold` é cancelado, a reserva não expira) e a equipe e o hóspede são avisados ("pagamento aprovado, aguardando compensação"). Só `PAYMENT_RECEIVED` (compensado; inclui `RECEIVED_IN_CASH`), **verificado no Asaas**, confirma a reserva.

- **Verificação:** um `PAYMENT_RECEIVED` só vale se o Asaas disser `RECEIVED` ou `RECEIVED_IN_CASH` (um `CONFIRMED` ali não basta); um `PAYMENT_CONFIRMED` vale com `CONFIRMED`, `RECEIVED` ou `RECEIVED_IN_CASH`. Valor e vínculo com a cobrança como antes.
- **Pix e boleto** costumam chegar direto como `PAYMENT_RECEIVED`: a reserva vai de "Aguardando pagamento" a "Confirmada" sem passar por "Em confirmação".
- **Fora de ordem e repetido:** `PAYMENT_RECEIVED` antes de `PAYMENT_CONFIRMED` confirma; o `PAYMENT_CONFIRMED` que chega depois não muda nada. Aviso repetido (mesmo id ou outro do mesmo tipo) não repete efeito nem aviso à equipe.
- **Cobrança no módulo:** o módulo de cobranças funde os dois avisos numa aprovação (`approved`) e ignora o segundo; o produto distingue os dois pelo tipo do aviso guardado (`providerEventType`) e acompanha a compensação na reserva.
- **Pagamento tardio (D1):** vale a mesma regra para `payment_confirming`: prazo vencido e datas livres, a reserva volta como "Em confirmação" (aviso "Pagamento tardio aprovado"); datas já ocupadas, fica expirada e a equipe é avisada para estornar (nunca estorno automático).
- **Estorno ou contestação enquanto "Em confirmação":** a cobrança vira `refunded`/`chargeback`, a reserva **não** é cancelada sozinha (mesma regra de uma confirmada) e fica "Em confirmação" com as datas bloqueadas; a equipe recebe o aviso "Pagamento em confirmação foi estornado ou contestado" e decide (cancelar ou combinar novo pagamento). A tela de estorno é da T3.7.
- **Prazo no cartão:** o Asaas compensa o cartão cerca de 30 dias depois da aprovação; nesse tempo a reserva fica "Em confirmação". A equipe pode confirmar à mão pelo painel se decidir não esperar.
