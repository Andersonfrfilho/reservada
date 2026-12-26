// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { eq } from 'drizzle-orm';

import type { Database } from '@/infra/database/connection';
import { channelConnections, type ChannelPushSummary } from '@/infra/database/schema';

import { CHANNEL_CONNECTION_STATUS, CHANNEL_LAST_ERROR_MAXIMUM_LENGTH } from './channelConnection.constant';

// What the screen says about a failure: a fixed sentence per cause, never the provider's text (it may echo what was sent).
export type ChannelState = {
  readonly markPushed: (params: { readonly connectionId: string; readonly at: Date; readonly summary: ChannelPushSummary }) => Promise<void>;
  readonly markPulled: (params: { readonly connectionId: string; readonly at: Date }) => Promise<void>;
  readonly markTemporaryFailure: (params: { readonly connectionId: string; readonly at: Date; readonly message: string }) => Promise<void>;
  // Answers with the property, so the notice to the team can name it.
  readonly markBroken: (params: { readonly connectionId: string; readonly at: Date; readonly message: string }) => Promise<number | undefined>;
};

export function createChannelState(database: Database): ChannelState {
  const where = (connectionId: string) => eq(channelConnections.id, connectionId);
  const trimmed = (message: string): string => message.slice(0, CHANNEL_LAST_ERROR_MAXIMUM_LENGTH);
  return {
    async markPushed({ connectionId, at, summary }) {
      await database.update(channelConnections).set({ lastPushAt: at, lastPushSummary: summary, status: CHANNEL_CONNECTION_STATUS.ACTIVE, lastError: null, lastErrorAt: null }).where(where(connectionId));
    },
    async markPulled({ connectionId, at }) {
      await database.update(channelConnections).set({ lastPullAt: at, status: CHANNEL_CONNECTION_STATUS.ACTIVE, lastError: null, lastErrorAt: null }).where(where(connectionId));
    },
    async markTemporaryFailure({ connectionId, at, message }) {
      await database.update(channelConnections).set({ lastError: trimmed(message), lastErrorAt: at }).where(where(connectionId));
    },
    async markBroken({ connectionId, at, message }) {
      const [row] = await database.update(channelConnections).set({ status: CHANNEL_CONNECTION_STATUS.ERROR, lastError: trimmed(message), lastErrorAt: at }).where(where(connectionId)).returning({ propertyId: channelConnections.propertyId });
      return row?.propertyId;
    },
  };
}
