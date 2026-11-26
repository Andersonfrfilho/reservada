# Spec 004 — Reservada como produto genérico (cliente fora do código)

> Criada em 2026-11-26. Decisão do Anderson (2026-11-26): o Reservada é produto da Ada para várias empresas;
> **um repositório só, público, genérico**; cada empresa ganha o seu deploy no Railway (mesma imagem, banco e
> variáveis próprios). **Nenhum orçamento, documento comercial ou nome de empresa contratante entra no repositório.**

## 1. Problema

O código nasceu para o primeiro cliente e carrega o cliente dentro dele. Inventário de 2026-11-26 (branch
`feat/sdk-migration`): 192 arquivos rastreados e 510 linhas com o nome, a cidade ou o domínio do cliente; 11 documentos
comerciais (contrato, orçamentos com margem e divisão de lucro, propostas com preço); 26 fotos reais da propriedade;
logos do cliente; um número de WhatsApp real no seed; regra comercial interna no `CLAUDE.md`. Seis pontos acoplam o
comportamento ao cliente (não só o texto):

1. o site sempre carrega o tenant de slug fixo (`frontend-site/src/lib/constants.ts`);
2. o painel mostra um nome de tenant fixo (`frontend-panel/src/ui/AppLayout.tsx`);
3. o servidor troca logos por nome de arquivo do cliente (`staticFiles.ts`), e o script de marca de homologação parte do
   logo do cliente;
4. o seed cria o cliente real (nome, WhatsApp, aviso, pacotes com preço, FAQ) no boot;
5. o `.ics` do hóspede leva nome e cidade fixos;
6. textos de landing, detalhe e rodapé citam cidade e região fixas.

## 2. Objetivo

- O repositório público só contém produto: uma empresa **fictícia** de demonstração ("Pousada Exemplo") no seed, marca
  "Reservada" nos assets padrão, e tudo o que é da empresa vem do **banco** (cadastrado pelo painel ou importado).
- Uma empresa real entra por **pacote da empresa** (diretório fora do repositório: dados + imagens), aplicado por um
  comando de importação que chama os serviços do produto (regra de seed: nada de `INSERT` bruto).
- Uma trava no CI impede que nomes de clientes ou documentos comerciais voltem ao repositório, **sem** que a lista de
  nomes proibidos esteja no repositório.
- O repositório público nasce com **histórico novo** (o histórico atual cita o cliente em 151 commits).

## 3. Fora do escopo

- Multiempresa na mesma instalação (vários tenants num deploy). Continua um tenant por deploy, como decidido; o código
  já é multi-tenant no banco e não pode piorar.
- Mudar comportamento visível do produto além de trocar texto fixo por dado da empresa.
- Deploy (T4.3 da spec 003 continua dependendo do OK do Anderson).

## 4. Requisitos

### R1 — Dados da empresa em runtime
- Nome, cidade/região, frase de apresentação, links (Instagram, Facebook, WhatsApp), localização, aviso, horário,
  textos do robô, FAQ, cardápio, pacotes, respostas rápidas e fotos são **dados do tenant**. O site e o painel leem da
  API; nenhum texto de cliente fica no código.
- O site descobre o tenant pelo deploy: variável `DEFAULT_TENANT_SLUG` do servidor, exposta por um endpoint público
  (não compilada no bundle).
- O painel mostra o nome do tenant da sessão.

### R2 — Marca por empresa
- Logo (completo, símbolo, versão clara) e favicon da empresa são **enviados pelo painel** e guardados como as fotos do
  catálogo (banco, sem bucket), servidos por rota pública com cache.
- Sem logo enviado, entram os assets padrão do produto (marca Reservada).
- O selo 🚧 de homologação deixa de depender de arquivo do cliente: é aplicado pelo app sobre qualquer logo (sobreposição
  em CSS/SVG) fora de produção, mantendo o favicon de homologação.

### R3 — Pacote da empresa e importação
- Formato versionado (`tenant-pack/v1`): `tenant.json` (cadastro, site, links, localização, horário, aviso), `faq.json`,
  `menuItems.json`, `packages.json`, `quickReplies.json`, `botTexts.json` (só os textos editados), `brand/` (logos,
  favicon), `photos/` (vitrine e galeria). Schema zod no repositório; **exemplo completo = a Pousada Exemplo**.
- Comando `make tenant-import PACK=<dir>` idempotente, pelos serviços do produto; relatório do que criou/atualizou.
- O pacote do primeiro cliente sai do código atual e fica **fora do repositório** (local privado; destino final:
  [NEEDS CLARIFICATION] armazenamento privado da Ada — Drive ou repositório privado `ada-comercial`).

### R4 — Repositório sem cliente e sem comercial
- Saem do repositório: documentos comerciais, protótipo do cliente (`docs/preview`, zip, capturas), fotos e logos do
  cliente, o número real de WhatsApp, a regra comercial do `CLAUDE.md`.
- Specs 001–003 ficam, **anonimizadas** ("cliente piloto"), sem tabelas de preço nem divisão de lucro.
- Testes, e2e, envs e scripts usam a Pousada Exemplo, slug `pousada-exemplo`, `dono@exemplo.local`.
- Palavra "sítio" como tipo de propriedade vira "estabelecimento" onde o produto fala com qualquer empresa.

### R5 — Trava contra vazamento
- Teste/CI que varre os arquivos rastreados contra uma lista de termos proibidos lida de **fora** do repositório
  (`FORBIDDEN_TERMS_FILE` local ou segredo `FORBIDDEN_TERMS` no CI), e contra padrões fixos genéricos (ex.: arquivos
  `orcamento*`, `proposta*`, `contrato*` em `docs/`). Sem a lista configurada, o teste avisa e passa só localmente; no CI
  ela é obrigatória.

### R6 — Publicação
- Repositório `Andersonfrfilho/reservada`, **público**, criado com **um commit** do estado limpo.
- O histórico atual (151+ commits) vira `git bundle` guardado no armazenamento privado (R3) antes de qualquer
  publicação.
- [NEEDS CLARIFICATION] Licença: os arquivos dizem "Proprietary, all rights reserved"; publicar código proprietário é
  possível (fonte visível, sem permissão de uso), mas a decisão é do Anderson.
- Publicar só depois de um **varredor independente** confirmar R4/R5 no conteúdo exato que vai subir.

## 5. Critérios de aceite

- A1: `git ls-files | xargs grep -iE "<termos do cliente>"` vazio; nenhum arquivo comercial rastreado.
- A2: `make dev` sobe com a Pousada Exemplo; painel, site e robô funcionam só com ela.
- A3: `make tenant-import PACK=<pacote do primeiro cliente>` num banco novo reproduz o que o seed atual cria (mesmos
  pacotes, cardápio, FAQ, textos, links, aviso) — conferido por teste de equivalência rodado localmente contra o pacote
  privado (não versionado) e por um teste versionado contra o pacote de exemplo.
- A4: logo enviado no painel aparece no painel, no site e no favicon; sem logo, a marca padrão; fora de produção o selo 🚧.
- A5: gates da spec 003 continuam verdes (typecheck, testes, e2e).
- A6: o repositório público tem um commit, sem histórico do cliente; o bundle do histórico existe no armazenamento privado.
