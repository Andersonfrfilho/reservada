# Revisao de telas e usabilidade, 2026-12-02 (spec 007, Pacote C)

Revisor independente (feature-review.md, secao 10.2). Nao escreveu o codigo. Nenhum arquivo de produto foi alterado e nada foi commitado.

## Ambiente

- Worktree `reservada-wt/pacote-c`, branch `feat/pacote-c` (nao mesclada). O servidor do dono (porta 4100) nao tem esta branch, entao nao da para ver nele ainda: a revisao foi feita num servidor proprio da branch.
- API do worktree em `http://localhost:4210` (painel em `/painel`, site em `/`), build de painel e site feito do worktree (`bun run build`). Banco dedicado `reservada_pacote_c_review` (migrations + seed da Pousada Exemplo), no Postgres do projeto (porta 5442). O banco de teste `reservada_test_pacote_c` e a porta 4100 nao foram tocados. Processo da API encerrado no fim; o banco da revisao foi mantido.
- Preparo por API/painel: `isPrepaidBookingEnabled` ligado (PUT `/v1/company/booking-rules`, a mesma chamada da tela T1.3), oferta automatica "Oferta vinte" (20%, campanha automatica via `/v1/coupons/campaigns`), Suite 101 com preco por diaria R$ 1.000 e 2 noites fixas, pedidos pendentes de reserva e de orcamento, pre-reservas pagas, hospede com conta e reserva confirmada de preco fixado.
- Playwright headless (Chromium), larguras 1366, 1150, 768 e 375, medicao por JS (sem olhar). Scripts de apoio em `/tmp/claude-1000/qa/` (fora do repositorio).

## Metodo e limiares

| Medida | Como foi medida |
|---|---|
| Pares interativos sobrepostos ou a menos de 4 px | retangulos de button, a, input, select, textarea e role=button/switch/tab dentro do escopo; ignora pares pai/filho e o mesmo rotulo; ignora celulas `.day` do calendario (grade continua por desenho) e elementos cobertos (elementFromPoint) por cabecalho fixo; medido com a rolagem no topo |
| Texto quebrando dentro de botao/campo/sufixo | botao com mais de uma linha (altura > 2,4 x line-height com texto multi-palavra e varios retangulos de linha) e sufixos/prefixos com altura > 1,8 linha |
| scrollWidth <= clientWidth | pagina, modal, input/textarea/select/button |
| Alvos de toque >= 44 px (so 375) | menor lado do retangulo de cada interativo (checkbox/radio pelo rotulo); links dentro de texto corrido ignorados |
| Contraste de estado desabilitado >= 3:1 | cor do texto (com opacidade herdada) contra o fundo efetivo, de todo button:disabled/input:disabled/aria-disabled |
| Contraste de texto AA | todo texto visivel: 4,5:1 (3:1 se >= 24 px ou >= 18,66 px em negrito) |
| Controles nativos | select, date, time, number, file, e checkbox/radio com appearance nativa |
| Rotulos tecnicos vazados / ingles | regex de snake_case, chaves i18n, {{ }}, undefined, null, NaN e palavras em ingles |
| Modal | centrado (desvio <= 2 px na horizontal) em 1366/1150/768; folha em tela cheia (>= 100% da largura e >= 90% da altura) em 375 |
| Rodape | no fim da pagina (ou da area rolavel do painel) com tolerancia de 4 px |


## 1a. Site: resumo da cotacao com "de -> por" (oferta automatica)

