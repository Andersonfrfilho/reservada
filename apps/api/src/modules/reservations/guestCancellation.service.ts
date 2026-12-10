// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { and, desc, eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { cancellationRequests, guestAccounts, reservations } from '@/infra/database/schema';
import { buildChargeReference } from '@/modules/payments/reservationCharge.service';
import { RESERVATION_CHARGE_PURPOSE } from '@/modules/payments/reservationCharge.constant';
import type { StaffRefundsService } from '@/modules/payments/staffRefunds.service';
import { PANEL_LINK } from '@/modules/notification/staffNotification.constant';
import type { NotifyStaff } from '@/modules/notification/staffNotifier';
import { AUDIT_ACTION, AUDIT_ACTOR, recordAudit } from '@/modules/staff/shared/audit';
import type { Tenant, TenantsService } from '@/modules/tenants/tenants.service';
import { resolveBookingRules } from '@/shared/booking/bookingRules.schema';
import { cancelWindow, suggestRefund, type RefundSuggestion } from '@/shared/booking/guestCancellation';
import {
  CancellationAlreadyRequestedError, CancellationWindowClosedError, GuestBookingBlockedError, NotFoundError, ValidationError,
} from '@/shared/errors/AppError';
import { addDaysToIso, formatIsoDateBr, readLocalClock } from '@/shared/time/dates';

import { cancelBlockStateOf, releaseCancelBlock, type CancelBlockPerson, type CancelBlockState } from './cancelBlock';
import { preparePackageBooking } from './reservationPackageRules';
import type { ReservationRescheduleService } from './reservationReschedule.service';
import type { ReservationRow } from './reservation.types';
import type { ReservationsService } from './reservations.service';

const REASON_MAXIMUM = 300;
const ALTERNATIVES_WANTED = 3;
const ALTERNATIVES_SCAN_DAYS = 150;
const ALTERNATIVES_MAX_CHECKS = 40;
const OPEN = 'requested';
const PAID_STATUSES: ReadonlySet<string> = new Set(['approved']);

type Charges = {
  listByReference(params: { readonly tenantKey: string; readonly reference: string }): Promise<readonly { readonly id: string; readonly purpose: string; readonly status: string; readonly amountCents: number; readonly refundedCents: number }[]>;
};
type StaffActor = { readonly tenantId: string; readonly actorId: string; readonly ip: string };

export type CancellationAlternative = { readonly checkIn: string; readonly checkOut: string };
export type CancellationOptions = {
  readonly code: string;
  readonly canCancel: boolean;
  // Why it cannot: window_closed | not_paid | not_confirmed | already_requested | not_cancellable (kind)
  readonly reason: string | null;
  readonly deadlineDays: number;
  readonly lastDay: string;
  readonly daysBefore: number;
  readonly paidCents: number;
  readonly suggestion: RefundSuggestion;
  readonly alternatives: readonly CancellationAlternative[];
  readonly block: CancelBlockState;
  readonly hasOpenRequest: boolean;
};

export type CancellationRequestView = {
  readonly id: string; readonly status: string; readonly reservationId: string; readonly guestAccountId: string | null; readonly reservationCode: string; readonly guestName: string; readonly packageName: string | null;
  readonly checkIn: string; readonly checkOut: string | null; readonly daysBeforeCheckIn: number; readonly paidCents: number; readonly suggestedPercent: number;
  readonly suggestedRefundCents: number; readonly approvedRefundCents: number | null; readonly guestReason: string | null; readonly decisionNote: string | null; readonly createdAt: string; readonly decidedAt: string | null;
};

type Dependencies = {
  readonly database: Database;
  readonly tenantsService: Pick<TenantsService, 'findById' | 'getSiteSettings'>;
  readonly reservationsService: Pick<ReservationsService, 'setStatus' | 'publish'>;
  readonly reschedule: Pick<ReservationRescheduleService, 'describe' | 'validateNewSlot'>;
  readonly charges: Charges;
  readonly staffRefunds: Pick<StaffRefundsService, 'propose'>;
  readonly notifyStaff: NotifyStaff;
  readonly holidayCalendars?: Parameters<typeof preparePackageBooking>[0]['holidayCalendars'];
  readonly now?: () => Date;
};

