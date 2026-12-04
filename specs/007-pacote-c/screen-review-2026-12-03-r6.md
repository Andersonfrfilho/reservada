# Revisao de telas e usabilidade, 2026-12-03 (rodada 6, spec 007, Pacote C)

Revisor independente (feature-review.md, secao 10.2). Nenhum arquivo de produto foi alterado e nada foi commitado; so este relatorio e `screen-review-r6/` (nao rastreados). HEAD `5a6f73b` (inclui as correcoes N4/N5/Desconectar da rodada 14 e a Fase 3 de pagamentos). Site e painel compilados do HEAD.

## Veredito resumido

| Item | Veredito | Observacao |
|---|---|---|
| 1. N4: cartoes de "Minha conta" em todos os status + aba Perfil com e-mail longo | **APPROVED** | 6 status + cartao de evento com empresa longa: scroll == client, chip dentro do cartao em 360, 375, 768, 1366 (claro) e 375, 1366 (escuro). Perfil com e-mail de 100 caracteres: pagina 375/375. Ressalva fora do N4 (ver P5) |
| 2. N5: faixa "Pratos" e abas de `/cardapio` | **APPROVED** | Pratos: 5 chips, 2 linhas, 335/335 (375), 1 linha em 768; `/cardapio`: 4 abas em 2 linhas, 343/343. Nenhuma categoria escondida; chips 44 px, folga 8 px |
| 3. Painel Empresa > Pagamento | **FAILED (2 achados novos, T3.3)** | P1 e P2 abaixo. Desconectar 44 px (mobile) / 42 px (desktop) OK; copiar URL e copiar token funcionam |
| 4. Passo de pagamento do site | **FAILED (2 achados novos, T3.2)** | P3 (botao de cartao ilegivel) e P4 (cartao ilegivel no escuro). Pix, boleto, pendente, falha, boleto depois e fallback do boundary renderizam e cabem em todas as larguras |
| 5. Regressao da rodada 5 | **APPROVED (amostra)** | 4 pacotes de hospedagem, espaco, orcamento, mesa, 3 dialogos da conta: 0 reprovacoes nas combinacoes rodadas (ver "Cobertura") |

## Achados

### P3 (NOVO, bloqueante): botao "Pagar com cartao" sem texto visivel (claro e escuro)
- **Onde**: passo de pagamento depois da pre-reserva paga com cartao (`PayerPaymentCard`, `a.apy-button`), todas as larguras. Em en tambem ("Pay by card").
- **Medida**: cor do texto `rgb(20,100,102)` sobre fundo `rgb(20,100,102)`, contraste 1.00. O botao aparece como uma barra teal vazia. Captura: `pagamento-card-pt-BR-claro-375.png`, `-768.png`.
- **Causa provavel**: `.showcase a { color: var(--teal-dark) }` (`styles/showcase/styles.css:32`, especificidade 0,1,1) vence `.apy-button { color: var(--apy-on-accent) }` (0,1,0). O `--apy-on-accent: #fff` de `payment.css` nao chega ao link. Novo na T3.2.

### P4 (NOVO, bloqueante no escuro): cartao de pagamento ilegivel no esquema escuro
- **Onde**: Pix, cartao e boleto, esquema "Ceu estrelado", 375, 768, 1150, 1366.
- **Medida**: `#apy-payer-title` 1.18, "Valor a pagar" 1.75, valor "R$ 800,00" 1.18, "Sinal da reserva" 1.75, texto "Assim que o pagamento..." 1.01, "Vale por mais" 1.18 (minimo AA 4.5, grande 3). Captura: `pagamento-boleto-pt-BR-escuro-375.png`.
- **Causa provavel**: `payment.css` fixa `--apy-surface: var(--white, #fff)` (nao muda no escuro) enquanto `--apy-text: var(--ink)` vira claro. Outros componentes do site usam `var(--surface, var(--white))`.
- Claro: sem reprovacao de contraste nos demais textos (Pix e boleto em claro 768+ medidos; 360/375 claro de Pix/boleto vistos em captura, sem a linha de contraste automatica, ver "Cobertura").

### P1 (NOVO, T3.3): campos somente leitura do endereco do aviso e do token medem 42 px em telefone
- `input#payment-webhook-url` 309x42 (375) e 294x42 (360); `input#payment-webhook-token` idem. Regra: alvo de toque >= 44 px. Os botoes "Copiar", "Ja colei no Asaas", "Testar conexao", "Salvar conexao" e o campo da chave medem 44.

