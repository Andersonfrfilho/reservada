// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { PermanentJobError, type JobHandler } from '@adatechnology/job-queue-contracts';
import { PAYMENT_ERROR_CODE, PaymentError } from '@adatechnology/payment-contracts';
import { CHARGE_ERROR_CODE, ChargeError } from '@adatechnology/payment-module';

import { NotFoundError } from '@/shared/errors/AppError';
import { createLogger } from '@/shared/logging/logger';

import type { ReservationChargeService } from './reservationCharge.service';

const logger = createLogger('create-charge-job');
// The provider could not answer, or may have answered without us hearing: asking again is safe (the charge key and the provider's own lookup keep it to one charge).
const RETRYABLE_CODES: ReadonlySet<string> = new Set([PAYMENT_ERROR_CODE.PROVIDER_UNAVAILABLE, PAYMENT_ERROR_CODE.OUTCOME_UNKNOWN, CHARGE_ERROR_CODE.LOCK_TIMEOUT]);

// Whatever the provider or the module refuse for good (a rejected key, an invalid payer, a boleto without document) ends the job `failed`, which alerts the team; the rest retries with backoff.
function classify(error: unknown): unknown {
  if (error instanceof NotFoundError) return new PermanentJobError('reservation not found');
  if ((error instanceof PaymentError || error instanceof ChargeError) && !RETRYABLE_CODES.has(error.code)) return new PermanentJobError(`charge refused: ${error.code}`);
  return error;
}

// The `create_charge` timer: the durable path of the charge of a hold. It re-reads the reservation and does nothing once the hold is closed.
export function createCreateChargeHandler(params: { readonly charges: Pick<ReservationChargeService, 'ensureCharge'> }): JobHandler {
  return async ({ job }) => {
    const tenantId = job.ownerRef;
    if (!tenantId) throw new PermanentJobError('create_charge job without an owner');
    try {
      const outcome = await params.charges.ensureCharge({ tenantId, reservationId: job.reference.id });
      logger.info('create_charge handled', { reservationId: job.reference.id, outcome });
    } catch (error) {
      throw classify(error);
    }
  };
}
