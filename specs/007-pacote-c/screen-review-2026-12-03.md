# Revisao de telas e usabilidade, 2026-12-03 (rodada 2, spec 007, Pacote C)

Revisor independente (feature-review.md, secao 10.2). Nao escreveu o codigo. Nenhum arquivo de produto foi alterado e nada foi commitado. Reavalia o relatorio `screen-review-2026-12-02.md` depois da "Rodada 7" do `evidence.md` (commits 7f72899, 24e8db8, 6967a66, 517ab92).

## Veredito resumido

| Tela | Veredito | Observacao |
|---|---|---|
| 1a Site: resumo "de -> por" no dialogo | **APPROVED** | os 2 itens da rodada 1 (contraste desabilitado, quebra de texto em 375) corrigidos |
| 1b Site: sucesso da pre-reserva paga | **APPROVED** | folha em tela cheia em 375 corrigida |
| 2 Site: Minha conta (troca de data bloqueada) | **APPROVED** | contraste, rodape, alvos de toque corrigidos; tema escuro tambem passa (9c) |
| 3a Painel: pedido pendente, "Gerar pre-reserva paga" | **APPROVED** | folha em tela cheia e alvo de 44 px corrigidos |
| 3b Painel: linha da pre-reserva | **APPROVED** | idem |
| 4 Painel: orcamento, valor e confirmacao | **APPROVED** | botao de confirmacao primario (nao perigo) |
| 5 Painel: regras de reserva e pagamento | **APPROVED** | rodape no fim em 4 larguras |
| E2E painel (converter, recarregar, conflito, salvar regras) | **APPROVED** | "Valor da pre-reserva" sem "Estimativa" |
| 6 Site: dialogo com pre-reserva paga LIGADA e DESLIGADA, saida escolhida em pacote sem noites fixas | **APPROVED** nas medidas do dialogo e no texto; o calendario aberto reprova (ver 7) | saida escolhida fixa e permite enviar (201) em 4 larguras |
| 7 Site: seletor de datas aberto (claro e escuro) | **FAILED** | `button.day:disabled` com contraste 2,06 (claro) e 2,87 (escuro); anterior a branch |
| 8 Painel: rodape no fim e `.btn-small` em 9 telas | **APPROVED** nos dois itens pedidos | `.btn-small` 44 px em 375 sem quebrar layout; achados incidentais da casca do painel no anexo (todos anteriores a branch) |
| 9 Site: tema escuro (dialogo e Minha conta) | **APPROVED** (calendario aberto: ver 7) | contraste desabilitado >= 3:1 no tema escuro |

Todos os 17 itens reprovados da rodada 1 foram corrigidos (tabela abaixo). Reprovacao nova: 1 (item N1, calendario). Observacoes de conteudo para decisao: O1 a O3.

## Itens da rodada 1: situacao

| # | Item da rodada 1 | Rodada 2 |
|---|---|---|
| 1, 4, 6 | contraste desabilitado (icone, "Aplicar", "Trocar data") 1,91 / 2,99 | corrigido (PASS em 1a, 2, 9a, 9c; dialogo 6 sem desabilitado reprovado fora do calendario) |
| 2 | texto quebrando em `#portalDates`, `#resCompanion1-trigger`, `#resAddon...`, `#resWelcomeTitle` (375) | corrigido (0 quebras) |
| 3, 9, 11, 13, 15, 16 | modal sem ser folha em tela cheia (375) | corrigido: 375x812 de 375x812 no site e no painel (inclui o modal de confirmacao) |
| 5, 17 | rodape fora do fim (Minha conta e painel) | corrigido: `footerBottom` igual ao fim da area rolavel em 4 larguras; painel em 9 telas |
| 7, 8, 10, 12, 14 | alvos de toque < 44 px em 375 (seletor de tema, marca, "Adicionar") | corrigido (0 alvos pequenos nas telas 2, 3a, 3b, 4) |
| O1 | texto contradizia a pre-reserva paga | corrigido para pacote com preco (ver O1 abaixo para pacote sem preco) |
| O2 | "Estimativa" ao lado de "Pre-reserva paga" | corrigido ("Valor da pre-reserva", sem "Estimativa") |
| O3 | confirmacao em vermelho (perigo) | corrigido: `btn-primary` |
| O4 | saida zerada em pacote sem noites fixas | corrigido: saida fica e o envio retorna 201 em 1366, 1150, 768 e 375 |

## Ambiente

- Worktree `reservada-wt/pacote-c`, branch `feat/pacote-c` (HEAD c45aaea). Build do painel e do site refeito do HEAD (`bun run build`); migrations aplicadas no banco de revisao (`reservada_pacote_c_review`, porta 5442; "migrations applied"). O banco `reservada_test_pacote_c` e a porta 4100 nao foram tocados.
- API do worktree na porta 4210 (painel em `/painel`, site em `/`), reiniciada do HEAD; encerrada no fim.
- Dados criados so no banco da revisao: pedidos pendentes e orcamentos por largura, pre-reservas pagas, hospede com reserva confirmada de preco fixado. Para o teste de saida em pacote sem noites fixas, os pacotes **Quarto Familia** e **Loft** receberam preco por dia da semana (R$ 390 e R$ 360 todos os dias; antes tinham preco "fixo" sem estimativa, sem gerar pre-reserva) pela rota `PUT /v1/package-rules/:id`. A pre-reserva paga foi desligada e religada pela chamada da tela T1.3 (`PUT /v1/company/booking-rules`); termina LIGADA, como estava.
- Playwright headless (Chromium), 1366, 1150, 768 e 375, medicao por JS (mesmos seletores e limiares da rodada 1; contraste agora le qualquer espaco de cor via canvas, o que importa porque os tokens novos usam `color-mix`). Cada modo (LIGADA/DESLIGADA) usa um contexto de navegador novo, porque `GET /v1/public/:slug/site` responde com `Cache-Control: public, max-age=60` (O3).
- Scripts em `/tmp/claude-1000/r2work/` (fora do repositorio).

