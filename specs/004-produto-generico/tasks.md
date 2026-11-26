# Tasks — Spec 004 (produto genérico)

> Gates de toda task: `make typecheck`, `make test ENV=test DATABASE_URL=postgres://reservada:reservada@localhost:5442/reservada_sdk_test`,
> `make build`, `make e2e` (API da 4120 reiniciada), commit isolado, evidência em `specs/004-produto-generico/evidence.md`.
> Nunca escrever o nome do primeiro cliente em arquivo novo do repositório (nem em teste, nem em evidência): usar "primeiro cliente".

## Fase 0 — Preparação
> 🤖 Modelo: `sonnet`

- [ ] T0.1 Bundle de segurança: `git bundle create ~/Documents/personal/.reservada-private/history/reservada-<data>.bundle --all`
  e `git bundle verify`. Lista de termos proibidos em `~/.config/reservada/forbidden-terms.txt` (fora do repositório).
- [ ] T0.2 Script de extração (fora do repositório, em `~/Documents/personal/.reservada-private/tools/`) que gera o pacote
  do primeiro cliente a partir do seed atual, fotos e logos, em `~/Documents/personal/.reservada-private/packs/<cliente>/`.

## Fase 1 — Dados da empresa em runtime
> 🤖 Modelo: `sonnet`

- [ ] T1.1 `GET /v1/public/site-config` (`tenantSlug`, `environment`); site sem slug no bundle.
- [ ] T1.2 Campos de apresentação do tenant (`tagline`, `cityLabel`, `regionLabel`) no `siteSettings` + painel → Site.
- [ ] T1.3 Site: landing, detalhe, produtos, rodapé, `.ics`, compartilhar, aviso e `aviso.js` leem nome/cidade/região/links
  do tenant; sem texto de cliente no código.
- [ ] T1.4 Painel: nome do tenant da sessão (sai `TENANT_NAME`); "sítio" → "estabelecimento" nos textos do produto;
  placeholders neutros.
- [ ] T1.5 Textos padrão do robô e exemplos do catálogo de variáveis neutros (`{{tenantName}}`); título das Novidades
  a partir do tenant.

## Fase 2 — Marca por empresa
> 🤖 Modelo: `sonnet` (T2.2 🧠 revisada por `security-reviewer`)

- [ ] T2.1 `TenantMediaStore` sobre a loja de imagens; rota pública de mídia com cache e tipo por bytes.
- [ ] T2.2 🧠 Envio de logo/símbolo/versão clara/favicon no painel → Site → Marca; SVG sanitizado ou recusado.
- [ ] T2.3 Painel e site usam a marca do tenant com fallback para a marca Reservada; selo 🚧 por sobreposição fora de
  produção; favicon de homologação gerado a partir do favicon do tenant; `staticFiles.ts` sem nomes de cliente;
  `scripts/brand/` genérico.
- [ ] T2.4 Fotos da vitrine/galeria/hero como mídia do tenant (painel → Site → Fotos); site lê do tenant.

## Fase 3 — Pacote da empresa
> 🤖 Modelo: `sonnet`

- [ ] T3.1 Schema `tenant-pack/v1` (zod) + `make tenant-import PACK=<dir>` idempotente pelos serviços, com relatório.
- [ ] T3.2 Pacote de exemplo "Pousada Exemplo" versionado (dados fictícios, imagens geradas/neutras, licença livre);
  `make dev` importa esse pacote; seed do primeiro cliente sai do código.
- [ ] T3.3 Teste de equivalência local (não versionado o pacote): importar o pacote do primeiro cliente num banco
  descartável reproduz o seed antigo (pacotes, cardápio, FAQ, textos, links, aviso, opções do menu). Resultado na evidência
  sem citar o nome.

## Fase 4 — Limpeza do repositório
> 🤖 Modelo: `haiku` (T4.3 → `sonnet`)

- [ ] T4.1 Testes, e2e, envs e scripts com a Pousada Exemplo (`pousada-exemplo`, `dono@exemplo.local`); telefones de
  teste neutros.
- [ ] T4.2 Saem do repositório (movidos para o privado): `docs/contratos`, `docs/orcamento*`, `docs/proposta*`,
  `docs/arquivo`, `docs/imagens/proposta*`, `docs/preview`, `docs/prototipo-*.zip`, `docs/cardapio-preview`,
  `deploy/preview`, fotos e logos do cliente, `seed-data` do cliente.
- [ ] T4.3 Specs 001–003, `README.md`, `CLAUDE.md` anonimizados ("cliente piloto"), sem preços, divisão de lucro nem regra
  comercial; a regra comercial do `CLAUDE.md` vai para o privado.

## Fase 5 — Trava e varredura
> 🤖 Modelo: `sonnet`; T5.2 por `verifier` independente

- [ ] T5.1 `scripts/guard/forbiddenTerms.ts` + teste + alvo `make guard`; padrões fixos de arquivo comercial versionados;
  CI (quando houver) com segredo `FORBIDDEN_TERMS`.
- [ ] T5.2 Varredura independente do conteúdo exato a publicar (árvore do commit órfão): termos, imagens (EXIF/metadados),
  PDFs, base64 embutido, `bun.lock`, cabeçalhos.

## Fase 6 — Publicação
> 🤖 Orquestrador. ⛔ Só com as [NEEDS CLARIFICATION] respondidas.

- [ ] T6.1 [NEEDS CLARIFICATION] Destino privado do pacote do cliente, documentos comerciais e bundle (Drive ou
  repositório privado `ada-comercial`).
- [ ] T6.2 [NEEDS CLARIFICATION] Licença do repositório público (manter "Proprietary, all rights reserved" ou outra).
- [ ] T6.3 Commit órfão do estado limpo → `Andersonfrfilho/reservada` público; `origin` local aponta para ele; aviso à
  sessão que usa `~/Documents/personal/reservada`.

## Prompt de execução

Spec com [NEEDS CLARIFICATION] aberto (T6.1, T6.2): as Fases 0–5 podem executar; a Fase 6 espera as respostas.

```text
/oh-my-claudecode:autopilot Execute a spec specs/004-produto-generico/ no worktree
~/Documents/personal/reservada-wt/sdk-migration (branch feat/generic-product). Leia spec.md, plan.md e tasks.md antes.
Uma task por vez, na ordem. Modelos: Fases 0–3 e 5 → executor model=sonnet · Fase 4 → executor model=haiku (T4.3 sonnet) ·
T2.2 🧠 → revisão por security-reviewer · T5.2 → verifier independente.
Escalada: gate falhou 2x → sobe um nível e registra em evidence.md.
Cada task fecha com typecheck + testes (ENV=test, banco reservada_sdk_test) + build + e2e + commit isolado + evidência.
Nunca escrever o nome do primeiro cliente em arquivo do repositório. Pare e pergunte antes de: Fase 6, migration
destrutiva, qualquer push.
```
