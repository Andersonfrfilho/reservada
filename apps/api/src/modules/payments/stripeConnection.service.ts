// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import {
  STRIPE_API_URL, STRIPE_PUBLISHABLE_KEY_PREFIX, STRIPE_SECRET_KEY_PREFIX, STRIPE_WEBHOOK_SECRET_PREFIX, type FetchLike, type StripeProviderConfig,
} from '@adatechnology/stripe-payment-provider';
import { and, eq } from 'drizzle-orm';

import type { Database, DatabaseExecutor } from '@/infra/database/connection';
import { companyStripeConnections } from '@/infra/database/schema';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import type { ActorParams } from '@/modules/tenants/tenants.service';

import {
  DEFAULT_STRIPE_METHODS, PAYMENT_CONNECTION_TEST_STATUS, PAYMENT_ENVIRONMENT, PAYMENT_PROVIDER, STRIPE_METHOD,
  type PaymentConnectionTestStatus, type PaymentEnvironment, type StripeMethod,
} from './paymentConnection.constant';
import { PaymentConnectionInvalidError, PaymentConnectionNotConfiguredError } from './paymentConnection.errors';
import type { PaymentConnectionVault } from './paymentConnectionVault';

const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const PROBE_TIMEOUT_MS = 10_000;
// A read with no effect: any accepted secret key can read the account balance.
const PROBE_PATH = '/v1/balance';
const KNOWN_METHODS: ReadonlySet<string> = new Set(Object.values(STRIPE_METHOD));

type ConnectionRow = typeof companyStripeConnections.$inferSelect;

// Metadata only. The publishable key is public by design (the site sends it to the browser); the secret key and the webhook secret never come back.
export type StripeConnectionSummary =
  | { readonly isConfigured: false }
  | {
    readonly isConfigured: true;
    readonly environment: PaymentEnvironment;
    readonly publishableKey: string;
    readonly hasWebhookSecret: boolean;
    readonly methods: readonly StripeMethod[];
    readonly lastTestedAt: string | null;
    readonly lastTestStatus: PaymentConnectionTestStatus | null;
    readonly updatedAt: string;
  };

export type SaveStripeConnectionParams = ActorParams & {
  readonly secretKey?: string | undefined;
  readonly publishableKey?: string | undefined;
  readonly webhookSecret?: string | undefined;
  readonly methods?: readonly StripeMethod[] | undefined;
};

function invalid(path: string, message: string): PaymentConnectionInvalidError {
  return new PaymentConnectionInvalidError(message, [{ path, message }]);
}

export function environmentOfSecretKey(secretKey: string): PaymentEnvironment {
  if (STRIPE_SECRET_KEY_PREFIX.TEST.some((prefix) => secretKey.startsWith(prefix))) return PAYMENT_ENVIRONMENT.SANDBOX;
  if (STRIPE_SECRET_KEY_PREFIX.LIVE.some((prefix) => secretKey.startsWith(prefix))) return PAYMENT_ENVIRONMENT.PRODUCTION;
  throw invalid('secretKey', 'Esta não parece uma chave secreta da Stripe (ela começa com sk_test_ no modo de teste ou sk_live_ em produção)');
}

function environmentOfPublishableKey(publishableKey: string): PaymentEnvironment {
  if (publishableKey.startsWith(STRIPE_PUBLISHABLE_KEY_PREFIX.TEST)) return PAYMENT_ENVIRONMENT.SANDBOX;
  if (publishableKey.startsWith(STRIPE_PUBLISHABLE_KEY_PREFIX.LIVE)) return PAYMENT_ENVIRONMENT.PRODUCTION;
  throw invalid('publishableKey', 'Esta não parece uma chave publicável da Stripe (ela começa com pk_test_ ou pk_live_)');
}

function assertWebhookSecret(webhookSecret: string): void {
  if (!webhookSecret.startsWith(STRIPE_WEBHOOK_SECRET_PREFIX)) throw invalid('webhookSecret', 'O segredo do webhook da Stripe começa com whsec_');
}

// Kept as stored, in the catalogue order, without repeats; an empty list is refused (no row means Stripe off).
export function normalizeStripeMethods(methods: readonly string[]): StripeMethod[] {
  const unique = Object.values(STRIPE_METHOD).filter((method) => methods.includes(method));
  if (unique.length === 0) throw invalid('methods', 'Escolha ao menos uma forma de pagamento para a Stripe');
  return unique;
}

