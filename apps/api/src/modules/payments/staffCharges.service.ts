// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { CHARGE_STATUS } from '@adatechnology/payment-contracts';
import type { ChargeDto, ChargeWithRefundsDto } from '@adatechnology/payment-contracts';
import { ChargeInvalidStateError, ChargeNotFoundError, toChargeDto, toChargeWithRefundsDto, type ChargeModule } from '@adatechnology/payment-module';
import { charges } from '@adatechnology/payment-module/schema';
import { and, asc, count, desc, eq, ilike, inArray, or, type SQL } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import { ChargeNotCancellableError, NotFoundError, ValidationError } from '@/shared/errors/AppError';
import { escapeLike } from '@/shared/text/escapeLike';

import { toStoredChargeFromRow } from './chargeRow.mapper';
import { RESERVATION_CHARGE_REFERENCE_PREFIX } from './reservationCharge.constant';

export const CHARGE_SORT_COLUMN = { createdAt: charges.createdAt, amountCents: charges.amountCents, dueAt: charges.dueAt, status: charges.status } as const;
export type ChargeSortKey = keyof typeof CHARGE_SORT_COLUMN;

export type ListStaffChargesParams = {
  readonly tenantId: string;
  readonly page: number;
  readonly pageSize: number;
  readonly reference?: string | undefined;
  readonly statuses?: readonly string[] | undefined;
  readonly kinds?: readonly string[] | undefined;
  readonly search?: string | undefined;
  readonly ids?: readonly string[] | undefined;
  readonly sort: ChargeSortKey;
  readonly order: 'asc' | 'desc';
};
export type StaffChargePage = { readonly data: readonly ChargeDto[]; readonly pagination: { readonly total: number; readonly page: number; readonly pageSize: number; readonly totalPages: number } };

// The module keeps a cancelled charge as `failed` with this reason; the history says "cancelled", not "declined".
const CANCELLED_REASON = 'cancelled';
type StaffActor = { readonly tenantId: string; readonly actorId: string; readonly ip: string };
type StoredChargeOf = Awaited<ReturnType<ChargeModule['useCases']['getCharge']>>;
// Sends the guest the e-mail with what is still to pay and the button to the guest area (the charge itself is not touched).
export type SendPaymentPending = (params: { readonly tenantId: string; readonly reservationId: string; readonly charge: StoredChargeOf; readonly dedupeSuffix: string }) => Promise<void>;
type Dependencies = {
  readonly database: Database;
  readonly charges: Pick<ChargeModule['useCases'], 'getCharge' | 'listRefunds' | 'cancelCharge'>;
  readonly sendPaymentPending?: SendPaymentPending | undefined;
  readonly now?: (() => Date) | undefined;
};

function filtersOf(params: ListStaffChargesParams): SQL[] {
  const filters: SQL[] = [eq(charges.tenantKey, params.tenantId)];
  if (params.reference) filters.push(eq(charges.reference, params.reference));
  if (params.statuses?.length) filters.push(inArray(charges.status, [...params.statuses]));
  if (params.kinds?.length) filters.push(inArray(charges.kind, [...params.kinds]));
  if (params.ids?.length) filters.push(inArray(charges.id, [...params.ids]));
  const search = params.search?.trim();
  const bySearch = search ? or(ilike(charges.payerName, `%${escapeLike(search)}%`), ilike(charges.reference, `%${escapeLike(search)}%`)) : undefined;
  if (bySearch) filters.push(bySearch);
  return filters;
}

// The team's view of the company's charges: always scoped to the token's company, read by page, never the provider's raw texts.
export class StaffChargesService {
  constructor(private readonly dependencies: Dependencies) {}

  async list(params: ListStaffChargesParams): Promise<StaffChargePage> {
    const where = and(...filtersOf(params));
    const orderBy = params.order === 'asc' ? asc(CHARGE_SORT_COLUMN[params.sort]) : desc(CHARGE_SORT_COLUMN[params.sort]);
    const [rows, totals] = await Promise.all([
      this.dependencies.database.select().from(charges).where(where).orderBy(orderBy, desc(charges.id)).limit(params.pageSize).offset((params.page - 1) * params.pageSize),
      this.dependencies.database.select({ total: count() }).from(charges).where(where),
    ]);
    const total = totals[0]?.total ?? 0;
    const pagination = { total, page: params.page, pageSize: params.pageSize, totalPages: Math.max(1, Math.ceil(total / params.pageSize)) };
    return { data: rows.map((row) => toChargeDto(toStoredChargeFromRow(row))), pagination };
  }

