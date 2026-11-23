# Spec 001 — Atendimento por WhatsApp e agenda de reservas

> Situação: **rascunho** · Criada em 2026-11-20 · Revisada em 2026-11-22 (pagamentos, usuários, produtos, feriados,
> lembretes; documento de locações) e 2026-11-23 (portais de venda) · Cliente: Sítio da Véinha (Ibiraci-MG)
> Fontes: áudios de 2026-11-20 (transcritos), o site https://www.sitiodaveinha.com.br/ (lido em 2026-11-20) e o
> documento "Locações do sítio" enviado pelo cliente em 2026-11-22 (propostas comerciais, roteiro de WhatsApp, regras,
> caução, cancelamento e checklist de vistoria). Onde o site e o documento divergem, vale o documento.

## 1. Problema

Todo o comercial do sítio passa pelo WhatsApp de uma pessoa, das 8h às 18h de segunda a sábado. O site só abre
a conversa com uma mensagem pronta. Não há agenda única, preço publicado, pagamento online nem canal de viagem
(Booking/Airbnb). O dono mora em São Paulo, a 4 h do sítio.

Consequências:

- Atendente gasta tempo com curioso que não vai fechar e responde as mesmas perguntas toda vez.
- Fora do horário o contato esfria.
- Agenda controlada de cabeça ou em papel: risco de reservar a mesma unidade duas vezes, que piora com 5 chalés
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

Dois espaços separados: a **Casa da Roça** e a **Sede da Veinha** (piscina, sauna, ofurô, SPA, campo, piso superior
coberto, restaurante e os 5 chalés). O sítio vende **pacotes de preço fixo**, não diária.

### 3.1 Unidades

| Unidade | Capacidade | Observação |
|---|---|---|
| Casa da Roça | 8 hóspedes (colchões extras sob pedido) ou festa até 60 | Suíte japonesa, quarto amplo, sofá-cama, cozinha com fogão a lenha, 4 vagas |
| Chalé 1 a 5 | 20 leitos no total (≈ 4 por chalé — confirmar) | Hoje só entram nos pacotes de evento (Q17) |
| Área de eventos da Sede | 60, 100 ou 200 convidados | Piscina, campo e piso superior coberto |

### 3.2 Pacotes

| Pacote | Preço | Quando | Ocupa | Caução |
|---|---|---|---|---|
| Fim de semana na Casa da Roça | R$ 4.500 | sex 10h → dom 18h | Casa da Roça + acesso à Sede 8h–18h | R$ 800–1.000 |
| Festa na Casa da Roça (até 60) | R$ 2.500/dia seg–qui · R$ 3.800/dia sex–dom | horário: Q12 | Casa da Roça, sem acesso à Sede | R$ 800–1.000 |
| Evento pequeno na Sede (até 60) | R$ 5.000 (ou 6.000: Q16) | seg–qui 13h → 23h | Área de eventos; chalés livres | R$ 1.500 |
| Evento diurno com charrete e mini animais (até 60) | R$ 5.000 | seg–qui 8h → 18h | Área de eventos | R$ 1.500 |
| Festa de fim de semana na Sede (até 100) | R$ 21.000 | fim de semana | Área + 5 chalés | R$ 2.500–3.500 |
| Master (até 200) | R$ 28.000 | fim de semana | Área + 5 chalés + SPA | R$ 2.500–3.500 |
| Adicional Casa da Roça com pacote da Sede | sob consulta | — | Casa da Roça | — |

- Restaurante: exclusivo da Sede, com pedido antecipado (Q4).
- Extras (cavalgada, decoração, late checkout…): lista e preços em Q14; a equipe adiciona à reserva no painel; o robô
  só informa (venda pelo robô: fase 2). Experiências da Sede o robô só informa.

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
Como contato, quero saber logo o que o sítio oferece e se tem data, sem esperar alguém responder.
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
- Contato aceita → sistema cria pré-reserva (`hold`) e pergunta **quanto pagar agora**: o sinal (30% a 50%, configurável
  por pacote) ou o valor total. Vale para todas as formas abaixo. Com o sinal, o saldo vence 7 dias úteis antes (H4b);
  entrada a menos de 7 dias úteis → só o valor total aparece, com aviso. Parcelas do cartão incidem sobre o valor escolhido.