## Metodo e limiares

Igual ao da rodada 1 (pares interativos a menos de 4 px, quebra de texto em botao/campo, overflow, contraste desabilitado >= 3:1, contraste AA de texto, controles nativos, rotulos tecnicos e ingles, modal centrado / folha em tela cheia, rodape no fim com tolerancia de 4 px, alvos >= 44 px em 375). Acrescentado nesta rodada: estado "calendario aberto" do dialogo, tema escuro (preset "Ceu estrelado"), texto do dialogo por modo, `.btn-small` e rodape em 9 telas do painel.

Falsos positivos conhecidos da heuristica (nao contados como reprovacao, conferidos na captura):
- `button.range-tab` "ENTRADA/SAIDA" com h=62-64: rotulo e data empilhados por desenho (duas linhas de proposito, uma por elemento), nao texto quebrado.
- "Limpar"/"Pronto" a 0 px do campo `#resAddon...` e "Fechar" a 0-3 px de "Proximo mes" em 1150: a barra de acoes do calendario e fixa no fim da folha e o conteudo rola por baixo do cabecalho e da barra; sobreposicao so pela rolagem, nao ha dois controles lado a lado.
- Painel, Conversas em 375: `footerBottom=744` com 812 esperado: o rodape fica logo acima da barra de abas fixa de 68 px (captura `08-painel-inicio-375.png`).

## 1a Site: resumo de -> por

| Medida | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|
| interactive pairs overlap or gap < 4px | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| text wrapping inside buttons/suffixes | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| modal scrollWidth <= clientWidth | PASS (560/560) | PASS (560/560) | PASS (560/560) | PASS (375/375) |
| disabled-state contrast >= 3:1 | PASS (3.46) | PASS (3.46) | PASS (3.46) | PASS (3.46) |
| text contrast AA (4.5 / 3 large) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) |
| native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| English words in pt-BR text | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| modal centered (desktop/tablet) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | n/a |
| chosen check-in applied | PASS (sáb, 12 jun → seg, 14 jun · 2 noites) | PASS (sáb, 19 jun → seg, 21 jun · 2 noites) | PASS (sáb, 26 jun → seg, 28 jun · 2 noites) | PASS (sáb, 3 jul → seg, 5 jul · 2 noites) |
| summary shows "de -> por" (automatic offer) | PASS (Valor: de R$ 2.000 por R$ 1.600 (oferta Oferta vinte). Sinal) | PASS (Valor: de R$ 2.000 por R$ 1.600 (oferta Oferta vinte). Sinal) | PASS (Valor: de R$ 2.000 por R$ 1.600 (oferta Oferta vinte). Sinal) | PASS (Valor: de R$ 2.000 por R$ 1.600 (oferta Oferta vinte). Sinal) |
| touch targets >= 44px (375) | n/a | n/a | n/a | PASS (0) |
| modal is full-screen sheet (375) | n/a | n/a | n/a | PASS (375x812 of 375x812) |

Resultado: **APPROVED**

## 1b Site: sucesso da pre-reserva paga

| Medida | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|
| interactive pairs overlap or gap < 4px | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| text wrapping inside buttons/suffixes | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| modal scrollWidth <= clientWidth | PASS (560/560) | PASS (560/560) | PASS (560/560) | PASS (375/375) |
| disabled-state contrast >= 3:1 | PASS (none present) | PASS (none present) | PASS (none present) | PASS (none present) |
| text contrast AA (4.5 / 3 large) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) |
| native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| English words in pt-BR text | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| modal centered (desktop/tablet) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | n/a |
| POST reservation-requests status | PASS (201) | PASS (201) | PASS (201) | PASS (201) |
| success screen shows code + hold deadline + deposit | PASS (Reservar Recebemos seu pedido Código RES-35PR9 Datas reserva) | PASS (Reservar Recebemos seu pedido Código RES-4C3AT Datas reserva) | PASS (Reservar Recebemos seu pedido Código RES-4M8P8 Datas reserva) | PASS (Reservar Recebemos seu pedido Código RES-8AMY6 Datas reserva) |
| "Acompanhar em Minha conta" and "Concluir" actions visible | PASS (btns) | PASS (btns) | PASS (btns) | PASS (btns) |
| touch targets >= 44px (375) | n/a | n/a | n/a | PASS (0) |
| modal is full-screen sheet (375) | n/a | n/a | n/a | PASS (375x812 of 375x812) |

Resultado: **APPROVED**

## 2 Site: Minha conta, troca de data bloqueada

