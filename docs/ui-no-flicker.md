# Interface sem piscar

Regra do projeto: nenhuma tela, modal ou lista mostra componentes aparecendo, sumindo ou mudando de lugar enquanto carrega.

## Padrão (site e painel)

1. **Reservar o tamanho.** Enquanto os dados não chegam, mostrar skeleton com o tamanho final (`SkeletonCards`, `LoadingState variant="rows"` para listas e `"form"` para seções e formulários, que é o padrão). Spinner só em ponto pequeno demais para um skeleton.
2. **Decidir antes de renderizar.** O bloco só é desenhado quando o dado que decide se ele existe já chegou; nunca renderizar uma versão e trocar depois.
3. **Entrada suave, uma só.** Tokens em `styles/motion-tokens.css` (site) e `styles/motion.css` (painel): `--motion-fast` 150ms, `--motion-base` 250ms, `--motion-slow` 600ms, `--motion-ease` `cubic-bezier(0.22, 1, 0.36, 1)`, `--motion-stagger` entre itens.
   - `.reveal-in`: sobe 12px e aparece (fade), escalonado por `--stagger-index`. Para cards, itens de lista e conteúdo que entra no lugar do skeleton.
   - `RevealHeight` (site; classe `.reveal-height`): bloco que não existia no primeiro desenho (faixa de cupom, aviso de temporada, sugestões) cresce em altura com fade, sem empurrar a página de uma vez.
   - Tabelas e formulários do painel fazem o fade de entrada sozinhos quando substituem o skeleton.
   - Skeleton: brilho suave (`skeleton-shimmer`), sem movimento de layout.
4. **`prefers-reduced-motion`.** Os tokens de duração viram `0s` e as animações são desligadas; o skeleton fica parado.
5. **Imagens** com largura e altura (ou `aspect-ratio`) reservadas; fontes com `font-display: swap` e métricas próximas.
6. **Listas não zeram ao recarregar.** Filtro, página ou recarga mantêm os dados anteriores até os novos chegarem.

## Diálogos e seletores: entrada e saída suaves

- Site: todo diálogo (`.checkout-scrim` + `.checkout`) usa `useAnimatedClose` (`hooks/useAnimatedClose.ts`): o fechar marca `is-closing` e só desmonta depois de ~220 ms. Celular = folha que sobe e desce; a partir de 640 px fade + escala/subida leve. Estilos em `styles/showcase/modal-motion.css`. Dialogo novo: receba `onClose`, renomeie para `onCloseNow`, use `const { close: onClose, isClosing } = useAnimatedClose(onCloseNow)` e ponha `is-closing` no scrim.
- Seletores (`usePopover(ref, panel, { animateExit: true })`): o painel fica montado por 200 ms com `isClosing`; classe `is-closing` no `.popover` e no `.popover-scrim`. O calendário também entra com fade a cada troca de mês (`.months .month`).
- Painel: `ui/Modal.tsx` faz o mesmo com `<dialog>` (`.modal.is-closing` e `::backdrop`).
- `prefers-reduced-motion`: fecha na hora e sem animação.

## Troca de página (site e Minha conta)

`ShowcaseLayout` envolve o `<Outlet />` em `.page-enter` com `key` = caminho: só o miolo entra com fade + subida de 8 px (`--motion-base`); menu, faixa de cupom, rodapé, WhatsApp e chat não remontam. Mudar só `?query` ou `#âncora` não anima (a chave é o caminho). Sem `prefers-reduced-motion`. Não usamos a View Transitions API: o roteador é declarativo (`BrowserRouter`), onde `viewTransition` não existe, e o CSS não atrasa a navegação.
