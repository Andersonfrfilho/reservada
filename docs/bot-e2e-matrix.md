# Matriz E2E do robô de WhatsApp (simulador)

Executada contra a API local em modo simulador (`/v1/simulator/inbound`, porta 4120), com dados fictícios de um cliente piloto, em 2026-11-26 (quinta, noite: fora do horário de atendimento), **numa única rodada com os 139 cenários**. Cada linha foi realmente executada por um script que envia as mensagens, lê as respostas do robô e confere o texto, as opções, os botões de link e a localização esperados. Nada aqui é marcado como passou sem execução.

Os testes automatizados que travam o comportamento (banco de teste privado): `apps/api/src/test/botGlobalCommands.test.ts` (comandos globais), `botDateConfirmation.test.ts` (datas), `botFlows.test.ts` (fluxos, relógio injetado), `botAnythingElse.test.ts` (Não, obrigado e horário), `botPeopleChoice.test.ts` (lista de pessoas), `botLinksAndLocation.test.ts` (botões de link e localização), `botSummaryAndFix.test.ts` (resumo e Corrigir), `botTableCrossSell.test.ts` (mesa na estadia), `botMyReservation.test.ts` (Minha reserva) e `businessHoursSummary.test.ts`.

Antes da rodada, os 11 textos do robô que mudaram de padrão (boas-vindas, atendente, cancelamento, confirmações, links, pessoas) foram restaurados ao padrão novo nesta base: todos estavam salvos com o padrão antigo (conferido igual), então nenhuma edição do dono foi perdida. Num deploy, cada empresa precisa do mesmo passo (Robô → Textos → "Restaurar padrão") para receber os textos novos; texto já editado ou salvo continua valendo.


## Regra dos comandos globais

- Valem em qualquer passo de qualquer fluxo, sem acento e sem diferenciar maiúsculas.
- Casam só quando a **mensagem inteira** é o comando ("sair", "Cancelar", "ENCERRAR", "parar"). Uma frase como "quero sair para jantar dia 10" não aciona nada.
- `sair`/`cancelar`/`encerrar`/`parar`: descarta o que foi coletado, envia o texto editável *Conversa cancelada* (Robô → Textos) e encerra o fluxo; o próximo "oi" recebe as boas-vindas de retorno.
- `voltar`: refaz a pergunta anterior com o que já estava respondido antes dela; no primeiro passo mostra o menu principal.
- `menu`/`início`: menu principal (e zera o histórico do "voltar"). `atendente`/`humano`: chama a equipe.
- Decisão registrada: a palavra-chave "cancelar" da dúvida frequente de cancelamento deixa de responder quando a mensagem é só "cancelar"; "quero cancelar a reserva" continua indo para a dúvida.


## Resultado: 139/139 cenários passaram (rodada de 2026-11-26; com "Minha reserva", 168/168 em 2026-11-27)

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
| atendente (fora do horário) traz status e horário | passou |  |

### Quantas pessoas (lista)

| Cenário | Resultado | Observação |
|---|---|---|
| lista 1 a 6, 7 a 10 e mais de 10 | passou |  |
| toque em "3 pessoas" segue para os pacotes | passou |  |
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

## Trechos de conversa (reais)

**Reserva, código sozinho, botão de link e oferta de mesa**