| Medida | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|
| interactive pairs overlap or gap < 4px | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| text wrapping inside buttons/suffixes | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| page scrollWidth <= clientWidth | PASS (1366/1366) | PASS (1150/1150) | PASS (768/768) | PASS (375/375) |
| fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| disabled-state contrast >= 3:1 | PASS (3.46) | PASS (3.46) | PASS (3.46) | PASS (3.46) |
| text contrast AA (4.5 / 3 large) | PASS (min 4.90) | PASS (min 4.90) | PASS (min 4.90) | PASS (min 4.90) |
| native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| English words in pt-BR text | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| footer flush at end of page/scroll area | PASS (footerBottom=900 expected=900) | PASS (footerBottom=860 expected=860) | PASS (footerBottom=1024 expected=1024) | PASS (footerBottom=812 expected=812) |
| reservation card present | PASS (Suíte 101 Confirmada ter, 12 jan → qui, 14 jan · 2 noites 2 ) | PASS (Suíte 101 Confirmada ter, 12 jan → qui, 14 jan · 2 noites 2 ) | PASS (Suíte 101 Confirmada ter, 12 jan → qui, 14 jan · 2 noites 2 ) | PASS (Suíte 101 Confirmada ter, 12 jan → qui, 14 jan · 2 noites 2 ) |
| blockedPriceFixed message shown in card (pt-BR exact) | PASS (true) | PASS (true) | PASS (true) | PASS (true) |
| "Trocar data" button state on the blocked card | PASS (disabled) | PASS (disabled) | PASS (disabled) | PASS (disabled) |
| card: interactive pairs overlap or gap < 4px | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| card: text wrapping inside buttons/suffixes | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| card: fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| card: disabled-state contrast >= 3:1 | PASS (3.46) | PASS (3.46) | PASS (3.46) | PASS (3.46) |
| card: text contrast AA (4.5 / 3 large) | PASS (min 7.45) | PASS (min 7.45) | PASS (min 7.45) | PASS (min 7.45) |
| card: native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| card: leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| card: English words in pt-BR text | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| touch targets >= 44px (375) | n/a | n/a | n/a | PASS (0) |
| card: touch targets >= 44px (375) | n/a | n/a | n/a | PASS (0) |

Resultado: **APPROVED**

## 3a Painel: pedido pendente, botao Gerar pre-reserva paga

| Medida | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|
| interactive pairs overlap or gap < 4px | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| text wrapping inside buttons/suffixes | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| modal scrollWidth <= clientWidth | PASS (760/760) | PASS (760/760) | PASS (730/730) | PASS (375/375) |
| disabled-state contrast >= 3:1 | PASS (none present) | PASS (none present) | PASS (none present) | PASS (none present) |
| text contrast AA (4.5 / 3 large) | PASS (min 4.58) | PASS (min 4.58) | PASS (min 4.58) | PASS (min 4.58) |
| native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| English words in pt-BR text | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| modal centered (desktop/tablet) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | n/a |
| "Gerar pré-reserva paga" button present and enabled | PASS ({"disabled":false,"w":219,"h":48}) | PASS ({"disabled":false,"w":219,"h":48}) | PASS ({"disabled":false,"w":219,"h":48}) | PASS ({"disabled":false,"w":219,"h":48}) |
| touch targets >= 44px (375) | n/a | n/a | n/a | PASS (0) |
| modal is full-screen sheet (375) | n/a | n/a | n/a | PASS (375x812 of 375x812) |

Resultado: **APPROVED**

## 3b Painel: linha da pre-reserva (prazo)