| Medida | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|
| interactive pairs overlap or gap < 4px | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| text wrapping inside buttons/suffixes | PASS (0) | PASS (0) | PASS (0) | **FAIL** (6) |
| fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| modal scrollWidth <= clientWidth | PASS (560/560) | PASS (560/560) | PASS (560/560) | PASS (375/375) |
| disabled-state contrast >= 3:1 | **FAIL** (1.91) | **FAIL** (1.91) | **FAIL** (1.91) | **FAIL** (1.91) |
| text contrast AA (4.5 / 3 large) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) |
| native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| English words in pt-BR text | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| modal centered (desktop/tablet) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | n/a |
| chosen check-in applied | PASS (qui, 10 fev → sáb, 12 fev · 2 noites) | PASS (qui, 17 fev → sáb, 19 fev · 2 noites) | PASS (qui, 24 fev → sáb, 26 fev · 2 noites) | PASS (qui, 2 mar → sáb, 4 mar · 2 noites) |
| summary shows "de -> por" (automatic offer) | PASS (Estimativa: de R$ 2.000 por R$ 1.600 (oferta Oferta vinte), ) | PASS (Estimativa: de R$ 2.000 por R$ 1.600 (oferta Oferta vinte), ) | PASS (Estimativa: de R$ 2.000 por R$ 1.600 (oferta Oferta vinte), ) | PASS (Estimativa: de R$ 2.000 por R$ 1.600 (oferta Oferta vinte), ) |
| touch targets >= 44px (375) | n/a | n/a | n/a | PASS (0) |
| modal is full-screen sheet (375) | n/a | n/a | n/a | PASS (375x763 of 375x812) |

Veredito da tela: **FAILED** (itens reprovados: 2, em 1366, 1150, 768, 375).
Capturas: `screen-review/01-site-resumo-de-por-1366.png`, `screen-review/01-site-resumo-de-por-1150.png`, `screen-review/01-site-resumo-de-por-768.png`, `screen-review/01-site-resumo-de-por-375.png`.

## 1b. Site: tela de sucesso da pre-reserva paga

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
| success screen shows code + hold deadline + deposit | PASS (Reservar Recebemos seu pedido Código RES-575UV Datas reserva) | PASS (Reservar Recebemos seu pedido Código RES-KX9JV Datas reserva) | PASS (Reservar Recebemos seu pedido Código RES-7FKCG Datas reserva) | PASS (Reservar Recebemos seu pedido Código RES-88GWF Datas reserva) |
| "Acompanhar em Minha conta" and "Concluir" actions visible | PASS (btns) | PASS (btns) | PASS (btns) | PASS (btns) |
| touch targets >= 44px (375) | n/a | n/a | n/a | PASS (0) |
| modal is full-screen sheet (375) | n/a | n/a | n/a | **FAIL** (375x550 of 375x812) |

Veredito da tela: **FAILED** (itens reprovados: 1, em 375).
Capturas: `screen-review/01-site-sucesso-pre-reserva-1366.png`, `screen-review/01-site-sucesso-pre-reserva-1150.png`, `screen-review/01-site-sucesso-pre-reserva-768.png`, `screen-review/01-site-sucesso-pre-reserva-375.png`.

## 2. Site: Minha conta, cartao com troca de data bloqueada (blockedPriceFixed)

| Medida | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|
| interactive pairs overlap or gap < 4px | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| text wrapping inside buttons/suffixes | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| page scrollWidth <= clientWidth | PASS (1366/1366) | PASS (1150/1150) | PASS (768/768) | PASS (375/375) |
| fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| disabled-state contrast >= 3:1 | **FAIL** (2.99) | **FAIL** (2.99) | **FAIL** (2.99) | **FAIL** (2.99) |
| text contrast AA (4.5 / 3 large) | PASS (min 4.90) | PASS (min 4.90) | PASS (min 4.90) | PASS (min 4.90) |
| native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| English words in pt-BR text | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| footer flush at end of page/scroll area | **FAIL** (footerBottom=812 expected=900) | **FAIL** (footerBottom=772 expected=860) | **FAIL** (footerBottom=936 expected=1024) | **FAIL** (footerBottom=724 expected=812) |
| reservation card present | PASS (Suíte 101 Confirmada ter, 12 jan → qui, 14 jan · 2 noites 2 ) | PASS (Suíte 101 Confirmada ter, 12 jan → qui, 14 jan · 2 noites 2 ) | PASS (Suíte 101 Confirmada ter, 12 jan → qui, 14 jan · 2 noites 2 ) | PASS (Suíte 101 Confirmada ter, 12 jan → qui, 14 jan · 2 noites 2 ) |
| blockedPriceFixed message shown in card (pt-BR exact) | PASS (true) | PASS (true) | PASS (true) | PASS (true) |
| "Trocar data" button state on the blocked card | PASS (disabled) | PASS (disabled) | PASS (disabled) | PASS (disabled) |
| card: interactive pairs overlap or gap < 4px | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| card: text wrapping inside buttons/suffixes | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| card: fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| card: disabled-state contrast >= 3:1 | **FAIL** (2.99) | **FAIL** (2.99) | **FAIL** (2.99) | **FAIL** (2.99) |
| card: text contrast AA (4.5 / 3 large) | PASS (min 7.45) | PASS (min 7.45) | PASS (min 7.45) | PASS (min 7.45) |
| card: native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| card: leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| card: English words in pt-BR text | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| touch targets >= 44px (375) | n/a | n/a | n/a | **FAIL** (2) |
| card: touch targets >= 44px (375) | n/a | n/a | n/a | PASS (0) |

