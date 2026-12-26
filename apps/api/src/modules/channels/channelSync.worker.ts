// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { inArray, lte } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { channelConnections, channelPushSignals } from '@/infra/database/schema';
import { describeError } from '@/shared/errors/describeError';
import { createLogger } from '@/shared/logging/logger';

import { CHANNEL_FULL_PUSH_INTERVAL_HOURS, CHANNEL_PULL_INTERVAL_MINUTES, CHANNEL_SYNC_TICK_MILLISECONDS } from './channelConnection.constant';
import type { ChannelConnectionRef } from './channelConnection.types';
import type { ChannelPullService } from './channelPull.service';
import type { ChannelPushScheduler } from './channelPushScheduler';

const logger = createLogger('channel-sync');
const MILLISECONDS_PER_MINUTE = 60_000;
const MILLISECONDS_PER_HOUR = 3_600_000;
const CONNECTION_REF = { tenantId: channelConnections.tenantId, connectionId: channelConnections.id };

export type ChannelSyncWorker = { readonly runOnce: () => Promise<void>; readonly start: () => void; readonly stop: () => void };

type Dependencies = { readonly database: Database; readonly scheduler: ChannelPushScheduler; readonly pull: Pick<ChannelPullService, 'pull'>; readonly now: () => Date };

// The loop of the worker (every instance may run it; the leases below make each piece of work run once):
// (1) signals dropped by the database triggers become ONE `channel_push` job per property and minute; (2) a pull every 10 minutes per property; (3) a full push every 6 hours, the safety net for a signal that never came.
export function createChannelSyncWorker(dependencies: Dependencies): ChannelSyncWorker {
  const { database, scheduler } = dependencies;
  let timer: ReturnType<typeof setInterval> | undefined;
  let isRunning = false;

  async function scheduleFromSignals(now: Date): Promise<void> {
    const taken = await database.delete(channelPushSignals).returning({ tenantId: channelPushSignals.tenantId });
    if (taken.length === 0) return;
    const connections = await database.select(CONNECTION_REF).from(channelConnections).where(inArray(channelConnections.tenantId, [...new Set(taken.map((signal) => signal.tenantId))]));
    await runEach({ connections, run: (connection) => scheduler.schedulePush({ ...connection, now }) });
  }

  // One property at a time (they share the account's quota); one that fails is logged and the next ones still run.
  async function runEach(params: { readonly connections: readonly ChannelConnectionRef[]; readonly run: (connection: ChannelConnectionRef) => Promise<unknown> }): Promise<void> {
    for (const connection of params.connections) {
      try {
        await params.run(connection);
      } catch (error) {
        logger.error('channel sync of a property failed', { ...connection, error: describeError(error) });
      }
    }
  }

  // The date moves forward when the work is claimed: only the instance whose UPDATE matched runs it, and a crash is retried at the next due date.
  async function claimDue(params: { readonly column: 'nextPullAt' | 'nextFullPushAt'; readonly now: Date; readonly everyMilliseconds: number }): Promise<ChannelConnectionRef[]> {
    const column = channelConnections[params.column];
    return database.update(channelConnections).set({ [params.column]: new Date(params.now.getTime() + params.everyMilliseconds) }).where(lte(column, params.now)).returning(CONNECTION_REF);
  }

  async function runOnce(): Promise<void> {
    if (isRunning) return;
    isRunning = true;
    try {
      const now = dependencies.now();
      await scheduleFromSignals(now);
      await runEach({ connections: await claimDue({ column: 'nextFullPushAt', now, everyMilliseconds: CHANNEL_FULL_PUSH_INTERVAL_HOURS * MILLISECONDS_PER_HOUR }), run: (connection) => scheduler.schedulePush({ ...connection, now }) });
      await runEach({ connections: await claimDue({ column: 'nextPullAt', now, everyMilliseconds: CHANNEL_PULL_INTERVAL_MINUTES * MILLISECONDS_PER_MINUTE }), run: (connection) => dependencies.pull.pull(connection) });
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
