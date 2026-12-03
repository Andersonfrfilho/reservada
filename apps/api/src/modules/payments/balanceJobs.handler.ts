// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { PermanentJobError, type JobHandler } from '@adatechnology/job-queue-contracts';

import { createLogger } from '@/shared/logging/logger';

import { classifyChargeJobError } from './createChargeJob.handler';
import type { BalanceOutcome, ReservationBalanceService } from './reservationBalance.service';

const logger = createLogger('balance-jobs');

type BalanceStep = (params: { readonly tenantId: string; readonly reservationId: string }) => Promise<BalanceOutcome>;

// The same error policy as the deposit's charge: a refusal for good ends the job (and alerts the team), the rest retries with backoff.
function createBalanceHandler(params: { readonly kind: string; readonly step: BalanceStep }): JobHandler {
  return async ({ job }) => {
    const tenantId = job.ownerRef;
    if (!tenantId) throw new PermanentJobError(`${params.kind} job without an owner`);
    try {
      const outcome = await params.step({ tenantId, reservationId: job.reference.id });
      logger.info(`${params.kind} handled`, { reservationId: job.reference.id, outcome });
    } catch (error) {
      throw classifyChargeJobError(error);
    }
  };
}

export function createRemindBalanceHandler(params: { readonly balance: Pick<ReservationBalanceService, 'remind'> }): JobHandler {
  return createBalanceHandler({ kind: 'remind_balance', step: (target) => params.balance.remind(target) });
}

export function createChargeBalanceHandler(params: { readonly balance: Pick<ReservationBalanceService, 'checkOverdue'> }): JobHandler {
  return createBalanceHandler({ kind: 'charge_balance', step: (target) => params.balance.checkOverdue(target) });
}
