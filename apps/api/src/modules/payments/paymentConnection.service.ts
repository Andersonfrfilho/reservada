// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ASAAS_API_KEY_PREFIX, ASAAS_API_URL, type AsaasProviderConfig, type FetchLike } from '@adatechnology/asaas-payment-provider';
import { randomBytes } from 'node:crypto';

import { and, eq, sql } from 'drizzle-orm';

import { createLogger } from '@/shared/logging/logger';
import type { Database, DatabaseExecutor } from '@/infra/database/connection';
import { companyPaymentConnections } from '@/infra/database/schema';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import type { ActorParams } from '@/modules/tenants/tenants.service';

import {
  PAYMENT_CONNECTION_TEST_STATUS, PAYMENT_ENVIRONMENT, PAYMENT_PROVIDER, WEBHOOK_TOKEN_RANDOM_BYTES,
  type PaymentConnectionTestStatus, type PaymentEnvironment,
} from './paymentConnection.constant';
import { PaymentConnectionInvalidError, PaymentConnectionNotConfiguredError } from './paymentConnection.errors';
import type { PaymentConnectionSummary, PaymentConnectionTestOutcome, SavePaymentConnectionParams, TestPaymentConnectionParams } from './paymentConnection.types';
import type { PaymentConnectionVault } from './paymentConnectionVault';

const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const PROBE_TIMEOUT_MS = 10_000;
const PROBE_USER_AGENT = 'reservada-payments/1.0';
const logger = createLogger('payments.asaas-connection');

type ConnectionRow = typeof companyPaymentConnections.$inferSelect;

function environmentOfKey(apiKey: string): PaymentEnvironment {
  const environment = Object.values(PAYMENT_ENVIRONMENT).find((candidate) => apiKey.startsWith(ASAAS_API_KEY_PREFIX[candidate]));
  if (!environment) throw new PaymentConnectionInvalidError('Esta não parece uma chave de API do Asaas (ela começa com $aact_hmlg_ no sandbox ou $aact_prod_ em produção)', [{ path: 'apiKey', message: 'Chave de API inválida' }]);
  return environment;
}