- Depois pergunta a forma de pagamento:
  - **Pix**: sinal ou total; o robô segura as unidades do pacote por **24 h**; QR e
    copia-e-cola na conversa.
  - **Cartão de crédito**: sinal ou total, em até N parcelas (padrão 6, juros: Q6); link de pagamento do provedor —
    o número do cartão é digitado só na página do provedor, nunca no sistema; hold de 2 h.
  - **Cartão de débito**: sinal ou total, pelo mesmo link do provedor (débito online); hold de 2 h, como o crédito.
  - **Boleto**: sinal ou total; só aparece com entrada a 7 dias ou mais; vence em 2 dias; hold até o vencimento mais o
    prazo de compensação; confirma só na compensação.
  - **Transferência**: sinal ou total, por TED/Pix para a conta do sítio, sem provedor; o contato envia o comprovante e uma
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
- **Provedor único** (Q6) recebe Pix, cartão de crédito, débito e boleto direto na conta PJ do sítio. A confirmação vem
  pelo webhook do provedor (assinatura validada, fail-closed), nunca por comprovante; cada cobrança leva **chave de
  idempotência**, e o webhook repetido não paga duas vezes. Conciliação diária: o que o provedor diz que caiu bate
  com os `payments` do sistema, e a diferença vai para o Financeiro. Estorno e devolução saem pela API do provedor,
  com auditoria (§6). Transferência fica fora do provedor (conferência no painel).
- Cartão recusado não cancela o hold: o contato pode tentar de novo ou trocar a forma dentro do prazo.
- Limite de holds ativos por contato: 1 por padrão, configurável.

### H4b — Saldo e caução
- O saldo vence 7 dias úteis antes (calendário do tenant); nada é pago na entrada. Pode ser pago por Pix, cartão,
  boleto ou transferência, pelo WhatsApp e pelo portal.
- Cobrança do saldo + caução com antecedência configurável (padrão: 5 dias antes do vencimento) e lembretes por
  template.
- Saldo vencido vai para o atendente; o sistema não cancela sozinho.
- Caução devolvida por Pix ou transferência depois da vistoria (até 48 h), ou retida com motivo e foto (Q18).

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
Como recepção, quero registrar a reserva de quem ligou ou chegou no sítio e o pagamento feito na hora.
- Reserva manual passa pela mesma regra de disponibilidade (H5) e registra o **canal de origem**: WhatsApp e site
  automáticos; telefone, Instagram e balcão escolhidos por quem lança.
- Pagamento de balcão registrado à mão: cartão de débito, dinheiro, transferência, com auditoria. Pix, cartão de
  crédito e débito online e boleto vindos do provedor nunca são lançados à mão; a transferência do sinal é conferida
  no painel (H4).
- Lista de reservas com canal, forma de pagamento (e parcelas), valor pago e saldo; filtros por status, canal e forma.

### H8b — Venda no balcão com maquininha integrada (opcional, fora da fase 1)
Como recepção, quero vender itens do catálogo no balcão e cobrar na maquininha sem digitar o valor duas vezes.
- O catálogo do painel (restaurante, extras, empório, com estoque) é a fonte: o atendente escolhe os itens no painel
  ou no celular e o sistema manda a cobrança para a maquininha (Stone Connect, Mercado Pago Point Orders ou Cielo
  Order Manager; ver `docs/orcamento.md` §5c).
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

## 6. Regras de negócio (documento "Locações do sítio")

- Data garantida com sinal de 30% a 50% + contrato assinado; saldo até 7 dias úteis antes; caução devolvida depois da
  vistoria.
- Cancelamento: mais de 60 dias → devolve 80% do pago ou carta de crédito integral por 12 meses; de 30 a 59 dias →
  retém 50% do total do contrato; menos de 30 dias ou no-show → sem devolução; 60 dias exatos: Q11b. Chuva não dá
  reembolso.
- Troca de data uma única vez, com 45 dias de antecedência, com reajuste se mudar de faixa.
- Espaços separados; convidado excedente é cobrado.
- Som moderado depois das 22h (23h de seg a qui); sem fogos com estampido nem confete metalizado.
- Pet bem-vindo na Casa da Roça; proibido nas piscinas e nos chalés.
- Estorno e devolução são executados por uma pessoa, com auditoria (perfis Dono e Financeiro). Pix e cartão estornam
  pelo provedor; boleto, dinheiro e transferência são devolvidos fora do sistema e só registrados.
