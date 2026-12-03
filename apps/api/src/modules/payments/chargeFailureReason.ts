// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { PAYMENT_ERROR_CODE } from '@adatechnology/payment-contracts';
import { CHARGE_ERROR_CODE } from '@adatechnology/payment-module';

// The reasons the team can read about a charge that was not made: stable codes only, never the provider's own text (it can echo the guest's data).
export const CHARGE_FAILURE_REASON = { CONNECTION_UNAVAILABLE: 'PAYMENT_CONNECTION_UNAVAILABLE', CREATION_FAILED: 'CHARGE_CREATION_FAILED' } as const;

const KNOWN_REASONS: ReadonlySet<string> = new Set([...Object.values(PAYMENT_ERROR_CODE), ...Object.values(CHARGE_ERROR_CODE), ...Object.values(CHARGE_FAILURE_REASON)]);
const REASON_AT_END = /: ([A-Z][A-Z0-9_]+)$/;

// What the job keeps as `lastError`: a verb and a stable code, nothing else.
export const buildChargeJobError = (params: { readonly verb: 'refused' | 'unavailable' | 'retry'; readonly code: string }): string => `charge ${params.verb}: ${params.code}`;

export function chargeFailureReasonOf(lastError: string | undefined): string {
  const code = REASON_AT_END.exec(lastError ?? '')?.[1];
  return code !== undefined && KNOWN_REASONS.has(code) ? code : CHARGE_FAILURE_REASON.CREATION_FAILED;
}
