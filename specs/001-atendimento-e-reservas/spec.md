# Spec 001 — Atendimento por WhatsApp e agenda de reservas

> Situação: **rascunho** · Criada em 2026-11-20 · Revisada em 2026-11-22 (pagamentos, usuários, produtos, feriados,
> lembretes; documento de locações) e 2026-11-23 (portais de venda) · Cliente: cliente piloto
> Fontes: levantamento com o cliente piloto (áudios, site e documento de regras de locação), guardado em arquivo
> privado fora do repositório. Onde o site e o documento divergem, vale o documento.

## 1. Problema

Todo o comercial da empresa passa pelo WhatsApp de uma pessoa, em horário comercial. O site só abre
a conversa com uma mensagem pronta. Não há agenda única, preço publicado, pagamento online nem canal de viagem
(Booking/Airbnb). O dono não está no local.

Consequências:

- Atendente gasta tempo com curioso que não vai fechar e responde as mesmas perguntas toda vez.
- Fora do horário o contato esfria.
- Agenda controlada de cabeça ou em papel: risco de reservar a mesma unidade duas vezes, que piora com várias unidades
  e com locação do espaço inteiro para evento.
- O dono não tem visão do que foi vendido sem perguntar a alguém.

## 2. Objetivo da fase 1

1. Robô no WhatsApp que atende 24 h, qualifica o contato e coleta o que o atendente precisa para fechar.
2. Agenda única que torna **impossível** reservar a mesma unidade duas vezes.
3. Pré-reserva com pagamento do sinal, pelo WhatsApp e pelo portal — Pix, cartão (crédito parcelado ou débito), boleto
   ou transferência: a data fica segura por um prazo e só vira reserva com o pagamento conferido.
4. Painel em que o dono e a equipe veem agenda, reservas e conversas, e assumem o atendimento.
5. Catálogo de produtos (hospedagem, espaço, restaurante, extras) com preço e disponibilidade por dia.
6. Usuários do sistema com perfis de acesso e trilha de quem fez o quê.

## 3. O que o cliente vende

A empresa tem espaços de hospedagem (casas e chalés) e, opcionalmente, um espaço de eventos e um restaurante.
Vende **pacotes de preço fixo**, não diária. Nomes, capacidades e janelas de horário são dado da empresa.

### 3.1 Unidades

| Tipo de unidade | Capacidade | Observação |
|---|---|---|
| Casa | por cadastro (colchões extras sob pedido) ou festa até um limite | Comodidades por cadastro |
| Chalé (um ou vários) | por cadastro | Podem entrar só em pacotes de evento ou ser vendidos avulsos (Q17) |
| Espaço de eventos | faixas de convidados por cadastro | Áreas externas e cobertas por cadastro |

### 3.2 Pacotes

Cada pacote define: categoria (hospedagem ou evento), dias da semana, **janela de horário definida pela empresa**
(início e fim), capacidade, unidades que ocupa e o que inclui. Exemplos de arranjo, sem valores:

| Pacote | Quando | Ocupa |
|---|---|---|
| Fim de semana na casa | janela de fim de semana da empresa | Casa (e acesso a áreas, se houver) |
| Festa na casa | janela da empresa (Q12) | Casa, sem acesso às demais áreas |
| Evento pequeno no espaço de eventos | dias úteis, janela da empresa | Espaço de eventos; chalés livres |
| Evento diurno | dias úteis, janela da empresa | Espaço de eventos |
| Festa de fim de semana (faixa maior) | fim de semana | Espaço + chalés |
| Pacote completo (maior faixa) | fim de semana | Espaço + chalés + áreas extras |
| Adicional de casa com pacote de evento | — | Casa |

Preço, sinal, caução e janela de horário de cada pacote são dado da empresa (cadastro do pacote), não da spec.

- Restaurante: quando existe, atende com pedido antecipado (Q4).
- Extras (passeios, decoração, saída tardia…): lista e preços em Q14; a equipe adiciona à reserva no painel; o robô
  só informa (venda pelo robô: fase 2). Experiências do espaço o robô só informa.

## 4. Atores