- Taxa do provedor (Pix, cartão, boleto) é do sítio, a menos que ele decida repassar (Q6).
- As regras do site (check-in 14h, check-out 11h, cancelamento com 7 e 3 dias, sinal de 50% no casamento, café da
  manhã incluso) foram substituídas e só valem se houver chalé avulso (Q17).

## 7. Fora da fase 1

| Item | Por quê fica para depois |
|---|---|
| Portais de venda (Airbnb, Booking.com, Expedia, Decolar, Google, TripAdvisor) | Fase 2 em degraus: (1) iCal com Airbnb e Booking.com, sem parceria, atraso de 15 min a 2 h e sem preço — reduz, não zera, a reserva duplicada; (2) channel manager (Stays, Omnibees ou Cloudbeds) para preço e disponibilidade em tempo real em todos os portais; (3) Google (links gratuitos/Hotel Ads) e TripAdvisor como vitrine que leva ao portal próprio, sem comissão. A agenda do Reservada é sempre a fonte da verdade. Ver `docs/orcamento.md` §5b |
| Conexão direta certificada com Booking.com/Expedia (e Airbnb se convidado) | Roadmap da plataforma; depende da análise e aprovação de cada portal (empresa, integração testada no ambiente deles, estabilidade, número de propriedades, suporte) e de várias propriedades conectadas; sem prazo; substitui o channel manager. Ver `docs/orcamento.md` §5b, etapa 3 |
| Contrato digital | Hoje é assinado fora; avulso (Q19) |
| Checklist de vistoria no celular com fotos | Hoje é em papel; avulso. Na fase 1 o painel só registra o resultado |
| Nota fiscal | Depende do regime tributário e município do cliente (Ibiraci-MG); o `fiscal-provider` existe, mas é integração à parte |
| Instagram (Direct) | Mesmo motor de conversa, outro canal; entra depois de o WhatsApp estabilizar |
| Site / motor de reservas no site | Site é da agência MAX Conversão; definir com o cliente antes (Q8) |
| Comanda e cardápio do restaurante | Cardápio QR já existe (`cardapio-sitio-da-veinha`); pedido na mesa é o `comandada` |
| Venda de extras pelo robô ou pelo site | Na fase 1 a equipe adiciona o extra à reserva no painel |
| Área do hóspede (minhas reservas, cancelar, lembretes) | Aparece no protótipo; orçamento à parte |
| Permissões personalizáveis por usuário | Fase 1 usa os 4 perfis fixos |
| Maquininha integrada e venda no balcão (H8b) | Avulso; depende de qual maquininha o sítio usa (Q20) |
| 2º provedor de pagamento | Só se o provedor escolhido não cobrir uma forma; avulso |
| NFC-e do restaurante e do empório | Depende do regime fiscal (Q21) |
| Conciliação bancária (OFX/CSV ou Open Finance) | Avulso; na fase 1 a conciliação é a do provedor |
| Sistema de gestão (Conta Azul, Omie, Bling) e e-mail transacional | Avulso; na fase 1 há exportação em planilha para o contador |
| TEF/PDV do restaurante | Só se o restaurante usar PDV; sob consulta |

## 8. Perguntas abertas — `[NEEDS CLARIFICATION]`

Sem estas respostas a spec não ganha prompt de execução.

