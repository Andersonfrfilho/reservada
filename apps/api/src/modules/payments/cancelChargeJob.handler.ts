// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { PermanentJobError, type JobHandler } from '@adatechnology/job-queue-contracts';

import { NotFoundError } from '@/shared/errors/AppError';
import { createLogger } from '@/shared/logging/logger';

import { classifyChargeJobError } from './createChargeJob.handler';
import type { ReservationChargeService } from './reservationCharge.service';

const logger = createLogger('cancel-charge-job');

// The `cancel_charge` job: born when the reservation closes, it takes the charge the guest could still pay off the provider. It re-reads the reservation and does nothing if it was reopened.
export function createCancelChargeHandler(params: { readonly charges: Pick<ReservationChargeService, 'cancelOpenCharges'> }): JobHandler {
  return async ({ job }) => {
    const tenantId = job.ownerRef;
    if (!tenantId) throw new PermanentJobError('cancel_charge job without an owner');
    try {
      const cancelled = await params.charges.cancelOpenCharges({ tenantId, reservationId: job.reference.id });
      logger.info('cancel_charge handled', { reservationId: job.reference.id, cancelled });
    } catch (error) {
      if (error instanceof NotFoundError) throw new PermanentJobError('reservation not found');
      throw classifyChargeJobError(error);
    }
  };
}