- **Contato**: quem chama no WhatsApp (hóspede, noivo, empresa, cliente do restaurante).
- **Usuários do sistema**, por perfil (detalhe em H9):
  - **Dono**: acesso total, inclusive usuários e valores.
  - **Gerente**: opera agenda, reservas, conversas e catálogo; não gerencia usuários.
  - **Recepção**: reservas, conversas e check-in; não vê faturamento.
  - **Financeiro**: pagamentos, estornos e relatórios.
- **Robô**: primeiro atendimento.

## 5. Histórias e critérios de aceite

### H1 — Primeiro atendimento
Como contato, quero saber logo o que a empresa oferece e se tem data, sem esperar alguém responder.
- Robô responde em até 10 s com o menu principal em **list message** (a Meta limita reply buttons a 3, título ≤ 20
  caracteres): Hospedagem, Restaurante, Eventos e casamentos, Falar com atendente. Botões só para escolhas de 2–3 opções.
- Cada caminho coleta os dados mínimos (tabela §5.1) com botões/listas sempre que possível, texto livre só onde
  não há alternativa.
- Pergunta fora do roteiro é respondida pela IA a partir de uma base de conhecimento do estabelecimento
  (FAQ, regras, política de cancelamento). Sem resposta na base → passa para o atendente; nunca inventa preço,
  data ou regra.
- "Falar com atendente" funciona em qualquer ponto da conversa.
- O roteiro e os textos são os do documento do cliente: boas-vindas com 3 perguntas → oferta do pacote → segurar a data
  por 24 h.

#### 5.1 Dados mínimos por caminho

| Caminho | Coleta |
|---|---|
| Hospedagem | Fim de semana desejado (ou datas), pessoas, pet |
| Eventos | Tipo, data ou mês, nº de convidados, semana ou fim de semana, diurno ou noturno, pernoite |
| Restaurante | Data, horário, nº de pessoas, se é hóspede |

### H2 — Qualificação
Como atendente, quero receber só conversas prontas para fechar, com tudo já perguntado.
- Toda conversa termina num estado: `qualified`, `information_only`, `unavailable_date`, `abandoned`, `handed_off`.
- Conversa `qualified` aparece no painel com o resumo dos dados coletados, a disponibilidade já consultada e o
  valor calculado (quando houver tabela de preço).
- Evento sempre vai para humano depois da coleta (orçamento sob medida); o robô não fecha evento.

### H3 — Disponibilidade e preço do pacote
Como contato, quero saber na hora se tem vaga e quanto custa.
- O robô escolhe os pacotes que cabem no pedido, consulta todas as unidades de cada pacote e responde com o preço
  fixo (temporada e feriado: Q2).
- Acima da capacidade, oferece o próximo pacote (80 convidados → pacote de 100). Data ocupada → oferece as próximas
  datas livres.
- Pacote "sob consulta" ou sem preço cadastrado → responde a disponibilidade e passa o valor para o atendente.

### H4 — Pré-reserva com pagamento
Como contato, quero garantir a data pagando pelo WhatsApp ou pelo portal, do jeito que preferir.
- Contato aceita → sistema cria pré-reserva (`hold`) e pergunta **quanto pagar agora**: o sinal (percentual configurável
  por pacote) ou o valor total. Vale para todas as formas abaixo. Com o sinal, o saldo vence com a antecedência configurada (H4b);
  entrada dentro desse prazo → só o valor total aparece, com aviso. Parcelas do cartão incidem sobre o valor escolhido.
- Depois pergunta a forma de pagamento:
  - **Pix**: sinal ou total; o robô segura as unidades do pacote por **24 h**; QR e
    copia-e-cola na conversa.
  - **Cartão de crédito**: sinal ou total, em até N parcelas (padrão 6, juros: Q6); link de pagamento do provedor —
    o número do cartão é digitado só na página do provedor, nunca no sistema; hold de 2 h.
  - **Cartão de débito**: sinal ou total, pelo mesmo link do provedor (débito online); hold de 2 h, como o crédito.
  - **Boleto**: sinal ou total; só aparece com entrada acima de um prazo mínimo configurável; vence em prazo curto configurável; hold até o vencimento mais o
    prazo de compensação; confirma só na compensação.
  - **Transferência**: sinal ou total, por TED/Pix para a conta da empresa, sem provedor; o contato envia o comprovante e uma
    pessoa confere e confirma no painel (com auditoria); hold de até **24 h**.
