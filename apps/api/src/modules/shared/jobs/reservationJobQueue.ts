// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { JobHandler, JobRecord } from '@adatechnology/job-queue-contracts';
import { createJobQueueModule, type JobQueueModule } from '@adatechnology/job-queue-module';
import type { CHARGE_JOB_KIND } from '@adatechnology/payment-module';

import type { Database } from '@/infra/database/connection';
import { EXPENSE_REMINDER_JOB } from '@/modules/expenses/expenseReminderJob';
import { STOCK_REMINDER_JOB } from '@/modules/inventory/stockReminderJob';
import { STAFF_NOTIFICATION_CATEGORY } from '@/modules/notification/staffNotification.constant';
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
export type ReservationJobHandlers = Partial<Record<ReservationJobKind | (typeof CHARGE_JOB_KIND)[keyof typeof CHARGE_JOB_KIND] | typeof EXPENSE_REMINDER_JOB | typeof STOCK_REMINDER_JOB, JobHandler>>;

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
  if (job.kind === EXPENSE_REMINDER_JOB) {
    await params.notifyStaff({ tenantId: job.ownerRef, category: STAFF_NOTIFICATION_CATEGORY.FINANCE, title: 'Falha no lembrete de contas pelo WhatsApp',
      message: 'Confira a linha do Evolution e os vencimentos no painel.', link: '/contas-a-pagar', dedupeKey: `expense-reminder:exhausted:${job.id}` });
    return;
  }
  if (job.kind === STOCK_REMINDER_JOB) {
    await params.notifyStaff({ tenantId: job.ownerRef, category: STAFF_NOTIFICATION_CATEGORY.RESERVATION_JOB, title: 'Falha no aviso de reposição pelo WhatsApp',
      message: 'Confira a linha Evolution e os preparos no painel.', link: '/estoque', dedupeKey: `stock-reminder:exhausted:${job.id}` });
    return;
  }
  await params.notifyStaff(buildJobExhaustedNotice({ tenantId: job.ownerRef, jobId: job.id }));
}
