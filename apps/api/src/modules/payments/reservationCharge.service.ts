// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomUUID } from 'node:crypto';

import type { JobQueuePort } from '@adatechnology/job-queue-contracts';
import { CHARGE_KIND, CHARGE_STATUS, type ChargeKind, type ChargePayer } from '@adatechnology/payment-contracts';
import { ChargeInvalidStateError, toChargeDto, type ChargeModule } from '@adatechnology/payment-module';
import { and, eq } from 'drizzle-orm';

import type { Database, DatabaseExecutor } from '@/infra/database/connection';
import { reservations, securityDepositAcceptances } from '@/infra/database/schema';
import { HOLD_STATUS } from '@/modules/reservations/holdGuards';
import type { ReservationRow } from '@/modules/reservations/reservation.types';
import { RESERVATION_JOB_KIND, RESERVATION_JOB_REFERENCE_TYPE } from '@/modules/shared/jobs/reservationJob.constant';
import type { ReservationJobScheduler } from '@/modules/shared/jobs/reservationJobScheduler';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { resolveBookingRules } from '@/shared/booking/bookingRules.schema';
import { PAYMENT_METHOD, type PaymentMethod } from '@/shared/booking/paymentTerms';
import { NotFoundError, ValidationError } from '@/shared/errors/AppError';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

import { chargeFailureReasonOf } from './chargeFailureReason';
import { PAYMENT_CONNECTION_TEST_STATUS, PAYMENT_PROVIDER, STRIPE_METHOD, type PaymentProviderName, type StripeMethod } from './paymentConnection.constant';
import type { PaymentConnectionService } from './paymentConnection.service';
import type { StripeConnectionService } from './stripeConnection.service';
import {
  BOLETO_DUE_DAYS, BRAZILIAN_CURRENCY, CARD_LINK_MAX_INSTALLMENTS, CHARGE_CREATION_GRACE_MS, CHARGE_CREATION_OUTCOME, CHARGE_DESCRIPTION, INLINE_CHARGE_DEADLINE_MS, RESERVATION_CHARGE_PURPOSE,
  RESERVATION_CHARGE_REFERENCE_PREFIX, RESERVATION_PAYMENT_STATE, SECURITY_DEPOSIT_MINIMUM_CHARGE_HOURS, type ChargeCreationOutcome, type ReservationChargePurpose,
} from './reservationCharge.constant';
import type { EmbeddedPaymentView, EnsureChargeParams, GuestPaymentView, StaffPaymentView } from './reservationCharge.types';
import { isValidPaymentStatusToken } from './paymentStatusToken';
import { OPEN_JOB_STATUSES, stateOf, toGuestView, type PaymentSnapshot } from './reservationPaymentState';

const logger = createLogger('reservation-charge');
const MILLISECONDS_PER_DAY = 86_400_000;
const CHARGE_KIND_OF_METHOD: Readonly<Record<PaymentMethod, ChargeKind>> = { [PAYMENT_METHOD.PIX]: CHARGE_KIND.PIX, [PAYMENT_METHOD.CARD]: CHARGE_KIND.PAYMENT_LINK, [PAYMENT_METHOD.BOLETO]: CHARGE_KIND.BOLETO };
const STRIPE_KIND_OF_METHOD: Readonly<Record<StripeMethod, ChargeKind>> = { [STRIPE_METHOD.CARD]: CHARGE_KIND.EMBEDDED, [STRIPE_METHOD.PIX]: CHARGE_KIND.PIX, [STRIPE_METHOD.BOLETO]: CHARGE_KIND.BOLETO };
type ChargeRoute = { readonly provider: PaymentProviderName; readonly kind: ChargeKind };
const CLOSED_RESERVATION_STATUSES: ReadonlySet<string> = new Set(['cancelled', 'refused', 'expired']);
const OPEN_CHARGE_STATUSES: ReadonlySet<string> = new Set([CHARGE_STATUS.PENDING, CHARGE_STATUS.AUTHORIZED]);
const MILLISECONDS_PER_HOUR = 3_600_000;