- As mesmas formas e prazos valem no portal: a pré-reserva feita no site segue as regras acima.
- Sinal (ou total) pago dentro do prazo → reserva `deposit_paid` (no pagamento do total, com saldo zero); vira `confirmed` só com o sinal pago **e** o contrato marcado
  como assinado no painel. Mensagem de confirmação com resumo, regras e política de cancelamento.
- Prazo vencido sem pagamento → `hold` expira, unidade volta a ficar livre, contato recebe aviso.
- **Duas pessoas nunca seguram a mesma unidade no mesmo período**, nem em pedidos simultâneos.
- Hold vencido libera a unidade no instante do vencimento, não na próxima rodada de um cron.
- A cobrança vence junto com o hold, em qualquer forma de pagamento.
- Pagamento que chega depois do vencimento: unidade ainda livre → confirma; ocupada → vai para o atendente com
  estorno indicado.
- **Provedor único** (Q6) recebe Pix, cartão de crédito, débito e boleto direto na conta PJ da empresa. A confirmação vem
  pelo webhook do provedor (assinatura validada, fail-closed), nunca por comprovante; cada cobrança leva **chave de
  idempotência**, e o webhook repetido não paga duas vezes. Conciliação diária: o que o provedor diz que caiu bate
  com os `payments` do sistema, e a diferença vai para o Financeiro. Estorno e devolução saem pela API do provedor,
  com auditoria (§6). Transferência fica fora do provedor (conferência no painel).
- Cartão recusado não cancela o hold: o contato pode tentar de novo ou trocar a forma dentro do prazo.
- Limite de holds ativos por contato: 1 por padrão, configurável.

### H4b — Saldo e caução
- O saldo vence com antecedência configurável em dias úteis (calendário do tenant); nada é pago na entrada. Pode ser pago por Pix, cartão,
  boleto ou transferência, pelo WhatsApp e pelo portal.
- Cobrança do saldo + caução com antecedência configurável (padrão configurável, antes do vencimento) e lembretes por
  template.
- Saldo vencido vai para o atendente; o sistema não cancela sozinho.
- Caução devolvida por Pix ou transferência depois da vistoria (até 48 h), ou retida com motivo e foto (Q18); o prazo de devolução é configurável.

### H5 — Agenda e bloqueios
Como dono, quero uma agenda única de tudo.
- Calendário por unidade com reservas, pré-reservas, eventos e bloqueios (manutenção, uso da família); a barra vai da
  tarde da entrada à manhã da saída; feriados e o dia de hoje destacados.
- Resumo do dia (entradas, saídas, unidades ocupadas, aguardando pagamento) e linha de ocupação por dia.
- Cada pacote ocupa um conjunto fixo de unidades (§3.2); reservar o pacote bloqueia todas elas.
- Reserva criada à mão pelo atendente (cliente que ligou) passa pela mesma regra de disponibilidade.

### H6 — Atendente assume a conversa
- Atendente vê a fila de conversas (qualificadas primeiro), abre e responde pelo painel; o robô para de responder
  naquela conversa até o atendente devolver.
- Fora do horário de atendimento, "falar com atendente" avisa o horário e registra o pedido de retorno. Como o
  retorno pode cair depois da janela de 24 h da Meta (sábado à noite → segunda), ele é feito por template aprovado.
- Toda assunção de conversa grava trilha de auditoria (ator, conversa, hora).

### H7 — Visão do dono
- Painel com: reservas do mês, ocupação por unidade, valores recebidos por forma de pagamento, conversas por estado
  (funil).

### H8 — Pagamento no balcão e canal de origem
Como recepção, quero registrar a reserva de quem ligou ou chegou no local e o pagamento feito na hora.
- Reserva manual passa pela mesma regra de disponibilidade (H5) e registra o **canal de origem**: WhatsApp e site
  automáticos; telefone, Instagram e balcão escolhidos por quem lança.