```text
> t:oi

---
Oi, Ana! 🌿 Que alegria receber você aqui no *Cliente piloto*.

Sou a assistente virtual e atendo 24 horas, todos os dias.

Agora estamos fora do horário; a equipe volta amanhã às 8h 🌙
🕗 Equipe: Seg a sáb: 8h–18h · Dom: fechado
---
Como posso te ajudar hoje? Toque em *Ver opções* e escolha 👇 [lodging_packages=🏡 Hospedagem | event_packages=🎉 Eventos e festas | restaurant_menu=🍲 Restaurante | advance_order=🍽️ Pedido antecipado | reservation_request=📝 Pedido de reserva | site_link=🌐 Ver no site | faq=❓ Dúvidas frequentes | human=🙋 Falar com a equipe]
> l:reservation_request
Que maravilha! 🥰 Vou anotar seu pedido de reserva e nossa equipe confere a disponibilidade para você.
---
É para hospedagem ou para um evento? [lodging=🏡 Hospedagem | event=🎉 Evento]
> b:lodging
Já sabe qual pacote quer? Se ainda não sabe, tudo bem 😉 [f7648476-5758-42b9-9aae-24297e8136ff=📦 [nome] | 1f72c204-d2a5-4135-bab9-c29940d1af0d=📦 Chalé 1 | 99934689-b1e7-4941-8440-d8d9133fdf97=📦 Chalé 2 | 80e0737f-a35e-45fd-bf9b-2f1f1a0e1665=📦 Chalé 3 | 80eb309e-ad52-4b82-8218-2ed746d6c07d=📦 Chalé 4 | 54cfbaf9-1f52-4939-b93a-444a93c9ea70=📦 Chalé 5 | none=🤷 Ainda não sei]
> l:f7648476-5758-42b9-9aae-24297e8136ff
Qual a data de entrada? 📅 (ex.: 12/12)
> t:12/12
Entrada no sábado, 12/12/2026 📅
---
E a data de saída?
> t:14/12
Saída na segunda-feira, 14/12/2026 📅
2 noites, de sábado 12/12 a segunda 14/12
---
Quantas pessoas vêm? 👨‍👩‍👧‍👦 Toque em *Escolher* ou escreva o número. [1=1 pessoa | 2=2 pessoas | 3=3 pessoas | 4=4 pessoas | 5=5 pessoas | 6=6 pessoas | range_7_10=7 a 10 pessoas]
> t:2
Em nome de quem fica o pedido? Se for outro nome, é só escrever. [profile=✅ Ana]
> b:profile
Quer contar mais alguma coisa? Pet, aniversário, alguma necessidade especial… Se não, toque em *Sem observação*. [skip=⏭️ Sem observação]
> b:skip
Confere se está tudo certinho 👇

*Resumo da reserva*

*📦 Pacote*
[nome]
[nome] com suíte japonesa, quarto amplo, sofá-cama, cozinha com fogão a lenha e 4 vagas, mais acesso à Sede das 8h às 18h (piscina, s…
👥 Até 8 hóspedes
_Caução de R$ 800 a R$ 1.000. Pet bem-vindo na [nome]._

*📅 Estadia*
Entrada: sábado, 12/12/2026
Saída: segunda-feira, 14/12/2026
2 noites

*🙋 Hóspedes*
2 pessoas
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
```RES-UWMMG```
---
Acompanhe sua reserva pelo site 👇 {LINK Acompanhar reserva -> http://localhost:4120/conta?vincular=889e048e206ab94384e5e9dbc19c0f7b534e8e87fe0cd9660ad1d1f81bc81711}
---
Quer reservar mesa durante a sua estadia? 🍲 [table=🍽️ Reservar mesa | no=Agora não]
> b:table
Em qual dia da sua estadia? Toque em *Escolher* 👇 [2026-12-12=🍽️ sábado 12/12 | 2026-12-14=🍽️ segunda 14/12]
> l:2026-12-12
Para que horas? 🕐 Pode escrever assim: *12:30*
> t:23:30
Nesse horário o restaurante não atende 😕 Pode escolher outro? Ex.: *12:30*
---
Para que horas? 🕐 Pode escrever assim: *12:30*
> t:12:00
Para quantas pessoas? 👨‍👩‍👧 Toque em *Escolher* ou escreva o número. [1=1 pessoa | 2=2 pessoas | 3=3 pessoas | 4=4 pessoas | 5=5 pessoas | 6=6 pessoas | range_7_10=7 a 10 pessoas | more_than_10=Mais de 10 pessoas]
> l:2
Confere sua mesa 👇

*Resumo da mesa*

*🍽️ Mesa no restaurante*
sábado, 12/12/2026
Horário: 12:00

*🙋 Reserva*
2 pessoas
Nome: Ana Souza
---
Está tudo certo? Toque em *Confirmar* para enviar ou em *Corrigir* para mudar algo. [confirm=✅ Confirmar | fix=✏️ Corrigir | cancel=❌ Cancelar]
> b:confi
```

