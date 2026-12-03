// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { JobQueuePort, JobRecord } from '@adatechnology/job-queue-contracts';

import { CHECK_IN_DERIVED_JOB_KINDS, CLOSING_SURVIVOR_JOB_KINDS, RESERVATION_JOB_KIND, RESERVATION_JOB_REFERENCE_TYPE, type ReservationJobKind } from './reservationJob.constant';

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
  // Returns the job of that key: an existing one (cancelled or done) comes back as it is, never revived.
  schedule(params: ScheduleReservationJobParams, options?: ReservationJobOptions): Promise<Pick<JobRecord, 'status'>>;
  // `keepKinds` stay alive (the swept hold keeps its `expire_hold`, which tells the guest once).
  cancelPending(params: { readonly reservationId: string; readonly keepKinds?: readonly ReservationJobKind[] }, options?: ReservationJobOptions): Promise<number>;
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
    schedule(params, options) {
      return queue.schedule({
        kind: params.kind, runAt: params.runAt, ownerRef: params.tenantId,
        reference: { type: RESERVATION_JOB_REFERENCE_TYPE, id: params.reservationId },
        payload: { tenantId: params.tenantId, reservationId: params.reservationId },
        idempotencyKey: buildReservationJobKey(params),
      }, options);
    },
    cancelPending(params, options) {
      const kept = [...(params.keepKinds ?? []), ...CLOSING_SURVIVOR_JOB_KINDS];
      const kinds = Object.values(RESERVATION_JOB_KIND).filter((kind) => !kept.includes(kind));
      return queue.cancelByReference({ reference: reference(params.reservationId), kinds }, options);
    },
    async shiftCheckInDerived(params, options) {
      if (params.days === 0) return 0;
      const jobs = (await queue.listByReference(reference(params.reservationId))).filter((job) => job.status === 'pending' && CHECK_IN_DERIVED_JOB_KINDS.has(job.kind));
      // One by one: with a transaction in `options` the calls share a single connection.
      let moved = 0;
      for (const job of jobs) {
        const shifted = job.nextRunAt.getTime() + params.days * MILLISECONDS_PER_DAY;
        const rescheduled = await queue.reschedule({ idempotencyKey: job.idempotencyKey, runAt: new Date(Math.max(Date.now(), shifted)) }, options);
        if (rescheduled) moved += 1;
      }
      return moved;
    },
  };
}
