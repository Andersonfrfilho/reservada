// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { JobQueuePort } from '@adatechnology/job-queue-contracts';

import { CHECK_IN_DERIVED_JOB_KINDS, RESERVATION_JOB_REFERENCE_TYPE, type ReservationJobKind } from './reservationJob.constant';

export type ScheduleReservationJobParams = {
  readonly kind: ReservationJobKind;
  readonly tenantId: string;
  readonly reservationId: string;
  readonly runAt: Date;
  // Tells apart jobs of one kind for the same reservation (a post-sale milestone, a retry round).
  readonly suffix?: string;
};

// `transaction` is the Drizzle transaction of the status change: the job is born or cancelled with it, or not at all.
export type ReservationJobOptions = { readonly transaction?: unknown };

export type ReservationJobScheduler = {
  schedule(params: ScheduleReservationJobParams, options?: ReservationJobOptions): Promise<void>;
  cancelPending(params: { readonly reservationId: string }, options?: ReservationJobOptions): Promise<number>;
  // Moves the pending timers measured from the check-in by `days` (negative = earlier); returns how many moved.
  shiftCheckInDerived(params: { readonly reservationId: string; readonly days: number }, options?: ReservationJobOptions): Promise<number>;
};

export function buildReservationJobKey(params: Pick<ScheduleReservationJobParams, 'kind' | 'reservationId' | 'suffix'>): string {
  return `${params.kind}:${params.reservationId}${params.suffix ? `:${params.suffix}` : ''}`;
}

const MILLISECONDS_PER_DAY = 86_400_000;

export function createReservationJobScheduler(queue: JobQueuePort): ReservationJobScheduler {
  const reference = (reservationId: string) => ({ type: RESERVATION_JOB_REFERENCE_TYPE, id: reservationId });
  return {
    async schedule(params, options) {
      await queue.schedule({
        kind: params.kind, runAt: params.runAt, ownerRef: params.tenantId,
        reference: { type: RESERVATION_JOB_REFERENCE_TYPE, id: params.reservationId },
        payload: { tenantId: params.tenantId, reservationId: params.reservationId },
        idempotencyKey: buildReservationJobKey(params),
      }, options);
    },
    cancelPending: (params, options) => queue.cancelByReference({ reference: reference(params.reservationId) }, options),
    async shiftCheckInDerived(params, options) {
      if (params.days === 0) return 0;
      const jobs = (await queue.listByReference(reference(params.reservationId))).filter((job) => job.status === 'pending' && CHECK_IN_DERIVED_JOB_KINDS.has(job.kind));
      const moved = await Promise.all(jobs.map((job) => queue.reschedule({ idempotencyKey: job.idempotencyKey, runAt: new Date(job.nextRunAt.getTime() + params.days * MILLISECONDS_PER_DAY) }, options)));
      return moved.filter((job) => job !== undefined).length;
    },
  };
}
