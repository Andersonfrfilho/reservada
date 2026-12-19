# Revisão de telas — Google Agenda do hóspede (spec 011)

Revisor separado do autor (feature-review §10). Data: 2026-12-18. Veredito: **REPROVADO** (2 achados altos, 4 médios).

## Como foi feito

- API `GOOGLE_CALENDAR_PROVIDER=fake` na 4100, Vite do site (5181) e do painel (5180), banco de dev migrado (`make db-migrate`; sem isso o worker dava 42P01).
- Hóspede de teste criado pela API; conexão feita pelo callback com a porta falsa (o `buildAuthUrl` fake aponta para um domínio morto, então o botão "Conectar" leva a uma página inexistente neste ambiente: esperado).
- Larguras 1366, 1150, 768 e 375 medidas por JS dentro de um iframe do mesmo site (a janela do Chrome não redimensionou o viewport). Os estados foram forçados pelo banco (`guest_google_jobs`, `guest_google_connections`).
- Sem screenshot: todas as provas abaixo são medidas por JS e árvore de acessibilidade. Nenhum arquivo de código foi alterado.

## Medidas (site, cartão)

| Largura | scrollWidth/clientWidth página | idem cartão | Pares interativos < 4 px | Alvos < 44 px | Texto quebrado em botão/pílula | Altura do cartão (desconectado / conectado / reconectar+falha) |
|---|---|---|---|---|---|---|
| 1366 | 1351/1351 | 539/539 | 0 | 0 | não | 541 / 198 / 451 |
| 1150 | 1135/1135 | 487/487 | 0 | 0 | não | 583 / - / 509 |
| 768 | 753/753 | 679/679 | 0 | 0 | não | 510 / - / 420 |
| 375 | 360/360 | 286/286 | 0 | 0 | **sim**: "Conectar ao Google Agenda" e "Reconectar ao Google Agenda" em 2 linhas (73 px) | 822 / - / 685 |

(a diferença de 15 px na página é a barra de rolagem do iframe.) Botão "Tentar de novo" tem 44 px; os demais 48 px.

Contraste (AA 4,5:1 texto):

| Elemento | Claro | Escuro |
|---|---|---|
| Título, linhas, dicas, botão principal, "Conectado", "Tentando de novo", "Reconectar" | 6,48 a 12,25 | 7,58 a 12,10 |
| Pílula "Desconectado" | 5,44 | **2,74** |
| "1 envio falhou" (cor `--danger`) | 6,48 | **1,92** |
| Botão principal desabilitado (opacity .6) | **2,89** | 4,87 |
| "Desconectar" (texto) | 12,25 (cor da tinta, não vermelha) | 12,10 |

Painel (seção "Agenda Google do hóspede"): 1366/1150/768/375 sem overflow (página e seção), rótulo do interruptor 44 px de altura e largura toda, dicas 7,45:1, título 10:1, toast "Configuração salva." aparece, o estado persiste, seção com mesma largura das irmãs.

## Achados

1. **ALTA — O limitador de 10 requisições por 10 min por IP vale para tudo, inclusive o GET que desenha o cartão e o polling de 5 s.** Prova: `guestGoogleCalendar.routes.ts` linha 18 e 33 (`limiter.consume` dentro de `scopeOf`, usado por GET, POST, DELETE, reprocess e retry). No teste, depois de abrir a aba Perfil poucas vezes, o `GET` devolveu 429 "Muitas tentativas. Tente de novo em 8 min." e o clique em "Sim, desconectar" também (alerta "Muitas tentativas. Tente de novo em 10 min."). Efeito: o hóspede não consegue desconectar (revogar o consentimento, LGPD) nem reprocessar; em "Preparando/Tentando de novo" o polling de 5 s gasta as 10 chamadas em cerca de 50 s; hotel ou Wi-Fi compartilhado trava todos. Correção: limitar só as ações de escrita (e com folga para a leitura), por conta+IP, e nunca bloquear "Desconectar".
   - corrigido em 65491214
2. **ALTA — "Desconectar" não é contornado em vermelho (nem tem contorno).** `.showcase .btn { border: 2px solid transparent }` (especificidade 0,2,0) vence `.btn-danger-outline { color/border-color: var(--danger) }` (0,1,0, `base.css`). Medido: borda `rgba(0,0,0,0)`, cor `rgb(18,48,47)`. O botão parece texto solto; a confirmação "Sim, desconectar" idem. Correção: `.showcase .btn-danger-outline` com a cor e a borda.
   - corrigido em 8160ca38 e 07e92f42
3. **MÉDIA — Em falha ao carregar (429, 500, rede), o cartão some em silêncio.** `refresh()` manda `status: 'hidden'` para qualquer erro na primeira leitura, não só 404. Reproduzido: com o 429 do achado 1 o cartão desapareceu de quem está conectado, sem aviso e sem como desconectar. Correção: só 404 esconde; outro erro mostra estado de erro com "Tentar de novo".
   - corrigido em d0ae2157
