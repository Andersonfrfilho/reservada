// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request } from './http';

export type IntegrationPortal = 'booking_com' | 'airbnb' | 'expedia' | 'despegar';
export type PortalState = 'receiving' | 'no_bookings_yet' | 'not_linked';
export type PushState = 'ok' | 'error' | 'never' | 'not_linked';

// Metadata only: the server never sends a key, a token or a secret.
export type PaymentIntegration =
  | { readonly isConnected: false }
  | {
    readonly isConnected: true;
    readonly provider: 'stripe';
    readonly environment: 'sandbox' | 'production';
    readonly hasWebhookToken: boolean;
    readonly lastTestStatus: 'valid' | 'rejected' | 'unreachable' | null;
    readonly lastTestedAt: string | null;
    readonly lastWebhookAt: string | null;
    readonly errorMessage: string | null;
  };

// One property of the company in the channel manager.
export type ChannelPropertyIntegration = {
  readonly id: string;
  readonly propertyId: number;
  readonly status: 'active' | 'error';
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

export async function fetchIntegrationsOverview(): Promise<IntegrationsOverview> {
  return request<IntegrationsOverview>('/integrations/overview');
}
