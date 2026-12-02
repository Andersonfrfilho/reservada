/* Copyright (c) 2026 Ada Technology. PolyForm Noncommercial 1.0.0. */
import {
  bucket,
  defineRailway,
  image,
  postgres,
  preserve,
  project,
  service,
  volume,
} from 'railway/iac'

/**
 * A topologia do projeto na Railway, para **os dois ambientes** (`staging` e `production`), como
 * está no ar em 2026-11-30. Padrão do Transportada (`.railway/railway.ts` de lá).
 *
 * ⚠️ **Um arquivo, dois ambientes que divergem.** Só produção tem `backup` e o bucket
 * `backups-production`; só staging tem `mailpit`, `SMTP_URL` e o bucket `files-staging`. Descrever
 * um lado só e aplicar no outro **apaga** o que ficou de fora — por isso tudo passa por `ctx`.
 *
 * ⚠️ **Segredo nunca entra aqui.** Toda variável que já vive na Railway é `preserve()` ("mantenha o
 * valor que está lá"); nomear uma variável que só existe de um lado não a cria no outro. No IaC,
 * omitir uma variável declarada nos outros serviços é apagá-la.
 *
 * Sem `source` (GitHub): ainda não há repositório; o código sobe por `railway up`. Quando houver,
 * declarar `github(...)` por ambiente, como no Transportada.
 *
 * Mesma imagem, papel por variável (`PROCESS_ROLE`, `FRONTEND_ROLE`): ver "Serviços no deploy" no
 * `CLAUDE.md`.
 */
const BUILD = { buildEnvironment: 'V3', builder: 'RAILPACK' } as const
const REPLICAS = { sfo: 1 } as const
const API_PORT = 4100

/** Nome do projeto e zona DNS vêm do ambiente: dado da empresa não entra no repositório (generic-products). */
function requireEnvironmentVariable(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`Defina ${name} antes de rodar o plano (ver .railway/README.md).`)
  return value
}

const DATABASE_VOLUME = {
  alerts: { usage: { '80': {}, '95': {}, '100': {} } },
  allowOnlineResize: true,
  region: 'sfo',
  sizeMB: 5000,
} as const