// The guest gives up a PAID reservation (owner decision 2026-12-07): the request is recorded with the refund the company's bands suggest, the dates stay held and the team decides.
// Approving cancels the reservation and proposes the refund on the paid charges (a second person still approves it, as with any refund); declining changes nothing.
export class GuestCancellationService {
  constructor(private readonly dependencies: Dependencies) {}

  private today(tenant: Tenant): string {
    return readLocalClock({ now: (this.dependencies.now ?? (() => new Date()))(), timezone: tenant.timezone }).date;
  }

  private async rulesOf(tenantId: string) {
    return resolveBookingRules((await this.dependencies.tenantsService.getSiteSettings(tenantId)).bookingRules);
  }

  private async findOwn(params: { readonly tenantId: string; readonly guestAccountId: string; readonly code: string }): Promise<ReservationRow> {
    const [row] = await this.dependencies.database.select().from(reservations)
      .where(and(eq(reservations.tenantId, params.tenantId), eq(reservations.code, params.code), eq(reservations.guestAccountId, params.guestAccountId))).limit(1);
    if (!row) throw new NotFoundError('Reserva');
    return row;
  }

  // The stay money received and still with the company: approved charges (not the security deposit) minus what was already given back.
  private async paidStayCharges(params: { readonly tenantId: string; readonly reservationId: string }) {
    const all = await this.dependencies.charges.listByReference({ tenantKey: params.tenantId, reference: buildChargeReference(params.reservationId) });
    return all.filter((charge) => charge.purpose !== RESERVATION_CHARGE_PURPOSE.SECURITY_DEPOSIT && PAID_STATUSES.has(charge.status) && charge.amountCents - charge.refundedCents > 0);
  }

  async blockStateOf(params: { readonly tenantId: string; readonly person: CancelBlockPerson }): Promise<CancelBlockState> {
    const tenant = await this.dependencies.tenantsService.findById(params.tenantId);
    const rules = await this.rulesOf(params.tenantId);
    return cancelBlockStateOf({ executor: this.dependencies.database, tenantId: params.tenantId, person: params.person, limit: rules.guestCancelLimitPerYear, today: this.today(tenant), timezone: tenant.timezone });
  }

  // Refuses a new booking from a person who already cancelled as many paid reservations as the company allows this year.
  async assertNotBlocked(params: { readonly tenantId: string; readonly person: CancelBlockPerson; readonly contact: string }): Promise<CancelBlockState> {
    const state = await this.blockStateOf(params);
    if (state.isBlocked) throw new GuestBookingBlockedError(`Não conseguimos aceitar uma nova reserva por aqui: você já cancelou ${state.cancelledThisYear} reservas pagas neste ano. Fale com a equipe${params.contact ? ` (${params.contact})` : ''} para liberar.`);
    return state;
  }

  async describe(params: { readonly tenantId: string; readonly guestAccountId: string; readonly code: string }): Promise<CancellationOptions> {
    const tenant = await this.dependencies.tenantsService.findById(params.tenantId);
    const rules = await this.rulesOf(params.tenantId);
    const row = await this.findOwn(params);
    const today = this.today(tenant);
    const window = cancelWindow({ checkIn: row.checkIn, today, minDays: rules.guestCancelMinDaysBeforeCheckIn });
    const paid = await this.paidStayCharges({ tenantId: params.tenantId, reservationId: row.id });
    const paidCents = paid.reduce((sum, charge) => sum + charge.amountCents - charge.refundedCents, 0);
    const suggestion = suggestRefund({ bands: rules.cancellationBands, paidCents, checkIn: row.checkIn, today });
    const [account] = await this.dependencies.database.select({ phone: guestAccounts.phone, email: guestAccounts.email }).from(guestAccounts).where(eq(guestAccounts.id, params.guestAccountId)).limit(1);
    const block = await cancelBlockStateOf({ executor: this.dependencies.database, tenantId: params.tenantId, person: { phone: account?.phone ?? row.guestPhone, email: account?.email ?? row.guestEmail, guestAccountId: params.guestAccountId }, limit: rules.guestCancelLimitPerYear, today, timezone: tenant.timezone });
    const [open] = await this.dependencies.database.select({ id: cancellationRequests.id }).from(cancellationRequests).where(and(eq(cancellationRequests.reservationId, row.id), eq(cancellationRequests.status, OPEN))).limit(1);
    const reason = open ? 'already_requested' : row.status !== 'confirmed' ? 'not_confirmed' : paidCents <= 0 ? 'not_paid' : !window.isOpen ? 'window_closed' : null;
    const alternatives = reason === null ? await this.alternativesFor({ tenant, row, guestAccountId: params.guestAccountId, today }) : [];
    return {
      code: row.code, canCancel: reason === null, reason, deadlineDays: rules.guestCancelMinDaysBeforeCheckIn, lastDay: window.lastDay, daysBefore: window.daysBefore,
      paidCents, suggestion, alternatives, block, hasOpenRequest: open !== undefined,
    };
  }

