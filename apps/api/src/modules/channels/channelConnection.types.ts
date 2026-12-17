// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ChannelPushSummary } from '@/infra/database/schema';

import type { ChannelConnectionStatus, ChannelProviderName, ChannelTestStatus } from './channelConnection.constant';

export type ChannelRoomLinkView = { readonly packageId: string; readonly externalRoomId: string };

export type PortalCommissionView = { readonly portal: string; readonly label: string; readonly note: string; readonly percentBasisPoints: number | null };
export type PortalPricingView = { readonly markupBasisPoints: number; readonly commissions: readonly PortalCommissionView[] };

// Metadata only: no field of this type carries (or hints at) the refresh token or the webhook secret.
export type ChannelConnectionSummary =
  | { readonly isConfigured: false }
  | {
    readonly isConfigured: true;
    readonly provider: ChannelProviderName;
    readonly propertyId: number;
    readonly status: ChannelConnectionStatus;
    readonly lastPushAt: string | null;
    readonly lastPullAt: string | null;
    readonly lastError: string | null;
    readonly lastErrorAt: string | null;
    readonly lastPushSummary: ChannelPushSummary | null;
    readonly links: readonly ChannelRoomLinkView[];
    readonly pricing: PortalPricingView;
    readonly updatedAt: string;
  };

type ActorFields = { readonly tenantId: string; readonly actorId: string; readonly ip: string };

// Either a refresh token or the invite code the owner generated in Beds24 (exchanged here, on the server, and never returned).
export type ConnectChannelParams = ActorFields & { readonly propertyId: number; readonly refreshToken?: string | undefined; readonly inviteCode?: string | undefined };
export type TestChannelParams = ActorFields & { readonly propertyId?: number | undefined; readonly refreshToken?: string | undefined; readonly inviteCode?: string | undefined };
export type SavePortalPricingParams = ActorFields & { readonly markupBasisPoints: number; readonly commissions: Readonly<Record<string, number | null>> };
export type SaveChannelLinksParams = ActorFields & { readonly links: readonly ChannelRoomLinkView[] };

export type ChannelTestOutcome = { readonly status: ChannelTestStatus; readonly roomCount: number };