export default defineRailway((ctx) => {
  const isProduction = ctx.environment === 'production'
  const zone = requireEnvironmentVariable('RAILWAY_ZONE')
  const stagingPrefix = 'staging.'

  const database = postgres('Postgres', { region: 'sfo' })
  database.deploy = { multiRegionConfig: { sfo: { numReplicas: 1 } } }
  database.networking = { privateNetworkEndpoint: 'postgres' }
  const databaseVolume = volume('postgres-volume', DATABASE_VOLUME)

  const filesBucket = bucket(isProduction ? 'files-production' : 'files-staging', { region: 'iad' })
  const backupsBucket = bucket('backups-production', { region: 'iad' })

  /** Variáveis da `api` e, sem `SERVE_FRONTENDS`, do `worker` e do `cron` (que referenciam a `api`). */
  const backendVariables = {
    APP_ENV: preserve(),
    BUCKET_ACCESS_KEY_ID: preserve(),
    BUCKET_ENDPOINT: preserve(),
    BUCKET_NAME: preserve(),
    BUCKET_REGION: preserve(),
    BUCKET_SECRET_ACCESS_KEY: preserve(),
    DATABASE_URL: preserve(),
    DEFAULT_TENANT_SLUG: preserve(),
    EMAIL_FROM: preserve(),
    EMAIL_MODE: preserve(),
    EMAIL_PROVIDER: preserve(),
    ENV: preserve(),
    EXTRA_ALLOWED_ORIGINS: preserve(),
    GUEST_IDENTITY_PEPPER: preserve(),
    HOST: preserve(),
    JWT_SECRET: preserve(),
    META_ACCESS_TOKEN: preserve(),
    META_APP_SECRET: preserve(),
    META_PHONE_NUMBER_ID: preserve(),
    META_VERIFY_TOKEN: preserve(),
    NODE_ENV: preserve(),
    PANEL_ORIGIN: preserve(),
    PORT: preserve(),
    PROCESS_ROLE: preserve(),
    PROJECT_NAME: preserve(),
    PUBLIC_BASE_URL: preserve(),
    RESEND_API_KEY: preserve(),
    SECRET_ENVELOPE_KEY: preserve(),
    SECRET_ENVELOPE_KEY_ID: preserve(),
    SITE_BASE_PATH: preserve(),
    SITE_ORIGIN: preserve(),
    // Staging manda e-mail ao Mailpit; produção usa o Resend e não tem a variável.
    ...(isProduction ? {} : { SMTP_URL: preserve() }),
    TRUSTED_PROXY_HEADER: preserve(),
    VAPID_PRIVATE_KEY: preserve(),
    VAPID_PUBLIC_KEY: preserve(),
    VAPID_SUBJECT: preserve(),
    WHATSAPP_MODE: preserve(),
  }

  const api = service('api', {
    build: BUILD,
    healthcheck: '/v1/health',
    healthcheckTimeout: 120,
    replicas: REPLICAS,
    // Só produção limita as tentativas de reinício; staging usa o padrão da Railway.
    ...(isProduction ? { deploy: { restartPolicyMaxRetries: 5 } } : {}),
    domains: [
      { domain: `api.${isProduction ? '' : stagingPrefix}${zone}`, port: API_PORT },
    ],
    networking: { privateNetworkEndpoint: 'reservada' },
    env: { ...backendVariables, SERVE_FRONTENDS: preserve() },
  })

  const worker = service('worker', {
    build: BUILD,
    start: 'bun apps/api/src/main.ts',
    healthcheck: '/v1/health',
    replicas: REPLICAS,
    env: backendVariables,
  })

  const cron = service('cron', {
    build: BUILD,
    start: 'bun apps/api/src/main.ts',
    replicas: REPLICAS,
    deploy: { cronSchedule: '0 9 * * *', restartPolicyType: 'NEVER' },
    env: backendVariables,
  })

  const frontendSite = service('frontend-site', {
    build: BUILD,
    start: 'bun apps/api/src/frontendServer.ts',
    healthcheck: '/health',
    replicas: REPLICAS,
    domains: isProduction
      ? [
          { domain: zone, port: API_PORT },
          { domain: `www.${zone}`, port: API_PORT },
        ]
      : [{ domain: `${stagingPrefix}${zone}`, port: API_PORT }],
    env: {
      API_INTERNAL_URL: preserve(),
      APP_ENV: preserve(),
      FRONTEND_ROLE: preserve(),
      HOST: preserve(),
      NODE_ENV: preserve(),
      PANEL_ORIGIN: preserve(),
      PORT: preserve(),
      PUBLIC_BASE_URL: preserve(),
      SITE_BASE_PATH: preserve(),
    },
  })

  const frontendPanel = service('frontend-panel', {
    build: BUILD,
    start: 'bun apps/api/src/frontendServer.ts',
    healthcheck: '/health',
    replicas: REPLICAS,
    domains: [
      { domain: `painel.${isProduction ? '' : stagingPrefix}${zone}`, port: API_PORT },
    ],
    env: {
      API_INTERNAL_URL: preserve(),
      APP_ENV: preserve(),
      FRONTEND_ROLE: preserve(),
      HOST: preserve(),
      NODE_ENV: preserve(),
      PANEL_ORIGIN: preserve(),
      PORT: preserve(),
    },
  })

  /** Dump cifrado do Postgres para o bucket `backups-production`; só produção. */
  const backup = service('backup', {
    build: { ...BUILD, builder: 'DOCKERFILE', dockerfilePath: 'deploy/backup/Dockerfile' },
    replicas: REPLICAS,
    deploy: { cronSchedule: '0 6 * * *', restartPolicyType: 'NEVER' },
    env: {
      APP_DATABASE_URL: preserve(),
      BACKUP_ENCRYPTION_KEY: preserve(),
      BACKUP_ENVIRONMENT: preserve(),
      BACKUP_S3_ACCESS_KEY_ID: preserve(),
      BACKUP_S3_BUCKET: preserve(),
      BACKUP_S3_ENDPOINT: preserve(),
      BACKUP_S3_REGION: preserve(),
      BACKUP_S3_SECRET_ACCESS_KEY: preserve(),
    },
  })

  /** Caixa de e-mail de teste; só staging. */
  const mailpit = service('mailpit', {
    source: image('axllent/mailpit:v1.21'),
    build: BUILD,
    replicas: REPLICAS,
    env: {
      MP_MAX_MESSAGES: preserve(),
      MP_SMTP_AUTH_ACCEPT_ANY: preserve(),
      MP_SMTP_AUTH_ALLOW_INSECURE: preserve(),
      MP_UI_AUTH: preserve(),
      PORT: preserve(),
    },
  })

  const shared = [frontendPanel, cron, worker, database, frontendSite, api, databaseVolume, filesBucket]

  return project(requireEnvironmentVariable('RAILWAY_PROJECT_NAME'), {
    variables: { managed: true },
    resources: isProduction ? [...shared, backup, backupsBucket] : [...shared, mailpit],
  })
})
