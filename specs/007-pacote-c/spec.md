# Spec 007 — Pacote C: reservas pagas, portais, pós-venda e nota fiscal

> Fonte do escopo: aditivo nº 1 do cliente piloto (evolução do Pacote A para o C, assinado em 2026-12-01) e a
> proposta comercial. Esta spec substitui o roteiro M1–M5 combinado no chat em 2026-12-02 (não ficou em arquivo).
> Produto genérico: nada da empresa entra aqui; regras e textos são configuração por empresa.
> Spec 001 continua como desenho de referência; onde as duas divergem, vale esta.

## 1. Decisões já tomadas

| Tema | Decisão | Quando |
|---|---|---|
| Provedor de pagamento | **Asaas** (Pix, boleto, cartão parcelado por link, pré-autorização para caução, estorno, NFS-e) | 2026-12-02 |
| Portais (Booking, Airbnb, Expedia, Decolar) | **Beds24 API V2**, atrás de uma porta `ChannelManager` (troca por Channex quando houver ~5 pousadas) | 2026-12-02 |
| Pós-venda | Duas linhas por Evolution API (`evolution-whatsapp-provider`), separadas do número oficial (Meta) | aditivo 1.5 |
| Nota fiscal | NFS-e pela API do Asaas, a partir dos pagamentos registrados; `fiscal-provider` só se o Asaas não atender o município | 2026-12-02 |
| Fila e agendamento | Postgres (`FOR UPDATE SKIP LOCKED` + lease), sem Redis — `code-standart.md` §18 | herdado |

## 2. O que entra (aditivo, cláusulas 1.2 a 1.6)

### H1 — Pré-reserva paga com prazo (1.2 c, d)
A pessoa escolhe pacote e datas (site, robô ou balcão) e recebe a pré-reserva com valor e prazo de pagamento. Enquanto
o prazo corre, **a data fica bloqueada** para qualquer outro pedido. Pago o sinal (ou o total), a reserva confirma
sozinha. Vencido o prazo sem pagamento, a data volta a ficar livre e a pessoa é avisada. O pedido "sob consulta"
(evento) continua passando pela equipe, que gera a cobrança quando aprovar.

### H2 — Preço pela data (1.2 b)
O preço vem do pacote, da temporada e do **feriado** (nacional + municipal cadastrado), não mais só "estimado".
A equipe pode ajustar o valor antes de gerar a cobrança, com auditoria (antes/depois).

### H3 — Pagamentos (1.3)
Pix com baixa automática; cartão de crédito parcelado e débito por link do Asaas (o número do cartão nunca passa pelo
sistema); boleto quando a entrada está a mais de N dias (configurável); registro manual de balcão (débito, dinheiro,
transferência com comprovante); sinal e saldo, com cobrança do saldo N dias antes da entrada e lembretes; caução com
devolução registrada; cupom abatendo o valor cobrado. Estorno calculado pela regra de cancelamento e **aprovado por
uma pessoa** (5.2 d). Tudo com status visível, reenvio e auditoria (§18).

### H4 — Agenda única e painel do dono (1.2 a, h)
Grade unidades × dias com pré-reserva, confirmada, bloqueio, portais e feriados. Painel do dono passa a mostrar valor
recebido por forma de pagamento, a receber, e conversão (contatos → pré-reserva → paga).

### H5 — Área do hóspede (1.2 f) e chat no site (1.2 e)
O hóspede vê e paga sinal/saldo pela área, baixa comprovantes e documentos (bucket privado, link assinado). O site
ganha o chat com o mesmo robô do WhatsApp, consultando a mesma agenda.

### H6 — Catálogo com disponibilidade (1.2 g)
Extras e restaurante com capacidade por dia/turno e pausa de venda; o robô e o site só oferecem o que tem vaga.

### H7 — Portais pela Beds24 (1.4 revisto)
Disponibilidade e preço do Reservada vão para a Beds24, que distribui aos portais; reservas feitas nos portais chegam
por webhook e **ocupam a agenda** (mesma constraint de exclusão). Conflito (data vendida nos dois lados) vira alerta à
equipe. O cadastro dos anúncios nos portais continua com a empresa.

### H8 — Pós-venda (1.5)
Lembretes antes da entrada (saldo, horário, como chegar, regras), boas-vindas, despedida, pedido de avaliação no
Google, pesquisa de satisfação com resultado no painel, cupom de retorno e histórico do hóspede. Envio pelas linhas
Evolution, só para quem tem reserva, com intervalo entre envios e opção de não receber mais.

### H9 — NFS-e (1.6)
Emissão a partir dos pagamentos confirmados (automática ou por botão, configurável), cancelamento e PDF/XML no painel
e na área do hóspede.

## 3. Fora (aditivo 1.7)
Instagram/Facebook, campanhas, site novo, assinatura digital do contrato do hóspede, checklist de vistoria (a
caução registra só valor e motivo), maquininha integrada.

## 4. Regras configuráveis por empresa (padrões a confirmar com o cliente)

| Regra | Padrão proposto |
|---|---|
| Prazo da pré-reserva | Pix/cartão 2 h no robô e 24 h no site; boleto até o vencimento + 3 dias úteis |
| Sinal | 50% do total (pacote pode sobrescrever) |
| Saldo | vence 7 dias antes da entrada; lembrete 3 dias antes do vencimento |
| Boleto | só com entrada a 10+ dias |
| Caução | por pacote; pré-autorização no cartão quando a estadia cabe em 7 dias, senão Pix devolvido |
| Cancelamento | faixas de dias × % devolvido (spec 001 Q11) |

## 5. O que precisamos do cliente (aditivo 2.2 ii — prazo de 10 dias da data de início)

1. Conta Asaas da empresa (sandbox já serve para o desenvolvimento) e chave de API.
2. Conta Beds24 (teste grátis) com os quartos; depois a conexão dos portais pelo próprio cliente.
3. Tabela de preços por data, temporada e feriado; regras de sinal, saldo, caução e cancelamento (§4).
4. Textos e regras do pós-venda; link de avaliação do Google.
5. Dados fiscais (regime, inscrição municipal, código de serviço) e a NFS-e habilitada no Asaas.
6. As 2 linhas de WhatsApp do pós-venda (teste e produção).

## 6. Pendências comerciais (não bloqueiam o código)

- **Cláusula 1.4 do aditivo fala em iCal**; o combinado agora é Beds24 com preço e disponibilidade. Registrar por
  escrito (e-mail ou aditivo nº 2) que a troca é melhoria sem custo de implantação.
- **Mensalidade da Beds24 (~R$ 125/mês)**: pela cláusula 4.1 é custo de terceiro do cliente; confirmar por escrito.
- Prazo da versão testável: 56 dias da data de início (2.2). Com início em 2026-12-02, **2027-01-27**.

## 7. Critérios de aceite da versão testável

- Pré-reserva pelo site e pelo robô → Pix no sandbox → confirmada sozinha; prazo vencido → data livre + aviso.
- Cartão 6x pelo link sandbox → confirmada; boleto → confirmada na compensação simulada.
- 20 pedidos simultâneos na mesma data → 1 pré-reserva, 19 recusas.
- Reserva criada na Beds24 (teste) aparece na agenda em até 2 min e bloqueia a data no site.
- Saldo cobrado na data, lembrete enviado; estorno aprovado no painel volta no sandbox.
- Pós-venda dispara nos marcos com a linha de teste; opt-out respeitado.
- NFS-e emitida no sandbox a partir de um pagamento.
