// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createLogger } from '@/shared/logging/logger';

import { CHANNEL_PULL_OVERLAP_MINUTES } from './channelConnection.constant';
import type { ChannelBookingApplier, ApplyBookingsResult } from './channelBookingApplier';
import type { ChannelConnectionService } from './channelConnection.service';
import type { ChannelConnectionRef } from './channelConnection.types';
import { describeChannelFailure } from './channelErrorMessages';
import type { ChannelState } from './channelState';
import type { NotifyStaff } from '@/modules/notification/staffNotifier';
import { buildChannelErrorNotice } from '@/modules/notification/staffNotificationEvents';

const logger = createLogger('channel-pull');
const MILLISECONDS_PER_MINUTE = 60_000;
// A first pull has no cursor: it looks back a year (bookings of the stays still ahead were made before the link existed).
const FIRST_PULL_LOOKBACK_DAYS = 365;
const MILLISECONDS_PER_DAY = 86_400_000;

type Dependencies = {
  readonly connections: Pick<ChannelConnectionService, 'open'>;
  readonly applier: Pick<ChannelBookingApplier, 'apply'>;
  readonly state: ChannelState;
  readonly notifyStaff: NotifyStaff;
  readonly now: () => Date;
};

export type ChannelPullOutcome = { readonly kind: 'not_configured' } | { readonly kind: 'failed' } | { readonly kind: 'pulled'; readonly seen: number; readonly result: ApplyBookingsResult };

// Reconciliation of one property: what changed in the channel manager since the last pull (with a few minutes of overlap), applied like a webhook booking. Never throws: a failure is recorded and the next round tries again.
export class ChannelPullService {
  constructor(private readonly dependencies: Dependencies) {}

  async pull({ tenantId, connectionId }: ChannelConnectionRef): Promise<ChannelPullOutcome> {
    const { connections, applier, state } = this.dependencies;
    const startedAt = this.dependencies.now();
    const opened = await connections.open({ tenantId, connectionId });
    if (!opened) return { kind: 'not_configured' };
    const since = opened.row.lastPullAt
      ? new Date(opened.row.lastPullAt.getTime() - CHANNEL_PULL_OVERLAP_MINUTES * MILLISECONDS_PER_MINUTE)
      : new Date(startedAt.getTime() - FIRST_PULL_LOOKBACK_DAYS * MILLISECONDS_PER_DAY);
    try {
      const bookings = await opened.provider.listBookingsModifiedSince({ since });
      const result = await applier.apply({ tenantId, connectionId, bookings });
      await state.markPulled({ connectionId, at: startedAt });
      logger.info('channel pull done', { tenantId, connectionId, seen: bookings.length, ...result });
      return { kind: 'pulled', seen: bookings.length, result };
    } catch (error) {
      const failure = describeChannelFailure(error);
      logger.warn('channel pull failed', { tenantId, connectionId, isTemporary: failure.isTemporary, code: (error as { code?: unknown }).code });
      if (failure.isTemporary) await state.markTemporaryFailure({ connectionId, at: startedAt, message: failure.message });
      else {
        const propertyId = await state.markBroken({ connectionId, at: startedAt, message: failure.message });
        await this.dependencies.notifyStaff(buildChannelErrorNotice({ tenantId, connectionId, propertyId, day: startedAt.toISOString().slice(0, 10) }));
      }
      return { kind: 'failed' };
    }
  }
}
