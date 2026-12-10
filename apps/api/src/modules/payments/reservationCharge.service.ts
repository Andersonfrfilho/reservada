// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomUUID } from 'node:crypto';

import type { JobQueuePort } from '@adatechnology/job-queue-contracts';
import { CHARGE_KIND, CHARGE_STATUS, type ChargeKind, type ChargePayer, type ChargePayerAddress } from '@adatechnology/payment-contracts';
import { ChargeInvalidStateError, toChargeDto, type ChargeModule, type StoredCharge } from '@adatechnology/payment-module';
import { and, count, eq } from 'drizzle-orm';

import type { Database, DatabaseExecutor } from '@/infra/database/connection';
import { auditEvents, reservations, securityDepositAcceptances } from '@/infra/database/schema';
import { HOLD_STATUS } from '@/modules/reservations/holdGuards';
import { toHoldView, type ReservationRow } from '@/modules/reservations/reservation.types';
import { RESERVATION_JOB_KIND, RESERVATION_JOB_REFERENCE_TYPE } from '@/modules/shared/jobs/reservationJob.constant';
import type { ReservationJobScheduler } from '@/modules/shared/jobs/reservationJobScheduler';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { resolveBookingRules } from '@/shared/booking/bookingRules.schema';
import { installmentOptionsOf, maxInstallmentsFor } from '@/shared/booking/cardInstallments';
import { pixDiscountCents } from '@/shared/booking/pixDiscount';
import { PAYMENT_METHOD, type PaymentMethod } from '@/shared/booking/paymentTerms';
import { NotFoundError, PaymentAlreadyReceivedError, ValidationError } from '@/shared/errors/AppError';
import { describeError, describeProviderRefusal } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

import { chargeFailureReasonOf } from './chargeFailureReason';
import { PAYMENT_CONNECTION_TEST_STATUS, PAYMENT_ENVIRONMENT, PAYMENT_PROVIDER, type PaymentProviderName } from './paymentConnection.constant';
import type { PaymentConnectionService } from './paymentConnection.service';
import { buildAsaasReference, buildStripeReference } from './stripeReference';
import type { StripeConnectionService } from './stripeConnection.service';
import {
  BOLETO_DUE_DAYS, BRAZILIAN_CURRENCY, CHARGE_CREATION_GRACE_MS, CHARGE_CREATION_OUTCOME, CHARGE_DESCRIPTION, INLINE_CHARGE_DEADLINE_MS, RESERVATION_CHARGE_PURPOSE,
  HOLD_SETTLING_PURPOSES, RESERVATION_CHARGE_REFERENCE_PREFIX, RESERVATION_PAYMENT_STATE, SECURITY_DEPOSIT_MINIMUM_CHARGE_HOURS, type ChargeCreationOutcome, type ReservationChargePurpose,
} from './reservationCharge.constant';
import type { EmbeddedPaymentView, EnsureChargeParams, GuestPaymentView, PaymentLinkView, StaffPaymentView } from './reservationCharge.types';
import { isValidPaymentStatusToken } from './paymentStatusToken';
import { OPEN_JOB_STATUSES, pixDiscountOfCharge, stateOf, toGuestView, type PaymentSnapshot } from './reservationPaymentState';

const logger = createLogger('reservation-charge');
const MILLISECONDS_PER_DAY = 86_400_000;
// Card is the Payment Element (card, Apple Pay, Google Pay); Pix and boleto are confirmed on the server and come back with the code to pay.
const CHARGE_KIND_OF_METHOD: Readonly<Record<PaymentMethod, ChargeKind>> = { [PAYMENT_METHOD.PIX]: CHARGE_KIND.PIX, [PAYMENT_METHOD.CARD]: CHARGE_KIND.EMBEDDED, [PAYMENT_METHOD.BOLETO]: CHARGE_KIND.BOLETO };
type ChargeRoute = { readonly provider: PaymentProviderName; readonly kind: ChargeKind };
const CLOSED_RESERVATION_STATUSES: ReadonlySet<string> = new Set(['cancelled', 'refused', 'expired']);
// Paid, held on the card or reversed: the guest can no longer swap the way to pay.
const MONEY_INVOLVED_STATUSES: ReadonlySet<string> = new Set([CHARGE_STATUS.APPROVED, CHARGE_STATUS.AUTHORIZED, CHARGE_STATUS.REFUNDED, CHARGE_STATUS.CHARGEBACK]);
const OPEN_CHARGE_STATUSES: ReadonlySet<string> = new Set([CHARGE_STATUS.PENDING, CHARGE_STATUS.AUTHORIZED]);
const MILLISECONDS_PER_HOUR = 3_600_000;

