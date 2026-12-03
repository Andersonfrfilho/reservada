# Tasks — Spec 008

Gates de toda task: typecheck, testes do pacote/app, commit isolado, evidência em `evidence.md`.
SDK: branch + changeset + testes, um PR por fase; merge e publicação só com ok escrito do dono.

## Fase 1 — SDK: formato das fotos
> 🤖 Modelo: `sonnet` (T1.1 → `haiku`)

- [ ] T1.1 `content-module`: use case e rota `uploadImage` genérica (mesmo storage da capa); `uploadCoverImage` vira alias.
      Aceite: teste de rota + OpenAPI lista a rota. (haiku)
- [ ] T1.2 `content-contracts`: parser/renderer — imagem sozinha com título → `<figure>`/`<figcaption>`; parágrafo só de
      imagens (2+) → bloco `gallery` com `data-count`; `plainText` ignora galeria. Testes com posts existentes (sem mudança
      visual de texto).
- [ ] T1.3 `content-ui`: `MarkdownContent` renderiza figura e galeria (grade 2/3/mosaico, CSS por tokens `--adc`) e tela
      cheia acessível (teclado, toque, foco preso, Esc).
- [ ] T1.4 `content-ui`: diálogo "Inserir fotos" — várias, arrastar/colar, legenda e descrição por foto, reordenar,
      redução no navegador (≤ 1600 px, webp) antes do envio, progresso e erro por foto.
- [ ] T1.5 Reservada: subir versões, ligar `uploadImage`, trocar `uploadCoverImage` no importador do pacote; conferir os
      posts existentes em 1366 e 375.

## Fase 2 — SDK: posts da comunidade
> 🤖 Modelo: `sonnet` (T2.1 é 🧠 — validar com `opus`/`architect` antes de implementar)

- [ ] T2.1 🧠 Modelo de dados e portas: migration aditiva (`origin`, autor, `review_note`, `terms_accepted_at`, status
      novos, `content_settings`, `post_reports`), `CommunityAuthorPort`, hooks. Revisão de arquitetura antes do código.
- [ ] T2.2 Use cases da comunidade: criar/editar/excluir próprio post, enviar para aprovação conforme o modo, limite diário,
      limite de fotos, aceite de termos obrigatório, checagem de dono (BOLA) e elegibilidade em toda chamada.
- [ ] T2.3 Use cases de moderação: aprovar, recusar com nota, despublicar, configurações, denúncias; ações em massa com
      resumo por item.
- [ ] T2.4 Rotas públicas/admin + OpenAPI + teste "toda rota está no documento".
- [ ] T2.5 `content-ui`: abas "Da casa"/"Dos hóspedes" na lista pública (estado na URL), selo e nome exibido, botão denunciar.
- [ ] T2.6 `content-ui`: tela "Minhas histórias" (editor da Fase 1, status, motivo da recusa, termos) e fila de moderação no
      admin (filtro de origem, contador, configuração da empresa).

## Fase 3 — Reservada
> 🤖 Modelo: `sonnet`

- [ ] T3.1 `CommunityAuthorPort`: sessão do hóspede → conta; elegibilidade por reserva confirmada com check-out passado no
      fuso da empresa. Testes: sem reserva, futura, cancelada, concluída, outra empresa.
- [ ] T3.2 Rate limit por IP e por conta em autoria e denúncia; mensagens genéricas.
- [ ] T3.3 Hooks: sino da equipe ao chegar post; e-mail ao hóspede (aprovado/recusado) com modelos `.html` versionados +
      script idempotente; variáveis novas no catálogo do editor.
- [ ] T3.4 Telas: aba "Minhas histórias" na área do hóspede; abas no blog do site; painel com contador, filtro e configuração.
- [ ] T3.5 Seeds de demonstração (posts de hóspede fictícios, pendente/publicado/recusado), removíveis por comando.

## Fase 4 — Verificação
> 🤖 Modelo: `sonnet`

- [ ] T4.1 Matriz do `feature-review.md` (§1–§6, §9) em 1366/768/375 no servidor de dev do dono; critérios 1–7 do `spec.md`.
- [ ] T4.2 Auditoria `security.md`: BOLA nas rotas de autoria, PII em log/resposta, rate limit, termos gravados.
- [ ] T4.3 `code-reviewer` (sonnet) no diff do SDK e do app; achados corrigidos antes de pedir merge.

## Prompt de execução

```text
/oh-my-claudecode:autopilot Execute a spec specs/008-blog-dos-hospedes/ do reservada (leia spec.md, plan.md e tasks.md
antes de começar). Uma task por vez, na ordem do tasks.md. SDK em ../adatechnology-packages, um PR por fase (branch +
changeset + testes); nunca fazer merge nem publicar sem ok escrito do dono.
Modelos: T1.1 → executor model=haiku · Fase 1 restante → executor model=sonnet · T2.1 🧠 → desenho validado por
architect model=opus antes de implementar · Fases 2–4 → executor model=sonnet · revisão final → code-reviewer model=sonnet.
Escalada: gate falhou 2x → sobe um nível (haiku→sonnet→opus) e registra em evidence.md.
Cada task fecha com typecheck + testes + commit isolado, evidência em evidence.md.
Pare e pergunte antes de: merge/publicação de pacote, deploy, gravar dados em staging/produção, migration destrutiva.
```
