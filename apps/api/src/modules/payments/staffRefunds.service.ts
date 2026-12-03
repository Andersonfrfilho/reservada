// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ChargeWithRefundsDto } from '@adatechnology/payment-contracts';
import {
  ChargeNotFoundError, RefundConflictError as ModuleRefundConflictError, RefundInvalidError, RefundNotFoundError, RefundSameActorError, toChargeWithRefundsDto, type ChargeModule,
} from '@adatechnology/payment-module';

import type { Database } from '@/infra/database/connection';
import { AUDIT_ACTION, recordAudit } from '@/modules/staff/shared/audit';
import { ForbiddenError, NotFoundError, RefundConflictError, RefundInvalidAmountError } from '@/shared/errors/AppError';

import { RESERVATION_CHARGE_REFERENCE_PREFIX } from './reservationCharge.constant';

type StaffActor = { readonly tenantId: string; readonly actorId: string; readonly ip: string };
type RefundStep = 'proposed' | 'approved' | 'sent' | 'retried' | 'reconciled';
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
    return this.run({ actor, chargeId: params.chargeId, step: 'proposed', work: () => this.dependencies.charges.proposeRefund({
      chargeId: params.chargeId, tenantKey: actor.tenantId, amountCents: params.amountCents, reason: params.reason, proposedBy: actor.actorId, idempotencyKey: params.idempotencyKey,
    }), metadata: { amountCents: params.amountCents } });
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
