// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { AsaasApiError, ASAAS_API_KEY_PREFIX, createAsaasPaymentProvider, type AsaasProviderConfig, type FetchLike } from '@adatechnology/asaas-payment-provider';
import { supportsRefunds } from '@adatechnology/payment-contracts';
import { eq } from 'drizzle-orm';

import type { Database, DatabaseExecutor } from '@/infra/database/connection';
import { companyPaymentConnections } from '@/infra/database/schema';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import type { ActorParams } from '@/modules/tenants/tenants.service';

import {
  CREDENTIAL_PROBE_IDEMPOTENCY_KEY, CREDENTIAL_PROBE_PAYMENT_ID, PAYMENT_CONNECTION_TEST_STATUS, PAYMENT_ENVIRONMENT, PAYMENT_PROVIDER,
  type PaymentConnectionTestStatus, type PaymentEnvironment,
} from './paymentConnection.constant';
import { PaymentConnectionInvalidError, PaymentConnectionNotConfiguredError } from './paymentConnection.errors';
import type { PaymentConnectionSummary, SavePaymentConnectionParams } from './paymentConnection.types';
import type { PaymentConnectionVault } from './paymentConnectionVault';

const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;

type ConnectionRow = typeof companyPaymentConnections.$inferSelect;

function environmentOfKey(apiKey: string): PaymentEnvironment {
  const environment = Object.values(PAYMENT_ENVIRONMENT).find((candidate) => apiKey.startsWith(ASAAS_API_KEY_PREFIX[candidate]));
  if (!environment) throw new PaymentConnectionInvalidError('Esta não parece uma chave de API do Asaas (ela começa com $aact_hmlg_ no sandbox ou $aact_prod_ em produção)', [{ path: 'apiKey', message: 'Chave de API inválida' }]);
  return environment;
}

function classifyProbeFailure(error: unknown): PaymentConnectionTestStatus {
  if (!(error instanceof AsaasApiError)) throw error;
  if (error.httpStatus === HTTP_UNAUTHORIZED || error.httpStatus === HTTP_FORBIDDEN) return PAYMENT_CONNECTION_TEST_STATUS.REJECTED;
  // The probe id does not exist: "not found" means the account answered and accepted the key.
  if (error.httpStatus === HTTP_NOT_FOUND) return PAYMENT_CONNECTION_TEST_STATUS.VALID;
  return PAYMENT_CONNECTION_TEST_STATUS.UNREACHABLE;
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

  // A read that changes nothing: the provider answers 401/403 to a refused key and 404 to the probe id when the key is accepted.
  async testConnection(params: ActorParams): Promise<PaymentConnectionSummary> {
    const config = await this.loadProviderConfig(params.tenantId);
    if (!config) throw new PaymentConnectionNotConfiguredError();
    const status = await this.probe(config);
    await this.database.transaction(async (transaction) => {
      await transaction.update(companyPaymentConnections).set({ lastTestedAt: this.now(), lastTestStatus: status }).where(eq(companyPaymentConnections.tenantId, params.tenantId));
      await recordAudit({
        executor: transaction, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.PAYMENT_CONNECTION_TESTED,
        targetKind: 'payment_connection', targetId: params.tenantId, metadata: { provider: PAYMENT_PROVIDER.ASAAS, environment: config.environment, status },
      });
    });
    return this.getSummary(params.tenantId);
  }

  // The seam for the charge module (`resolveProvider`): the opened key lives only in this config, never in a log or a response.
  async loadProviderConfig(tenantId: string): Promise<AsaasProviderConfig | undefined> {
    const [row] = await this.database.select().from(companyPaymentConnections).where(eq(companyPaymentConnections.tenantId, tenantId));
    if (!row) return undefined;
    const [apiKey, webhookToken] = await Promise.all([
      this.vault.open({ tenantId, sealed: row.sealedApiKey, field: 'apiKey' }),
      row.sealedWebhookToken ? this.vault.open({ tenantId, sealed: row.sealedWebhookToken, field: 'webhookToken' }) : Promise.resolve(''),
    ]);
    return { apiKey, environment: row.environment as PaymentEnvironment, webhookToken, ...(this.providerFetch ? { fetch: this.providerFetch } : {}) };
  }

  private async create(params: SavePaymentConnectionParams): Promise<void> {
    const { tenantId, apiKey, webhookToken } = params;
    if (!apiKey) throw new PaymentConnectionInvalidError('Informe a chave de API do Asaas', [{ path: 'apiKey', message: 'Informe a chave de API do Asaas' }]);
    const environment = environmentOfKey(apiKey);
    const now = this.now();
    const sealedApiKey = await this.vault.seal({ tenantId, secret: apiKey, field: 'apiKey' });
    const sealedWebhookToken = webhookToken ? await this.vault.seal({ tenantId, secret: webhookToken, field: 'webhookToken' }) : null;
    await this.database.transaction(async (transaction) => {
      await transaction.insert(companyPaymentConnections).values({ tenantId, provider: PAYMENT_PROVIDER.ASAAS, environment, sealedApiKey, sealedWebhookToken, updatedBy: params.actorId, createdAt: now, updatedAt: now });
      await this.audit({ executor: transaction, params, environment, isKeyChanged: true, isWebhookTokenChanged: webhookToken !== undefined, isNew: true });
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

  private async probe(config: AsaasProviderConfig): Promise<PaymentConnectionTestStatus> {
    const provider = createAsaasPaymentProvider(config);
    if (!supportsRefunds(provider)) return PAYMENT_CONNECTION_TEST_STATUS.UNREACHABLE;
    try {
      await provider.refundCharge({ paymentId: CREDENTIAL_PROBE_PAYMENT_ID, idempotencyKey: CREDENTIAL_PROBE_IDEMPOTENCY_KEY });
      return PAYMENT_CONNECTION_TEST_STATUS.VALID;
    } catch (error) {
      return classifyProbeFailure(error);
    }
  }

  private summarize(row: ConnectionRow): PaymentConnectionSummary {
    return {
      isConfigured: true, provider: row.provider as typeof PAYMENT_PROVIDER.ASAAS, environment: row.environment as PaymentEnvironment, hasWebhookToken: row.sealedWebhookToken !== null,
      lastTestedAt: row.lastTestedAt?.toISOString() ?? null, lastTestStatus: row.lastTestStatus as PaymentConnectionTestStatus | null, updatedAt: row.updatedAt.toISOString(),
    };
  }
}
