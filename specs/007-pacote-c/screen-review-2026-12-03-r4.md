# Revisao de telas e usabilidade, 2026-12-03 (rodada 4, spec 007, Pacote C)

Revisor independente (feature-review.md, secao 10.2). Nao escreveu o codigo. Nenhum arquivo de produto foi alterado e nada foi commitado; so este relatorio e `screen-review-r4/` (nao rastreados). Reavalia `screen-review-2026-12-03-r3.md` depois das Rodadas 10 e 11 (e, no meio da revisao, da Rodada 12) do `evidence.md`.

## Veredito resumido

| Item pedido | Veredito | Observacao |
|---|---|---|
| N1b: `button.day.is-held` sobre as listras (pior caso) | **APPROVED** | claro **3,96** (era 2,76); escuro **5,07** (era 3,64). Sobre o fundo liso 4,79 / 6,64 |
| N2: `--disabled-fg` sobre `--disabled-bg` em `.range-tab:disabled`, `.page-button`, `.filter-pill`, `.quick-pick`, botao do som ambiente, `.page-button.is-disabled` (novidades) | **APPROVED** | claro **3,96**, escuro **5,07** em todos, nas 4 larguras. `.day:disabled`: 4,79 claro / 6,64 escuro |
| Desabilitado distinto de habilitado; reservado distinto de indisponivel e de disponivel | **APPROVED** | assinaturas de estilo diferentes em todos os pares (detalhe abaixo); opacidade 1 em todos |
| Copy: resumo "de ... por ..." em pt-BR, en e es | **APPROVED** | pt-BR "de R$ 2.000 por R$ 1.600"; en "was R$2,000 ..., now R$1,600 ..."; es "de 2000 BRL ... por 1600 BRL ...". 4 larguras x 3 idiomas |
| Sucesso para contato que ja usou a oferta: linha neutra | **APPROVED** | pt-BR "O desconto nao foi aplicado a esta reserva." (texto generico da Rodada 12; o HEAD que eu tinha construido primeiro ainda dizia "de inauguracao"); en e es nos 4 widths; o primeiro envio (desconto aplicado) nao mostra a linha |
| Pacote sem estimativa de preco nao afirma desconto ja aplicado | **APPROVED** | pt-BR "sera considerado pela equipe no valor que ela confirmar, sem cupom"; en e es idem; pacote precificado mantem "ja esta aplicado" |
| Site pre-pago antes de escolher datas: introducao neutra (`introUndecided`) | **APPROVED** | pt-BR, en, es, 4 larguras (ver nota sobre datas sugeridas) |
| E-mail ja cadastrado com outro telefone/CPF: 409 igual ao do telefone, nunca 500, erro claro no site | **APPROVED** | API: 409 `GUEST_IDENTITY_CONFLICT`, corpo **identico** ao do conflito de telefone, sem `details`/campo/stack. Site: dialogo continua aberto com a mensagem pt-BR, botao volta a funcionar, dados mantidos; 4 larguras |
| Regressao da lista da rodada 3 (overflow 0, alvos >= 44, pares >= 4 px) | **APPROVED com 1 achado novo (abaixo)** | todos os itens da rodada 3 repetem o resultado dela, exceto o achado N3 |
| **N3 (NOVO): overflow horizontal no dialogo de reserva a 375 e 360 px** | **FAILED** | `.checkout-body` com `scrollWidth 451 / clientWidth 375`: 76 px de rolagem lateral; chevron do seletor de pacote e do campo de datas ficam fora da tela |

Reprovado desta rodada: **1 item (N3)**, fora do que se pediu para medir, descoberto ao olhar a captura do erro 409 a 375. Nao e regressao das Rodadas 10 a 12: a captura da rodada 3 (`screen-review-r3/01-site-resumo-de-por-375.png`) ja mostra o mesmo deslocamento; as medidas das rodadas 1 a 3 verificavam so `scrollWidth` do `.portal-dialog` (que passa), nao o do `.checkout-body` que rola.

## N3: overflow horizontal do dialogo de reserva em telefone (FAILED)

- **Onde**: dialogo "Reservar" (pacote Suite 101, que tem Opcionais) a 375 e 360 px; a 1366, 1150 e 768 nao ha overflow (`560/560`).
- **Medida** (`shift3.mjs`): `.checkout-body` `scrollWidth 451 / clientWidth 375` (e 451/360). `.guest-form` tem uma unica coluna de 431 px dentro de um palco de 335 px; todos os campos (Pacote, Datas, Nome, Telefone...) ficam com 431 px, ou seja, 96 px mais largos que a area visivel; o chevron do seletor esta em x=415-435 (fora de 375).
- **Efeito**: o usuario pode arrastar a folha para o lado; ao focar um campo ou ao rolar ate a mensagem de erro o navegador desloca a folha e o conteudo aparece cortado nos dois lados (ver `12-site-conflito-email-erro-375.png`, `shift-erro-375.png` e `01-site-resumo-de-por-375.png` da rodada 3).
- **Causa isolada por sonda no navegador (sem editar fonte)**: esconder `section.addon-fields` ("Opcionais") derruba o `scrollWidth` de 451 para 379; esconder qualquer outra secao nao muda nada. Os botoes `.crib-switch` (uma linha por opcional, rotulo em `white-space: nowrap`) e o titulo dentro dela fazem o conteudo minimo da coluna passar de 335. Tentei na pagina `white-space: normal` nos tres rotulos novos da rodada 8 (`.crib-switch-label`, `.accordion-title`, `.field-value`), `grid-template-columns: minmax(0, 1fr)` em `.guest-form`, `.addon-fields` e `.addon-offer`, e `min-width: 0` em `.crib-switch`: **nenhuma sonda sozinha resolveu**, entao nao consegui indicar a correcao exata. Os rotulos novos da rodada 8 nao sao a causa unica (a secao Opcionais existe na `main`; nao reconstrui a `main` para confirmar se o overflow ja existia la).
- **Medida que faltava**: acrescentei ao protocolo `scrollWidth <= clientWidth` de **todo** elemento com `overflow: auto/scroll` dentro do dialogo (nao so do `.portal-dialog`).

## N1b e N2: contraste do desabilitado (APPROVED)

Cores calculadas no navegador (canvas, `color-mix` resolvido), 4 larguras, claro e escuro (paleta "Ceu estrelado"). Valores identicos nas 4 larguras.

| Elemento | Claro | Escuro | Limite |
|---|---|---|---|
| `.range-tab:disabled` (real, aba "ATE", "Reserva do espaco"): texto dos filhos `small`/`strong` | 3,96 | 5,07 | >= 3 |
| `.quick-pick:disabled` | 3,96 | 5,07 | >= 3 |
| `.page-button:disabled` (produtos) e `.page-button.is-disabled` (novidades) | 3,96 | 5,07 | >= 3 |
| `.day-chips .filter-pill:disabled` | 3,96 | 5,07 | >= 3 |
| botao do som ambiente desabilitado | 3,96 | 5,07 | >= 3 |
| `.day:disabled` (dia indisponivel) | 4,79 (3,46 na rodada 3) | 6,64 | >= 3 |
| `button.day.is-held:disabled`, **pior caso sobre as listras** | **3,96** | **5,07** | >= 3 |
| mesmo digito sobre o fundo liso | 4,79 | 6,64 | informativo |
| anel do dia reservado (informativo; componente desabilitado e isento) | 1,84 | 2,46 | n/a |
| dia disponivel (referencia) | 14,10 | 13,53 | n/a |

