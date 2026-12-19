// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import {
  CHANNEL_SYNC_ERROR_CODES, ChannelSyncError, ChannelSyncRateLimitedError, ChannelWebhookRejectedError,
  type ChannelBooking, type ChannelInventoryUpdate, type ChannelSyncPort,
} from '@adatechnology/scheduling-contracts';

import type { ChannelContentSender, ChannelProviderConfig, ChannelProviderFactory, ChannelRoomCreator } from '@/modules/channels/channelProviderFactory';

export type FakeChannelBehavior = 'works' | 'unauthorized' | 'temporary' | 'rate_limited';

// What Beds24 would hold, in memory: the suite never reaches the real API.
export type FakeChannel = {
  readonly factory: ChannelProviderFactory;
  // Creating rooms adds them to the fake account with the next id (what Beds24 would list afterwards).
  readonly roomCreator: ChannelRoomCreator;
  readonly createdRoomNames: string[][];
  // Texts sent to the fake account, one entry per call.
  readonly contentSent: Parameters<ChannelContentSender>[0]['rooms'][number][][];
  readonly contentSender: ChannelContentSender;
  readonly pushes: ChannelInventoryUpdate[][];
  readonly pullSinces: Date[];
  readonly configs: ChannelProviderConfig[];
  bookings: ChannelBooking[];
  rooms: { externalRoomId: string; name: string; unitCount: number }[];
  behavior: FakeChannelBehavior;
};

export function createFakeChannel(): FakeChannel {
  const channel: FakeChannel = {
    createdRoomNames: [], contentSent: [],
    contentSender: async (params) => { channel.contentSent.push([...params.rooms]); },
    roomCreator: async (params) => {
      channel.createdRoomNames.push(params.rooms.map((room) => room.name));
      let next = Math.max(2000, ...channel.rooms.map((room) => Number(room.externalRoomId))) + 1;
      for (const room of params.rooms) { channel.rooms.push({ externalRoomId: String(next), name: room.name, unitCount: 1 }); next += 1; }
    },
    pushes: [], pullSinces: [], configs: [], bookings: [], rooms: [{ externalRoomId: '1001', name: 'Chalé um', unitCount: 1 }, { externalRoomId: '1002', name: 'Chalé dois', unitCount: 1 }], behavior: 'works',
    factory: (config) => {
      channel.configs.push(config);
      function guard(): void {
        if (channel.behavior === 'unauthorized') throw new ChannelSyncError({ message: 'refused', code: CHANNEL_SYNC_ERROR_CODES.UNAUTHORIZED, isTemporary: false });
        if (channel.behavior === 'temporary') throw new ChannelSyncError({ message: 'down', code: CHANNEL_SYNC_ERROR_CODES.TEMPORARY, isTemporary: true });
        if (channel.behavior === 'rate_limited') throw new ChannelSyncRateLimitedError(120);
      }
      const port: ChannelSyncPort = {
        providerName: 'beds24',
        async listRooms() { guard(); return channel.rooms; },
        async pushInventory(params) { guard(); channel.pushes.push([...params.updates]); return { acceptedRoomIds: params.updates.map((update) => update.externalRoomId), rejected: [], credits: { remaining: 90, resetsInSeconds: 200 } }; },
        async getBooking(params) { guard(); return channel.bookings.find((booking) => booking.externalBookingId === params.externalBookingId); },
        async listBookingsModifiedSince(params) { guard(); channel.pullSinces.push(params.since); return channel.bookings; },
        async handleBookingWebhook(request) {
          const secret = request.headers['x-beds24-webhook-secret'] ?? request.query?.['secret'];
          if (config.webhookSecret.length === 0 || secret !== config.webhookSecret) throw new ChannelWebhookRejectedError('segredo ausente ou diferente');
          const booking = channel.bookings.find((candidate) => candidate.externalBookingId === (JSON.parse(request.rawBody) as { id: string }).id);
          return booking ? { outcome: 'booking', booking } : { outcome: 'ignored', reason: 'unknown' };
        },
      };
      return port;
    },
  };
  return channel;
}

export function portalBooking(overrides: Partial<ChannelBooking> & { readonly externalBookingId: string }): ChannelBooking {
  return {
    externalRoomId: '1001', channel: 'booking_com', channelReference: 'BK-123', status: 'confirmed', checkIn: '2037-03-04', checkOut: '2037-03-07', adults: 2, children: 1, totalCents: 90_000, modifiedAt: new Date('2037-01-01T10:00:00Z'), ...overrides,
  };
}
