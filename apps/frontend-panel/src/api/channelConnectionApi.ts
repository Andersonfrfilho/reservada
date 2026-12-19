// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request } from './http';

export type ChannelRoomLink = { readonly packageId: string; readonly externalRoomId: string };
export type ChannelRoom = { readonly externalRoomId: string; readonly name: string; readonly unitCount: number };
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

// Metadata only: the server never sends the token or the webhook secret.
export type ChannelConnection =
  | { readonly isConfigured: false }
  | {
    readonly isConfigured: true;
    readonly provider: 'beds24';
    readonly propertyId: number;
    readonly status: 'active' | 'error';
    readonly lastPushAt: string | null;
    readonly lastPullAt: string | null;
    readonly lastError: string | null;
    readonly lastErrorAt: string | null;
    readonly lastPushSummary: ChannelPushSummary | null;
    readonly links: readonly ChannelRoomLink[];
    readonly pricing: ChannelPortalPricing;
    // The address to paste in the Beds24 booking webhook; the secret travels in a header (or ?secret=), never here.
    readonly webhookUrl: string;
    readonly updatedAt: string;
  };

export type ConnectChannelInput = { readonly propertyId: number; readonly inviteCode: string };

export const fetchChannelConnection = (): Promise<ChannelConnection> => request('/channels/connection');
export const connectChannel = (input: ConnectChannelInput): Promise<ChannelConnection> => request('/channels/connection', { method: 'PUT', body: input });
export const testChannelConnection = (): Promise<{ readonly status: ChannelTestStatus; readonly roomCount: number }> => request('/channels/connection/test', { method: 'POST' });
export const removeChannelConnection = (): Promise<ChannelConnection> => request('/channels/connection', { method: 'DELETE' });
export const fetchChannelRooms = (): Promise<readonly ChannelRoom[]> => request('/channels/rooms');
// Creates in Beds24 one room per active lodging unit still without one (a free room with the same name is linked instead) and links them.
export type ChannelRoomCreation = {
  readonly createdCount: number;
  readonly linkedExistingCount: number;
  readonly alreadyLinkedCount: number;
  readonly unmatchedPackageIds: readonly string[];
  readonly summary: ChannelConnection;
};
export const createChannelRoomsFromUnits = (): Promise<ChannelRoomCreation> => request('/channels/rooms/from-units', { method: 'POST' });
// Sends the description, amenities, inclusions and notes of every linked lodging unit to its Beds24 room (text only; photos have no API).
export type ChannelRoomContentOutcome = { readonly sentCount: number; readonly skippedCount: number };
export const sendChannelRoomContent = (): Promise<ChannelRoomContentOutcome> => request('/channels/rooms/content', { method: 'POST' });
export const saveChannelLinks = (links: readonly ChannelRoomLink[]): Promise<ChannelConnection> => request('/channels/links', { method: 'PUT', body: { links } });
// The markup changes every price on the portals (the server asks for a push at once); the commissions are a reference table.
export const saveChannelPricing = (input: { readonly markupBasisPoints: number; readonly commissions: Readonly<Record<string, number | null>> }): Promise<ChannelConnection> => request('/channels/pricing', { method: 'PUT', body: input });
// The new secret comes back in this answer only; generating again replaces the old one.
export const generateChannelWebhookSecret = (): Promise<ChannelConnection & { readonly webhookSecret: string }> => request('/channels/connection/webhook-secret', { method: 'POST' });