Distincao (assinaturas de estilo do `cal.mjs`, claro / escuro iguais em estrutura):

- **Disponivel**: tinta forte, anel de contorno (`inset 0 0 0 1.5px`), sem risco.
- **Indisponivel** (`:disabled` sem `is-held`): tinta `--disabled-fg`, **sem anel**, **riscado** (`line-through`).
- **Reservado** (`is-held`): tinta `--disabled-fg`, **listras** (`repeating-linear-gradient 135deg`) e anel `--disabled-line`, **sem risco**.
- Em `controls.mjs`, o desabilitado difere do habilitado em cor/fundo/borda para todos os pares, com `opacity: 1` (sem esmaecer). O par `method-option` do harness reprova em "difere do habilitado" porque o CSS dele foi **removido** na Rodada 11 (CSS morto, nenhum markup usa): esperado, nao e defeito.
- Nota: o resultado "N/A" de `restaurante: chips de dia desabilitados` (nenhum no dado de revisao) continua informativo.

## Textos (APPROVED)

Medidos por DOM (`.portal-note`, `.package-summary`, `.booking-hint`, tela de sucesso) em pt-BR (`focus.mjs`) e em en e es (`loc.mjs`, URLs `/en/...` e `/es/...`), nos 4 widths, mais as medidas de layout padrao do dialogo.

- **Resumo "de ... por ..."**: pt-BR "Valor: de R$ 2.000 por R$ 1.600 (oferta Oferta vinte, sujeito a uso por pessoa; confirmado na proxima tela, apos o envio). Sinal de R$ 800 agora; as datas ficam reservadas ate o prazo de pagamento." Nao ha mais "de ... a ...". en: "Price: was R$2,000 ≈ $358, now R$1,600 ≈ $286 (offer ..., subject to one use per person; ...)". es: "Valor: de 2000 BRL ≈ 330 € por 1600 BRL ≈ 264 € (...sujeto a un uso por persona...)". Observacao (nao reprovada): em es a moeda sai como "2000 BRL" e em en como "R$2,000 ≈ $358", formato do `Intl`, fora do escopo pedido.
- **Sucesso depois de contato que ja usou a oferta**: pt-BR "Sinal de R$ 1.000,00 (valor total: R$ 2.000,00) ... O desconto nao foi aplicado a esta reserva." en "The discount was not applied to this booking." es "El descuento no se aplicó a esta reserva." Sem dizer o motivo. O primeiro envio (R$ 1.600, sinal R$ 800) nao traz a linha.
- **Pacote sem estimativa (Quarto Duplo)**: nota do cupom automatico "O desconto de inauguracao de 20% sera considerado pela equipe no valor que ela confirmar, sem cupom." (en/es equivalentes); envio 201 `pending`, sem `hold`; tela de sucesso "a equipe confirma", sem sinal nem prazo.
- **`introUndecided`** (antes de ter datas/cotacao): "O valor e a forma de reserva aparecem assim que voce escolher as datas. O status aparece na sua Area do hospede." (en, es equivalentes). Em pt-BR visto por dois caminhos: diálogo sem datas e com a cotacao atrasada/abortada (`**/quotes**` interceptado).
- **Nota sobre datas sugeridas**: o dialogo de reserva as vezes abre ja com "sex, 11 dez -> dom, 13 dez" (sugestao do `stay-calendar`) e, com isso, ja tem cotacao e mostra o texto de pre-reserva firme; outras vezes abre com "Escolha as datas". O estado e intermitente entre execucoes (nao identifiquei o gatilho). Para provar `introUndecided` de forma deterministica, atrasei ou abortei a rota de cotacao.
- Armadilhas do protocolo: a rota de cotacao em en/es tem `?lang=en`, entao o padrao do `page.route` tem de ser `**/quotes**`.

## 409 de identidade por e-mail (APPROVED)

`conflict.mjs`, 4 larguras: (1) pedido pelo site cria a conta (201); (2) por `fetch`, mesmo e-mail com outro telefone e CPF e, para referencia, mesmo telefone com outro CPF; (3) no site, o mesmo e-mail com outro telefone/CPF.

- API: ambos **409**, corpo **byte a byte igual**: `{"error":{"code":"GUEST_IDENTITY_CONFLICT","message":"Não foi possível concluir com estes dados. Se você já tem cadastro, entre na Área do hóspede com telefone e CPF; se não, confira o telefone e use outro e-mail."}}`. Sem `details`, `field`, nome de constraint ou stack. Nunca 500.
- Site: o dialogo continua aberto, mostra a mesma frase em pt-BR (nao "Sem conexao" nem "E-mail, telefone ou senha nao conferem"), o botao "Enviar pedido" volta a funcionar e o formulario mantem os dados. Layout do dialogo com erro: pares 0, quebra 0, `scrollWidth` 0, alvos >= 44 a 375, folha em tela cheia a 375.
- Observado em passagem: o 409 do telefone e do e-mail ficam sob o mesmo limitador do Pacote A (429 `RATE_LIMITED` em ~5 pedidos por janela), que o conjunto de testes teve de contornar reiniciando a API.

## Regressao da lista da rodada 3

| Tela | Resultado | Observacao |
|---|---|---|
| 1a Site: resumo no dialogo | **APPROVED** nas medidas (pares, quebra, overflow do campo, contraste do desabilitado 4,79, texto 6,90, centralizado) | texto agora "de ... por ..."; ver N3 para o overflow do `.checkout-body` a 375 |
| 1b Site: sucesso da pre-reserva paga | **APPROVED** | 4 larguras |
| 2 Site: Minha conta, troca de data bloqueada | **APPROVED** | claro e escuro (9c) |
| 3a, 3b, 4, 5 Painel | **APPROVED** | 3b com um deposito descontado como fixture; item 4 a 1366 so com um falso positivo (abaixo) |
| E2E painel (converter, recarregar, conflito, salvar regras) | **APPROVED** | 14 verificacoes passam; regras de volta a 50 % |
| 6 Site: dialogo LIGADA e DESLIGADA | **APPROVED** | so o falso positivo conhecido do `range-tab` empilhado |
| 7 Site: calendario, dia desabilitado e reservado | **APPROVED** | N1b corrigido (3,96) |
| 8 Painel: rodape no fim e `.btn-small` em 9 telas | **APPROVED** | achados incidentais iguais aos da rodada 3 (anteriores a branch) |
| 9a, 9b, 9c tema escuro | **APPROVED** | 9b so com o falso positivo do `range-tab` |
| 12, 13, 14 | **APPROVED** | 12 e 13 refeitos com os textos novos, 4 larguras |
| 15 Painel: Conversas | **APPROVED** nos dois itens do rodape; contraste 2,91 do chip "aguardando" e rodape a 375 acima da barra de abas, **iguais aos da rodada 3** (SDK de conversas) |

Falsos positivos desta rodada (conferidos em captura, nao contados):

