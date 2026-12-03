// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { JobHandler, JobRecord } from '@adatechnology/job-queue-contracts';
import { createJobQueueModule, type JobQueueModule } from '@adatechnology/job-queue-module';
import type { CHARGE_JOB_KIND } from '@adatechnology/payment-module';

import type { Database } from '@/infra/database/connection';
import { buildJobExhaustedNotice } from '@/modules/notification/staffNotificationEvents';
import type { NotifyStaff } from '@/modules/notification/staffNotifier';
import { createLogger } from '@/shared/logging/logger';

import { createReservationJobScheduler, type ReservationJobScheduler } from './reservationJobScheduler';
import type { ReservationJobKind } from './reservationJob.constant';

const logger = createLogger('reservation-jobs');
// Leaves room in the process shutdown budget for the WhatsApp worker and the database close.
const WORKER_STOP_TIMEOUT_MS = 4_000;

export type ReservationJobQueue = JobQueueModule & { readonly scheduler: ReservationJobScheduler };

// Only kinds with behavior are registered; a job of any other kind ends `failed` and alerts the team instead of passing as done.
// The charge module's webhook job shares this queue (its own reference type keeps it out of the reservation's cancellations).
export type ReservationJobHandlers = Partial<Record<ReservationJobKind | (typeof CHARGE_JOB_KIND)[keyof typeof CHARGE_JOB_KIND], JobHandler>>;

export function createReservationJobQueue(params: { readonly database: Database; readonly notifyStaff: NotifyStaff; readonly handlers?: ReservationJobHandlers }): ReservationJobQueue {
  const module = createJobQueueModule({
    db: params.database,
    handlers: params.handlers ?? {},
    logger,
    worker: { stopTimeoutMs: WORKER_STOP_TIMEOUT_MS },
    hooks: { onExhausted: (job) => handleExhausted({ job, notifyStaff: params.notifyStaff }) },
  });
  return { ...module, scheduler: createReservationJobScheduler(module.queue) };
}

async function handleExhausted(params: { readonly job: JobRecord; readonly notifyStaff: NotifyStaff }): Promise<void> {
  const { job } = params;
  logger.info('reservation job exhausted', { jobId: job.id, kind: job.kind, attempts: job.attempts });
  if (!job.ownerRef) return;
  await params.notifyStaff(buildJobExhaustedNotice({ tenantId: job.ownerRef, jobId: job.id }));
}
