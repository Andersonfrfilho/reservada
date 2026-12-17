# Revisão de telas: NFS-e (painel Fiscal, notas da reserva, site Minha conta, e-mail)

Revisor: agente separado de quem escreveu. Playwright (chromium local) contra `make api` em localhost:4100, empresa Reservada, emissor FALSO (linhas semeadas no banco, nada de certificado nem rede do governo). Medidas por JS (`audit.js` no scratchpad do revisor). Prints em `evidencia-telas-nfse/` (28 arquivos, só o `site-notas-375.png` foi aberto).

## Resultado por tela

| Tela | 1366 | 1150 | 768 | 375 | Veredito |
|---|---|---|---|---|---|
| Painel Empresa > Fiscal | selects colados (gap 0) e sem rótulo visível | idem | idem + texto do Regime quebra em 2 linhas | idem; CLS 0,074 | REPROVADO |
| Painel reserva > Notas fiscais | ok; CLS 0,017 | CLS 0,022 | CLS 0,066 | CLS 0,074 | APROVADO com ressalva (pop-in sem skeleton) |
| Site Minha conta > notas | ok | CLS 0,028 | CLS 0,063 | CLS 0,130 (>0,1) | REPROVADO (sem piscar + sem pílula/título) |
| E-mail guest-invoice-issued (pt, en, es, zh-CN) | ok, sem overflow | n/m | n/m | sem overflow; 6 links de rodapé < 44 px | APROVADO com ressalvas |

Medidas que passaram em todos os tamanhos: `scrollWidth ≤ clientWidth` na página e nos campos; zero controle nativo; alvos de toque ≥ 44 px nos botões das duas telas (as 3 telas); nenhum par de botões sobreposto nas notas (painel e site); contraste de texto ≥ 4,5:1 (única exceção abaixo); desabilitado ≥ 3:1 e visualmente distinto (Salvar 5,22, Emitir a nota 5,22, Testar conexão ~3,7, Receber minha nota 4,78); campos empilhados no celular (1 coluna, largura 309/331 px); alturas de campo iguais (48 px painel; 49 a 50 px site).

Fluxos testados de ponta a ponta:
- Painel: Salvar mostra toast "Dados fiscais salvos."; Testar conexão sem certificado mostra toast de erro (sem rede); trocar para Produção mostra o aceite, desabilita Salvar e Testar. Emitir de novo, Emitir a nota (CPF/CNPJ, campo limpa após o envio) e baixar PDF/XML dão toast; downloads corretos (`nfse-42.pdf`, `.xml`). Emitir de novo e taker-document foram interceptados (stub) para não disparar emissão real.
- Site: PDF e XML baixam sem sair da página; botão desabilitado com campo vazio; CPF diferente da conta devolve 400 real com mensagem "O CPF não confere com o da sua conta."; sucesso (stub) mostra "Pronto, estamos emitindo a sua nota."; CPF não fica no DOM depois do envio.
- Textos: sem chave de i18n vazada em pt, en, zh (e es 1366); traduções presentes. `price-approx` ("≈ $216") dá contraste 3,99:1 em en/es/zh (precisa 4,5).

## Defeitos priorizados

1. ALTO. `apps/frontend-panel/src/pages/company/FiscalSection.tsx:82,85,87`: os três `SelectMenu` (Ambiente, Simples, Regime) não têm rótulo visível (a prop `label` só vira `aria-label`, `ui/SelectMenu.tsx:81`); o valor aparece sozinho. Quebra a regra "rótulo em cima de todos". No Regime o texto do valor já carrega o rótulo ("Regime de apuração: federal e municipal pelo Simples") e quebra em 2 linhas a 768 e 375.
2. ALTO. Mesmo arquivo: Simples e Regime se tocam (gap 0 px, 697 a 745 e 745 a 793 a 375), e Ambiente encosta no campo seguinte (gap 0). Os campos de texto têm 14 px entre si. Envolver em `Field`/grupo com espaçamento.
3. ALTO (sem piscar). `apps/frontend-site/src/showcase/components/StayInvoices.tsx` (skeleton fixo de 48 px, bloco final de 344 px a 1366 e 394 px a 375): CLS 0,130 a 375 e 0,063 a 768, com 4 notas. O skeleton não tem o tamanho final, o cartão pula. Painel (`ReservationInvoices.tsx:68`): devolve `null` enquanto carrega e o bloco entra depois (CLS 0,017 a 0,074); falta skeleton. Na Fiscal, `LoadingState` troca por conteúdo (CLS 0,06 a 0,07 em 768/375).
4. MÉDIO. Site `StayInvoices.tsx`: status sem pílula e sem cor (só ícone de relógio/check e texto), sem título visível (o "Nota fiscal" é só `aria-label` num `div` sem role), nota autorizada aparece por último e várias notas ficam sem separação; erro do CPF e "não emitida" usam o ícone de relógio (`StayInvoices.tsx:32,70`). O download usa `window.location.assign` (linha ~49): 404, 429 ou sessão vencida navegam para o JSON de erro, sem feedback (vi 429 do limite de 20 por 10 min durante os testes).
5. MÉDIO. Mensagem do teste de conexão (`invoices.routes.ts`, "Preencha o município, o código de tributação e o certificado antes de testar") sai mesmo com município e código preenchidos; só faltava o certificado. Diz o que não falta.
6. BAIXO. Painel: "Emitindo" e "Falta o CPF ou CNPJ" usam o mesmo âmbar (duas situações diferentes, mesma cor). E-mail: 6 links do rodapé com altura < 44 px a 375 (rodapé compartilhado, não do modelo da nota); espanhol mistura "Su factura/puede" (usted) com "Recibes" (tú) no rodapé; o aviso de homologação fica em português nos 4 idiomas (padrão do produto).

## E-mail (prévia do painel, `POST /v1/mail-templates/preview`, 4 idiomas, 1366 e 375)
Faixa "Ambiente de homologação" no topo, logo da empresa 88x88 carregado, nome "Reservada", botão `#2f5d4a` (cor da marca padrão; a empresa de demonstração não tem tema salvo), rodapé completo, sem overflow (375 = scrollWidth 375). Assunto: a prévia mostrou só "[Teste] " porque o assunto foi enviado vazio na chamada; o assunto por idioma vem de `mailTemplateVariants.ts` e não foi renderizado aqui.

## Segurança e dados
- CPF/CNPJ em claro: 0 ocorrências nos logs do servidor, em `audit_events.metadata` e em `guest_fiscal_documents` (coluna `sealed_cpf` selada; só `cpf_last_digits` = 3 dígitos). Na rede o documento só aparece no corpo do `PUT /v1/invoices/:id/taker-document` (necessário) e nunca em URL.
- Auditoria `company.fiscal_settings_changed` e `company.fiscal_connection_tested` gravadas sem valores.
- Console: só 401 no refresh inicial do painel (login), não ligado à feature.

## DANFSe
O PDF semeado era um PDF mínimo falso, então não pude ver se leva a marca. Estado do código: `modules/invoices/invoiceDanfse.ts` passa logo (PNG) e cor de destaque (só se contrasta 4,5:1 sobre branco) ao `renderNfseNacionalDanfse`; o outro agente está ajustando. Marca visual do PDF: NÃO verificada.

## O que NÃO consegui verificar
- Marca no PDF do DANFSe real (sem XML autorizado válido; sem certificado).
- Fluxo real de `reissue` e `taker-document` (stubados para não acionar o emissor); portanto "o documento não fica guardado" só foi conferido por leitura do código e do banco, não pela rota real.
- Site em espanhol a 375 (429 do limitador no login do teste); espanhol a 1366 passou.
- Tablet 1150 e 768 do e-mail e dos clientes de e-mail reais (só Chromium).
- Tooltip de botão só de ícone: não há botão só de ícone nestas telas.
- Cor da pílula "Autorizada" (4,58:1) passa por margem pequena.