  // Other dates of the same package and length that the guest could take instead, free and not dearer than what was booked (the "Trocar data" flow then moves the reservation).
  private async alternativesFor(params: { readonly tenant: Tenant; readonly row: ReservationRow; readonly guestAccountId: string; readonly today: string }): Promise<CancellationAlternative[]> {
    const { row, tenant } = params;
    if (row.kind !== 'lodging' || row.checkOut === null || row.packageId === null) return [];
    const options = await this.dependencies.reschedule.describe({ tenant, guestAccountId: params.guestAccountId, reservationCode: row.code }).catch(() => undefined);
    if (!options?.state.isAllowed) return [];
    const nights = Math.round((Date.parse(row.checkOut) - Date.parse(row.checkIn)) / 86_400_000);
    const found: CancellationAlternative[] = [];
    let checks = 0;
    for (let offset = 1; offset <= ALTERNATIVES_SCAN_DAYS && found.length < ALTERNATIVES_WANTED && checks < ALTERNATIVES_MAX_CHECKS; offset += 1) {
      const checkIn = addDaysToIso({ isoDate: params.today, days: offset });
      const checkOut = addDaysToIso({ isoDate: checkIn, days: nights });
      if (checkIn === row.checkIn || options.occupiedRanges.some((range) => checkIn < range.to && checkOut > range.from)) continue;
      checks += 1;
      try {
        await this.dependencies.reschedule.validateNewSlot({ tenant, row, slot: { checkIn, checkOut, time: null } });
        const prepared = await preparePackageBooking({
          executor: this.dependencies.database, tenantId: row.tenantId, holidayCalendars: this.dependencies.holidayCalendars,
          input: { kind: 'lodging', packageId: row.packageId, guestName: row.guestName, guestPhone: row.guestPhone, guestEmail: row.guestEmail, checkIn, checkOut, guests: row.guests, notes: row.notes },
        });
        if (prepared.checkIn !== checkIn || prepared.checkOut !== checkOut) continue;
        if (row.estimatedPriceCents !== null && prepared.estimatedPriceCents !== null && prepared.estimatedPriceCents > row.estimatedPriceCents) continue;
        found.push({ checkIn, checkOut });
      } catch {
        // A date the package or the calendar refuses is simply not offered.
      }
    }
    return found;
  }

  async request(params: { readonly tenantId: string; readonly guestAccountId: string; readonly code: string; readonly reason: string | undefined; readonly ip: string | undefined }): Promise<CancellationRequestView> {
    const reason = params.reason?.trim() ?? '';
    if (reason.length > REASON_MAXIMUM) throw new ValidationError(`No máximo ${REASON_MAXIMUM} caracteres.`, { field: 'reason' });
    const options = await this.describe(params);
    if (options.hasOpenRequest) throw new CancellationAlreadyRequestedError();
    if (!options.canCancel) throw this.refusalFor(options);
    const row = await this.findOwn(params);
    const created = await this.dependencies.database.transaction(async (transaction) => {
      const [inserted] = await transaction.insert(cancellationRequests).values({
        tenantId: params.tenantId, reservationId: row.id, guestAccountId: params.guestAccountId, status: OPEN, daysBeforeCheckIn: options.daysBefore, paidCents: options.paidCents,
        suggestedPercent: options.suggestion.percent, suggestedRefundCents: options.suggestion.refundCents, guestReason: reason || null,
      }).returning();
      if (!inserted) throw new NotFoundError('Reserva');
      await recordAudit({
        executor: transaction, tenantId: params.tenantId, actorId: params.guestAccountId, actorKind: AUDIT_ACTOR.GUEST, ip: params.ip, action: AUDIT_ACTION.RESERVATION_CANCELLATION_REQUESTED,
        targetKind: 'reservation', targetId: row.id, metadata: { requestId: inserted.id, daysBefore: options.daysBefore, paidCents: options.paidCents, suggestedRefundCents: options.suggestion.refundCents, suggestedPercent: options.suggestion.percent },
      });
      return inserted;
    }).catch((error: unknown) => {
      if (typeof error === 'object' && error !== null && (error as { code?: string }).code === '23505') throw new CancellationAlreadyRequestedError();
      throw error;
    });
    await this.dependencies.notifyStaff({
      tenantId: params.tenantId, category: 'cancellation', title: 'Pedido de cancelamento com pagamento', link: PANEL_LINK.RESERVATION(row.code),
      message: `${row.code}: o hóspede pediu para cancelar. Pago ${formatCents(options.paidCents)}; pela regra, devolver ${formatCents(options.suggestion.refundCents)} (${options.suggestion.percent}%). Há dinheiro a devolver: decida o pedido.`,
      dedupeKey: `cancellation-request:${created.id}`,
    }).catch(() => undefined);
    this.dependencies.reservationsService.publish({ tenantId: params.tenantId, reservationId: row.id });
    return this.viewOf({ request: created, row });
  }

