# E2E da spec 003 (T4.1)

Roteiro único no navegador (Playwright, headless): simulador do painel -> pré-reserva -> painel confirma e responde ->
hóspede cadastra, reserva logado e vê a reserva confirmada (contagem de dias, `.ics`, Como chegar). Confere o rodapé da
Ada em cada tela e o console. Verificação por texto, DOM, console e rede; só 3 screenshots de prova no fim.

```bash
make build
cd apps/api && DATABASE_URL=postgres://reservada:reservada@localhost:5442/reservada_sdk PORT=4120 \
  PUBLIC_BASE_URL=http://localhost:4120 bun --env-file=../../envs/env.dev src/main.ts   # WHATSAPP_MODE=simulator
# em outro terminal, na raiz:
PLAYWRIGHT_DIR=/caminho/com/node_modules/playwright make e2e
```

Variáveis: `BASE_URL` (http://localhost:4120), `PLAYWRIGHT_DIR` (pasta que contém `node_modules/playwright`; o repo não
depende de Playwright), `SHOTS_DIR` (docs/shots-003, ignorado no git), `OWNER_EMAIL`, `OWNER_PASSWORD`.

Também mede o movimento (`motionChecks.mjs`: cascata, abas, modal, toasts, aviso, cookies e `reducedMotion`).

Cada execução cria dados novos no banco de dev (hóspede `e2e-<id>@example.test`, duas reservas). Saída: uma linha
`OK`/`FALHA` por verificação e código de saída 1 se algo falhar. Só roda com `WHATSAPP_MODE=simulator`.

Limitadores de taxa: a API recusa o 6º pedido de reserva em 10 min por IP (`requestLimiter`) e o 11º cadastro de hóspede; rodar o
roteiro mais de 4 vezes seguidas em 10 min faz o passo "c" estourar o tempo (a API devolve 429). Reinicie a API para zerar.

`brandChecks` e `photoChecks` apagam a marca e as fotos da empresa; o roteiro guarda as imagens antes (`companyMediaBackup.mjs`) e as restaura no fim, mesmo em caso de falha.

Tela de conversa em notebook (`conversationLayoutChecks.mjs`; também confere que os filtros da lista cabem na coluna, que a página não rola e que, até 820 px de altura, as mensagens ocupam pelo menos 45% da janela): abre uma conversa em 1366×577 (Chrome com barra de aviso), 1366×625, 1280×600, 1366×768, 1920×950 e
1093×520 (notebook com o navegador em 125%) e falha se a conversa tiver menos de 140 px ou se o campo de resposta (ou o aviso da
janela de 24 h) ficar fora da tela. `CONVERSATION_ID` = uma conversa com a janela aberta, para medir o campo de resposta de verdade.
Só lê a tela; não grava nada.
