// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReservationStatus } from '@/api/types';

export type JourneyPaymentMethod = 'pix' | 'card' | 'boleto';
export type JourneyStepId = 'request' | 'held' | 'payment' | 'clearing' | 'confirmed';
export type JourneyDeviationId = 'expired' | 'cancelled' | 'refused' | 'refunded' | 'chargeback';
export type JourneyPaymentIssue = 'refunded' | 'chargeback';
export type JourneyStepState = 'done' | 'current' | 'upcoming' | 'deviation';
export type JourneyStep = { readonly id: JourneyStepId | JourneyDeviationId; readonly state: JourneyStepState };
export type JourneyInput = { readonly status: ReservationStatus; readonly isPrepaid: boolean; readonly paymentIssue?: JourneyPaymentIssue | undefined };
export type Journey = {
  readonly steps: readonly JourneyStep[];
  readonly percent: number;
  readonly currentPosition: number;
  readonly currentId: JourneyStepId | JourneyDeviationId;
  readonly isDeviation: boolean;
};

const PREPAID_PATH: readonly JourneyStepId[] = ['held', 'payment', 'clearing', 'confirmed'];
const REQUEST_PATH: readonly JourneyStepId[] = ['request', 'confirmed'];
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

export function buildJourney({ status, isPrepaid, paymentIssue }: JourneyInput): Journey {
  const path = isPrepaid ? PREPAID_PATH : REQUEST_PATH;
  if (paymentIssue !== undefined && isPrepaid) return journeyOfDeviation(path, paymentIssue, STEPS_DONE_BEFORE_PAYMENT_ISSUE);
  if (isDeviationStatus(status)) return journeyOfDeviation(path, status, 1);
  const doneCount = (isPrepaid ? PREPAID_DONE : REQUEST_DONE)[status] ?? 0;
  const isFinished = doneCount >= path.length;
  const steps = path.map((id, index): JourneyStep => ({ id, state: index < doneCount ? 'done' : index === doneCount ? 'current' : 'upcoming' }));
  const currentIndex = isFinished ? path.length - 1 : doneCount;
  const percent = isFinished ? FINAL_DONE_PERCENT : Math.round(((doneCount + 0.5) / path.length) * 100);
  return { steps, percent, currentPosition: currentIndex + 1, currentId: path[currentIndex] ?? 'confirmed', isDeviation: false };
}

export function hasMethodHint(id: JourneyStepId | JourneyDeviationId): id is 'payment' | 'clearing' {
  return id === 'payment' || id === 'clearing';
}
