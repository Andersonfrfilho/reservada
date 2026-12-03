// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { CHARGE_KIND, CHARGE_STATUS, type ChargeKind } from '@adatechnology/payment-contracts';
import type { ChargeModule } from '@adatechnology/payment-module';
import { and, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { reservations } from '@/infra/database/schema';
import type { NotifyStaff } from '@/modules/notification/staffNotifier';
import { buildPaymentNotice, PAYMENT_NOTICE_KIND } from '@/modules/notification/staffNotificationEvents';
import type { ReservationRow } from '@/modules/reservations/reservation.types';
import { RESERVATION_JOB_KIND } from '@/modules/shared/jobs/reservationJob.constant';
import type { ReservationJobScheduler } from '@/modules/shared/jobs/reservationJobScheduler';
import type { TenantsService } from '@/modules/tenants/tenants.service';
import { resolveBookingRules } from '@/shared/booking/bookingRules.schema';
import { shiftIsoDate } from '@/shared/booking/packageBookingRules';
import { PAYMENT_METHOD } from '@/shared/booking/paymentTerms';
import { NotFoundError } from '@/shared/errors/AppError';

import { PAYMENT_PROVIDER } from './paymentConnection.constant';
import { BRAZILIAN_CURRENCY, CARD_LINK_MAX_INSTALLMENTS, CHARGE_DESCRIPTION, RESERVATION_CHARGE_PURPOSE } from './reservationCharge.constant';
import { buildChargeIdempotencyKey, buildChargeReference } from './reservationCharge.service';

// Business time is UTC-3 all year (no daylight saving): the reminder goes out at 09:00 and the due day ends at 23:59 local.
const REMINDER_HOUR_UTC = 'T12:00:00.000Z';
const END_OF_DUE_DAY_LOCAL = 'T23:59:59-03:00';
const LIVE_BALANCE_STATUSES: ReadonlySet<string> = new Set([CHARGE_STATUS.PENDING, CHARGE_STATUS.AUTHORIZED, CHARGE_STATUS.APPROVED]);

export const BALANCE_OUTCOME = { CHARGED: 'charged', EXISTING: 'existing', PAID: 'paid', NOT_DUE: 'not_due', DISABLED: 'disabled' } as const;
export type BalanceOutcome = (typeof BALANCE_OUTCOME)[keyof typeof BALANCE_OUTCOME];

type Dependencies = {
  readonly database: Database;
  readonly charges: Pick<ChargeModule['useCases'], 'createCharge' | 'listByReference'>;
  readonly scheduler: ReservationJobScheduler;
  readonly tenantsService: Pick<TenantsService, 'getSiteSettings'>;
  readonly isChargingEnabled: (tenantId: string) => Promise<boolean>;
  readonly notifyStaff: NotifyStaff;
  // The guest's e-mail with the amount, the date and the button to the guest area (deduped per reservation).
  readonly sendBalanceReminder: (row: ReservationRow) => Promise<void>;
  readonly now?: (() => Date) | undefined;
};

// The rest of a pre-reservation paid by deposit: two timers born when the deposit confirms the reservation (moved with the dates by the scheduler, gone with a cancellation).
// The reminder makes the balance charge and tells the guest; on the due date an unpaid balance goes to the team. Nothing here cancels the reservation.
export class ReservationBalanceService {
  constructor(private readonly dependencies: Dependencies) {}

  private now(): Date {
    return this.dependencies.now?.() ?? new Date();
  }

  async scheduleTimers(params: { readonly tenantId: string; readonly reservationId: string }): Promise<void> {
    const row = await this.findRow(params);
    if ((row.balanceCents ?? 0) <= 0 || row.balanceDueOn === null) return;
    const rules = resolveBookingRules((await this.dependencies.tenantsService.getSiteSettings(params.tenantId)).bookingRules);
    const now = this.now().getTime();
    const remindAt = Math.max(now, Date.parse(`${shiftIsoDate(row.balanceDueOn, -rules.balanceReminderDaysBeforeDue)}${REMINDER_HOUR_UTC}`));
    const overdueAt = Math.max(now, Date.parse(`${row.balanceDueOn}${END_OF_DUE_DAY_LOCAL}`));
    await this.dependencies.scheduler.schedule({ kind: RESERVATION_JOB_KIND.REMIND_BALANCE, tenantId: params.tenantId, reservationId: row.id, runAt: new Date(remindAt) });
    await this.dependencies.scheduler.schedule({ kind: RESERVATION_JOB_KIND.CHARGE_BALANCE, tenantId: params.tenantId, reservationId: row.id, runAt: new Date(overdueAt) });
  }

  // The `remind_balance` timer: the charge exists from here on, so the e-mail can point to it.
  async remind(params: { readonly tenantId: string; readonly reservationId: string }): Promise<BalanceOutcome> {
    const row = await this.findRow(params);
    const outcome = await this.ensureBalanceCharge(row);
    if (outcome === BALANCE_OUTCOME.CHARGED || outcome === BALANCE_OUTCOME.EXISTING) await this.dependencies.sendBalanceReminder(row);
    return outcome;
  }

  // The `charge_balance` timer, at the end of the due day: still unpaid goes to the team (the charge is made too, if the reminder could not).
  async checkOverdue(params: { readonly tenantId: string; readonly reservationId: string }): Promise<BalanceOutcome> {
    const row = await this.findRow(params);
    const outcome = await this.ensureBalanceCharge(row);
    if (outcome !== BALANCE_OUTCOME.PAID && outcome !== BALANCE_OUTCOME.NOT_DUE) {
      await this.dependencies.notifyStaff(buildPaymentNotice({ tenantId: row.tenantId, kind: PAYMENT_NOTICE_KIND.BALANCE_OVERDUE, reservationCode: row.code, dedupeId: row.id }));
    }
    return outcome;
  }

  // One balance charge per reservation (the idempotency key), on a confirmed reservation that still owes it.
  async ensureBalanceCharge(row: ReservationRow): Promise<BalanceOutcome> {
    const amountCents = row.balanceCents ?? 0;
    if (row.status !== 'confirmed' || amountCents <= 0 || row.balanceDueOn === null) return BALANCE_OUTCOME.NOT_DUE;
    const existing = (await this.dependencies.charges.listByReference({ tenantKey: row.tenantId, reference: buildChargeReference(row.id) }))
      .filter((charge) => charge.purpose === RESERVATION_CHARGE_PURPOSE.BALANCE && LIVE_BALANCE_STATUSES.has(charge.status));
    if (existing.some((charge) => charge.status === CHARGE_STATUS.APPROVED)) return BALANCE_OUTCOME.PAID;
    if (existing.length > 0) return BALANCE_OUTCOME.EXISTING;
    if (!(await this.dependencies.isChargingEnabled(row.tenantId))) return BALANCE_OUTCOME.DISABLED;
    // A boleto needs the guest's CPF, which the product never keeps: the balance goes by Pix, or by the card link for a guest who chose the card.
    const kind: ChargeKind = row.paymentMethod === PAYMENT_METHOD.CARD ? CHARGE_KIND.PAYMENT_LINK : CHARGE_KIND.PIX;
    const dueEnd = Math.max(this.now().getTime(), Date.parse(`${row.balanceDueOn}${END_OF_DUE_DAY_LOCAL}`));
    const { created } = await this.dependencies.charges.createCharge({
      tenantKey: row.tenantId, provider: PAYMENT_PROVIDER.ASAAS, kind, amount: { cents: amountCents, currency: BRAZILIAN_CURRENCY }, reference: buildChargeReference(row.id),
      purpose: RESERVATION_CHARGE_PURPOSE.BALANCE, description: `${CHARGE_DESCRIPTION.BALANCE} ${row.code}`,
      idempotencyKey: buildChargeIdempotencyKey({ reservationId: row.id, purpose: RESERVATION_CHARGE_PURPOSE.BALANCE }), expiresAt: new Date(dueEnd),
      ...(kind === CHARGE_KIND.PAYMENT_LINK ? { maxInstallments: CARD_LINK_MAX_INSTALLMENTS } : {}), payer: { name: row.guestName, email: row.guestEmail ?? undefined },
    });
    return created ? BALANCE_OUTCOME.CHARGED : BALANCE_OUTCOME.EXISTING;
  }

  private async findRow(params: { readonly tenantId: string; readonly reservationId: string }): Promise<ReservationRow> {
    const [row] = await this.dependencies.database.select().from(reservations).where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.id, params.reservationId)));
    if (!row) throw new NotFoundError('Reserva');
    return row;
  }
}
