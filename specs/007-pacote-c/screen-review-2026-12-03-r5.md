# Revisao de telas e usabilidade, 2026-12-03 (rodada 5, spec 007, Pacote C)

Revisor independente (feature-review.md, secao 10.2). Nao escrevi o codigo. Nenhum arquivo de produto foi alterado e nada foi commitado; so este relatorio e `screen-review-r5/` (nao rastreados). Reavalia o commit `5296717` (N3: dialogos de reserva do site com rolagem lateral a 360/375). O HEAD avancou durante a revisao para `89c154f` (T3.1: conexao do Asaas, aba "Pagamento" da empresa); construi e medi a partir dele.

## Veredito resumido

| Item pedido | Veredito | Observacao |
|---|---|---|
| N3: dialogos de reserva de hospedagem (Suite 101 com Opcionais, Quarto Familia, Quarto Duplo, Loft) sem rolagem lateral, em 360, 375, 768, 1150, 1366, claro e escuro | **APPROVED** | 4 pacotes x 10 combinacoes x 5 estados (inicial, acordeoes abertos, erro de validacao, sucesso, erro do servidor 409), todos com 0 reprovacoes. Suite 101: `.checkout-body` 375/375 e 360/360 (era 451) |
| Dialogo "Reservar data" do espaco (acompanhantes e boas-vindas expandidos) | **APPROVED** | mesmas 10 combinacoes e 5 estados, 0 reprovacoes |
| Dialogo "Pedir orcamento" (evento, via detalhe do espaco) | **APPROVED** | 10 combinacoes, 0 reprovacoes (erro do servidor simulado, ver "Limites") |
| Dialogo "Reservar mesa" (3 passos + sucesso + erro) | **FAILED, 1 achado (N5)** | em 360 e 375 a faixa de categorias do passo "Pratos" rola para o lado (441/335 e 441/320); o chip "Bebidas" fica fora da tela. Em 768, 1150 e 1366: 0 reprovacoes |
| Area do hospede: dialogos Acompanhantes, Pedir pratos, Trocar data | **APPROVED** | 10 combinacoes cada, 0 reprovacoes (estado inicial, acordeoes abertos, apos enviar) |
| Area do hospede: pagina "Minha conta" e aba Perfil com a pre-reserva pendente | **FAILED, 1 achado novo (N4)** | cartao da pre-reserva a 360 e 375 mais largo que a tela (395/341), chip de status cortado |
| Layout de desktop inalterado em relacao a rodada 4 | **APPROVED** | dialogo 560 px, centralizado, mesmos blocos; comparado com `screen-review-r4/01-site-resumo-de-por-1366.png` |
| Painel a 375 (varredura de rolagem lateral em filhos) | **APPROVED com observacoes** | so rolagens laterais deliberadas (abas, tabelas). Nenhum filho rola por acidente |
| Nova aba Empresa > Pagamento (T3.1) | **APPROVED com observacao** | sem rolagem lateral propria; 768/1150/1366: campos de 42 px e botao "Salvar conexao" de 42 px (SDK, igual ao informado) |

Reprovados: **N4** e **N5**, ambos fora do que `5296717` mexeu (nao sao regressao dele) e ambos na mesma familia do N3: conteudo `nowrap`/faixa que passa da largura de um telefone.

## N4 (NOVO): cartao de pre-reserva em "Minha conta" corta o chip de status (FAILED)

- **Onde**: `/conta`, cartao `article.stay-card` de uma pre-reserva pendente (Quarto Duplo "Pre-reserva (aguardando confirmacao)"), 360 e 375, claro e escuro; 768 e acima passam.
- **Medida**: `article.stay-card` `scrollWidth 395 / clientWidth 341` (375) e `395/326` (360). `div.stay-body`, `div.stay-top`, `p.stay-line` e `img` terminam em x=396 a 412, com a tela em 375. `span.status-chip.is-pending` tem 286 px com `white-space: nowrap` e termina em x=396.
- **Efeito**: o chip fica cortado na borda do cartao ("Pre-reserva (aguardando confirmac"), e a foto e as linhas ficam 37 px mais largas que a area visivel do cartao. O cartao de reserva confirmada ("Confirmada") nao sofre, porque o chip e curto.
- **Causa provavel** (nao editei fonte): grid/flex do `.stay-top` com trilha `auto` sobre chip `nowrap`, a mesma cadeia do N3 (`minmax(0, 1fr)` e `min-width: 0` no filho).
- Evidencia: `screen-review-r5/conta-overflow-card-375.png`, `conta-pagina-claro-375.png`, `conta-pagina-claro-360.png`.

## N5 (NOVO): faixa de categorias do passo "Pratos" rola para o lado em telefone (FAILED, decisao do dono)

