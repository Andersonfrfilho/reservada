# Gerente virtual do Reservada

## Checklist

- [x] Conferir reservas e espaços, cardápio e fichas, contas a pagar e WhatsApp no código.
- [x] Confirmar o canal dos alertas internos. Usar o mesmo serviço de envio Evolution do pós-venda.
- [x] Lembretes de contas. Consultar vencimentos abertos, agendar pelo worker e enviar somente ao WhatsApp autorizado do financeiro.
- [x] Aviso flutuante de reconexão. Detectar no painel a queda de uma linha Evolution já pareada e abrir o QR Code renovável.
- [x] Estoque. Cadastrar itens e unidades, definir estoque mínimo e registrar entrada, saída, ajustes, perdas e transferências com histórico.
- [x] Conferência por chalé e estadia. Definir a lista padrão, confirmar o que foi entregue no check-in e registrar sobras, consumo, falta ou avaria no check-out.
- [x] Reposição no painel. Mostrar por chalé o que separar, comprar ou conferir segundo os saldos atuais.
- [x] Reposição pelo WhatsApp. Resumo diário antes dos check-ins e aviso de saldo do depósito abaixo do mínimo, pela linha Evolution do pós-venda.
- [x] Cardápio. Vincular insumos de pratos e opcionais escolhidos, registrar o consumo quando o preparo for confirmado e evitar baixas duplicadas.
- [x] Compras da cozinha. Descontar o saldo dos insumos vinculados no depósito e retirar pedidos já preparados da previsão.
- [x] WhatsApp interno. Destinatários de operação e financeiro separados na configuração. Testes com Evolution simulado confirmaram nova tentativa após reconexão, envio só para a operação e ausência de dados do hóspede no aviso de reposição.
- [x] Publicar código e migrações em produção a partir do commit validado no CI do PR.
- [x] Confirmar versão, saúde, proteção das novas rotas e bundle do painel em produção.
- [x] Homologar estoque, conferência de chalé, preparo do pedido, vencimentos e cálculo de reposição em produção com dados de teste isolados.
- [x] Provisionar o Evolution na rede privada de produção e configurar os destinatários internos no cron e no worker.
- [ ] Parear a linha Evolution de produção no painel e validar os envios de estoque e contas ao destinatário interno autorizado.
- [x] Oferta de refeição no pré-check-in do Evolution. Cruzar a chegada com os períodos do restaurante e a disponibilidade dos pratos. Abrir o pedido da estadia com data e hora preenchidas.
- [x] Testar o link de oferta no navegador. O horário permanece selecionado depois do login e o site carrega o cardápio com data e hora da oferta.
- [x] Publicar e verificar a oferta de refeição no site, na API e no worker de produção.
- [ ] Homologar o envio real da oferta de refeição pelo Evolution ao número interno autorizado, usando uma reserva de teste com consentimento.

## Regras da operação

- Transferir para um chalé reduz o depósito e aumenta o saldo do chalé. O consumo registrado na saída reduz o saldo do chalé.
- Para itens reutilizáveis, a conferência registra presença, falta e avaria. A quantidade colocada fica associada à estadia.
- Em Operação → Estoque e chalés, proprietário e gerente cadastram itens e listas padrão. A equipe com acesso às reservas registra entrada e saída. O histórico guarda o responsável, a data e as movimentações.
- O preparo reaproveita o que já consta no saldo do chalé e transfere apenas a diferença. A saída registra baixas no chalé e conserva as sobras para a próxima estadia. Há uma conferência aberta por chalé de cada vez.
- Em Operação → Estoque e chalés → Saldos do depósito, use **Vincular insumo** em um item de consumo. O vínculo usa as unidades compatíveis da ficha técnica, como grama e quilo.
- Em Pedidos, **Confirmar preparo** registra o consumo no depósito pelas fichas dos pratos e acompanhamentos selecionados no pedido. As porções incluídas e extras entram nas quantidades registradas no pedido. Se a entrega for registrada primeiro, ela confirma o preparo na mesma operação.
- A baixa e o registro do preparo são gravados juntos. Falta de saldo impede a confirmação e mantém os saldos anteriores. Após o preparo, as quantidades consumidas permanecem baixadas se o pedido for cancelado.
- A lista de compras usa o saldo do depósito dos insumos vinculados e exclui os pedidos cujo preparo já foi confirmado.
- O pós-venda continua com sua configuração atual. Os avisos internos usam a seleção de linha e o intervalo de envio que o Evolution já aplica.
- O lembrete de pré-check-in pode trazer até dois pratos da primeira refeição disponível na chegada ou no dia seguinte, dentro da estadia. A oferta exige consentimento, conta de hóspede vinculada e períodos configurados no restaurante. Refeições incluídas no pacote e estadias com pedido ativo ficam fora da oferta. O hóspede confirma o pedido em Minha conta.