Veredito da tela: **FAILED** (itens reprovados: 4, em 1366, 1150, 768, 375).
Capturas: `screen-review/02-site-minha-conta-troca-bloqueada-1366.png`, `screen-review/02-site-minha-conta-troca-bloqueada-1150.png`, `screen-review/02-site-minha-conta-troca-bloqueada-768.png`, `screen-review/02-site-minha-conta-troca-bloqueada-375.png`.

## 3a. Painel: detalhe de pedido de reserva pendente, botao "Gerar pre-reserva paga"

| Medida | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|
| interactive pairs overlap or gap < 4px | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| text wrapping inside buttons/suffixes | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| modal scrollWidth <= clientWidth | PASS (760/760) | PASS (760/760) | PASS (730/730) | PASS (337/337) |
| disabled-state contrast >= 3:1 | PASS (none present) | PASS (none present) | PASS (none present) | PASS (none present) |
| text contrast AA (4.5 / 3 large) | PASS (min 4.58) | PASS (min 4.58) | PASS (min 4.58) | PASS (min 4.58) |
| native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| English words in pt-BR text | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| modal centered (desktop/tablet) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | n/a |
| "Gerar pré-reserva paga" button present and enabled | PASS ({"disabled":false,"w":219,"h":48}) | PASS ({"disabled":false,"w":219,"h":48}) | PASS ({"disabled":false,"w":219,"h":48}) | PASS ({"disabled":false,"w":219,"h":48}) |
| touch targets >= 44px (375) | n/a | n/a | n/a | **FAIL** (1) |
| modal is full-screen sheet (375) | n/a | n/a | n/a | **FAIL** (337x788 of 375x812) |

Veredito da tela: **FAILED** (itens reprovados: 2, em 375).
Capturas: `screen-review/03a-painel-pedido-pendente-gerar-pre-reserva-1366.png`, `screen-review/03a-painel-pedido-pendente-gerar-pre-reserva-1150.png`, `screen-review/03a-painel-pedido-pendente-gerar-pre-reserva-768.png`, `screen-review/03a-painel-pedido-pendente-gerar-pre-reserva-375.png`.

## 3b. Painel: detalhe com a linha da pre-reserva (prazo das datas)

