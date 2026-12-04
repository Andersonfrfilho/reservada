// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { PermanentJobError, type JobHandler } from '@adatechnology/job-queue-contracts';
import { ChannelSyncRateLimitedError } from '@adatechnology/scheduling-contracts';

import { buildChannelErrorNotice } from '@/modules/notification/staffNotificationEvents';
import type { NotifyStaff } from '@/modules/notification/staffNotifier';
import { createLogger } from '@/shared/logging/logger';

import { describeChannelFailure } from './channelErrorMessages';
import type { ChannelPushScheduler } from './channelPushScheduler';
import type { ChannelPushService } from './channelPush.service';
import type { ChannelState } from './channelState';

const logger = createLogger('channel-push');
const MILLISECONDS_PER_SECOND = 1000;

type Dependencies = {
  readonly push: Pick<ChannelPushService, 'push'>;
  readonly state: ChannelState;
  readonly scheduler: ChannelPushScheduler;
  readonly notifyStaff: NotifyStaff;
  readonly now: () => Date;
};

// The `channel_push` job: one company, one call for every room. Temporary failures go back to the queue (its backoff); the rate limit asks for a new job at the time the provider named;
// a permanent one marks the connection broken and tells the team once a day.
export function createChannelPushHandler(dependencies: Dependencies): JobHandler {
  return async ({ job }) => {
    const tenantId = job.ownerRef;
    if (!tenantId) throw new PermanentJobError('channel_push job without an owner');
    const at = dependencies.now();
    try {
      const outcome = await dependencies.push.push(tenantId);
      if (outcome.kind !== 'pushed') return;
      logger.info('channel push done', { tenantId, rooms: outcome.summary.pushedRooms, rejected: outcome.rejected.length, creditsRemaining: outcome.credits?.remaining });
      await dependencies.state.markPushed({ tenantId, at, summary: outcome.summary });
      if (outcome.rejected.length > 0) await breakConnection({ dependencies, tenantId, at, message: 'A Beds24 recusou um ou mais quartos: confira as ligações entre unidades e quartos' });
    } catch (error) {
      await handleFailure({ dependencies, tenantId, at, error });
    }
  };
}

async function breakConnection(params: { readonly dependencies: Dependencies; readonly tenantId: string; readonly at: Date; readonly message: string }): Promise<void> {
  await params.dependencies.state.markBroken({ tenantId: params.tenantId, at: params.at, message: params.message });
  await params.dependencies.notifyStaff(buildChannelErrorNotice({ tenantId: params.tenantId, day: params.at.toISOString().slice(0, 10) }));
}

async function handleFailure(params: { readonly dependencies: Dependencies; readonly tenantId: string; readonly at: Date; readonly error: unknown }): Promise<void> {
  const { dependencies, tenantId, at, error } = params;
  const failure = describeChannelFailure(error);
  logger.warn('channel push failed', { tenantId, isTemporary: failure.isTemporary, code: (error as { code?: unknown }).code });
  if (error instanceof ChannelSyncRateLimitedError) {
    await dependencies.state.markTemporaryFailure({ tenantId, at, message: failure.message });
    await dependencies.scheduler.scheduleRetry({ tenantId, runAt: new Date(at.getTime() + error.retryAfterSeconds * MILLISECONDS_PER_SECOND) });
    return;
  }
  if (failure.isTemporary) {
    await dependencies.state.markTemporaryFailure({ tenantId, at, message: failure.message });
    throw new Error('channel push failed temporarily');
  }
  await breakConnection({ dependencies, tenantId, at, message: failure.message });
  throw new PermanentJobError('channel push refused');
}