| Medida | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|
| interactive pairs overlap or gap < 4px | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| text wrapping inside buttons/suffixes | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| modal scrollWidth <= clientWidth | PASS (760/760) | PASS (760/760) | PASS (730/730) | PASS (375/375) |
| disabled-state contrast >= 3:1 | PASS (none present) | PASS (none present) | PASS (none present) | PASS (none present) |
| text contrast AA (4.5 / 3 large) | PASS (min 5.99) | PASS (min 5.99) | PASS (min 5.99) | PASS (min 5.99) |
| native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| English words in pt-BR text | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| modal centered (desktop/tablet) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | n/a |
| hold line shows deadline ("datas reservadas até dd/mm/aaaa, hh:mm") | PASS (datas reservadas até 04/12/2026, 00:17) | PASS (datas reservadas até 04/12/2026, 00:17) | PASS (datas reservadas até 04/12/2026, 00:17) | PASS (datas reservadas até 04/12/2026, 00:17) |
| hold line has price de/por, sinal, method | PASS (PRÉ-RESERVA PAGA De R$ 2.000,00 por R$ 1.600,00 (oferta Ofer) | PASS (PRÉ-RESERVA PAGA De R$ 2.000,00 por R$ 1.600,00 (oferta Ofer) | PASS (PRÉ-RESERVA PAGA De R$ 2.000,00 por R$ 1.600,00 (oferta Ofer) | PASS (PRÉ-RESERVA PAGA De R$ 2.000,00 por R$ 1.600,00 (oferta Ofer) |
| touch targets >= 44px (375) | n/a | n/a | n/a | PASS (0) |
| modal is full-screen sheet (375) | n/a | n/a | n/a | PASS (375x812 of 375x812) |

Resultado: **APPROVED**

## 4 Painel: pedido de orcamento, valor + confirmacao

| Medida | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|
| interactive pairs overlap or gap < 4px | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| text wrapping inside buttons/suffixes | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| modal scrollWidth <= clientWidth | PASS (760/760) | PASS (760/760) | PASS (730/730) | PASS (375/375) |
| disabled-state contrast >= 3:1 | PASS (5.22) | PASS (5.22) | PASS (5.22) | PASS (5.22) |
| text contrast AA (4.5 / 3 large) | PASS (min 5.99) | PASS (min 5.99) | PASS (min 5.99) | PASS (min 5.99) |
| native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| English words in pt-BR text | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| modal centered (desktop/tablet) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | n/a |
| quote request: money field present, button disabled with no value | PASS ({"disabled":true,"hasField":true,"type":"text","inputmode":") | PASS ({"disabled":true,"hasField":true,"type":"text","inputmode":") | PASS ({"disabled":true,"hasField":true,"type":"text","inputmode":") | PASS ({"disabled":true,"hasField":true,"type":"text","inputmode":") |
| after typing 2500,00: field formatted pt-BR and button enabled | PASS ({"disabled":false,"value":"R$ 2.500,00"}) | PASS ({"disabled":false,"value":"R$ 2.500,00"}) | PASS ({"disabled":false,"value":"R$ 2.500,00"}) | PASS ({"disabled":false,"value":"R$ 2.500,00"}) |
| [valor preenchido] interactive pairs overlap or gap < 4px | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [valor preenchido] text wrapping inside buttons/suffixes | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [valor preenchido] fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [valor preenchido] modal scrollWidth <= clientWidth | PASS (760/760) | PASS (760/760) | PASS (730/730) | PASS (375/375) |
| [valor preenchido] disabled-state contrast >= 3:1 | PASS (none present) | PASS (none present) | PASS (none present) | PASS (none present) |
| [valor preenchido] text contrast AA (4.5 / 3 large) | PASS (min 5.99) | PASS (min 5.99) | PASS (min 5.99) | PASS (min 5.99) |
| [valor preenchido] native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [valor preenchido] leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [valor preenchido] English words in pt-BR text | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [valor preenchido] modal centered (desktop/tablet) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | n/a |
| confirm modal opens with negotiated-value sentence | PASS (Gerar pré-reserva paga? As datas ficam bloqueadas para outro) | PASS (Gerar pré-reserva paga? As datas ficam bloqueadas para outro) | PASS (Gerar pré-reserva paga? As datas ficam bloqueadas para outro) | PASS (Gerar pré-reserva paga? As datas ficam bloqueadas para outro) |
| confirm button is primary (not danger/red) | PASS (btn btn-primary rgb(20, 100, 102)) | PASS (btn btn-primary rgb(20, 100, 102)) | PASS (btn btn-primary rgb(20, 100, 102)) | PASS (btn btn-primary rgb(20, 100, 102)) |
| [confirmação] interactive pairs overlap or gap < 4px | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [confirmação] text wrapping inside buttons/suffixes | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [confirmação] fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [confirmação] modal scrollWidth <= clientWidth | PASS (520/520) | PASS (520/520) | PASS (520/520) | PASS (375/375) |
| [confirmação] disabled-state contrast >= 3:1 | PASS (none present) | PASS (none present) | PASS (none present) | PASS (none present) |
| [confirmação] text contrast AA (4.5 / 3 large) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) |
| [confirmação] native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [confirmação] leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [confirmação] English words in pt-BR text | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [confirmação] modal centered (desktop/tablet) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | n/a |
| touch targets >= 44px (375) | n/a | n/a | n/a | PASS (0) |
| modal is full-screen sheet (375) | n/a | n/a | n/a | PASS (375x812 of 375x812) |
| [valor preenchido] touch targets >= 44px (375) | n/a | n/a | n/a | PASS (0) |
| [valor preenchido] modal is full-screen sheet (375) | n/a | n/a | n/a | PASS (375x812 of 375x812) |
| [confirmação] touch targets >= 44px (375) | n/a | n/a | n/a | PASS (0) |
| [confirmação] modal is full-screen sheet (375) | n/a | n/a | n/a | PASS (375x812 of 375x812) |

Resultado: **APPROVED**

## 5 Painel: regras de reserva e pagamento (T1.3)

| Medida | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|
| page scrollWidth <= clientWidth | PASS (1366/1366) | PASS (1150/1150) | PASS (768/768) | PASS (375/375) |
| fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| footer flush at end of page/scroll area | PASS (footerBottom=900 expected=900) | PASS (footerBottom=860 expected=860) | PASS (footerBottom=1024 expected=1024) | PASS (footerBottom=749 expected=748) |
| [#pagamento] interactive pairs overlap or gap < 4px | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [#pagamento] text wrapping inside buttons/suffixes | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [#pagamento] fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [#pagamento] disabled-state contrast >= 3:1 | PASS (3.40) | PASS (3.40) | PASS (3.40) | PASS (3.40) |
| [#pagamento] text contrast AA (4.5 / 3 large) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) |
| [#pagamento] native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [#pagamento] leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [#pagamento] English words in pt-BR text | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [#pagamento] touch targets >= 44px (375) | n/a | n/a | n/a | PASS (0) |

Resultado: **APPROVED**

## 6 Site: dialogo de pre-reserva (pacote sem noites fixas), pre-reserva paga LIGADA

| Medida | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|
| interactive pairs overlap or gap < 4px | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| text wrapping inside buttons/suffixes | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| modal scrollWidth <= clientWidth | PASS (560/560) | PASS (560/560) | PASS (560/560) | PASS (375/375) |
| disabled-state contrast >= 3:1 | PASS (3.46) | PASS (3.46) | PASS (3.46) | PASS (3.46) |
| text contrast AA (4.5 / 3 large) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) |
| native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| English words in pt-BR text | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| modal centered (desktop/tablet) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | n/a |
| API flag booking.isPrepaidEnabled matches mode | PASS (true) | PASS (true) | PASS (true) | PASS (true) |
| check-in click applied, check-out click applied | PASS (true/true / after start: qui, 26 ago → saída) | PASS (true/true / after start: sáb, 4 set → saída) | PASS (true/true / after start: seg, 13 set → saída) | PASS (true/true / after start: qua, 22 set → saída) |
| check-out stays after pick (no fixed nights): range with 3 noites | PASS (qui, 26 ago → dom, 29 ago · 3 noites // +1.5s: qui, 26 ago →) | PASS (sáb, 4 set → ter, 7 set · 3 noites // +1.5s: sáb, 4 set → te) | PASS (seg, 13 set → qui, 16 set · 3 noites // +1.5s: seg, 13 set →) | PASS (qua, 22 set → sáb, 25 set · 3 noites // +1.5s: qua, 22 set →) |
| "Enviar pedido" enabled with check-out picked | PASS (true) | PASS (true) | PASS (true) | PASS (true) |
| copy ON: intro says dates are held until payment deadline | PASS (É um pedido de pré-reserva: com o valor definido, as datas f) | PASS (É um pedido de pré-reserva: com o valor definido, as datas f) | PASS (É um pedido de pré-reserva: com o valor definido, as datas f) | PASS (É um pedido de pré-reserva: com o valor definido, as datas f) |
| copy ON: no "a equipe confirma o valor / nada é cobrado agora / Nenhum pagamento é feito aqui" | PASS (false) | PASS (false) | PASS (false) | PASS (false) |
| [calendário aberto] interactive pairs overlap or gap < 4px | **FAIL** (2) | **FAIL** (4) | PASS (0) | PASS (0) |
| [calendário aberto] text wrapping inside buttons/suffixes | **FAIL** (2) | **FAIL** (2) | **FAIL** (2) | **FAIL** (2) |
| [calendário aberto] fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [calendário aberto] modal scrollWidth <= clientWidth | PASS (560/560) | PASS (560/560) | PASS (560/560) | PASS (375/375) |
| [calendário aberto] disabled-state contrast >= 3:1 | **FAIL** (2.06) | **FAIL** (2.06) | **FAIL** (2.06) | **FAIL** (2.06) |
| [calendário aberto] text contrast AA (4.5 / 3 large) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) |
| [calendário aberto] native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [calendário aberto] leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [calendário aberto] English words in pt-BR text | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [calendário aberto] modal centered (desktop/tablet) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | n/a |
| submit (ON) with picked check-out | PASS (201 {"data":{"code":"RES-4Q829","status":"awaiting_payment",) | n/a | n/a | n/a |
| touch targets >= 44px (375) | n/a | n/a | n/a | PASS (0) |
| modal is full-screen sheet (375) | n/a | n/a | n/a | PASS (375x812 of 375x812) |
| [calendário aberto] touch targets >= 44px (375) | n/a | n/a | n/a | PASS (0) |
| [calendário aberto] modal is full-screen sheet (375) | n/a | n/a | n/a | PASS (375x812 of 375x812) |

Resultado: **FAILED** (3 item(ns) reprovado(s))

## 6 Site: dialogo de pre-reserva (pacote sem noites fixas), pre-reserva paga DESLIGADA

| Medida | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|
| interactive pairs overlap or gap < 4px | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| text wrapping inside buttons/suffixes | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| modal scrollWidth <= clientWidth | PASS (560/560) | PASS (560/560) | PASS (560/560) | PASS (375/375) |
| disabled-state contrast >= 3:1 | PASS (3.46) | PASS (3.46) | PASS (3.46) | PASS (3.46) |
| text contrast AA (4.5 / 3 large) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) |
| native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| English words in pt-BR text | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| modal centered (desktop/tablet) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | n/a |
| API flag booking.isPrepaidEnabled matches mode | PASS (false) | PASS (false) | PASS (false) | PASS (false) |
| check-in click applied, check-out click applied | PASS (true/true / after start: seg, 25 out → saída) | PASS (true/true / after start: qua, 3 nov → saída) | PASS (true/true / after start: sex, 12 nov → saída) | PASS (true/true / after start: dom, 21 nov → saída) |
| check-out stays after pick (no fixed nights): range with 3 noites | PASS (seg, 25 out → qui, 28 out · 3 noites // +1.5s: seg, 25 out →) | PASS (qua, 3 nov → sáb, 6 nov · 3 noites // +1.5s: qua, 3 nov → sá) | PASS (sex, 12 nov → seg, 15 nov · 3 noites // +1.5s: sex, 12 nov →) | PASS (dom, 21 nov → qua, 24 nov · 3 noites // +1.5s: dom, 21 nov →) |
| "Enviar pedido" enabled with check-out picked | PASS (true) | PASS (true) | PASS (true) | PASS (true) |
| copy OFF: intro keeps "a equipe confirma a data e o valor ... Nenhum pagamento é feito aqui" | PASS (É um pedido de pré-reserva: a equipe confirma a data e o val) | PASS (É um pedido de pré-reserva: a equipe confirma a data e o val) | PASS (É um pedido de pré-reserva: a equipe confirma a data e o val) | PASS (É um pedido de pré-reserva: a equipe confirma a data e o val) |
| copy OFF: no deposit/hold promise ("Sinal de R$", "reservadas para você") | PASS (false) | PASS (false) | PASS (false) | PASS (false) |
| [calendário aberto] interactive pairs overlap or gap < 4px | **FAIL** (2) | **FAIL** (4) | PASS (0) | PASS (0) |
| [calendário aberto] text wrapping inside buttons/suffixes | **FAIL** (2) | **FAIL** (2) | **FAIL** (2) | **FAIL** (2) |
| [calendário aberto] fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [calendário aberto] modal scrollWidth <= clientWidth | PASS (560/560) | PASS (560/560) | PASS (560/560) | PASS (375/375) |
| [calendário aberto] disabled-state contrast >= 3:1 | **FAIL** (2.06) | **FAIL** (2.06) | **FAIL** (2.06) | **FAIL** (2.06) |
| [calendário aberto] text contrast AA (4.5 / 3 large) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) |
| [calendário aberto] native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [calendário aberto] leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [calendário aberto] English words in pt-BR text | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [calendário aberto] modal centered (desktop/tablet) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | n/a |
| submit (OFF) with picked check-out | PASS (201 {"data":{"code":"RES-TQYJB","status":"pending","hold":nu) | n/a | n/a | n/a |
| touch targets >= 44px (375) | n/a | n/a | n/a | PASS (0) |
| modal is full-screen sheet (375) | n/a | n/a | n/a | PASS (375x812 of 375x812) |
| [calendário aberto] touch targets >= 44px (375) | n/a | n/a | n/a | PASS (0) |
| [calendário aberto] modal is full-screen sheet (375) | n/a | n/a | n/a | PASS (375x812 of 375x812) |

Resultado: **FAILED** (3 item(ns) reprovado(s))

## E2E Painel: conversao em pre-reserva (feedback, recarga, erro)

| Medida | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|
| E2E pending request: confirm shows visible feedback | PASS ((11) 99991-0005 Hospedagem 03/01/2028 → 05/01/2028 2 Site Ag) | n/a | n/a | n/a |
| E2E pending request after reload: status Aguardando pagamento + hold line with deadline | PASS (Aguardando pagamento / datas reservadas até 04/12/2026, 00:3) | n/a | n/a | n/a |
| E2E quote request: confirm shows visible feedback | PASS ((11) 99992-0008 Hospedagem 03/07/2028 → 05/07/2028 2 Site Ag) | n/a | n/a | n/a |
| E2E quote after reload: Aguardando pagamento, total R$ 2.500,00, sinal R$ 1.250,00, type became reservation | PASS (PRÉ-RESERVA PAGA Sinal R$ 1.250,00 de R$ 2.500,00 · Pix · da) | n/a | n/a | n/a |
| quote converted: detail has "Valor da pré-reserva" and no "Estimativa" | PASS (ndenteCelular pendente PACOTE Suíte 101 VALOR DA PRÉ-RESERVA) | n/a | n/a | n/a |
| E2E conflict on occupied dates (pending reservation): visible pt-BR error, request stays pending | PASS (Estas datas já estão reservadas para este pacote) | n/a | n/a | n/a |
| E2E conflict on occupied dates (quote): visible pt-BR error, request stays pending | PASS (Estas datas já estão reservadas para este pacote) | n/a | n/a | n/a |

Resultado: **APPROVED**

## E2E Painel: regras de pagamento (salvar, recarregar, invalido)

| Medida | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|
| Sinal initial value | PASS (50) | n/a | n/a | n/a |
| Salvar regras enabled after change | PASS (false) | n/a | n/a | n/a |
| save shows visible feedback | PASS (Regras de reserva e pagamento salvas.) | n/a | n/a | n/a |
| value persisted after reload | PASS (51) | n/a | n/a | n/a |
| Sinal stops at its maximum (stepper bounded, no free typing) | PASS (value=100 clicks=49) | n/a | n/a | n/a |
| Salvar regras state at max (informational) | PASS (enabled) | n/a | n/a | n/a |
| reverted to 50 | PASS (50) | n/a | n/a | n/a |

Resultado: **APPROVED**

## 9a Site: dialogo de pre-reserva, tema escuro

| Medida | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|
| scheme is dark | PASS (dark) | PASS (dark) | PASS (dark) | PASS (dark) |
| interactive pairs overlap or gap < 4px | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| text wrapping inside buttons/suffixes | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| modal scrollWidth <= clientWidth | PASS (560/560) | PASS (560/560) | PASS (560/560) | PASS (375/375) |
| disabled-state contrast >= 3:1 | PASS (5.06) | PASS (5.06) | PASS (5.06) | PASS (5.06) |
| text contrast AA (4.5 / 3 large) | PASS (min 8.49) | PASS (min 8.49) | PASS (min 8.49) | PASS (min 8.49) |
| native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| English words in pt-BR text | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| modal centered (desktop/tablet) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | n/a |
| touch targets >= 44px (375) | n/a | n/a | n/a | PASS (0) |
| modal is full-screen sheet (375) | n/a | n/a | n/a | PASS (375x812 of 375x812) |

Resultado: **APPROVED**

## 9b Site: calendario aberto, tema escuro

| Medida | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|
| interactive pairs overlap or gap < 4px | **FAIL** (2) | **FAIL** (4) | PASS (0) | PASS (0) |
| text wrapping inside buttons/suffixes | **FAIL** (2) | **FAIL** (2) | **FAIL** (2) | **FAIL** (2) |
| fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| modal scrollWidth <= clientWidth | PASS (560/560) | PASS (560/560) | PASS (560/560) | PASS (375/375) |
| disabled-state contrast >= 3:1 | **FAIL** (2.87) | **FAIL** (2.87) | **FAIL** (2.87) | **FAIL** (2.87) |
| text contrast AA (4.5 / 3 large) | PASS (min 8.49) | PASS (min 8.49) | PASS (min 8.49) | PASS (min 8.49) |
| native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| English words in pt-BR text | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| modal centered (desktop/tablet) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | n/a |
| touch targets >= 44px (375) | n/a | n/a | n/a | PASS (0) |
| modal is full-screen sheet (375) | n/a | n/a | n/a | PASS (375x812 of 375x812) |

Resultado: **FAILED** (3 item(ns) reprovado(s))

## 9c Site: Minha conta, tema escuro

| Medida | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|
| interactive pairs overlap or gap < 4px | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| text wrapping inside buttons/suffixes | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| page scrollWidth <= clientWidth | PASS (1366/1366) | PASS (1150/1150) | PASS (768/768) | PASS (375/375) |
| fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| disabled-state contrast >= 3:1 | PASS (5.06) | PASS (5.06) | PASS (5.06) | PASS (5.06) |
| text contrast AA (4.5 / 3 large) | PASS (min 6.11) | PASS (min 6.11) | PASS (min 6.11) | PASS (min 6.11) |
| native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| English words in pt-BR text | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| footer flush at end of page/scroll area | PASS (footerBottom=900 expected=900) | PASS (footerBottom=860 expected=860) | PASS (footerBottom=1024 expected=1024) | PASS (footerBottom=812 expected=812) |
| card: interactive pairs overlap or gap < 4px | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| card: text wrapping inside buttons/suffixes | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| card: fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| card: disabled-state contrast >= 3:1 | PASS (5.06) | PASS (5.06) | PASS (5.06) | PASS (5.06) |
| card: text contrast AA (4.5 / 3 large) | PASS (min 6.11) | PASS (min 6.11) | PASS (min 6.11) | PASS (min 6.11) |
| card: native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| card: leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| card: English words in pt-BR text | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| theme switcher and brand sizes | PASS ({"theme":"138x44","brand":"184x44"}) | PASS ({"theme":"138x44","brand":"184x44"}) | PASS ({"theme":"138x44","brand":"184x44"}) | PASS ({"theme":"138x44","brand":"184x44"}) |
| touch targets >= 44px (375) | n/a | n/a | n/a | PASS (0) |
| card: touch targets >= 44px (375) | n/a | n/a | n/a | PASS (0) |

Resultado: **APPROVED**

## 8. Painel: outras telas (rodape no fim e .btn-small), medida completa

| Tela | rodape no fim 1366/1150/768/375 | .btn-small (375: altura >= 44) | outros itens reprovados (todos fora do codigo da branch, ver anexo) |
|---|---|---|---|
| inicio | ok/ok/ok/FAIL | PASS (0 botao(oes): ) | interactive pairs overlap or gap < 4px; disabled-state contrast >= 3:1; text contrast AA; native controls; touch targets >= 44px |
| reservas | ok/ok/ok/ok | PASS (2 botao(oes): Anterior 90x44 ; Próxima 89x44) | interactive pairs overlap or gap < 4px; text contrast AA; native controls; text wrapping inside buttons/suffixes; touch targets >= 44px |
| calendario | ok/ok/ok/ok | PASS (4 botao(oes): Ano anterior 52x44 ; Próximo ano 52x44 ; Editar 102x44 ; Apagar Férias) | interactive pairs overlap or gap < 4px; touch targets >= 44px |
| pacotes | ok/ok/ok/ok | PASS (0 botao(oes): ) | interactive pairs overlap or gap < 4px; disabled-state contrast >= 3:1; native controls; text wrapping inside buttons/suffixes; touch targets >= 44px |
| clientes | ok/ok/ok/ok | PASS (2 botao(oes): Anterior 90x44 ; Próxima 89x44) | interactive pairs overlap or gap < 4px; text contrast AA; native controls; touch targets >= 44px |
| campanhas | ok/ok/ok/ok | PASS (0 botao(oes): ) | interactive pairs overlap or gap < 4px; text contrast AA; native controls; touch targets >= 44px |
| perfil | ok/ok/ok/ok | PASS (0 botao(oes): ) | interactive pairs overlap or gap < 4px; touch targets >= 44px |
| usuarios | ok/ok/ok/ok | PASS (3 botao(oes): Editar 321x44 ; Anterior 90x44 ; Próxima 89x44) | interactive pairs overlap or gap < 4px; text contrast AA; native controls; touch targets >= 44px |
| empresa | ok/ok/ok/ok | PASS (0 botao(oes): ) | interactive pairs overlap or gap < 4px; touch targets >= 44px |

## Itens reprovados (seletor, valor medido, onde aparece)

| # | Tela | Medida | Larguras | Elemento e valor medido | Origem |
|---|---|---|---|---|---|
| N1 | 7 (dialogo 6 e 9b, calendario aberto) | disabled-state contrast >= 3:1 | 1366, 1150, 768, 375, claro e escuro | `button.day` / `button.day.is-held` desabilitados (ex.: "terca-feira, 1 de dezembro", "sexta-feira, 11 de dezembro"): **2,06 no tema claro, 2,87 no escuro** (minimo exigido 3:1) | **Anterior a branch.** `.showcase .day:disabled { color: color-mix(in srgb, var(--ink) 35%, var(--surface)) }` em `booking-fields.css` linha 56 nao foi alterada pela branch; a rodada 7 corrigiu `.range-tab`, `.quick-pick`, `.btn`, `.icon-button` e `.stay-action`, mas nao `.day`. O risco do dia riscado (`line-through`) ajuda a leitura, mas a medida reprova. Sugestao: 55% de `--ink` como nos outros desabilitados. |

Nenhum outro item reprovado nas telas da rodada 1 (1a, 1b, 2, 3a, 3b, 4, 5), nem nos fluxos de ponta a ponta.

## Observacoes de conteudo e comportamento (fora das medidas automaticas, para decisao)

- **O1, texto do dialogo promete reserva das datas em pacote sem preco calculado (site, origem na branch, rodada 7 item 6).** Com a pre-reserva paga LIGADA, a introducao nova ("com o valor definido, as datas ficam reservadas para voce ate o prazo de pagamento do sinal") aparece em todo pacote de hospedagem, porque `useIsPrepaidBooking()` so olha o flag da empresa e o tipo. No Quarto Familia como veio do seed (preco "fixo" sem estimativa) o pedido saiu como pendente sem pre-reserva (`RES-9GX67`, `hold: null`) e a tela de sucesso disse "A equipe confirma a data e o valor". Com o pacote precificado (preco por dia da semana) a pre-reserva e criada (201, "Datas reservadas para voce ate ..."). Ou o texto depende de o pacote ter preco calculado, ou todo pacote de hospedagem com a funcao ligada precisa de preco antes de ligar. Nao reprova as medidas, mas e o tipo de promessa que a secao 5 do feature-review proibe.
- **O2, resumo firme "Valor: de R$ 2.000 por R$ 1.600 ... Sinal de R$ 800" nao conhece a pessoa (origem do texto na branch; regra de uma oferta por pessoa anterior: commit 6a613a2).** Quem ja usou a oferta (mesmo telefone, e-mail ou CPF) recebe a pre-reserva sem desconto: no teste, `RES-9NMN6` e outras do mesmo contato ficaram R$ 2.000 e sinal R$ 1.000, enquanto o resumo mostrava R$ 1.600 e R$ 800. Antes da rodada 7 o texto dizia "Estimativa"; agora afirma o valor. Convem manter "Estimativa" (ou avisar "a oferta vale uma vez por pessoa") para visitante nao identificado.
- **O3, `GET /v1/public/:slug/site` com `Cache-Control: public, max-age=60`:** ligar ou desligar a pre-reserva paga leva ate 60 s para chegar a quem ja tem a pagina aberta ou em cache. Sem problema funcional; apenas explica por que o texto do dialogo nao troca na hora.
- Detalhe da reserva convertida repete o total ("Valor da pre-reserva R$ 2.500,00" e "Sinal R$ 1.250,00 de R$ 2.500,00"): redundancia leve, nao reprova.
- Console: so 401 em `/guests/me` e `/auth` antes do login (esperado) e 429 quando o limitador de pedidos foi atingido nos meus ensaios; sem outros erros.

## Anexo: achados incidentais na casca do painel (telas fora da rodada 1)

Ao medir o rodape e o `.btn-small` em 9 telas do painel, a medida completa pegou itens da casca e de listas. **Todos anteriores a branch** (a branch so mexeu em `ui.css` `.btn-small`, `stepper.css` e CSS de empresa/calendario; nenhum destes seletores), nao entram no veredito das telas da rodada 1 e ficam para decisao do dono:

| Onde | Medida | Valor medido |
|---|---|---|
| todas as telas, 1366/1150/768 | pares a 2 px | itens do menu lateral `#_r_0_-/reservas` <> `#_r_0_-/visitas` etc. (gap=2,0) |
| todas as telas, 375 | pares a 2 px; alvos < 44 px | barra de abas (Reservas, Conversas, Pedidos, Clientes, Mais) a 2 px; `a.user-name` 91x24, `button.user-avatar-button` 40x40, `button.user-signout` 36x36 |
| Conversas (inicio) | contraste desabilitado | paginacao `button["Primeira pagina"]` etc. 1,93; chips `.cv-workspace-chip--fresh` 3,30, `--warning` 2,94, `.cv-workspace-header__waiting` 2,91 |
| Reservas, Clientes, Usuarios | contraste de texto | `span.sort-neutral` ("seta de ordenacao") 2,08 |
| Pacotes | contraste desabilitado | `button.inline-flex.min-h-11` "Anterior"/"Proxima" 2,11; em 375 com 83x40 |
| Campanhas | contraste de texto; alvos | `span.acp-chip--running` "No ar" 4,14; `button.acp-sort` 53x19 e `button.acp-link` 89x23 em 375 |
| listas (Reservas, Clientes, Pacotes, Campanhas, Usuarios) | controles nativos | checkboxes de selecao com aparencia nativa (`input["Selecionar linha"]`, `input.h-5.w-5`) |

`.btn-small`: 44 px de altura em 375 em Reservas, Clientes, Usuarios e Calendario (paginacao, "Editar", "Ano anterior"), sem sobreposicao nem quebra nas barras de ferramentas; em 768 e acima continua com 36 px (a regra vale ate 760 px). Rodape no fim da area rolavel em todas as telas e larguras, exceto o caso de Conversas em 375 descrito nos falsos positivos.

## Capturas

`screen-review-r2/` (91 arquivos): `01-` a `05-` (telas da rodada 1, 4 larguras), `06-site-dialogo-*` (LIGADA/DESLIGADA, saida escolhida; `-enviado` em 1366), `07-site-calendario-aberto-*`, `08-painel-*` (reservas, perfil, pacotes e todas em 375), `09-*` (tema escuro), `e2e-*`.