- Pagamento de balcão registrado à mão: cartão de débito, dinheiro, transferência, com auditoria. Pix, cartão de
  crédito e débito online e boleto vindos do provedor nunca são lançados à mão; a transferência do sinal é conferida
  no painel (H4).
- Lista de reservas com canal, forma de pagamento (e parcelas), valor pago e saldo; filtros por status, canal e forma.

### H8b — Venda no balcão com maquininha integrada (opcional, fora da fase 1)
Como recepção, quero vender itens do catálogo no balcão e cobrar na maquininha sem digitar o valor duas vezes.
- O catálogo do painel (restaurante, extras, empório, com estoque) é a fonte: o atendente escolhe os itens no painel
  ou no celular e o sistema manda a cobrança para a maquininha (provedores com integração por API para
  maquininha).
- Pagamento aprovado (webhook da maquininha) → baixa o estoque dos itens e lança a venda na conta da reserva ou como
  venda avulsa; estorno na maquininha → estorna a venda e devolve o estoque.
- "Lançar na conta da reserva" não cobra na hora: vai para o saldo do check-out.
- Maquininha sem integração: lançamento manual (H8) e conciliação pelo extrato da maquininha.

### H9 — Usuários do sistema
Como dono, quero dar acesso à minha equipe só ao que cada um precisa.
- Quatro perfis fixos (§4) com matriz de permissões fixa na fase 1: ver agenda, criar e alterar reservas, bloquear
  datas, responder conversas, ver valores e pagamentos, estornar, editar produtos e preços, gerenciar usuários.
- Convite por link (WhatsApp ou e-mail) válido por 48 h; entrada por código, sem senha (decisão em T0.5).
- Usuário que sai é desativado, nunca apagado; o histórico continua com o nome dele.
- Tela de atividade com a trilha de ações sensíveis (estorno, mudança de preço, bloqueio, convite, assunção de
  conversa, login bloqueado).

### H10 — Produtos e disponibilidade
Como dono, quero ver qual produto está livre e quando, e mudar preço sem pedir a ninguém.
- Catálogo por categoria (hospedagem, eventos, restaurante, extras) com preço, unidade de cobrança (noite, diária,
  pessoa, estadia) e capacidade por dia.
- Grade produto × dia (14 ou 30 dias): livre, últimas vagas, esgotado, fechado; nos serviços, quantas vagas restam.
- Mudar preço vale para reservas novas e grava auditoria; "pausar venda" tira o produto do robô e do painel sem apagar.

### H11 — Feriados
- Feriados nacionais carregados para 2 anos; municipais e estaduais cadastrados pelo dono (Q15).
- Noite de feriado e véspera seguem a regra de preço de feriado (Q2).
- O robô sugere o próximo feriado prolongado com vaga junto das datas.

### H12 — Lembretes automáticos
- Lembretes por template ao hóspede: pagamento pendente, véspera da chegada (como chegar), dia da chegada, saída,
  pedido de avaliação, e aviso de expiração do hold. Cada um liga e desliga no painel (custo por template: Q9).

### H13 — Calendário do cliente
- "Adicionar à agenda" em cada reserva e lembrete: Google Agenda e arquivo .ics, com aviso 1 dia antes.
- Assinatura opcional de um feed .ics por contato (`GET /v1/calendar/{token}.ics`), com token aleatório e revogável,
  sem PII na URL; o feed traz só as reservas daquele contato.

## 6. Regras de negócio (configuráveis por empresa)

As regras abaixo são **política da empresa**, cadastrada no painel; os valores e prazos do cliente piloto ficam em
arquivo privado. O produto garante o mecanismo, não o número.

- Sinal (percentual por pacote) + contrato assinado garantem a data; saldo com antecedência configurável; caução
  devolvida depois da vistoria.
- Política de cancelamento configurável: faixas de antecedência, com percentual devolvido ou retido por faixa, carta de
  crédito opcional com validade, regra de no-show e de chuva. A fronteira exata entre faixas (Q11b) é decisão da empresa.