Limpeza: linhas semeadas de notas, configuração fiscal e auditoria fiscal apagadas; script descartável removido; API parada; compose derrubado. A reserva e a conta de hóspede fictícias (`RES-7UR4Y`, telefone 00955000001) continuam no volume do banco de dev.

---

# 2ª rodada (após as correções)

Mesmo método (Playwright, emissor falso, empresa Reservada, 1366/1150/768/375). Prints novos em `evidencia-telas-nfse/r2/` e `danfse-com-cor-e-logo.png`. CLS medido como no navegador (soma de `layout-shift` depois que o bloco aparece), com a resposta da API atrasada em 1,8 s e o bloco rolado para a tela (sem isso o bloco fica abaixo da dobra e o CLS dá 0 sem ser verdade); também registrei o deslocamento em px do rodapé.

## Antes/depois por defeito

| # | Defeito da 1ª rodada | Depois | Veredito |
|---|---|---|---|
| 1 | Selects da Fiscal sem rótulo visível; Regime quebrando | Rótulos "Ambiente", "Situação no Simples Nacional", "Regime de apuração (ME/EPP)" visíveis; valor do Regime em 1 linha a 1366, 768 e 375 | corrigido |
| 2 | Selects colados (gap 0) | 14 px entre todos os campos (medido por bloco, 3 larguras); auditoria de pares interativos sem sobreposição (folga ≥ 4 px). Resta 1 achado novo: gap 0 entre o interruptor "Emitir a nota automaticamente" e o campo Ambiente (`FiscalSection.tsx`, Toggle logo acima do primeiro campo) | corrigido, com 1 ressalva baixa |
| 3a | CLS Fiscal 0,06 a 0,07 | CLS 0 (`.fiscal-loading` reservado em 1040/1180 px). Altura final 1111/1254/1336 px: sobram 71 a 156 px de diferença, sem efeito de CLS porque nada fica abaixo | corrigido |
| 3b | CLS site 0,130 (375) e 0,063 (768) com 4 notas | Ver tabela abaixo: **só com 1 nota** passa; com 0 e com 4 notas reprova | REPROVADO (a ressalva do corretor se confirmou) |
| 3c | Painel pop-in sem skeleton (CLS 0,017 a 0,074) | Skeleton de 121 a 123 px presente. CLS com 1 nota 0,001/0,002/0,010; com 0 notas 0 (nada abaixo do bloco no painel); com 4 notas 0 a 1366, **0,112 a 768 e 0,159 a 375** | REPROVADO com 4 notas em 768/375 |
| 4 | Site sem título/pílula, autorizada por último, download navegando para JSON | Título visível "Nota fiscal"/"Tax invoice"/"Factura"/"发票"; 4 pílulas com cores distintas (verde 6,9:1, âmbar 6,6:1, rosa 10,3:1, vermelho claro 6,5:1); autorizada primeiro; ícones por estado. Download por `fetch`: 401, 404, 429 e rede fora do ar mostram mensagem no idioma (pt e en conferidos, es e zh usam as mesmas chaves) sem navegar e sem JSON na página; download real devolve `nfse-42.pdf` de 13 271 bytes (`%PDF-1.3`) e limpa o alerta | corrigido |
| 5 | Mensagem do Testar conexão genérica | Agora: "Cadastre um CNPJ válido em Empresa > Identificação. Envie o certificado A1 em Empresa > Certificado." (nomeia só o que falta) | corrigido |
| 6 | Âmbar igual para "Emitindo" e "Falta o CPF ou CNPJ" no painel | continua igual (`253,236,203` nas duas) | **ABERTO** (no site as quatro pílulas têm cores distintas) |

### CLS e deslocamento (site, bloco de notas, resposta atrasada)

| Notas | 1366 | 768 | 375 | Rodapé desloca |
|---|---|---|---|---|
| 0 (skeleton some) | 0,029 | 0,055 | 0,072 | -164 a -168 px |
| 1 | 0,002 | 0,038 | 0,017 | +13 / +114 / +37 px |
| 4 | 0,093 | 0,264 | 0,251 | +532 / +788 / +591 px |

Só o caso de 1 nota do site fica ≤ 0,02, e mesmo assim só a 1366 e 375 (768 dá 0,038). Causa: o skeleton tem 146 px fixos e o conteúdo final varia de 0 a mais de 700 px. Com 0 notas o bloco inteiro some (e o cartão encolhe 146 px), o que reprova a regra "sem piscar" em qualquer largura. Correção possível: o servidor mandar a contagem de notas junto da reserva (o cartão decide antes de desenhar) ou reservar altura pelo número real de notas.

Painel (mesma medição): ver 3c. Fiscal: ver 3a.

### `.price-approx`
Opacidade removida (computado `1`). Cor `63,90,89` sobre branco: 7,45:1 na landing e na lista de hospedagem e eventos (en), 10:1 no cardápio (en), 14,1:1 em Minha conta. O "≈ $216" era 3,99:1 e agora passa em en, es e zh. Atenção de método: antes de rolar a página as medidas dão 1:1, porque os cartões nascem com opacidade 0 até entrarem na tela (revelação por rolagem); depois de rolar, todos medem ≥ 7,45:1.

### Medidas que seguem passando (todas as larguras)
Overflow 0 na página e nos campos, zero controle nativo, contraste de texto ≥ 4,5:1 nas três telas, alvos de toque ≥ 44 px, sem chave de i18n vazada em pt, en, es e zh, um item por cartão e campos empilhados no celular, e-mail sem mudança. Achado persistente: o botão "Receber minha nota" quebra em 2 linhas a 768 (largura 149 px), em `StayInvoices.tsx` (`TakerCpfForm`).

