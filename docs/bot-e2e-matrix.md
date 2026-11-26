# Matriz E2E do robô de WhatsApp (simulador)

Executada contra a API local em modo simulador (`/v1/simulator/inbound`), com dados fictícios de um cliente piloto, em 2026-11-26 (quinta, 19h: fora do horário de atendimento). Cada linha abaixo foi realmente executada por um script que envia as mensagens, lê as respostas do robô e confere o texto/opções esperados. Nada aqui é marcado como passou sem execução.

Os testes automatizados que travam o comportamento: `apps/api/src/test/botGlobalCommands.test.ts` (comandos globais), `botDateConfirmation.test.ts` (datas) e `botFlows.test.ts` (fluxos, com relógio injetado para dentro e fora do horário).

## Regra dos comandos globais

- Valem em qualquer passo de qualquer fluxo, sem acento e sem diferenciar maiúsculas.
- Casam só quando a **mensagem inteira** é o comando ("sair", "Cancelar", "ENCERRAR", "parar"). Uma frase como "quero sair para jantar dia 10" não aciona nada.
- `sair`/`cancelar`/`encerrar`/`parar`: descarta o que foi coletado, envia o texto editável *Conversa cancelada* (Robô → Textos) e encerra o fluxo; o próximo "oi" recebe as boas-vindas de retorno.
- `voltar`: refaz a pergunta anterior com o que já estava respondido antes dela; no primeiro passo mostra o menu principal.
- `menu`/`início`: menu principal (e zera o histórico do "voltar"). `atendente`/`humano`: chama a equipe.
- Decisão registrada: a palavra-chave "cancelar" da dúvida frequente de cancelamento deixa de responder quando a mensagem é só "cancelar"; "quero cancelar a reserva" continua indo para a dúvida.

## Resultado: 112/112 cenários passaram

### Menu principal

| Cenário | Resultado | Observação |
|---|---|---|
| caminho feliz: oi mostra boas-vindas e menu | passou | reexecutado isolado: a 1ª execução reaproveitou um número de teste com conversa antiga |
| texto fora do menu -> mensagem "não entendi" e repete o menu | passou |  |
| frase com "sair" NÃO cancela ("quero sair para jantar dia 10") | passou |  |
| comando "sair" no primeiro passo (menu) | passou |  |
| comando "cancelar" no primeiro passo (menu) | passou |  |
| comando "encerrar" no primeiro passo (menu) | passou |  |
| comando "parar" no primeiro passo (menu) | passou |  |
| comando "SAIR" no primeiro passo (menu) | passou |  |
| comando "Sáir" no primeiro passo (menu) | passou |  |
| depois de cancelar, "oi" volta com boas-vindas de retorno | passou |  |
| "voltar" no menu (primeiro passo) mostra o menu | passou |  |
| comando "menu" mostra o menu | passou |  |
| comando "início" mostra o menu | passou |  |
| comando "INICIO" mostra o menu | passou |  |
| "atendente" fora do horário | passou |  |
| "humano" fora do horário | passou |  |
| botão "Falar com a equipe" fora do horário | passou |  |
| texto sem relação 3 vezes seguidas chama a equipe | passou |  |

### Dúvidas frequentes

| Cenário | Resultado | Observação |
|---|---|---|
| palavra-chave no menu ("pet") responde direto | passou |  |
| lista de dúvidas e resposta (caminho feliz) | passou |  |
| "cancelar" na lista de dúvidas (primeiro passo) cancela | passou |  |
| "voltar" na lista de dúvidas volta ao menu | passou |  |
| texto fora da lista -> "não entendi" e repete a lista | passou |  |
| depois da resposta ("posso ajudar em mais algo"): "sair" encerra | passou |  |
| depois da resposta: "menu" volta ao menu | passou |  |
| depois da resposta: "voltar" refaz a pergunta anterior (menu) | passou |  |
| depois da resposta: botão "Chamar a equipe" | passou |  |

### Hospedagem

| Cenário | Resultado | Observação |
|---|---|---|
| caminho feliz até o pacote e "Quero reservar" | passou |  |
| erro: data inválida ("abc") | passou |  |
| erro: data passada (01/11) | passou |  |
| erro: saída antes da entrada | passou |  |
| erro: pessoas não numérico ("muitas") | passou |  |
| erro: pessoas zero | passou |  |
| erro: pessoas acima do máximo (501) | passou |  |
| pessoas além de qualquer pacote (400): "não temos pacote" | passou |  |
| 3 datas inválidas seguidas chamam a equipe | passou |  |
| 3 respostas inválidas de pessoas chamam a equipe | passou |  |
| resposta de áudio/imagem na data: avisa, não conta tentativa | passou |  |
| "sair" no primeiro passo (data de entrada) | passou |  |
| "sair" no passo do meio (pessoas) | passou |  |
| "sair" no último passo (ações do pacote) | passou |  |
| "cancelar" no primeiro passo (data de entrada) | passou |  |
| "cancelar" no passo do meio (pessoas) | passou |  |
| "cancelar" no último passo (ações do pacote) | passou |  |
| "voltar" no primeiro passo (data de entrada) mostra o menu | passou |  |
| "voltar" no passo do meio refaz a data de saída | passou |  |
| "voltar" no último passo (ações) refaz a lista de pacotes | passou |  |
| "menu" no meio abandona e mostra o menu | passou |  |
| "atendente" no meio chama a equipe | passou |  |
| frase com "voltar" no meio não volta ("quero voltar dia 20") | passou |  |

