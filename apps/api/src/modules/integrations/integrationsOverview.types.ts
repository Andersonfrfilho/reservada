// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { ChannelConnectionStatus } from '@/modules/channels/channelConnection.constant';
import type { PaymentConnectionTestStatus, PaymentEnvironment, PaymentProviderName } from '@/modules/payments/paymentConnection.constant';

import type { IntegrationPortal, PortalState, PushState } from './integrationsOverview.constant';

// Metadata only: nothing here carries a key, a token or a webhook secret.
export type PaymentIntegration =
  | { readonly isConnected: false }
  | {
    readonly isConnected: true;
    readonly provider: PaymentProviderName;
    readonly environment: PaymentEnvironment;
    readonly hasWebhookToken: boolean;
    readonly lastTestStatus: PaymentConnectionTestStatus | null;
    readonly lastTestedAt: string | null;
    readonly lastWebhookAt: string | null;
    readonly errorMessage: string | null;
  };

// One property of the company in the channel manager.
export type ChannelPropertyIntegration = {
  readonly id: string;
  readonly propertyId: number;
  readonly status: ChannelConnectionStatus;
  readonly lastPushAt: string | null;
  readonly lastPullAt: string | null;
  readonly lastError: string | null;
  readonly lastErrorAt: string | null;
  readonly linkedProductCount: number;
};

export type ChannelIntegration =
  | { readonly isConnected: false }
  | {
    readonly isConnected: true;
    readonly provider: string;
    readonly connections: readonly ChannelPropertyIntegration[];
    readonly linkedProductCount: number;
  };

export type PortalStatus = { readonly state: PortalState; readonly lastBookingAt: string | null };

export type ProductIntegration = {
  readonly packageId: string;
  readonly name: string;
  readonly room: { readonly id: string; readonly name: string | null; readonly propertyId: number } | null;
  readonly lastPush: { readonly state: PushState; readonly at: string | null };
  readonly priceMismatchCount: number;
  readonly unpricedArrivalCount: number;
  readonly portals: Readonly<Record<IntegrationPortal, PortalStatus>>;
};

export type IntegrationsOverview = {
  readonly payment: PaymentIntegration;
  readonly channels: ChannelIntegration;
  readonly products: readonly ProductIntegration[];
};
