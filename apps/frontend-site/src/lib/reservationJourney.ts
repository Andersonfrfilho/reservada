// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { GuestPayment, GuestPaymentOutcome, ReservationStatus } from '../api/types';

export type JourneyPaymentMethod = 'pix' | 'card' | 'boleto';
export type JourneyStepId = 'request' | 'held' | 'payment' | 'clearing' | 'confirmed';
export type JourneyDeviationId = 'expired' | 'cancelled' | 'refused' | 'refunded';
export type JourneyStepState = 'done' | 'current' | 'upcoming' | 'deviation';
export type JourneyStep = { readonly id: JourneyStepId | JourneyDeviationId; readonly state: JourneyStepState };
export type JourneyInput = {
  readonly status: ReservationStatus;
  readonly isPrepaid: boolean;
  // What the money did, as the server tells it: `issue` (refunded or contested, none standing) ends a waiting journey off the path; `null` (nothing was paid) or
  // `issue` on a confirmed pre-reservation means the team confirmed it without a standing payment. Undefined or `unknown` = the full path.
  readonly paymentOutcome?: GuestPaymentOutcome | null | undefined;
};
export type Journey = {
  readonly steps: readonly JourneyStep[];
  readonly percent: number;
  // 1-based position of the step that holds the guest now (the deviation, when the journey ended off the path).
  readonly currentPosition: number;
  readonly currentId: JourneyStepId | JourneyDeviationId;
  readonly isDeviation: boolean;
};

const PREPAID_PATH: readonly JourneyStepId[] = ['held', 'payment', 'clearing', 'confirmed'];
const REQUEST_PATH: readonly JourneyStepId[] = ['request', 'confirmed'];
const UNPAID_PATH: readonly JourneyStepId[] = ['held', 'confirmed'];
// How many steps of the path were already completed when the reservation sits in this status.
const PREPAID_DONE: Readonly<Partial<Record<ReservationStatus, number>>> = { awaiting_payment: 1, payment_confirming: 2, confirmed: 4 };
const REQUEST_DONE: Readonly<Partial<Record<ReservationStatus, number>>> = { pending: 0, confirmed: 2 };
const FINAL_DONE_PERCENT = 100;
const DEVIATION_PERCENT = 50;
const STEPS_DONE_BEFORE_PAYMENT_ISSUE = 2;

function isDeviationStatus(status: ReservationStatus): status is 'expired' | 'cancelled' | 'refused' {
  return status === 'expired' || status === 'cancelled' || status === 'refused';
}

// Off the path only what certainly happened is kept (the hold or the request; the payment for a refund): the rest is dropped, not shown as pending.
function journeyOfDeviation(path: readonly JourneyStepId[], deviation: JourneyDeviationId, doneCount: number): Journey {
  const done = path.slice(0, doneCount).map((id): JourneyStep => ({ id, state: 'done' }));
  const steps: JourneyStep[] = [...done, { id: deviation, state: 'deviation' }];
  return { steps, percent: DEVIATION_PERCENT, currentPosition: steps.length, currentId: deviation, isDeviation: true };
}

// "Voltar para pré-reserva" keeps the hold's terms but frees its dates: the reservation is a plain request again, not a pre-reservation waiting for money.
function pathOf({ status, isPrepaid, paymentOutcome }: JourneyInput): readonly JourneyStepId[] {
  if (!isPrepaid || status === 'pending') return REQUEST_PATH;
  const hasNoStandingPayment = paymentOutcome === null || paymentOutcome === 'issue';
  return status === 'confirmed' && hasNoStandingPayment ? UNPAID_PATH : PREPAID_PATH;
}

// The payment status of the guest's payment route, seen as a reservation status: approved and waiting to clear, or settled. A refund keeps the waiting status.
export function journeyInputOfPayment(params: { readonly hold: boolean; readonly payment: GuestPayment | undefined }): JourneyInput {
  const { hold, payment } = params;
  if (!hold) return { status: 'pending', isPrepaid: false };
  if (payment?.state === 'clearing') return { status: 'payment_confirming', isPrepaid: true, paymentOutcome: 'received' };
  if (payment?.state === 'refunded') return { status: 'payment_confirming', isPrepaid: true, paymentOutcome: 'issue' };
  if (payment?.state === 'paid' || payment?.state === 'balance_due') return { status: 'confirmed', isPrepaid: true, paymentOutcome: 'received' };
  return { status: 'awaiting_payment', isPrepaid: true };
}

export function buildJourney(input: JourneyInput): Journey {
  const { status, paymentOutcome } = input;
  const path = pathOf(input);
  // The reservation status decides: a refund only ends the journey while the reservation still waits for the money (a confirmed one stays confirmed).
  if (paymentOutcome === 'issue' && status === 'payment_confirming') return journeyOfDeviation(path, 'refunded', STEPS_DONE_BEFORE_PAYMENT_ISSUE);
  if (isDeviationStatus(status)) return journeyOfDeviation(path, status, 1);
  const doneCount = (path === REQUEST_PATH ? REQUEST_DONE : PREPAID_DONE)[status] ?? 0;
  const isFinished = doneCount >= path.length;
  const steps = path.map((id, index): JourneyStep => ({ id, state: index < doneCount ? 'done' : index === doneCount ? 'current' : 'upcoming' }));
  const currentIndex = isFinished ? path.length - 1 : doneCount;
  const percent = isFinished ? FINAL_DONE_PERCENT : Math.round(((doneCount + 0.5) / path.length) * 100);
  return { steps, percent, currentPosition: currentIndex + 1, currentId: path[currentIndex] ?? 'confirmed', isDeviation: false };
}

// The steps where the way of paying changes what happens next.
export function hasMethodHint(id: JourneyStepId | JourneyDeviationId): id is 'payment' | 'clearing' {
  return id === 'payment' || id === 'clearing';
}