- `range-tab` ENTRADA/SAIDA com h=62-64 empilhado de proposito (6, 9b).
- Item 4 a 1366 `[valor preenchido]` "Fechar"/"Adicionar" a 3,6 px: o "Adicionar" e o botao do cartao de sugestao do hospede, que a rolagem do modal deixou **por baixo do cabecalho fixo**; nao aparece na captura (`04b-...-1366.png`). Nos outros 3 larguras passa. Quase certamente artefato de posicao de rolagem.
- Tela 6 DESLIGADA a 1366 com as datas de revisao de julho: a "Ferias de julho" (temporada com chegada so quinta/sexta) desabilita o dia escolhido pelo script; repetido com datas validas (agosto) passa. Nao e defeito.
- Falhas de 429 em `focus.mjs` e `loc.mjs` (limitador de 5 pedidos por janela) e a conta de revisao com identidade conflitante em reexecucoes: resolvidos reiniciando a API e gerando contatos aleatorios; os resultados finais nao tem 429.

## Ambiente

- Worktree `reservada-wt/pacote-c`, branch `feat/pacote-c`. Comecei no HEAD `d995cee`; **durante a revisao o HEAD avancou para `2941a45`** (Rodada 12: texto generico `discountNotApplied`, `GUEST_IDENTITY_CONFLICT` e classificacao por constraint). Refiz o build do painel e do site (`bun run build`) a partir do `2941a45` e **repeti tudo o que depende do texto e do 409** (12, 13, 16, 17); os itens de CSS (14, calendario) nao mudam entre os dois HEADs (o diff nao toca CSS). Arvore limpa, so relatorios e capturas nao rastreados.
- Migrations: aplicadas em `reservada_pacote_c_review` (porta 5442; 53 de 53). **Na primeira tentativa `bun run db:migrate` pegou o `DATABASE_URL` do `envs/env.dev` (banco `reservada` de desenvolvimento, nao o de revisao): foi so "migrations applied" sem dado novo**; repeti com `DATABASE_URL` apontando para o banco de revisao. `reservada_test_pacote_c` e a porta 4100 nao foram tocados.
- API do worktree na 4210 (painel `/painel`, site `/`), reiniciada varias vezes (limitador em memoria); **encerrada no fim**. Pre-reserva paga ficou LIGADA, sinal 50 %, como estava. Nenhum `chrome-headless-shell` restou (conferido com `ps -eo pid,comm | awk '$2 ~ /chrome-headless/'`; sobra so o Chrome comum do usuario, nao mexi).
- Dados criados so no banco de revisao: reservas `Revisor...`, `Hold Desconto Fixture`, `Pendente 41..51`, `Orcamento 45..52`, contas de hospede de teste; reservas `Revisor%` foram apagadas por SQL entre lotes para liberar contatos/datas. Nenhuma outra reserva (Joana, conflito de janeiro, holds antigos) foi apagada.
- Playwright headless (Chromium), 1366x900, 1150x860, 768x1024, 375x812 (e 360x800 na investigacao de N3), medicao por JS com os mesmos seletores e limiares das rodadas 1 a 3. Scripts em `/tmp/claude-1000/r4work/` (fora do repositorio): copia dos da rodada 3 mais `conflict.mjs` (409), `loc.mjs` (en/es), `shift*.mjs` (N3), `mkhold.mjs`, `rules.mjs`.

## Metodo e limiares

Igual ao da rodada 3, mais: `loc.mjs` abre `/en/...` e `/es/...` (o idioma vem do caminho; `locale` do navegador nao basta), tira a medida "palavras em ingles em pt-BR" dessas telas e usa contato aleatorio por execucao; `conflict.mjs` envia o pedido inicial pela tela, repete por `fetch` as duas variantes de conflito e compara o corpo da resposta; para N3 listei os elementos com `scrollWidth > clientWidth` e escondi secao por secao do formulario para achar a que sustenta a largura.

# Tabelas completas por tela (medida por JS; medida x largura)

## 14 Site: controles com tokens de desabilitado (claro)

| Medida | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|
| range-tab (real, disabled "ATE"): text >= 3:1 on its background | PASS ({"kids":["small:3.96","strong:3.96"],"fg":11.65}) | PASS ({"kids":["small:3.96","strong:3.96"],"fg":11.65}) | PASS ({"kids":["small:3.96","strong:3.96"],"fg":11.65}) | PASS ({"kids":["small:3.96","strong:3.96"],"fg":11.65}) |
| range-tab disabled differs from enabled (colors/background) | PASS (rgb(18, 48, 47)/color(srgb 0.907059 0.918824 0.918431)/color) | PASS (rgb(18, 48, 47)/color(srgb 0.907059 0.918824 0.918431)/color) | PASS (rgb(18, 48, 47)/color(srgb 0.907059 0.918824 0.918431)/color) | PASS (rgb(18, 48, 47)/color(srgb 0.907059 0.918824 0.918431)/color) |
| range-tab disabled keeps opacity 1 (no opacity fade) | PASS (1) | PASS (1) | PASS (1) | PASS (1) |
| quick-pick (harness, disabled): text >= 3:1 | PASS (fg 3.96 kids strong:8.26) | PASS (fg 3.96 kids strong:8.26) | PASS (fg 3.96 kids strong:8.26) | PASS (fg 3.96 kids strong:8.26) |
| quick-pick disabled differs from enabled | PASS (sig differs) | PASS (sig differs) | PASS (sig differs) | PASS (sig differs) |
| quick-pick disabled: opacity 1 (no fade) | PASS (1) | PASS (1) | PASS (1) | PASS (1) |
| page-button (produtos) (harness, disabled): text >= 3:1 | PASS (fg 3.96) | PASS (fg 3.96) | PASS (fg 3.96) | PASS (fg 3.96) |
| page-button (produtos) disabled differs from enabled | PASS (sig differs) | PASS (sig differs) | PASS (sig differs) | PASS (sig differs) |
| page-button (produtos) disabled: opacity 1 (no fade) | PASS (1) | PASS (1) | PASS (1) | PASS (1) |
| filter-pill (day-chips) (harness, disabled): text >= 3:1 | PASS (fg 3.96) | PASS (fg 3.96) | PASS (fg 3.96) | PASS (fg 3.96) |
| filter-pill (day-chips) disabled differs from enabled | PASS (sig differs) | PASS (sig differs) | PASS (sig differs) | PASS (sig differs) |
| filter-pill (day-chips) disabled: opacity 1 (no fade) | PASS (1) | PASS (1) | PASS (1) | PASS (1) |
| method-option (harness, disabled): text >= 3:1 | PASS (fg 14.1 kids small:14.10) | PASS (fg 14.1 kids small:14.10) | PASS (fg 14.1 kids small:14.10) | PASS (fg 14.1 kids small:14.10) |
| method-option disabled differs from enabled | **FAIL** (sig differs) | **FAIL** (sig differs) | **FAIL** (sig differs) | **FAIL** (sig differs) |
| method-option disabled: opacity 1 (no fade) | PASS (1) | PASS (1) | PASS (1) | PASS (1) |
| ambient-sound button (harness, disabled): text >= 3:1 | PASS (fg 3.96) | PASS (fg 3.96) | PASS (fg 3.96) | PASS (fg 3.96) |
| ambient-sound button disabled differs from enabled | PASS (sig differs) | PASS (sig differs) | PASS (sig differs) | PASS (sig differs) |
| ambient-sound button disabled: opacity 1 (no fade) | PASS (1) | PASS (1) | PASS (1) | PASS (1) |
| page-button (novidades, .is-disabled): text >= 3:1 | PASS (fg 3.96) | PASS (fg 3.96) | PASS (fg 3.96) | PASS (fg 3.96) |
| real UI reachable: restaurant table dialog has disabled day-chips | PASS ({"hasDialog":true,"chips":0,"disabledChips":0}) | PASS ({"hasDialog":true,"chips":0,"disabledChips":0}) | PASS ({"hasDialog":true,"chips":0,"disabledChips":0}) | PASS ({"hasDialog":true,"chips":0,"disabledChips":0}) |

