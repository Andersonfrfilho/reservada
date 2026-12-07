// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { CHARGE_STATUS, type ChargeWithRefundsDto } from '@adatechnology/payment-contracts';
import {
  ChargeNotFoundError, RefundConflictError as ModuleRefundConflictError, RefundInvalidError, RefundNotFoundError, RefundSameActorError, toChargeWithRefundsDto, type ChargeModule,
} from '@adatechnology/payment-module';

import type { Database } from '@/infra/database/connection';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import { ForbiddenError, NotFoundError, RefundConflictError, RefundInvalidAmountError, ValidationError } from '@/shared/errors/AppError';

import { RESERVATION_CHARGE_PURPOSE, RESERVATION_CHARGE_REFERENCE_PREFIX } from './reservationCharge.constant';

// Keeping part or all of a security deposit is a decision the guest may contest: it always says why, in more than a word (T3.5).
export const RETENTION_REASON_MINIMUM_LENGTH = 10;
const RETENTION_REASON_MESSAGE = 'Explique por escrito o motivo da retenção da caução (pelo menos 10 caracteres)';

type StaffActor = { readonly tenantId: string; readonly actorId: string; readonly ip: string };
type RefundStep = 'proposed' | 'approved' | 'sent' | 'retried' | 'reconciled' | 'retained';
type Dependencies = {
  readonly database: Database;
  readonly charges: Pick<ChargeModule['useCases'], 'getCharge' | 'listRefunds' | 'proposeRefund' | 'approveRefund' | 'sendRefund' | 'retryRefund' | 'reconcileRefund'>;
};

// The module's refusals in the panel's words: approving one's own proposal is a 403, an amount over what is left a 400, a refund that moved meanwhile a 409.
function toDomainError(error: unknown): unknown {
  if (error instanceof ChargeNotFoundError) return new NotFoundError('Cobrança');
  if (error instanceof RefundNotFoundError) return new NotFoundError('Estorno');
  if (error instanceof RefundSameActorError) return new ForbiddenError('Quem propôs o estorno não pode aprová-lo: peça a outra pessoa autorizada.');
  if (error instanceof RefundInvalidError) return new RefundInvalidAmountError();
  if (error instanceof ModuleRefundConflictError) return new RefundConflictError();
  return error;
}

// A refund goes in four steps, each by a person and each in the reservation history: someone proposes (amount and reason), another authorized person approves, it is sent to
// the provider, and a send that did not conclude is retried or reconciled. The module keeps the amounts and refuses the same person proposing and approving.
export class StaffRefundsService {
  constructor(private readonly dependencies: Dependencies) {}

  async propose(params: { readonly actor: StaffActor; readonly chargeId: string; readonly amountCents: number; readonly reason: string; readonly idempotencyKey: string }): Promise<ChargeWithRefundsDto> {
    const { actor } = params;
    const retainedCents = await this.retainedCentsOf({ actor, chargeId: params.chargeId, refundCents: params.amountCents });
    if (retainedCents > 0 && params.reason.trim().length < RETENTION_REASON_MINIMUM_LENGTH) throw new ValidationError(RETENTION_REASON_MESSAGE, { field: 'reason' });
    return this.run({ actor, chargeId: params.chargeId, step: 'proposed', work: () => this.dependencies.charges.proposeRefund({
      chargeId: params.chargeId, tenantKey: actor.tenantId, amountCents: params.amountCents, reason: params.reason, proposedBy: actor.actorId, idempotencyKey: params.idempotencyKey,
    }), metadata: { amountCents: params.amountCents, ...(retainedCents > 0 ? { retainedCents } : {}) } });
  }

  // The whole security deposit that is left is kept (nothing goes back to the guest): recorded in the reservation history with the reason, by the owner.
  async retain(params: { readonly actor: StaffActor; readonly chargeId: string; readonly reason: string }): Promise<ChargeWithRefundsDto> {
    const { actor } = params;
    if (params.reason.trim().length < RETENTION_REASON_MINIMUM_LENGTH) throw new ValidationError(RETENTION_REASON_MESSAGE, { field: 'reason' });
    const charge = await this.dependencies.charges.getCharge({ id: params.chargeId, tenantKey: actor.tenantId }).catch((error: unknown) => { throw toDomainError(error); });
    if (charge.purpose !== RESERVATION_CHARGE_PURPOSE.SECURITY_DEPOSIT || charge.status !== CHARGE_STATUS.APPROVED) throw new ValidationError('Só a caução já paga pode ser retida');
    const retainedCents = charge.amountCents - charge.refundedCents;
    return this.run({ actor, chargeId: params.chargeId, step: 'retained', work: async () => undefined, metadata: { retainedCents, reason: params.reason.trim() } });
  }

