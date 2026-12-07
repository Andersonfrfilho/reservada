# Revisao de telas e usabilidade, 2026-12-03 (rodada 7, spec 007, Pacote C: diagrama de andamento)

Revisor independente (feature-review.md, secao 10.2). Nenhum arquivo de produto alterado, nada commitado. HEAD `d1dd0d7`, site e painel recompilados do HEAD antes de medir. API propria na porta 4233 contra `reservada_pacote_c_review` (DATABASE_URL conferido por `process.env` antes de subir; `reservada` e `reservada_test_pacote_c` nao tocados). A API foi encerrada pelo PID 3484509 (o meu). Nenhum POST real de reserva: a resposta de `reservation-requests` e a lista/detalhe/pagamento de reservas foram interceptados (Playwright routes).

Scripts (fora do repositorio): `/tmp/claude-1000/r7/` (`jm.mjs` medicao, `site.mjs`, `panel.mjs`, `panelpay.mjs`). Capturas: `specs/007-pacote-c/screen-review-r7/`.

## Veredito

| Tela | Veredito |
|---|---|
| Site: sucesso da pre-reserva (Pix, cartao, boleto, pedido sem pre-pagamento, "aprovado aguardando compensacao") | APROVADA nas medidas; 1 achado de coerencia (F1) |
| Site: "Minha conta", 9 cartoes (todos os status) | APROVADA |
| Painel: detalhe da reserva (10 estados) | APROVADA em 1150 e 1366 (mouse e teclado); **toque nao confirmado (F2)** |
| Painel: pilulas de status em lista, detalhe e aba do cliente | APROVADA com mouse/teclado em tabela; **F2 e F3 em telefone/tablet** |
| Painel: PaymentConnectionSection (regressao) | APROVADA, sem regressao; P1 e P2 da r6 nao reproduzem |

## Achados

### F1 (coerencia, medio): tela de sucesso mostra "Pague o sinal" e "pagamento aprovado" ao mesmo tempo
- Tela: sucesso da pre-reserva, cenario `clearing`, todas as larguras e temas. Captura: `site-sucesso-clearing-pt-BR-escuro-375.png` (e `-claro-375`, `-claro-1366`).
- Medido: o diagrama fica na etapa 2 "Pagamento" (`aria-valuetext` "Etapa 2 de 4: Pagamento", barra em 38 %, nota "Pague o sinal para garantir a reserva..." e "Prazo para pagar: 04/12, 14:31") enquanto a linha do pagamento diz "O pagamento foi aprovado e esta aguardando a compensacao".
- Causa (leitura do codigo, `PreReservationSuccess.tsx`): o diagrama e derivado so do `hold` (`status={hold === undefined ? 'pending' : 'awaiting_payment'}`), nunca do `payment.state`. A tela de sucesso tambem nao faz polling (`PaymentStep.tsx` nao tem `setInterval`/refetch). Logo: a linha `clearing` so aparece se o POST ja devolver `clearing` (improvavel na criacao), e quando aparecer contradiz o diagrama. Sugestao: `status` do diagrama = `payment_confirming` quando `payment.state` for `clearing`/`paid`, ou nao mostrar a linha nessa tela.
- Nota: o cenario usou resposta interceptada; em producao a combinacao depende do backend devolver `clearing` no POST.

### F2 (toque no painel, medio, nao confirmado em aparelho real): dica da etapa/pilula abre e fecha em ~15 ms ao tocar
- Tela: painel, detalhe da reserva (e aba "Reservas" do cliente), 360, 375 e 768 (contexto com toque, `tap()` do Playwright). 30 de 30 detalhes e 3 de 3 abas falham: popup `role=tooltip` aparece (inserido em t=43 ms) e sai em t=59 ms.
- Sequencia medida por observador de mutacao e eventos: `mouseover/mouseenter/focus` abrem a dica; 14 ms depois chega `mouseout`/`mouseleave` no `.tip-trigger`, o `onMouseLeave` fecha. O foco continua no gatilho. O mesmo ocorre com toque puro (cartao aberto por `tap()`).
- O texto de r16 diz "abre por hover, foco e toque"; no painel o `Tooltip` (`ui/Tooltip.tsx`) so liga `onMouseEnter/Leave`, `onFocus/Blur`, sem tratamento de `pointerType === 'touch'` como o site faz (`lib/tooltip.ts`). Pode ser artefato do emulador (mouseleave sintetico); **nao consegui confirmar em Chrome/Safari reais**. Sugestao: ignorar `mouseleave` enquanto o gatilho estiver com foco, ou abrir/fechar por toque como o site.
- No site o mesmo teste por toque passa (360, 375, 768): popup dentro da viewport, texto igual ao `data-tip`.

### F3 (observacao de projeto): pilula de status dentro de cartao (lista do painel em ate 768 px) so abre por mouse
- Medido: em 360, 375 e 768 as linhas viram `button.res-card` e a pilula e `isFocusable={false}`; nenhum teclado nem toque a abre (tocar abre o detalhe, onde a dica existe). E o comportamento declarado em `ReservationStatusChip`; registrado so porque a dica do status nao e acessivel na lista nessas larguras.

### Nao reproduzidos (r6)
- P1 (campos somente leitura do webhook 42 px em telefone): nao reprovou na regra de alvo 44 px em 360 e 375. P2 (endereco/token cortado no campo): so o campo da chave secreta (mascarada) mede texto maior que o campo (456 > 292 a 360), esperado.

## Medidas (resumo; 0 reprovacoes salvo o que esta acima)

