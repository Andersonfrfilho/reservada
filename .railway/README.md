# Configuração da Railway

A topologia do projeto Reservada na Railway está descrita em código, para os dois
ambientes (`staging` e `production`), em:

```txt
.railway/railway.ts
```

O arquivo descreve serviços (`api`, `worker`, `cron`, `frontend-site`, `frontend-panel`, `backup`,
`mailpit`), o Postgres e seu volume, os buckets, domínios, comandos de início, healthchecks, cron e
política de reinício. Toda variável é declarada **só pelo nome** com `preserve()` ("mantenha o valor
que já está na Railway"): segredo nunca entra no repositório.

## Instalar o SDK

O arquivo importa `railway/iac`. Fora do `package.json` do produto, instale o SDK onde preferir e
deixe `.railway/node_modules` apontando para ele (a pasta não é versionada):

```bash
npm install railway   # na raiz do repositório, ou em uma pasta temporária com link para .railway/node_modules
```

## Variáveis do plano

Nome do projeto e zona DNS não ficam no repositório. Exporte antes de qualquer `plan`/`apply`:

```bash
export RAILWAY_PROJECT_NAME=<nome do projeto na Railway>   # railway status
export RAILWAY_ZONE=<zona DNS do site, sem staging.>        # domínio raiz de produção
```

## Comandos

Prévia do que a Railway mudaria (leitura pura, nunca altera nada):

```bash
railway config plan --environment staging
railway config plan --environment production
```

Esperado hoje: `Your Railway configuration is already up to date.` nos dois.

Aplicar (só com ok do dono; `apply` altera a Railway):

```bash
railway config apply --environment <ambiente>
```

Reimportar do painel (por exemplo depois de criar domínio ou serviço pela interface):

```bash
railway config pull --variables managed --environment <ambiente> --force
```

O `pull` descreve **um** ambiente; o arquivo versionado cobre os dois por `ctx.environment`. Mescle à
mão, nunca sobrescreva com o `pull`.

## Notas

- **Um arquivo, dois ambientes.** Só produção tem `backup` e o bucket `backups-production`; só staging
  tem `mailpit`, `SMTP_URL` e o bucket `files-staging`; só produção limita `restartPolicyMaxRetries`
  da `api`. Aplicar um arquivo que omite o que existe no ambiente **apaga** o recurso.
- **Omitir variável é apagá-la** (`variables: { managed: true }`). Variável nova no painel precisa ser
  declarada aqui com `preserve()` antes do próximo `apply`.
- Sem `source` GitHub: o código sobe por `railway up`. Declarar `github(...)` quando houver repositório.
- Buckets: um por ambiente, credenciais por referência (`${{<bucket>.VARIAVEL}}`), nunca coladas.
- Desligar e religar ambiente nunca passa por aqui: só `deploymentStop`/`deploymentRestart`.
- Regras do ecossistema: `railway-projects.md` (workspace `AdA Technology`, nomes de ambiente e de banco).