Resultado: **FAILED** (1 item(ns) reprovado(s))

## 14 Site: controles com tokens de desabilitado (escuro)

| Medida | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|
| range-tab (real, disabled "ATE"): text >= 3:1 on its background | PASS ({"kids":["small:5.07","strong:5.07"],"fg":10.33}) | PASS ({"kids":["small:5.07","strong:5.07"],"fg":10.33}) | PASS ({"kids":["small:5.07","strong:5.07"],"fg":10.33}) | PASS ({"kids":["small:5.07","strong:5.07"],"fg":10.33}) |
| range-tab disabled differs from enabled (colors/background) | PASS (rgb(232, 236, 246)/color(srgb 0.168627 0.20902 0.301176)/col) | PASS (rgb(232, 236, 246)/color(srgb 0.168627 0.20902 0.301176)/col) | PASS (rgb(232, 236, 246)/color(srgb 0.168627 0.20902 0.301176)/col) | PASS (rgb(232, 236, 246)/color(srgb 0.168627 0.20902 0.301176)/col) |
| range-tab disabled keeps opacity 1 (no opacity fade) | PASS (1) | PASS (1) | PASS (1) | PASS (1) |
| quick-pick (harness, disabled): text >= 3:1 | PASS (fg 5.07 kids strong:8.32) | PASS (fg 5.07 kids strong:8.32) | PASS (fg 5.07 kids strong:8.32) | PASS (fg 5.07 kids strong:8.32) |
| quick-pick disabled differs from enabled | PASS (sig differs) | PASS (sig differs) | PASS (sig differs) | PASS (sig differs) |
| quick-pick disabled: opacity 1 (no fade) | PASS (1) | PASS (1) | PASS (1) | PASS (1) |
| page-button (produtos) (harness, disabled): text >= 3:1 | PASS (fg 5.07) | PASS (fg 5.07) | PASS (fg 5.07) | PASS (fg 5.07) |
| page-button (produtos) disabled differs from enabled | PASS (sig differs) | PASS (sig differs) | PASS (sig differs) | PASS (sig differs) |
| page-button (produtos) disabled: opacity 1 (no fade) | PASS (1) | PASS (1) | PASS (1) | PASS (1) |
| filter-pill (day-chips) (harness, disabled): text >= 3:1 | PASS (fg 5.07) | PASS (fg 5.07) | PASS (fg 5.07) | PASS (fg 5.07) |
| filter-pill (day-chips) disabled differs from enabled | PASS (sig differs) | PASS (sig differs) | PASS (sig differs) | PASS (sig differs) |
| filter-pill (day-chips) disabled: opacity 1 (no fade) | PASS (1) | PASS (1) | PASS (1) | PASS (1) |
| method-option (harness, disabled): text >= 3:1 | PASS (fg 13.53 kids small:13.53) | PASS (fg 13.53 kids small:13.53) | PASS (fg 13.53 kids small:13.53) | PASS (fg 13.53 kids small:13.53) |
| method-option disabled differs from enabled | **FAIL** (sig differs) | **FAIL** (sig differs) | **FAIL** (sig differs) | **FAIL** (sig differs) |
| method-option disabled: opacity 1 (no fade) | PASS (1) | PASS (1) | PASS (1) | PASS (1) |
| ambient-sound button (harness, disabled): text >= 3:1 | PASS (fg 5.07) | PASS (fg 5.07) | PASS (fg 5.07) | PASS (fg 5.07) |
| ambient-sound button disabled differs from enabled | PASS (sig differs) | PASS (sig differs) | PASS (sig differs) | PASS (sig differs) |
| ambient-sound button disabled: opacity 1 (no fade) | PASS (1) | PASS (1) | PASS (1) | PASS (1) |
| page-button (novidades, .is-disabled): text >= 3:1 | PASS (fg 5.07) | PASS (fg 5.07) | PASS (fg 5.07) | PASS (fg 5.07) |
| real UI reachable: restaurant table dialog has disabled day-chips | PASS ({"hasDialog":true,"chips":0,"disabledChips":0}) | PASS ({"hasDialog":true,"chips":0,"disabledChips":0}) | PASS ({"hasDialog":true,"chips":0,"disabledChips":0}) | PASS ({"hasDialog":true,"chips":0,"disabledChips":0}) |

Resultado: **FAILED** (1 item(ns) reprovado(s))

## 12 Site: pre-reserva paga LIGADA, pacote precificado (copy, botao ocupado, preco cheio)