  private refusalFor(options: CancellationOptions): Error {
    if (options.reason === 'window_closed') return new CancellationWindowClosedError(`O prazo para cancelar por aqui terminou em ${formatIsoDateBr(options.lastDay)} (até ${options.deadlineDays} dias antes da entrada). Fale com a equipe.`);
    if (options.reason === 'not_paid') return new ValidationError('Esta reserva não tem pagamento recebido: fale com a equipe para cancelar.');
    return new ValidationError('Esta reserva não pode ser cancelada por aqui. Fale com a equipe.');
  }

  private viewOf(params: { readonly request: typeof cancellationRequests.$inferSelect; readonly row: Pick<ReservationRow, 'code' | 'guestName' | 'packageName' | 'checkIn' | 'checkOut'> }): CancellationRequestView {
    const { request, row } = params;
    return {
      id: request.id, status: request.status, reservationId: request.reservationId, guestAccountId: request.guestAccountId, reservationCode: row.code, guestName: row.guestName, packageName: row.packageName, checkIn: row.checkIn, checkOut: row.checkOut,
      daysBeforeCheckIn: request.daysBeforeCheckIn, paidCents: request.paidCents, suggestedPercent: request.suggestedPercent, suggestedRefundCents: request.suggestedRefundCents,
      approvedRefundCents: request.approvedRefundCents, guestReason: request.guestReason, decisionNote: request.decisionNote, createdAt: request.createdAt.toISOString(), decidedAt: request.decidedAt?.toISOString() ?? null,
    };
  }

  async list(params: { readonly tenantId: string; readonly status?: string | undefined }): Promise<CancellationRequestView[]> {
    const rows = await this.dependencies.database.select({ request: cancellationRequests, row: reservations }).from(cancellationRequests)
      .innerJoin(reservations, eq(reservations.id, cancellationRequests.reservationId))
      .where(and(eq(cancellationRequests.tenantId, params.tenantId), ...(params.status ? [eq(cancellationRequests.status, params.status)] : [])))
      .orderBy(desc(cancellationRequests.createdAt)).limit(200);
    return rows.map(({ request, row }) => this.viewOf({ request, row }));
  }

  // The most recent request of the reservation (any state), so the guest sees "aguardando a equipe" or the answer.
  async latestOf(params: { readonly tenantId: string; readonly guestAccountId: string; readonly code: string }): Promise<CancellationRequestView | null> {
    const row = await this.findOwn(params);
    const [request] = await this.dependencies.database.select().from(cancellationRequests).where(eq(cancellationRequests.reservationId, row.id)).orderBy(desc(cancellationRequests.createdAt)).limit(1);
    return request ? this.viewOf({ request, row }) : null;
  }