**Resumo em blocos e Corrigir**

```text
> t:oi

---
Oi, Ana! 🌿 Que alegria receber você aqui no *Cliente piloto*.

Sou a assistente virtual e atendo 24 horas, todos os dias.

Agora estamos fora do horário; a equipe volta amanhã às 8h 🌙
🕗 Equipe: Seg a sáb: 8h–18h · Dom: fechado
---
Como posso te ajudar hoje? Toque em *Ver opções* e escolha 👇 [lodging_packages=🏡 Hospedagem | event_packages=🎉 Eventos e festas | restaurant_menu=🍲 Restaurante | advance_order=🍽️ Pedido antecipado | reservation_request=📝 Pedido de reserva | site_link=🌐 Ver no site | faq=❓ Dúvidas frequentes | human=🙋 Falar com a equipe]
> l:reservation_request
Que maravilha! 🥰 Vou anotar seu pedido de reserva e nossa equipe confere a disponibilidade para você.
---
É para hospedagem ou para um evento? [lodging=🏡 Hospedagem | event=🎉 Evento]
> b:lodging
Já sabe qual pacote quer? Se ainda não sabe, tudo bem 😉 [f7648476-5758-42b9-9aae-24297e8136ff=📦 [nome] | 1f72c204-d2a5-4135-bab9-c29940d1af0d=📦 Chalé 1 | 99934689-b1e7-4941-8440-d8d9133fdf97=📦 Chalé 2 | 80e0737f-a35e-45fd-bf9b-2f1f1a0e1665=📦 Chalé 3 | 80eb309e-ad52-4b82-8218-2ed746d6c07d=📦 Chalé 4 | 54cfbaf9-1f52-4939-b93a-444a93c9ea70=📦 Chalé 5 | none=🤷 Ainda não sei]
> l:f7648476-5758-42b9-9aae-24297e8136ff
Qual a data de entrada? 📅 (ex.: 12/12)
> t:12/12
Entrada no sábado, 12/12/2026 📅
---
E a data de saída?
> t:14/12
Saída na segunda-feira, 14/12/2026 📅
2 noites, de sábado 12/12 a segunda 14/12
---
Quantas pessoas vêm? 👨‍👩‍👧‍👦 Toque em *Escolher* ou escreva o número. [1=1 pessoa | 2=2 pessoas | 3=3 pessoas | 4=4 pessoas | 5=5 pessoas | 6=6 pessoas | range_7_10=7 a 10 pessoas]
> t:2
Em nome de quem fica o pedido? Se for outro nome, é só escrever. [profile=✅ Ana]
> b:profile
Quer contar mais alguma coisa? Pet, aniversário, alguma necessidade especial… Se não, toque em *Sem observação*. [skip=⏭️ Sem observação]
> b:skip
Confere se está tudo certinho 👇

*Resumo da reserva*

*📦 Pacote*
[nome]
[nome] com suíte japonesa, quarto amplo, sofá-cama, cozinha com fogão a lenha e 4 vagas, mais acesso à Sede das 8h às 18h (piscina, s…
👥 Até 8 hóspedes
_Caução de R$ 800 a R$ 1.000. Pet bem-vindo na [nome]._

*📅 Estadia*
Entrada: sábado, 12/12/2026
Saída: segunda-feira, 14/12/2026
2 noites

*🙋 Hóspedes*
2 pessoas
Nome: Ana Souza

*💰 Valor*
A partir de *R$ 4.500,00*
_Valor final confirmado pela equipe_
---
Está tudo certo? Toque em *Confirmar* para enviar ou em *Corrigir* para mudar algo. [confirm=✅ Confirmar | fix=✏️ Corrigir | cancel=❌ Cancelar]
> b:fix
Claro! O que você quer corrigir? [dates=📅 Datas | people=👥 Pessoas | name=🙋 Nome | package=📦 Pacote | back=↩️ Voltar ao resumo]
> l:people
Quantas pessoas vêm? 👨‍👩‍👧‍👦 Toque em *Escolher* ou escreva o número. [1=1 pessoa | 2=2 pessoas | 3=3 pessoas | 4=4 pessoas | 5=5 pessoas | 6=6 pessoas | range_7_10=7 a 10 pessoas]
> l:1
Confere se está tudo certinho 👇

*Resumo da reserva*

*📦 Pacote*
[nome]
[nome] com suíte japonesa, quarto amplo, sofá-cama, cozinha com fogão a lenha e 4 vagas, mais acesso à Sede das 8h às 18h (piscina, s…
👥 Até 8 hóspedes
_Caução de R$ 800 a R$ 1.000. Pet bem-vindo na [nome]._

*📅 Estadia*
Entrada: sábado, 12/12/2026
Saída: segunda-feira, 14/12/2026
2 noites

*🙋 Hóspedes*
1 pessoa
Nome: Ana Souza

*💰 Valor*
A partir de *R$ 4.500,00*
_Valor final confirmado pela equipe_
---
Está tudo certo? Toque em *Confirmar* para enviar ou em *Corrigir* para mudar algo. [confirm=✅ Confirmar | fix=✏️ Corrigir | cancel=❌ Cancelar]
> b:fix
Claro! O que você quer corrigir? [dates=📅 Datas | people=👥 Pessoas | name=🙋 Nome | package=📦 Pacote | back=↩️ Voltar ao resumo]
> l:name
Em nome de quem fica o pedido?
> t:Maria Souza
Confere se está tudo certinho 👇

*Resumo da reserva*

*📦 Pacote*
[nome]
[nome] com suíte japonesa, quarto amplo, sofá-cama, cozinha com fogão a lenha
```