Site, `aria-valuetext` esperado calculado do locale (nao do codigo): 15 medidas por cartao/tela (16 com a linha "compensacao").

| Matriz | Execucoes | Resultado |
|---|---|---|
| pt-BR claro 360, 375, 768, 1150, 1366: "Minha conta" + sucesso (pix, cartao, boleto, pedido, compensacao) | 30 | 30/30 sem falha (1150 e 1366 repetidas com espera de 520 ms; a 1a rodada falhou so porque a dica do site tem atraso de 300 ms e eu esperei 260 ms: erro meu) |
| pt-BR escuro ("Ceu estrelado") nas mesmas 5 larguras | 30 | 30/30 |
| es claro 360 e 1366 | 2 contas + 5 sucessos x 2 larguras | 12/12 (a conta falhou na 1a rodada por erro do meu mock com `?locale`; repetida e passou) |
| zh-CN claro 360 e 1366 | idem | 12/12 |

Itens por execucao, todos passando: rolagem da pagina e de todo descendente `scrollWidth <= clientWidth`; nada alem da borda da viewport nem do cartao; `ol` + um `aria-current="step"` + `progress` com `aria-label` e `aria-valuetext` igual ao esperado (ex.: "Etapa 3 de 4: Em confirmacao", "Encerrada: Expirada"; es "Paso 4 de 4: Confirmada"; zh "第 4 步，共 4 步：已确认"); alvos das etapas >= 44 px em 360/375 (menor 294x44; em 768+ 60 px de altura); folga entre alvos vizinhos >= 4 px; contraste de texto >= 4.5 (rotulos, nota, numero do marcador); contraste de UI >= 3 (anel do marcador, icone, preenchimento da barra x trilho); sem chave i18n crua nem valor de enum visivel (`journey.*`, `awaiting_payment`, `null`, `undefined`); rotulos e dicas no idioma certo (es/zh nao trazem texto pt-BR); dicas abrem por hover (1150, 1366), foco por teclado (1150, 1366) e toque (360, 375, 768), dentro da viewport e sem cobertura (5 pontos por `elementFromPoint` com `pointer-events` ligado), texto igual ao `data-tip`; cartoes: 9 status/caminhos (pedido, aguardando pagamento pix/boleto, em confirmacao cartao, confirmada paga e sem pre-pagamento, expirada, cancelada, recusada); chips de status sem valor cru.

Painel (so pt-BR, nao tem outro idioma): 10 estados (pedido, aguardando pagamento, em confirmacao, confirmada paga, confirmada sem pre-pagamento, expirada, cancelada, recusada, estornada, contestada) em 360, 375, 768, 1150, 1366: detalhe 16/16 em 1150 e 1366; em 360, 375 e 768 15/16 (a unica falha e F2). `aria-valuetext` esperado ("Etapa 2 de 4: Pagamento", "Encerrada: Contestada", ...) confere nos 10. Barra do desvio na cor do desvio (captura `panel-detalhe-chargeback-375.png`). Lista: pilulas e dicas por mouse e teclado ok em 1150/1366. Aba do cliente: 1150 e 1366 ok; 360, 375, 768 so F2.

Regressao do painel (`PaymentConnectionSection`, 10 estados x 5 larguras, claro, respostas interceptadas): sem reprovacao nova. Os avisos que o script emite ja foram descartados na r6: a faixa de abas `div.tabs` 884 px e rolavel de proposito; "rotulo tecnico vazado" e a dica do prefixo `$aact_hmlg_`/URL; faixa de abas "fora da viewport" por tras do modal. Desconectar 149x44 (360, 375) e 149x42 (768+).

## Nao medido e por que
- **Painel em escuro**: o painel nao tem esquema escuro (nenhum `prefers-color-scheme` nem `color-scheme` no codigo); medi so 1366 com `colorScheme: 'dark'` emulado e o resultado e identico ao claro.
- **Painel em es e zh-CN**: o painel e so pt-BR (textos fixos em `reservationJourneyTexts.ts`).
- **en** (nao pedido), **es/zh em 375, 768 e 1150**, e **es/zh em escuro**: nao rodados (so 360 e 1366, claro, como pedido). O seletor de escuro depende dos nomes pt-BR dos botoes.
- **Contraste de texto da tela inteira de sucesso/pagamento** (valor, QR, botao de cartao, etc.) nao foi medido nesta rodada, so dos elementos do diagrama; a r6 teve P3/P4 nessa area e eu nao as reverifiquei. Contraste do proprio popup da dica (fundo `--teal-deep`, texto branco) tambem nao medido.
- **Toque real**: so `tap()` do Playwright (sem aparelho). Resultado de F2 precisa de confirmacao em Chrome Android e Safari iOS.
- **Foco por teclado nas etapas do site em 360/375/768** (contexto de toque): so toque; o teclado foi medido em 1150 e 1366.
- **Fluxo real de pagamento**: POST de pre-reserva e cobrancas interceptados; nada exercitado de ponta a ponta com a API/Asaas.
- Nao verifiquei "primeiro quadro", rodape nem as demais telas do painel (regressao ampla alem de reservas e pagamento).

## Capturas (`specs/007-pacote-c/screen-review-r7/`)
`site-conta-{pt-BR,es,zh-CN}-*`, `site-sucesso-{pix,card,boleto,order,clearing}-*-{claro,escuro}-{375,1366}.png`, `panel-lista-*`, `panel-detalhe-{awaiting_payment,expired,chargeback}-{375,1366}.png`, `panel-cliente-reservas-*`, `painel-pagamento-3-conexao-salva-claro-{375,1366}.png`.