  // What stays with the company when a security deposit is refunded by `refundCents`; zero for any other charge.
  private async retainedCentsOf(params: { readonly actor: StaffActor; readonly chargeId: string; readonly refundCents: number }): Promise<number> {
    const charge = await this.dependencies.charges.getCharge({ id: params.chargeId, tenantKey: params.actor.tenantId }).catch((error: unknown) => { throw toDomainError(error); });
    if (charge.purpose !== RESERVATION_CHARGE_PURPOSE.SECURITY_DEPOSIT) return 0;
    return Math.max(0, charge.amountCents - charge.refundedCents - params.refundCents);
  }

  async approve(params: { readonly actor: StaffActor; readonly chargeId: string; readonly refundId: string }): Promise<ChargeWithRefundsDto> {
    const { actor } = params;
    return this.run({ actor, chargeId: params.chargeId, step: 'approved', work: async () => {
      await this.assertRefundOfCharge({ actor, chargeId: params.chargeId, refundId: params.refundId });
      return this.dependencies.charges.approveRefund({ refundId: params.refundId, approvedBy: actor.actorId, tenantKey: actor.tenantId });
    } });
  }

  async send(params: { readonly actor: StaffActor; readonly chargeId: string; readonly refundId: string; readonly step: 'sent' | 'retried' | 'reconciled' }): Promise<ChargeWithRefundsDto> {
    const { actor, refundId } = params;
    const useCase = { sent: this.dependencies.charges.sendRefund, retried: this.dependencies.charges.retryRefund, reconciled: this.dependencies.charges.reconcileRefund }[params.step];
    return this.run({ actor, chargeId: params.chargeId, step: params.step, work: async () => {
      await this.assertRefundOfCharge({ actor, chargeId: params.chargeId, refundId });
      return useCase({ refundId, tenantKey: actor.tenantId });
    } });
  }

  // The refund in the address must be one of this charge's (the module scopes it to the company; this keeps the history on the right reservation).
  private async assertRefundOfCharge(params: { readonly actor: StaffActor; readonly chargeId: string; readonly refundId: string }): Promise<void> {
    const refunds = await this.dependencies.charges.listRefunds({ chargeId: params.chargeId, tenantKey: params.actor.tenantId });
    if (!refunds.some((refund) => refund.id === params.refundId)) throw new NotFoundError('Estorno');
  }

  private async run(params: { readonly actor: StaffActor; readonly chargeId: string; readonly step: RefundStep; readonly work: () => Promise<unknown>; readonly metadata?: Record<string, unknown> }): Promise<ChargeWithRefundsDto> {
    const { actor } = params;
    try {
      const charge = await this.dependencies.charges.getCharge({ id: params.chargeId, tenantKey: actor.tenantId });
      await params.work();
      const after = await this.dependencies.charges.getCharge({ id: charge.id, tenantKey: actor.tenantId });
      const reservationId = after.reference.startsWith(RESERVATION_CHARGE_REFERENCE_PREFIX) ? after.reference.slice(RESERVATION_CHARGE_REFERENCE_PREFIX.length) : undefined;
      await recordAudit({
        executor: this.dependencies.database, tenantId: actor.tenantId, actorId: actor.actorId, ip: actor.ip, action: AUDIT_ACTION.RESERVATION_REFUND_STEP,
        targetKind: reservationId ? 'reservation' : 'charge', targetId: reservationId ?? after.id, metadata: { origin: 'panel', chargeId: after.id, step: params.step, ...params.metadata },
      });
      return toChargeWithRefundsDto(after, await this.dependencies.charges.listRefunds({ chargeId: after.id, tenantKey: actor.tenantId }));
    } catch (error) {
      throw toDomainError(error);
    }
  }
}