**Botão de link no pacote**

```text
> t:oi

---
Oi, Ana! 🌿 Que alegria receber você aqui no *Cliente piloto*.

Sou a assistente virtual e atendo 24 horas, todos os dias.

Agora estamos fora do horário; a equipe volta amanhã às 8h 🌙
🕗 Equipe: Seg a sáb: 8h–18h · Dom: fechado
---
Como posso te ajudar hoje? Toque em *Ver opções* e escolha 👇 [lodging_packages=🏡 Hospedagem | event_packages=🎉 Eventos e festas | restaurant_menu=🍲 Restaurante | advance_order=🍽️ Pedido antecipado | reservation_request=📝 Pedido de reserva | site_link=🌐 Ver no site | faq=❓ Dúvidas frequentes | human=🙋 Falar com a equipe]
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
Quantas pessoas vêm? 👨‍👩‍👧‍👦 Toque em *Escolher* ou escreva o número. [1=1 pessoa | 2=2 pessoas | 3=3 pessoas | 4=4 pessoas | 5=5 pessoas | 6=6 pessoas | range_7_10=7 a 10 pessoas]
> t:2
Olha só os nossos pacotes de hospedagem 🏡 Toque em um para ver tudo o que está incluso. [f7648476-5758-42b9-9aae-24297e8136ff=🏡 [nome] | 1f72c204-d2a5-4135-bab9-c29940d1af0d=🏡 Chalé 1 | 99934689-b1e7-4941-8440-d8d9133fdf97=🏡 Chalé 2 | 80e0737f-a35e-45fd-bf9b-2f1f1a0e1665=🏡 Chalé 3 | 80eb309e-ad52-4b82-8218-2ed746d6c07d=🏡 Chalé 4 | 54cfbaf9-1f52-4939-b93a-444a93c9ea70=🏡 Chalé 5]
> l:f7648476-5758-42b9-9aae-24297e8136ff
*[nome]*
💰 R$ 4.500,00 · sexta 10h a domingo 18h
👥 até 8 hóspedes

[nome] com suíte japonesa, quarto amplo, sofá-cama, cozinha com fogão a lenha e 4 vagas, mais acesso à Sede das 8h às 18h (piscina, sauna, ofurô e campo).

_Caução de R$ 800 a R$ 1.000. Pet bem-vindo na [nome]._
---
Quer ver fotos e todos os detalhes? Toque no botão 👇 {LINK Ver fotos e detalhes -> http://localhost:4120/detalhe?id=f7648476-5758-42b9-9aae-24297e8136ff}
---
Gostou? Posso anotar um pedido de reserva para você 😊 [reserve=📝 Quero reservar | others=📦 Outros pacotes | human=🙋 Chamar a equipe]
```