## Marca no PDF (DANFSe)
Gerei o PDF com o renderizador real (`createDanfseRenderer`, SDK `fiscal-provider`) a partir do XML do teste `invoiceDanfse.test.ts`, gravei no armazenamento e baixei pela rota real do hóspede (nota autorizada do emissor falso; o PDF é o mesmo gerado pelo código de produção). Conferido por estrutura e imagem:
- Logo da empresa de demonstração: imagem 240x240 com máscara alfa (PNG transparente) no canto superior esquerdo; o PDF tem 2 imagens (logo e QR).
- Cor da empresa: com `theme.primaryColor = #1b5e7a` salvo (temporário, revertido), as barras de seção e o título saem em `27,94,122` (= #1b5e7a, 23 077 px); sem cor salva saem no azul-acinzentado padrão do SDK (`30,58,95`). A empresa de demonstração não tem cor principal salva, então a cor da marca só aparece quando a empresa define uma.
- Print: `evidencia-telas-nfse/danfse-com-cor-e-logo.png`. O CPF do tomador aparece no corpo do PDF (é o documento fiscal; no teste é um CPF fictício do fixture).

## O que sobrou
1. REPROVADO: CLS do bloco de notas do site com 0 e 4 notas (e com 1 nota a 768); CLS do painel com 4 notas a 768 e 375.
2. ABERTO: âmbar igual no painel (defeito 6).
3. Baixos: gap 0 entre o interruptor e o campo Ambiente; botão "Receber minha nota" quebra em 2 linhas a 768.
4. Não verificado: sessão vencida real (só interceptada), espanhol e chinês nos erros de download (mesmas chaves, só pt e en exercitados), e-mail não reexecutado (arquivo não mudou).

Limpeza: reserva `RES-7UR4Y`, conta de telefone 00955000001 (5500955000001), notas, documento fiscal selado, configuração fiscal, auditorias fiscais e sessões apagados por script descartável (removido); tema da empresa restaurado; arquivos do bucket local apagados; API parada e compose derrubado. Dados de outras sessões no banco (outras reservas e contas) não foram tocados.

## 3ª rodada (bloco de notas recolhível, cabeçalho fixo de 56 px)

Método: resposta da lista atrasada 1,8 s, bloco rolado para dentro da tela, `PerformanceObserver` de layout-shift, contraste e geometria por JS. Notas: 0, 1, 4 e 1 só com `needs_taker_document`. Medidas em `/tmp/claude-1000/results/r3a.json`, `r3b.json`, `r3c.json`. Prints em `evidencia-telas-nfse/r3/`.

### 1. CLS (site e painel, 1366/768/375)
- Todas as 24 combinações (0, 1, 4 notas e 1 nota sem documento): CLS 0.000, rodapé deslocado 0 px, altura da página 0 px.
- Cabeçalho fixo em 56 px (site) com 0 notas e na troca skeleton para texto; pílula do site 132 px sem mudança. APROVADO.
- Painel: cabeçalho 55 para 56 px e seção 83 para 84 px na troca (1 px, CLS medido 0). Registro, baixo.

### 2. Abertura automática
- Na carga: `aria-expanded=false`, nada se move (CLS 0). Aprovado.
- Primeiro `pointerdown` fora do bloco: o painel abre na hora (CLS de expansão não conta). Teste com um link real abaixo do bloco (rodapé "Política de Privacidade"):
  - Site, 1366/768/375: o link estava em y=730/630/564, vai para 1502/1136+/1447 durante o toque (e +13 px depois). O `click` cai numa DIV, não no link: o clique é perdido. REPROVADO (o toque abre o painel e empurra para longe o que a pessoa tocou).
  - Painel (modal): não há elemento interativo abaixo do bloco; nada coberto. Aprovado.

### 3. Texto, cabeçalho e alvos
- "Receber nota": 1 linha, `nowrap`, altura 44 a 47 px, em pt, en ("Get invoice"), es ("Recibir factura") e zh, a 768 e 375. Aprovado. Alvos de toque do site e do painel: nenhum abaixo de 44 px.
- Cabeçalho do site a 375: título cabe; o alerta fica cortado com reticências em todos os idiomas (coluna de texto de 108 px, texto de 159 a 290 px): pt "Falta o CPF para emitir sua nota", en, es, zh. REPROVADO.
- Cabeçalho do site a 768: o cartão fica estreito (coluna de texto de 40 a 57 px). O título "Nota fiscal" quebra em 2 linhas (pt, en) e o alerta é cortado ("Falta…"). REPROVADO. A 1366 tudo cabe.
- Pílula do cabeçalho em es a 768 e 375: "Falta el documento" (156 px) em 132 px, transborda/quebra. REPROVADO. Painel a 375: "Falta o CPF ou CNPJ" em 140 px, transborda; alerta cortado (232 em 121 px). REPROVADO. Painel a 1366 e 768 cabe.
- Contraste do texto das pílulas: site mín. 5,99:1 (aguardando) e 6,9 (autorizada); painel mín. 4,58 (verde), demais 5,06 a 10,62. Todos passam 4,5. As pílulas não têm borda (3:1 de borda não se aplica; o preenchimento aguardando 227,242,242 sobre branco é só ~1,1:1, o texto é quem carrega a informação).
- Botão desativado "Nenhuma nota ainda": título 10:1 no site e 14,1:1 no painel. Aprovado.

### 4. Cores e teclado
- Site: aguardando (teal claro), autorizada (teal escuro cheio, não verde), falta documento (âmbar), rejeitada (vermelha), nenhuma (cinza-bege). Cinco cores distintas, mas autorizada e aguardando são do mesmo matiz (só muda o preenchimento) e autorizada não é verde como pedido. Baixo.
- Painel: Emitindo teal, autorizada verde, falta documento âmbar, recusada vermelha, homologação/nenhuma cinza. Distintas. Defeito 6 da 2ª rodada (âmbar repetido) corrigido.
- Teclado (site e painel): Tab chega ao botão do acordeão, Enter e Espaço alternam (`aria-expanded` e `hidden` coerentes), foco permanece, anel visível (outline 3 px + sombra). Aprovado.

### 5. Aba Fiscal
- Intervalo do interruptor até o rótulo Ambiente: 14 px (campo 42 px) em 1366, 768 e 375. CLS 0 nos três. Sem sobreposição, sem rolagem lateral. APROVADO.

### 6. Erros de download
- es e zh a 375 com 401, 404, 429, 500 e rede: mensagem traduzida em cada caso (ex. es 401 "Su sesión venció…", zh 401 "登录已过期…"), 0 navegações, nenhum JSON, nenhuma chave i18n vazada. Aprovado.
- Sessão realmente expirada (cookies `reservada_guest` e `guest_session_hint` apagados com a página aberta): resposta 401, mensagem "Sua sessão venceu. Entre de novo para baixar a nota.", URL igual, 0 navegações, sem download, sem JSON. Aprovado.

### Veredito
- Aba Fiscal: APROVADA.
- Painel, bloco de notas: REPROVADO só a 375 (pílula e alerta cortados). Aprovado a 768 e 1366.
- Site, bloco de notas: CLS aprovado; REPROVADO por (a) clique perdido após a abertura automática, (b) alerta cortado a 375/768 e título quebrado a 768, (c) pílula cortada em es.

## 4ª rodada (autor, aguardando revisor independente)

Correções (só nos blocos de notas):
- Site e painel: removida a abertura automática do acordeão no primeiro `pointerdown`/`keydown` fora do bloco (o `useEffect` e o `sectionRef` saíram de `StayInvoices.tsx` e `ReservationInvoices.tsx`). O painel só abre por clique/Enter/Espaço no próprio cabeçalho; nada se move antes disso.
- Site (`account.css`): até 1180 px de viewport o cabeçalho empilha em grade (título + alerta + seta na 1ª linha, pílula na 2ª); alerta com quebra livre e `min-height: 2.2em` sempre reservada (com ou sem alerta, então carregar não desloca nada). Pílula: `min-width: 132px`, cresce com o texto, sem `overflow: hidden`. Acima de 1180 px o cabeçalho segue fixo em 56 px.
- Painel (`reservations.css`): até 480 px mesmo empilhamento; pílula `min-width: 168px` (0 no empilhado), `white-space: nowrap` sem corte; alerta com quebra livre.

Método e LIMITE: o ambiente sem Postgres/API nesta sessão e o seed de notas do teste anterior não existem mais, então NÃO foi possível repetir o teste de ponta a ponta com a API. A medição foi feita por Playwright sobre uma página estática que carrega o CSS REAL (`account.css` do site; `reservations.css` e `.chip`/`.skeleton` de `ui.css` do painel) com a mesma marcação dos componentes, trocando do estado de carregamento (skeleton) para cada estado final e medindo por JS a posição do rodapé (deslocamento = CLS), altura do cabeçalho, largura da pílula, overflow horizontal do documento e de cada elemento, e texto cortado (`scrollWidth/scrollHeight` maior que o cliente). Larguras de bloco emuladas: site 560/250/300 px (1366/768/375, as estreitas reproduzem a coluna de 40–57 px do relatório); painel 640/640/335 px. Revisor deve repetir com API real, principalmente a ausência do clique perdido (que agora é garantida por não haver mais abertura automática) e o integrado da pílula.

Medidas (`evidencia-telas-nfse/r3/r4-medidas.json`; prints `r4-*-need.png`):
- Site, pt e es, 1366/768/375, casos 0, 1, 4 notas e nota sem CPF (32 combinações): deslocamento do rodapé na troca skeleton para conteúdo 0 px (CLS 0); overflow horizontal 0; nenhum elemento fora do bloco; nenhum texto cortado. Cabeçalho 56 px a 1366 e 100 px (constante, também no skeleton) a 768/375. Pílula es "Falta el documento" cresce para 153 px sem transbordar nem quebrar.
- Painel, pt, 1366/768/375 nos mesmos 4 casos (12 combinações): CLS 0, overflow 0, nada cortado. 1366/768: cabeçalho 56 px, pílula 168–169 px. 375: cabeçalho 101 px constante, "Falta o CPF ou CNPJ" (169 px) cabe na linha própria, alerta em até duas linhas sem corte.
- Testes: `bun test` site 308 pass, painel 77 pass; `tsc --noEmit` limpo nos dois.
- Observação: a 768 o painel é modal de 640 px e não precisou empilhar; o empilhamento do painel vale só até 480 px.

## 5ª rodada (revisor independente, ambiente real)

Revisor que não escreveu o código. Ambiente real (API + site + painel compilados do worktree, Postgres próprio na porta 5597, API na 4197, bucket local em diretório próprio). O `dist` do site e do painel estava mais velho que `StayInvoices.tsx`/`account.css`; reconstruí os dois antes de medir. Nenhum código alterado. Dados: conta de hóspede fictícia (telefone `00955700001`) com 3 reservas confirmadas: 0 notas (`RES-BZ4FF`), 1 nota autorizada com PDF e XML fictícios (`RES-GEXZ6`) e 4 notas (`RES-84X8U`: autorizada com arquivos, `needs_taker_document`, `rejected` com motivo, `pending`). Método: Playwright (Chromium), resposta da lista atrasada em 1,8 s, bloco rolado para dentro da tela (rolagem instantânea), `PerformanceObserver` de `layout-shift`, geometria, contraste e foco por `evaluate`. Site em pt e es, 1366/768/375 (18 combinações); painel (detalhe da reserva, modal) em 1366/768/375 (9). Toque emulado (`hasTouch`) a 375.

### Medidas (resumo; todas as combinações)

| Item | Site (pt, es) | Painel |
|---|---|---|
| CLS na troca skeleton para conteúdo (0, 1, 4 notas) | 0,000 nas 18; altura da seção e da página iguais antes e depois (58 / 102 px) | 0,000 nas 9; seção 84 px (129 px a 375) igual antes e depois |
| Overflow horizontal do documento | 0 | 0 |
| Texto cortado (`scrollWidth>clientWidth`, elemento fora do bloco) | 0, fechado e aberto | 0, fechado e aberto |
| Cabeçalho do bloco | 56 px a 1366; 100 px a 768 e 375, constante (com 0, 1, 4 notas, skeleton) | 56 px a 1366 e 768; 101 px a 375, constante |
| Pílula | es "Falta el documento" 156 px cabe, 1 linha; demais 132 a 145 px | 113 a 168 px, 1 linha; a 375 em linha própria, "Falta o CPF ou CNPJ" 167 px cabe |
| Alerta | 2 linhas a 768/375, sem corte | 2 linhas a 375, sem corte |
| Contraste de texto (pílulas, alerta, título, dicas) | mínimo 5,99:1 | mínimo 4,58:1 (pílula "Autorizada") |
| Folga entre interativos (≥4 px) | mínimo 8 px | mínimo 8 px |
| Alvos de toque ≥44 px (botões, campo, gatilho) | todos ≥44 em pt; em es 1 alvo de 20 a 21 px (ver defeito 1) | todos ≥44 |
| Teclado: Tab chega ao gatilho; Enter, Enter, Espaço, Espaço alternam `aria-expanded`/`hidden`; foco fica no gatilho | passa | passa |
| Foco visível (outline 3 px + anel branco 2 px em `:focus-visible`) | passa, também nos botões e no campo dentro do painel | passa |
| Gatilho desabilitado com 0 notas | `disabled`, fora da ordem de Tab, texto 10:1 | idem (6,26:1) |
| Clique do mouse fora do bloco (acima, abaixo, esquerda, canto da tela) e teclas `a`, Enter, Espaço com o foco fora | não abre; deslocamento do bloco, do rodapé e da página 0 px, em 1366/768/375 | não abre; modal continua aberto; 0 px |
| Toque a 375 a 14 px ou mais da borda | não abre, 0 px | não abre, 0 px |
| Toque a 375 a 4 a 8 px da borda (ver observação 1) | abre | n/m |
| Download PDF e XML (clique, 1366 e 375, pt e es) | `nfse-901.pdf` (`%PDF-`), `nfse-901.xml`, `nfse-902.*`; 0 navegações, URL igual, sem JSON na página, sem alerta | idem, nome e bytes corretos, sem navegar, sem JSON |

Fluxos conferidos nas telas: ordem das notas no site (autorizada, em espera, falta documento, rejeitada); o site não mostra o motivo da rejeição (texto genérico), o painel mostra o motivo; campo de CPF do site começa desabilitado ("Receber factura" desabilitado até 11 dígitos).

### Defeitos (com medida)

1. MÉDIO. Site, idiomas diferentes de pt (medido em es; en e zh usam o mesmo `Price`): o `≈ 73 €` ao lado do valor da nota autorizada é focável (aparece na ordem de Tab, anel de 2 px) e mede 38 a 39 x 20 a 21 px a 1366, 768 e 375. Alvo de toque abaixo de 44 px dentro do bloco de notas. Componente compartilhado `showcase/components/Price.tsx`; não existe em pt porque pt não mostra conversão.
2. MÉDIO. Painel, lista de notas aberta (os 3 tamanhos): o chip de situação e o chip "Homologação" se tocam (gap 0 px em 9 das 12 linhas medidas; a 375 em 3 delas o chip "Homologação" quebra para a linha de baixo). As notas não têm separação: `padding`, `margin` e `border` 0 e distância 0 px entre uma nota e a seguinte (o botão "Emitir de novo" e o título da nota seguinte ficam colados). A 375 o chip de situação encosta no título da nota (título termina em x=209, chip começa em x=209). Print: `evidencia-telas-nfse/r5/painel-375-quatro-notas-aberto.png`. Não é regressão das correções da 4ª rodada (cabeçalho e pílula estão corretos), mas a lista aberta com mais de 1 nota fica ilegível. `ReservationInvoices.tsx` (`InvoiceRow`, `.invoice-row`, `.payment-state`).
3. BAIXO. Site, nota "em espera" (pending): o cartão fica com ~24 px de espaço vazio abaixo do texto "Emitiendo la factura…" (print `evidencia-telas-nfse/r5/site-375-es-quatro-notas-aberto.png`; só visual).

### Observações (não bloqueiam)

1. Toque emulado a 375: tocar a 4 a 8 px FORA da borda do bloco abre o acordeão (a 12 px ou mais não abre; acima/abaixo/esquerda). É o ajuste de toque do Chromium (o gatilho tem 311 x 100 px, e o alvo vizinho "stay-body" não é clicável); o mouse a 4 px não abre. A abertura automática por `pointerdown` fora do bloco foi de fato removida (verificado com mouse nos 3 tamanhos e com toque a 14 px). Uma versão com margem de 6 px no teste (primeira passada) acusou "abriu" pelo ajuste de toque; refeita a 14 px.
2. O banner de homologação fixo aparece por cima dos recortes de elemento dos prints (artefato do `screenshot` de elemento, não defeito). Prints decisivos em `evidencia-telas-nfse/r5/`: `painel-375-quatro-notas-aberto.png`, `site-375-es-quatro-notas-fechado.png`, `site-375-es-quatro-notas-aberto.png`.

### Veredito por tela

| Tela | Veredito |
|---|---|
| Site, Minha conta > notas fiscais | REPROVADO por 1 defeito (1: alvo de toque de 20 px do `≈ conversão` em idiomas diferentes de pt). Os quatro pontos da 4ª rodada estão confirmados no ambiente real: sem abertura fora do clique/Enter/Espaço, cabeçalho empilhado sem corte e sem deslocamento, pílula es crescendo (156 px, 1 linha), CLS 0 |
| Painel, detalhe da reserva > Notas fiscais (gatilho, cabeçalho, pílula) | APROVADO (CLS 0, sem corte, pílula a 375 em linha própria, acordeão só por clique/Enter/Espaço, 0 px de deslocamento ao clicar fora) |
| Painel, lista de notas aberta | REPROVADO (defeito 2) |
| Downloads PDF/XML (site e painel) | APROVADO |

Limpeza: ver fim desta seção (feita ao terminar).

Limpeza da 5ª rodada: API parada, contêiner do Postgres (porta 5597) removido junto com os dados (reserva, conta, notas e arquivos fictícios iam só nele e no diretório de bucket temporário, também apagado), scripts de medição descartados. Os dois `dist` (site e painel) ficaram reconstruídos a partir do worktree (ignorados no git).

## 6ª rodada (autor)

Correções dos 3 defeitos da 5ª rodada, sem outras mudanças:

1. `Price.tsx`: o `.price-approx` ganhou `aria-hidden="true"`. `lib/tooltip.ts` só põe `tabIndex=0` em `[data-tip]` fora de `aria-hidden`, então o texto deixa de ser focável; a dica continua no hover. A conversão é só um complemento ao valor em reais.
2. Painel (`reservations.css`): lista de notas em grade com gap de 12 px; cada `.invoice-row` ganhou borda, raio e padding de 12 px; chips de `.payment-state` com gap de 8 px (12 px entre colunas); `.action-row` com gap de 8 px.
3. Site (`account.css`): tirei o `min-height: 112px` de `.stay-invoice`, que causava o vazio de ~24 px abaixo da nota "em espera".

Verificação: typecheck do site e do painel sem erros; testes do site 308 pass/0 fail, do painel 77 pass/0 fail. Não re-medi por JS (overflow, gap, CLS) nem subi o ambiente real: pendente para o revisor da próxima rodada.

## 7ª rodada (revisor independente)

Revisor que não escreveu o código. Ambiente real: `dist` do site e do painel reconstruídos antes de medir, Postgres próprio (porta 5611), API na 4611, bucket local em diretório próprio. Nenhum código alterado. Dados fictícios: conta de hóspede (telefone `00955700001`) com 3 reservas: `RES-R7A00` (0 notas), `RES-R7B01` (1 autorizada, PDF e XML fictícios), `RES-R7C04` (4 notas: autorizada com arquivos, `needs_taker_document`, `rejected` com motivo, `pending`). Método da 5ª rodada: Playwright, resposta da lista retida e liberada por mim (para medir o CLS só da troca skeleton para conteúdo), `layout-shift`, geometria, contraste e foco por `evaluate`. Site pt e es em 1366/768/375 (reservas de 1 e 4 notas, mais a de 0); painel (detalhe da reserva) em 1366/768/375 nas 3 reservas.

### Confirmação das 3 correções da 6ª rodada

| Correção | Medida | Resultado |
|---|---|---|
| 1. `.price-approx` aria-hidden e não focável | es (1 nota autorizada em cada reserva): `aria-hidden="true"`, `tabIndex=-1`, dica por hover mantida. Ordem de Tab dentro do bloco: PDF, XML (e o campo de CPF na reserva de 4 notas), depois sai; o `≈` não aparece em nenhum dos 3 tamanhos | CONFIRMADA (defeito 1 da 5ª rodada fechado) |
| 2. Painel, lista aberta | `ul` em grade, gap 12 px; cada nota com borda 1 px, raio 12, padding 12; distância entre notas 12 px; gap mínimo entre chips 12 px (1366, 768) e 8 px (375, quebrando em linhas), antes 0; `.action-row` gap 8 px; título e chip não se tocam a 375 (8 px) | CONFIRMADA (defeito 2 fechado) |
| 3. Site, sem `min-height` | `min-height: auto` em todas as notas; espaço abaixo do último filho = 13 px (12 de padding + 1 de borda); nota "em espera" mede 85 px, sem vazio de 24 px | CONFIRMADA (defeito 3 fechado) |

### Medidas (todas as combinações)

| Item | Site (pt, es; 1366/768/375) | Painel (1366/768/375) |
|---|---|---|
| CLS na troca skeleton para conteúdo (0, 1, 4 notas) | 0,000 em 17 de 18; 0,0001 em es com 4 notas a 1366 (pílula 132 para 156 px; irrelevante). Altura da seção, da página e posição do rodapé: 0 px de deslocamento | 0,000 nas 9; seção 84 px (129 px a 375), próximo bloco e rolagem do modal 0 px |
| Regressão ao tirar o `min-height` | Nenhum deslocamento no carregamento (a lista está recolhida). Única mudança de altura dentro do painel aberto: a nota que sai de `needs_taker_document` para `pending` após enviar o CPF (inerente, não é do `min-height`; não medi o envio para não gravar o documento fiscal) | n/a |
| Overflow horizontal / texto cortado / reticências / elemento fora do bloco, fechado e aberto | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 |
| Cabeçalho do bloco | 56 px a 1366; 100,4 px a 768 e 375, constante (skeleton, 0, 1, 4 notas) | 56 px a 1366 e 768; 101,3 px a 375, constante (a pílula skeleton tem 0 px a 375, sem efeito na altura) |
| Pílula | es "Falta el documento" 156 px, 1 linha | 113 a 168 px, 1 linha; "Falta o CPF ou CNPJ" 167 px cabe a 375 |
| Contraste de texto (menor) | 5,99:1 | 4,58:1 (pílula "Autorizada") |
| Folga entre interativos | mínimo 8 px | mínimo 8 px |
| Alvos ≥44 px (todos os botões, campo e gatilho) | 0 abaixo de 44 em pt e es | 0 abaixo de 44 (mín. 48 px de altura) |
| Teclado: Tab chega ao gatilho; Enter, Enter, Espaço, Espaço alternam `aria-expanded`/`hidden`; foco fica no gatilho; anel 3 px + sombra | passa | passa |
| Clique do mouse fora do bloco (acima, abaixo, esquerda, a 14 a 18 px) e teclas `a`, Enter, Espaço com o foco fora | não abre em nenhuma combinação | não abre; modal segue aberto |
| Downloads PDF e XML (`nfse-901.*`, `nfse-902.*`; bytes `%PDF-` e XML) | passa em pt e es nos 3 tamanhos; URL igual, sem JSON, sem alerta | passa nos 3 tamanhos |
| Gatilho com 0 notas | desabilitado, fora do Tab | desabilitado |

### Observações (não bloqueiam)

1. Toque a 375 a 4 e 8 px FORA da borda do gatilho abre o acordeão (a 12 px ou mais não abre), acima e abaixo: ajuste de toque do Chromium, igual à observação 1 da 5ª rodada. Mouse não abre. Sem mudança.
2. Limite de download: depois de cerca de 10 downloads seguidos a API responde 429 e o site mostra "Demasiadas descargas seguidas. Espere unos minutos…" (traduzido, sem navegar). Comportamento correto; reiniciei a API para continuar o teste e o es a 375 passou (por toque e clique).
3. Com `aria-hidden`, quem usa teclado ou leitor de tela não recebe mais a dica da conversão (só hover). Aceitável: o valor em reais está no texto.

### Veredito por tela

| Tela | Veredito |
|---|---|
| Site, Minha conta, notas fiscais (pt, es; 1366/768/375) | APROVADO |
| Painel, detalhe da reserva, gatilho/cabeçalho/pílula | APROVADO |
| Painel, lista de notas aberta | APROVADO |
| Downloads PDF/XML (site e painel) | APROVADO |

Prints decisivos em `evidencia-telas-nfse/r7/`: `painel-375-quatro-notas-aberto.png` (lista com borda, espaçamento e chips separados), `site-375-es-quatro-notas-aberto.png`, `site-1366-es-nota-autorizada-aberta.png`.

Limpeza: API parada, contêiner do Postgres e seus dados removidos, diretórios temporários apagados. Os dois `dist` ficam reconstruídos (ignorados no git).

## 8ª rodada (autor)

Só painel (`apps/frontend-panel`); a API já tinha tudo. Autor: sem aprovação própria.

Mudou:
- Empresa > Fiscal (`FiscalSection.tsx`): campo "Próximo número da DPS" (`upcomingDpsNumber`; só envia `nextDpsNumber` quando o dono altera para valor maior; menor ou não numérico bloqueia o salvar com erro em pt-BR; ajuda: serve para pular números já usados por outro emissor). Texto do bloqueio do portão, incluindo `payment_test_mode` ("O pagamento da empresa está em modo de teste; ligue as chaves reais antes de emitir em produção"). Parte pura em `pages/company/fiscalDps.ts`.
- Detalhe da reserva > Notas fiscais (`ReservationInvoices.tsx`): nota `pending` mostra "Tentativa N de M, próxima às HH:MM" (`jobAttempts`, `maxAttempts`, `nextRunAt`); botão "Cancelar nota" só para o dono e só em nota `authorized`, com diálogo da casa (`Modal`): motivo de no mínimo 15 caracteres, confirmação em dois passos, toast de sucesso, erro visível no diálogo, lista recarregada (status "Cancelada"). Regras puras em `pages/reservations/invoiceSummary.ts`; tipos e `cancelInvoice` em `api/invoicesApi.ts`.
- Testes de unidade: `invoiceSummary.test.ts`, `fiscalDps.test.ts`. `typecheck` e `bun test src/pages` verdes.

Falta: revisor independente (1366, 1150, 768 e 375, medidas por JS e prints), incluindo o diálogo de cancelamento, o campo da DPS com erro e a nota de tentativa a 375 (sem quebra de layout nem deslocamento).

## 9ª rodada (revisor independente)

Revisor que não escreveu o código. Ambiente real: `dist` do site e do painel reconstruídos do worktree, Postgres próprio (porta 5633), API na 4633 (`src/main.ts`, `env.dev`), bucket local temporário, notas REAIS de homologação emitidas pelo teste ponta a ponta do mesmo dia (`nfse-nacional-evidence.md`): nota autorizada, nota cancelada e nota `pending` (falha de rede simulada, job adiado). Playwright (Chromium), 1366/1150/768/375 (375 com toque). Medidas por JS: folga entre interativos, alvos, texto cortado (`scrollWidth`), overflow da página, controles nativos, contraste (cores normalizadas por canvas, porque o painel usa `oklab()`), CLS com a origem de cada deslocamento. O bloqueio `payment_test_mode` foi exibido com a resposta do `GET /v1/company/fiscal-settings` alterada no navegador (ambiente produção nunca foi gravado). Nenhum código alterado.

| Tela / item | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|
| Fiscal: CLS ao abrir a aba (resposta atrasada 1,5 s) | 0 | 0 | 0 | 0 |
| Fiscal: CLS ao carregar a página direto | 0 | 0,030 | 0,047 | 0,063 |
| Fiscal: overflow / cortado / nativo / folga < 4 px | 0 / 0 / 0 / 0 | idem | idem | idem (valor longo da Descrição rola dentro do campo, normal) |
| "Próximo número da DPS": erro com 5 | "O número só pode aumentar: o próximo livre é 739524417.", `aria-invalid`, `aria-describedby`, Salvar desabilitado, CLS 0, 1 linha | idem | idem | 2 linhas sem corte, CLS 0 |
| DPS: letras / vazio | letras não entram; vazio = mantém o número (sem erro, Salvar habilitado) | idem | idem | idem |
| DPS: foco | anel 3 px + sombra | idem | idem | idem |
| Bloqueio `payment_test_mode` | 1 linha, sem corte; folga 0 px com a pílula acima e o interruptor abaixo | idem | 2 linhas, folga 0 | 3 linhas, folga 0 (print `r9/fiscal-bloqueio-375.png`) |
| Nota pendente: "Tentativa 1 de 6, próxima às 20:32" | 1 linha, sem corte | idem | idem | 1 linha (275 px), sem corte (print `r9/nota-pendente-375.png`) |
| Botão "Cancelar nota" (só na autorizada) | 178x48 | idem | idem | idem |
| Diálogo, passo 1 | centrado 520 px; foco no motivo; "Faltam N caracteres"; Continuar desabilitado até 15 | idem | idem | folha em tela cheia (375x812) |
| Diálogo, passo 2 | texto com nº e valor, motivo repetido; Voltar guarda o motivo; foco em "Cancelar a nota" | idem | idem | idem (print `r9/dialogo-cancelar-passo2-375.png`) |
| Diálogo: alvos / folga / cortado / contraste mín. | ≥44 / ≥4 / 0 / 5,22 (passo 1), 6,19 (passo 2) | idem | idem | idem |
| Diálogo: teclado | Tab percorre Fechar, Voltar, botão principal e não chega ao detalhe de trás; Esc fecha só o diálogo | idem | idem | idem |
| Cancelamento real pela tela | toast "Nota cancelada.", lista com "Cancelada", botão some (print `r9/nota-cancelada-painel-1366.png`) | n/m | n/m | n/m |
| Contraste das pílulas e textos do bloco de notas | ≥4,5 (mín. 4,58 "Autorizada") | idem | idem | idem |

Notas de método: a 1ª passada deu CLS 0,062 a 0,367 na Fiscal e contraste 1 a 2,9 em pílulas; as duas eram artefato da medição (CLS acumulado da página inteira com `buffered`; cores `oklab()` lidas como números). Refeito com a origem de cada deslocamento: os deslocamentos do carregamento direto vêm do casco do app (`.app` desce 30 px quando entra a faixa de homologação; `.app-footer` a 768/375), não da seção Fiscal, e já existiam antes desta rodada. Abrindo a aba Fiscal, 0 deslocamento.

### Defeitos
1. MÉDIO. Diálogo "Cancelar nota", passo 2: o foco vai direto para "Cancelar a nota" (botão destrutivo). Pelo teclado, Enter em "Continuar" seguido de Enter cancela a nota no Sistema Nacional, ação irreversível; o segundo passo perde o efeito de confirmação. Sugestão: foco no "Voltar" (ou no título) no passo 2. `ReservationInvoices.tsx` (`CancelInvoiceDialog`).
2. BAIXO. Empresa > Fiscal: o texto do bloqueio (`p.muted[role=status]`) fica com 0 px de folga da pílula "Não emite agora" e do interruptor abaixo, nas 4 larguras (3 linhas coladas a 375). `FiscalSection.tsx` / CSS da seção.
3. BAIXO. Diálogo, passo 2: o parágrafo da confirmação e o "Motivo: …" ficam colados (0 px), lidos como um bloco só.
4. BAIXO. Campo "Próximo número da DPS" apagado fica vazio sem erro e Salvar habilitado (salva sem mudar o número). Correto, mas o campo vazio não diz qual número vale; poderia voltar ao número atual ao sair do campo.

### Veredito por tela
| Tela | Veredito |
|---|---|
| Empresa > Fiscal, campo "Próximo número da DPS" (incl. erro) | APROVADO |
| Empresa > Fiscal, bloqueio `payment_test_mode` | APROVADO com ressalva baixa (defeito 2) |
| Notas da reserva, "Tentativa N de M" | APROVADO |
| Botão e diálogo "Cancelar nota" | REPROVADO pelo defeito 1 (foco no destrutivo); resto aprovado, inclusive o cancelamento real |

Prints decisivos em `evidencia-telas-nfse/r9/` (6). Limpeza: API parada, contêiner do Postgres e seus dados removidos, bucket local e roteiros descartáveis apagados.

## 10ª rodada (autor)

Autor; sem aprovação própria. Corrige os 4 defeitos da 9ª rodada e o achado ALTO do teste ponta a ponta (indicador de operação do IBS/CBS).

Mudou (painel):
- Defeito 1 (MÉDIO), diálogo "Cancelar nota" (`ReservationInvoices.tsx`, `CancelInvoiceDialog`). Causa: os dois passos eram fragmentos sem `key`, então o React reaproveitava o mesmo `<button>` de "Continuar" como "Cancelar a nota" e o foco ficava nele. Agora cada passo tem `key` próprio (DOM novo), o passo 2 abre com o foco em "Voltar e manter a nota" (`ref` + efeito), o botão destrutivo só recebe foco por Tab e ignora tecla repetida (`event.repeat`) e qualquer ativação nos primeiros 600 ms depois de aparecer (`canConfirmCancel`, `CANCEL_CONFIRM_ARMING_MS`, puro e testado em `invoiceSummary.test.ts`). Voltar ao passo 1 põe o foco no motivo.
- Defeito 3, passo 2: "Motivo: …" separado da confirmação por 10 px (`.invoice-cancel-reason`).
- Defeito 2, Empresa > Fiscal: texto do bloqueio com 8 px acima e 12 px abaixo (`.fiscal-block-note`).
- Defeito 4, "Próximo número da DPS": vazio mostra o número vigente no placeholder e na ajuda ("Vazio mantém o número atual: N."; `dpsNumberHint`, testado) e volta ao número ao sair do campo.
- Empresa > Fiscal ganhou os campos do grupo IBS/CBS, com ajuda "Informado pelo contador": indicador de operação (cIndOp, 6 dígitos; obrigatório onde o SDK manda os campos da reforma, hoje homologação), CST (3 dígitos), cClassTrib (6 dígitos) e consumidor final (indFinal: não informar, 0 ou 1). Sem o indicador a seção mostra "Falta: indicador de operação do IBS/CBS" e "Não emite agora".

Falta: revisor independente (1366, 1150, 768 e 375): diálogo pelo teclado (Enter em "Continuar" seguido de Enter não pode cancelar; Tab até "Cancelar a nota" e Enter cancela), folgas novas medidas, campos novos da Fiscal (alinhamento, ajuda, erro de formato vindo da API) e o placeholder da DPS.

## 11ª rodada (revisor independente)

Revisor que não escreveu o código. Ambiente: `dist` do painel reconstruído do worktree (`bun run build`), Postgres próprio (contêiner `rev11-pg`, porta 5655), API própria na 4655 (`env.dev`), empresa de teste (seed), reserva criada pela API, nota `authorized` fictícia inserida por SQL (sem chamar a Sefin; sem certificado, o cancelamento real recebe do servidor "Os dados fiscais da empresa estão incompletos", o que também exercitou o erro no diálogo). Playwright, 1366/1150/768/375 (375 com toque). Medidas por JS (retângulos, folga entre interativos, `scrollWidth`, contraste com cores normalizadas por canvas, CLS com origem de cada deslocamento). Nenhum código alterado.

| Item | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|
| Diálogo: passo 2 abre com foco em "Voltar e manter a nota" | sim | sim | sim | sim |
| Enter em "Continuar" + Tab + Enter em < 6 ms | 0 cancelamentos | 0 | 0 | 0 |
| Enter segurado (8 keydown) a partir de "Continuar" | 0 | 0 | 0 | 0 |
| Clique de mouse em "Cancelar a nota" logo após abrir o passo 2 | 0 | 0 | 0 | 0 |
| Tab + Enter depois de 700 ms | 1 pedido (cancela) | 1 | 1 | 1 |
| Alvos (mín.) / folga entre interativos < 4 px / texto cortado | 44 / 0 / 0 | 44 / 0 / 0 | 44 / 0 / 0 | 44 / 0 / 0 |
| Contraste mín. (passos 1 e 2, erro) | 6,19 | 6,19 | 6,19 | 6,19 |
| Foco visível (Fechar, Voltar, Cancelar a nota) | anel 3 px | idem | idem | idem |
| Esc fecha o diálogo; overflow da página | sim; 0 | sim; 0 | sim; 0 | sim; 0 |
| Tamanho do diálogo | 520 px centrado | 520 | 520 | folha cheia 375x812 |
| DPS: vazio mostra o número vigente (placeholder e "Vazio mantém o número atual: N") | sim | sim | sim | sim |
| DPS: sai do campo vazio, volta ao número | sim | sim | sim | sim |
| DPS: valor 5 com vigente 739524417 | erro "O número só pode aumentar…", 1 linha, `aria-invalid`, Salvar desabilitado, CLS 0, contraste 6,19 | idem | idem | 2 linhas sem corte, CLS 0 |
| Bloqueio `payment_test_mode`: folga acima / abaixo | 8 / 12 px | 8 / 12 | 8 / 12 | 8 / 12 (3 linhas, sem corte, contraste 7,45) |
| Campos IBS/CBS: altura / borda / raio | 48 px, 1 px, 12 px (iguais aos demais) | idem | idem | idem |
| Campos IBS/CBS: rótulo visível, sem corte, ajuda "Informado pelo contador." | sim | sim | sim | sim (rótulos em 2 linhas, ajuda em 2 linhas) |
| Mensagem "Falta: … indicador de operação do IBS/CBS (informado pelo contador)" | sim; some ao salvar 100301 | idem | idem | idem |
| Fiscal: overflow / texto cortado / folga < 4 px | 0 / 0 / 0 | idem | idem | idem |
| Fiscal: CLS ao abrir a aba (resposta atrasada 1,5 s) | 0 | 0 | 0 | 0 |

Origem do deslocamento ao abrir a aba: nenhum deslocamento registrado (lista de `layout-shift` vazia nas 4 larguras).

### Defeitos
1. MÉDIO. Erro de formato dos campos IBS/CBS (ex.: indicador com 3 dígitos) só aparece como toast genérico "Dados inválidos" (nenhum campo com `aria-invalid`, nenhuma mensagem junto ao campo, nem diz qual campo nem a regra de 6 dígitos). O cliente limita a 6 dígitos mas não exige 6, então o erro só vem do servidor. Pedido: validar o comprimento no painel (como a DPS) ou mapear o erro da API para o campo. `FiscalSection.tsx`.
2. BAIXO. Diálogo "Cancelar nota", passo 1: o foco inicial vai para "Fechar", não para o motivo (o `autoFocus` do textarea perde para o foco do `<dialog>.showModal()`). Ao voltar do passo 2 o foco vai ao motivo, certo. Não bloqueia.
3. OBSERVAÇÃO. Sem pagamento/certificado, o cancelamento termina em erro no passo 1 com o motivo preservado; o erro aparece legível (contraste 6,19). Cancelamento bem-sucedido não foi refeito aqui (já coberto na 9ª).

### Veredito por tela
| Tela | Veredito |
|---|---|
| Diálogo "Cancelar nota" (foco, Enter repetido/segurado, 600 ms, alvos, contraste, Esc, folha cheia) | APROVADO (ressalva baixa: defeito 2) |
| Próximo número da DPS (vazio e erro) | APROVADO |
| Bloqueio `payment_test_mode` | APROVADO |
| Novos campos IBS/CBS (layout, ajuda, mensagem "Falta", CLS) | APROVADO no visual; REPROVADO no erro de formato (defeito 1) |

Prints em `evidencia-telas-nfse/r11/`: `dialogo-passo2-375.png`, `fiscal-dps-erro-375.png`, `fiscal-bloqueio-375.png`, `fiscal-campos-ibs-cbs-375.png` (mostra o toast "Dados inválidos" do defeito 1) e `fiscal-campos-ibs-cbs-1366.png`. Limpeza: API parada, contêiner e dados do Postgres removidos, temporários apagados.

## 12ª rodada (autor)

Correções dos defeitos da 11ª rodada (só `apps/frontend-panel`).

1. Defeito 1 (MÉDIO): `fiscalDps.ts` ganhou `checkIbsCbs` (indicador de operação 6 dígitos, CST 3, cClassTrib 6, consumidor final vazio/0/1; vazio é aceito nos opcionais) e `serverFieldErrors` (lê o `details` `[{path, message}]` da API). `FiscalSection.tsx` mostra o erro junto do campo ("Informe 6 dígitos", `aria-invalid` pelo `Field`), desabilita "Salvar dados fiscais" enquanto houver erro e, se o servidor recusar um desses campos, mostra a mensagem dele no campo em vez do toast "Dados inválidos" (o erro some ao editar). Testes: `fiscalDps.test.ts`.
2. Defeito 2 (BAIXO): `CancelInvoiceDialog` (`ReservationInvoices.tsx`) passa o foco ao motivo por `ref` + efeito ao entrar no passo 1 (o `autoFocus` perdia para o foco do `<dialog>`).

Verificação: `bun test src/pages` 53 passam; `tsc --noEmit` limpo. Foco e erro inline NÃO foram refeitos em navegador: pedem nova passada do revisor (1366/375).

## 13ª rodada (revisor independente)

Revisor que não escreveu o código. Ambiente próprio: `dist` do painel reconstruído do worktree, Postgres em contêiner `rev13-pg` (porta 5755), API própria na 4355 (`env.dev` com `DATABASE_URL` da 5755), empresa de teste (seed), reserva criada pela API e nota `authorized` fictícia por SQL (nenhuma chamada à Sefin; o cancelamento foi interceptado com resposta 422). Playwright em 1366, 1150, 768 e 375 (375 com toque). Medidas por JS (retângulos, folga entre interativos, `scrollWidth`, contraste com composição de alfa, `layout-shift` com origem, `:focus-visible`). Nenhum código alterado.

| Item | 1366 | 1150 | 768 | 375 |
|---|---|---|---|---|
| CLS ao abrir a aba Fiscal (resposta atrasada 1,5 s); origem | 0; nenhum deslocamento | 0 | 0 | 0 |
| Overflow da página / texto cortado / folga < 4 px entre interativos | 0 / 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 |
| Chave "Enviar o grupo IBS/CBS da reforma tributária (homologação)": rótulo completo, altura do alvo | 1 linha, 44 px | 1 linha, 44 px | 2 linhas, 48 px | 3 linhas, 72 px, sem corte |
| Chave: largura do alvo (label inteira clicável), trilho 46x26 | 1046 px | 830 px | 448 px | 309 px |
| Chave: foco por teclado (Tab) e Espaço alterna | `:focus-visible`, anel 3 px âmbar; sim | idem | idem | idem |
| Controle nativo visível (select/checkbox/date) | 0 (checkbox 1x1 opacity 0, trilho próprio; select é `SelectMenu`) | 0 | 0 | 0 |
| Indicador 123, CST 12, cClassTrib 1234: mensagem junto do campo | "Informe 6 / 3 / 6 dígitos", 1 linha | idem | idem | idem |
| `aria-invalid="true"` e `aria-describedby` apontando para a mensagem | sim | sim | sim | sim |
| Contraste da mensagem de erro | 6,19 | 6,19 | 6,19 | 6,19 |
| "Salvar dados fiscais" desabilitado com erro; PUT ao forçar o clique | sim; 0 | sim; 0 | sim; 0 | sim; 0 |
| Botão desabilitado: contraste do texto / fundo contra a página | 5,22 / 1,43 | idem | idem | idem |
| Consumidor final: opções (vazio, 0, 1) / altura | 3 / 44 px | 3 / 44 | 3 / 44 | 3 / 44 |
| Valores válidos (100301, 000, 000001): erro some e Salvar habilita | sim | sim | sim | sim |
| Erro do servidor (400 com `details`) no campo; sem toast de erro | cIndOp e cClassTrib no campo, 1 linha | idem | idem | 2 linhas, sem corte |
| Erro do servidor some ao editar o campo | sim | sim | sim | sim |
| Chave ligada, depois de salvar: "Falta:" | IBGE, código nacional, descrição, NBS, consumidor final | idem | idem | idem |
| Chave desligada: campos NBS/IBS/CBS ausentes, aviso "A nota sai sem o grupo IBS/CBS…" | sim | sim | sim | sim |
| Chave desligada, depois de salvar: "Falta:" | só IBGE, código nacional, descrição | idem | idem | idem |
| Cancelar nota, passo 1: foco inicial | no motivo (textarea) | idem | idem | idem |
| Passo 1 → Tab → Tab → Enter: passo 2 abre com foco em "Voltar e manter a nota" | sim | sim | sim | sim |
| Enter rápido a partir do passo 2: cancelamentos disparados | 0 | 0 | 0 | 0 |
| Dialogo: alvos mínimos / folga < 4 px / texto cortado / overflow | 44 / 0 / 0 / 0 | 44 / 0 / 0 / 0 | 44 / 0 / 0 / 0 | 44 / 0 / 0 / 0 |
| Diálogo: tamanho; Esc fecha | 520 px centrado; sim | 520; sim | 520; sim | folha cheia 375x812; sim |
| Contraste mínimo no diálogo (passos 1 e 2) | 6,19 (5,22 só no "Continuar" desabilitado) | idem | idem | idem |

Foco inicial do motivo (defeito 2 da 11ª), validação inline (defeito 1), erro do servidor no campo, chave nova e a mensagem "Falta:" que muda com ela: todos confirmados nas 4 larguras.

### Defeitos
1. BAIXO (visual, não é do código novo). O campo inválido não fica com a borda vermelha: `.field.has-error input` (`styles/ui.css:86`) perde para `.field input:not([type=checkbox]…)` de `styles/fieldTokens.css` (mesma especificidade, folha posterior, `border: var(--field-border)`). Computado: borda `rgb(230,218,210)` com `aria-invalid="true"`. O erro continua legível pela mensagem vermelha (6,19) e por `aria-invalid`, mas a cor da borda, que a regra do painel prevê, não aparece em nenhum formulário do painel. Correção: aumentar a especificidade da regra de erro ou mover `has-error` para depois de `fieldTokens.css`. Print: `fiscal-erro-inline-1366.png`.
2. OBSERVAÇÃO. O anel de foco da chave (âmbar `rgb(243,177,63)` sobre fundo claro) tem contraste baixo para componente não textual (cerca de 2:1). É o estilo global `.toggle input:focus-visible + .toggle-track`, igual nas demais chaves; fora do escopo desta feat.
3. OBSERVAÇÃO. Um erro do servidor em `finalConsumerIndicator` ou `nbsCode` cai no toast (o mapeamento por campo só cobre os três campos de texto); aceitável, pois o seletor não aceita valor inválido e o NBS não tem regra de formato no servidor.
4. OBSERVAÇÃO. A dica "Obrigatório em homologação…" some enquanto o erro está visível (a mensagem de erro a substitui, padrão do `Field`); volta ao corrigir.

### Veredito por tela
| Tela | Veredito |
|---|---|
| Empresa > Fiscal: validação inline IBS/CBS (formato, `aria-invalid`, Salvar desabilitado, erro do servidor no campo) | APROVADO (ressalva baixa: defeito 1, borda vermelha) |
| Chave "Enviar o grupo IBS/CBS…" (rótulo, alvo ≥ 44, teclado, campos e "Falta:" ao desligar) | APROVADO |
| Aba Fiscal (CLS, overflow, corte, folga, contraste, controle nativo) | APROVADO |
| Diálogo "Cancelar nota" (foco inicial no motivo, passo 2, Enter repetido, Esc, folha cheia no celular) | APROVADO |

Prints em `evidencia-telas-nfse/r13/`: `fiscal-erro-inline-1366.png` (mostra a borda sem vermelho do defeito 1), `fiscal-erro-servidor-375.png`, `fiscal-grupo-desligado-375.png`, `dialogo-passo1-375.png`. Limpeza: API parada, contêiner e dados removidos, temporários apagados.
