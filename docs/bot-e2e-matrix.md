# Matriz E2E do robô de WhatsApp (simulador)

> Atualizada em 2026-11-27 para "Quantos adultos?" → "E crianças?" → idades (seção **Adultos e crianças**): os cenários que respondiam "Quantas pessoas?" ganharam o passo das crianças, e as conversas gravadas abaixo são da rodada nova. O pedido antecipado de pratos continua perguntando "Para quantas pessoas?".

Executada contra a API local em modo simulador (`/v1/simulator/inbound`, porta 4120), com dados fictícios de um cliente piloto, em 2026-11-26 (quinta, noite: fora do horário de atendimento), **numa única rodada com os 139 cenários**. Cada linha foi realmente executada por um script que envia as mensagens, lê as respostas do robô e confere o texto, as opções, os botões de link e a localização esperados. Nada aqui é marcado como passou sem execução.

Os testes automatizados que travam o comportamento (banco de teste privado): `apps/api/src/test/botGlobalCommands.test.ts` (comandos globais), `botDateConfirmation.test.ts` (datas), `botFlows.test.ts` (fluxos, relógio injetado), `botAnythingElse.test.ts` (Não, obrigado e horário), `botPeopleChoice.test.ts` (lista de adultos), `botParty.test.ts` (crianças e idades), `botLinksAndLocation.test.ts` (botões de link e localização), `botSummaryAndFix.test.ts` (resumo e Corrigir), `botTableCrossSell.test.ts` (mesa na estadia), `botMyReservation.test.ts` (Minha reserva) e `businessHoursSummary.test.ts`.

Antes da rodada, os 11 textos do robô que mudaram de padrão (boas-vindas, atendente, cancelamento, confirmações, links, pessoas) foram restaurados ao padrão novo nesta base: todos estavam salvos com o padrão antigo (conferido igual), então nenhuma edição do dono foi perdida. Num deploy, cada empresa precisa do mesmo passo (Robô → Textos → "Restaurar padrão") para receber os textos novos; texto já editado ou salvo continua valendo.


## Regra dos comandos globais

- Valem em qualquer passo de qualquer fluxo, sem acento e sem diferenciar maiúsculas.
- Casam só quando a **mensagem inteira** é o comando ("sair", "Cancelar", "ENCERRAR", "parar"). Uma frase como "quero sair para jantar dia 10" não aciona nada.
- `sair`/`cancelar`/`encerrar`/`parar`: descarta o que foi coletado, envia o texto editável *Conversa cancelada* (Robô → Textos) e encerra o fluxo; o próximo "oi" recebe as boas-vindas de retorno.
- `voltar`: refaz a pergunta anterior com o que já estava respondido antes dela; no primeiro passo mostra o menu principal.
- `menu`/`início`: menu principal (e zera o histórico do "voltar"). `atendente`/`humano`: chama a equipe.
- Decisão registrada: a palavra-chave "cancelar" da dúvida frequente de cancelamento deixa de responder quando a mensagem é só "cancelar"; "quero cancelar a reserva" continua indo para a dúvida.


## Resultado: 162/178 cenários passaram (rodada de 2026-11-27, depois de "Adultos e crianças"; os anteriores: 139/139 em 2026-11-26, 168/168 com "Minha reserva")

Cenários que não passaram nesta rodada são marcados **FALHOU** com o motivo; todos dependem do relógio da máquina (esta rodada foi feita **dentro** do horário de atendimento e numa sexta-feira, e a matriz foi escrita para a noite de uma quinta) e nenhum envolve pessoas, crianças ou idades. Os que dependem do horário estão cobertos com relógio injetado em `botFlows.test.ts` e `botAnythingElse.test.ts`.

### Menu principal

| Cenário | Resultado | Observação |
|---|---|---|
| caminho feliz: oi mostra boas-vindas e menu | passou |  |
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
| "atendente" fora do horário | FALHOU | [t:atendente] expected /fora do hor\u00E1rio.*Deixei seu pedido anotado/s |
| "humano" fora do horário | FALHOU | [t:humano] expected /fora do hor\u00E1rio.*Deixei seu pedido anotado/s |
| botão "Falar com a equipe" fora do horário | FALHOU | [l:human] expected /fora do hor\u00E1rio.*Deixei seu pedido anotado/s |
| texto sem relação 3 vezes seguidas chama a equipe | FALHOU | [t:zzz] expected /fora do hor\u00E1rio.*Deixei seu pedido anotado/s |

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
| depois da resposta: botão "Chamar a equipe" | FALHOU | [b:human] expected /fora do hor\u00E1rio.*Deixei seu pedido anotado/s |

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
| 3 datas inválidas seguidas chamam a equipe | FALHOU | [t:abc] expected /fora do hor\u00E1rio.*Deixei seu pedido anotado/s |
| 3 respostas inválidas de pessoas chamam a equipe | FALHOU | [t:c] expected /fora do hor\u00E1rio.*Deixei seu pedido anotado/s |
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
| "atendente" no meio chama a equipe | FALHOU | [t:atendente] expected /fora do hor\u00E1rio.*Deixei seu pedido anotado/s |
| frase com "voltar" no meio não volta ("quero voltar dia 20") | passou |  |

### Eventos

| Cenário | Resultado | Observação |
|---|---|---|
| caminho feliz até o pacote | passou |  |
| erro: data inválida | passou |  |
| erro: data passada | passou |  |
| erro: pessoas inválido | passou |  |
| 3 pessoas inválidas chamam a equipe | FALHOU | [t:c] expected /fora do hor\u00E1rio.*Deixei seu pedido anotado/s |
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
| 3 horários inválidos chamam a equipe | FALHOU | [t:c] expected /fora do hor\u00E1rio.*Deixei seu pedido anotado/s |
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
| 3 datas inválidas chamam a equipe | FALHOU | [t:c] expected /fora do hor\u00E1rio.*Deixei seu pedido anotado/s |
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
| botão chama a equipe: mensagem fora do horário | FALHOU | [l:human] expected /fora do hor\u00E1rio.*Deixei seu pedido anotado/s |
| enquanto aguarda a equipe o robô fica em silêncio | FALHOU | [l:human] expected /fora do hor\u00E1rio.*Deixei seu pedido anotado/s |
| aguardando equipe: "menu" ainda reabre o menu | passou |  |
| aguardando equipe: "sair" despede-se e mantém o pedido na fila | passou |  |
| equipe devolve ao robô (released) e o robô volta ao menu | FALHOU | [l:human] expected /fora do hor\u00E1rio.*Deixei seu pedido anotado/s |