- Troca de data configurável (quantidade de trocas, antecedência mínima, reajuste ao mudar de faixa de preço).
- Convidado excedente é cobrado conforme o pacote.
- Regras da casa (som, fogos, animais de estimação e similares) são texto da empresa, mostrado na confirmação.
- Estorno e devolução são executados por uma pessoa, com auditoria (perfis Dono e Financeiro). Pix e cartão estornam
  pelo provedor; boleto, dinheiro e transferência são devolvidos fora do sistema e só registrados.
- Taxa do provedor (Pix, cartão, boleto) é da empresa, a menos que ela decida repassar (Q6).
- Regras de hospedagem avulsa (entrada, saída, café da manhã, política própria) só valem se a empresa vender
  hospedagem avulsa (Q17); entrada e saída são dado da empresa (`siteSettings.stay`).

## 7. Fora da fase 1

| Item | Por quê fica para depois |
|---|---|
| Portais de venda (Airbnb, Booking.com, Expedia, Decolar, Google, TripAdvisor) | Fase 2 em degraus: (1) iCal com Airbnb e Booking.com, sem parceria, atraso de 15 min a 2 h e sem preço — reduz, não zera, a reserva duplicada; (2) channel manager (Stays, Omnibees ou Cloudbeds) para preço e disponibilidade em tempo real em todos os portais; (3) Google (links gratuitos/Hotel Ads) e TripAdvisor como vitrine que leva ao portal próprio, sem comissão. A agenda do Reservada é sempre a fonte da verdade. |
| Conexão direta certificada com Booking.com/Expedia (e Airbnb se convidado) | Roadmap da plataforma; depende da análise e aprovação de cada portal (empresa, integração testada no ambiente deles, estabilidade, número de propriedades, suporte) e de várias propriedades conectadas; sem prazo; substitui o channel manager. |
| Contrato digital | Hoje é assinado fora; avulso (Q19) |
| Checklist de vistoria no celular com fotos | Hoje é em papel; avulso. Na fase 1 o painel só registra o resultado |
| Nota fiscal | Depende do regime tributário e município do cliente; o `fiscal-provider` existe, mas é integração à parte |
| Instagram (Direct) | Mesmo motor de conversa, outro canal; entra depois de o WhatsApp estabilizar |
| Site / motor de reservas no site | Quando o site é de terceiros, definir com a empresa antes (Q8) |
| Comanda e cardápio do restaurante | Cardápio QR já existe (projeto separado); pedido na mesa é o `comandada` |
| Venda de extras pelo robô ou pelo site | Na fase 1 a equipe adiciona o extra à reserva no painel |
| Área do hóspede (minhas reservas, cancelar, lembretes) | Aparece no protótipo; orçamento à parte |
| Permissões personalizáveis por usuário | Fase 1 usa os 4 perfis fixos |
| Maquininha integrada e venda no balcão (H8b) | Avulso; depende de qual maquininha a empresa usa (Q20) |
| 2º provedor de pagamento | Só se o provedor escolhido não cobrir uma forma; avulso |
| NFC-e do restaurante e do empório | Depende do regime fiscal (Q21) |
| Conciliação bancária (OFX/CSV ou Open Finance) | Avulso; na fase 1 a conciliação é a do provedor |
| Sistema de gestão (Conta Azul, Omie, Bling) e e-mail transacional | Avulso; na fase 1 há exportação em planilha para o contador |
| TEF/PDV do restaurante | Só se o restaurante usar PDV; sob consulta |

## 8. Perguntas abertas — `[NEEDS CLARIFICATION]`

Sem estas respostas a spec não ganha prompt de execução.