**Lista de pessoas**

```text
> t:oi

---
Oi, Ana! 🌿 Que alegria receber você aqui no *Cliente piloto*.

Sou a assistente virtual e atendo 24 horas, todos os dias.

Agora estamos fora do horário; a equipe volta amanhã às 8h 🌙
🕗 Equipe: Seg a sáb: 8h–18h · Dom: fechado
---
Como posso te ajudar hoje? Toque em *Ver opções* e escolha 👇 [lodging_packages=🏡 Hospedagem | event_packages=🎉 Eventos e festas | restaurant_menu=🍲 Restaurante | advance_order=🍽️ Pedido antecipado | reservation_request=📝 Pedido de reserva | site_link=🌐 Ver no site | faq=❓ Dúvidas frequentes | human=🙋 Falar com a equipe]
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
Quantas pessoas vêm? 👨‍👩‍👧‍👦 Toque em *Escolher* ou escreva o número. [1=1 pessoa | 2=2 pessoas | 3=3 pessoas | 4=4 pessoas | 5=5 pessoas | 6=6 pessoas | range_7_10=7 a 10 pessoas]
> l:range_7_10
Quantas pessoas, ao certo? Escreva o número, de 7 a 10 😊
> t:12
Pode me mandar só o número? Por exemplo: *4*
---
Quantas pessoas, ao certo? Escreva o número, de 7 a 10 😊
> t:8
Olha só os nossos pacotes de hospedagem 🏡 Toque em um para ver tudo o que está incluso. [f7648476-5758-42b9-9aae-24297e8136ff=🏡 [nome]]
```

**Não, obrigado**

```text
> t:oi

---
Oi, Ana! 🌿 Que alegria receber você aqui no *Cliente piloto*.

Sou a assistente virtual e atendo 24 horas, todos os dias.

Agora estamos fora do horário; a equipe volta amanhã às 8h 🌙
🕗 Equipe: Seg a sáb: 8h–18h · Dom: fechado
---
Como posso te ajudar hoje? Toque em *Ver opções* e escolha 👇 [lodging_packages=🏡 Hospedagem | event_packages=🎉 Eventos e festas | restaurant_menu=🍲 Restaurante | advance_order=🍽️ Pedido antecipado | reservation_request=📝 Pedido de reserva | site_link=🌐 Ver no site | faq=❓ Dúvidas frequentes | human=🙋 Falar com a equipe]
> t:pet
Pode sim! 🐶 Pets são muito bem-vindos na [nome]. Só pedimos que não entrem nas piscinas nem nos chalés.
---
Posso te ajudar em mais alguma coisa? 💚 [menu=📋 Ver menu | human=🙋 Chamar a equipe | thanks=👋 Não, obrigado]
> b:thanks
Foi um prazer, Ana! 🌿 Quando precisar, é só mandar um oi: a assistente atende 24 horas.

Agora estamos fora do horário; a equipe volta amanhã às 8h 🌙
🕗 Equipe: Seg a sáb: 8h–18h · Dom: fechado
> t:oi
Que bom te ver de novo, Ana! 😊
---
Como posso te ajudar hoje? Toque em *Ver opções* e escolha 👇 [lodging_packages=🏡 Hospedagem | event_packages=🎉 Eventos e festas | restaurant_menu=🍲 Restaurante | advance_order=🍽️ Pedido antecipado | reservation_request=📝 Pedido de reserva | site_link=🌐 Ver no site | faq=❓ Dúvidas frequentes | human=🙋 Falar com a equipe]
```