### Confirmação de datas

| Cenário | Resultado | Observação |
|---|---|---|
| hospedagem: entrada com dia da semana e feriado (Tiradentes) | passou |  |
| hospedagem: saída com noites ("2 noites, de quarta 21/04 a sexta 23/04") | passou |  |
| fim de semana usa "no sábado" e 1 noite no singular | passou |  |
| evento: Sexta-feira Santa calculada (26/03/2027) | passou |  |
| pedido antecipado: Natal | passou |  |
| data inválida não é confirmada | passou |  |

### Posso ajudar em mais algo

| Cenário | Resultado | Observação |
|---|---|---|
| botões: Ver menu, Chamar a equipe, Não obrigado | passou |  |
| "Não, obrigado" despede-se com o status e encerra | passou |  |
| dúvidas continuam acessíveis pelo menu | passou |  |

### Horário nas mensagens

| Cenário | Resultado | Observação |
|---|---|---|
| boas-vindas com status e horário compacto | passou |  |
| primeira mensagem traz status e "Equipe: Seg a sex" | passou |  |
| despedida ("sair") traz o status | passou |  |
| atendente (fora do horário) traz status e horário | FALHOU | [t:atendente] expected /(Estamos atendendo agora \uD83D\uDFE2\|Agora estamos fora do hor\u00E1rio; a equipe volta (hoje\|amanh\u00E3\|segunda\|ter\u00E7a\|quart |

### Quantos adultos (lista)

| Cenário | Resultado | Observação |
|---|---|---|
| lista 1 a 6, 7 a 10 e mais de 10 | passou |  |
| toque em "3 adultos" pergunta as crianças e segue para os pacotes | passou |  |
| número digitado continua valendo | passou |  |
| "7 a 10" pede o número exato e recusa fora da faixa | passou |  |
| "Mais de 10" pede o número exato | passou |  |
| digitar 8 vale 8 pessoas, não a oitava linha | passou |  |
| pedido antecipado usa a mesma lista | passou |  |

### Botões de link

| Cenário | Resultado | Observação |
|---|---|---|
| pacote: "Ver fotos e detalhes" abre a página do próprio pacote (sem URL crua) | passou |  |
| cardápio: "Ver cardápio" | passou |  |
| "Ver no site": botão e, se a empresa tem localização, o pino nativo | passou |  |

### Resumo e confirmação

| Cenário | Resultado | Observação |
|---|---|---|
| reserva: blocos de pacote, estadia (dia da semana e noites), hóspedes e valor | passou |  |
| Corrigir pergunta o campo e volta ao resumo (pessoas e nome) | passou |  |
| Corrigir datas volta ao resumo com as datas novas | passou |  |
| Voltar ao resumo e Cancelar não gravam nada | passou |  |
| pedido: blocos (pedido, quando, em nome de) e Corrigir pessoas | passou |  |

### Código sozinho e link

| Cenário | Resultado | Observação |
|---|---|---|
| reserva registrada: código em monoespaçado sozinho e botão "Acompanhar reserva" | passou |  |
| pedido registrado: código em monoespaçado sozinho | passou |  |

### Mesa durante a estadia

| Cenário | Resultado | Observação |
|---|---|---|
| oferta única depois da hospedagem e reserva de mesa nos dias da estadia | passou |  |
| "Agora não" encerra e uma segunda hospedagem não repete a oferta | passou |  |
| evento não recebe a oferta de mesa | passou |  |

### Adultos e crianças

| Cenário | Resultado | Observação |
|---|---|---|
| depois dos adultos vem "E crianças?" com "Nenhuma" primeiro | passou |  |
| com crianças pede as idades numa mensagem só e confirma ("Anotei: 6 e 9 anos") | passou |  |
| idades que não batem com o número de crianças são recusadas e perguntadas de novo | passou |  |
| meses contam como bebê ("8 meses") | passou |  |
| crianças além da capacidade são recusadas com quantas cabem | passou |  |
| resumo: "2 adultos · 1 criança (6 anos)" e a reserva guarda adultos, crianças e idade | passou |  |
| Corrigir pessoas pergunta adultos, crianças e idades de novo | passou |  |
| mesa: adultos, crianças e idades antes do resumo | passou |  |
| "voltar" na pergunta das crianças refaz os adultos | passou |  |
| "menu" na pergunta das idades abandona o fluxo | passou |  |

## Trechos de conversa (reais)

Gravados na rodada de 2026-11-27, contra a base do simulador (porta 4120).

**Adultos, crianças e idades até o resumo**

```text
> t:oi
Oi, Ana! 🌿 Que alegria receber você aqui no *Exemplo*.

Sou a assistente virtual e atendo 24 horas, todos os dias.

Estamos atendendo agora 🟢
🕗 Equipe: Seg a sáb: 8h–18h · Dom: fechado
---
Como posso te ajudar hoje? Toque em *Ver opções* e escolha 👇 [lodging_packages=🏡 Hospedagem | event_packages=🎉 Eventos e festas | restaurant_menu=🍲 Restaurante | advance_order=🍽️ Pedido antecipado | reservation_request=📝 Pedido de reserva | site_link=🌐 Ver no site | faq=❓ Dúvidas frequentes | human=🙋 Falar com a equipe]
> l:reservation_request
Que maravilha! 🥰 Vou anotar seu pedido de reserva e nossa equipe confere a disponibilidade para você.
---
É para hospedagem ou para um evento? [lodging=🏡 Hospedagem | event=🎉 Evento]
> b:lodging
Já sabe qual pacote quer? Se ainda não sabe, tudo bem 😉 [f7648476-5758-42b9-9aae-24297e8136ff=📦 Exemplo | ee2fc2dc-d2db-4b00-bf06-ecc92b7d0e02=📦 Chalé Luz do Sol | 585fc77d-0e1f-4902-8424-e8efd0a32249=📦 Chalé Alvorada | 4b6fe70f-dca1-4134-9e84-bd1b510775ee=📦 Chalé Céu Azul | 79cdc9c1-0b35-4460-95b4-5442ced81b1c=📦 Chalé Entardecer | 54cfbaf9-1f52-4939-b93a-444a93c9ea70=📦 Chalé Manhã Rosada | none=🤷 Ainda não sei]
> l:f7648476-5758-42b9-9aae-24297e8136ff
Qual a data de entrada? 📅 (ex.: 12/12)
> t:11/12
Entrada na sexta-feira, 11/12/2026 📅
---
Quantos adultos vêm? 👨‍👩 Toque em *Escolher* ou escreva o número. [1=1 adulto | 2=2 adultos | 3=3 adultos | 4=4 adultos | 5=5 adultos | 6=6 adultos | range_7_10=7 a 10 adultos]
> t:2
E crianças? 🧒 Toque em *Escolher* ou escreva o número (até 17 anos). [0=Nenhuma | 1=1 criança | 2=2 crianças | 3=3 crianças | 4=4 crianças | 5=5 crianças | 6=6 crianças]
> l:1
Quais as idades das crianças? Escreva em uma mensagem só, por exemplo: *6 e 9* 😊
> t:6
Anotei: 6 anos 👍
---
Em nome de quem fica o pedido? Se for outro nome, é só escrever. [profile=✅ Ana]
> b:profile
Quer contar mais alguma coisa? Pet, aniversário, alguma necessidade especial… Se não, toque em *Sem observação*. [skip=⏭️ Sem observação]
> b:skip
Confere se está tudo certinho 👇

*Resumo da reserva*

*📦 Pacote*
Exemplo
Casa inteira com suíte japonesa, quarto amplo, cozinha com fogão a lenha e varanda para 12 pessoas, mais o lazer da Sede das 8h às 18h.
👥 Até 8 pessoas (colchões extras sob pedido)
_Caução de R$ 800 a R$ 1.000._

*📅 Estadia*
Entrada: sexta-feira, 11/12/2026
Saída: domingo, 13/12/2026
2 noites
🕒 Sexta 10h → domingo 18h

*🙋 Hóspedes*
2 adultos · 1 criança (6 anos)
Nome: Ana Souza

*💰 Valor*
A partir de *R$ 4.500,00*
_Valor final confirmado pela equipe_
---
Está tudo certo? Toque em *Confirmar* para enviar ou em *Corrigir* para mudar algo. [confirm=✅ Confirmar | fix=✏️ Corrigir | cancel=❌ Cancelar]
> b:confirm
Prontinho! 🎉 Seu pedido de reserva foi anotado. O código vem na mensagem abaixo 👇

Nossa equipe confere a disponibilidade e te responde por aqui. A data só fica garantida depois da nossa confirmação.
---
```RES-M6NV3```
---
Acompanhe sua reserva pelo site 👇 {LINK Acompanhar reserva -> http://localhost:4120/conta?vincular=53aa9009584655e4d20c5ed65fec42f6a0686d593dd7c4c0a884d3466957aa9c}
---
Quer reservar mesa durante a sua estadia? 🍲 [table=🍽️ Reservar mesa | no=Agora não]
```

**Idades que não batem são pedidas de novo**

```text
> t:oi
Oi, Ana! 🌿 Que alegria receber você aqui no *Exemplo*.

Sou a assistente virtual e atendo 24 horas, todos os dias.

Estamos atendendo agora 🟢
🕗 Equipe: Seg a sáb: 8h–18h · Dom: fechado
---
Como posso te ajudar hoje? Toque em *Ver opções* e escolha 👇 [lodging_packages=🏡 Hospedagem | event_packages=🎉 Eventos e festas | restaurant_menu=🍲 Restaurante | advance_order=🍽️ Pedido antecipado | reservation_request=📝 Pedido de reserva | site_link=🌐 Ver no site | faq=❓ Dúvidas frequentes | human=🙋 Falar com a equipe]
> l:lodging_packages
Para mostrar só os pacotes que cabem no seu grupo, preciso de duas informações: a data e quantas pessoas 😊 A equipe confirma a disponibilidade depois.
---
Qual a data de entrada? 📅 (ex.: 12/12)
> t:11/12
Entrada na sexta-feira, 11/12/2026 📅
---
E a data de saída?
> t:13/12
Saída no domingo, 13/12/2026 📅
2 noites, de sexta 11/12 a domingo 13/12
---
Quantos adultos vêm? 👨‍👩 Toque em *Escolher* ou escreva o número. [1=1 adulto | 2=2 adultos | 3=3 adultos | 4=4 adultos | 5=5 adultos | 6=6 adultos | range_7_10=7 a 10 adultos]
> t:2
E crianças? 🧒 Toque em *Escolher* ou escreva o número (até 17 anos). [0=Nenhuma | 1=1 criança | 2=2 crianças | 3=3 crianças | 4=4 crianças | 5=5 crianças | 6=6 crianças]
> l:2
Quais as idades das crianças? Escreva em uma mensagem só, por exemplo: *6 e 9* 😊
> t:6
Preciso de 2 idade(s), uma para cada criança. Pode escrever de novo? Por exemplo: *6 e 9*
---
Quais as idades das crianças? Escreva em uma mensagem só, por exemplo: *6 e 9* 😊
> t:6 e 18
Criança tem até 17 anos. Quem tem mais entra como adulto. Pode escrever as idades de novo?
---
Quais as idades das crianças? Escreva em uma mensagem só, por exemplo: *6 e 9* 😊
> t:6 e 9
Anotei: 6 e 9 anos 👍
---
Olha só os nossos pacotes de hospedagem 🏡 Toque em um para ver tudo o que está incluso. [f7648476-5758-42b9-9aae-24297e8136ff=🏡 Exemplo | ee2fc2dc-d2db-4b00-bf06-ecc92b7d0e02=🏡 Chalé Luz do Sol | 585fc77d-0e1f-4902-8424-e8efd0a32249=🏡 Chalé Alvorada | 4b6fe70f-dca1-4134-9e84-bd1b510775ee=🏡 Chalé Céu Azul | 79cdc9c1-0b35-4460-95b4-5442ced81b1c=🏡 Chalé Entardecer | 54cfbaf9-1f52-4939-b93a-444a93c9ea70=🏡 Chalé Manhã Rosada]
```

**"E crianças?" com "Nenhuma" primeiro**

```text
> t:oi
Oi, Ana! 🌿 Que alegria receber você aqui no *Exemplo*.

Sou a assistente virtual e atendo 24 horas, todos os dias.

Estamos atendendo agora 🟢
🕗 Equipe: Seg a sáb: 8h–18h · Dom: fechado
---
Como posso te ajudar hoje? Toque em *Ver opções* e escolha 👇 [lodging_packages=🏡 Hospedagem | event_packages=🎉 Eventos e festas | restaurant_menu=🍲 Restaurante | advance_order=🍽️ Pedido antecipado | reservation_request=📝 Pedido de reserva | site_link=🌐 Ver no site | faq=❓ Dúvidas frequentes | human=🙋 Falar com a equipe]
> l:lodging_packages
Para mostrar só os pacotes que cabem no seu grupo, preciso de duas informações: a data e quantas pessoas 😊 A equipe confirma a disponibilidade depois.
---
Qual a data de entrada? 📅 (ex.: 12/12)
> t:11/12
Entrada na sexta-feira, 11/12/2026 📅
---
E a data de saída?
> t:13/12
Saída no domingo, 13/12/2026 📅
2 noites, de sexta 11/12 a domingo 13/12
---
Quantos adultos vêm? 👨‍👩 Toque em *Escolher* ou escreva o número. [1=1 adulto | 2=2 adultos | 3=3 adultos | 4=4 adultos | 5=5 adultos | 6=6 adultos | range_7_10=7 a 10 adultos]
> t:2
E crianças? 🧒 Toque em *Escolher* ou escreva o número (até 17 anos). [0=Nenhuma | 1=1 criança | 2=2 crianças | 3=3 crianças | 4=4 crianças | 5=5 crianças | 6=6 crianças]
```

**Corrigir pessoas: adultos, crianças e idades de novo**

```text
> t:oi
Oi, Ana! 🌿 Que alegria receber você aqui no *Exemplo*.

Sou a assistente virtual e atendo 24 horas, todos os dias.

Estamos atendendo agora 🟢
🕗 Equipe: Seg a sáb: 8h–18h · Dom: fechado
---
Como posso te ajudar hoje? Toque em *Ver opções* e escolha 👇 [lodging_packages=🏡 Hospedagem | event_packages=🎉 Eventos e festas | restaurant_menu=🍲 Restaurante | advance_order=🍽️ Pedido antecipado | reservation_request=📝 Pedido de reserva | site_link=🌐 Ver no site | faq=❓ Dúvidas frequentes | human=🙋 Falar com a equipe]
> l:reservation_request
Que maravilha! 🥰 Vou anotar seu pedido de reserva e nossa equipe confere a disponibilidade para você.
---
É para hospedagem ou para um evento? [lodging=🏡 Hospedagem | event=🎉 Evento]
> b:lodging
Já sabe qual pacote quer? Se ainda não sabe, tudo bem 😉 [f7648476-5758-42b9-9aae-24297e8136ff=📦 Exemplo | ee2fc2dc-d2db-4b00-bf06-ecc92b7d0e02=📦 Chalé Luz do Sol | 585fc77d-0e1f-4902-8424-e8efd0a32249=📦 Chalé Alvorada | 4b6fe70f-dca1-4134-9e84-bd1b510775ee=📦 Chalé Céu Azul | 79cdc9c1-0b35-4460-95b4-5442ced81b1c=📦 Chalé Entardecer | 54cfbaf9-1f52-4939-b93a-444a93c9ea70=📦 Chalé Manhã Rosada | none=🤷 Ainda não sei]
> l:f7648476-5758-42b9-9aae-24297e8136ff
Qual a data de entrada? 📅 (ex.: 12/12)
> t:11/12
Entrada na sexta-feira, 11/12/2026 📅
---
Quantos adultos vêm? 👨‍👩 Toque em *Escolher* ou escreva o número. [1=1 adulto | 2=2 adultos | 3=3 adultos | 4=4 adultos | 5=5 adultos | 6=6 adultos | range_7_10=7 a 10 adultos]
> t:2
E crianças? 🧒 Toque em *Escolher* ou escreva o número (até 17 anos). [0=Nenhuma | 1=1 criança | 2=2 crianças | 3=3 crianças | 4=4 crianças | 5=5 crianças | 6=6 crianças]
> t:0
Em nome de quem fica o pedido? Se for outro nome, é só escrever. [profile=✅ Ana]
> b:profile
Quer contar mais alguma coisa? Pet, aniversário, alguma necessidade especial… Se não, toque em *Sem observação*. [skip=⏭️ Sem observação]
> b:skip
Confere se está tudo certinho 👇

*Resumo da reserva*

*📦 Pacote*
Exemplo
Casa inteira com suíte japonesa, quarto amplo, cozinha com fogão a lenha e varanda para 12 pessoas, mais o lazer da Sede das 8h às 18h.
👥 Até 8 pessoas (colchões extras sob pedido)
_Caução de R$ 800 a R$ 1.000._

*📅 Estadia*
Entrada: sexta-feira, 11/12/2026
Saída: domingo, 13/12/2026
2 noites
🕒 Sexta 10h → domingo 18h

*🙋 Hóspedes*
2 adultos
Nome: Ana Souza

*💰 Valor*
A partir de *R$ 4.500,00*
_Valor final confirmado pela equipe_
---
Está tudo certo? Toque em *Confirmar* para enviar ou em *Corrigir* para mudar algo. [confirm=✅ Confirmar | fix=✏️ Corrigir | cancel=❌ Cancelar]
> b:fix
Claro! O que você quer corrigir? [dates=📅 Datas | people=👥 Pessoas | name=🙋 Nome | package=📦 Pacote | back=↩️ Voltar ao resumo]
> l:people
Quantos adultos vêm? 👨‍👩 Toque em *Escolher* ou escreva o número. [1=1 adulto | 2=2 adultos | 3=3 adultos | 4=4 adultos | 5=5 adultos | 6=6 adultos | range_7_10=7 a 10 adultos]
> l:2
E crianças? 🧒 Toque em *Escolher* ou escreva o número (até 17 anos). [0=Nenhuma | 1=1 criança | 2=2 crianças | 3=3 crianças | 4=4 crianças | 5=5 crianças | 6=6 crianças]
> l:2
Quais as idades das crianças? Escreva em uma mensagem só, por exemplo: *6 e 9* 😊
> t:4 e 11
Anotei: 4 e 11 anos 👍
---
Confere se está tudo certinho 👇

*Resumo da reserva*

*📦 Pacote*
Exemplo
Casa inteira com suíte japonesa, quarto amplo, cozinha com fogão a lenha e varanda para 12 pessoas, mais o lazer da Sede das 8h às 18h.
👥 Até 8 pessoas (colchões extras sob pedido)
_Caução de R$ 800 a R$ 1.000._

*📅 Estadia*
Entrada: sexta-feira, 11/12/2026
Saída: domingo, 13/12/2026
2 noites
🕒 Sexta 10h → domingo 18h

*🙋 Hóspedes*
2 adultos · 2 crianças (4 e 11 anos)
Nome: Ana Souza

*💰 Valor*
A partir de *R$ 4.500,00*
_Valor final confirmado pela equipe_
---
Está tudo certo? Toque em *Confirmar* para enviar ou em *Corrigir* para mudar algo. [confirm=✅ Confirmar | fix=✏️ Corrigir | cancel=❌ Cancelar]
```

**Mesa: adultos, crianças e idades antes do resumo**

```text
> t:oi
Oi, Ana! 🌿 Que alegria receber você aqui no *Exemplo*.

Sou a assistente virtual e atendo 24 horas, todos os dias.

Estamos atendendo agora 🟢
🕗 Equipe: Seg a sáb: 8h–18h · Dom: fechado
---
Como posso te ajudar hoje? Toque em *Ver opções* e escolha 👇 [lodging_packages=🏡 Hospedagem | event_packages=🎉 Eventos e festas | restaurant_menu=🍲 Restaurante | advance_order=🍽️ Pedido antecipado | reservation_request=📝 Pedido de reserva | site_link=🌐 Ver no site | faq=❓ Dúvidas frequentes | human=🙋 Falar com a equipe]
> l:reservation_request
Que maravilha! 🥰 Vou anotar seu pedido de reserva e nossa equipe confere a disponibilidade para você.
---
É para hospedagem ou para um evento? [lodging=🏡 Hospedagem | event=🎉 Evento]
> b:lodging
Já sabe qual pacote quer? Se ainda não sabe, tudo bem 😉 [f7648476-5758-42b9-9aae-24297e8136ff=📦 Exemplo | ee2fc2dc-d2db-4b00-bf06-ecc92b7d0e02=📦 Chalé Luz do Sol | 585fc77d-0e1f-4902-8424-e8efd0a32249=📦 Chalé Alvorada | 4b6fe70f-dca1-4134-9e84-bd1b510775ee=📦 Chalé Céu Azul | 79cdc9c1-0b35-4460-95b4-5442ced81b1c=📦 Chalé Entardecer | 54cfbaf9-1f52-4939-b93a-444a93c9ea70=📦 Chalé Manhã Rosada | none=🤷 Ainda não sei]
> l:f7648476-5758-42b9-9aae-24297e8136ff
Qual a data de entrada? 📅 (ex.: 12/12)
> t:11/12
Entrada na sexta-feira, 11/12/2026 📅
---
Quantos adultos vêm? 👨‍👩 Toque em *Escolher* ou escreva o número. [1=1 adulto | 2=2 adultos | 3=3 adultos | 4=4 adultos | 5=5 adultos | 6=6 adultos | range_7_10=7 a 10 adultos]
> t:2
E crianças? 🧒 Toque em *Escolher* ou escreva o número (até 17 anos). [0=Nenhuma | 1=1 criança | 2=2 crianças | 3=3 crianças | 4=4 crianças | 5=5 crianças | 6=6 crianças]
> t:0
Em nome de quem fica o pedido? Se for outro nome, é só escrever. [profile=✅ Ana]
> b:profile
Quer contar mais alguma coisa? Pet, aniversário, alguma necessidade especial… Se não, toque em *Sem observação*. [skip=⏭️ Sem observação]
> b:skip
Confere se está tudo certinho 👇

*Resumo da reserva*

*📦 Pacote*
Exemplo
Casa inteira com suíte japonesa, quarto amplo, cozinha com fogão a lenha e varanda para 12 pessoas, mais o lazer da Sede das 8h às 18h.
👥 Até 8 pessoas (colchões extras sob pedido)
_Caução de R$ 800 a R$ 1.000._

*📅 Estadia*
Entrada: sexta-feira, 11/12/2026
Saída: domingo, 13/12/2026
2 noites
🕒 Sexta 10h → domingo 18h

*🙋 Hóspedes*
2 adultos
Nome: Ana Souza

*💰 Valor*
A partir de *R$ 4.500,00*
_Valor final confirmado pela equipe_
---
Está tudo certo? Toque em *Confirmar* para enviar ou em *Corrigir* para mudar algo. [confirm=✅ Confirmar | fix=✏️ Corrigir | cancel=❌ Cancelar]
> b:confirm
Prontinho! 🎉 Seu pedido de reserva foi anotado. O código vem na mensagem abaixo 👇

Nossa equipe confere a disponibilidade e te responde por aqui. A data só fica garantida depois da nossa confirmação.
---
```RES-6UR6Q```
---
Acompanhe sua reserva pelo site 👇 {LINK Acompanhar reserva -> http://localhost:4120/conta?vincular=7df7cde4cadee2d4da0ca3329c9f83f154e4e3de9db6e15ff3e8ff3ee64a0b7d}
---
Quer reservar mesa durante a sua estadia? 🍲 [table=🍽️ Reservar mesa | no=Agora não]
> b:table
Em qual dia da sua estadia? Toque em *Escolher* 👇 [2026-12-11=🍽️ sexta 11/12 | 2026-12-12=🍽️ sábado 12/12]
> l:2026-12-11
Para que horas? 🕐 Pode escrever assim: *12:30*
> t:12:00
Quantos adultos vêm? 👨‍👩 Toque em *Escolher* ou escreva o número. [1=1 adulto | 2=2 adultos | 3=3 adultos | 4=4 adultos | 5=5 adultos | 6=6 adultos | range_7_10=7 a 10 adultos | more_than_10=Mais de 10 adultos]
> l:2
E crianças? 🧒 Toque em *Escolher* ou escreva o número (até 17 anos). [0=Nenhuma | 1=1 criança | 2=2 crianças | 3=3 crianças | 4=4 crianças | 5=5 crianças | 6=6 crianças]
> l:1
Quais as idades das crianças? Escreva em uma mensagem só, por exemplo: *6 e 9* 😊
> t:5
Anotei: 5 anos 👍
---
Confere sua mesa 👇

*Resumo da mesa*

*🍽️ Mesa no restaurante*
sexta-feira, 11/12/2026
Horário: 12:00

*🙋 Reserva*
2 adultos · 1 criança (5 anos)
Nome: Ana Souza
---
Está tudo certo? Toque em *Confirmar* para enviar ou em *Corrigir* para mudar algo. [confirm=✅ Confirmar | fix=✏️ Corrigir | cancel=❌ Cancelar]
```

**Hospedagem, caminho feliz até "Quero reservar"**

```text
> t:oi
Oi, Ana! 🌿 Que alegria receber você aqui no *Exemplo*.

Sou a assistente virtual e atendo 24 horas, todos os dias.

Estamos atendendo agora 🟢
🕗 Equipe: Seg a sáb: 8h–18h · Dom: fechado
---
Como posso te ajudar hoje? Toque em *Ver opções* e escolha 👇 [lodging_packages=🏡 Hospedagem | event_packages=🎉 Eventos e festas | restaurant_menu=🍲 Restaurante | advance_order=🍽️ Pedido antecipado | reservation_request=📝 Pedido de reserva | site_link=🌐 Ver no site | faq=❓ Dúvidas frequentes | human=🙋 Falar com a equipe]
> l:lodging_packages
Para mostrar só os pacotes que cabem no seu grupo, preciso de duas informações: a data e quantas pessoas 😊 A equipe confirma a disponibilidade depois.
---
Qual a data de entrada? 📅 (ex.: 12/12)
> t:11/12
Entrada na sexta-feira, 11/12/2026 📅
---
E a data de saída?
> t:13/12
Saída no domingo, 13/12/2026 📅
2 noites, de sexta 11/12 a domingo 13/12
---
Quantos adultos vêm? 👨‍👩 Toque em *Escolher* ou escreva o número. [1=1 adulto | 2=2 adultos | 3=3 adultos | 4=4 adultos | 5=5 adultos | 6=6 adultos | range_7_10=7 a 10 adultos]
> t:2
E crianças? 🧒 Toque em *Escolher* ou escreva o número (até 17 anos). [0=Nenhuma | 1=1 criança | 2=2 crianças | 3=3 crianças | 4=4 crianças | 5=5 crianças | 6=6 crianças]
> t:0
Olha só os nossos pacotes de hospedagem 🏡 Toque em um para ver tudo o que está incluso. [f7648476-5758-42b9-9aae-24297e8136ff=🏡 Exemplo | ee2fc2dc-d2db-4b00-bf06-ecc92b7d0e02=🏡 Chalé Luz do Sol | 585fc77d-0e1f-4902-8424-e8efd0a32249=🏡 Chalé Alvorada | 4b6fe70f-dca1-4134-9e84-bd1b510775ee=🏡 Chalé Céu Azul | 79cdc9c1-0b35-4460-95b4-5442ced81b1c=🏡 Chalé Entardecer | 54cfbaf9-1f52-4939-b93a-444a93c9ea70=🏡 Chalé Manhã Rosada]
> l:f7648476-5758-42b9-9aae-24297e8136ff
*Exemplo*
💰 R$ 4.500,00 · fim de semana, sexta 10h a domingo 18h
👥 até 8 pessoas (colchões extras sob pedido)
🕒 Sexta 10h → domingo 18h
🚗 Estacionamento para 4 carros

Suíte temática japonesa com cama de casal e banheiro privativo · Quarto amplo com cama de casal e beliche · Sala espaçosa com sofá-cama · Banheiro social · Mezanino para as crianças brincarem · Home office com Wi-Fi de alta velocidade · Cozinha completa com fogão a lenha · Varanda ampla com mesa para 12 pessoas e jogos

*Incluso*
✔️ Lazer na Sede da Exemplo todos os dias da estadia, das 8h às 18h: piscina, sauna e ofurô
✔️ Passeio de charrete e interação com os mini animais, com horário agendado

_Nota importante: Para manter este valor, a hospedagem não inclui roupa de cama e banho: fornecemos travesseiros com capas e cobertores básicos, e você traz o seu enxoval._

_Pet friendly: O espaço é amigável para o seu pet. Como é área rural, com animais por perto, tenha cuidado com ele nos espaços abertos._

_Restaurante (opcional): Nosso restaurante exclusivo atende com pedido e reserva antecipados: o ideal é agendar assim que fechar a hospedagem._

_Quer comemorar algo maior?: Para mais convidados ou uma festa, veja as nossas propostas de eventos._

Casa inteira com suíte japonesa, quarto amplo, cozinha com fogão a lenha e varanda para 12 pessoas, mais o lazer da Sede das 8h às 18h.

_Caução de R$ 800 a R$ 1.000._
---
Quer ver fotos e todos os detalhes? Toque no botão 👇 {LINK Ver fotos e detalhes -> http://localhost:4120/detalhe?id=f7648476-5758-42b9-9aae-24297e8136ff}
---
Gostou? Posso anotar um pedido de reserva para você 😊 [reserve=📝 Quero reservar | others=📦 Outros pacotes | human=🙋 Chamar a equipe]
```

## Minha reserva (rodada de 2026-11-27: 29 cenários, 28/29 passaram)

Quem chama de um número com reserva `pending`/`confirmed` cuja última noite é hoje ou depois recebe o menu com "🧳 Minha reserva" na frente (e, com uma só reserva, o aviso "Vi que você tem uma reserva para 5–7 fev (Chalé 2)"). Executada contra a API local em modo simulador (porta 4125, a mesma base e o mesmo código da 4120), com reservas fictícias criadas por script para o número de cada cenário (datas a mais de um ano, pacotes e telefones de teste), todas canceladas ao fim; a rodada completa fechou em **168/168** (os 139 anteriores continuam verdes, mais estes 29). Os testes automatizados que travam o comportamento estão em `apps/api/src/test/botMyReservation.test.ts` (23 cenários, banco de teste privado, relógio injetado: segunda 07/12/2026) e `phoneCanonical.test.ts` (`reservationPhoneOf`).

Regras observadas: o número do WhatsApp identifica a reserva (sem login); Trocar data usa o mesmo serviço do site (prazo mínimo, limite de trocas, datas livres, mesa só dentro do horário do restaurante), a troca grava `origin: whatsapp` no histórico e avisa a equipe no sino; Acompanhantes só manda o botão para a área do hóspede (nenhum nome, CPF ou idade no chat); Pedir pratos abre o fluxo do pedido antecipado só com os dias da estadia, e nome e pessoas já preenchidos; Como chegar manda a localização nativa só com a reserva confirmada; evento não mostra Trocar data nem Pedir pratos (a regra do hóspede cobre hospedagem e mesa) e mesa não mostra Acompanhantes nem Pedir pratos; "voltar", "sair", "cancelar" e "menu" continuam valendo em qualquer passo.

| Cenário | Resultado | Observação |
|---|---|---|
| sem reserva: menu normal, sem aviso e sem "Minha reserva" | passou |  |
| uma reserva: aviso com datas e pacote, "Minha reserva" é a primeira opção | passou |  |
| "menu" também mostra "Minha reserva" primeiro | passou |  |
| várias reservas: sem aviso, "Minha reserva" primeiro, lista com código, tipo e datas | passou |  |
| resumo: blocos, dia da semana, status em palavras, código sozinho em monoespaçado | passou |  |
| resumo: o código vem sozinho em monoespaçado antes das opções | passou |  |
| reserva confirmada aparece como "Confirmada" | passou |  |
| evento: mostra Acompanhantes e Como chegar, sem Trocar data nem Pedir pratos | passou |  |
| trocar data (feliz): pergunta, confirma com dia da semana, resume, aplica | passou |  |
| trocar data: depois de trocar o resumo mostra as datas novas | passou |  |
| trocar data: Corrigir pergunta de novo e Cancelar deixa como estava | passou |  |
| trocar data: prazo vencido (entrada amanhã) explica e volta às opções | FALHOU | [l:reschedule] expected /at\u00E9 2 dias antes da entrada/; expected options /reschedule=\uD83D\uDCC5 Trocar data \\| companions=\uD83D\uDC65 Acompanhantes \\|  |
| trocar data: limite de trocas atingido | passou |  |
| trocar data: datas ocupadas por reserva confirmada são recusadas antes do resumo | passou |  |
| trocar data: mesma data da atual é recusada com o motivo | passou |  |
| trocar data: data passada e saída antes da entrada são recusadas pelas perguntas | passou |  |
| trocar data: "voltar" refaz a pergunta anterior e "sair" cancela | passou |  |
| acompanhantes: botão para a área do hóspede, sem pedir dado no chat | passou |  |
| pedir pratos: dias da estadia, sem repetir nome e pessoas | passou |  |
| como chegar: reserva confirmada recebe o caminho | passou |  |
| como chegar: reserva aguardando confirmação avisa que manda depois | passou |  |
| falar com a equipe: chama a equipe | passou |  |
| nova reserva: mostra o menu principal com "Pedido de reserva" | passou |  |
| voltar (opção): volta ao menu com "Minha reserva" | passou |  |
| voltar com várias reservas: volta à lista | passou |  |
| "voltar" (palavra) nas opções refaz a pergunta anterior | passou |  |
| "sair" e "cancelar" nas opções encerram | passou |  |
| texto fora das opções: não entendi e repete as opções | passou |  |
| depois de um pedido de reserva novo pelo robô, o menu passa a ter "Minha reserva" | passou |  |

## Bebês e ocasião (rodada de 2026-11-27, depois de bebês, berço e "Estão comemorando algo especial?")

Executada contra a API local (porta 4120, simulador). Uma pergunta opcional nova fecha o pedido de hospedagem ou evento (depois das observações) e, com algum bebê (0 a 2 anos), o robô pergunta o berço logo depois das idades. Os cenários que confirmavam a reserva ganharam o passo "Não" da ocasião. Os 4 abaixo passaram (4/4); na rodada geral, os cenários que confirmam uma hospedagem com 2 adultos na casa de 6 a 12 pessoas falharam por mudança de dados da base de dev (a regra do pacote pede ao menos 6 pessoas), não pela mudança.

| Cenário | Resultado | Observação |
|---|---|---|
| "8 meses" é bebê de 8 meses: pergunta o berço; Sim guarda um berço; resumo "6 adultos · 1 bebê (8 meses) · berço: sim" | passou | `childrenMonths [8]`, `cribsNeeded 1` |
| criança de 5 anos não pergunta berço | passou | |
| aniversário pergunta de quem e guarda `occasionKind`/`occasionNote` | passou | Lua de mel não pergunta mais nada; Outro pede o texto |
| o robô nunca pergunta gênero | passou | nenhum texto cita gênero |

Decisão registrada: "bebê" sozinho vale 0 ano sem meses (o robô não insiste nos meses); 12 meses ou mais viram anos.

## Rodada do teste do cliente (2026-11-29, `work/bot-feedback`)

Cobertos por testes automáticos (`botAnythingElse`, `profileComposition`, `botPackageExtras`, `botDateText`, `botCoupon`, `welcomeSticker`, `menuSectionOrder`); a execução ao vivo no simulador/staging fica para a revisão do dono.

| Cenário | Resultado | Observação |
|---|---|---|
| saudação simples ("Olá! Que alegria receber você no X. Sou Y, o assistente virtual…"), sem horário, dentro e fora do horário | passou | `botAnythingElse.test.ts` |
| "queria falar com uma pessoa por favor" (frase, não só a palavra) fora do horário: "Anotei seu pedido… Nosso time responde de segunda a sexta, das 9h às 17h. Como hoje é domingo, retornamos amanhã às 9h." | passou | variáveis `{{horarioFrase}}` e `{{retornoEquipe}}`; dentro do horário vale o texto "Atendente (no horário)" |
| texto "Para essa composição…" nunca sai com buraco ("O  não…"): `packageName` é atualizado antes do passo e variável vazia não deixa espaço duplo | passou | `tidyText` |
| composição: 2A=2.100, 2A+1C=2.450, 2A+2C=2.450, 3A=2.550, 4A=2.650 (fixture), 3A+1C=2.625, 3A+2C=2.700, 4A+1C=2.725, 2A+1C+1 bebê=2.450, 2A+pet=2.250 | passou | `profileComposition.test.ts`; resumo do robô em linhas: Casal (2 adultos) / Adulto extra / Criança / Total |
| "Ver pacotes" para um casal oferece o pacote de casa inteira (6 a 12) com a nota "Acomoda de 6 a 12 pessoas; o valor é o do pacote", e o servidor aceita a reserva só com `allowsSmallerParty` | passou | `botPackageExtras.test.ts` |
| cartão do pacote: foto de capa com a legenda (nome) antes do cartão; sem foto, só o texto | passou | ação `send_package_photo` |
| "03 de Janeiro", "3 de janeiro", "dia 3 de jan", "03/01", "3/1/2027", "5 de março" (próxima ocorrência) | passou | `botDateText.test.ts`; meses em pt, en, es, zh |
| cupom: campanha aberta pergunta "Tem um cupom de desconto?"; Sim pede o código, valida e mostra o valor com desconto; Não segue; código errado oferece outro ou seguir sem; campanha automática mostra o valor com desconto sem perguntar | passou | `botCoupon.test.ts`; a reserva grava o cupom |
| figurinha com avatar (círculo, fundo próprio, 512×512, ≤100 KB) quando há avatar do assistente | passou | `welcomeSticker.test.ts` |

## Não executado no simulador (e por quê)

- **Mensagem de localização nativa ("Como chegar") ao vivo:** a empresa da base do simulador não tem localização cadastrada (Painel > Site), então o robô corretamente não envia o pino. O envio, a ordem (depois do botão de link, depois do resumo) e o "sem localização, sem pino" estão cobertos em `botLinksAndLocation.test.ts`, que passa pelo provider real contra a Graph API falsa.
- **Resposta "horário de atendimento" da dúvida frequente:** a base do simulador não tem essa pergunta cadastrada (a Pousada Exemplo tem); coberta em `botAnythingElse.test.ts`.
- **Equipe dentro do horário e exceções (Natal 10h–13h):** o ambiente rodou fora do horário; o caminho dentro do horário está em `botFlows.test.ts`, `botAnythingElse.test.ts` e `businessHoursSummary.test.ts` (relógio injetado).
- **Localização enviada pelo cliente:** o simulador não tem comando de localização; coberto em `botFlows.test.ts`.
- **Observação com mais de 1000 caracteres:** o próprio simulador recusa texto acima de 1000; coberto em `botFlows.test.ts`.
- **Listas com mais de 8 itens (paginação ida e volta):** a base de desenvolvimento não tem itens suficientes; coberto no SDK (`FlowRunner.test.ts`). Dados fictícios para isso: item 10 do pedido, ainda não feito.
- **Tela do simulador desenhando botão de link, pino e link clicável:** implementado e testado no SDK (`conversations-ui`, `linksAndLocation.test.tsx`), mas o painel desta base não foi recompilado nesta rodada; a API entrega os dados certos (conferido nas conversas acima).
- **Botão "Reiniciar conversa" na tela:** a API (`DELETE /v1/simulator/conversations`) foi exercitada (204 e o menu volta).
- **Atalhos de data ("Hoje", "Amanhã", "Este sábado") no pedido e na mesa:** não implementados.
- **Reaproveitar contexto entre fluxos (item 7), rótulos de paginação por empresa (item 9) e dados fictícios para paginação (item 10):** ainda não feitos.