// The company's Stripe account, beside its Asaas one: what is listed in `methods` is charged through Stripe, the rest stays with Asaas.
export class StripeConnectionService {
  constructor(
    private readonly database: Database,
    private readonly vault: PaymentConnectionVault,
    private readonly providerFetch?: FetchLike,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async getSummary(tenantId: string): Promise<StripeConnectionSummary> {
    const row = await this.findRow(tenantId);
    return row ? summarize(row) : { isConfigured: false };
  }

  // The methods the site may charge through Stripe right now: only with a tested key and a webhook secret (a payment nobody hears about would never confirm the reservation).
  async activeMethods(tenantId: string): Promise<readonly StripeMethod[]> {
    const row = await this.findRow(tenantId);
    if (!row || row.sealedWebhookSecret === null || row.lastTestStatus !== PAYMENT_CONNECTION_TEST_STATUS.VALID) return [];
    return storedMethods(row);
  }

  async save(params: SaveStripeConnectionParams): Promise<StripeConnectionSummary> {
    const previous = await this.findRow(params.tenantId);
    if (!previous && (!params.secretKey || !params.publishableKey)) throw invalid(params.secretKey ? 'publishableKey' : 'secretKey', 'Informe a chave secreta e a chave publicável da Stripe');
    const secretEnvironment = params.secretKey ? environmentOfSecretKey(params.secretKey) : undefined;
    const publishableEnvironment = params.publishableKey ? environmentOfPublishableKey(params.publishableKey) : undefined;
    const environment = secretEnvironment ?? publishableEnvironment ?? (previous?.environment as PaymentEnvironment);
    // Both keys must be of the same mode: a test publishable key with a live secret key would make every payment fail in the browser.
    if ((publishableEnvironment ?? previous?.environment) !== (secretEnvironment ?? previous?.environment)) throw invalid('publishableKey', 'A chave publicável e a chave secreta precisam ser do mesmo modo (as duas de teste ou as duas de produção)');
    if (params.webhookSecret) assertWebhookSecret(params.webhookSecret);
    const { tenantId } = params;
    const values = {
      ...(params.secretKey ? { sealedSecretKey: await this.vault.seal({ tenantId, secret: params.secretKey, field: 'stripeSecretKey' }), lastTestedAt: null, lastTestStatus: null } : {}),
      ...(params.publishableKey ? { publishableKey: params.publishableKey } : {}),
      ...(params.webhookSecret ? { sealedWebhookSecret: await this.vault.seal({ tenantId, secret: params.webhookSecret, field: 'stripeWebhookSecret' }) } : {}),
      ...(params.methods ? { methods: normalizeStripeMethods(params.methods) } : {}),
      environment, updatedBy: params.actorId, updatedAt: this.now(),
    };
    await this.database.transaction(async (transaction) => {
      if (previous) await transaction.update(companyStripeConnections).set(values).where(eq(companyStripeConnections.tenantId, tenantId));
      else {
        await transaction.insert(companyStripeConnections).values({
          tenantId, sealedSecretKey: values.sealedSecretKey ?? '', publishableKey: values.publishableKey ?? '', methods: values.methods ?? [...DEFAULT_STRIPE_METHODS], createdAt: this.now(), ...values,
        });
      }
      await recordAudit({
        executor: transaction, tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.PAYMENT_CONNECTION_SAVED, targetKind: 'payment_connection', targetId: tenantId,
        metadata: { provider: PAYMENT_PROVIDER.STRIPE, environment, isNew: !previous, isKeyChanged: params.secretKey !== undefined, isWebhookTokenChanged: params.webhookSecret !== undefined, methods: values.methods ?? null },
      });
    });
    return this.getSummary(tenantId);
  }

  async remove(params: ActorParams): Promise<StripeConnectionSummary> {
    await this.database.transaction(async (transaction) => {
      const removed = await transaction.delete(companyStripeConnections).where(eq(companyStripeConnections.tenantId, params.tenantId)).returning({ environment: companyStripeConnections.environment });
      if (removed.length === 0) throw new PaymentConnectionNotConfiguredError();
      await recordAudit({
        executor: transaction, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.PAYMENT_CONNECTION_REMOVED,
        targetKind: 'payment_connection', targetId: params.tenantId, metadata: { provider: PAYMENT_PROVIDER.STRIPE, environment: removed[0]?.environment },
      });
    });
    return { isConfigured: false };
  }

  // Tests the stored key with a read that changes nothing, and records the result only if the key was not replaced meanwhile.
  async testConnection(params: ActorParams): Promise<StripeConnectionSummary & { readonly test: { readonly status: PaymentConnectionTestStatus } }> {
    const row = await this.findRow(params.tenantId);
    if (!row) throw new PaymentConnectionNotConfiguredError();
    const secretKey = await this.vault.open({ tenantId: row.tenantId, sealed: row.sealedSecretKey, field: 'stripeSecretKey' });
    const status = await this.probe(secretKey);
    await this.database.transaction(async (transaction: DatabaseExecutor) => {
      await transaction.update(companyStripeConnections).set({ lastTestedAt: this.now(), lastTestStatus: status })
        .where(and(eq(companyStripeConnections.tenantId, params.tenantId), eq(companyStripeConnections.sealedSecretKey, row.sealedSecretKey)));
      await recordAudit({
        executor: transaction, tenantId: params.tenantId, actorId: params.actorId, ip: params.ip, action: AUDIT_ACTION.PAYMENT_CONNECTION_TESTED,
        targetKind: 'payment_connection', targetId: params.tenantId, metadata: { provider: PAYMENT_PROVIDER.STRIPE, environment: row.environment, status, isCandidate: false },
      });
    });
    return { ...(await this.getSummary(params.tenantId)), test: { status } };
  }

  // The seam for the charge module and the webhook: the opened secrets live only in this config, never in a log or a response.
  async loadProviderConfig(tenantId: string): Promise<StripeProviderConfig | undefined> {
    const row = await this.findRow(tenantId);
    if (!row) return undefined;
    const [secretKey, webhookSecret] = await Promise.all([
      this.vault.open({ tenantId, sealed: row.sealedSecretKey, field: 'stripeSecretKey' }),
      row.sealedWebhookSecret ? this.vault.open({ tenantId, sealed: row.sealedWebhookSecret, field: 'stripeWebhookSecret' }) : Promise.resolve(''),
    ]);
    return { secretKey, webhookSecret, ...(this.providerFetch ? { fetch: this.providerFetch } : {}) };
  }

  private async findRow(tenantId: string): Promise<ConnectionRow | undefined> {
    const [row] = await this.database.select().from(companyStripeConnections).where(eq(companyStripeConnections.tenantId, tenantId));
    return row;
  }

  private async probe(secretKey: string): Promise<PaymentConnectionTestStatus> {
    try {
      const response = await (this.providerFetch ?? globalThis.fetch)(`${STRIPE_API_URL}${PROBE_PATH}`, {
        method: 'GET', headers: { authorization: `Bearer ${secretKey}` }, signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      });
      await response.body?.cancel().catch(() => undefined);
      if (response.ok) return PAYMENT_CONNECTION_TEST_STATUS.VALID;
      if (response.status === HTTP_UNAUTHORIZED || response.status === HTTP_FORBIDDEN) return PAYMENT_CONNECTION_TEST_STATUS.REJECTED;
      return PAYMENT_CONNECTION_TEST_STATUS.UNREACHABLE;
    } catch {
      return PAYMENT_CONNECTION_TEST_STATUS.UNREACHABLE;
    }
  }
}

function storedMethods(row: ConnectionRow): StripeMethod[] {
  return (Array.isArray(row.methods) ? row.methods : []).filter((method): method is StripeMethod => KNOWN_METHODS.has(method));
}

function summarize(row: ConnectionRow): StripeConnectionSummary {
  return {
    isConfigured: true, environment: row.environment as PaymentEnvironment, publishableKey: row.publishableKey, hasWebhookSecret: row.sealedWebhookSecret !== null, methods: storedMethods(row),
    lastTestedAt: row.lastTestedAt?.toISOString() ?? null, lastTestStatus: row.lastTestStatus as PaymentConnectionTestStatus | null, updatedAt: row.updatedAt.toISOString(),
  };
}
