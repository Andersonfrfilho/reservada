// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomUUID } from 'node:crypto';

import type { ChargeModule } from '@adatechnology/payment-module';
import { and, eq } from 'drizzle-orm';

import type { Database, DatabaseExecutor } from '@/infra/database/connection';
import { guestAccounts, reservations, securityDepositAcceptances } from '@/infra/database/schema';
import type { ObjectStorage } from '@/infra/storage/objectStorage.port';
import { buildPaymentNotice, PAYMENT_NOTICE_KIND } from '@/modules/notification/staffNotificationEvents';
import type { NotifyStaff } from '@/modules/notification/staffNotifier';
import { RESERVATION_CHARGE_PURPOSE } from '@/modules/payments/reservationCharge.constant';
import { buildChargeReference, type ReservationChargeService } from '@/modules/payments/reservationCharge.service';
import type { ReservationRow } from '@/modules/reservations/reservation.types';
import { AUDIT_ACTION, AUDIT_ACTOR, recordAudit } from '@/modules/staff/shared/audit';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { createMediaToken, readMediaToken } from '@/modules/whatsapp/mediaUrlSigner';
import { resolveBookingRules } from '@/shared/booking/bookingRules.schema';
import { NotFoundError, ValidationError } from '@/shared/errors/AppError';

import { SECURITY_DEPOSIT_CHANNEL, SECURITY_DEPOSIT_MESSAGE, SECURITY_DEPOSIT_TERM_PATH, type SecurityDepositChannel } from './securityDeposit.constant';
import type { AcceptanceProof, GuestSecurityDepositView, PublicSecurityDepositTerm, StaffSecurityDepositView } from './securityDeposit.types';
import { buildSecurityDepositTerm, securityDepositTermObjectKey, type SecurityDepositTerm } from './securityDepositTerm';

const TERM_URL_LIFETIME_MS = 5 * 60_000;
const TERM_SIGNING_CONTEXT = 'security-deposit-term-url';
const TERM_CONTENT_TYPE = 'text/plain; charset=utf-8';
const CLOSED_STATUSES: ReadonlySet<string> = new Set(['cancelled', 'refused', 'expired']);
const USER_AGENT_MAXIMUM = 300;

type Dependencies = {
  readonly database: Database;
  readonly storage: ObjectStorage;
  readonly tenantsService: Pick<TenantsService, 'findById'>;
  readonly charges: Pick<ReservationChargeService, 'scheduleSecurityDepositCreation' | 'trySecurityDepositNow'>;
  readonly chargeModule: Pick<ChargeModule['useCases'], 'listByReference'>;
  readonly notifyStaff: NotifyStaff;
  readonly signingSecret: string;
  readonly now?: (() => Date) | undefined;
};

export type RecordAcceptanceParams = {
  readonly executor: DatabaseExecutor;
  readonly tenantId: string;
  readonly reservationId: string;
  readonly amountCents: number;
  readonly term: SecurityDepositTerm;
  readonly proof: AcceptanceProof;
};

// The security deposit's term and the proof that the guest accepted it (T3.5). The term is the product's text filled with the company's rules; its hash is the
// version the guest accepts, the exact text lives in the company's private bucket, and the acceptance row says who, when, from where and through which channel.
export class SecurityDepositService {
  constructor(private readonly dependencies: Dependencies) {}

  private now(): Date {
    return this.dependencies.now?.() ?? new Date();
  }

  // The term a reservation of `amountCents` accepts, with the company's current deadline and rules.
  async termFor(params: { readonly tenantId: string; readonly amountCents: number }): Promise<SecurityDepositTerm> {
    const tenant = await this.dependencies.tenantsService.findById(params.tenantId);
    const { securityDeposit, cancellationBands } = resolveBookingRules(tenant.siteSettings.bookingRules);
    return buildSecurityDepositTerm({
      companyName: tenant.name, amountCents: params.amountCents, cancellationDeadlineDays: securityDeposit.cancellationDeadlineDays, guestRules: securityDeposit.guestRules, cancellationBands,
    });
  }

  // What the site shows before the hold (the company's default amount); null when the company does not charge a deposit.
  async publicTerm(tenantId: string): Promise<PublicSecurityDepositTerm | null> {
    const tenant = await this.dependencies.tenantsService.findById(tenantId);
    const { securityDeposit } = resolveBookingRules(tenant.siteSettings.bookingRules);
    if (securityDeposit.mode !== 'required' || securityDeposit.defaultAmountCents <= 0) return null;
    const term = await this.termFor({ tenantId, amountCents: securityDeposit.defaultAmountCents });
    return { version: term.version, text: term.text, amountCents: securityDeposit.defaultAmountCents, cancellationDeadlineDays: securityDeposit.cancellationDeadlineDays };
  }

