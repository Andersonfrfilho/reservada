// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { PermanentJobError, type JobHandler } from '@adatechnology/job-queue-contracts';
import { PAYMENT_ERROR_CODE, PaymentError } from '@adatechnology/payment-contracts';
import { CHARGE_ERROR_CODE, ChargeError } from '@adatechnology/payment-module';

import { NotFoundError } from '@/shared/errors/AppError';
import { createLogger } from '@/shared/logging/logger';

import { buildChargeJobError, CHARGE_FAILURE_REASON } from './chargeFailureReason';
import { CHARGE_CREATION_OUTCOME, type ChargeCreationOutcome } from './reservationCharge.constant';
import type { ReservationChargeService } from './reservationCharge.service';

const logger = createLogger('create-charge-job');
// The provider could not answer, or may have answered without us hearing: asking again is safe (the charge key and the provider's own lookup keep it to one charge).
const RETRYABLE_CODES: ReadonlySet<string> = new Set([PAYMENT_ERROR_CODE.PROVIDER_UNAVAILABLE, PAYMENT_ERROR_CODE.OUTCOME_UNKNOWN, CHARGE_ERROR_CODE.LOCK_TIMEOUT]);

// Whatever the provider or the module refuse for good (a rejected key, an invalid payer, a boleto without document) ends the job `failed`, which alerts the team; the rest retries with backoff.
export function classifyChargeJobError(error: unknown): unknown {
  if (error instanceof NotFoundError) return new PermanentJobError('reservation not found');
  if ((error instanceof PaymentError || error instanceof ChargeError) && !RETRYABLE_CODES.has(error.code)) return new PermanentJobError(buildChargeJobError({ verb: 'refused', code: error.code }));
  // The queue stores the message of what we throw: only the error's name and code go in, never the provider's text.
  const code = (error as { readonly code?: unknown } | null)?.code;
  return new Error(buildChargeJobError({ verb: 'retry', code: typeof code === 'string' ? code : 'UNKNOWN' }));
}

// The `create_charge` timer: the durable path of the charge of a hold. It re-reads the reservation and does nothing once the hold is closed.
export function createCreateChargeHandler(params: { readonly charges: Pick<ReservationChargeService, 'ensureCharge'> }): JobHandler {
  return async ({ job }) => {
    const tenantId = job.ownerRef;
    if (!tenantId) throw new PermanentJobError('create_charge job without an owner');
    const outcome = await ensure({ charges: params.charges, tenantId, reservationId: job.reference.id });
    logger.info('create_charge handled', { reservationId: job.reference.id, outcome });
    // The hold is still waiting for payment (the service closed every other case), yet the company can no longer charge: a silent `done` would leave the guest with nothing to pay.
    if (outcome === CHARGE_CREATION_OUTCOME.DISABLED) throw new PermanentJobError(buildChargeJobError({ verb: 'unavailable', code: CHARGE_FAILURE_REASON.CONNECTION_UNAVAILABLE }));
  };
}

// The `create_security_deposit_charge` timer: the durable path of the deposit's charge once its term is accepted. A closed reservation or a term not accepted ends it quietly.
export function createSecurityDepositChargeHandler(params: { readonly charges: Pick<ReservationChargeService, 'ensureSecurityDepositCharge'> }): JobHandler {
  return async ({ job }) => {
    const tenantId = job.ownerRef;
    if (!tenantId) throw new PermanentJobError('create_security_deposit_charge job without an owner');
    let outcome: ChargeCreationOutcome;
    try {
      outcome = await params.charges.ensureSecurityDepositCharge({ tenantId, reservationId: job.reference.id });
    } catch (error) {
      throw classifyChargeJobError(error);
    }
    logger.info('create_security_deposit_charge handled', { reservationId: job.reference.id, outcome });
    if (outcome === CHARGE_CREATION_OUTCOME.DISABLED) throw new PermanentJobError(buildChargeJobError({ verb: 'unavailable', code: CHARGE_FAILURE_REASON.CONNECTION_UNAVAILABLE }));
  };
}

async function ensure(params: { readonly charges: Pick<ReservationChargeService, 'ensureCharge'>; readonly tenantId: string; readonly reservationId: string }): Promise<ChargeCreationOutcome> {
  try {
    return await params.charges.ensureCharge({ tenantId: params.tenantId, reservationId: params.reservationId });
  } catch (error) {
    throw classifyChargeJobError(error);
  }
}
