// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { JobQueuePort } from '@adatechnology/job-queue-contracts';

import { RESERVATION_JOB_KIND } from '@/modules/shared/jobs/reservationJob.constant';

import { CHANNEL_JOB_REFERENCE_TYPE, CHANNEL_PUSH_COALESCE_SECONDS, CHANNEL_PUSH_MAX_ATTEMPTS } from './channelConnection.constant';
import type { ChannelConnectionRef } from './channelConnection.types';
import { nextPushWindow } from '@adatechnology/channel-sync-module';

export type ChannelPushScheduler = {
  // Every change of the same minute lands on one job per property (the key is the connection and the minute bucket) that runs when the minute is over.
  readonly schedulePush: (params: ChannelConnectionRef & { readonly now: Date }) => Promise<void>;
  // The rate limit asked to wait: one new job at the time the provider named.
  readonly scheduleRetry: (params: ChannelConnectionRef & { readonly runAt: Date }) => Promise<void>;
};

export function createChannelPushScheduler(queue: Pick<JobQueuePort, 'schedule'>): ChannelPushScheduler {
  const base = ({ tenantId, connectionId }: ChannelConnectionRef) => ({ kind: RESERVATION_JOB_KIND.CHANNEL_PUSH, ownerRef: tenantId, reference: { type: CHANNEL_JOB_REFERENCE_TYPE, id: connectionId }, payload: { tenantId, connectionId }, maxAttempts: CHANNEL_PUSH_MAX_ATTEMPTS });
  return {
    async schedulePush({ now, ...ref }) {
      const window = nextPushWindow({ now, windowSeconds: CHANNEL_PUSH_COALESCE_SECONDS });
      await queue.schedule({ ...base(ref), runAt: window.runAt, idempotencyKey: `${RESERVATION_JOB_KIND.CHANNEL_PUSH}:${ref.connectionId}:${window.bucket}` });
    },
    async scheduleRetry({ runAt, ...ref }) {
      await queue.schedule({ ...base(ref), runAt, idempotencyKey: `${RESERVATION_JOB_KIND.CHANNEL_PUSH}:${ref.connectionId}:retry:${Math.floor(runAt.getTime() / 1000)}` });
    },
  };
}