  // The text the guest saw must be the one in force: a term that changed meanwhile is read again, never accepted blind.
  async assertCurrentVersion(params: { readonly tenantId: string; readonly amountCents: number; readonly version: string | undefined }): Promise<SecurityDepositTerm> {
    if (!params.version) throw new ValidationError(SECURITY_DEPOSIT_MESSAGE.NOT_ACCEPTED, { field: 'securityDepositTermVersion' });
    const term = await this.termFor(params);
    if (term.version !== params.version) throw new ValidationError(SECURITY_DEPOSIT_MESSAGE.TERM_CHANGED, { field: 'securityDepositTermVersion' });
    return term;
  }

  // Content-addressed and idempotent: storing the same text again writes the same object. Called before the transaction that records the acceptance.
  async storeTerm(params: { readonly tenantId: string; readonly term: SecurityDepositTerm }): Promise<void> {
    await this.dependencies.storage.put({ key: securityDepositTermObjectKey({ tenantId: params.tenantId, sha256: params.term.sha256 }), bytes: new TextEncoder().encode(params.term.text), contentType: TERM_CONTENT_TYPE });
  }

  // One acceptance per reservation: a repeat keeps the first (the proof never moves). Returns whether this call recorded it.
  async recordAcceptance(params: RecordAcceptanceParams): Promise<boolean> {
    const { proof, term } = params;
    const identity = await this.identityOf(params);
    const inserted = await params.executor.insert(securityDepositAcceptances).values({
      tenantId: params.tenantId, reservationId: params.reservationId, guestAccountId: proof.guestAccountId ?? null, channel: proof.channel, ...identity, termVersion: term.version, termSha256: term.sha256,
      termObjectKey: securityDepositTermObjectKey({ tenantId: params.tenantId, sha256: term.sha256 }), amountCents: params.amountCents, ip: proof.ip ?? null,
      userAgent: proof.userAgent?.slice(0, USER_AGENT_MAXIMUM) ?? null, messageId: proof.messageId ?? null, acceptedAt: this.now(),
    }).onConflictDoNothing().returning({ id: securityDepositAcceptances.id });
    if (inserted.length === 0) return false;
    await recordAudit({
      executor: params.executor, tenantId: params.tenantId, actorId: proof.guestAccountId, actorKind: AUDIT_ACTOR.GUEST, ip: proof.ip, action: AUDIT_ACTION.RESERVATION_SECURITY_DEPOSIT_ACCEPTED,
      targetKind: 'reservation', targetId: params.reservationId, metadata: { origin: proof.channel, termVersion: term.version, amountCents: params.amountCents },
    });
    return true;
  }

  // Who the guest said they were at that moment: the reservation's contact and, for an account, the last digits of its CPF (the whole number is never kept).
  private async identityOf(params: { readonly executor: DatabaseExecutor; readonly reservationId: string; readonly proof: AcceptanceProof }) {
    const [row] = await params.executor.select({ name: reservations.guestName, email: reservations.guestEmail, phone: reservations.guestPhone }).from(reservations).where(eq(reservations.id, params.reservationId));
    if (!row) throw new NotFoundError('Reserva');
    const [account] = params.proof.guestAccountId
      ? await params.executor.select({ lastDigits: guestAccounts.cpfLastDigits }).from(guestAccounts).where(eq(guestAccounts.id, params.proof.guestAccountId))
      : [];
    return { guestName: row.name, guestEmail: row.email, guestPhone: row.phone, guestDocumentLastDigits: account?.lastDigits ?? null };
  }

  async guestView(params: { readonly tenantId: string; readonly guestAccountId: string; readonly code: string }): Promise<GuestSecurityDepositView> {
    const row = await this.guestRow(params);
    const amountCents = row.securityDepositCents ?? 0;
    if (amountCents <= 0) return { isRequired: false, amountCents: 0, acceptedAt: null, term: null };
    const acceptance = await this.acceptanceOf({ tenantId: params.tenantId, reservationId: row.id });
    const term = acceptance ? null : await this.termFor({ tenantId: params.tenantId, amountCents });
    return { isRequired: true, amountCents, acceptedAt: acceptance?.acceptedAt.toISOString() ?? null, term: term ? { version: term.version, text: term.text } : null };
  }

