// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { JobQueuePort } from '@adatechnology/job-queue-contracts';

import { RESERVATION_JOB_KIND } from '@/modules/shared/jobs/reservationJob.constant';

import { CHANNEL_JOB_REFERENCE_TYPE, CHANNEL_PUSH_COALESCE_SECONDS, CHANNEL_PUSH_MAX_ATTEMPTS } from './channelConnection.constant';
import { nextPushWindow } from '@adatechnology/channel-sync-module';

export type ChannelPushScheduler = {
  // Every change of the same minute lands on one job (the key is the minute bucket) that runs when the minute is over.
  readonly schedulePush: (params: { readonly tenantId: string; readonly now: Date }) => Promise<void>;
  // The rate limit asked to wait: one new job at the time the provider named.
  readonly scheduleRetry: (params: { readonly tenantId: string; readonly runAt: Date }) => Promise<void>;
};

export function createChannelPushScheduler(queue: Pick<JobQueuePort, 'schedule'>): ChannelPushScheduler {
  const base = (tenantId: string) => ({ kind: RESERVATION_JOB_KIND.CHANNEL_PUSH, ownerRef: tenantId, reference: { type: CHANNEL_JOB_REFERENCE_TYPE, id: tenantId }, payload: { tenantId }, maxAttempts: CHANNEL_PUSH_MAX_ATTEMPTS });
  return {
    async schedulePush({ tenantId, now }) {
      const window = nextPushWindow({ now, windowSeconds: CHANNEL_PUSH_COALESCE_SECONDS });
      await queue.schedule({ ...base(tenantId), runAt: window.runAt, idempotencyKey: `${RESERVATION_JOB_KIND.CHANNEL_PUSH}:${tenantId}:${window.bucket}` });
    },
    async scheduleRetry({ tenantId, runAt }) {
      await queue.schedule({ ...base(tenantId), runAt, idempotencyKey: `${RESERVATION_JOB_KIND.CHANNEL_PUSH}:${tenantId}:retry:${Math.floor(runAt.getTime() / 1000)}` });
    },
  };
}