| Medida | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|
| interactive pairs overlap or gap < 4px | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| text wrapping inside buttons/suffixes | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| modal scrollWidth <= clientWidth | PASS (760/760) | PASS (760/760) | PASS (730/730) | PASS (337/337) |
| disabled-state contrast >= 3:1 | PASS (none present) | PASS (none present) | PASS (none present) | PASS (none present) |
| text contrast AA (4.5 / 3 large) | PASS (min 5.99) | PASS (min 5.99) | PASS (min 5.99) | PASS (min 5.99) |
| native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| English words in pt-BR text | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| modal centered (desktop/tablet) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | n/a |
| hold line shows deadline ("datas reservadas até dd/mm/aaaa, hh:mm") | PASS (datas reservadas até 03/12/2026, 23:30) | PASS (datas reservadas até 03/12/2026, 23:30) | PASS (datas reservadas até 03/12/2026, 23:30) | PASS (datas reservadas até 03/12/2026, 23:30) |
| hold line has price de/por, sinal, method | PASS (PRÉ-RESERVA PAGA De R$ 2.000,00 por R$ 1.600,00 (oferta Ofer) | PASS (PRÉ-RESERVA PAGA De R$ 2.000,00 por R$ 1.600,00 (oferta Ofer) | PASS (PRÉ-RESERVA PAGA De R$ 2.000,00 por R$ 1.600,00 (oferta Ofer) | PASS (PRÉ-RESERVA PAGA De R$ 2.000,00 por R$ 1.600,00 (oferta Ofer) |
| touch targets >= 44px (375) | n/a | n/a | n/a | **FAIL** (1) |
| modal is full-screen sheet (375) | n/a | n/a | n/a | **FAIL** (337x788 of 375x812) |

Veredito da tela: **FAILED** (itens reprovados: 2, em 375).
Capturas: `screen-review/03b-painel-linha-da-pre-reserva-prazo-1366.png`, `screen-review/03b-painel-linha-da-pre-reserva-prazo-1150.png`, `screen-review/03b-painel-linha-da-pre-reserva-prazo-768.png`, `screen-review/03b-painel-linha-da-pre-reserva-prazo-375.png`.

## 4. Painel: pedido de orcamento, campo "Valor total da pre-reserva" + modal de confirmacao

| Medida | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|
| interactive pairs overlap or gap < 4px | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| text wrapping inside buttons/suffixes | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| modal scrollWidth <= clientWidth | PASS (760/760) | PASS (760/760) | PASS (730/730) | PASS (337/337) |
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
| [valor preenchido] modal scrollWidth <= clientWidth | PASS (760/760) | PASS (760/760) | PASS (730/730) | PASS (337/337) |
| [valor preenchido] disabled-state contrast >= 3:1 | PASS (none present) | PASS (none present) | PASS (none present) | PASS (none present) |
| [valor preenchido] text contrast AA (4.5 / 3 large) | PASS (min 5.99) | PASS (min 5.99) | PASS (min 5.99) | PASS (min 5.99) |
| [valor preenchido] native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [valor preenchido] leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [valor preenchido] English words in pt-BR text | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [valor preenchido] modal centered (desktop/tablet) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | n/a |
| confirm modal opens with negotiated-value sentence | PASS (Gerar pré-reserva paga? As datas ficam bloqueadas para outro) | PASS (Gerar pré-reserva paga? As datas ficam bloqueadas para outro) | PASS (Gerar pré-reserva paga? As datas ficam bloqueadas para outro) | PASS (Gerar pré-reserva paga? As datas ficam bloqueadas para outro) |
| [confirmação] interactive pairs overlap or gap < 4px | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [confirmação] text wrapping inside buttons/suffixes | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [confirmação] fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [confirmação] modal scrollWidth <= clientWidth | PASS (520/520) | PASS (520/520) | PASS (520/520) | PASS (337/337) |
| [confirmação] disabled-state contrast >= 3:1 | PASS (none present) | PASS (none present) | PASS (none present) | PASS (none present) |
| [confirmação] text contrast AA (4.5 / 3 large) | PASS (min 6.19) | PASS (min 6.19) | PASS (min 6.19) | PASS (min 6.19) |
| [confirmação] native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [confirmação] leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [confirmação] English words in pt-BR text | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [confirmação] modal centered (desktop/tablet) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | n/a |
| touch targets >= 44px (375) | n/a | n/a | n/a | **FAIL** (1) |
| modal is full-screen sheet (375) | n/a | n/a | n/a | **FAIL** (337x788 of 375x812) |
| [valor preenchido] touch targets >= 44px (375) | n/a | n/a | n/a | **FAIL** (1) |
| [valor preenchido] modal is full-screen sheet (375) | n/a | n/a | n/a | **FAIL** (337x788 of 375x812) |
| [confirmação] touch targets >= 44px (375) | n/a | n/a | n/a | PASS (0) |
| [confirmação] modal is full-screen sheet (375) | n/a | n/a | n/a | **FAIL** (337x415 of 375x812) |

Veredito da tela: **FAILED** (itens reprovados: 5, em 375).
Capturas: `screen-review/04b-painel-orcamento-valor-preenchido-1366.png`, `screen-review/04b-painel-orcamento-valor-preenchido-1150.png`, `screen-review/04b-painel-orcamento-valor-preenchido-768.png`, `screen-review/04b-painel-orcamento-valor-preenchido-375.png`; tambem `04a-...` (valor vazio) e `04c-...` (confirmacao) em cada largura.

## 5. Painel: regras de reserva e pagamento da empresa (T1.3)

| Medida | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|
| page scrollWidth <= clientWidth | PASS (1366/1366) | PASS (1150/1150) | PASS (768/768) | PASS (375/375) |
| fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| footer flush at end of page/scroll area | **FAIL** (footerBottom=876 expected=900) | **FAIL** (footerBottom=836 expected=860) | **FAIL** (footerBottom=1000 expected=1024) | **FAIL** (footerBottom=733 expected=748) |
| [#pagamento] interactive pairs overlap or gap < 4px | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [#pagamento] text wrapping inside buttons/suffixes | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [#pagamento] fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [#pagamento] disabled-state contrast >= 3:1 | PASS (5.22) | PASS (5.22) | PASS (5.22) | PASS (5.22) |
| [#pagamento] text contrast AA (4.5 / 3 large) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) |
| [#pagamento] native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [#pagamento] leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [#pagamento] English words in pt-BR text | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [#pagamento] touch targets >= 44px (375) | n/a | n/a | n/a | PASS (0) |

Veredito da tela: **FAILED** (itens reprovados: 1, em 1366, 1150, 768, 375).
Capturas: `screen-review/05-painel-regras-de-pagamento-1366.png`, `screen-review/05-painel-regras-de-pagamento-1150.png`, `screen-review/05-painel-regras-de-pagamento-768.png`, `screen-review/05-painel-regras-de-pagamento-375.png`.

## Fluxos de ponta a ponta (1366, clicar, salvar, recarregar, ver o resultado)

| Passo | Resultado | Valor observado |
|---|---|---|
| E2E pending request: confirm shows visible feedback | PASS | (11) 99992-0001	Hospedagem	07/02/2028 → 09/02/2028	2	Site	Aguardando pagamento // Aguardando pagamento // PRÉ-RESERVA PAGA // Sinal R$ 800,00 de R$ 1. |
| E2E pending request after reload: status Aguardando pagamento + hold line with deadline | PASS | Aguardando pagamento / datas reservadas até 03/12/2026, 23:50 |
| E2E quote request: confirm shows visible feedback | PASS | (11) 99992-0003	Hospedagem	06/03/2028 → 08/03/2028	2	Site	Aguardando pagamento // Aguardando pagamento // ESTIMATIVA // R$ 2.500,00 a equipe confirma  |
| E2E quote after reload: Aguardando pagamento, total R$ 2.500,00, sinal R$ 1.250,00, type became reservation | PASS | PRÉ-RESERVA PAGA Sinal R$ 1.250,00 de R$ 2.500,00 · Pix · datas reservadas até 03/12/2026, 23:50 ENTRADA 06/03/2028 SAÍDA 08/03/2028 PESSOAS 2 adultos |
| E2E conflict on occupied dates (pending reservation): visible pt-BR error, request stays pending | PASS | Estas datas já estão reservadas para este pacote |
| E2E conflict on occupied dates (quote): visible pt-BR error, request stays pending | PASS | Estas datas já estão reservadas para este pacote |
| Sinal initial value | PASS | 50 |
| Salvar regras enabled after change | PASS | false |
| save shows visible feedback | PASS | Regras de reserva e pagamento salvas. |
| value persisted after reload | PASS | 51 |
| Sinal stops at its maximum (stepper bounded, no free typing) | PASS | value=100 clicks=49 |
| Salvar regras state at max (informational) | PASS | enabled |
| reverted to 50 | PASS | 50 |

Capturas: `screen-review/e2e-*.png`.

## Itens reprovados (seletor, valor medido, onde aparece)

| # | Tela | Medida | Larguras | Elemento e valor medido | Origem |
|---|---|---|---|---|---|
| 1 | 1a | disabled-state contrast >= 3:1 | 1366, 1150, 768, 375 | button.icon-button["Mais adultos"] 1.91 ; button.icon-button["Menos crianças"] 1.91 ; button.icon-button["Mais crianças"] 1.91 ; button.btn.btn-ghost[ (medida: 1.91) | Anterior a branch: CSS do site nao foi alterado pela branch (so `.site-prerender` em base.css). |
| 2 | 1a | text wrapping inside buttons/suffixes | 375 | #portalDates h=70 ; #resCompanion1-trigger h=66 ; #resAddonc620f42f-ed6e-4836-91ac-45bb77caf02b h=64 ; #resAddon34d06c20-dc6a-4996-8dd1-2f76e5fa8bc4 h (medida: 6) | Anterior a branch: componentes do formulario de pre-reserva (calendario, acompanhantes, opcionais) nao alterados. |
| 3 | 1b | modal is full-screen sheet (375) | 375 | 375x550 of 375x812 (medida: 375x550 of 375x812) | Layout do dialogo `.portal-dialog` existente; a tela de sucesso (alterada na branch so no texto do prazo) herda a altura do conteudo. |
| 4 | 2 | disabled-state contrast >= 3:1 | 1366, 1150, 768, 375 | button.stay-action["Trocar data"] 2.99 (medida: 2.99) | Anterior a branch (CSS do site nao alterado). |
| 5 | 2 | footer flush at end of page/scroll area | 1366, 1150, 768, 375 | footerBottom=812 expected=900 (medida: footerBottom=812 expected=900) | Anterior a branch: `.showcase.account-page { padding-bottom: 88px }` em `account.css`. |
| 6 | 2 | card: disabled-state contrast >= 3:1 | 1366, 1150, 768, 375 | button.stay-action["Trocar data"] 2.99 (medida: 2.99) | Anterior a branch (CSS do site nao alterado). |
| 7 | 2 | touch targets >= 44px (375) | 375 | button.theme-switcher-toggle["Testar cores"] 112x40 ; a.account-brand["Voltar ao site de Pousad"] 184x40 (medida: 2) | Anterior a branch (botao "Adicionar" acompanhante, seletor de tema, marca da conta). |
| 8 | 3a | touch targets >= 44px (375) | 375 | button.btn.btn-secondary["Adicionar"] 126x36 (medida: 1) | Anterior a branch (botao "Adicionar" acompanhante, seletor de tema, marca da conta). |
| 9 | 3a | modal is full-screen sheet (375) | 375 | 337x788 of 375x812 (medida: 337x788 of 375x812) | Modal padrao do painel (`.modal-card`), igual em todas as telas; nao alterado pela branch. |
| 10 | 3b | touch targets >= 44px (375) | 375 | button.btn.btn-secondary["Adicionar"] 126x36 (medida: 1) | Anterior a branch (botao "Adicionar" acompanhante, seletor de tema, marca da conta). |
| 11 | 3b | modal is full-screen sheet (375) | 375 | 337x788 of 375x812 (medida: 337x788 of 375x812) | Modal padrao do painel (`.modal-card`), igual em todas as telas; nao alterado pela branch. |
| 12 | 4 | touch targets >= 44px (375) | 375 | button.btn.btn-secondary["Adicionar"] 126x36 (medida: 1) | Anterior a branch (botao "Adicionar" acompanhante, seletor de tema, marca da conta). |
| 13 | 4 | modal is full-screen sheet (375) | 375 | 337x788 of 375x812 (medida: 337x788 of 375x812) | Modal padrao do painel (`.modal-card`), igual em todas as telas; nao alterado pela branch. |
| 14 | 4 | [valor preenchido] touch targets >= 44px (375) | 375 | button.btn.btn-secondary["Adicionar"] 126x36 (medida: 1) | Anterior a branch (botao "Adicionar" acompanhante, seletor de tema, marca da conta). |
| 15 | 4 | [valor preenchido] modal is full-screen sheet (375) | 375 | 337x788 of 375x812 (medida: 337x788 of 375x812) | Modal padrao do painel (`.modal-card`), igual em todas as telas; nao alterado pela branch. |
| 16 | 4 | [confirmação] modal is full-screen sheet (375) | 375 | 337x415 of 375x812 (medida: 337x415 of 375x812) | Modal padrao do painel (`.modal-card`), igual em todas as telas; nao alterado pela branch. |
| 17 | 5 | footer flush at end of page/scroll area | 1366, 1150, 768, 375 | footerBottom=876 expected=900 (medida: footerBottom=876 expected=900) | Casca do painel (margem de baixo do conteudo); nao alterado pela branch. |

## Observacoes de conteudo e visual (fora das medidas automaticas, vistas nos textos e capturas)

- **O1, texto contradiz a pre-reserva paga (site, tela 1a), dentro do codigo da branch.** Com a pre-reserva paga ligada e o pedido ja gerando a pre-reserva (a tela de sucesso diz "Datas reservadas para voce ate 03/12, 23:30. Sinal de R$ 800,00"), o dialogo continua dizendo "E um pedido de pre-reserva: a equipe confirma a data e o valor ... Nenhum pagamento e feito aqui" (`reservation.preReservation.intro`), o resumo diz "Estimativa: de R$ 2.000 por R$ 1.600 (oferta Oferta vinte), a equipe confirma o valor" (`estimateWithDiscount`, texto escrito nesta branch) e a dica diz "O valor e confirmado pela equipe depois do pedido; nada e cobrado agora" (`priceNote`). O valor ja esta fixado e as datas ja ficam seguras; feature-review.md secao 5 (nada prometendo o que nao acontece). Visto nos 4 larguras.
- **O2, painel: "ESTIMATIVA R$ 2.500,00 a equipe confirma o valor" permanece ao lado de "PRE-RESERVA PAGA" depois da conversao do orcamento** (ReservationDetail.tsx, alterado na branch): o valor ja foi confirmado pela equipe.
- **O3, painel: o botao de confirmacao do modal "Gerar pre-reserva paga?" usa o estilo vermelho (perigo)** (04c): acao que nao e destrutiva, e o mesmo vermelho de "Recusar/Cancelar". Sugestao: botao primario.
- **O4, achado fora da branch (site): selecao de datas no seletor de periodo do site.** Com o pacote sem noites fixas, clicar numa 2a data fecha o seletor e a saida volta a "saida" (o `useEffect` de `PreReservationDialog` zera `checkOut` quando `startRule.endFor` existe mas devolve `undefined`). Reproduzido na Suite 101 antes de fixar `nights: 2`. Nao esta no diff da branch; registrado porque trava o fluxo de pre-reserva por datas livres em pacotes sem duracao fixa.
- Console: so `401` em `/guests/me` e `/auth` antes do login (esperado). Sem outros erros nas telas medidas.
- Aprovados nas medidas: nenhum par de interativos sobreposto ou a menos de 4 px em nenhuma tela medida (os 2 casos iniciais foram artefatos do cabecalho fixo ou da grade do calendario e foram excluidos do metodo, descrito acima); sem overflow horizontal de pagina, modal ou campo; contraste AA de texto em todas as telas; sem controle nativo (checkbox e switch sao da casa); textos todos em pt-BR sem rotulo tecnico; alvos de toque >= 44 px nos modais do site e do painel de pre-reserva em 375 (exceto "Adicionar" acompanhante, 36 px); estado desabilitado do botao "Gerar pre-reserva paga" e do campo de valor legivel (painel passa em todas as larguras: a branch ja tematizou `.btn-*:disabled` e o stepper).
- Feedback: salvar regras mostra "Regras de reserva e pagamento salvas."; conversao mostra o novo estado na hora; conflito de datas mostra "Estas datas ja estao reservadas para este pacote" e o pedido continua pendente.