  // The guest accepts in "Minha conta" (a reservation placed by the robot or converted by the team). The charge is scheduled in the same transaction and tried right away.
  async acceptAsGuest(params: { readonly tenantId: string; readonly guestAccountId: string; readonly code: string; readonly version: string; readonly ip: string | undefined; readonly userAgent: string | undefined }): Promise<GuestSecurityDepositView> {
    const row = await this.guestRow(params);
    const amountCents = row.securityDepositCents ?? 0;
    if (amountCents <= 0) throw new ValidationError(SECURITY_DEPOSIT_MESSAGE.NOT_REQUIRED);
    if (CLOSED_STATUSES.has(row.status)) throw new ValidationError(SECURITY_DEPOSIT_MESSAGE.RESERVATION_CLOSED);
    const term = await this.assertCurrentVersion({ tenantId: params.tenantId, amountCents, version: params.version });
    await this.storeTerm({ tenantId: params.tenantId, term });
    const proof: AcceptanceProof = { channel: SECURITY_DEPOSIT_CHANNEL.GUEST_AREA, guestAccountId: params.guestAccountId, ip: params.ip, userAgent: params.userAgent };
    const isNew = await this.dependencies.database.transaction(async (transaction) => {
      const recorded = await this.recordAcceptance({ executor: transaction, tenantId: params.tenantId, reservationId: row.id, amountCents, term, proof });
      if (recorded) await this.dependencies.charges.scheduleSecurityDepositCreation({ tenantId: params.tenantId, reservationId: row.id, suffix: randomUUID(), transaction });
      return recorded;
    });
    if (isNew) {
      await this.dependencies.charges.trySecurityDepositNow({ tenantId: params.tenantId, reservationId: row.id });
      await this.dependencies.notifyStaff(buildPaymentNotice({ tenantId: params.tenantId, kind: PAYMENT_NOTICE_KIND.SECURITY_DEPOSIT_TERM_ACCEPTED, reservationCode: row.code, dedupeId: row.id }));
    }
    return this.guestView(params);
  }

  async staffView(params: { readonly tenantId: string; readonly reservationId: string }): Promise<StaffSecurityDepositView> {
    const [row] = await this.dependencies.database.select({ amountCents: reservations.securityDepositCents }).from(reservations)
      .where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.id, params.reservationId)));
    if (!row) throw new NotFoundError('Reserva');
    if ((row.amountCents ?? 0) <= 0) return { isRequired: false, amountCents: 0, acceptance: null, charge: null };
    const [acceptance, charges] = await Promise.all([this.acceptanceOf(params), this.dependencies.chargeModule.listByReference({ tenantKey: params.tenantId, reference: buildChargeReference(params.reservationId) })]);
    const charge = charges.filter((candidate) => candidate.purpose === RESERVATION_CHARGE_PURPOSE.SECURITY_DEPOSIT).at(-1);
    return {
      isRequired: true, amountCents: row.amountCents ?? 0,
      charge: charge ? { id: charge.id, status: charge.status, amountCents: charge.amountCents, refundedCents: charge.refundedCents } : null,
      acceptance: acceptance ? {
        acceptedAt: acceptance.acceptedAt.toISOString(), channel: acceptance.channel as SecurityDepositChannel, termVersion: acceptance.termVersion, termSha256: acceptance.termSha256,
        ip: acceptance.ip, userAgent: acceptance.userAgent, isGuestAccount: acceptance.guestAccountId !== null, termUrl: this.termUrlOf(acceptance.termObjectKey),
      } : null,
    };
  }

  // The signed link itself: nothing but a valid, unexpired token opens the accepted text.
  async openTerm(token: string): Promise<Buffer | undefined> {
    const claims = readMediaToken({ secret: this.dependencies.signingSecret, context: TERM_SIGNING_CONTEXT, token, now: this.now().getTime() });
    return claims ? this.dependencies.storage.get(claims.key) : undefined;
  }

  private termUrlOf(key: string): string {
    const token = createMediaToken({ secret: this.dependencies.signingSecret, context: TERM_SIGNING_CONTEXT, claims: { key, disposition: 'inline', expiresAt: this.now().getTime() + TERM_URL_LIFETIME_MS } });
    return `${SECURITY_DEPOSIT_TERM_PATH}/${token}`;
  }

  private async acceptanceOf(params: { readonly tenantId: string; readonly reservationId: string }) {
    const [acceptance] = await this.dependencies.database.select().from(securityDepositAcceptances)
      .where(and(eq(securityDepositAcceptances.tenantId, params.tenantId), eq(securityDepositAcceptances.reservationId, params.reservationId)));
    return acceptance;
  }

  // BOLA: the reservation must be this guest's, in this company; anything else is the same 404.
  private async guestRow(params: { readonly tenantId: string; readonly guestAccountId: string; readonly code: string }): Promise<ReservationRow> {
    const [row] = await this.dependencies.database.select().from(reservations)
      .where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.code, params.code), eq(reservations.guestAccountId, params.guestAccountId)));
    if (!row) throw new NotFoundError('Reserva');
    return row;
  }
}