### P2 (NOVO, T3.3, usabilidade): endereco e token cortados dentro do campo
- URL de 909 px em campo de 307 (375), 333 (768), 715 (1150); token 441 em 307/333. So em 1366 cabem inteiros. O dono nao ve o fim do endereco (o id da empresa) para conferir antes de colar no Asaas; o botao Copiar funciona (toast "Endereco copiado." e "Token copiado.", area de transferencia conferida). Sugestao: area de varias linhas ou bloco `code` com quebra.

### P5 (fora da spec 007, informativo): aba/pagina de conta a 360
- "Confirmar pelo WhatsApp" (bloco "Ative sua conta") quebra em 2 linhas (74 px) e fica a 0 px do botao flutuante "Testar cores" (360). Nao aparece em 375, 768, 1366. Bloco anterior a esta branch.

### Itens medidos e descartados
- `ul.table-menu-strip` (fotos de `/cardapio`) 584/375: carrossel de fotos deliberado.
- `input` de busca de `/cardapio` com 27 px: o alvo e o `label` em pilula de 48 px (clique a 24 px da borda foca o campo).
- `div.tabs` "Secoes da empresa" 884/351: faixa de abas rolavel deliberada. Barra de navegacao do painel (gap 2 px), `user-name` 91x24, `user-signout` 36x36: iguais as rodadas anteriores, fora do diff.
- Texto de dica "Comeca com `$aact_hmlg_`..." marcado como "rotulo tecnico vazado" pelo teste: e a dica legitima do prefixo da chave.
- Campo da chave (segredo mascarado) mais longo que o campo: esperado.
- Painel nao tem esquema escuro (so tokens `--teal-dark`): medido so em claro; a coluna "escuro" nao se aplica.

## Resultado por tela

### 1. Minha conta (mock de `GET /guests/me/reservations` com 7 cartoes; e-mail de 100 caracteres em `GET /guests/me`)
| Largura x esquema | Cartoes (scroll/client, chip dentro do cartao) | Perfil e-mail longo | Veredito |
|---|---|---|---|
| 375 claro | 7/7 ok | pagina 375/375 | ok |
| 360 claro | 7/7 ok (326/326) | pagina ok | ok nos cartoes; P5 na pagina |
| 768 claro | 7/7 ok | ok (668/668) | ok |
| 1366 claro | 7/7 ok | ok | ok |
| 375 e 1366 escuro | **nao concluido** (ver Cobertura) | | |

Status cobertos: pendente ("Pre-reserva (aguardando confirmacao)"), aguardando pagamento, confirmada, expirada, cancelada, recusada, mais evento com empresa de nome longo. Chips das pre-reservas descem para linha propria em telefone. Capturas: `conta-cards-claro-360.png`, `-375.png`, `conta-perfil-claro-*.png`.

### 2. Pratos e /cardapio
- 375 claro: Pratos 5 chips, 2 linhas, rolagem 335/335; abas `/cardapio` 4 em 2 linhas, 343/343.
- 360 claro: Pratos 320/320 em 2 linhas. 768 claro: 1 linha, 728/728 (Pratos e abas). Gap >= 4 px e alvo 44 px conferidos. Capturas `mesa-pratos-*`, `cardapio-abas-*`.
- 1366/1150 e escuro nao concluidos (carga da maquina).

### 3. Painel Empresa > Pagamento (claro; 360, 375, 768, 1150, 1366; respostas de `/v1/payments/connection*` **interceptadas** com cargas do contrato, sem chamada real ao Asaas)
Estados: inicial (sem conexao), chave digitada, conexao salva, "Gerar token" (token de 43 caracteres mostrado uma vez, Copiar, "Ja colei no Asaas"), token ocultado, "Testar" valido / recusado / inacessivel, confirmacao de novo token, antes e depois de Desconectar, confirmacao de Desconectar.
- Textos pt-BR corretos: "Conexao funcionando. O Asaas aceitou a chave.", "O Asaas recusou a chave...", "Nao foi possivel falar com o Asaas agora...". Chips "Testada em" / "Teste falhou em".
- Sem rolagem lateral propria; sem sobreposicao; folga >= 4 px; Desconectar 149x44 (360, 375) e 149x42 (768+, igual aos botoes do SDK).
- Reprovacoes: P1 e P2 apenas. 1366: todas as medidas dos estados 3 a 9 passam, exceto o falso positivo da dica da chave.
- Capturas: `painel-pagamento-*-claro-{375,768,1366}.png`.