## Minha reserva (rodada de 2026-11-27: 29 cenários, 29/29 passaram)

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
| trocar data: prazo vencido (entrada amanhã) explica e volta às opções | passou |  |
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

Conversa de exemplo (trocar a data, caminho feliz):

```text
> t:oi
Oi, Ana! 🌿 Que alegria receber você aqui no *[nome]*.

Sou a assistente virtual e atendo 24 horas, todos os dias.

Agora estamos fora do horário; a equipe volta hoje às 8h 🌙
🕗 Equipe: Seg a sáb: 8h–18h · Dom: fechado
---
Vi que você tem uma reserva para 5–7 fev (Chalé 2) 🌿
---
Como posso te ajudar hoje? Toque em *Ver opções* e escolha 👇 [my_reservation=🧳 Minha reserva | lodging_packages=🏡 Hospedagem | event_packages=🎉 Eventos e festas | restaurant_menu=🍲 Restaurante | advance_order=🍽️ Pedido antecipado | reservation_request=📝 Pedido de reserva | site_link=🌐 Ver no site | faq=❓ Dúvidas frequentes | human=🙋 Falar com a equipe]
> l:my_reservation
*Sua reserva*

*🏡 Hospedagem*
Chalé 2

*📅 Estadia*
Entrada: sábado, 05/02/2028
Saída: segunda-feira, 07/02/2028
2 noites

*🙋 Pessoas*
2 pessoas
Acompanhantes informados: 0

*📌 Situação*
Confirmada
---
```RES-WQ4JQ```
---
O que você quer fazer com essa reserva? [reschedule=📅 Trocar data | companions=👥 Acompanhantes | orders=🍽️ Pedir pratos | directions=📍 Como chegar | human=🙋 Falar com a equipe | new=🆕 Nova reserva | back=🔙 Voltar]
> l:reschedule
Vamos trocar a data da sua reserva 📅 Hoje ela está para 5–7 fev.
---
Qual a data de entrada? 📅 (ex.: 12/12)
> t:10/02/2028
Entrada na quinta-feira, 10/02/2028 📅
---
E a data de saída?
> t:12/02/2028
Saída no sábado, 12/02/2028 📅
2 noites, de quinta 10/02 a sábado 12/02
---
*Troca de data*

*📅 Hoje*
Entrada: sábado, 05/02/2028
Saída: segunda-feira, 07/02/2028
2 noites

*📅 Depois da troca*
Entrada: quinta-feira, 10/02/2028
Saída: sábado, 12/02/2028
2 noites
---
Posso trocar para essas datas? Toque em *Confirmar*, *Corrigir* ou *Cancelar*. [confirm=✅ Confirmar | fix=✏️ Corrigir | cancel=❌ Cancelar]
> b:confirm
Pronto, troquei a data da sua reserva! 🎉 Agora ela está para 10–12 fev e continua confirmada. A equipe já foi avisada. O código vem na mensagem abaixo 👇
---
```RES-WQ4JQ```
---
Posso te ajudar em mais alguma coisa? 💚 [menu=📋 Ver menu | human=🙋 Chamar a equipe | thanks=👋 Não, obrigado]
```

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