type Dependencies = {
  readonly database: Database;
  readonly charges: Pick<ChargeModule['useCases'], 'createCharge' | 'listByReference' | 'cancelCharge'> & Partial<Pick<ChargeModule['useCases'], 'resumeEmbeddedCharge'>>;
  // The company's Stripe account: the only gateway.
  readonly stripe: Pick<StripeConnectionService, 'isReady' | 'getSummary'>;
  // The company's Asaas account, used for Pix and boleto when the company chose it (`bookingRules.paymentGateway`) and the connection is ready. Absent = Stripe only.
  readonly asaas?: Pick<PaymentConnectionService, 'getSummary'> | undefined;
  readonly tenantsService: Pick<TenantsService, 'getSiteSettings'>;
  readonly scheduler: ReservationJobScheduler;
  readonly queue: Pick<JobQueuePort, 'listByReference'>;
  readonly now?: (() => Date) | undefined;
  // The CPF a signed-in guest chose to keep on the account (sealed): used when the form did not carry one (Asaas needs the payer's document to open the customer).
  readonly storedPayerDocument?: ((scope: { readonly tenantId: string; readonly guestAccountId: string }) => Promise<string | undefined>) | undefined;
  // Told when a boleto charge is created (best effort: a failure here never undoes the charge); the app queues the WhatsApp notice with its line and PDF link.
  readonly onBoletoIssued?: ((params: { readonly tenantId: string; readonly reservationId: string; readonly round: number }) => Promise<unknown>) | undefined;
};

export const buildChargeReference = (reservationId: string): string => `${RESERVATION_CHARGE_REFERENCE_PREFIX}${reservationId}`;
// One charge per reservation and purpose, whatever the retries: the key is what makes a repeated call return the same charge. (The provider joins it to the reference: at most 100 characters.)
// `security_deposit` is too long for that limit with a UUID on both sides: its key uses a short alias (the charge's own purpose stays `security_deposit`).
const IDEMPOTENCY_ALIAS_OF_PURPOSE: Readonly<Partial<Record<ReservationChargePurpose, string>>> = { security_deposit: 'guarantee' };
// `round` is how many times the guest changed the way to pay: a charge cancelled by a change keeps its key, so the new one needs its own (round 0 keeps the original key).
export const buildChargeIdempotencyKey = (params: { readonly reservationId: string; readonly purpose: ReservationChargePurpose; readonly round?: number | undefined }): string =>
  `${params.reservationId}:${IDEMPOTENCY_ALIAS_OF_PURPOSE[params.purpose] ?? params.purpose}${params.round ? `:${params.round}` : ''}`;

// The charge of a pre-reservation (the deposit, or the whole value when the balance date has already passed), in the company's own Stripe account.
// A company without a tested connection and paid pre-reservations is untouched: no job, no charge, nothing to show.
export class ReservationChargeService {
  constructor(private readonly dependencies: Dependencies) {}

  private now(): Date {
    return this.dependencies.now?.() ?? new Date();
  }

  async isEnabled(tenantId: string): Promise<boolean> {
    // Without the webhook secret Stripe is not usable (a payment would never be noticed): the company is not charging yet.
    const rules = resolveBookingRules((await this.dependencies.tenantsService.getSiteSettings(tenantId)).bookingRules);
    if (!(await this.dependencies.stripe.isReady(tenantId)) && !(await this.isAsaasRouted({ tenantId, rules }))) return false;
    return rules.isPrepaidBookingEnabled;
  }

  // Without the webhook token Asaas is not usable either (a payment would never be noticed): it must be connected, tested and with the token.
  private async isAsaasReady(tenantId: string): Promise<boolean> {
    const summary = await this.dependencies.asaas?.getSummary(tenantId);
    return summary !== undefined && summary.isConfigured && summary.lastTestStatus === PAYMENT_CONNECTION_TEST_STATUS.VALID && summary.hasWebhookToken;
  }

  private async isAsaasRouted(params: { readonly tenantId: string; readonly rules?: ReturnType<typeof resolveBookingRules> | undefined }): Promise<boolean> {
    const rules = params.rules ?? resolveBookingRules((await this.dependencies.tenantsService.getSiteSettings(params.tenantId)).bookingRules);
    return rules.paymentGateway === 'asaas' && (await this.isAsaasReady(params.tenantId));
  }

