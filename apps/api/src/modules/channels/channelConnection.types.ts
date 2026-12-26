// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ChannelRoom } from '@adatechnology/scheduling-contracts';

import type { ChannelPushSummary } from '@/infra/database/schema';

import type { ChannelConnectionStatus, ChannelProviderName, ChannelTestStatus } from './channelConnection.constant';

// One property of the company in the channel manager. `connectionId` never travels without the company it must belong to.
export type ChannelConnectionRef = { readonly tenantId: string; readonly connectionId: string };

// Inside one property a room id is enough; across the company a link also says which property the room is in.
export type ChannelRoomPair = { readonly packageId: string; readonly externalRoomId: string };
export type ChannelRoomLinkView = ChannelRoomPair & { readonly connectionId: string };

export type PortalCommissionView = { readonly portal: string; readonly label: string; readonly note: string; readonly percentBasisPoints: number | null };
export type PortalPricingView = { readonly markupBasisPoints: number; readonly commissions: readonly PortalCommissionView[] };

// Metadata only: no field of this type carries (or hints at) the refresh token or the webhook secret.
export type ChannelConnectionView = {
  readonly id: string;
  readonly provider: ChannelProviderName;
  readonly propertyId: number;
  readonly status: ChannelConnectionStatus;
  readonly lastPushAt: string | null;
  readonly lastPullAt: string | null;
  readonly lastError: string | null;
  readonly lastErrorAt: string | null;
  readonly lastPushSummary: ChannelPushSummary | null;
  readonly updatedAt: string;
};

export type ChannelConnectionSummary =
  | { readonly isConfigured: false }
  | {
    readonly isConfigured: true;
    readonly connections: readonly ChannelConnectionView[];
    readonly links: readonly ChannelRoomLinkView[];
    readonly pricing: PortalPricingView;
  };

// A property that failed while the others went through: a fixed sentence, never the provider's text.
export type ChannelPropertyFailure = { readonly connectionId: string; readonly propertyId: number; readonly message: string };
export type ChannelRoomsOutcome = { readonly rooms: readonly (ChannelRoom & { readonly connectionId: string })[]; readonly failures: readonly ChannelPropertyFailure[] };

type ActorFields = { readonly tenantId: string; readonly actorId: string; readonly ip: string };
// Without `connectionId` the company's only property is meant; with several, leaving it out is refused.
export type ChannelTargetParams = ActorFields & { readonly connectionId?: string | undefined };

// One of three: a refresh token, the invite code the owner generated in Beds24 (exchanged here, on the server, and never returned), or the access already stored for another property of the same account.
export type ConnectChannelParams = ActorFields & { readonly propertyId: number; readonly refreshToken?: string | undefined; readonly inviteCode?: string | undefined; readonly fromConnectionId?: string | undefined };
export type TestChannelParams = ChannelTargetParams & { readonly propertyId?: number | undefined; readonly refreshToken?: string | undefined; readonly inviteCode?: string | undefined };
export type SavePortalPricingParams = ActorFields & { readonly markupBasisPoints: number; readonly commissions: Readonly<Record<string, number | null>> };
export type SaveChannelLinksParams = ActorFields & { readonly links: readonly (ChannelRoomPair & { readonly connectionId?: string | undefined })[] };
// `units` says which property each unit gets its room in; without it, every unit still without a room goes to the target property.
export type CreateChannelRoomsParams = ChannelTargetParams & { readonly units?: readonly { readonly packageId: string; readonly connectionId: string }[] | undefined };

export type ChannelTestOutcome = { readonly status: ChannelTestStatus; readonly roomCount: number };