| # | Pergunta | Para quem | Bloqueia |
|---|---|---|---|
| Q1 | ✅ Respondida pelo documento (§3). "Sítio 1 e sítio 2 / casa na roça 1": são duas casas alugáveis separadas ou uma só (Casa Principal)? Capacidade de cada unidade? | Cliente | Modelo de unidades |
| Q2 | ✅ em parte: pacotes fixos no §3.2; falta temporada e feriado. Tabela de preços: diária por unidade, fim de semana, feriado, temporada, mínimo de diárias, preço por pessoa extra, criança | Cliente | H3 |
| Q3 | ✅ Respondida pelo documento (§3.2). Evento ocupa o sítio inteiro? Quais unidades ficam bloqueadas em cada tipo de evento? Preço de evento semana × fim de semana | Cliente | H5, cálculo de evento |
| Q4 | Restaurante: aceita reserva de mesa de não hóspede? Horários, capacidade, dias que abre | Cliente | Fluxo do restaurante |
| Q5 | ✅ Respondida pelo documento (§6, H4, H4b). Sinal da hospedagem: % e prazo para pagar antes de liberar a data | Cliente | H4 |
| Q6 | Provedor único sem mensalidade, com Pix de valor fixo de preferência (AbacatePay, Asaas, Stone/Pagar.me, Efí ou Mercado Pago; tabela em `docs/orcamento.md` §5c), na conta PJ do sítio: qual? Parcelas máximas no cartão e quem paga os juros? A taxa do cartão é absorvida ou repassada? CNPJ e conta do sítio | Cliente + Anderson | H4, T0.3 |
| Q7 | Número de WhatsApp: usar o atual (35) 99235-3897 na API oficial (ele sai do app comum) ou um número novo? | Cliente | Implantação |
| Q8 | "Acompanhar o site": trocar a agência atual ou só colocar link/widget de reserva? Quem tem acesso ao WordPress e ao domínio? | Cliente | Escopo de site |
| Q9 | Quantas conversas por mês hoje (ordem de grandeza) e quantos atendentes | Cliente | Custo de Meta/IA, preço da mensalidade |
| Q11 | ✅ em parte: regra no §6; falta Q11b. Cancelamento: o percentual incide sobre o sinal ou sobre o total? No casamento, o sinal deixa de ser reembolsável 30 dias **antes** do evento ou 30 dias **depois de pago**? | Cliente | T2.4 |
| Q12 | ✅ em parte: falta festa na Casa da Roça e montagem do fim de semana e do Master. Evento: horário de montagem e de devolução do espaço (ex.: 11h do dia até 11h do dia seguinte)? | Cliente | T0.2 |
| Q13 | Quem da equipe vai usar o sistema e com qual perfil? Alguém precisa de acesso só ao financeiro? | Cliente | H9 |
| Q14 | Extras: quais vende, preço e limite por dia (cavalgada, decoração, pet, late checkout…) | Cliente | H10 |
| Q15 | Feriados municipais de Ibiraci e datas especiais (festa da cidade, réveillon) com regra própria? | Cliente | H11 |
| Q11b | Cancelamento com exatamente 60 dias de antecedência: entra na faixa de 80% ou na de 50%? | Cliente | T2.4 |
| Q16 | Evento seg–qui até 23h custa R$ 5.000 (proposta 3) ou R$ 6.000 (roteiro)? | Cliente | §3.2, T2.1 |
| Q17 | Os chalés são vendidos sozinhos? Por quanto? | Cliente | §3, T0.2 |
| Q18 | A caução passa pelo sistema ou fica com o gerente? | Cliente | H4b, T0.3 |
| Q19 | O contrato continua como hoje ou passa a ter assinatura digital pelo WhatsApp? | Cliente | §7 |
| Q20 | Quais maquininhas o sítio usa hoje (marca, aluguel, taxa)? Quer vender produtos do empório e do restaurante pela maquininha integrada? | Cliente | H8b |
| Q21 | Regime fiscal do sítio (Simples, Lucro Presumido) e se o restaurante/empório precisa de NFC-e | Cliente | §7 |
| Q10 | Divisão com quem indicou: "metade do lucro" é de lucro ou receita, da implantação e/ou da mensalidade? | Anderson | Orçamento |

## 9. Requisitos não funcionais

- LGPD: telefone e nome são dado pessoal; nada de PII em log; retenção de conversas definida (sugestão: 12 meses).
- Webhook da Meta com assinatura HMAC validada, fail-closed.
- Disponibilidade garantida por constraint no Postgres, não só por código.
- Disponível 24 h; a perda do robô não pode perder mensagem (fila com retry).
- Painel funciona no celular (o dono está em SP).

## 10. Métricas de sucesso (90 dias após o go-live)

- ≥ 70% das conversas resolvidas ou qualificadas sem humano.
- Zero reserva duplicada.
- Tempo de primeira resposta < 10 s, 24 h por dia.
- Dono acompanha reservas e sinais sem perguntar a ninguém.