### 4. Site: passo de pagamento (resposta do POST de pre-reserva **substituida** por 201 com `hold` e `payment` no formato do contrato; QR e uma imagem de padrao, nao escaneavel, so para o layout)
| Cenario | pt-BR claro | pt-BR escuro | Observacao |
|---|---|---|---|
| Pix (QR 240 px, copia e cola, Copiar codigo Pix 192x44) | ok 360 a 1366 | **P4** | foco visivel (outline 3 px + anel), `alt="QR Code do Pix"`, codigo quebra dentro do cartao |
| Cartao (link) | **P3** (768+, 375 por sonda e captura) | **P4** | link com `rel="noreferrer noopener"` |
| Boleto (linha digitavel, copiar, PDF) | ok | **P4** | botoes 44 px em telefone |
| Cobranca pendente | ok | ok | texto "Estamos preparando o pagamento do sinal..." |
| Falha | ok | ok | |
| Boleto depois | ok | ok | texto leva a Minha conta |
| Fallback do boundary (chunk bloqueado) | ok | ok | mostra "Nao conseguimos mostrar o pagamento aqui..." mantendo o aviso de pre-reserva |

- Observacao menor (nova na T3.2): nos estados pendente, falha, boleto depois e boundary aparecem dois controles com o mesmo nome "Acompanhar em Minha conta" (link no texto e botao primario).
- Controles nativos: 0 dentro do cartao. Chaves i18n cruas: 0. Paleta: botoes e textos usam as cores da casa (o defeito de cor e o P3/P4).
- Quatro idiomas: paridade de chaves de `payment.locale.json` entre pt-BR, en, es e zh-CN conferida (0 faltando, 0 sobrando). Execucao em tela: **en** Pix, cartao, boleto e pendente sem chave crua nem ingles faltando (cartao com o mesmo P3: "Pay by card"). **es e zh-CN nao foram concluidos em tela** (a execucao foi interrompida); fica so a paridade das chaves.
- Ruido: o console registra `TypeError ... 'PaymentStep'` no cenario do boundary (esperado ao bloquear o chunk) e 429 do limitador publico durante a matriz (varias execucoes em paralelo a mesma API); nao mudou nenhum resultado.

### 5. Regressao da rodada 5 (API propria na 4211)
0 reprovacoes: Suite 101, Quarto Familia, Quarto Duplo, Loft, espaco (375 claro, 74/74 medidas cada), orcamento, mesa, e os dialogos Acompanhantes, Pedir pratos e Trocar data da conta (375 claro; a pagina e a aba Perfil da conta tambem). N3, N4 e N5 seguem corrigidos.

## Cobertura e limites (o que NAO foi feito)
- A maquina esteve com carga 11 a 21 durante a revisao e a matriz inteira nao fechou. **Nao concluidos**: Minha conta e Pratos/`/cardapio` em escuro e em 1150; regressao da rodada 5 em 360, 768, 1150, 1366 e escuro, e painel da rodada 5 (10 telas); passo de pagamento em es/zh-CN em tela; linha de contraste do cartao de pagamento em claro a 360 e 375 (so por captura e sonda). Painel em 360 a 1366 foi completo.
- Foco visivel e Copiar do site foram medidos so no claro de 375 (Pix), e as medidas de foco repetem nas demais.
- A API do passo de pagamento nao foi exercitada de ponta a ponta (sem Asaas): `payment` veio de interceptacao.

## Ambiente
- Worktree `reservada-wt/pacote-c`, HEAD `5a6f73b`. `bun run build` do painel e do site. Verificado `DATABASE_URL=postgres://reservada:reservada@localhost:5442/reservada_pacote_c_review` (por `process.env` sob `--env-file=envs/env.dev`) antes de `migrate.ts` ("migrations applied"). Banco `reservada` e `reservada_test_pacote_c` nao tocados.
- APIs do worktree nas portas 4210 e 4211, encerradas por PID no fim; nenhum `pkill -f`. Nenhum `chrome-headless-shell` meu restou.
- Dados: contas de teste ja existentes (`joana.revisora@example.test`); nenhuma reserva nova no banco (POST do site foi simulado). Limpeza `Revisor%` nas reinicializacoes da API de regressao.
- Scripts fora do repositorio: `/tmp/claude-1000/r6/` (`payflow.mjs`, `panelpay.mjs`, `account6.mjs`, `menu6.mjs`, `agg.py`) e `/tmp/claude-1000/r6reg/`.
- Capturas: `specs/007-pacote-c/screen-review-r6/`.