- **Onde**: dialogo "Reservar mesa", passo 2 "Pratos", `div.day-chips[aria-label="Categorias do cardapio"]`, 360 e 375, claro e escuro. `table-booking.css:94`: `.dish-toolbar .day-chips { flex-wrap: nowrap; overflow-x: auto }`.
- **Medida**: `441/335` (375) e `441/320` (360). Em 375 "Doces" fica cortado ao meio e "Bebidas" (x 370 a 461) fica fora da tela, sem barra de rolagem visivel.
- E deliberado (carrossel de chips), mas por regra literal (todo filho que rola tem `scrollWidth <= clientWidth`) reprova, e a categoria "Bebidas" so aparece por arrastar. Sugestao: quebrar linha em telefone, como ja faz em largura maior (`table-booking.css:96`), ou aceitar como excecao registrada.
- Evidencia: `screen-review-r5/table-3-pratos-claro-375.png`.

## Resultado por tela (medida por JS; 360, 375, 768, 1150, 1366; claro e escuro)

Cada estado roda: pagina e todo filho com rolagem (`scrollWidth <= clientWidth`), contenedores com `overflow: hidden` que cortam de lado, nenhum elemento visivel alem da borda da tela, alvos de toque >= 44 px (<= 480 px), pares de controles com folga >= 4 px verificados com o elemento rolado a vista (cada elemento do par centralizado, e os dois visiveis e acessiveis por `elementFromPoint`), quebra de texto dentro de botoes/campos/sufixos, caixa do dialogo dentro da tela. Estados: inicial; acordeoes abertos (acompanhantes e surpresa de boas-vindas; "Opcionais" ja aberto); erro de validacao (enviar vazio), antes e depois de rolar o erro a vista; sucesso, antes e depois de rolar ao fim; erro do servidor (409 de identidade).

| Tela | Combinacoes (largura x esquema) | Com reprovacao | Veredito |
|---|---|---|---|
| Reservar: Suite 101 (Opcionais) | 10 | 0 | APPROVED |
| Reservar: Quarto Familia | 10 | 0 | APPROVED |
| Reservar: Quarto Duplo | 10 | 0 | APPROVED |
| Reservar: Loft | 10 | 0 | APPROVED |
| Reservar data do espaco | 10 | 0 | APPROVED |
| Pedir orcamento | 10 | 0 | APPROVED |
| Reservar mesa (passos Mesa, Pratos, Revisar, sucesso, erro) | 10 | 4 (360 e 375, claro e escuro: N5) | FAILED (N5) |
| Conta: dialogo Acompanhantes | 10 | 0 | APPROVED |
| Conta: dialogo Pedir pratos | 10 | 0 | APPROVED |
| Conta: dialogo Trocar data | 10 | 0 | APPROVED |
| Conta: pagina e aba Perfil | 10 cada | 4 cada (360 e 375, claro e escuro: N4) | FAILED (N4) |
| Painel (10 telas + modal da reserva + Empresa > Pagamento) | 5 larguras (claro) | ver abaixo | APPROVED com observacoes |

(Tabelas completas por tela e combinacao: `screen-review-r5/tabelas-completas.md`. Cada linha de reprovacao traz o elemento e as medidas.)

Notas das medidas dos dialogos:

- Suite 101 (fonte do N3): `.checkout-body` agora 375/375, 360/360 e 560/560 acima de 640 px. Em todos os 6 dialogos do site e nos 3 da area do hospede, nenhum filho que rola tem `scrollWidth` maior que `clientWidth`; nenhum elemento passa da borda; alvos de toque >= 44 nos 2 telefones; 0 pares com folga < 4 px quando rolados a vista.
- Os pares reportados pelo protocolo anterior (rodada 13) entre o gatilho do acompanhante e "Continuar" no dialogo de mesa nao aparecem mais: agora cada par e re-medido com o elemento centralizado, e nada fica abaixo de 4 px.
- Informativo: o texto das datas ("sex, 11 dez -> dom, 13 dez . 2 noites") e truncado com reticencias no campo "Datas" a 360/375 (`text-overflow: ellipsis`, truncamento esperado, nao e quebra nem rolagem).
- Falso positivo descartado: contenedor `.visually-hidden` (1 px) contava como "corte lateral"; excluido do teste depois de conferir que e texto so para leitor de tela.

## Layout de desktop inalterado

Dialogo "Reservar" (Suite 101, datas sugeridas) a 1366: caixa 560 x 810 em x=403, campos de 520 px (`#portalPackage` 48, `#portalDates` 52, `#guestName` 49 de altura), mesmo cartao "Valor: de R$ 2.000 por R$ 1.600" e mesmos blocos de `screen-review-r4/01-site-resumo-de-por-1366.png` (capturas lado a lado: largura, posicao e espacamento iguais). 1150: caixa 560 x 774 em x=295; 768: 560 x 922 em x=104; `.checkout-body` 560/560 nas tres. Capturas: `screen-review-r5/desktop-suite-inicial-{1366,1150,768}.png`.

## Painel

10 telas (Inicio, Reservas, Calendario, Pacotes, Clientes, Campanhas, Perfil, Usuarios, Empresa, Conversas), modal da reserva e Empresa > Pagamento, 360, 375, 768, 1150 e 1366, com as mesmas verificacoes. Todo filho que rola para o lado foi listado e classificado:

| Elemento | Larguras | Classificacao |
|---|---|---|
| `nav.tabs.catalog-tabs` (Pacotes) 1043/336 | 360 a 1150 | faixa de abas rolavel deliberada |
| `div.tabs` "Secoes da empresa" 884/336 (inclui a nova aba Pagamento) | 360 a 1150 | faixa de abas rolavel deliberada; a aba escolhida e trazida a vista (conferido com Pagamento ativa: as abas anteriores ficam fora a esquerda) |
| `div.acp-table-wrap` (Campanhas) 864/292, `table-wrap.data-table-wide` (Reservas, modal) 883/870 | 360 a 1150 | tabela larga em contenedor proprio de rolagem, deliberado |

Nenhuma rolagem lateral acidental, nenhum conteudo cortado por `overflow` fora desses 3 padroes. Itens que o novo teste tambem lista e que **nao sao desta rodada** (iguais aos achados incidentais anteriores a branch, fora do diff da spec 007): barra de navegacao com 2 px entre links, `user-name` 91x24, `user-signout` 36x36 e `user-avatar-button` 40x40 a 375, botao `cv-workspace-toggle` de 30 px, `acp-sort` 19 px (campanhas), e os cartoes de reserva e de clientes que o teste de "quebra de texto" sinaliza porque o nome e a descricao quebram de proposito dentro do cartao.

Aba **Empresa > Pagamento** (T3.1): em 375 e 360 sem controle menor que 44 px alem do rodape; em 768, 1150 e 1366 `input#apy-provider-apiKey` e `input#apy-provider-webhookToken` com 42 px e `button "Salvar conexao"` com 42 px (SDK, como informado). O botao "Desconectar" so aparece com conexao feita; nao a conectei (nao ha chave do Asaas de revisao, e gravar credencial em ambiente compartilhado e dado), entao o botao de 36 px nao foi medido.

## Limites

- **Quote com erro do servidor**: a API de pedido de orcamento nao tem conflito de identidade (mesmo e-mail com outro telefone volta 201), entao o estado de erro foi produzido interceptando a rota com o corpo 409 real do `GUEST_IDENTITY_CONFLICT`; a medida e do layout do erro, nao do servidor. Marcado na linha de setup.
- Erro de validacao do dialogo de mesa e medido no passo 1 (campos vazios); o erro do passo 3 (aceite da privacidade) aparece na captura/medida do passo "Revisar" antes do aceite.
- Pre-reserva paga ficou como estava (LIGADA). "Trocar data" da reserva fixa de Joana esta desabilitada de proposito; o dialogo foi medido num segundo cartao (pre-reserva pendente criada para a revisao).
- Medi o dialogo com contas e datas de 2027; datas que o pacote recusa (Suite 101 so aceita algumas chegadas) fazem o script tentar outras: nao e defeito.

## Ambiente

- Worktree `reservada-wt/pacote-c`, branch `feat/pacote-c`, HEAD `89c154f`. `bun run build` do painel e do site a partir do HEAD; `bun install` sem mudancas.
- Migrations: o HEAD trouxe a 54a migration. Verifiquei `DATABASE_URL=postgres://reservada:reservada@localhost:5442/reservada_pacote_c_review` (confirmado por `process.env` sob `--env-file=envs/env.dev`, que nao a sobrescreve) **antes** de rodar `src/infra/database/migrate.ts`; 54 de 54 no banco de revisao. O banco `reservada` (desenvolvimento) nao foi tocado.
- APIs do worktree nas portas 4210 a 4213 (quatro processos em paralelo, cada um com limitador proprio), sempre com o banco de revisao; mais de uma vez outro agente derrubou a API com `pkill -f "src/main.ts"` (avisado pelo coordenador): reiniciei e **repeti** tudo o que rodou depois da queda (mesa em 1150 e 1366, quote, lodging 768); nenhuma carga em branco ou recusada conta como resultado. Todas encerradas por PID no fim.
- Dados criados so no banco de revisao: reservas `Revisor Cinco` (apagadas por SQL de `Revisor%` ao fim e entre lotes), uma pre-reserva do Quarto Duplo para a conta Joana (mantida: e a que expoe o N4), contas de hospede de teste `r5-*@example.test`.
- Playwright headless (Chromium) em 1366x900, 1150x860, 768x1024, 375x812 e 360x800. Nenhum `chrome-headless-shell` meu restou; os que aparecem em `ps` pertencem a outro agente (`seat-shots.tmp.mjs`) e nao foram tocados.
- Scripts (fora do repositorio): `/tmp/claude-1000/r5work/` (hospedagem e espaco: `run.mjs`, `chk.mjs`), `/tmp/claude-1000/r5b/` (orcamento e mesa: `run2.mjs`; painel: `panel5.mjs`), `/tmp/claude-1000/r5c/` (area do hospede: `account.mjs`), `/tmp/claude-1000/compile.mjs`.
- Capturas: `specs/007-pacote-c/screen-review-r5/` (375, 360 e 1366 claro; 375 escuro).