type Dependencies = {
  readonly database: Database;
  readonly charges: Pick<ChargeModule['useCases'], 'createCharge' | 'listByReference' | 'cancelCharge'> & Partial<Pick<ChargeModule['useCases'], 'resumeEmbeddedCharge'>>;
  readonly connection: Pick<PaymentConnectionService, 'getSummary'>;
  // The company's Stripe account, when it has one: the methods listed there are charged through Stripe, the rest through Asaas.
  readonly stripe?: Pick<StripeConnectionService, 'activeMethods' | 'getSummary'> | undefined;
  readonly tenantsService: Pick<TenantsService, 'getSiteSettings'>;
  readonly scheduler: ReservationJobScheduler;
  readonly queue: Pick<JobQueuePort, 'listByReference'>;
  readonly now?: (() => Date) | undefined;
};

export const buildChargeReference = (reservationId: string): string => `${RESERVATION_CHARGE_REFERENCE_PREFIX}${reservationId}`;
// One charge per reservation and purpose, whatever the retries: the key is what makes a repeated call return the same charge. (The provider joins it to the reference: at most 100 characters.)
// `security_deposit` is too long for that limit with a UUID on both sides: its key uses a short alias (the charge's own purpose stays `security_deposit`).
const IDEMPOTENCY_ALIAS_OF_PURPOSE: Readonly<Partial<Record<ReservationChargePurpose, string>>> = { security_deposit: 'guarantee' };
export const buildChargeIdempotencyKey = (params: { readonly reservationId: string; readonly purpose: ReservationChargePurpose }): string => `${params.reservationId}:${IDEMPOTENCY_ALIAS_OF_PURPOSE[params.purpose] ?? params.purpose}`;

// The charge of a pre-reservation (the deposit, or the whole value when the balance date has already passed), in the company's own Asaas account.
// A company without a tested connection and paid pre-reservations is untouched: no job, no charge, nothing to show.
export class ReservationChargeService {
  constructor(private readonly dependencies: Dependencies) {}

  private now(): Date {
    return this.dependencies.now?.() ?? new Date();
  }

  async isEnabled(tenantId: string): Promise<boolean> {
    // Without the webhook token (or secret) a provider is not usable (a payment would never be noticed): with neither ready, the company is not charging yet.
    const [isAsaasReady, stripeMethods] = await Promise.all([this.isAsaasReady(tenantId), this.stripeMethodsOf(tenantId)]);
    if (!isAsaasReady && stripeMethods.length === 0) return false;
    return resolveBookingRules((await this.dependencies.tenantsService.getSiteSettings(tenantId)).bookingRules).isPrepaidBookingEnabled;
  }

  private async isAsaasReady(tenantId: string): Promise<boolean> {
    const summary = await this.dependencies.connection.getSummary(tenantId);
    return summary.isConfigured && summary.lastTestStatus === PAYMENT_CONNECTION_TEST_STATUS.VALID && summary.hasWebhookToken;
  }

  private async stripeMethodsOf(tenantId: string): Promise<readonly StripeMethod[]> {
    return (await this.dependencies.stripe?.activeMethods(tenantId)) ?? [];
  }

  // Gradual migration: a method the company moved to Stripe goes there; the rest stays with Asaas. A company with only Stripe ready charges what Stripe can there.
  async routeOf(params: { readonly tenantId: string; readonly method: PaymentMethod }): Promise<ChargeRoute> {
    const stripeMethods = await this.stripeMethodsOf(params.tenantId);
    const stripeMethod = params.method as StripeMethod;
    const asaasRoute = { provider: PAYMENT_PROVIDER.ASAAS, kind: CHARGE_KIND_OF_METHOD[params.method] };
    if (stripeMethods.includes(stripeMethod)) return { provider: PAYMENT_PROVIDER.STRIPE, kind: STRIPE_KIND_OF_METHOD[stripeMethod] };
    if (stripeMethods.length === 0 || (await this.isAsaasReady(params.tenantId))) return asaasRoute;
    return params.method === PAYMENT_METHOD.BOLETO ? asaasRoute : { provider: PAYMENT_PROVIDER.STRIPE, kind: STRIPE_KIND_OF_METHOD[stripeMethod] };
  }

  // Born with the hold, in its transaction: a hold whose charge could not be made right away never loses it. Ids only in the payload.
  async scheduleCreation(params: { readonly tenantId: string; readonly reservationId: string; readonly suffix: string; readonly transaction: DatabaseExecutor }): Promise<void> {
    await this.dependencies.scheduler.schedule({
      kind: RESERVATION_JOB_KIND.CREATE_CHARGE, tenantId: params.tenantId, reservationId: params.reservationId, runAt: new Date(this.now().getTime() + CHARGE_CREATION_GRACE_MS), suffix: params.suffix,
    }, { transaction: params.transaction });
  }