  async detail(params: { readonly tenantId: string; readonly chargeId: string }): Promise<ChargeWithRefundsDto> {
    const charge = await this.findCharge(params);
    return toChargeWithRefundsDto(charge, await this.dependencies.charges.listRefunds({ chargeId: charge.id, tenantKey: params.tenantId }));
  }

  // An open charge only (pending or authorized); the reservation keeps its status and its history tells who cancelled what.
  async cancel(params: { readonly actor: StaffActor; readonly chargeId: string }): Promise<ChargeWithRefundsDto> {
    const { actor } = params;
    const before = await this.findCharge({ tenantId: actor.tenantId, chargeId: params.chargeId });
    if (before.status !== CHARGE_STATUS.PENDING && before.status !== CHARGE_STATUS.AUTHORIZED) throw new ChargeNotCancellableError();
    const after = await this.dependencies.charges.cancelCharge({ chargeId: before.id, tenantKey: actor.tenantId }).catch((error: unknown) => {
      if (error instanceof ChargeInvalidStateError) throw new ChargeNotCancellableError();
      throw error;
    });
    const reservationId = before.reference.startsWith(RESERVATION_CHARGE_REFERENCE_PREFIX) ? before.reference.slice(RESERVATION_CHARGE_REFERENCE_PREFIX.length) : undefined;
    await recordAudit({
      executor: this.dependencies.database, tenantId: actor.tenantId, actorId: actor.actorId, ip: actor.ip, action: AUDIT_ACTION.RESERVATION_CHARGE_CANCELLED,
      targetKind: reservationId ? 'reservation' : 'charge', targetId: reservationId ?? before.id,
      metadata: { origin: 'panel', chargeId: before.id, amountCents: before.amountCents, changes: [{ field: 'payment', from: before.status, to: after.statusReason === CANCELLED_REASON ? CANCELLED_REASON : after.status }] },
    });
    return toChargeWithRefundsDto(after, await this.dependencies.charges.listRefunds({ chargeId: after.id, tenantKey: actor.tenantId }));
  }

  // "Reenviar" (the SDK's resend): an open charge of a reservation goes to the guest again by e-mail, with the button to pay in the guest area. Each resend is a new e-mail, in the history.
  async resend(params: { readonly actor: StaffActor; readonly chargeId: string }): Promise<void> {
    const { actor } = params;
    const charge = await this.findCharge({ tenantId: actor.tenantId, chargeId: params.chargeId });
    if (charge.status !== CHARGE_STATUS.PENDING) throw new ValidationError('Só uma cobrança em aberto pode ser reenviada');
    const reservationId = charge.reference.startsWith(RESERVATION_CHARGE_REFERENCE_PREFIX) ? charge.reference.slice(RESERVATION_CHARGE_REFERENCE_PREFIX.length) : undefined;
    if (!reservationId || !this.dependencies.sendPaymentPending) throw new ValidationError('Esta cobrança não é de uma reserva');
    const sentAt = (this.dependencies.now?.() ?? new Date()).getTime();
    await this.dependencies.sendPaymentPending({ tenantId: actor.tenantId, reservationId, charge, dedupeSuffix: `payment-pending:${charge.id}:${sentAt}` });
    await recordAudit({
      executor: this.dependencies.database, tenantId: actor.tenantId, actorId: actor.actorId, ip: actor.ip, action: AUDIT_ACTION.RESERVATION_CHARGE_RESENT,
      targetKind: 'reservation', targetId: reservationId, metadata: { origin: 'panel', chargeId: charge.id },
    });
  }

  private async findCharge(params: { readonly tenantId: string; readonly chargeId: string }): Promise<StoredChargeOf> {
    try {
      return await this.dependencies.charges.getCharge({ id: params.chargeId, tenantKey: params.tenantId });
    } catch (error) {
      if (error instanceof ChargeNotFoundError) throw new NotFoundError('Cobrança');
      throw error;
    }
  }
}