  // The gateway of a charge: with Asaas chosen and ready, Pix, boleto and card go there (card = installments); otherwise everything stays on Stripe.
  async routeOf(params: { readonly tenantId: string; readonly method: PaymentMethod }): Promise<ChargeRoute> {
    const kind = CHARGE_KIND_OF_METHOD[params.method];
    if (await this.isAsaasRouted(params)) {
      // The card is typed on our site and paid through Asaas (installments); its charge is the payment link the card is paid against.
      return { provider: PAYMENT_PROVIDER.ASAAS, kind: params.method === PAYMENT_METHOD.CARD ? CHARGE_KIND.PAYMENT_LINK : kind };
    }
    return { provider: PAYMENT_PROVIDER.STRIPE, kind };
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
    if (!row.holdExpiresAt || row.holdExpiresAt.getTime() <= this.now().getTime()) throw new ValidationError('O prazo desta reserva acabou: gere uma nova reserva');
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
  async ensureSecurityDepositCharge(given: EnsureChargeParams): Promise<ChargeCreationOutcome> {
    const { tenantId, reservationId } = given;
    const row = await this.findRow({ tenantId, reservationId });
    const params = await this.withStoredDocument(given, row);
    const amountCents = row.securityDepositCents ?? 0;
    if (amountCents <= 0 || CLOSED_RESERVATION_STATUSES.has(row.status)) return CHARGE_CREATION_OUTCOME.CLOSED;
    const [acceptance] = await this.dependencies.database.select({ id: securityDepositAcceptances.id }).from(securityDepositAcceptances)
      .where(and(eq(securityDepositAcceptances.tenantId, tenantId), eq(securityDepositAcceptances.reservationId, reservationId)));
    if (!acceptance) return CHARGE_CREATION_OUTCOME.AWAITING_ACCEPTANCE;
    if (!(await this.isEnabled(tenantId))) return CHARGE_CREATION_OUTCOME.DISABLED;
    const chosen = (row.paymentMethod ?? PAYMENT_METHOD.PIX) as PaymentMethod;
    const chosenRoute = await this.routeOf({ tenantId, method: chosen });
    const method = chosen === PAYMENT_METHOD.BOLETO && !hasBoletoPayer(params, chosenRoute.provider) ? PAYMENT_METHOD.PIX : chosen;
    const { provider, kind } = method === chosen ? chosenRoute : await this.routeOf({ tenantId, method });
    const purpose = RESERVATION_CHARGE_PURPOSE.SECURITY_DEPOSIT;
    const { created } = await this.dependencies.charges.createCharge({
      tenantKey: tenantId, provider, kind, amount: { cents: amountCents, currency: BRAZILIAN_CURRENCY }, reference: buildChargeReference(reservationId), purpose,
      description: `${CHARGE_DESCRIPTION.SECURITY_DEPOSIT} ${row.code}`, idempotencyKey: buildChargeIdempotencyKey({ reservationId, purpose }), expiresAt: this.securityDepositExpiryOf({ kind, row }),
      payer: payerOf({ row, params }),
    });
    return created ? CHARGE_CREATION_OUTCOME.CREATED : CHARGE_CREATION_OUTCOME.EXISTING;
  }

  // A payer document typed now wins; otherwise the CPF the signed-in guest kept on the account. Never fails the charge: without one the provider decides.
  private async withStoredDocument(params: EnsureChargeParams, row: ReservationRow): Promise<EnsureChargeParams> {
    if (params.payerDocument || !row.guestAccountId || !this.dependencies.storedPayerDocument) return params;
    const kept = await this.dependencies.storedPayerDocument({ tenantId: row.tenantId, guestAccountId: row.guestAccountId }).catch(() => undefined);
    return kept ? { ...params, payerDocument: kept } : params;
  }

  private async announceBoleto(params: { readonly tenantId: string; readonly reservationId: string; readonly round: number }): Promise<void> {
    try {
      await this.dependencies.onBoletoIssued?.(params);
    } catch (error) {
      logger.warn('boleto notice could not be queued', { reservationId: params.reservationId, error: describeError(error) });
    }
  }

  // The boleto the guest can still pay (its voucher link, typeable line and the date the reservation honors it), for the WhatsApp notice. Null when none is open.
  async openBoletoOf(params: { readonly tenantId: string; readonly reservationId: string }): Promise<{ readonly url: string | null; readonly identificationField: string | null; readonly dueAt: string | null } | null> {
    const row = await this.findRow(params);
    if (row.status !== HOLD_STATUS.AWAITING_PAYMENT) return null;
    const open = toGuestView(await this.snapshotOf(row)).charges.find((charge) => charge.kind === 'boleto' && charge.status === 'pending' && charge.boleto !== null);
    return open?.boleto ? { url: open.boleto.url, identificationField: open.boleto.identificationField, dueAt: open.dueAt } : null;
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
      logger.warn('charge left to the retry job', { reservationId: params.reservationId, error: describeError(error), ...describeProviderRefusal(error) });
      return false;
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<boolean>((resolve) => { timer = setTimeout(() => resolve(true), deadlineMs); });
    const isLate = await Promise.race([attempt, deadline]);
    clearTimeout(timer);
    if (isLate) logger.warn('charge attempt passed the guest deadline, left to the retry job', { reservationId: params.reservationId, deadlineMs });
  }

  // Idempotent: a repeat finds the same charge. It re-reads the reservation and does nothing once the hold is closed or lapsed.
  async ensureCharge(given: EnsureChargeParams): Promise<ChargeCreationOutcome> {
    const { tenantId, reservationId } = given;
    const row = await this.findRow({ tenantId, reservationId });
    const params = await this.withStoredDocument(given, row);
    if (row.status !== HOLD_STATUS.AWAITING_PAYMENT) return CHARGE_CREATION_OUTCOME.CLOSED;
    if (!row.holdExpiresAt || row.holdExpiresAt.getTime() <= this.now().getTime()) return CHARGE_CREATION_OUTCOME.LAPSED;
    if (!(await this.isEnabled(tenantId))) return (await this.hasPendingCharge(row)) ? CHARGE_CREATION_OUTCOME.EXISTING : CHARGE_CREATION_OUTCOME.DISABLED;
    const listAmountCents = row.depositCents ?? 0;
    if (listAmountCents <= 0) return CHARGE_CREATION_OUTCOME.CLOSED;
    const purpose = (row.balanceCents ?? 0) > 0 ? RESERVATION_CHARGE_PURPOSE.DEPOSIT : RESERVATION_CHARGE_PURPOSE.FULL;
    const method = (row.paymentMethod ?? PAYMENT_METHOD.PIX) as PaymentMethod;
    // Stripe's boleto needs the payer's CPF and full address, never stored: without them the guest types them in "Minha conta" and the boleto is made then.
    const { provider, kind } = await this.routeOf({ tenantId, method });
    if (method === PAYMENT_METHOD.BOLETO && !hasBoletoPayer(params, provider)) return CHARGE_CREATION_OUTCOME.AWAITING_PAYER;
    const rules = resolveBookingRules((await this.dependencies.tenantsService.getSiteSettings(tenantId)).bookingRules);
    // Paying by Pix takes the company's discount off what is charged (the reservation's total stays as it is: the discount is the price of the Pix).
    const amountCents = listAmountCents - (method === PAYMENT_METHOD.PIX ? pixDiscountCents({ amountCents: listAmountCents, percent: rules.pixDiscountPercent }) : 0);
    const { created } = await this.dependencies.charges.createCharge({
      ...(kind === CHARGE_KIND.PAYMENT_LINK ? { maxInstallments: maxInstallmentsFor({ totalCents: amountCents, ...rules }) } : {}),
      tenantKey: tenantId, provider, kind, amount: { cents: amountCents, currency: BRAZILIAN_CURRENCY }, reference: buildChargeReference(reservationId), purpose,
      description: `${purpose === RESERVATION_CHARGE_PURPOSE.DEPOSIT ? CHARGE_DESCRIPTION.DEPOSIT : CHARGE_DESCRIPTION.FULL} ${row.code}`,
      idempotencyKey: buildChargeIdempotencyKey({ reservationId, purpose, round: await this.methodChangesOf({ tenantId, reservationId }) }), expiresAt: this.expiryOf({ kind, row }),
      payer: payerOf({ row, params }),
    });
    if (created && method === PAYMENT_METHOD.BOLETO) await this.announceBoleto({ tenantId, reservationId, round: await this.methodChangesOf({ tenantId, reservationId }) });
    if (provider === PAYMENT_PROVIDER.ASAAS && kind === CHARGE_KIND.PAYMENT_LINK) await this.ensureWalletCharge({ row, purpose, amountCents, round: await this.methodChangesOf({ tenantId, reservationId }), payer: payerOf({ row, params }) });
    return created ? CHARGE_CREATION_OUTCOME.CREATED : CHARGE_CREATION_OUTCOME.EXISTING;
  }

  // Apple Pay and Google Pay are the one thing Stripe does here when the company pays by Asaas: next to the card (typed on our page, in installments) the guest also gets a
  // Stripe charge for the wallet buttons. Best effort: without a ready Stripe connection, or when Stripe fails, the card on Asaas stays the only way and nothing breaks.
  private async ensureWalletCharge(params: { readonly row: ReservationRow; readonly purpose: ReservationChargePurpose; readonly amountCents: number; readonly round: number; readonly payer: ChargePayer }): Promise<void> {
    const { row } = params;
    try {
      if (!(await this.dependencies.stripe.isReady(row.tenantId))) return;
      await this.dependencies.charges.createCharge({
        tenantKey: row.tenantId, provider: PAYMENT_PROVIDER.STRIPE, kind: CHARGE_KIND.EMBEDDED, amount: { cents: params.amountCents, currency: BRAZILIAN_CURRENCY }, reference: buildChargeReference(row.id), purpose: params.purpose,
        description: `${params.purpose === RESERVATION_CHARGE_PURPOSE.DEPOSIT ? CHARGE_DESCRIPTION.DEPOSIT : CHARGE_DESCRIPTION.FULL} ${row.code}`,
        idempotencyKey: `${buildChargeIdempotencyKey({ reservationId: row.id, purpose: params.purpose, round: params.round })}:wallet`, expiresAt: this.expiryOf({ kind: CHARGE_KIND.EMBEDDED, row }), payer: params.payer,
      });
    } catch (error) {
      logger.warn('wallet charge could not be made, the card stays the way to pay', { reservationId: row.id, error: describeError(error) });
    }
  }

  // Takes off the provider what the guest could still pay of a reservation that no longer holds the dates. Idempotent (a charge already cancelled is returned as it is) and safe against the
  // race with a payment: one that fell meanwhile is not open any more and is left to the webhook. A reservation reopened by the team keeps its charge.
  async cancelOpenCharges(params: { readonly tenantId: string; readonly reservationId: string }): Promise<number> {
    const row = await this.findRow(params);
    if (!CLOSED_RESERVATION_STATUSES.has(row.status)) return 0;
    const charges = await this.dependencies.charges.listByReference({ tenantKey: params.tenantId, reference: buildChargeReference(params.reservationId) });
    let cancelled = 0;
    // One by one: each cancellation takes its own lock and talks to the provider.
    // A boleto voucher cannot be cancelled before it expires: it is left to expire (a late payment follows the late-payment rule).
    for (const charge of charges.filter((candidate) => OPEN_CHARGE_STATUSES.has(candidate.status) && !isUncancellableBoleto(candidate))) {
      try {
        await this.dependencies.charges.cancelCharge({ chargeId: charge.id, tenantKey: params.tenantId });
        cancelled += 1;
      } catch (error) {
        if (!(error instanceof ChargeInvalidStateError)) throw error;
      }
    }
    return cancelled;
  }

  // How many times the guest changed the way to pay this reservation (the audit trail is the record).
  async methodChangesOf(params: { readonly tenantId: string; readonly reservationId: string }): Promise<number> {
    const [row] = await this.dependencies.database.select({ total: count() }).from(auditEvents)
      .where(and(eq(auditEvents.tenantId, params.tenantId), eq(auditEvents.action, AUDIT_ACTION.RESERVATION_PAYMENT_METHOD_CHANGED), eq(auditEvents.targetId, params.reservationId)));
    return row?.total ?? 0;
  }

  // Before the guest changes the way to pay: refuses when any stay charge was paid, authorized or reversed (money is already involved); otherwise takes the open ones
  // off the provider so two charges are never payable at once. One paid meanwhile (the provider refuses the cancellation) is the same refusal.
  async assertNoStayPayment(params: { readonly tenantId: string; readonly reservationId: string }): Promise<void> {
    const charges = await this.dependencies.charges.listByReference({ tenantKey: params.tenantId, reference: buildChargeReference(params.reservationId) });
    if (charges.some((charge) => HOLD_SETTLING_PURPOSES.has(charge.purpose) && MONEY_INVOLVED_STATUSES.has(charge.status))) throw new PaymentAlreadyReceivedError();
  }

  // True when the guest has a stay charge to pay right now; false means the reservation is awaiting payment with nothing to pay (the charge expired or was never made).
  async hasStayChargeToPay(params: { readonly tenantId: string; readonly reservationId: string }): Promise<boolean> {
    const row = await this.findRow(params);
    const charges = withoutSupersededBoletos(await this.dependencies.charges.listByReference({ tenantKey: params.tenantId, reference: buildChargeReference(params.reservationId) }), row);
    return charges.some((charge) => HOLD_SETTLING_PURPOSES.has(charge.purpose) && charge.status === CHARGE_STATUS.PENDING);
  }

  async cancelStayChargesForChange(params: { readonly tenantId: string; readonly reservationId: string }): Promise<number> {
    const charges = await this.dependencies.charges.listByReference({ tenantKey: params.tenantId, reference: buildChargeReference(params.reservationId) });
    let cancelled = 0;
    // A boleto voucher cannot be cancelled before it expires (Stripe refuses): it is left to expire, hidden from the guest as replaced (`withoutSupersededBoletos`), and a payment
    // that still lands on it is settled by the webhook and flagged to the team as a duplicate when the new way was paid too.
    for (const charge of charges.filter((candidate) => HOLD_SETTLING_PURPOSES.has(candidate.purpose) && candidate.status === CHARGE_STATUS.PENDING && !isUncancellableBoleto(candidate))) {
      try {
        await this.dependencies.charges.cancelCharge({ chargeId: charge.id, tenantKey: params.tenantId });
        cancelled += 1;
      } catch (error) {
        if (error instanceof ChargeInvalidStateError) throw new PaymentAlreadyReceivedError();
        throw error;
      }
    }
    return cancelled;
  }

  // A stay charge was paid: the way recorded on the reservation becomes the way that actually paid (a boleto paid after swapping to card must not keep showing "card"), and the other
  // open charges of the stay (card link, Pix) are taken off the provider so the guest is not asked to pay again. A boleto voucher cannot be cancelled and is left to expire.
  async reconcileAfterPayment(params: { readonly tenantId: string; readonly reservationId: string; readonly paidCharge: Pick<StoredCharge, 'id' | 'kind'> }): Promise<void> {
    // A card paid through Asaas is a payment-link charge: also the card way.
    const paidMethod = params.paidCharge.kind === CHARGE_KIND.PAYMENT_LINK ? PAYMENT_METHOD.CARD : (Object.entries(CHARGE_KIND_OF_METHOD) as [PaymentMethod, ChargeKind][]).find(([, kind]) => kind === params.paidCharge.kind)?.[0];
    if (paidMethod) {
      await this.dependencies.database.update(reservations).set({ paymentMethod: paidMethod, updatedAt: new Date() })
        .where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.id, params.reservationId)));
    }
    const charges = await this.dependencies.charges.listByReference({ tenantKey: params.tenantId, reference: buildChargeReference(params.reservationId) });
    for (const charge of charges.filter((candidate) => candidate.id !== params.paidCharge.id && HOLD_SETTLING_PURPOSES.has(candidate.purpose) && candidate.status === CHARGE_STATUS.PENDING && !isUncancellableBoleto(candidate))) {
      await this.dependencies.charges.cancelCharge({ chargeId: charge.id, tenantKey: params.tenantId }).catch((error: unknown) => {
        if (!(error instanceof ChargeInvalidStateError)) throw error;
      });
    }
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
    if (open.length > 0 && resume) {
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
    const rules = resolveBookingRules((await this.dependencies.tenantsService.getSiteSettings(row.tenantId)).bookingRules);
    return toGuestView(snapshot, embedded, (totalCents) => installmentOptionsOf({ totalCents, ...rules }), row.depositCents ?? null, rules.pixDiscountPercent);
  }

  // The boleto the hold could not issue (it needs the CPF, never stored, and the retry job has none): the guest types it in "Minha conta" and the charge is made now,
  // with the same key (a repeat finds the same charge). The deposit's boleto, when its term is accepted, goes the same way.
  async issueBoletoForGuest(params: { readonly tenantId: string; readonly guestAccountId: string; readonly code: string; readonly cpf: string; readonly address: ChargePayerAddress }): Promise<GuestPaymentView> {
    const [row] = await this.dependencies.database.select().from(reservations)
      .where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.code, params.code), eq(reservations.guestAccountId, params.guestAccountId)));
    if (!row) throw new NotFoundError('Reserva');
    if (row.paymentMethod !== PAYMENT_METHOD.BOLETO) throw new ValidationError('Esta reserva não é paga por boleto');
    const payerDocument = params.cpf.replace(/\D/g, '');
    const payer = { payerDocument, payerAddress: params.address };
    await this.ensureCharge({ tenantId: params.tenantId, reservationId: row.id, ...payer });
    await this.ensureSecurityDepositCharge({ tenantId: params.tenantId, reservationId: row.id, ...payer });
    return this.guestViewOf(row);
  }

  // Who pays the boleto by default: a reservation in a company's name carries its CNPJ and address (from the order); a personal one has none (the guest's own CPF is asked or kept).
  async boletoPayerOf(params: { readonly tenantId: string; readonly guestAccountId: string; readonly code: string }): Promise<{ readonly kind: 'person' } | { readonly kind: 'company'; readonly cnpj: string; readonly legalName: string | null; readonly address: { readonly postalCode: string; readonly street: string; readonly number: string; readonly complement: string; readonly district: string; readonly city: string; readonly state: string } | null }> {
    const [row] = await this.dependencies.database.select().from(reservations)
      .where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.code, params.code), eq(reservations.guestAccountId, params.guestAccountId)));
    if (!row) throw new NotFoundError('Reserva');
    if (row.billingKind !== 'company' || !row.billingCnpj) return { kind: 'person' };
    const kept = row.billingAddress;
    const isComplete = kept !== null && kept.postalCode.replace(/\D/g, '').length === 8 && kept.street !== '' && kept.streetNumber !== '' && kept.city !== '' && /^[A-Za-z]{2}$/.test(kept.state);
    return {
      kind: 'company', cnpj: row.billingCnpj, legalName: row.billingLegalName,
      address: kept !== null && isComplete ? { postalCode: kept.postalCode.replace(/\D/g, ''), street: kept.street, number: kept.streetNumber, complement: kept.complement, district: kept.district, city: kept.city, state: kept.state.toUpperCase() } : null,
    };
  }

  // The status the site polls right after the hold, with no login: the signed token (made for this one reservation) is the proof; anything else is a 404 that says nothing.
  async statusByToken(params: { readonly tenantId: string; readonly code: string; readonly token: string; readonly secret: string }): Promise<{ readonly status: string; readonly paymentState: string }> {
    const [row] = await this.dependencies.database.select().from(reservations).where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.code, params.code)));
    if (!row || !isValidPaymentStatusToken({ secret: params.secret, reservationId: row.id, token: params.token })) throw new NotFoundError('Reserva');
    return { status: row.status, paymentState: toGuestView(await this.snapshotOf(row)).state };
  }

  // What the no-login payment page needs (the link sent by e-mail or chat): the same proof as the status (a signed token for this one reservation, until its deadline) and only
  // what is needed to pay and recognise it: code, package, dates, amounts and the payment itself. Nothing of the guest (name, phone, e-mail, CPF) leaves here.
  async linkViewByToken(params: { readonly tenantId: string; readonly code: string; readonly token: string; readonly secret: string }): Promise<PaymentLinkView> {
    const [row] = await this.dependencies.database.select().from(reservations).where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.code, params.code)));
    if (!row || !isValidPaymentStatusToken({ secret: params.secret, reservationId: row.id, token: params.token, now: this.now() })) throw new NotFoundError('Reserva');
    const payment = await this.guestViewOf(row);
    return { code: row.code, status: row.status, packageName: row.packageName, checkIn: row.checkIn, checkOut: row.checkOut, hold: toHoldView(row), payment };
  }

  // BOLA: the reservation must be this guest's, in this company; anything else is a 404 that does not say whether it exists.
  async guestView(params: { readonly tenantId: string; readonly guestAccountId: string; readonly code: string }): Promise<GuestPaymentView> {
    const [row] = await this.dependencies.database.select().from(reservations)
      .where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.code, params.code), eq(reservations.guestAccountId, params.guestAccountId)));
    if (!row) throw new NotFoundError('Reserva');
    return this.guestViewOf(row);
  }

  async staffView(params: { readonly tenantId: string; readonly reservationId: string }): Promise<StaffPaymentView> {
    const row = await this.findRow(params);
    const snapshot = await this.snapshotOf(row);
    const job = snapshot.creationJob;
    return {
      state: snapshot.state, charges: snapshot.charges.map(toChargeDto),
      creation: job && OPEN_JOB_STATUSES.has(job.status) ? { attempts: job.attempts, maxAttempts: job.maxAttempts, nextAttemptAt: job.nextRunAt.toISOString() } : null,
      // A stable code mapped from the failed job, never the provider's text (it can echo the guest's data).
      failureReason: snapshot.state === RESERVATION_PAYMENT_STATE.CHARGE_FAILED ? chargeFailureReasonOf(job?.lastError) : null,
      installments: row.paymentInstallments ?? null,
      pixDiscountCents: Math.max(0, ...snapshot.charges.filter((charge) => charge.status === CHARGE_STATUS.PENDING || charge.status === CHARGE_STATUS.APPROVED).map((charge) => pixDiscountOfCharge(charge, row.depositCents ?? null))),
      stripe: await this.stripeReferencesOf(row),
    };
  }

  // Every charge of the reservation (superseded ones too: the team looks them up in Stripe) with its Stripe id and the dashboard link of the connection's mode.
  private async stripeReferencesOf(row: ReservationRow): Promise<StaffPaymentView['stripe']> {
    const [allCharges, summary, asaasSummary] = await Promise.all([
      this.dependencies.charges.listByReference({ tenantKey: row.tenantId, reference: buildChargeReference(row.id) }),
      this.dependencies.stripe.getSummary(row.tenantId).catch(() => undefined),
      this.dependencies.asaas?.getSummary(row.tenantId).catch(() => undefined),
    ]);
    const environment = summary?.isConfigured ? (summary.environment === PAYMENT_ENVIRONMENT.PRODUCTION ? 'live' : 'test') : null;
    const asaasEnvironment = asaasSummary?.isConfigured ? asaasSummary.environment : null;
    return { environment, references: allCharges.map((charge) => (charge.provider === PAYMENT_PROVIDER.ASAAS ? buildAsaasReference({ charge, environment: asaasEnvironment }) : buildStripeReference({ charge, environment }))) };
  }

  private async findRow(params: { readonly tenantId: string; readonly reservationId: string }): Promise<ReservationRow> {
    const [row] = await this.dependencies.database.select().from(reservations).where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.id, params.reservationId)));
    if (!row) throw new NotFoundError('Reserva');
    return row;
  }

  private async snapshotOf(row: ReservationRow): Promise<PaymentSnapshot> {
    const [allCharges, jobs] = await Promise.all([
      this.dependencies.charges.listByReference({ tenantKey: row.tenantId, reference: buildChargeReference(row.id) }),
      this.dependencies.queue.listByReference({ type: RESERVATION_JOB_REFERENCE_TYPE, id: row.id }),
    ]);
    const charges = withoutSupersededBoletos(allCharges, row);
    const creationJob = jobs.filter((job) => job.kind === RESERVATION_JOB_KIND.CREATE_CHARGE).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
    return { state: stateOf({ row, charges, creationJob }), charges, creationJob, holdExpiresAt: row.holdExpiresAt };
  }
}

