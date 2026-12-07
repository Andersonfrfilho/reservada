# Espelhar produção no staging (`staging-refresh`)

Serviço cron **só no ambiente staging** (`deploy/staging-refresh/`, código em
`apps/api/src/infra/database/stagingRefresh/`). Segunda-feira 08:00 UTC, ou "Run now" no Railway.

## O que faz

1. Baixa o ciclo mais novo do backup cifrado de produção (`db-backups/production/manifest.jsonl` no bucket
   `backups-production`), confere o sha256 e decifra. Produção só é lida.
2. Restaura num banco temporário `staging_refresh_source` no Postgres do staging e roda as migrations do app
   (schema de staging).
3. Limpa (`sanitizeProductionCopy.sql`): apaga conversas, mensagens, e-mails enviados, sessões, tokens, aparelhos de
   push, auditoria, notas fiscais e todo segredo selado de produção; hóspedes, clientes, contatos e leads viram
   fictícios (`Hóspede N`, telefones `550N…`, e-mails `@exemplo.invalid`); CPF, documentos e endereços somem.
4. Devolve o que é do staging: senha das contas da equipe que existem nos dois (quem só existe em produção usa
   "Esqueci minha senha", o e-mail cai no Mailpit), contas da equipe só do staging e as conexões de teste
   (Stripe, Beds24, certificado, linhas Evolution).
5. Trava (`assertNoPersonalData.sql`): se sobrar e-mail ou celular fora das tabelas de configuração, para sem tocar
   no staging.
6. Substitui o banco do staging numa transação só (`pg_restore --clean --single-transaction`) e copia do bucket de
   produção para o de staging só os arquivos que o banco limpo ainda usa (mesmas chaves).

## Variáveis do serviço (staging)

| Variável | Valor |
|---|---|
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
| `DEFAULT_TENANT_SLUG` | `${{api.DEFAULT_TENANT_SLUG}}` |
| `BUCKET_NAME`, `BUCKET_ENDPOINT`, `BUCKET_REGION`, `BUCKET_ACCESS_KEY_ID`, `BUCKET_SECRET_ACCESS_KEY` | `${{api.<mesma>}}` (bucket do staging) |
| `SOURCE_BACKUP_ENVIRONMENT` | `production` |
| `BACKUP_ENCRYPTION_KEY`, `BACKUP_S3_*` | os do serviço `backup` de produção |
| `SOURCE_BUCKET_*` (5) | os `BUCKET_*` da `api` de produção |

`RAILWAY_ENVIRONMENT_NAME` diferente de `staging` recusa rodar; bucket de staging igual ao de produção também.

## Depois de rodar

Reiniciar `api`, `worker` e `cron` do staging. Chaves ligadas só no staging (ex.: chat do site) voltam ao valor de
produção: religar no painel se for preciso.
