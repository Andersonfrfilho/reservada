// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { JobRecord } from '@adatechnology/job-queue-contracts';
import { CHARGE_STATUS } from '@adatechnology/payment-contracts';
import type { StoredCharge } from '@adatechnology/payment-module';

import { HOLD_STATUS } from '@/modules/reservations/holdGuards';
import type { ReservationRow } from '@/modules/reservations/reservation.types';

import { RESERVATION_CHARGE_PURPOSE, RESERVATION_PAYMENT_STATE, type ReservationPaymentState } from './reservationCharge.constant';
import type { GuestChargeView, GuestPaymentView } from './reservationCharge.types';

// The pure reading of a hold's money: its charges and its creation job become the state the guest and the team see.
export const OPEN_JOB_STATUSES: ReadonlySet<string> = new Set(['pending', 'running']);

export type PaymentSnapshot = { readonly state: ReservationPaymentState; readonly charges: readonly StoredCharge[]; readonly creationJob: JobRecord | undefined };

function isReversedCharge(charge: StoredCharge): boolean {
  return charge.status === CHARGE_STATUS.REFUNDED || charge.status === CHARGE_STATUS.CHARGEBACK;
}

export function stateOf(params: { readonly row: ReservationRow; readonly charges: readonly StoredCharge[]; readonly creationJob: JobRecord | undefined }): ReservationPaymentState {
  const { row, charges, creationJob } = params;
  const hasOpenBalance = charges.some((charge) => charge.purpose === RESERVATION_CHARGE_PURPOSE.BALANCE && charge.status === CHARGE_STATUS.PENDING);
  if (row.status === 'confirmed' && hasOpenBalance) return RESERVATION_PAYMENT_STATE.BALANCE_DUE;
  if (charges.some((charge) => charge.status === CHARGE_STATUS.APPROVED)) return row.status === HOLD_STATUS.PAYMENT_CONFIRMING ? RESERVATION_PAYMENT_STATE.CLEARING : RESERVATION_PAYMENT_STATE.PAID;
  if (row.status === HOLD_STATUS.PAYMENT_CONFIRMING && charges.some(isReversedCharge)) return RESERVATION_PAYMENT_STATE.REFUNDED;
  if (row.status !== HOLD_STATUS.AWAITING_PAYMENT) return RESERVATION_PAYMENT_STATE.NONE;
  if (charges.some((charge) => charge.status === CHARGE_STATUS.PENDING)) return RESERVATION_PAYMENT_STATE.READY;
  if (creationJob && OPEN_JOB_STATUSES.has(creationJob.status)) return RESERVATION_PAYMENT_STATE.CHARGE_PENDING;
  if (creationJob?.status === 'failed') return RESERVATION_PAYMENT_STATE.CHARGE_FAILED;
  return RESERVATION_PAYMENT_STATE.NONE;
}

export function toGuestView(snapshot: PaymentSnapshot): GuestPaymentView {
  const payable = snapshot.charges.filter((charge) => charge.status === CHARGE_STATUS.PENDING || charge.status === CHARGE_STATUS.APPROVED);
  return { state: snapshot.state, charges: payable.map(toGuestChargeView) };
}

function toGuestChargeView(charge: StoredCharge): GuestChargeView {
  const isPaid = charge.status === CHARGE_STATUS.APPROVED;
  return {
    purpose: charge.purpose, kind: charge.kind as GuestChargeView['kind'], status: charge.status, amountCents: charge.amountCents, currency: charge.currency, dueAt: charge.dueAt?.toISOString() ?? null,
    // A paid charge has nothing left to pay: its codes are not handed out again.
    pix: !isPaid && charge.pix ? { copyPaste: charge.pix.copyPaste, qrCodeBase64: charge.pix.qrCodeBase64 } : null,
    paymentUrl: isPaid ? null : charge.paymentUrl,
    boleto: !isPaid && charge.boleto ? { url: charge.boleto.url, identificationField: charge.boleto.identificationField } : null,
  };
}
