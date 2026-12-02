// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { JobHandler, JobRecord } from '@adatechnology/job-queue-contracts';
import { createJobQueueModule, type JobQueueModule } from '@adatechnology/job-queue-module';

import type { Database } from '@/infra/database/connection';
import { buildJobExhaustedNotice } from '@/modules/notification/staffNotificationEvents';
import type { NotifyStaff } from '@/modules/notification/staffNotifier';
import { createLogger } from '@/shared/logging/logger';

import { createReservationJobScheduler, type ReservationJobScheduler } from './reservationJobScheduler';
import type { ReservationJobKind } from './reservationJob.constant';

const logger = createLogger('reservation-jobs');

export type ReservationJobQueue = JobQueueModule & { readonly scheduler: ReservationJobScheduler };

// Only kinds with behavior are registered; a job of any other kind ends `failed` and alerts the team instead of passing as done.
export type ReservationJobHandlers = Partial<Record<ReservationJobKind, JobHandler>>;

export function createReservationJobQueue(params: { readonly database: Database; readonly notifyStaff: NotifyStaff; readonly handlers?: ReservationJobHandlers }): ReservationJobQueue {
  const module = createJobQueueModule({
    db: params.database,
    handlers: params.handlers ?? {},
    logger,
    hooks: { onExhausted: (job) => handleExhausted({ job, notifyStaff: params.notifyStaff }) },
  });
  return { ...module, scheduler: createReservationJobScheduler(module.queue) };
}

async function handleExhausted(params: { readonly job: JobRecord; readonly notifyStaff: NotifyStaff }): Promise<void> {
  const { job } = params;
  logger.error('reservation job exhausted', { jobId: job.id, kind: job.kind, attempts: job.attempts });
  if (!job.ownerRef) return;
  await params.notifyStaff(buildJobExhaustedNotice({ tenantId: job.ownerRef, jobId: job.id }));
}