### Eventos

| Cenário | Resultado | Observação |
|---|---|---|
| caminho feliz até o pacote | passou |  |
| erro: data inválida | passou |  |
| erro: data passada | passou |  |
| erro: pessoas inválido | passou |  |
| 3 pessoas inválidas chamam a equipe | passou |  |
| "sair" no primeiro passo | passou |  |
| "cancelar" no passo do meio | passou |  |
| "parar" no último passo (ações) | passou |  |
| "voltar" no meio refaz a data do evento | passou |  |

### Restaurante (cardápio)

| Cenário | Resultado | Observação |
|---|---|---|
| caminho feliz: categoria mostra pratos e ações | passou |  |
| "Outras categorias" volta à lista | passou |  |
| texto fora da lista -> "não entendi" | passou |  |
| "sair" na lista de categorias (primeiro passo) | passou |  |
| "encerrar" nas ações (último passo) | passou |  |
| "voltar" nas ações volta à lista de categorias | passou |  |
| "voltar" na lista de categorias volta ao menu | passou |  |
| fotos/imagem na lista: avisa e repergunta | passou |  |

### Pedido antecipado

| Cenário | Resultado | Observação |
|---|---|---|
| caminho feliz até o resumo e confirmação | passou |  |
| erro: data inválida | passou |  |
| erro: data passada | passou |  |
| erro: horário inválido | passou |  |
| erro: pessoas inválido | passou |  |
| erro: pessoas acima do máximo (201) | passou |  |
| erro: quantidade inválida em texto livre | passou |  |
| 3 horários inválidos chamam a equipe | passou |  |
| observação longa demais (name > limite via nome) | passou |  |
| botão "Cancelar" no passo "mais algum prato" | passou |  |
| "sair" no primeiro passo (data) | passou |  |
| "cancelar" no passo do meio (pessoas) | passou |  |
| "parar" no último passo (resumo) | passou |  |
| após cancelar, nada fica gravado: novo pedido pergunta a data de novo | passou |  |
| "voltar" no passo do meio refaz o horário | passou |  |
| "voltar" no primeiro passo (data) mostra o menu | passou |  |
| "voltar" no resumo refaz a pergunta anterior sem duplicar pratos | passou |  |
| mídia (áudio) na pergunta de horário: avisa e repergunta | passou |  |

### Pedido de reserva

| Cenário | Resultado | Observação |
|---|---|---|
| caminho feliz (hospedagem) | passou |  |
| erro: data inválida | passou |  |
| erro: data passada | passou |  |
| erro: saída antes da entrada | passou |  |
| erro: pessoas inválido / acima da capacidade | passou |  |
| erro: nome longo demais (130 caracteres) | passou |  |
| 3 datas inválidas chamam a equipe | passou |  |
| "sair" no primeiro passo | passou |  |
| "cancelar" no passo do meio (data de saída) | passou |  |
| "encerrar" no último passo (resumo) | passou |  |
| "voltar" no passo do meio refaz a pergunta anterior | passou |  |
| "voltar" no resumo refaz as observações | passou |  |
| botão "Cancelar" no resumo (fluxo antigo) | passou |  |
| após "Quero reservar" em hospedagem: não repergunta data/pessoas | passou |  |

### Ver no site

| Cenário | Resultado | Observação |
|---|---|---|
| caminho feliz: link da vitrine | passou |  |
| "sair" depois do link | passou |  |

### Equipe (fora do horário)

| Cenário | Resultado | Observação |
|---|---|---|
| botão chama a equipe: mensagem fora do horário | passou |  |
| enquanto aguarda a equipe o robô fica em silêncio | passou |  |
| aguardando equipe: "menu" ainda reabre o menu | passou |  |
| aguardando equipe: "sair" despede-se e mantém o pedido na fila | passou |  |
| equipe devolve ao robô (released) e o robô volta ao menu | passou |  |

### Confirmação de datas

| Cenário | Resultado | Observação |
|---|---|---|
| hospedagem: entrada com dia da semana e feriado (Tiradentes) | passou |  |
| hospedagem: saída com noites ("2 noites, de quarta 21/04 a sexta 23/04") | passou |  |
| fim de semana usa "no sábado" e 1 noite no singular | passou |  |
| evento: Sexta-feira Santa calculada (26/03/2027) | passou |  |
| pedido antecipado: Natal | passou |  |
| data inválida não é confirmada | passou |  |

## Trechos de conversa (reais)

**Cancelar no meio da hospedagem**

