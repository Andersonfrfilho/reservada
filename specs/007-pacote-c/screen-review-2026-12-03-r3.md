# Revisao de telas e usabilidade, 2026-12-03 (rodada 3, spec 007, Pacote C)

Revisor independente (feature-review.md, secao 10.2). Nao escreveu o codigo. Nenhum arquivo de produto foi alterado e nada foi commitado; so este relatorio e `screen-review-r3/` (nao rastreados). Reavalia `screen-review-2026-12-03.md` (rodada 2) depois das Rodadas 8 e 9 do `evidence.md` (N1, O1, O2, O3, tokens de desabilitado, `aria-busy`, rodape compacto de Conversas).

## Veredito resumido

| Tela | Veredito | Observacao |
|---|---|---|
| 1a Site: resumo do valor no dialogo | **APPROVED** | texto agora "de R$ 2.000 a R$ 1.600 (..., sujeito a uso por pessoa; confirmado na proxima tela, apos o envio). Sinal de R$ 800 ..." |
| 1b Site: sucesso da pre-reserva paga | **APPROVED** | 4 larguras |
| 2 Site: Minha conta (troca de data bloqueada) | **APPROVED** | claro e escuro (9c) |
| 3a, 3b, 4, 5 Painel (pedido pendente, linha da pre-reserva, orcamento, regras) | **APPROVED** | todas as medidas passam em 4 larguras |
| E2E painel (converter, recarregar, conflito, salvar regras) | **APPROVED** | 13 verificacoes passam; regras de volta a 50 % |
| 6 Site: dialogo LIGADA e DESLIGADA (saida escolhida) | **APPROVED** nas medidas do dialogo e no texto | unico item vermelho e o falso positivo conhecido (`range-tab` empilhado de proposito) |
| 7 Site: seletor de datas aberto, **dia desabilitado** (N1) | **APPROVED** | `.day:disabled` 3,46 (claro) e 5,06 (escuro): corrigido |
| 7 Site: seletor de datas aberto, **dia reservado `.is-held`** | **FAILED (claro)** / aprovado (escuro) | digito sobre as listras: **2,76 no claro** (3,64 no escuro); sobre o fundo liso 3,46. Distinto de disponivel e de indisponivel: sim |
| 9a, 9b, 9c Site: tema escuro | **APPROVED** | 9b so com o falso positivo do `range-tab` |
| 8 Painel: rodape no fim e `.btn-small` em 9 telas | **APPROVED** nos dois itens | achados incidentais iguais aos da rodada 2 (anteriores a branch) |
| 12 Site (novo): LIGADA, pacote precificado: texto, botao ocupado, preco cheio | **APPROVED** | 4 larguras; ver detalhes abaixo |
| 13 Site (novo): LIGADA, pacote sem estimativa de preco | **APPROVED** | texto antigo, envio 201 `pending`, `hold: null` |
| 14 Site (novo): controles com tokens de desabilitado | **FAILED (claro)** / aprovado (escuro) | `--disabled-fg` sobre `--disabled-bg` = **2,76** no claro (3,64 no escuro) |
| 15 Painel (novo): Conversas em 1366x768 (e outras alturas <= 820) | **APPROVED** | rodape compacto, painel nao diminuiu (ganhou 20 px) |

Reprovados desta rodada: 2 itens com a mesma raiz (N1b: dia reservado no claro; N2: controles com fundo `--disabled-bg` no claro). Os dois nascem dos tokens/estilos novos da Rodada 8/9, ou seja, **da branch**. Itens anteriores a branch: so os do anexo (iguais a rodada 2) e O5 (500 na conta de hospede duplicada).

## Itens da rodada 2: situacao

| # | Item da rodada 2 | Rodada 3 |
|---|---|---|
| N1 | `button.day:disabled` 2,06 claro / 2,87 escuro | **corrigido para o dia indisponivel** (3,46 / 5,06). O dia reservado novo reprova no claro (N1b) |
| O1 | texto prometia reserva em pacote sem preco | **corrigido**: Quarto Duplo (sem estimativa) mantem "a equipe confirma a data e o valor", envia como pendente, sem sinal nem reserva de datas |
| O2 | resumo firme "por R$ 1.600" errado para quem ja usou a oferta | **corrigido**: resumo traz "sujeito a uso por pessoa; confirmado na proxima tela" e a tela de sucesso mostra o preco cheio real (R$ 2.000, sinal R$ 1.000) para o contato que ja usou |
| O3 | cache de 60 s do `/site` | sem mudanca; sem efeito nas medidas |
| Rodada 2 item 6 (calendario aberto, pares a 0-4 px e quebra) | falsos positivos conhecidos; calendario fechado em 1a agora e medido com "Pronto" clicado: 0 pares e 0 quebras |

## Ambiente

- Worktree `reservada-wt/pacote-c`, branch `feat/pacote-c`, HEAD 364c0df (arvore limpa, so os relatorios/capturas da revisao nao rastreados). Build do painel e do site refeito do HEAD (`bun run build`); migrations aplicadas em `reservada_pacote_c_review` (porta 5442; "migrations applied"). `reservada_test_pacote_c` e a porta 4100 nao foram tocados.
- API do worktree na 4210 (painel `/painel`, site `/`); **encerrada no fim**.
- Dados criados so no banco de revisao. Antes da rodada limpei por SQL (so no banco de revisao) as reservas `Revisor%` das rodadas anteriores e as que esta rodada foi criando, para liberar contatos (limite de 2 pre-reservas ativas por contato) e datas. Nenhuma outra reserva (Joana, conflito de janeiro, holds antigos) foi apagada. O limitador de pedidos da API (5 POST publicos por janela de ~10 min, em memoria) obrigou a reiniciar a API de revisao entre lotes; por isso nao ha 429 nos resultados finais.
- Pre-reserva paga terminou LIGADA, sinal 50 %, como estava.
- Playwright headless (Chromium), 1366x900, 1150x860, 768x1024 e 375x812, medicao por JS (mesmos seletores e limiares das rodadas 1 e 2). Scripts em `/tmp/claude-1000/r3work/` (fora do repositorio): copia dos da rodada 2 mais `cal.mjs` (dias do calendario, com o pior caso sobre as listras), `focus.mjs` (textos, botao ocupado, preco cheio), `controls.mjs` (controles desabilitados), `conv.mjs` (Conversas).

## Metodo e limiares

Igual ao da rodada 2. Acrescentado nesta rodada:

- **Dias do calendario** (`cal.mjs`): para disponivel, desabilitado e reservado, contraste do digito contra o fundo; no reservado, o pior caso entre o fundo liso e as listras (`repeating-linear-gradient`, que a medida padrao ignora), contraste do anel (informativo, WCAG exime componente desabilitado) e assinatura de estilo (cor, fundo, anel, risco, opacidade) para provar que os tres estados sao distintos.
- **Texto do dialogo por pacote** (`focus.mjs`): `.portal-note`, `.package-summary` e `.booking-hint` lidos do DOM; envio real em pacote precificado (Suite 101, oferta automatica "Oferta vinte"), de novo com o mesmo contato (oferta ja usada) e em pacote sem estimativa (Quarto Duplo).
- **Botao ocupado x desabilitado**: o POST e retardado por `page.route` (2,5 s), o mouse sai de cima do botao (para o `:hover` nao confundir) e se le o estilo computado: `aria-busy`, cor de fundo, opacidade, cursor; comparado com o primario habilitado e com um botao desabilitado real ("Aplicar" do cupom vazio).
- **Controles com tokens de desabilitado**: contraste do texto (filhos `small`/`strong` incluidos, porque `.range-tab` e `.method-option` pintam o texto nos filhos) contra o fundo efetivo; assinatura diferente do habilitado; opacidade 1. So o `range-tab` desabilitado aparece na interface real dos dados de revisao (calendario de "Reserva do espaco", aba "ATE"). Os demais nao aparecem: 6 produtos (sem paginacao), 5 novidades (sem paginacao), sem faixa de som ambiente configurada, sem horario de mesa desabilitado, e `.method-option` **nao tem marcacao em nenhum arquivo do repositorio** (so existe o CSS). Para esses, o estado foi montado num trecho injetado dentro de `.showcase` com as classes de producao (`#r3-harness`; capturas `14-site-controles-desabilitados-harness-*`). Dado "sintetico" e dito como tal em cada linha.
- **Conversas** (`conv.mjs`): 1366x768, 1366x820, 1280x720, 1150x800, 1366x900 e 375x812; altura do rodape, `padding-bottom`, rodape visivel e rente ao fim da janela, rolagem da pagina, altura do painel (`.reservada-conversations`) e prova contrafactual (o mesmo painel com o `padding-bottom` de 24 px do rodape comum).

Falsos positivos conhecidos (conferidos nas capturas, nao contados): `range-tab` "ENTRADA/SAIDA" com h=62-64 (rotulo e data empilhados por desenho); "Limpar"/"Pronto" colados no campo de acompanhante (barra de acoes fixa no fim da folha, conteudo rola por baixo); Conversas em 375: rodape logo acima da barra de abas fixa.