  // The security deposit's charge, once its term is accepted: in the same transaction as the acceptance, so an accepted term never loses its charge.
  async scheduleSecurityDepositCreation(params: { readonly tenantId: string; readonly reservationId: string; readonly suffix: string; readonly transaction: DatabaseExecutor }): Promise<void> {
    await this.dependencies.scheduler.schedule({
      kind: RESERVATION_JOB_KIND.CREATE_SECURITY_DEPOSIT_CHARGE, tenantId: params.tenantId, reservationId: params.reservationId, runAt: new Date(this.now().getTime() + CHARGE_CREATION_GRACE_MS), suffix: params.suffix,
    }, { transaction: params.transaction });
  }

  // "Gerar a cobrança de novo" (§18): a hold still waiting whose charge was not made gets a new durable job, run now; the guest's deadline does not move.
  async retryCreation(params: { readonly actor: { readonly tenantId: string; readonly actorId: string; readonly ip: string }; readonly reservationId: string }): Promise<StaffPaymentView> {
    const { actor } = params;
    const view = await this.staffView({ tenantId: actor.tenantId, reservationId: params.reservationId });
    if (view.state !== RESERVATION_PAYMENT_STATE.CHARGE_FAILED) throw new ValidationError('Só uma cobrança que não foi gerada pode ser gerada de novo');
    const row = await this.findRow({ tenantId: actor.tenantId, reservationId: params.reservationId });
    if (!row.holdExpiresAt || row.holdExpiresAt.getTime() <= this.now().getTime()) throw new ValidationError('O prazo desta pré-reserva acabou: gere uma nova pré-reserva');
    await this.dependencies.database.transaction(async (transaction) => {
      await this.dependencies.scheduler.schedule({ kind: RESERVATION_JOB_KIND.CREATE_CHARGE, tenantId: actor.tenantId, reservationId: row.id, runAt: new Date(this.now().getTime() + CHARGE_CREATION_GRACE_MS), suffix: randomUUID() }, { transaction });
      await recordAudit({ executor: transaction, tenantId: actor.tenantId, actorId: actor.actorId, ip: actor.ip, action: AUDIT_ACTION.RESERVATION_CHARGE_RETRIED, targetKind: 'reservation', targetId: row.id, metadata: { origin: 'panel' } });
    });
    await this.tryCreateNow({ tenantId: actor.tenantId, reservationId: row.id });
    return this.staffView({ tenantId: actor.tenantId, reservationId: row.id });
  }

  // Same promise as `tryCreateNow`: a failure is left to the durable job and never fails the guest's request.
  async trySecurityDepositNow(params: EnsureChargeParams): Promise<void> {
    await this.ensureSecurityDepositCharge(params).catch((error: unknown) => {
      logger.warn('security deposit charge left to the retry job', { reservationId: params.reservationId, error: describeError(error) });
    });
  }

  // Idempotent (one charge per reservation and purpose). Charged by the method the guest chose; a boleto without the document (never stored) becomes a Pix.
  // Nothing before the term is accepted, and nothing once the reservation is closed.
  async ensureSecurityDepositCharge(params: EnsureChargeParams): Promise<ChargeCreationOutcome> {
    const { tenantId, reservationId } = params;
    const row = await this.findRow({ tenantId, reservationId });
    const amountCents = row.securityDepositCents ?? 0;
    if (amountCents <= 0 || CLOSED_RESERVATION_STATUSES.has(row.status)) return CHARGE_CREATION_OUTCOME.CLOSED;
    const [acceptance] = await this.dependencies.database.select({ id: securityDepositAcceptances.id }).from(securityDepositAcceptances)
      .where(and(eq(securityDepositAcceptances.tenantId, tenantId), eq(securityDepositAcceptances.reservationId, reservationId)));
    if (!acceptance) return CHARGE_CREATION_OUTCOME.AWAITING_ACCEPTANCE;
    if (!(await this.isEnabled(tenantId))) return CHARGE_CREATION_OUTCOME.DISABLED;
    const chosen = (row.paymentMethod ?? PAYMENT_METHOD.PIX) as PaymentMethod;
    const method = chosen === PAYMENT_METHOD.BOLETO && !params.payerDocument ? PAYMENT_METHOD.PIX : chosen;
    const { provider, kind } = await this.routeOf({ tenantId, method });
    const purpose = RESERVATION_CHARGE_PURPOSE.SECURITY_DEPOSIT;
    const { created } = await this.dependencies.charges.createCharge({
      tenantKey: tenantId, provider, kind, amount: { cents: amountCents, currency: BRAZILIAN_CURRENCY }, reference: buildChargeReference(reservationId), purpose,
      description: `${CHARGE_DESCRIPTION.SECURITY_DEPOSIT} ${row.code}`, idempotencyKey: buildChargeIdempotencyKey({ reservationId, purpose }), expiresAt: this.securityDepositExpiryOf({ kind, row }),
      ...(kind === CHARGE_KIND.PAYMENT_LINK ? { maxInstallments: CARD_LINK_MAX_INSTALLMENTS } : {}), payer: payerOf({ row, document: params.payerDocument }),
    });
    return created ? CHARGE_CREATION_OUTCOME.CREATED : CHARGE_CREATION_OUTCOME.EXISTING;
  }