4. **MÉDIA — Skeleton não tem o tamanho final.** Altura fixa 280 px; o cartão final mede 198 (conectado) a 822 (desconectado em 375). CLS medido 0,138 ao trocar skeleton por cartão (viewport 2048). A regra pede skeleton do tamanho final sem deslocar nada. Correção: reservar a altura do estado mais provável por largura, ou decidir o estado antes de desenhar (o `GET /guests/me` já sabe se há conexão).
   - corrigido em f6b8dd69 e 07e92f42
5. **MÉDIA — Botão principal quebra em 2 linhas no celular (375).** "Conectar ao Google Agenda" e "Reconectar ao Google Agenda": 73 px de altura, 25 px de linha. Correção: rótulo mais curto ("Conectar ao Google") ou botão em largura total com `text-wrap: balance` e altura mínima, sem quebrar palavra.
   - corrigido em 63a06565
6. **MÉDIA — Contraste AA no tema escuro (e botão desabilitado no claro).** `--danger` (#a12622) não é redefinido no escuro: "1 envio falhou" 1,92:1; pílula "Desconectado" 2,74:1. Botão principal desabilitado no claro 2,89:1 (opacity .6; o estado ocupado dura pouco, mas a regra pede ≥ 3:1). O tema escuro só aparece com paleta noturna da empresa (o demo não tem; forcei `data-scheme="dark"`), mas o cliente piloto tem.
   - corrigido em a83cadac e 07e92f42
7. **MÉDIA — Textos do servidor não seguem o idioma.** Em /en/, /es/ e /zh/ os itens em espera e as falhas mostram português: "Conferir todas as reservas: attempt 2 of 6…" e "O Google recusou este envio. Reprocessar costuma resolver se o dado mudou." (`job.what` e `job.reason` vêm da API fixos em pt-BR). O resto do cartão está nos 4 idiomas, sem chave vazando, sem corte (cartão e página sem overflow em 375 nos 3 idiomas). Correção: a API devolve códigos (`kind`, `reasonCode`) e o site traduz.
   - corrigido em 395cf41d
8. **MÉDIA — Foco se perde ao confirmar a desconexão.** Com o teclado: foco em "Desconectar", Enter, a confirmação aparece e `document.activeElement` vira `BODY` (o botão é desmontado). Quem usa teclado ou leitor de tela recomeça do topo e a pergunta não é anunciada (sem `role`/`aria-live`). Correção: mover o foco para "Cancelar" ou "Sim, desconectar" e envolver a pergunta em `role="alertdialog"`/`aria-live`.
   - corrigido em 90b1120e
9. **BAIXA — Estado em "Reconectar" é verbo, igual ao botão.** A pílula diz "Reconectar" e o botão "Reconectar ao Google Agenda"; o estado deveria ser "Reconexão necessária". O alerta de acesso revogado usa o ícone de relógio.
   - corrigido em 7b0c76cc
10. **BAIXA — Em "Reconectar" ainda lista "Tentar de novo" por item falho**, ação inútil sem token válido (primeiro reconectar).
   - corrigido em 7b0c76cc
11. **BAIXA — Acessibilidade do título.** A pílula de estado está dentro do `<h3>`: o nome do título vira "Google AgendaPreparando" (sem espaço) e a mudança de estado não é anunciada (só a região "Último envio" é `aria-live`).
   - corrigido em 7b0c76cc
12. **BAIXA — Painel: interruptor da casa (`.toggle`, componente compartilhado, fora desta feature).** Trilho desligado `--slate` sobre branco: 1,44:1 (< 3:1); anel de foco âmbar sobre branco baixo. O rótulo do interruptor repete o título da seção ("Agenda Google do hóspede" duas vezes).
   - corrigido em 7b0c76cc (parcial: so o rotulo duplicado; trilho e foco do .toggle ficam pendentes, ver evidence.md)

## O que passou

- Chave desligada: nenhum quadro de skeleton nem cartão (282 amostras a cada 15 ms durante o carregamento; seções do Perfil sem o Google); o cartão só monta com `googleCalendarAvailable`.
- Retorno `?google=ok|erro`: aviso certo (`status` / `alert`), parâmetro tirado da barra de endereço, aba Perfil aberta.
- Desconexão em dois toques funciona (aviso "Google Agenda desconectado." em `role=status`, cartão volta a desconectado).
- Estados com ícone + palavra + cor (Desconectado, Preparando, Conectado, Tentando de novo, Com falha, Reconectar); ícones `aria-hidden`; sem emoji de UI; conta mascarada (`r***@example.test`).
- Sem overflow, sem sobreposição e sem pares a menos de 4 px em nenhuma largura; alvos ≥ 44 px; 4 idiomas sem chave vazando e sem corte; `prefers-reduced-motion` desliga a animação do skeleton (conferido na folha de estilo, não emulado); formato 24 h nas horas.
- Painel: seção, interruptor, toast, persistência e largura sem defeito próprio.

## Não coberto

Hover real (conferido só pelas regras da folha), print de tela (não tirado), teste real com o Google (a porta falsa não abre o OAuth), reservas ligadas à conta (o cartão não depende delas).

## Limpeza

Servidores de teste encerrados. O banco de dev ficou com o hóspede `revisor@example.com` (telefone fictício 00) e uma conexão de teste; o interruptor da empresa Reservada ficou ligado.