| # | Pergunta | Para quem | Bloqueia |
|---|---|---|---|
| Q1 | ✅ Respondida (§3). Quantas casas alugáveis separadas a empresa tem e qual a capacidade de cada unidade? | Empresa | Modelo de unidades |
| Q2 | ✅ em parte: pacotes fixos no §3.2; falta temporada e feriado. Tabela de preços: diária por unidade, fim de semana, feriado, temporada, mínimo de diárias, preço por pessoa extra, criança | Empresa | H3 |
| Q3 | ✅ Respondida (§3.2). Quais unidades ficam bloqueadas em cada tipo de evento? Preço de evento dia útil × fim de semana | Empresa | H5, cálculo de evento |
| Q4 | Restaurante: aceita reserva de mesa de não hóspede? Horários, capacidade, dias que abre | Empresa | Fluxo do restaurante |
| Q5 | ✅ Respondida (§6, H4, H4b). Sinal da hospedagem: % e prazo para pagar antes de liberar a data | Empresa | H4 |
| Q6 | Provedor único sem mensalidade, com Pix de valor fixo de preferência (AbacatePay, Asaas, Stone/Pagar.me, Efí ou Mercado Pago), na conta PJ da empresa: qual? Parcelas máximas no cartão e quem paga os juros? A taxa do cartão é absorvida ou repassada? CNPJ e conta da empresa | Empresa + Anderson | H4, T0.3 |
| Q7 | Número de WhatsApp: usar o atual do cliente na API oficial (ele sai do app comum) ou um número novo? | Empresa | Implantação |
| Q8 | "Acompanhar o site": trocar o site atual ou só colocar link/widget de reserva? Quem tem acesso ao domínio e à hospedagem do site? | Empresa | Escopo de site |
| Q9 | Quantas conversas por mês hoje (ordem de grandeza) e quantos atendentes | Empresa | Custo de Meta/IA |
| Q11 | ✅ em parte: política configurável no §6. Cancelamento: o percentual incide sobre o sinal ou sobre o total? Para evento, o sinal deixa de ser reembolsável N dias **antes** do evento ou N dias **depois de pago**? | Empresa | T2.4 |
| Q12 | ✅ em parte: falta a janela da festa na casa e a montagem dos pacotes de fim de semana. Evento: horário de montagem e de devolução do espaço? | Empresa | T0.2 |
| Q13 | Quem da equipe vai usar o sistema e com qual perfil? Alguém precisa de acesso só ao financeiro? | Empresa | H9 |
| Q14 | Extras: quais vende, preço e limite por dia (passeios, decoração, animais, saída tardia…) | Empresa | H10 |
| Q15 | Feriados municipais e datas especiais (festa da cidade, réveillon) com regra própria? | Empresa | H11 |
| Q11b | Cancelamento exatamente na antecedência da fronteira entre duas faixas: entra em qual? | Empresa | T2.4 |
| Q16 | O evento de dia útil até mais tarde tem o mesmo preço do diurno ou outro valor? | Empresa | §3.2, T2.1 |
| Q17 | Os chalés são vendidos sozinhos? Por quanto? | Empresa | §3, T0.2 |
| Q18 | A caução passa pelo sistema ou fica com o gerente? | Empresa | H4b, T0.3 |
| Q19 | O contrato continua como hoje ou passa a ter assinatura digital pelo WhatsApp? | Empresa | §7 |
| Q20 | Quais maquininhas a empresa usa hoje (marca, aluguel, taxa)? Quer vender produtos do empório e do restaurante pela maquininha integrada? | Empresa | H8b |
| Q21 | Regime fiscal da empresa (Simples, Lucro Presumido) e se o restaurante/empório precisa de NFC-e | Empresa | §7 |

## 9. Requisitos não funcionais

- LGPD: telefone e nome são dado pessoal; nada de PII em log; retenção de conversas definida (sugestão: 12 meses).
- Webhook da Meta com assinatura HMAC validada, fail-closed.
- Disponibilidade garantida por constraint no Postgres, não só por código.
- Disponível 24 h; a perda do robô não pode perder mensagem (fila com retry).
- Painel funciona no celular (o dono acompanha à distância).

## 10. Métricas de sucesso (90 dias após o go-live)

- ≥ 70% das conversas resolvidas ou qualificadas sem humano.
- Zero reserva duplicada.
- Tempo de primeira resposta < 10 s, 24 h por dia.
- Dono acompanha reservas e sinais sem perguntar a ninguém.
