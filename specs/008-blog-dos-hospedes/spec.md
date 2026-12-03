# Spec 008 — Blog com posts da casa e dos hóspedes

Decidido pelo dono em 2026-12-02. O blog (Novidades) deixa de ser só da equipe: **quem já se hospedou também posta**,
com fotos bem diagramadas. Vale para todo produto que usa o trio de conteúdo do SDK; o Reservada é o primeiro.

## 1. Problema

- Hoje só a equipe escreve posts. Hóspede satisfeito não tem onde contar a experiência no site da empresa.
- Foto no texto sai como `<img>` solto: sem legenda, sem galeria, sem ampliar. Envio de uma foto por vez, limite de 1 MB
  (foto de celular tem 3–10 MB): o primeiro envio do celular falha.

## 2. Decisões do dono

| Ponto | Decisão |
|---|---|
| Quem posta | Equipe (como hoje) e **hóspede que já se hospedou** (reserva confirmada com check-out no passado) |
| Aprovação | **Configurável por empresa** no painel: `aprovar antes` (padrão) ou `publicar direto` |
| Exibição | Uma página de blog com **duas abas**: "Da casa" e "Dos hóspedes" |
| Formato das fotos | Foto com legenda, galeria em grade (2 lado a lado, 3 em trio, 4+ mosaico), ampliar em tela cheia, várias fotos por envio, redução no navegador |

## 3. Comportamento

### 3.1 Fotos (equipe e hóspede, mesmo editor)

- `![descrição](url "legenda")` sozinha no parágrafo → foto com legenda.
- Parágrafo só com 2+ imagens → galeria em grade; clicar abre tela cheia (setas, deslizar, Esc, foco preso, `aria`).
- "Inserir fotos": várias de uma vez (escolher, arrastar, colar), legenda e descrição por foto, reordenar antes de inserir.
- O navegador reduz para até 1600 px em `.webp` antes de enviar; o servidor revalida tipo e tamanho (nunca confia no cliente).
- Continua Markdown comum: posts antigos ganham o formato novo sem migração.

### 3.2 Post do hóspede

- Na área do hóspede, aba "Minhas histórias": escrever, ver status (rascunho, aguardando aprovação, publicado, recusado com
  motivo), editar e excluir.
- Só aparece para conta elegível; a API recusa (`403 COMMUNITY_AUTHOR_NOT_ELIGIBLE`) mesmo que a tela seja burlada.
- Ao enviar: aceite dos termos (tenho direito sobre as fotos; pessoas que aparecem concordaram; a empresa pode exibir e
  remover). Sem aceite, não envia.
- Nome exibido: escolhido pelo hóspede (padrão: primeiro nome + inicial). Nunca nome completo, e-mail ou telefone.
- Editar um post publicado em modo `aprovar antes` volta para `aguardando aprovação`; o publicado anterior continua no ar
  até a aprovação.

### 3.3 Moderação (painel)

- Lista de posts com filtro por origem (Da casa / Dos hóspedes) e status, contador de "aguardando aprovação" no menu.
- Aprovar, recusar com motivo (o hóspede vê e recebe e-mail), despublicar e excluir; em massa com resumo do que falhou.
- Configuração da empresa: modo de aprovação, limite de posts por hóspede por dia (padrão 3), fotos por post (padrão 12).
- Aviso à equipe (sino) quando chega post para aprovar.
- Trilha de auditoria: ator, alvo, ação, antes/depois, origem (painel / hóspede).

### 3.4 Site

- Blog com abas "Da casa" e "Dos hóspedes"; a aba fica na URL (`?origem=hospedes`) e no link compartilhado.
- Post de hóspede mostra selo "Hóspede", nome exibido e mês da estadia; sem dado pessoal.
- Botão "Denunciar" em post de hóspede: motivo curto, limite por IP; denúncia chega ao painel.

## 4. Fora do escopo

Comentários e curtidas; vídeo; post de quem não se hospedou; publicação automática no Instagram; IA de moderação.

## 5. Critérios de aceite

1. Equipe e hóspede inserem 8 fotos de celular (≥ 5 MB cada) num post sem erro; cada uma chega ao bucket com ≤ 1600 px.
2. Post com 3 fotos seguidas mostra trio no computador (1366) e no celular (375), sem rolagem horizontal; tela cheia funciona
   por teclado e toque.
3. Conta sem estadia concluída recebe 403 na API de autoria; com estadia, posta.
4. Modo `aprovar antes`: post do hóspede não aparece no site até a aprovação; recusado mostra o motivo ao hóspede.
   Modo `publicar direto`: aparece na hora e a equipe consegue despublicar.
5. 4º post do mesmo hóspede no dia → `429` com mensagem clara.
6. Nenhum log, payload de fila ou resposta pública contém e-mail, telefone ou nome completo do hóspede.
7. Posts existentes renderizam igual ou melhor, sem migração de dados.