  // `approvedRefundCents` defaults to the suggestion; another amount needs a note. Approving cancels the reservation (dates freed, timers and coupon taken back by the status change) and
  // proposes the refund on the paid charges; each step is repeatable, so a failure halfway is finished by deciding again.
  async decide(params: {
    readonly actor: StaffActor; readonly requestId: string; readonly decision: 'approve' | 'decline'; readonly approvedRefundCents?: number | undefined; readonly note: string;
  }): Promise<CancellationRequestView> {
    const { actor } = params;
    const [found] = await this.dependencies.database.select({ request: cancellationRequests, row: reservations }).from(cancellationRequests)
      .innerJoin(reservations, eq(reservations.id, cancellationRequests.reservationId))
      .where(and(eq(cancellationRequests.id, params.requestId), eq(cancellationRequests.tenantId, actor.tenantId))).limit(1);
    if (!found) throw new NotFoundError('Pedido de cancelamento');
    const { request, row } = found;
    if (request.status !== OPEN && request.status !== (params.decision === 'approve' ? 'approved' : 'declined')) throw new ValidationError('Este pedido já foi respondido.');
    const note = params.note.trim();
    if (params.decision === 'decline' && note.length < 3) throw new ValidationError('Explique o motivo da recusa para o hóspede.', { field: 'note' });
    const refundCents = params.decision === 'approve' ? params.approvedRefundCents ?? request.suggestedRefundCents : 0;
    if (refundCents < 0 || refundCents > request.paidCents) throw new ValidationError('O valor a devolver não pode passar do que foi pago.', { field: 'approvedRefundCents' });
    if (params.decision === 'approve' && refundCents !== request.suggestedRefundCents && note.length < 10) throw new ValidationError('Valor diferente do sugerido: explique o motivo (pelo menos 10 caracteres).', { field: 'note' });
    if (params.decision === 'approve') {
      // The amount is recorded first: the cancellation e-mail (sent when the status changes) reads it to tell the guest how much goes back.
      await this.dependencies.database.update(cancellationRequests).set({ approvedRefundCents: refundCents, decisionNote: note || null }).where(eq(cancellationRequests.id, request.id));
      if (row.status === 'confirmed') await this.dependencies.reservationsService.setStatus({ tenantId: actor.tenantId, actorId: actor.actorId, ip: actor.ip, reservationId: row.id, status: 'cancelled', note: 'Cancelamento pedido pelo hóspede' });
      let remaining = refundCents;
      for (const charge of await this.paidStayCharges({ tenantId: actor.tenantId, reservationId: row.id })) {
        if (remaining <= 0) break;
        const part = Math.min(remaining, charge.amountCents - charge.refundedCents);
        await this.dependencies.staffRefunds.propose({ actor, chargeId: charge.id, amountCents: part, reason: note || 'Cancelamento pedido pelo hóspede, pela regra da empresa', idempotencyKey: `cancel-request:${request.id}:${charge.id}` });
        remaining -= part;
      }
    }
    const [updated] = await this.dependencies.database.update(cancellationRequests).set({
      status: params.decision === 'approve' ? 'approved' : 'declined', approvedRefundCents: params.decision === 'approve' ? refundCents : null, decisionNote: note || null, decidedBy: actor.actorId, decidedAt: request.decidedAt ?? new Date(),
    }).where(eq(cancellationRequests.id, request.id)).returning();
    await recordAudit({
      executor: this.dependencies.database, tenantId: actor.tenantId, actorId: actor.actorId, ip: actor.ip, action: AUDIT_ACTION.RESERVATION_CANCELLATION_DECIDED, targetKind: 'reservation', targetId: row.id,
      metadata: { requestId: request.id, decision: params.decision, refundCents, suggestedRefundCents: request.suggestedRefundCents },
    });
    this.dependencies.reservationsService.publish({ tenantId: actor.tenantId, reservationId: row.id });
    return this.viewOf({ request: updated ?? request, row });
  }

  async releaseBlock(params: { readonly actor: StaffActor; readonly guestAccountId: string }): Promise<void> {
    const tenant = await this.dependencies.tenantsService.findById(params.actor.tenantId);
    const [account] = await this.dependencies.database.select({ id: guestAccounts.id }).from(guestAccounts).where(and(eq(guestAccounts.id, params.guestAccountId), eq(guestAccounts.tenantId, params.actor.tenantId))).limit(1);
    if (!account) throw new NotFoundError('Conta do hóspede');
    await releaseCancelBlock({ executor: this.dependencies.database, tenantId: params.actor.tenantId, guestAccountId: params.guestAccountId, today: this.today(tenant), timezone: tenant.timezone });
    await recordAudit({ executor: this.dependencies.database, tenantId: params.actor.tenantId, actorId: params.actor.actorId, ip: params.actor.ip, action: AUDIT_ACTION.GUEST_CANCEL_BLOCK_RELEASED, targetKind: 'guest_account', targetId: params.guestAccountId, metadata: {} });
  }
}

function formatCents(cents: number): string {
  return `R$ ${(cents / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