export class PaymentConnectionService {
  constructor(
    private readonly database: Database,
    private readonly vault: PaymentConnectionVault,
    private readonly providerFetch?: FetchLike,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async getSummary(tenantId: string): Promise<PaymentConnectionSummary> {
    const [row] = await this.database.select().from(companyPaymentConnections).where(eq(companyPaymentConnections.tenantId, tenantId));
    return row ? this.summarize(row) : { isConfigured: false };
  }

  // The key is sealed on arrival and never read back by any route; leaving a secret out keeps the one already stored.
  async save(params: SavePaymentConnectionParams): Promise<PaymentConnectionSummary> {
    const [previous] = await this.database.select().from(companyPaymentConnections).where(eq(companyPaymentConnections.tenantId, params.tenantId));
    if (previous) await this.update({ ...params, previous });
    else await this.create(params);
    return this.getSummary(params.tenantId);
  }

  // The token is made here, never chosen by a person: it is returned once for the owner to paste in Asaas and only its sealed copy is kept. A new one replaces the old at once.
  async generateWebhookToken(params: ActorParams): Promise<string> {
    const webhookToken = randomBytes(WEBHOOK_TOKEN_RANDOM_BYTES).toString('base64url');
    const sealed = await this.vault.seal({ tenantId: params.tenantId, secret: webhookToken, field: 'webhookToken' });
    await this.database.transaction(async (transaction) => {
      const [previous] = await transaction.select().from(companyPaymentConnections).where(eq(companyPaymentConnections.tenantId, params.tenantId)).for('update');
      if (!previous) throw new PaymentConnectionNotConfiguredError();
      await transaction.update(companyPaymentConnections).set({ sealedWebhookToken: sealed, updatedBy: params.actorId, updatedAt: this.now() }).where(eq(companyPaymentConnections.tenantId, params.tenantId));
      await recordAudit({
        executor: transaction, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.PAYMENT_WEBHOOK_TOKEN_GENERATED,
        targetKind: 'payment_connection', targetId: params.tenantId, metadata: { provider: PAYMENT_PROVIDER.ASAAS, isReplacing: previous.sealedWebhookToken !== null },
      });
    });
    return webhookToken;
  }

  async remove(params: ActorParams): Promise<PaymentConnectionSummary> {
    await this.database.transaction(async (transaction) => {
      const removed = await transaction.delete(companyPaymentConnections).where(eq(companyPaymentConnections.tenantId, params.tenantId)).returning({ environment: companyPaymentConnections.environment });
      if (removed.length === 0) throw new PaymentConnectionNotConfiguredError();
      await recordAudit({
        executor: transaction, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.PAYMENT_CONNECTION_REMOVED,
        targetKind: 'payment_connection', targetId: params.tenantId, metadata: { provider: PAYMENT_PROVIDER.ASAAS, environment: removed[0]?.environment },
      });
    });
    return { isConfigured: false };
  }

  // A read that changes nothing. A candidate key is proven without being stored; only the stored key's result is recorded.
  async testConnection(params: TestPaymentConnectionParams): Promise<PaymentConnectionTestOutcome> {
    if (params.apiKey) return this.testCandidate({ ...params, apiKey: params.apiKey });
    return this.testStored(params);
  }

  // The seam for the charge module (`resolveProvider`): the opened key lives only in this config, never in a log or a response.
  async loadProviderConfig(tenantId: string): Promise<AsaasProviderConfig | undefined> {
    const [row] = await this.database.select().from(companyPaymentConnections).where(eq(companyPaymentConnections.tenantId, tenantId));
    return row ? this.openConfig(row) : undefined;
  }

  private async openConfig(row: ConnectionRow): Promise<AsaasProviderConfig> {
    const tenantId = row.tenantId;
    const [apiKey, webhookToken] = await Promise.all([
      this.vault.open({ tenantId, sealed: row.sealedApiKey, field: 'apiKey' }),
      row.sealedWebhookToken ? this.vault.open({ tenantId, sealed: row.sealedWebhookToken, field: 'webhookToken' }) : Promise.resolve(''),
    ]);
    return { apiKey, environment: row.environment as PaymentEnvironment, webhookToken, ...(this.providerFetch ? { fetch: this.providerFetch } : {}) };
  }

  private async testCandidate(params: TestPaymentConnectionParams & { readonly apiKey: string }): Promise<PaymentConnectionTestOutcome> {
    const environment = environmentOfKey(params.apiKey);
    const status = await this.probe({ apiKey: params.apiKey, environment, webhookToken: '', ...(this.providerFetch ? { fetch: this.providerFetch } : {}) });
    await this.auditTest({ executor: this.database, params, environment, status, isCandidate: true });
    return { ...(await this.getSummary(params.tenantId)), test: { status, environment, isCandidate: true } };
  }

  private async testStored(params: TestPaymentConnectionParams): Promise<PaymentConnectionTestOutcome> {
    const [row] = await this.database.select().from(companyPaymentConnections).where(eq(companyPaymentConnections.tenantId, params.tenantId));
    if (!row) throw new PaymentConnectionNotConfiguredError();
    const config = await this.openConfig(row);
    const status = await this.probe(config);
    await this.database.transaction(async (transaction) => {
      // The key may have been replaced while the provider answered: the result then belongs to a key that is gone.
      await transaction.update(companyPaymentConnections).set({ lastTestedAt: this.now(), lastTestStatus: status })
        .where(and(eq(companyPaymentConnections.tenantId, params.tenantId), eq(companyPaymentConnections.sealedApiKey, row.sealedApiKey)));
      await this.auditTest({ executor: transaction, params, environment: config.environment, status, isCandidate: false });
    });
    return { ...(await this.getSummary(params.tenantId)), test: { status, environment: config.environment, isCandidate: false } };
  }

  private async auditTest(input: { readonly executor: DatabaseExecutor; readonly params: TestPaymentConnectionParams; readonly environment: PaymentEnvironment; readonly status: PaymentConnectionTestStatus; readonly isCandidate: boolean }): Promise<void> {
    const { executor, params, environment, status, isCandidate } = input;
    await recordAudit({
      executor, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.PAYMENT_CONNECTION_TESTED,
      targetKind: 'payment_connection', targetId: params.tenantId, metadata: { provider: PAYMENT_PROVIDER.ASAAS, environment, status, isCandidate },
    });
  }

  private async create(params: SavePaymentConnectionParams): Promise<void> {
    const { tenantId, apiKey, webhookToken } = params;
    if (!apiKey) throw new PaymentConnectionInvalidError('Informe a chave de API do Asaas', [{ path: 'apiKey', message: 'Informe a chave de API do Asaas' }]);
    const environment = environmentOfKey(apiKey);
    const now = this.now();
    const sealedApiKey = await this.vault.seal({ tenantId, secret: apiKey, field: 'apiKey' });
    const sealedWebhookToken = webhookToken ? await this.vault.seal({ tenantId, secret: webhookToken, field: 'webhookToken' }) : null;
    await this.database.transaction(async (transaction) => {
      // Two first saves racing end as one row (the later one updates it) instead of a primary key violation.
      const [written] = await transaction.insert(companyPaymentConnections)
        .values({ tenantId, provider: PAYMENT_PROVIDER.ASAAS, environment, sealedApiKey, sealedWebhookToken, updatedBy: params.actorId, createdAt: now, updatedAt: now })
        .onConflictDoUpdate({
          target: companyPaymentConnections.tenantId,
          set: { environment, sealedApiKey, lastTestedAt: null, lastTestStatus: null, updatedBy: params.actorId, updatedAt: now, ...(sealedWebhookToken ? { sealedWebhookToken } : {}) },
        })
        .returning({ isInserted: sql<boolean>`(xmax = 0)` });
      await this.audit({ executor: transaction, params, environment, isKeyChanged: true, isWebhookTokenChanged: webhookToken !== undefined, isNew: written?.isInserted ?? true });
    });
  }

  private async update(params: SavePaymentConnectionParams & { readonly previous: ConnectionRow }): Promise<void> {
    const { tenantId, apiKey, webhookToken, previous } = params;
    // A new key is a new account to prove: the last test no longer says anything.
    const keyValues = apiKey
      ? { environment: environmentOfKey(apiKey), sealedApiKey: await this.vault.seal({ tenantId, secret: apiKey, field: 'apiKey' }), lastTestedAt: null, lastTestStatus: null }
      : {};
    const tokenValues = webhookToken ? { sealedWebhookToken: await this.vault.seal({ tenantId, secret: webhookToken, field: 'webhookToken' }) } : {};
    await this.database.transaction(async (transaction) => {
      await transaction.update(companyPaymentConnections).set({ ...keyValues, ...tokenValues, updatedBy: params.actorId, updatedAt: this.now() }).where(eq(companyPaymentConnections.tenantId, tenantId));
      await this.audit({ executor: transaction, params, environment: keyValues.environment ?? (previous.environment as PaymentEnvironment), isKeyChanged: apiKey !== undefined, isWebhookTokenChanged: webhookToken !== undefined, isNew: false });
    });
  }

  private async audit(input: { readonly executor: DatabaseExecutor; readonly params: SavePaymentConnectionParams; readonly environment: PaymentEnvironment; readonly isKeyChanged: boolean; readonly isWebhookTokenChanged: boolean; readonly isNew: boolean }): Promise<void> {
    const { executor, params, environment, ...changes } = input;
    await recordAudit({
      executor, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.PAYMENT_CONNECTION_SAVED,
      targetKind: 'payment_connection', targetId: params.tenantId, metadata: { provider: PAYMENT_PROVIDER.ASAAS, environment, ...changes },
    });
  }

  // A read that changes nothing: the account balance. Every failure ends as a status the owner can act on (refused key, provider out of reach), never as a generic error;
  // what went wrong is logged without the key.
  private async probe(config: AsaasProviderConfig): Promise<PaymentConnectionTestStatus> {
    const send = config.fetch ?? ((input: string, init?: RequestInit) => fetch(input, init));
    try {
      const response = await send(`${ASAAS_API_URL[config.environment]}/finance/balance`, {
        method: 'GET', headers: { access_token: config.apiKey, 'User-Agent': PROBE_USER_AGENT, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      });
      if (response.ok) return PAYMENT_CONNECTION_TEST_STATUS.VALID;
      logger.warn('asaas connection test refused', { httpStatus: response.status, environment: config.environment });
      return response.status === HTTP_UNAUTHORIZED || response.status === HTTP_FORBIDDEN ? PAYMENT_CONNECTION_TEST_STATUS.REJECTED : PAYMENT_CONNECTION_TEST_STATUS.UNREACHABLE;
    } catch (error) {
      logger.warn('asaas connection test failed', { errorName: error instanceof Error ? error.name : 'unknown', environment: config.environment });
      return PAYMENT_CONNECTION_TEST_STATUS.UNREACHABLE;
    }
  }

  private summarize(row: ConnectionRow): PaymentConnectionSummary {
    return {
      isConfigured: true, provider: row.provider as typeof PAYMENT_PROVIDER.ASAAS, environment: row.environment as PaymentEnvironment, hasWebhookToken: row.sealedWebhookToken !== null,
      lastTestedAt: row.lastTestedAt?.toISOString() ?? null, lastTestStatus: row.lastTestStatus as PaymentConnectionTestStatus | null, updatedAt: row.updatedAt.toISOString(),
    };
  }
}
