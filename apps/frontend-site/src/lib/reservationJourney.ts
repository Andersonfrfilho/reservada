// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ReservationStatus } from '../api/types';

export type JourneyPaymentMethod = 'pix' | 'card' | 'boleto';
export type JourneyStepId = 'request' | 'held' | 'payment' | 'clearing' | 'confirmed';
export type JourneyDeviationId = 'expired' | 'cancelled' | 'refused';
export type JourneyStepState = 'done' | 'current' | 'upcoming' | 'deviation';
export type JourneyStep = { readonly id: JourneyStepId | JourneyDeviationId; readonly state: JourneyStepState };
export type JourneyInput = { readonly status: ReservationStatus; readonly isPrepaid: boolean };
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
// How many steps of the path were already completed when the reservation sits in this status.
const PREPAID_DONE: Readonly<Partial<Record<ReservationStatus, number>>> = { awaiting_payment: 1, payment_confirming: 2, confirmed: 4 };
const REQUEST_DONE: Readonly<Partial<Record<ReservationStatus, number>>> = { pending: 0, confirmed: 2 };
const FINAL_DONE_PERCENT = 100;

function isDeviationStatus(status: ReservationStatus): status is JourneyDeviationId {
  return status === 'expired' || status === 'cancelled' || status === 'refused';
}

function journeyOfDeviation(path: readonly JourneyStepId[], status: JourneyDeviationId): Journey {
  // Off the path nobody knows how far it went except the first step (the hold or the request existed): the rest is dropped, not shown as pending.
  const steps: JourneyStep[] = [{ id: path[0] ?? 'request', state: 'done' }, { id: status, state: 'deviation' }];
  return { steps, percent: 50, currentPosition: steps.length, currentId: status, isDeviation: true };
}

export function buildJourney({ status, isPrepaid }: JourneyInput): Journey {
  const path = isPrepaid ? PREPAID_PATH : REQUEST_PATH;
  if (isDeviationStatus(status)) return journeyOfDeviation(path, status);
  const doneCount = (isPrepaid ? PREPAID_DONE : REQUEST_DONE)[status] ?? 0;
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