# Tabelas completas por tela (medida por JS; medida x largura)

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
| chosen check-in applied | PASS (seg, 3 mai → qua, 5 mai · 2 noites) | PASS (sáb, 19 jun → seg, 21 jun · 2 noites) | PASS (sáb, 26 jun → seg, 28 jun · 2 noites) | PASS (sáb, 3 jul → seg, 5 jul · 2 noites) |
| summary shows "de X a Y" (automatic offer) | PASS (Valor: de R$ 2.000 a R$ 1.600 (oferta Oferta vinte, sujeito ) | PASS (Valor: de R$ 2.000 a R$ 1.600 (oferta Oferta vinte, sujeito ) | PASS (Valor: de R$ 2.000 a R$ 1.600 (oferta Oferta vinte, sujeito ) | PASS (Valor: de R$ 2.000 a R$ 1.600 (oferta Oferta vinte, sujeito ) |
| summary carries per-person caveat "sujeito a uso por pessoa" + deposit + hold wording | PASS (Valor: de R$ 2.000 a R$ 1.600 (oferta Oferta vinte, sujeito ) | PASS (Valor: de R$ 2.000 a R$ 1.600 (oferta Oferta vinte, sujeito ) | PASS (Valor: de R$ 2.000 a R$ 1.600 (oferta Oferta vinte, sujeito ) | PASS (Valor: de R$ 2.000 a R$ 1.600 (oferta Oferta vinte, sujeito ) |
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
| success screen shows code + hold deadline + deposit | PASS (Reservar Recebemos seu pedido Código RES-D8QFT Datas reserva) | PASS (Reservar Recebemos seu pedido Código RES-3656B Datas reserva) | PASS (Reservar Recebemos seu pedido Código RES-MMS8W Datas reserva) | PASS (Reservar Recebemos seu pedido Código RES-YEV8Z Datas reserva) |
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

## 12 Site: pre-reserva paga LIGADA, pacote precificado (copy, botao ocupado, preco cheio)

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
| dates picked (priced pkg) | PASS (true) | PASS (true) | PASS (true) | PASS (true) |
| intro: held-dates copy | PASS (É um pedido de pré-reserva: com o valor definido, as datas f) | PASS (É um pedido de pré-reserva: com o valor definido, as datas f) | PASS (É um pedido de pré-reserva: com o valor definido, as datas f) | PASS (É um pedido de pré-reserva: com o valor definido, as datas f) |
| summary: per-person caveat + deposit + hold wording | PASS (Valor: de R$ 2.000 a R$ 1.600 (oferta Oferta vinte, sujeito ) | PASS (Valor: de R$ 2.000 a R$ 1.600 (oferta Oferta vinte, sujeito ) | PASS (Valor: de R$ 2.000 a R$ 1.600 (oferta Oferta vinte, sujeito ) | PASS (Valor: de R$ 2.000 a R$ 1.600 (oferta Oferta vinte, sujeito ) |
| no stale "a equipe confirma o valor" in intro/summary | PASS (É um pedido de pré-reserva: com o valor definido, as datas f) | PASS (É um pedido de pré-reserva: com o valor definido, as datas f) | PASS (É um pedido de pré-reserva: com o valor definido, as datas f) | PASS (É um pedido de pré-reserva: com o valor definido, as datas f) |
| optional-items hint (hold wording) | PASS (Preencha agora ou deixe para depois: dá para completar em Mi) | PASS (Preencha agora ou deixe para depois: dá para completar em Mi) | PASS (Preencha agora ou deixe para depois: dá para completar em Mi) | PASS (Preencha agora ou deixe para depois: dá para completar em Mi) |
| submit button while sending: aria-busy=true and keeps brand bg (== enabled) | PASS ({"busy":"true","bg":"rgb(20, 100, 102)","enabledBg":"rgb(20,) | PASS ({"busy":"true","bg":"rgb(20, 100, 102)","enabledBg":"rgb(20,) | PASS ({"busy":"true","bg":"rgb(20, 100, 102)","enabledBg":"rgb(20,) | PASS ({"busy":"true","bg":"rgb(20, 100, 102)","enabledBg":"rgb(20,) |
| disabled button (Aplicar, empty coupon) is gray, distinct from busy | PASS ({"bg":"rgba(0, 0, 0, 0)","border":"color(srgb 0.721176 0.756) | PASS ({"bg":"rgba(0, 0, 0, 0)","border":"color(srgb 0.721176 0.756) | PASS ({"bg":"rgba(0, 0, 0, 0)","border":"color(srgb 0.721176 0.756) | PASS ({"bg":"rgba(0, 0, 0, 0)","border":"color(srgb 0.721176 0.756) |
| busy vs enabled opacity (0.8 allowed) | PASS (0.8 vs 1) | PASS (0.8 vs 1) | PASS (0.8 vs 1) | PASS (0.8 vs 1) |
| first submit (fresh contact, offer applies): status + hold | PASS (201 total=160000 deposit=80000) | PASS (201 total=160000 deposit=80000) | PASS (201 total=160000 deposit=80000) | PASS (201 total=160000 deposit=80000) |
| success screen #1 shows discounted total R$ 1.600 and sinal R$ 800 | PASS (Reservar Recebemos seu pedido Código RES-C8JYS Datas reserva) | PASS (Reservar Recebemos seu pedido Código RES-U9Y99 Datas reserva) | PASS (Reservar Recebemos seu pedido Código RES-ZZRT9 Datas reserva) | PASS (Reservar Recebemos seu pedido Código RES-R8FE5 Datas reserva) |
| dialog before 2nd submit still shows the generic caveat (no oracle for known contact) | PASS (Valor: de R$ 2.000 a R$ 1.600 (oferta Oferta vinte, sujeito ) | PASS (Valor: de R$ 2.000 a R$ 1.600 (oferta Oferta vinte, sujeito ) | PASS (Valor: de R$ 2.000 a R$ 1.600 (oferta Oferta vinte, sujeito ) | PASS (Valor: de R$ 2.000 a R$ 1.600 (oferta Oferta vinte, sujeito ) |
| second submit (same contact, offer already used): status + hold | PASS (201 total=200000 deposit=100000) | PASS (201 total=200000 deposit=100000) | PASS (201 total=200000 deposit=100000) | PASS (201 total=200000 deposit=100000) |
| success screen #2 shows the real full price R$ 2.000 / sinal R$ 1.000 (no 1.600) | PASS (Reservar Recebemos seu pedido Código RES-RUVQS Datas reserva) | PASS (Reservar Recebemos seu pedido Código RES-KADUK Datas reserva) | PASS (Reservar Recebemos seu pedido Código RES-VGC8E Datas reserva) | PASS (Reservar Recebemos seu pedido Código RES-9NW4S Datas reserva) |
| [sucesso #2] interactive pairs overlap or gap < 4px | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [sucesso #2] text wrapping inside buttons/suffixes | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [sucesso #2] fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [sucesso #2] modal scrollWidth <= clientWidth | PASS (560/560) | PASS (560/560) | PASS (560/560) | PASS (375/375) |
| [sucesso #2] disabled-state contrast >= 3:1 | PASS (none present) | PASS (none present) | PASS (none present) | PASS (none present) |
| [sucesso #2] text contrast AA (4.5 / 3 large) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) |
| [sucesso #2] native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [sucesso #2] leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [sucesso #2] English words in pt-BR text | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [sucesso #2] modal centered (desktop/tablet) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | n/a |
| touch targets >= 44px (375) | n/a | n/a | n/a | PASS (0) |
| modal is full-screen sheet (375) | n/a | n/a | n/a | PASS (375x812 of 375x812) |
| [sucesso #2] touch targets >= 44px (375) | n/a | n/a | n/a | PASS (0) |
| [sucesso #2] modal is full-screen sheet (375) | n/a | n/a | n/a | PASS (375x812 of 375x812) |

Resultado: **APPROVED**

## 13 Site: pre-reserva paga LIGADA, pacote sem estimativa de preco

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
| dates picked (no-estimate pkg) | PASS (true) | PASS (true) | PASS (true) | PASS (true) |
| intro keeps old copy "a equipe confirma ..." and no hold promise | PASS (É um pedido de pré-reserva: a equipe confirma a data e o val) | PASS (É um pedido de pré-reserva: a equipe confirma a data e o val) | PASS (É um pedido de pré-reserva: a equipe confirma a data e o val) | PASS (É um pedido de pré-reserva: a equipe confirma a data e o val) |
| optional-items hint is the old wording (no hold promise) | PASS (Preencha agora ou deixe para depois: dá para completar em Mi) | PASS (Preencha agora ou deixe para depois: dá para completar em Mi) | PASS (Preencha agora ou deixe para depois: dá para completar em Mi) | PASS (Preencha agora ou deixe para depois: dá para completar em Mi) |
| submit (no-estimate pkg): 201 and pending (no hold) | PASS (201 status=pending hold=null) | PASS (201 status=pending hold=null) | PASS (201 status=pending hold=null) | PASS (201 status=pending hold=null) |
| success screen: "a equipe confirma" and no deposit/hold promise | PASS (Reservar Recebemos seu pedido Código RES-VNDKX Pré-reserva d) | PASS (Reservar Recebemos seu pedido Código RES-CNGJ9 Pré-reserva d) | PASS (Reservar Recebemos seu pedido Código RES-JCXUZ Pré-reserva d) | PASS (Reservar Recebemos seu pedido Código RES-RSETF Pré-reserva d) |
| [sucesso] interactive pairs overlap or gap < 4px | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [sucesso] text wrapping inside buttons/suffixes | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [sucesso] fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [sucesso] modal scrollWidth <= clientWidth | PASS (560/560) | PASS (560/560) | PASS (560/560) | PASS (375/375) |
| [sucesso] disabled-state contrast >= 3:1 | PASS (none present) | PASS (none present) | PASS (none present) | PASS (none present) |
| [sucesso] text contrast AA (4.5 / 3 large) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) |
| [sucesso] native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [sucesso] leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [sucesso] English words in pt-BR text | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [sucesso] modal centered (desktop/tablet) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | n/a |
| touch targets >= 44px (375) | n/a | n/a | n/a | PASS (0) |
| modal is full-screen sheet (375) | n/a | n/a | n/a | PASS (375x812 of 375x812) |
| [sucesso] touch targets >= 44px (375) | n/a | n/a | n/a | PASS (0) |
| [sucesso] modal is full-screen sheet (375) | n/a | n/a | n/a | PASS (375x812 of 375x812) |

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
| check-in click applied, check-out click applied | PASS (true/true / after start: ter, 5 out → saída) | PASS (true/true / after start: qui, 14 out → saída) | PASS (true/true / after start: sáb, 23 out → saída) | PASS (true/true / after start: seg, 1 nov → saída) |
| check-out stays after pick (no fixed nights): range with 3 noites | PASS (ter, 5 out → sex, 8 out · 3 noites // +1.5s: ter, 5 out → se) | PASS (qui, 14 out → dom, 17 out · 3 noites // +1.5s: qui, 14 out →) | PASS (sáb, 23 out → ter, 26 out · 3 noites // +1.5s: sáb, 23 out →) | PASS (seg, 1 nov → qui, 4 nov · 3 noites // +1.5s: seg, 1 nov → qu) |
| "Enviar pedido" enabled with check-out picked | PASS (true) | PASS (true) | PASS (true) | PASS (true) |
| copy ON: intro says dates are held until payment deadline | PASS (É um pedido de pré-reserva: com o valor definido, as datas f) | PASS (É um pedido de pré-reserva: com o valor definido, as datas f) | PASS (É um pedido de pré-reserva: com o valor definido, as datas f) | PASS (É um pedido de pré-reserva: com o valor definido, as datas f) |
| copy ON: no "a equipe confirma o valor / nada é cobrado agora / Nenhum pagamento é feito aqui" | PASS (false) | PASS (false) | PASS (false) | PASS (false) |
| [calendário aberto] interactive pairs overlap or gap < 4px | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [calendário aberto] text wrapping inside buttons/suffixes | **FAIL** (2) | **FAIL** (2) | **FAIL** (2) | **FAIL** (2) |
| [calendário aberto] fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [calendário aberto] modal scrollWidth <= clientWidth | PASS (560/560) | PASS (560/560) | PASS (560/560) | PASS (375/375) |
| [calendário aberto] disabled-state contrast >= 3:1 | PASS (3.46) | PASS (3.46) | PASS (3.46) | PASS (3.46) |
| [calendário aberto] text contrast AA (4.5 / 3 large) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) |
| [calendário aberto] native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [calendário aberto] leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [calendário aberto] English words in pt-BR text | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [calendário aberto] modal centered (desktop/tablet) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | n/a |
| submit (ON) with picked check-out | PASS (201 {"data":{"code":"RES-B2ZY9","status":"awaiting_payment",) | n/a | n/a | n/a |
| touch targets >= 44px (375) | n/a | n/a | n/a | PASS (0) |
| modal is full-screen sheet (375) | n/a | n/a | n/a | PASS (375x812 of 375x812) |
| [calendário aberto] touch targets >= 44px (375) | n/a | n/a | n/a | PASS (0) |
| [calendário aberto] modal is full-screen sheet (375) | n/a | n/a | n/a | PASS (375x812 of 375x812) |

Resultado: **FAILED** (1 item(ns) reprovado(s))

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
| check-in click applied, check-out click applied | PASS (true/true / after start: sáb, 4 dez → saída) | PASS (true/true / after start: seg, 13 dez → saída) | PASS (true/true / after start: qua, 22 dez → saída) | PASS (true/true / after start: sex, 31 dez → saída) |
| check-out stays after pick (no fixed nights): range with 3 noites | PASS (sáb, 4 dez → ter, 7 dez · 3 noites // +1.5s: sáb, 4 dez → te) | PASS (seg, 13 dez → qui, 16 dez · 3 noites // +1.5s: seg, 13 dez →) | PASS (qua, 22 dez → sáb, 25 dez · 3 noites // +1.5s: qua, 22 dez →) | PASS (sex, 31 dez → seg, 3 jan · 3 noites // +1.5s: sex, 31 dez → ) |
| "Enviar pedido" enabled with check-out picked | PASS (true) | PASS (true) | PASS (true) | PASS (true) |
| copy OFF: intro keeps "a equipe confirma a data e o valor ... Nenhum pagamento é feito aqui" | PASS (É um pedido de pré-reserva: a equipe confirma a data e o val) | PASS (É um pedido de pré-reserva: a equipe confirma a data e o val) | PASS (É um pedido de pré-reserva: a equipe confirma a data e o val) | PASS (É um pedido de pré-reserva: a equipe confirma a data e o val) |
| copy OFF: no deposit/hold promise ("Sinal de R$", "reservadas para você") | PASS (false) | PASS (false) | PASS (false) | PASS (false) |
| [calendário aberto] interactive pairs overlap or gap < 4px | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [calendário aberto] text wrapping inside buttons/suffixes | **FAIL** (2) | **FAIL** (2) | **FAIL** (2) | **FAIL** (2) |
| [calendário aberto] fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [calendário aberto] modal scrollWidth <= clientWidth | PASS (560/560) | PASS (560/560) | PASS (560/560) | PASS (375/375) |
| [calendário aberto] disabled-state contrast >= 3:1 | PASS (3.46) | PASS (3.46) | PASS (3.46) | PASS (3.46) |
| [calendário aberto] text contrast AA (4.5 / 3 large) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) |
| [calendário aberto] native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [calendário aberto] leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [calendário aberto] English words in pt-BR text | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [calendário aberto] modal centered (desktop/tablet) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | n/a |
| submit (OFF) with picked check-out | PASS (201 {"data":{"code":"RES-PZ88C","status":"pending","hold":nu) | n/a | n/a | n/a |
| touch targets >= 44px (375) | n/a | n/a | n/a | PASS (0) |
| modal is full-screen sheet (375) | n/a | n/a | n/a | PASS (375x812 of 375x812) |
| [calendário aberto] touch targets >= 44px (375) | n/a | n/a | n/a | PASS (0) |
| [calendário aberto] modal is full-screen sheet (375) | n/a | n/a | n/a | PASS (375x812 of 375x812) |

Resultado: **FAILED** (1 item(ns) reprovado(s))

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
| interactive pairs overlap or gap < 4px | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| text wrapping inside buttons/suffixes | **FAIL** (2) | **FAIL** (2) | **FAIL** (2) | **FAIL** (2) |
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

Resultado: **FAILED** (1 item(ns) reprovado(s))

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

## 14 Site: controles com tokens de desabilitado (claro)

| Medida | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|
| range-tab (real, disabled "ATE"): text >= 3:1 on its background | **FAIL** ({"kids":["small:2.76","strong:2.76"],"fg":11.23}) | **FAIL** ({"kids":["small:2.76","strong:2.76"],"fg":11.23}) | **FAIL** ({"kids":["small:2.76","strong:2.76"],"fg":11.23}) | **FAIL** ({"kids":["small:2.76","strong:2.76"],"fg":11.23}) |
| range-tab disabled differs from enabled (colors/background) | PASS (rgb(18, 48, 47)/color(srgb 0.888471 0.902588 0.902118)/color) | PASS (rgb(18, 48, 47)/color(srgb 0.888471 0.902588 0.902118)/color) | PASS (rgb(18, 48, 47)/color(srgb 0.888471 0.902588 0.902118)/color) | PASS (rgb(18, 48, 47)/color(srgb 0.888471 0.902588 0.902118)/color) |
| range-tab disabled keeps opacity 1 (no opacity fade) | PASS (1) | PASS (1) | PASS (1) | PASS (1) |
| quick-pick (harness, disabled): text >= 3:1 | PASS (fg 2.76 kids strong:7.96) | PASS (fg 2.76 kids strong:7.96) | PASS (fg 2.76 kids strong:7.96) | PASS (fg 2.76 kids strong:7.96) |
| quick-pick disabled differs from enabled | PASS (sig differs) | PASS (sig differs) | PASS (sig differs) | PASS (sig differs) |
| quick-pick disabled: opacity 1 (no fade) | PASS (1) | PASS (1) | PASS (1) | PASS (1) |
| page-button (produtos) (harness, disabled): text >= 3:1 | **FAIL** (fg 2.76) | **FAIL** (fg 2.76) | **FAIL** (fg 2.76) | **FAIL** (fg 2.76) |
| page-button (produtos) disabled differs from enabled | PASS (sig differs) | PASS (sig differs) | PASS (sig differs) | PASS (sig differs) |
| page-button (produtos) disabled: opacity 1 (no fade) | PASS (1) | PASS (1) | PASS (1) | PASS (1) |
| filter-pill (day-chips) (harness, disabled): text >= 3:1 | **FAIL** (fg 2.76) | **FAIL** (fg 2.76) | **FAIL** (fg 2.76) | **FAIL** (fg 2.76) |
| filter-pill (day-chips) disabled differs from enabled | PASS (sig differs) | PASS (sig differs) | PASS (sig differs) | PASS (sig differs) |
| filter-pill (day-chips) disabled: opacity 1 (no fade) | PASS (1) | PASS (1) | PASS (1) | PASS (1) |
| method-option (harness, disabled): text >= 3:1 | **FAIL** (fg 2.76 kids small:2.76) | **FAIL** (fg 2.76 kids small:2.76) | **FAIL** (fg 2.76 kids small:2.76) | **FAIL** (fg 2.76 kids small:2.76) |
| method-option disabled differs from enabled | PASS (sig differs) | PASS (sig differs) | PASS (sig differs) | PASS (sig differs) |
| method-option disabled: opacity 1 (no fade) | PASS (1) | PASS (1) | PASS (1) | PASS (1) |
| ambient-sound button (harness, disabled): text >= 3:1 | **FAIL** (fg 2.76) | **FAIL** (fg 2.76) | **FAIL** (fg 2.76) | **FAIL** (fg 2.76) |
| ambient-sound button disabled differs from enabled | PASS (sig differs) | PASS (sig differs) | PASS (sig differs) | PASS (sig differs) |
| ambient-sound button disabled: opacity 1 (no fade) | PASS (1) | PASS (1) | PASS (1) | PASS (1) |
| page-button (novidades, .is-disabled): text >= 3:1 | **FAIL** (fg 2.76) | **FAIL** (fg 2.76) | **FAIL** (fg 2.76) | **FAIL** (fg 2.76) |
| real UI reachable: restaurant table dialog has disabled day-chips | PASS ({"hasDialog":true,"chips":0,"disabledChips":0}) | PASS ({"hasDialog":true,"chips":0,"disabledChips":0}) | PASS ({"hasDialog":true,"chips":0,"disabledChips":0}) | PASS ({"hasDialog":true,"chips":0,"disabledChips":0}) |

Resultado: **FAILED** (6 item(ns) reprovado(s))

## 14 Site: controles com tokens de desabilitado (escuro)

| Medida | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|
| range-tab (real, disabled "ATE"): text >= 3:1 on its background | PASS ({"kids":["small:3.64","strong:3.64"],"fg":9.73}) | PASS ({"kids":["small:3.64","strong:3.64"],"fg":9.73}) | PASS ({"kids":["small:3.64","strong:3.64"],"fg":9.73}) | PASS ({"kids":["small:3.64","strong:3.64"],"fg":9.73}) |
| range-tab disabled differs from enabled (colors/background) | PASS (rgb(232, 236, 246)/color(srgb 0.185098 0.224941 0.315922)/co) | PASS (rgb(232, 236, 246)/color(srgb 0.185098 0.224941 0.315922)/co) | PASS (rgb(232, 236, 246)/color(srgb 0.185098 0.224941 0.315922)/co) | PASS (rgb(232, 236, 246)/color(srgb 0.185098 0.224941 0.315922)/co) |
| range-tab disabled keeps opacity 1 (no opacity fade) | PASS (1) | PASS (1) | PASS (1) | PASS (1) |
| quick-pick (harness, disabled): text >= 3:1 | PASS (fg 3.64 kids strong:7.84) | PASS (fg 3.64 kids strong:7.84) | PASS (fg 3.64 kids strong:7.84) | PASS (fg 3.64 kids strong:7.84) |
| quick-pick disabled differs from enabled | PASS (sig differs) | PASS (sig differs) | PASS (sig differs) | PASS (sig differs) |
| quick-pick disabled: opacity 1 (no fade) | PASS (1) | PASS (1) | PASS (1) | PASS (1) |
| page-button (produtos) (harness, disabled): text >= 3:1 | PASS (fg 3.64) | PASS (fg 3.64) | PASS (fg 3.64) | PASS (fg 3.64) |
| page-button (produtos) disabled differs from enabled | PASS (sig differs) | PASS (sig differs) | PASS (sig differs) | PASS (sig differs) |
| page-button (produtos) disabled: opacity 1 (no fade) | PASS (1) | PASS (1) | PASS (1) | PASS (1) |
| filter-pill (day-chips) (harness, disabled): text >= 3:1 | PASS (fg 3.64) | PASS (fg 3.64) | PASS (fg 3.64) | PASS (fg 3.64) |
| filter-pill (day-chips) disabled differs from enabled | PASS (sig differs) | PASS (sig differs) | PASS (sig differs) | PASS (sig differs) |
| filter-pill (day-chips) disabled: opacity 1 (no fade) | PASS (1) | PASS (1) | PASS (1) | PASS (1) |
| method-option (harness, disabled): text >= 3:1 | PASS (fg 3.64 kids small:3.64) | PASS (fg 3.64 kids small:3.64) | PASS (fg 3.64 kids small:3.64) | PASS (fg 3.64 kids small:3.64) |
| method-option disabled differs from enabled | PASS (sig differs) | PASS (sig differs) | PASS (sig differs) | PASS (sig differs) |
| method-option disabled: opacity 1 (no fade) | PASS (1) | PASS (1) | PASS (1) | PASS (1) |
| ambient-sound button (harness, disabled): text >= 3:1 | PASS (fg 3.64) | PASS (fg 3.64) | PASS (fg 3.64) | PASS (fg 3.64) |
| ambient-sound button disabled differs from enabled | PASS (sig differs) | PASS (sig differs) | PASS (sig differs) | PASS (sig differs) |
| ambient-sound button disabled: opacity 1 (no fade) | PASS (1) | PASS (1) | PASS (1) | PASS (1) |
| page-button (novidades, .is-disabled): text >= 3:1 | PASS (fg 3.64) | PASS (fg 3.64) | PASS (fg 3.64) | PASS (fg 3.64) |
| real UI reachable: restaurant table dialog has disabled day-chips | PASS ({"hasDialog":true,"chips":0,"disabledChips":0}) | PASS ({"hasDialog":true,"chips":0,"disabledChips":0}) | PASS ({"hasDialog":true,"chips":0,"disabledChips":0}) | PASS ({"hasDialog":true,"chips":0,"disabledChips":0}) |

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
| hold line shows deadline ("datas reservadas até dd/mm/aaaa, hh:mm") | PASS (datas reservadas até 04/12/2026, 01:11) | PASS (datas reservadas até 04/12/2026, 01:11) | PASS (datas reservadas até 04/12/2026, 01:11) | PASS (datas reservadas até 04/12/2026, 01:11) |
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

## E2E Painel: conversao em pre-reserva (feedback, recarga, erro)

| Medida | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|
| E2E pending request: confirm shows visible feedback | PASS ((11) 99981-0007 Hospedagem 20/11/2028 → 22/11/2028 2 Site Ag) | n/a | n/a | n/a |
| E2E pending request after reload: status Aguardando pagamento + hold line with deadline | PASS (Aguardando pagamento / datas reservadas até 04/12/2026, 01:2) | n/a | n/a | n/a |
| E2E quote request: confirm shows visible feedback | PASS ((11) 99982-0007 Hospedagem 27/11/2028 → 29/11/2028 2 Site Ag) | n/a | n/a | n/a |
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

## 15 Painel: Conversas 1366x768

| Medida | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|
| page scrollWidth <= clientWidth | PASS (1366/1366) | n/a | n/a | n/a |
| fields/buttons scrollWidth <= clientWidth | PASS (0) | n/a | n/a | n/a |
| text contrast AA (4.5 / 3 large) | **FAIL** (min 2.91) | n/a | n/a | n/a |
| footer flush at end of page/scroll area | PASS (footerBottom=764 expected=768) | n/a | n/a | n/a |
| is conversations view | PASS (true) | n/a | n/a | n/a |
| no page scroll (doc/view-area) | PASS (0/0) | n/a | n/a | n/a |
| footer fully visible, flush with viewport bottom | PASS (bottom=764 vh=768) | n/a | n/a | n/a |
| workspace (pane) height not reduced vs 24px footer padding | PASS (652 vs 632) | n/a | n/a | n/a |

Resultado: **FAILED** (1 item(ns) reprovado(s))

## 15 Painel: Conversas 1366x820

| Medida | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|
| page scrollWidth <= clientWidth | PASS (1366/1366) | n/a | n/a | n/a |
| fields/buttons scrollWidth <= clientWidth | PASS (0) | n/a | n/a | n/a |
| text contrast AA (4.5 / 3 large) | **FAIL** (min 2.91) | n/a | n/a | n/a |
| footer flush at end of page/scroll area | PASS (footerBottom=816 expected=820) | n/a | n/a | n/a |
| is conversations view | PASS (true) | n/a | n/a | n/a |
| no page scroll (doc/view-area) | PASS (0/0) | n/a | n/a | n/a |
| footer fully visible, flush with viewport bottom | PASS (bottom=816 vh=820) | n/a | n/a | n/a |
| workspace (pane) height not reduced vs 24px footer padding | PASS (704 vs 684) | n/a | n/a | n/a |

Resultado: **FAILED** (1 item(ns) reprovado(s))

## 15 Painel: Conversas 1280x720

| Medida | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|

Resultado: **APPROVED**

## 15 Painel: Conversas 1150x800

| Medida | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|
| page scrollWidth <= clientWidth | n/a | PASS (1150/1150) | n/a | n/a |
| fields/buttons scrollWidth <= clientWidth | n/a | PASS (0) | n/a | n/a |
| text contrast AA (4.5 / 3 large) | n/a | **FAIL** (min 2.91) | n/a | n/a |
| footer flush at end of page/scroll area | n/a | PASS (footerBottom=796 expected=800) | n/a | n/a |
| is conversations view | n/a | PASS (true) | n/a | n/a |
| no page scroll (doc/view-area) | n/a | PASS (0/0) | n/a | n/a |
| footer fully visible, flush with viewport bottom | n/a | PASS (bottom=796 vh=800) | n/a | n/a |
| workspace (pane) height not reduced vs 24px footer padding | n/a | PASS (684 vs 664) | n/a | n/a |

Resultado: **FAILED** (1 item(ns) reprovado(s))

## 15 Painel: Conversas 1366x900

| Medida | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|
| page scrollWidth <= clientWidth | PASS (1366/1366) | n/a | n/a | n/a |
| fields/buttons scrollWidth <= clientWidth | PASS (0) | n/a | n/a | n/a |
| text contrast AA (4.5 / 3 large) | **FAIL** (min 2.91) | n/a | n/a | n/a |
| footer flush at end of page/scroll area | PASS (footerBottom=900 expected=900) | n/a | n/a | n/a |
| is conversations view | PASS (true) | n/a | n/a | n/a |
| no page scroll (doc/view-area) | PASS (0/0) | n/a | n/a | n/a |
| footer fully visible, flush with viewport bottom | PASS (bottom=900 vh=900) | n/a | n/a | n/a |
| workspace (pane) height not reduced vs 24px footer padding | PASS (706 vs 706) | n/a | n/a | n/a |

Resultado: **FAILED** (1 item(ns) reprovado(s))

## 15 Painel: Conversas 375x812

| Medida | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|
| page scrollWidth <= clientWidth | n/a | n/a | n/a | PASS (375/375) |
| fields/buttons scrollWidth <= clientWidth | n/a | n/a | n/a | PASS (0) |
| text contrast AA (4.5 / 3 large) | n/a | n/a | n/a | **FAIL** (min 2.91) |
| footer flush at end of page/scroll area | n/a | n/a | n/a | **FAIL** (footerBottom=744 expected=812) |
| is conversations view | n/a | n/a | n/a | PASS (true) |
| no page scroll (doc/view-area) | n/a | n/a | n/a | PASS (0/0) |
| footer fully visible, flush with viewport bottom | n/a | n/a | n/a | **FAIL** (bottom=744 vh=812) |
| workspace (pane) height not reduced vs 24px footer padding | n/a | n/a | n/a | PASS (614 vs 594) |

Resultado: **FAILED** (3 item(ns) reprovado(s))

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

## 7a Site: dias do calendario (claro e escuro, 4 larguras), medida de `cal.mjs`

Mesmos numeros em 1366, 1150, 768 e 375 (calendario do dialogo da Suite 101, mes atual e mes com reservas; o mes de dezembro ja traz dias reservados por pre-reservas de revisao).

| Estado | Claro | Escuro | Limiar |
|---|---|---|---|
| Disponivel (digito) | 14,10 | 13,53 | AA |
| `button.day:disabled` (digito, risco) | **3,46 PASS** | **5,06 PASS** | 3:1 |
| `button.day.is-held` (digito sobre fundo liso) | 3,46 | 5,06 | 3:1 |
| `button.day.is-held` (digito sobre a listra `--disabled-bg`, pior caso) | **2,76 FAIL** | 3,64 PASS | 3:1 |
| Anel do reservado contra a superficie (informativo) | 1,84 | 2,46 | exime desabilitado |

Distincao (assinatura de estilo): disponivel = tinta cheia, sem risco nem anel; indisponivel = digito cinza **riscado**, sem anel; reservado = digito cinza **sem risco**, anel e listras diagonais. Os tres sao distintos entre si em claro e escuro (capturas `10-site-calendario-*`, `10-dia-reservado-*`). A medida padrao (`measure`) ignora o reservado porque o fundo e `repeating-linear-gradient`; so o pior caso medido por `cal.mjs` pega o 2,76.

Resultado: dia indisponivel **APPROVED**; dia reservado **FAILED no claro** (N1b).

## 12 / 13 Site: texto do dialogo com pre-reserva paga LIGADA (resumo das medidas e dos textos, 1366 como amostra; os 4 larguras passam)

| Verificacao | Resultado medido |
|---|---|
| Pacote precificado (Suite 101, oferta automatica): introducao | "E um pedido de pre-reserva: com o valor definido, as datas ficam reservadas para voce ate o prazo de pagamento do sinal. O status aparece na sua Area do hospede." |
| Pacote precificado: resumo com desconto | "Valor: de R$ 2.000 a R$ 1.600 (oferta Oferta vinte, sujeito a uso por pessoa; confirmado na proxima tela, apos o envio). Sinal de R$ 800 agora; as datas ficam reservadas ate o prazo de pagamento." (texto por pessoa presente, sinal presente) |
| Pacote precificado: dica dos opcionais | "Preencha agora ou deixe para depois: ..." / "O valor dos opcionais e confirmado pela equipe depois do pedido." (sem promessa que contradiga a reserva) |
| Pacote precificado: envio, contato novo | 201, `hold.totalCents` 160000, sinal 80000; sucesso diz "Datas reservadas para voce ate 04/12, ... Sinal de R$ 800,00 (valor total: R$ 1.600,00)" |
| Mesmo contato, outras datas (oferta ja usada) | 201, `hold.totalCents` **200000**, sinal 100000; sucesso diz "Sinal de R$ 1.000,00 (valor total: R$ 2.000,00)", **sem** R$ 1.600; o resumo antes do envio continua com o texto generico "sujeito a uso por pessoa" (nao revela se o contato ja usou) |
| Pacote sem estimativa (Quarto Duplo): introducao | "E um pedido de pre-reserva: a equipe confirma a data e o valor, e o status aparece na sua Area do hospede. Nenhum pagamento e feito aqui." (texto antigo, sem promessa de reserva nem sinal) |
| Pacote sem estimativa: envio | 201, `status: pending`, `hold: null`; sucesso: "Pre-reserva de Quarto Duplo enviada. A equipe confirma a data e o valor ... nenhum pagamento foi feito." |
| Botao de envio durante o POST (`aria-busy="true"`) | fundo **rgb(20, 100, 102)** igual ao primario habilitado, opacidade 0,8, cursor `progress`, `disabled` true |
| Botao desabilitado real ("Aplicar", cupom vazio) | fundo transparente, borda e texto cinza, opacidade 1, cursor `not-allowed`: distinto do ocupado |
| Todas as medidas padrao do dialogo (pares, quebra, overflow, contraste AA, nativos, rotulos tecnicos, centralizado / folha em tela cheia, alvos de 44 px em 375) | passam nas 4 larguras, nas telas de preenchimento e nas de sucesso |
| Dialogo com pre-reserva paga DESLIGADA (tela 6) | texto antigo ("Estimativa: de R$ 1.080 por R$ 864 ..., a equipe confirma o valor"), envio 201 `pending`, `hold: null` |


## 15 detalhe: Conversas por altura de janela

| Janela | Rodape (altura, `padding-bottom`) | Painel (px) | Painel com `padding-bottom` de 24 px (contrafactual) | Rolagem pagina / area | Rodape rente ao fim |
|---|---|---|---|---|---|
| 1366x768 | 23 px, 4 px | **652** | 632 | 0 / 0 | sim (764 de 768; margem de 4 px do proprio rodape) |
| 1366x820 | 23 px, 4 px | 704 | 684 | 0 / 0 | sim |
| 1280x720 | 23 px, 4 px | 604 | 584 | 0 / 0 | sim |
| 1150x800 | 23 px, 4 px | 684 | 664 | 0 / 0 | sim |
| 1366x900 (fora do modo compacto) | 52 px, 24 px | 706 | 706 | 0 / 0 | sim |
| 375x812 | 41 px, 4 px | 614 | 594 | 0 / 0 | acima da barra de abas fixa (falso positivo conhecido) |

O painel de conversas nao foi reduzido (ganha 20 px por altura <= 820) e a pagina nao rola. Texto do rodape 11,5 px, mas passa o contraste. A unica reprovacao medida em Conversas e o contraste das fichas `.cv-workspace-chip--*` e `.cv-workspace-header__waiting` (2,91 a 3,30), que existe tambem em 1366x900 e consta do anexo da rodada 2 (anterior a branch).

## Itens reprovados (seletor, valor medido, onde aparece)

| # | Tela | Medida | Larguras | Elemento e valor medido | Origem |
|---|---|---|---|---|---|
| N1b | 7 (dialogo de pre-reserva, calendario aberto, tema claro) | contraste do estado desabilitado >= 3:1 | 1366, 1150, 768, 375 | `button.day.is-held:disabled` (ex.: "sexta-feira, 18 de dezembro"): digito `--disabled-fg` sobre as listras `--disabled-bg` = **2,76** (3,46 sobre o fundo liso; escuro 3,64 PASS). Anel 1,84 (informativo) | **Da branch** (Rodada 9, N1: `.day.is-held:disabled` em `booking-fields.css` linha 58). Sugestao: no reservado usar `--disabled-solid-fg` (70 %) ou listra mais clara (`--disabled-bg` a 8 %) |
| N2 | 14 (controles desabilitados, tema claro) | contraste do texto desabilitado >= 3:1 | 1366, 1150, 768, 375 | **`.range-tab:disabled`** (real, aba "ATE" do calendario de "Reserva do espaco", `small` e `strong`): **2,76**. Mesmos 2,76 em `.page-button:disabled` (produtos), `.page-button.is-disabled` (novidades), `.day-chips .filter-pill:disabled`, `.method-option.is-disabled` (texto e `small`) e `.ambient-sound button:disabled`, medidos em trecho injetado (esses estados nao existem na interface real dos dados de revisao). Escuro: 3,64 em todos (PASS) | **Da branch** (Rodada 8: tokens `--disabled-*` em `base.css`). Causa unica: `--disabled-fg` (55 % da tinta) sobre `--disabled-bg` (12 % da tinta) = 2,76 no claro; o `.btn` passa porque usa `--disabled-solid-fg` (70 %). Correcao de uma linha nos tokens (fg 62-65 % ou bg 8 %) resolve N1b e N2 |

Passam nos mesmos controles: assinatura diferente da habilitada, opacidade 1 (sem esmaecer por `opacity`), cursor `not-allowed`; `.quick-pick:disabled` (texto do `strong` 7,96 claro / 7,84 escuro, o botao e distinguido por fundo e borda).

Nenhum outro item reprovado nas telas 1a, 1b, 2, 3a, 3b, 4, 5, 6 (fora o falso positivo), 8, 9, 12, 13, 15 (fora o anexo), nem nos fluxos de ponta a ponta.

## Observacoes de conteudo e comportamento (fora das medidas, para decisao)

- **O1r3, redacao "de R$ 2.000 a R$ 1.600" (site, branch).** Com a pre-reserva paga LIGADA o resumo usa "de X a Y"; em pt-BR "de 2.000 a 1.600" le-se como faixa de valores, nao como desconto. O modo DESLIGADO e o painel dizem "de X por Y". Sugestao: "de R$ 2.000 por R$ 1.600" nos dois.
- **O2r3, tela de sucesso sem explicar a perda da oferta.** Quem ja usou a oferta ve o dialogo prometendo "de 2.000 a 1.600 (sujeito a uso por pessoa)" e recebe "valor total R$ 2.000,00" sem frase dizendo que a oferta nao foi aplicada. Esta correto e sem oraculo, mas o hospede nao sabe por que. Considerar uma linha no sucesso quando `hold.totalCents` for maior que o prometido.
- **O3r3, pacote sem estimativa mostra "O desconto de inauguracao de 20% ja esta aplicado, sem cupom"** (Quarto Duplo, preco "fixo" sem valor), sem nenhum preco na tela. Nao reprova as medidas, mas promete um desconto sobre um valor que a pessoa nao ve.
- **O4r3, `.method-option` sem marcacao.** O CSS (`booking-checkout.css` linhas 81-82) trata `.method-option.is-disabled`, mas nenhum arquivo do site (nem pacote em `node_modules/@adatechnology`) usa a classe; CSS morto neste repositorio, ou o componente vive fora dele.
- **O5, 500 na conta de hospede duplicada (anterior a branch; `guests.service.ts` nao mudou na branch).** Reproduzido sem querer: `POST /v1/public/:slug/reservation-requests` com um e-mail que ja tem conta de hospede mas telefone e CPF diferentes responde `500 INTERNAL_ERROR` ("Erro interno. Tente de novo.") por violacao de `guest_accounts_tenant_email_unique` (23505), em vez de erro de validacao ou vinculo a conta existente. Pessoa real que reserva com o mesmo e-mail e outro telefone cai nisso. Nao entra no veredito das telas.
- Limitador de pedidos publicos: 5 POST por janela de ~10 min por IP (429 "Tente de novo em 8 min"); correto para producao, mas obriga a reiniciar a API de revisao entre lotes.
- Console: so 401 em `/guests/me` e `/auth` antes do login (esperado); sem outros erros.

## Anexo: achados incidentais na casca do painel (iguais aos da rodada 2, todos anteriores a branch)

Reconfirmados nas 9 telas do painel: pares a 2 px no menu lateral e na barra de abas (375), alvos < 44 px da barra superior em 375 (`a.user-name` 91x24, avatar 40x40, sair 36x36), contraste de paginacao (1,93) e fichas de Conversas (2,91 a 3,30), `span.sort-neutral` 2,08, "Anterior/Proxima" de Pacotes 2,11, chips de Campanhas (4,14) e checkboxes nativos de selecao nas listas. `.btn-small` com 44 px em 375 em Reservas, Clientes, Usuarios e Calendario, sem sobreposicao nem quebra. Rodape no fim da area rolavel em todas as telas e larguras (exceto o falso positivo de Conversas em 375).

## Capturas

`screen-review-r3/`: `01-` e `02-` (tela 1 e Minha conta), `03a-`, `03b-`, `04a-c`, `05-` (painel), `06-` e `07-` (dialogo e calendario aberto, LIGADA e DESLIGADA), `08-` (painel), `09-` (tema escuro), `10-site-calendario-*` e `10-dia-reservado-*` (dias do calendario, claro e escuro), `11-` (texto por pacote, botao ocupado, sucesso com preco cheio), `14-site-range-tab-desabilitado-*` e `14-site-controles-desabilitados-harness-*` (controles), `15-painel-conversas-*`, `e2e-*`.