## Produção

- A produção tem uma instância Evolution própria, acessível pela rede privada do Railway. Para parear o celular, abra WhatsApp → Conexão → Linhas de pós-venda no painel.
- No cron e no worker, configure `OPERATIONS_FINANCE_WHATSAPP` com o número autorizado do financeiro em formato internacional, incluindo `+`. Ambos precisam da configuração do Evolution e do mesmo `DEFAULT_TENANT_SLUG`.
- O cron agenda um resumo por dia para contas que vencem naquele dia ou em três dias. O worker confere se as contas seguem abertas. Se a linha não estiver conectada, a fila tenta novamente durante o dia.
- Para os alertas de reposição, configure `OPERATIONS_STOCK_WHATSAPP` no cron e no worker com o número autorizado da operação, em formato internacional com `+`. O cron diário agenda um resumo das chegadas de hoje e de amanhã com lista padrão cadastrada e dos itens do depósito abaixo do mínimo.
- O worker relembra apenas preparos pendentes, confere o saldo atualizado e distribui o que pode ser separado na ordem de chegada. Se houver uma saída anterior em aberto, a mensagem solicita a conferência antes de propor uma reposição para aquele chalé.

### Oferta de refeição no pré-check-in

- Em 29/12/2026, a auditoria, a compilação e os quatro grupos de testes do [PR #266](https://github.com/Andersonfrfilho/reservada/actions/runs/52531301392) passaram. O commit `c1daee52` foi publicado diretamente no Railway na API, no worker e no site. Os três serviços chegaram a `SUCCESS`. A rodada duplicada de CI da `main` foi cancelada antes da etapa de deploy.
- A API respondeu `200` em `/v1/health`. A verificação no worker leu o cardápio real com reservas fictícias em memória. Chegada às 10h rendeu almoço às 11h e chegada às 16h rendeu jantar às 19h. As duas ofertas tinham dois pratos e link com data e horário. Sem consentimento, nenhuma oferta foi composta.
- O navegador testou o site publicado com sessão e reserva simuladas. O link sobreviveu ao login e abriu o pedido às 19h com o cardápio do horário, sem gravar um pedido.
- A conexão do worker com a API privada do Evolution respondeu `200`, com zero linhas cadastradas. O pós-venda está desligado na configuração da empresa. O teste real depende do pareamento de uma linha remetente. A operação regular depende da ativação do pós-venda e do marco Pré-check-in.

### Evidências da publicação de 28/12/2026

- Código de produção em `aa7d31cb`. A [auditoria, compilação e os quatro grupos de testes do PR #265](https://github.com/Andersonfrfilho/reservada/actions/runs/52433117182) passaram. Como o conteúdo de `main` era idêntico ao código testado e o executor da rodada de produção seguia em fila, o deploy foi iniciado diretamente no Railway.
- API, worker, cron, site e painel chegaram a `SUCCESS` no Railway. Os hashes das migrações `0081_chalet_stock` e `0082_order_ingredient_stock` foram localizados no Postgres de produção. O bundle de Estoque e chalés respondeu `200` no painel.
- A API de produção respondeu com `/v1/health` em `200`. As novas rotas de estoque e confirmação de preparo responderam `401` sem autenticação.
- A homologação executou preparo e saída do chalé, baixa idempotente do pedido, identificação de conta a vencer e cálculo de reposição. A transação foi revertida e a empresa fictícia foi confirmada como ausente depois do teste.
- O Evolution respondeu `200` à API pela rede privada e com autenticação. O destinatário da operação e o do financeiro estão configurados com o mesmo número autorizado. O teste pelo worker confirmou a configuração e encontrou zero linhas pareadas. O teste real depende do pareamento do celular remetente.

## Próximos passos do financeiro

Contas a pagar já registra vencimentos, recorrências, boletos e baixas. Pagamentos → Fechamento mostra o recebido por forma de pagamento, cobranças em aberto e o saldo a cobrar. Resultado cruza as entradas com as despesas.

- [ ] Detalhar o saldo a receber por reserva, com sinal, saldo da hospedagem, pedidos extras, vencimento e situação.
- [ ] Registrar pagamentos no local com data, forma e responsável, reaproveitando as cobranças já vinculadas à reserva para evitar baixas duplicadas.
- [ ] Acrescentar ao resumo interno do Evolution os valores a vencer e vencidos, com um link para a reserva no painel.