// A pending boleto the guest left for another way (or replaced by a newer boleto) still lives at the provider, because a voucher cannot be cancelled before it expires; it is no longer
// the guest's payment, so it is hidden from the guest's view and from the "is there something to pay" checks.
export function withoutSupersededBoletos(charges: readonly StoredCharge[], row: Pick<ReservationRow, 'paymentMethod'>): readonly StoredCharge[] {
  return charges.filter((charge) => {
    if (charge.kind !== CHARGE_KIND.BOLETO || charge.status !== CHARGE_STATUS.PENDING || !HOLD_SETTLING_PURPOSES.has(charge.purpose)) return true;
    if (row.paymentMethod !== PAYMENT_METHOD.BOLETO) return false;
    return !charges.some((other) => other.id !== charge.id && other.kind === CHARGE_KIND.BOLETO && other.purpose === charge.purpose && other.createdAt.getTime() > charge.createdAt.getTime());
  });
}

// Stripe's boleto needs the CPF and the address; Asaas's only the document.
function hasBoletoPayer(params: EnsureChargeParams, provider: PaymentProviderName): boolean {
  return Boolean(params.payerDocument) && (provider === PAYMENT_PROVIDER.ASAAS || params.payerAddress !== undefined);
}

function payerOf(params: { readonly row: ReservationRow; readonly params: EnsureChargeParams }): ChargePayer {
  return { name: params.row.guestName, email: params.row.guestEmail ?? undefined, document: params.params.payerDocument, address: params.params.payerAddress };
}

// A Stripe boleto voucher cannot be cancelled before it expires; an Asaas boleto is a normal charge that the provider deletes while it is still open.
function isUncancellableBoleto(charge: Pick<StoredCharge, 'kind' | 'provider'>): boolean {
  return charge.kind === CHARGE_KIND.BOLETO && charge.provider !== PAYMENT_PROVIDER.ASAAS;
}