  // Pix and card get at least a day (the hold's deadline when that is later): a term accepted on a confirmed stay still has time to be paid.
  private securityDepositExpiryOf(params: { readonly kind: ChargeKind; readonly row: ReservationRow }): Date {
    if (params.kind === CHARGE_KIND.BOLETO) return new Date(this.now().getTime() + BOLETO_DUE_DAYS * MILLISECONDS_PER_DAY);
    const minimum = this.now().getTime() + SECURITY_DEPOSIT_MINIMUM_CHARGE_HOURS * MILLISECONDS_PER_HOUR;
    return new Date(Math.max(params.row.holdExpiresAt?.getTime() ?? 0, minimum));
  }

  // The right-away attempt: a failure leaves the charge to the durable job and never fails the hold. The guest waits at most `deadlineMs`; an attempt left behind keeps
  // running inside the provider's own timeout (its failure is logged below, never unhandled) and the job finds its charge by reference or waits for its lock.
  async tryCreateNow(params: EnsureChargeParams & { readonly deadlineMs?: number | undefined }): Promise<void> {
    const { deadlineMs = INLINE_CHARGE_DEADLINE_MS, ...ensureParams } = params;
    const attempt = this.ensureCharge(ensureParams).then(() => false, (error: unknown) => {
      logger.warn('charge left to the retry job', { reservationId: params.reservationId, error: describeError(error) });
      return false;
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<boolean>((resolve) => { timer = setTimeout(() => resolve(true), deadlineMs); });
    const isLate = await Promise.race([attempt, deadline]);
    clearTimeout(timer);
    if (isLate) logger.warn('charge attempt passed the guest deadline, left to the retry job', { reservationId: params.reservationId, deadlineMs });
  }

  // Idempotent: a repeat finds the same charge. It re-reads the reservation and does nothing once the hold is closed or lapsed.
  async ensureCharge(params: EnsureChargeParams): Promise<ChargeCreationOutcome> {
    const { tenantId, reservationId } = params;
    const row = await this.findRow({ tenantId, reservationId });
    if (row.status !== HOLD_STATUS.AWAITING_PAYMENT) return CHARGE_CREATION_OUTCOME.CLOSED;
    if (!row.holdExpiresAt || row.holdExpiresAt.getTime() <= this.now().getTime()) return CHARGE_CREATION_OUTCOME.LAPSED;
    if (!(await this.isEnabled(tenantId))) return (await this.hasPendingCharge(row)) ? CHARGE_CREATION_OUTCOME.EXISTING : CHARGE_CREATION_OUTCOME.DISABLED;
    const amountCents = row.depositCents ?? 0;
    if (amountCents <= 0) return CHARGE_CREATION_OUTCOME.CLOSED;
    const purpose = (row.balanceCents ?? 0) > 0 ? RESERVATION_CHARGE_PURPOSE.DEPOSIT : RESERVATION_CHARGE_PURPOSE.FULL;
    const method = (row.paymentMethod ?? PAYMENT_METHOD.PIX) as PaymentMethod;
    const { provider, kind } = await this.routeOf({ tenantId, method });
    const { created } = await this.dependencies.charges.createCharge({
      tenantKey: tenantId, provider, kind, amount: { cents: amountCents, currency: BRAZILIAN_CURRENCY }, reference: buildChargeReference(reservationId), purpose,
      description: `${purpose === RESERVATION_CHARGE_PURPOSE.DEPOSIT ? CHARGE_DESCRIPTION.DEPOSIT : CHARGE_DESCRIPTION.FULL} ${row.code}`,
      idempotencyKey: buildChargeIdempotencyKey({ reservationId, purpose }), expiresAt: this.expiryOf({ kind, row }),
      ...(kind === CHARGE_KIND.PAYMENT_LINK ? { maxInstallments: CARD_LINK_MAX_INSTALLMENTS } : {}), payer: payerOf({ row, document: params.payerDocument }),
    });
    return created ? CHARGE_CREATION_OUTCOME.CREATED : CHARGE_CREATION_OUTCOME.EXISTING;
  }

  // Takes off the provider what the guest could still pay of a reservation that no longer holds the dates. Idempotent (a charge already cancelled is returned as it is) and safe against the
  // race with a payment: one that fell meanwhile is not open any more and is left to the webhook. A reservation reopened by the team keeps its charge.
  async cancelOpenCharges(params: { readonly tenantId: string; readonly reservationId: string }): Promise<number> {
    const row = await this.findRow(params);
    if (!CLOSED_RESERVATION_STATUSES.has(row.status)) return 0;
    const charges = await this.dependencies.charges.listByReference({ tenantKey: params.tenantId, reference: buildChargeReference(params.reservationId) });
    let cancelled = 0;
    // One by one: each cancellation takes its own lock and talks to the provider.
    for (const charge of charges.filter((candidate) => OPEN_CHARGE_STATUSES.has(candidate.status))) {
      try {
        await this.dependencies.charges.cancelCharge({ chargeId: charge.id, tenantKey: params.tenantId });
        cancelled += 1;
      } catch (error) {
        if (!(error instanceof ChargeInvalidStateError)) throw error;
      }
    }
    return cancelled;
  }

  // A charge made while the company could still charge stays valid after it stops: the guest can pay it, so there is nothing to alert.
  private async hasPendingCharge(row: ReservationRow): Promise<boolean> {
    const charges = await this.dependencies.charges.listByReference({ tenantKey: row.tenantId, reference: buildChargeReference(row.id) });
    return charges.some((charge) => charge.status === CHARGE_STATUS.PENDING);
  }

  // Pix and the card link fall due with the hold; a boleto keeps its own due date (the hold deadline already counts the days a boleto takes).
  private expiryOf(params: { readonly kind: ChargeKind; readonly row: ReservationRow }): Date {
    if (params.kind === CHARGE_KIND.BOLETO) return new Date(this.now().getTime() + BOLETO_DUE_DAYS * MILLISECONDS_PER_DAY);
    return params.row.holdExpiresAt ?? this.now();
  }

  // The hold response: the same guest that just made the request. Every other read goes through a method that proves ownership.
  async guestViewOfHold(params: { readonly tenantId: string; readonly reservationId: string }): Promise<GuestPaymentView> {
    return this.guestViewOf(await this.findRow(params));
  }

  // The guest's view, plus what the browser needs to pay a Stripe charge in the page (the Payment Element: card, Apple Pay, Google Pay). The client secret is asked
  // to the provider on every read and never stored; it only lets the browser confirm this one PaymentIntent.
  private async guestViewOf(row: ReservationRow): Promise<GuestPaymentView> {
    const snapshot = await this.snapshotOf(row);
    const embedded = new Map<string, EmbeddedPaymentView>();
    const open = snapshot.charges.filter((charge) => charge.kind === CHARGE_KIND.EMBEDDED && charge.status === CHARGE_STATUS.PENDING);
    const resume = this.dependencies.charges.resumeEmbeddedCharge;
    if (open.length > 0 && resume && this.dependencies.stripe) {
      const summary = await this.dependencies.stripe.getSummary(row.tenantId);
      if (summary.isConfigured) {
        for (const charge of open) {
          const result = await resume({ chargeId: charge.id, tenantKey: row.tenantId }).catch((error: unknown) => {
            logger.warn('embedded charge could not be resumed', { reservationId: row.id, chargeId: charge.id, error: describeError(error) });
            return undefined;
          });
          if (result) embedded.set(charge.id, { provider: PAYMENT_PROVIDER.STRIPE, publishableKey: summary.publishableKey, clientSecret: result.clientSecret });
        }
      }
    }
    return toGuestView(snapshot, embedded);
  }

  // The boleto the hold could not issue (it needs the CPF, never stored, and the retry job has none): the guest types it in "Minha conta" and the charge is made now,
  // with the same key (a repeat finds the same charge). The deposit's boleto, when its term is accepted, goes the same way.
  async issueBoletoForGuest(params: { readonly tenantId: string; readonly guestAccountId: string; readonly code: string; readonly cpf: string }): Promise<GuestPaymentView> {
    const [row] = await this.dependencies.database.select().from(reservations)
      .where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.code, params.code), eq(reservations.guestAccountId, params.guestAccountId)));
    if (!row) throw new NotFoundError('Reserva');
    if (row.paymentMethod !== PAYMENT_METHOD.BOLETO) throw new ValidationError('Esta reserva não é paga por boleto');
    const payerDocument = params.cpf.replace(/\D/g, '');
    await this.ensureCharge({ tenantId: params.tenantId, reservationId: row.id, payerDocument });
    await this.ensureSecurityDepositCharge({ tenantId: params.tenantId, reservationId: row.id, payerDocument });
    return this.guestViewOf(row);
  }

  // The status the site polls right after the hold, with no login: the signed token (made for this one reservation) is the proof; anything else is a 404 that says nothing.
  async statusByToken(params: { readonly tenantId: string; readonly code: string; readonly token: string; readonly secret: string }): Promise<{ readonly status: string; readonly paymentState: string }> {
    const [row] = await this.dependencies.database.select().from(reservations).where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.code, params.code)));
    if (!row || !isValidPaymentStatusToken({ secret: params.secret, reservationId: row.id, token: params.token })) throw new NotFoundError('Reserva');
    return { status: row.status, paymentState: toGuestView(await this.snapshotOf(row)).state };
  }

  // BOLA: the reservation must be this guest's, in this company; anything else is a 404 that does not say whether it exists.
  async guestView(params: { readonly tenantId: string; readonly guestAccountId: string; readonly code: string }): Promise<GuestPaymentView> {
    const [row] = await this.dependencies.database.select().from(reservations)
      .where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.code, params.code), eq(reservations.guestAccountId, params.guestAccountId)));
    if (!row) throw new NotFoundError('Reserva');
    return this.guestViewOf(row);
  }

  async staffView(params: { readonly tenantId: string; readonly reservationId: string }): Promise<StaffPaymentView> {
    const snapshot = await this.snapshotOf(await this.findRow(params));
    const job = snapshot.creationJob;
    return {
      state: snapshot.state, charges: snapshot.charges.map(toChargeDto),
      creation: job && OPEN_JOB_STATUSES.has(job.status) ? { attempts: job.attempts, maxAttempts: job.maxAttempts, nextAttemptAt: job.nextRunAt.toISOString() } : null,
      // A stable code mapped from the failed job, never the provider's text (it can echo the guest's data).
      failureReason: snapshot.state === RESERVATION_PAYMENT_STATE.CHARGE_FAILED ? chargeFailureReasonOf(job?.lastError) : null,
    };
  }

  private async findRow(params: { readonly tenantId: string; readonly reservationId: string }): Promise<ReservationRow> {
    const [row] = await this.dependencies.database.select().from(reservations).where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.id, params.reservationId)));
    if (!row) throw new NotFoundError('Reserva');
    return row;
  }

  private async snapshotOf(row: ReservationRow): Promise<PaymentSnapshot> {
    const [charges, jobs] = await Promise.all([
      this.dependencies.charges.listByReference({ tenantKey: row.tenantId, reference: buildChargeReference(row.id) }),
      this.dependencies.queue.listByReference({ type: RESERVATION_JOB_REFERENCE_TYPE, id: row.id }),
    ]);
    const creationJob = jobs.filter((job) => job.kind === RESERVATION_JOB_KIND.CREATE_CHARGE).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
    return { state: stateOf({ row, charges, creationJob }), charges, creationJob, holdExpiresAt: row.holdExpiresAt };
  }
}

function payerOf(params: { readonly row: ReservationRow; readonly document: string | undefined }): ChargePayer {
  return { name: params.row.guestName, email: params.row.guestEmail ?? undefined, document: params.document };
}
