// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { lte } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { channelConnections, channelPushSignals } from '@/infra/database/schema';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

import { CHANNEL_FULL_PUSH_INTERVAL_HOURS, CHANNEL_PULL_INTERVAL_MINUTES, CHANNEL_SYNC_TICK_MILLISECONDS } from './channelConnection.constant';
import type { ChannelPullService } from './channelPull.service';
import type { ChannelPushScheduler } from './channelPushScheduler';

const logger = createLogger('channel-sync');
const MILLISECONDS_PER_MINUTE = 60_000;
const MILLISECONDS_PER_HOUR = 3_600_000;

export type ChannelSyncWorker = { readonly runOnce: () => Promise<void>; readonly start: () => void; readonly stop: () => void };

type Dependencies = { readonly database: Database; readonly scheduler: ChannelPushScheduler; readonly pull: Pick<ChannelPullService, 'pull'>; readonly now: () => Date };

// The loop of the worker (every instance may run it; the leases below make each piece of work run once):
// (1) signals dropped by the database triggers become ONE `channel_push` job per company and minute; (2) a pull every 10 minutes per company; (3) a full push every 6 hours, the safety net for a signal that never came.
export function createChannelSyncWorker(dependencies: Dependencies): ChannelSyncWorker {
  const { database, scheduler } = dependencies;
  let timer: ReturnType<typeof setInterval> | undefined;
  let isRunning = false;

  async function scheduleFromSignals(now: Date): Promise<void> {
    const taken = await database.delete(channelPushSignals).returning({ tenantId: channelPushSignals.tenantId });
    for (const tenantId of new Set(taken.map((signal) => signal.tenantId))) await scheduler.schedulePush({ tenantId, now });
  }

  // The date moves forward when the work is claimed: only the instance whose UPDATE matched runs it, and a crash is retried at the next due date.
  async function claimDue(params: { readonly column: 'nextPullAt' | 'nextFullPushAt'; readonly now: Date; readonly everyMilliseconds: number }): Promise<string[]> {
    const column = channelConnections[params.column];
    const claimed = await database.update(channelConnections).set({ [params.column]: new Date(params.now.getTime() + params.everyMilliseconds) }).where(lte(column, params.now)).returning({ tenantId: channelConnections.tenantId });
    return claimed.map((row) => row.tenantId);
  }

  async function runOnce(): Promise<void> {
    if (isRunning) return;
    isRunning = true;
    try {
      const now = dependencies.now();
      await scheduleFromSignals(now);
      for (const tenantId of await claimDue({ column: 'nextFullPushAt', now, everyMilliseconds: CHANNEL_FULL_PUSH_INTERVAL_HOURS * MILLISECONDS_PER_HOUR })) await scheduler.schedulePush({ tenantId, now });
      for (const tenantId of await claimDue({ column: 'nextPullAt', now, everyMilliseconds: CHANNEL_PULL_INTERVAL_MINUTES * MILLISECONDS_PER_MINUTE })) await dependencies.pull.pull(tenantId);
    } catch (error) {
      logger.error('channel sync tick failed', { error: describeError(error) });
    } finally {
      isRunning = false;
    }
  }

  return {
    runOnce,
    start: () => { timer ??= setInterval(() => void runOnce(), CHANNEL_SYNC_TICK_MILLISECONDS); },
    stop: () => { if (timer) clearInterval(timer); timer = undefined; },
  };
}