| Medida | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|
| interactive pairs overlap or gap < 4px | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| text wrapping inside buttons/suffixes | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| modal scrollWidth <= clientWidth | PASS (560/560) | PASS (560/560) | PASS (560/560) | PASS (375/375) |
| disabled-state contrast >= 3:1 | PASS (4.79) | PASS (4.79) | PASS (4.79) | PASS (4.79) |
| text contrast AA (4.5 / 3 large) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) |
| native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| English words in pt-BR text | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| modal centered (desktop/tablet) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | n/a |
| prepaid site BEFORE choosing dates: neutral introUndecided intro, no hold/price promise | PASS (O valor e a forma de reserva aparecem assim que você escolhe) | PASS (O valor e a forma de reserva aparecem assim que você escolhe) | PASS (O valor e a forma de reserva aparecem assim que você escolhe) | PASS (O valor e a forma de reserva aparecem assim que você escolhe) |
| dates picked (priced pkg) | PASS (true) | PASS (true) | PASS (true) | PASS (true) |
| intro: held-dates copy | PASS (É um pedido de pré-reserva: com o valor definido, as datas f) | PASS (É um pedido de pré-reserva: com o valor definido, as datas f) | PASS (É um pedido de pré-reserva: com o valor definido, as datas f) | PASS (É um pedido de pré-reserva: com o valor definido, as datas f) |
| summary: per-person caveat + deposit + hold wording | PASS (Valor: de R$ 2.000 por R$ 1.600 (oferta Oferta vinte, sujeit) | PASS (Valor: de R$ 2.000 por R$ 1.600 (oferta Oferta vinte, sujeit) | PASS (Valor: de R$ 2.000 por R$ 1.600 (oferta Oferta vinte, sujeit) | PASS (Valor: de R$ 2.000 por R$ 1.600 (oferta Oferta vinte, sujeit) |
| no stale "a equipe confirma o valor" in intro/summary | PASS (É um pedido de pré-reserva: com o valor definido, as datas f) | PASS (É um pedido de pré-reserva: com o valor definido, as datas f) | PASS (É um pedido de pré-reserva: com o valor definido, as datas f) | PASS (É um pedido de pré-reserva: com o valor definido, as datas f) |
| optional-items hint (hold wording) | PASS (Preencha agora ou deixe para depois: dá para completar em Mi) | PASS (Preencha agora ou deixe para depois: dá para completar em Mi) | PASS (Preencha agora ou deixe para depois: dá para completar em Mi) | PASS (Preencha agora ou deixe para depois: dá para completar em Mi) |
| submit button while sending: aria-busy=true and keeps brand bg (== enabled) | PASS ({"busy":"true","bg":"rgb(20, 100, 102)","enabledBg":"rgb(20,) | PASS ({"busy":"true","bg":"rgb(20, 100, 102)","enabledBg":"rgb(20,) | PASS ({"busy":"true","bg":"rgb(20, 100, 102)","enabledBg":"rgb(20,) | PASS ({"busy":"true","bg":"rgb(20, 100, 102)","enabledBg":"rgb(20,) |
| disabled button (Aplicar, empty coupon) is gray, distinct from busy | PASS ({"bg":"rgba(0, 0, 0, 0)","border":"color(srgb 0.721176 0.756) | PASS ({"bg":"rgba(0, 0, 0, 0)","border":"color(srgb 0.721176 0.756) | PASS ({"bg":"rgba(0, 0, 0, 0)","border":"color(srgb 0.721176 0.756) | PASS ({"bg":"rgba(0, 0, 0, 0)","border":"color(srgb 0.721176 0.756) |
| busy vs enabled opacity (0.8 allowed) | PASS (0.8 vs 1) | PASS (0.8 vs 1) | PASS (0.8 vs 1) | PASS (0.8 vs 1) |
| first submit (fresh contact, offer applies): status + hold | PASS (201 total=160000 deposit=80000) | PASS (201 total=160000 deposit=80000) | PASS (201 total=160000 deposit=80000) | PASS (201 total=160000 deposit=80000) |
| success screen #1 shows discounted total R$ 1.600 and sinal R$ 800 | PASS (Reservar Recebemos seu pedido Código RES-H6RVQ Datas reserva) | PASS (Reservar Recebemos seu pedido Código RES-ATCDS Datas reserva) | PASS (Reservar Recebemos seu pedido Código RES-3D4Q8 Datas reserva) | PASS (Reservar Recebemos seu pedido Código RES-AEPPV Datas reserva) |
| dialog before 2nd submit still shows the generic caveat (no oracle for known contact) | PASS (Valor: de R$ 2.000 por R$ 1.600 (oferta Oferta vinte, sujeit) | PASS (Valor: de R$ 2.000 por R$ 1.600 (oferta Oferta vinte, sujeit) | PASS (Valor: de R$ 2.000 por R$ 1.600 (oferta Oferta vinte, sujeit) | PASS (Valor: de R$ 2.000 por R$ 1.600 (oferta Oferta vinte, sujeit) |
| second submit (same contact, offer already used): status + hold | PASS (201 total=200000 deposit=100000) | PASS (201 total=200000 deposit=100000) | PASS (201 total=200000 deposit=100000) | PASS (201 total=200000 deposit=100000) |
| success screen #2 shows the real full price R$ 2.000 / sinal R$ 1.000 (no 1.600) | PASS (Reservar Recebemos seu pedido Código RES-52CX2 Datas reserva) | PASS (Reservar Recebemos seu pedido Código RES-EU2EZ Datas reserva) | PASS (Reservar Recebemos seu pedido Código RES-NJXKP Datas reserva) | PASS (Reservar Recebemos seu pedido Código RES-6AQTZ Datas reserva) |
| success screen #2 shows neutral line "O desconto não foi aplicado a esta reserva." (no reason given) | PASS (Reservar Recebemos seu pedido Código RES-52CX2 Datas reserva) | PASS (Reservar Recebemos seu pedido Código RES-EU2EZ Datas reserva) | PASS (Reservar Recebemos seu pedido Código RES-NJXKP Datas reserva) | PASS (Reservar Recebemos seu pedido Código RES-6AQTZ Datas reserva) |
| success screen #1 (offer applied) does NOT show the not-applied line | PASS (Reservar Recebemos seu pedido Código RES-H6RVQ Datas reserva) | PASS (Reservar Recebemos seu pedido Código RES-ATCDS Datas reserva) | PASS (Reservar Recebemos seu pedido Código RES-3D4Q8 Datas reserva) | PASS (Reservar Recebemos seu pedido Código RES-AEPPV Datas reserva) |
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
| disabled-state contrast >= 3:1 | PASS (4.79) | PASS (4.79) | PASS (4.79) | PASS (4.79) |
| text contrast AA (4.5 / 3 large) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) |
| native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| English words in pt-BR text | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| modal centered (desktop/tablet) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | n/a |
| dates picked (no-estimate pkg) | PASS (true) | PASS (true) | PASS (true) | PASS (true) |
| intro keeps old copy "a equipe confirma ..." and no hold promise | PASS (É um pedido de pré-reserva: a equipe confirma a data e o val) | PASS (É um pedido de pré-reserva: a equipe confirma a data e o val) | PASS (É um pedido de pré-reserva: a equipe confirma a data e o val) | PASS (É um pedido de pré-reserva: a equipe confirma a data e o val) |
| coupon/offer note: honest copy, no claim that discount is already applied (launchAutomaticByTeam) | PASS (Reservar Quarto Duplo É um pedido de pré-reserva: a equipe c) | PASS (Reservar Quarto Duplo É um pedido de pré-reserva: a equipe c) | PASS (Reservar Quarto Duplo É um pedido de pré-reserva: a equipe c) | PASS (Reservar Quarto Duplo É um pedido de pré-reserva: a equipe c) |
| optional-items hint is the old wording (no hold promise) | PASS (Preencha agora ou deixe para depois: dá para completar em Mi) | PASS (Preencha agora ou deixe para depois: dá para completar em Mi) | PASS (Preencha agora ou deixe para depois: dá para completar em Mi) | PASS (Preencha agora ou deixe para depois: dá para completar em Mi) |
| submit (no-estimate pkg): 201 and pending (no hold) | PASS (201 status=pending hold=null) | PASS (201 status=pending hold=null) | PASS (201 status=pending hold=null) | PASS (201 status=pending hold=null) |
| success screen: "a equipe confirma" and no deposit/hold promise | PASS (Reservar Recebemos seu pedido Código RES-ZS3HK Pré-reserva d) | PASS (Reservar Recebemos seu pedido Código RES-WHBY6 Pré-reserva d) | PASS (Reservar Recebemos seu pedido Código RES-YYQGW Pré-reserva d) | PASS (Reservar Recebemos seu pedido Código RES-3M676 Pré-reserva d) |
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

## 16 Site/API: e-mail ja cadastrado com outro telefone/CPF (409 de identidade)

| Medida | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|
| setup: first request (creates guest account), dates picked | PASS (201 picked=true) | PASS (201 picked=true) | PASS (201 picked=true) | PASS (201 picked=true) |
| API: same e-mail, other phone+CPF -> 409 (never 500) | PASS (409) | PASS (409) | PASS (409) | PASS (409) |
| API: same phone, other CPF -> 409 (reference body) | PASS (409) | PASS (409) | PASS (409) | PASS (409) |
| API: e-mail conflict body identical to phone conflict body | PASS (identical) | PASS (identical) | PASS (identical) | PASS (identical) |
| API: body has code GUEST_IDENTITY_CONFLICT, no details/field, no stack | PASS ({"error":{"code":"GUEST_IDENTITY_CONFLICT","message":"Não fo) | PASS ({"error":{"code":"GUEST_IDENTITY_CONFLICT","message":"Não fo) | PASS ({"error":{"code":"GUEST_IDENTITY_CONFLICT","message":"Não fo) | PASS ({"error":{"code":"GUEST_IDENTITY_CONFLICT","message":"Não fo) |
| UI: e-mail conflict -> POST status 409 | PASS (409) | PASS (409) | PASS (409) | PASS (409) |
| UI: dialog stays open with clear pt-BR error (GUEST_IDENTITY_CONFLICT text), not blank | PASS (["Não foi possível concluir com estes dados. Se você já tem ) | PASS (["Não foi possível concluir com estes dados. Se você já tem ) | PASS (["Não foi possível concluir com estes dados. Se você já tem ) | PASS (["Não foi possível concluir com estes dados. Se você já tem ) |
| UI: error is not the generic network/credentials text | PASS (Não foi possível concluir com estes dados. Se você já tem ca) | PASS (Não foi possível concluir com estes dados. Se você já tem ca) | PASS (Não foi possível concluir com estes dados. Se você já tem ca) | PASS (Não foi possível concluir com estes dados. Se você já tem ca) |
| UI: submit button usable again (not stuck busy/disabled) | PASS (true) | PASS (true) | PASS (true) | PASS (true) |
| UI: form data kept (name/e-mail still filled) | PASS (c4a1366@example.test) | PASS (c4a1150@example.test) | PASS (c4a768@example.test) | PASS (c4a375@example.test) |
| [erro 409] interactive pairs overlap or gap < 4px | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [erro 409] text wrapping inside buttons/suffixes | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [erro 409] fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [erro 409] modal scrollWidth <= clientWidth | PASS (560/560) | PASS (560/560) | PASS (560/560) | PASS (375/375) |
| [erro 409] disabled-state contrast >= 3:1 | PASS (4.79) | PASS (4.79) | PASS (4.79) | PASS (4.79) |
| [erro 409] text contrast AA (4.5 / 3 large) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) |
| [erro 409] native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [erro 409] leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [erro 409] English words in pt-BR text | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [erro 409] modal centered (desktop/tablet) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | n/a |
| [erro 409] touch targets >= 44px (375) | n/a | n/a | n/a | PASS (0) |
| [erro 409] modal is full-screen sheet (375) | n/a | n/a | n/a | PASS (375x812 of 375x812) |

Resultado: **APPROVED**

## 17 Site: textos em en (de/por, intro neutra, desconto nao aplicado, cupom automatico)

| Medida | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|
| language active | PASS (en) | PASS (en) | PASS (en) | PASS (en) |
| undecided intro in language | PASS (The price and how the booking works appear as soon as you ch) | PASS (The price and how the booking works appear as soon as you ch) | PASS (The price and how the booking works appear as soon as you ch) | PASS (The price and how the booking works appear as soon as you ch) |
| offer summary reads "de/por" (was/now) not a range | PASS (Price: was R$2,000 ≈ $358, now R$1,600 ≈ $286 (offer Oferta ) | PASS (Price: was R$2,000 ≈ $358, now R$1,600 ≈ $286 (offer Oferta ) | PASS (Price: was R$2,000 ≈ $358, now R$1,600 ≈ $286 (offer Oferta ) | PASS (Price: was R$2,000 ≈ $358, now R$1,600 ≈ $286 (offer Oferta ) |
| interactive pairs overlap or gap < 4px | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| text wrapping inside buttons/suffixes | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| modal scrollWidth <= clientWidth | PASS (560/560) | PASS (560/560) | PASS (560/560) | PASS (375/375) |
| disabled-state contrast >= 3:1 | PASS (4.79) | PASS (4.79) | PASS (4.79) | PASS (4.79) |
| text contrast AA (4.5 / 3 large) | PASS (min 5.85) | PASS (min 5.85) | PASS (min 5.85) | PASS (min 5.85) |
| native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| modal centered (desktop/tablet) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | n/a |
| first submit 201 | PASS (201) | PASS (201) | PASS (201) | PASS (201) |
| success #1 does not show not-applied line | PASS (Book We received your request Code RES-TVKM2 Dates held for ) | PASS (Book We received your request Code RES-3X87Q Dates held for ) | PASS (Book We received your request Code RES-5APKB Dates held for ) | PASS (Book We received your request Code RES-WHDTR Dates held for ) |
| second submit (offer already used) 201 | PASS (201) | PASS (201) | PASS (201) | PASS (201) |
| success #2 shows neutral not-applied line in language | PASS (Book We received your request Code RES-UGM7X Dates held for ) | PASS (Book We received your request Code RES-8M2HR Dates held for ) | PASS (Book We received your request Code RES-CVFKQ Dates held for ) | PASS (Book We received your request Code RES-WRPKR Dates held for ) |
| [sucesso #2] interactive pairs overlap or gap < 4px | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [sucesso #2] text wrapping inside buttons/suffixes | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [sucesso #2] fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [sucesso #2] modal scrollWidth <= clientWidth | PASS (560/560) | PASS (560/560) | PASS (560/560) | PASS (375/375) |
| [sucesso #2] disabled-state contrast >= 3:1 | PASS (none present) | PASS (none present) | PASS (none present) | PASS (none present) |
| [sucesso #2] text contrast AA (4.5 / 3 large) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) |
| [sucesso #2] native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [sucesso #2] leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [sucesso #2] modal centered (desktop/tablet) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | n/a |
| no-estimate package: coupon note is honest (team considers discount) in language | PASS (Book Quarto Duplo This is a pre-booking request: our team co) | PASS (Book Quarto Duplo This is a pre-booking request: our team co) | PASS (Book Quarto Duplo This is a pre-booking request: our team co) | PASS (Book Quarto Duplo This is a pre-booking request: our team co) |
| touch targets >= 44px (375) | n/a | n/a | n/a | PASS (0) |
| modal is full-screen sheet (375) | n/a | n/a | n/a | PASS (375x812 of 375x812) |
| [sucesso #2] touch targets >= 44px (375) | n/a | n/a | n/a | PASS (0) |
| [sucesso #2] modal is full-screen sheet (375) | n/a | n/a | n/a | PASS (375x812 of 375x812) |

Resultado: **APPROVED**

## 17 Site: textos em es (de/por, intro neutra, desconto nao aplicado, cupom automatico)

| Medida | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|
| language active | PASS (es) | PASS (es) | PASS (es) | PASS (es) |
| undecided intro in language | PASS (El valor y la forma de reserva aparecen en cuanto elijas las) | PASS (El valor y la forma de reserva aparecen en cuanto elijas las) | PASS (El valor y la forma de reserva aparecen en cuanto elijas las) | PASS (El valor y la forma de reserva aparecen en cuanto elijas las) |
| offer summary reads "de/por" (was/now) not a range | PASS (Valor: de 2000 BRL ≈ 330 € por 1600 BRL ≈ 264 € (oferta Ofer) | PASS (Valor: de 2000 BRL ≈ 330 € por 1600 BRL ≈ 264 € (oferta Ofer) | PASS (Valor: de 2000 BRL ≈ 330 € por 1600 BRL ≈ 264 € (oferta Ofer) | PASS (Valor: de 2000 BRL ≈ 330 € por 1600 BRL ≈ 264 € (oferta Ofer) |
| interactive pairs overlap or gap < 4px | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| text wrapping inside buttons/suffixes | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| modal scrollWidth <= clientWidth | PASS (560/560) | PASS (560/560) | PASS (560/560) | PASS (375/375) |
| disabled-state contrast >= 3:1 | PASS (4.79) | PASS (4.79) | PASS (4.79) | PASS (4.79) |
| text contrast AA (4.5 / 3 large) | PASS (min 5.85) | PASS (min 5.85) | PASS (min 5.85) | PASS (min 5.85) |
| native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| modal centered (desktop/tablet) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | n/a |
| first submit 201 | PASS (201) | PASS (201) | PASS (201) | PASS (201) |
| success #1 does not show not-applied line | PASS (Reservar Hemos recibido tu solicitud Código RES-R5VR6 Fechas) | PASS (Reservar Hemos recibido tu solicitud Código RES-KA3RV Fechas) | PASS (Reservar Hemos recibido tu solicitud Código RES-XPA2Q Fechas) | PASS (Reservar Hemos recibido tu solicitud Código RES-XUDBV Fechas) |
| second submit (offer already used) 201 | PASS (201) | PASS (201) | PASS (201) | PASS (201) |
| success #2 shows neutral not-applied line in language | PASS (Reservar Hemos recibido tu solicitud Código RES-KWSZP Fechas) | PASS (Reservar Hemos recibido tu solicitud Código RES-CH958 Fechas) | PASS (Reservar Hemos recibido tu solicitud Código RES-89URC Fechas) | PASS (Reservar Hemos recibido tu solicitud Código RES-DH5W7 Fechas) |
| [sucesso #2] interactive pairs overlap or gap < 4px | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [sucesso #2] text wrapping inside buttons/suffixes | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [sucesso #2] fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [sucesso #2] modal scrollWidth <= clientWidth | PASS (560/560) | PASS (560/560) | PASS (560/560) | PASS (375/375) |
| [sucesso #2] disabled-state contrast >= 3:1 | PASS (none present) | PASS (none present) | PASS (none present) | PASS (none present) |
| [sucesso #2] text contrast AA (4.5 / 3 large) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) |
| [sucesso #2] native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [sucesso #2] leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [sucesso #2] modal centered (desktop/tablet) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | n/a |
| no-estimate package: coupon note is honest (team considers discount) in language | PASS (Reservar Quarto Duplo Es una solicitud de prerreserva: el eq) | PASS (Reservar Quarto Duplo Es una solicitud de prerreserva: el eq) | PASS (Reservar Quarto Duplo Es una solicitud de prerreserva: el eq) | PASS (Reservar Quarto Duplo Es una solicitud de prerreserva: el eq) |
| touch targets >= 44px (375) | n/a | n/a | n/a | PASS (0) |
| modal is full-screen sheet (375) | n/a | n/a | n/a | PASS (375x812 of 375x812) |
| [sucesso #2] touch targets >= 44px (375) | n/a | n/a | n/a | PASS (0) |
| [sucesso #2] modal is full-screen sheet (375) | n/a | n/a | n/a | PASS (375x812 of 375x812) |

Resultado: **APPROVED**

## 3a Painel: pedido pendente, botao Gerar pre-reserva paga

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
| hold line shows deadline ("datas reservadas até dd/mm/aaaa, hh:mm") | PASS (datas reservadas até 04/12/2026, 08:52) | PASS (datas reservadas até 04/12/2026, 09:07) | PASS (datas reservadas até 04/12/2026, 09:07) | PASS (datas reservadas até 04/12/2026, 09:07) |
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
| [valor preenchido] interactive pairs overlap or gap < 4px | **FAIL** (1) | PASS (0) | PASS (0) | PASS (0) |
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

Resultado: **FAILED** (1 item(ns) reprovado(s))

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

## E2E Painel: conversao em pre-reserva (feedback, recarga, erro)

| Medida | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|
| E2E pending request: confirm shows visible feedback | PASS ((11) 99981-0051 Hospedagem 14/02/2028 → 16/02/2028 2 Site Ag) | n/a | n/a | n/a |
| E2E pending request after reload: status Aguardando pagamento + hold line with deadline | PASS (Aguardando pagamento / datas reservadas até 04/12/2026, 08:5) | n/a | n/a | n/a |
| E2E quote request: confirm shows visible feedback | PASS ((11) 99982-0052 Hospedagem 28/02/2028 → 01/03/2028 2 Site Ag) | n/a | n/a | n/a |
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

## 1a Site: resumo de -> por

| Medida | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|
| interactive pairs overlap or gap < 4px | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| text wrapping inside buttons/suffixes | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| modal scrollWidth <= clientWidth | PASS (560/560) | PASS (560/560) | PASS (560/560) | PASS (375/375) |
| disabled-state contrast >= 3:1 | PASS (4.79) | PASS (4.79) | PASS (4.79) | PASS (4.79) |
| text contrast AA (4.5 / 3 large) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) |
| native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| English words in pt-BR text | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| modal centered (desktop/tablet) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | n/a |
| chosen check-in applied | PASS (sex, 11 dez → dom, 13 dez · 2 noites) | PASS (sex, 11 dez → dom, 13 dez · 2 noites) | PASS (sex, 11 dez → dom, 13 dez · 2 noites) | PASS (sex, 11 dez → dom, 13 dez · 2 noites) |
| summary shows "de X por Y" (automatic offer) | PASS (Valor: de R$ 2.000 por R$ 1.600 (oferta Oferta vinte, sujeit) | PASS (Valor: de R$ 2.000 por R$ 1.600 (oferta Oferta vinte, sujeit) | PASS (Valor: de R$ 2.000 por R$ 1.600 (oferta Oferta vinte, sujeit) | PASS (Valor: de R$ 2.000 por R$ 1.600 (oferta Oferta vinte, sujeit) |
| summary carries per-person caveat "sujeito a uso por pessoa" + deposit + hold wording | PASS (Valor: de R$ 2.000 por R$ 1.600 (oferta Oferta vinte, sujeit) | PASS (Valor: de R$ 2.000 por R$ 1.600 (oferta Oferta vinte, sujeit) | PASS (Valor: de R$ 2.000 por R$ 1.600 (oferta Oferta vinte, sujeit) | PASS (Valor: de R$ 2.000 por R$ 1.600 (oferta Oferta vinte, sujeit) |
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
| success screen shows code + hold deadline + deposit | PASS (Reservar Recebemos seu pedido Código RES-ZPUGB Datas reserva) | PASS (Reservar Recebemos seu pedido Código RES-U4BUE Datas reserva) | PASS (Reservar Recebemos seu pedido Código RES-8GM5K Datas reserva) | PASS (Reservar Recebemos seu pedido Código RES-ZRHYK Datas reserva) |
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
| disabled-state contrast >= 3:1 | PASS (4.79) | PASS (4.79) | PASS (4.79) | PASS (4.79) |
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
| card: disabled-state contrast >= 3:1 | PASS (4.79) | PASS (4.79) | PASS (4.79) | PASS (4.79) |
| card: text contrast AA (4.5 / 3 large) | PASS (min 7.45) | PASS (min 7.45) | PASS (min 7.45) | PASS (min 7.45) |
| card: native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| card: leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| card: English words in pt-BR text | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| touch targets >= 44px (375) | n/a | n/a | n/a | PASS (0) |
| card: touch targets >= 44px (375) | n/a | n/a | n/a | PASS (0) |

Resultado: **APPROVED**

## 6 Site: dialogo de pre-reserva (pacote sem noites fixas), pre-reserva paga LIGADA

| Medida | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|
| interactive pairs overlap or gap < 4px | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| text wrapping inside buttons/suffixes | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| modal scrollWidth <= clientWidth | PASS (560/560) | PASS (560/560) | PASS (560/560) | PASS (375/375) |
| disabled-state contrast >= 3:1 | PASS (4.79) | PASS (4.79) | PASS (4.79) | PASS (4.79) |
| text contrast AA (4.5 / 3 large) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) |
| native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| English words in pt-BR text | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| modal centered (desktop/tablet) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | n/a |
| API flag booking.isPrepaidEnabled matches mode | PASS (true) | PASS (true) | PASS (true) | PASS (true) |
| check-in click applied, check-out click applied | PASS (true/true / after start: seg, 7 jun → saída) | PASS (true/true / after start: sex, 4 jun → saída) | PASS (true/true / after start: dom, 13 jun → saída) | PASS (true/true / after start: ter, 22 jun → saída) |
| check-out stays after pick (no fixed nights): range with 3 noites | PASS (seg, 7 jun → qui, 10 jun · 3 noites // +1.5s: seg, 7 jun → q) | PASS (sex, 4 jun → seg, 7 jun · 3 noites // +1.5s: sex, 4 jun → se) | PASS (dom, 13 jun → qua, 16 jun · 3 noites // +1.5s: dom, 13 jun →) | PASS (ter, 22 jun → sex, 25 jun · 3 noites // +1.5s: ter, 22 jun →) |
| "Enviar pedido" enabled with check-out picked | PASS (true) | PASS (true) | PASS (true) | PASS (true) |
| copy ON: intro says dates are held until payment deadline | PASS (É um pedido de pré-reserva: com o valor definido, as datas f) | PASS (É um pedido de pré-reserva: com o valor definido, as datas f) | PASS (É um pedido de pré-reserva: com o valor definido, as datas f) | PASS (É um pedido de pré-reserva: com o valor definido, as datas f) |
| copy ON: no "a equipe confirma o valor / nada é cobrado agora / Nenhum pagamento é feito aqui" | PASS (false) | PASS (false) | PASS (false) | PASS (false) |
| [calendário aberto] interactive pairs overlap or gap < 4px | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [calendário aberto] text wrapping inside buttons/suffixes | **FAIL** (2) | **FAIL** (2) | **FAIL** (2) | **FAIL** (2) |
| [calendário aberto] fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [calendário aberto] modal scrollWidth <= clientWidth | PASS (560/560) | PASS (560/560) | PASS (560/560) | PASS (375/375) |
| [calendário aberto] disabled-state contrast >= 3:1 | PASS (4.79) | PASS (4.79) | PASS (4.79) | PASS (4.79) |
| [calendário aberto] text contrast AA (4.5 / 3 large) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) |
| [calendário aberto] native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [calendário aberto] leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [calendário aberto] English words in pt-BR text | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [calendário aberto] modal centered (desktop/tablet) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | n/a |
| submit (ON) with picked check-out | PASS (201 {"data":{"code":"RES-7ETQB","status":"awaiting_payment",) | n/a | n/a | n/a |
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
| disabled-state contrast >= 3:1 | PASS (4.79) | PASS (4.79) | PASS (4.79) | PASS (4.79) |
| text contrast AA (4.5 / 3 large) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) |
| native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| English words in pt-BR text | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| modal centered (desktop/tablet) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | n/a |
| API flag booking.isPrepaidEnabled matches mode | PASS (false) | PASS (false) | PASS (false) | PASS (false) |
| check-in click applied, check-out click applied | PASS (true/true / after start: sex, 6 ago → saída) | PASS (true/true / after start: ter, 3 ago → saída) | PASS (true/true / after start: qui, 12 ago → saída) | PASS (true/true / after start: sáb, 21 ago → saída) |
| check-out stays after pick (no fixed nights): range with 3 noites | PASS (sex, 6 ago → seg, 9 ago · 3 noites // +1.5s: sex, 6 ago → se) | PASS (ter, 3 ago → sex, 6 ago · 3 noites // +1.5s: ter, 3 ago → se) | PASS (qui, 12 ago → dom, 15 ago · 3 noites // +1.5s: qui, 12 ago →) | PASS (sáb, 21 ago → ter, 24 ago · 3 noites // +1.5s: sáb, 21 ago →) |
| "Enviar pedido" enabled with check-out picked | PASS (true) | PASS (true) | PASS (true) | PASS (true) |
| copy OFF: intro keeps "a equipe confirma a data e o valor ... Nenhum pagamento é feito aqui" | PASS (É um pedido de pré-reserva: a equipe confirma a data e o val) | PASS (É um pedido de pré-reserva: a equipe confirma a data e o val) | PASS (É um pedido de pré-reserva: a equipe confirma a data e o val) | PASS (É um pedido de pré-reserva: a equipe confirma a data e o val) |
| copy OFF: no deposit/hold promise ("Sinal de R$", "reservadas para você") | PASS (false) | PASS (false) | PASS (false) | PASS (false) |
| [calendário aberto] interactive pairs overlap or gap < 4px | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [calendário aberto] text wrapping inside buttons/suffixes | **FAIL** (2) | **FAIL** (2) | **FAIL** (2) | **FAIL** (2) |
| [calendário aberto] fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [calendário aberto] modal scrollWidth <= clientWidth | PASS (560/560) | PASS (560/560) | PASS (560/560) | PASS (375/375) |
| [calendário aberto] disabled-state contrast >= 3:1 | PASS (4.79) | PASS (4.79) | PASS (4.79) | PASS (4.79) |
| [calendário aberto] text contrast AA (4.5 / 3 large) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) | PASS (min 6.90) |
| [calendário aberto] native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [calendário aberto] leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [calendário aberto] English words in pt-BR text | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| [calendário aberto] modal centered (desktop/tablet) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | PASS (dx=0.0 dy=0.0) | n/a |
| submit (OFF) with picked check-out | PASS (201 {"data":{"code":"RES-8PVTA","status":"pending","hold":nu) | n/a | n/a | n/a |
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
| disabled-state contrast >= 3:1 | PASS (6.64) | PASS (6.64) | PASS (6.64) | PASS (6.64) |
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
| disabled-state contrast >= 3:1 | PASS (6.64) | PASS (6.64) | PASS (6.64) | PASS (6.64) |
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
| disabled-state contrast >= 3:1 | PASS (6.64) | PASS (6.64) | PASS (6.64) | PASS (6.64) |
| text contrast AA (4.5 / 3 large) | PASS (min 6.11) | PASS (min 6.11) | PASS (min 6.11) | PASS (min 6.11) |
| native controls (select/date/number/file/checkbox/radio) | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| leaked technical labels | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| English words in pt-BR text | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| footer flush at end of page/scroll area | PASS (footerBottom=900 expected=900) | PASS (footerBottom=860 expected=860) | PASS (footerBottom=1024 expected=1024) | PASS (footerBottom=812 expected=812) |
| card: interactive pairs overlap or gap < 4px | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| card: text wrapping inside buttons/suffixes | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| card: fields/buttons scrollWidth <= clientWidth | PASS (0) | PASS (0) | PASS (0) | PASS (0) |
| card: disabled-state contrast >= 3:1 | PASS (6.64) | PASS (6.64) | PASS (6.64) | PASS (6.64) |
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
