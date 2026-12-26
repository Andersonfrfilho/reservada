// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request } from './http';

// A company may have several properties in the channel manager: `connectionId` says which one the room is in.
export type ChannelRoomLink = { readonly packageId: string; readonly connectionId: string; readonly externalRoomId: string };
export type ChannelRoom = { readonly connectionId: string; readonly externalRoomId: string; readonly name: string; readonly unitCount: number };
export type ChannelTestStatus = 'valid' | 'rejected' | 'unreachable';

export type ChannelPriceMismatch = { readonly packageId: string; readonly arrival: string; readonly nights: number; readonly productCents: number; readonly channelCents: number };
export type ChannelPushSummary = {
  readonly pushedRooms: number;
  readonly priceMismatchCount: number;
  readonly unpricedArrivalCount: number;
  readonly priceMismatches: readonly ChannelPriceMismatch[];
  readonly unpricedArrivals: readonly { readonly packageId: string; readonly arrival: string }[];
};

export type ChannelPortalCommission = { readonly portal: string; readonly label: string; readonly note: string; readonly percentBasisPoints: number | null };
// Percentages are integer basis points (1800 = 18%).
export type ChannelPortalPricing = { readonly markupBasisPoints: number; readonly commissions: readonly ChannelPortalCommission[] };

// One property. Metadata only: the server never sends the token or the webhook secret.
export type ChannelProperty = {
  readonly id: string;
  readonly provider: 'beds24';
  readonly propertyId: number;
  readonly status: 'active' | 'error';
  readonly lastPushAt: string | null;
  readonly lastPullAt: string | null;
  readonly lastError: string | null;
  readonly lastErrorAt: string | null;
  readonly lastPushSummary: ChannelPushSummary | null;
  readonly updatedAt: string;
};
// A property that failed while the others went through.
export type ChannelPropertyFailure = { readonly connectionId: string; readonly propertyId: number; readonly message: string };

export type ChannelConnection =
  | { readonly isConfigured: false }
  | {
    readonly isConfigured: true;
    readonly connections: readonly ChannelProperty[];
    readonly links: readonly ChannelRoomLink[];
    readonly pricing: ChannelPortalPricing;
    // The address to paste in the Beds24 booking webhook; the secret travels in a header (or ?secret=), never here.
    readonly webhookUrl: string;
  };

// The access comes from a new invite or from another property of the same account that is already connected.
export type ConnectChannelInput = { readonly propertyId: number } & ({ readonly inviteCode: string } | { readonly fromConnectionId: string });

const ofProperty = (connectionId: string): string => `?connectionId=${encodeURIComponent(connectionId)}`;

export const fetchChannelConnection = (): Promise<ChannelConnection> => request('/channels/connection');
export const connectChannel = (input: ConnectChannelInput): Promise<ChannelConnection> => request('/channels/connection', { method: 'PUT', body: input });
export const testChannelConnection = (connectionId: string): Promise<{ readonly status: ChannelTestStatus; readonly roomCount: number }> => request(`/channels/connection/test${ofProperty(connectionId)}`, { method: 'POST' });
export const removeChannelConnection = (connectionId: string): Promise<ChannelConnection> => request(`/channels/connection${ofProperty(connectionId)}`, { method: 'DELETE' });
export const fetchChannelRooms = (): Promise<{ readonly rooms: readonly ChannelRoom[]; readonly failures: readonly ChannelPropertyFailure[] }> => request('/channels/rooms');
// Creates in Beds24 one room per unit still without one, in the property chosen for it (a free room with the same name is linked instead) and links them.
export type ChannelRoomCreation = {
  readonly createdCount: number;
  readonly linkedExistingCount: number;
  readonly alreadyLinkedCount: number;
  readonly unmatchedPackageIds: readonly string[];
  readonly failures: readonly ChannelPropertyFailure[];
  readonly summary: ChannelConnection;
};
export const createChannelRoomsFromUnits = (units: readonly { readonly packageId: string; readonly connectionId: string }[]): Promise<ChannelRoomCreation> => request('/channels/rooms/from-units', { method: 'POST', body: { units } });
// Sends the description, amenities, inclusions and notes of every linked lodging unit to its Beds24 room (text only; photos have no API).
export type ChannelRoomContentOutcome = { readonly sentCount: number; readonly skippedCount: number; readonly failures: readonly ChannelPropertyFailure[] };
export const sendChannelRoomContent = (): Promise<ChannelRoomContentOutcome> => request('/channels/rooms/content', { method: 'POST' });
export const saveChannelLinks = (links: readonly ChannelRoomLink[]): Promise<ChannelConnection> => request('/channels/links', { method: 'PUT', body: { links } });
// The markup changes every price on the portals (the server asks for a push at once); the commissions are a reference table.
export const saveChannelPricing = (input: { readonly markupBasisPoints: number; readonly commissions: Readonly<Record<string, number | null>> }): Promise<ChannelConnection> => request('/channels/pricing', { method: 'PUT', body: input });
// The new secret comes back in this answer only; generating again replaces the old one.
export const generateChannelWebhookSecret = (connectionId: string): Promise<ChannelConnection & { readonly webhookSecret: string }> => request(`/channels/connection/webhook-secret${ofProperty(connectionId)}`, { method: 'POST' });
