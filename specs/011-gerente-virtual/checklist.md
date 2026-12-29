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
- [ ] Publicar código e migrações em produção pelo fluxo de CI.
- [ ] Confirmar versão, saúde e permissões das rotas em produção.
- [ ] Homologar estoque, conferência de chalé e preparo do pedido em produção com dados de teste isolados.
- [ ] Configurar e parear a linha Evolution de produção e validar avisos de estoque e contas com os destinatários internos autorizados.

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

## Produção

- A aplicação tem tela de QR Code. Na última checagem, o Evolution estava em staging e a produção ainda precisava de configuração e pareamento.
- No cron e no worker, configure `OPERATIONS_FINANCE_WHATSAPP` com o número autorizado do financeiro em formato internacional, incluindo `+`. Ambos precisam da configuração do Evolution e do mesmo `DEFAULT_TENANT_SLUG`.
- O cron agenda um resumo por dia para contas que vencem naquele dia ou em três dias. O worker confere se as contas seguem abertas. Se a linha não estiver conectada, a fila tenta novamente durante o dia.
- Para os alertas de reposição, configure `OPERATIONS_STOCK_WHATSAPP` no cron e no worker com o número autorizado da operação, em formato internacional com `+`. O cron diário agenda um resumo das chegadas de hoje e de amanhã com lista padrão cadastrada e dos itens do depósito abaixo do mínimo.
- O worker relembra apenas preparos pendentes, confere o saldo atualizado e distribui o que pode ser separado na ordem de chegada. Se houver uma saída anterior em aberto, a mensagem solicita a conferência antes de propor uma reposição para aquele chalé.
