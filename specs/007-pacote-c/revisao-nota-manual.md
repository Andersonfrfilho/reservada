# Revisão de tela: Emitir nota manual (2026-12-18)

Revisor separado de quem escreveu. Ambiente local (API 4100, painel 5180, Playwright headless, 1366/1150/768/375), empresa de dev em
homologação sem certificado (`canIssue=false` real). Os estados com `canIssue=true`/produção foram obtidos interceptando só o GET
`invoice-suggestion` no navegador; o POST foi interceptado ou rejeitado pelo schema (corpo inválido), nenhum emissor foi chamado.
Prints em `evidencia-nota-manual/` (homologacao-*, producao-*, sem-notas-*).

Nota de ambiente (não é defeito da feature): o banco de dev estava sem a coluna `company_fiscal_settings.final_consumer_indicator`
(migration 0073 divergente); foi adicionada à mão no banco LOCAL para o GET de configuração fiscal parar de dar 500.

## Defeitos reprovados

| # | Sev. | Onde | Problema (medido) | Correção |
|---|---|---|---|---|
| 1 | BLOQUEADOR | `ReservationInvoices.tsx:122` (`disabled={!hasNotes}`) e `:131` (`hidden={!isOpen}`) | Reserva sem nota: gatilho desabilitado, painel `hidden`, botão "Emitir nota manual" invisível (medido 1366 e 375). A tela é inalcançável justo no caso principal. | Tirar o botão do painel recolhido (colocar no cabeçalho/fora do `hidden`) ou deixar o gatilho habilitado quando `can('company:manage')`. |
| 2 | ALTA | `styles/reservations.css:115-116` | A partir de 900px (1366 e 1150) o campo "Valor unitário" fica com 69px (colunas `137/147/68/158/139`): texto cortado (`scrollWidth 117 > clientWidth 67`, "R$ 1.5"), rótulo quebra em 2 linhas, "Subtotal" colado no valor. Não aparece em 768/375. | Grid `minmax(0,2fr) 150px minmax(150px,1fr) auto auto` ou quebrar o item em duas linhas; subtotal com `gap`. |
| 3 | MÉDIA | `ManualInvoiceDialog.tsx:48,76,87` | `isTouched` só vira true no submit, mas o botão fica `disabled` quando inválido: as mensagens "Descreva com pelo menos 2 caracteres" / "Informe o valor unitário" nunca aparecem sozinhas (medido; só aparecem com item vazio e clique forçado). Usuário vê botão cinza sem motivo. | Mostrar o erro ao sair do campo (blur) ou ao adicionar item, ou não desabilitar o botão. |
| 4 | MÉDIA | `ManualInvoiceDialog.tsx:80-82` | CPF/CNPJ sem validação no cliente: "123" habilita o envio e a API (real) devolve em inglês "Too small: expected string to have >=11 characters", exibido no campo. | Validar 11/14 dígitos no cliente (botão/erro) e traduzir/mapear a mensagem. |
| 5 | MÉDIA | `Modal` (escape) usado em `ManualInvoiceDialog.tsx:96` | Esc fecha o diálogo da nota E o detalhe da reserva atrás (2 `.modal-card` -> 0). Foco depois de fechar vai para `body`, não para "Emitir nota manual". | Esc fecha só o modal do topo; devolver o foco ao gatilho. |
| 6 | MÉDIA | `ManualInvoiceDialog.tsx:94-97`, `reservations.css:113` | Skeleton menor que o conteúdo: 381px vs 610px (1366/1150) e 381 vs 880 (768): o diálogo salta ao carregar. | Skeleton com a altura final (3 blocos de campo + total + rodapé). |
| 7 | BAIXA | `ManualInvoiceDialog.tsx:84` / `manualInvoiceDraft.ts:62` | Valor sem teto no cliente: digitar 10 dígitos dá R$ 99.999.999,99 e o servidor aceita no máximo R$ 1.000.000,00 por unidade (erro em inglês só depois). Digitar "12,5" vira R$ 1,25 (máscara em centavos; esperado dos campos da casa, mas surpreende em colagem). | Limitar a máscara ao teto e/ou validar `unit`; avisar o limite. |
| 8 | BAIXA | `ManualInvoiceDialog.tsx:79` | Com 20 itens o "Adicionar item" fica desabilitado sem dizer por quê; a ação (Voltar/Emitir) não é fixa no rodapé: com 20 itens o rodapé está a ~9800px no celular. | Texto "Máximo de 20 itens" e rodapé `position: sticky`. |
| 9 | BAIXA | `ManualInvoiceItems.tsx:30` | Ao remover um item o foco vai para `body`. | Mover o foco para o campo descrição do item anterior/próximo. |
| 10 | BAIXA | `ManualInvoiceDialog.tsx:71-75` | Com `canIssue=false` o formulário completo continua editável com botão cinza; o bloqueio (texto técnico longo, 6 linhas a 375px, com siglas "cIndOp") não aponta para Empresa > Fiscal. | Esconder/desabilitar os campos e linkar Empresa > Fiscal. |

## Aprovado

- Overflow horizontal 0 na página, no card e no corpo do diálogo, nos 4 tamanhos e nos 20 itens.
- Alvos de toque: nenhum abaixo de 44px (inclui Fechar, stepper, toggle 44px de altura) em 375.
- Nenhum par de interativos com folga < 4px no estado normal (os achados de sobreposição com "Fechar" são o cabeçalho fixo sobre conteúdo rolado).
- 375: diálogo em folha de tela cheia (0,0 375x812), itens empilhados; 768 empilhado, 1366/1150 em linha (com o defeito 2).
- Foco visível (outline 3px) em todos os campos/botões e no Toggle por teclado; Tab/Enter/Esc funcionam; foco inicial no diálogo ("Fechar").
- Botão desabilitado: "Emitir nota..." texto 63,90,89 sobre 211,217,217 = 5,2:1; Remover/menos desabilitados ~3,9:1 (>= 3:1) e `not-allowed`.
- Produção: chip "Produção", aviso "Nota real, com valor fiscal." (`role=alert`), botão "Emitir nota real" desabilitado até ligar o Toggle, volta a desabilitar ao desligar. Pré-preenchimento = valor da reserva menos faturado (R$ 1.000,00 com 1.500 e 500 faturados).
- Erro 400 mapeado: `items.0.description` -> campo descrição, `items.0.unitCents` -> valor unitário, `takerDocument` -> CPF/CNPJ (`aria-invalid` e `aria-describedby`); corpo enviado correto (`unitCents` 123456 para "1234,56").
- Valores: "1234,56" -> R$ 1.234,56; "0,01" -> R$ 0,01; letras ignoradas; subtotal e total corretos; 20 itens (limite) bloqueia o 21º; remover volta a 19 e reabilita "Adicionar".
- Seção "Notas fiscais" com notas: sem overflow em 375 (331px, rightmost 352 de 375).

Não verificado: emissão real (proibida); fluxo com certificado real (portão fechado no ambiente).
