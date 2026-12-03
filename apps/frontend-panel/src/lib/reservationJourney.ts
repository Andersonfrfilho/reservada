// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReservationStatus } from '@/api/types';

export type JourneyPaymentMethod = 'pix' | 'card' | 'boleto';
export type JourneyStepId = 'request' | 'held' | 'payment' | 'clearing' | 'confirmed';
export type JourneyDeviationId = 'expired' | 'cancelled' | 'refused' | 'refunded' | 'chargeback';
export type JourneyPaymentIssue = 'refunded' | 'chargeback';
export type JourneyStepState = 'done' | 'current' | 'upcoming' | 'deviation';
export type JourneyStep = { readonly id: JourneyStepId | JourneyDeviationId; readonly state: JourneyStepState };
export type JourneyInput = {
  readonly status: ReservationStatus;
  readonly isPrepaid: boolean;
  readonly paymentIssue?: JourneyPaymentIssue | undefined;
  // True only when it is known that no payment ever happened (the team confirmed straight from the pre-reservation); unknown keeps the full path.
  readonly isPaymentMissing?: boolean | undefined;
};
export type JourneyPaymentFacts = Pick<JourneyInput, 'paymentIssue' | 'isPaymentMissing'>;
export type Journey = {
  readonly steps: readonly JourneyStep[];
  readonly percent: number;
  readonly currentPosition: number;
  readonly currentId: JourneyStepId | JourneyDeviationId;
  readonly isDeviation: boolean;
};

const PREPAID_PATH: readonly JourneyStepId[] = ['held', 'payment', 'clearing', 'confirmed'];
const REQUEST_PATH: readonly JourneyStepId[] = ['request', 'confirmed'];
const UNPAID_PATH: readonly JourneyStepId[] = ['held', 'confirmed'];
const PREPAID_DONE: Readonly<Partial<Record<ReservationStatus, number>>> = { awaiting_payment: 1, payment_confirming: 2, confirmed: 4 };
const REQUEST_DONE: Readonly<Partial<Record<ReservationStatus, number>>> = { pending: 0, confirmed: 2 };
const FINAL_DONE_PERCENT = 100;
const DEVIATION_PERCENT = 50;
const STEPS_DONE_BEFORE_PAYMENT_ISSUE = 2;

function isDeviationStatus(status: ReservationStatus): status is 'expired' | 'cancelled' | 'refused' {
  return status === 'expired' || status === 'cancelled' || status === 'refused';
}

// Off the path only what certainly happened is kept (the hold or the request; the payment for a refund): the rest is dropped, never shown as pending.
function journeyOfDeviation(path: readonly JourneyStepId[], deviation: JourneyDeviationId, doneCount: number): Journey {
  const done = path.slice(0, doneCount).map((id): JourneyStep => ({ id, state: 'done' }));
  const steps: JourneyStep[] = [...done, { id: deviation, state: 'deviation' }];
  return { steps, percent: DEVIATION_PERCENT, currentPosition: steps.length, currentId: deviation, isDeviation: true };
}

// "Voltar para pré-reserva" keeps the hold's terms but frees its dates: the reservation is a plain request again, not a pre-reservation waiting for money.
function pathOf({ status, isPrepaid, isPaymentMissing, paymentIssue }: JourneyInput): readonly JourneyStepId[] {
  if (!isPrepaid || status === 'pending') return REQUEST_PATH;
  return status === 'confirmed' && (isPaymentMissing === true || paymentIssue !== undefined) ? UNPAID_PATH : PREPAID_PATH;
}

// A refund or a chargeback only counts while no charge stands approved: an older reversed charge never hides a newer payment.
export function journeyFactsOfCharges(charges: readonly { readonly status: string }[]): JourneyPaymentFacts {
  if (charges.some((charge) => charge.status === 'approved')) return { isPaymentMissing: false };
  if (charges.some((charge) => charge.status === 'chargeback')) return { paymentIssue: 'chargeback', isPaymentMissing: false };
  if (charges.some((charge) => charge.status === 'refunded')) return { paymentIssue: 'refunded', isPaymentMissing: false };
  return { isPaymentMissing: true };
}

export function buildJourney(input: JourneyInput): Journey {
  const { status, isPrepaid, paymentIssue } = input;
  const path = pathOf(input);
  // The reservation status decides: a refund only ends the journey while the reservation still waits for the money (a confirmed one stays confirmed).
  if (paymentIssue !== undefined && status === 'payment_confirming') return journeyOfDeviation(path, paymentIssue, STEPS_DONE_BEFORE_PAYMENT_ISSUE);
  if (isDeviationStatus(status)) return journeyOfDeviation(path, status, 1);
  const doneCount = (path === REQUEST_PATH ? REQUEST_DONE : PREPAID_DONE)[status] ?? 0;
  const isFinished = doneCount >= path.length;
  const steps = path.map((id, index): JourneyStep => ({ id, state: index < doneCount ? 'done' : index === doneCount ? 'current' : 'upcoming' }));
  const currentIndex = isFinished ? path.length - 1 : doneCount;
  const percent = isFinished ? FINAL_DONE_PERCENT : Math.round(((doneCount + 0.5) / path.length) * 100);
  return { steps, percent, currentPosition: currentIndex + 1, currentId: path[currentIndex] ?? 'confirmed', isDeviation: false };
}

export function hasMethodHint(id: JourneyStepId | JourneyDeviationId): id is 'payment' | 'clearing' {
  return id === 'payment' || id === 'clearing';
}