```text
> t:oi
Que bom te ver de novo, Ana! 😊
---
Como posso te ajudar hoje? Toque em *Ver opções* e escolha 👇 [lodging_packages=🏡 Hospedagem | event_packages=🎉 Eventos e festas | restaurant_menu=🍲 Restaurante | advance_order=🍽️ Pedido antecipado | reservation_request
> l:lodging_packages
Para mostrar só os pacotes que cabem no seu grupo, preciso de duas informações: a data e quantas pessoas 😊 A equipe confirma a disponibilidade depois.
---
Qual a data de entrada? 📅 (ex.: 12/12)
> t:12/12
Entrada no sábado, 12/12/2026 📅
---
E a data de saída?
> t:14/12
Saída na segunda-feira, 14/12/2026 📅
2 noites, de sábado 12/12 a segunda 14/12
---
Quantas pessoas vêm? 👨‍👩‍👧‍👦
> t:sair
Tudo bem! Cancelei por aqui. Quando quiser, é só mandar um oi 😊
```

**Voltar no passo do meio**

```text
> t:oi
Que bom te ver de novo, Ana! 😊
---
Como posso te ajudar hoje? Toque em *Ver opções* e escolha 👇 [lodging_packages=🏡 Hospedagem | event_packages=🎉 Eventos e festas | restaurant_menu=🍲 Restaurante | advance_order=🍽️ Pedido antecipado | reservation_request
> l:lodging_packages
Para mostrar só os pacotes que cabem no seu grupo, preciso de duas informações: a data e quantas pessoas 😊 A equipe confirma a disponibilidade depois.
---
Qual a data de entrada? 📅 (ex.: 12/12)
> t:12/12
Entrada no sábado, 12/12/2026 📅
---
E a data de saída?
> t:14/12
Saída na segunda-feira, 14/12/2026 📅
2 noites, de sábado 12/12 a segunda 14/12
---
Quantas pessoas vêm? 👨‍👩‍👧‍👦
> t:voltar
E a data de saída?
> t:15/12
Saída na terça-feira, 15/12/2026 📅
3 noites, de sábado 12/12 a terça 15/12
---
Quantas pessoas vêm? 👨‍👩‍👧‍👦
```

**Frase com "sair" não cancela**

```text
> t:oi
Que bom te ver de novo, Ana! 😊
---
Como posso te ajudar hoje? Toque em *Ver opções* e escolha 👇 [lodging_packages=🏡 Hospedagem | event_packages=🎉 Eventos e festas | restaurant_menu=🍲 Restaurante | advance_order=🍽️ Pedido antecipado | reservation_request
> t:quero sair para jantar dia 10
Nosso restaurante está em fase de abertura e atende com pedido antecipado 🍲 Faça seu pedido com pelo menos 1 dia de antecedência para a cozinha preparar tudo com carinho.
---
Posso te ajudar em mais alguma coisa? 💚 [faq=❓ Outr
```

**Data com feriado e noites**

```text
> t:oi

---
Oi, Ana! 🌿 Que alegria receber você aqui no *Cliente piloto*.

Sou a assistente virtual e vou te ajudar rapidinho, a qualquer hora do dia.
---
Como posso te ajudar hoje? Toque em *Ver opções* e escolha 👇 [lodging_packages=🏡 Hospedagem | event_pack
> l:lodging_packages
Para mostrar só os pacotes que cabem no seu grupo, preciso de duas informações: a data e quantas pessoas 😊 A equipe confirma a disponibilidade depois.
---
Qual a data de entrada? 📅 (ex.: 12/12)
> t:21/04/2027
Entrada na quarta-feira, 21/04/2027 📅
É feriado de Tiradentes 🇧🇷
---
E a data de saída?
> t:23/04/2027
Saída na sexta-feira, 23/04/2027 📅
2 noites, de quarta 21/04 a sexta 23/04
---
Quantas pessoas vêm? 👨‍👩‍👧‍👦
```

## Não executado no simulador (e por quê)

- **Equipe dentro do horário e exceções (Natal 10h–13h):** o ambiente rodou fora do horário; o caminho dentro do horário está em `botFlows.test.ts` (A1.4, relógio injetado), não neste simulador.
- **Localização enviada pelo cliente:** o simulador não tem comando de localização; coberto em `botFlows.test.ts` (`sendLocation`).
- **Observação com mais de 1000 caracteres:** o próprio simulador recusa texto acima de 1000; coberto em `botFlows.test.ts` (N3).
- **Listas com mais de 8 itens (paginação ida e volta):** a base de desenvolvimento não tem itens suficientes e o script de itens fictícios não foi feito; coberto só pelos testes do SDK (8/9/10/11 itens, ida, volta, escolha na página 2).
- **Botão "Reiniciar conversa" na tela:** a API (`DELETE /v1/simulator/conversations`) foi exercitada (204 e o menu volta limpo) e o botão tem teste de componente no SDK; não foi clicado num navegador.
- **Não implementado ainda (pedidos posteriores do dono):** lista "Quantas pessoas" com linhas, botão "Não, obrigado", resumo completo da reserva, `cta_url`/localização nativa/link clicável no simulador, código copiável, horário de atendimento nas mensagens, venda cruzada estadia → restaurante.
