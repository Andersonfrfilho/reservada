// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { PaymentConnectionTestStatus, PaymentEnvironment, PaymentProviderName } from './paymentConnection.constant';

// Metadata only: no field of this type carries (or hints at) the key or the webhook token.
export type PaymentConnectionSummary =
  | { readonly isConfigured: false }
  | {
    readonly isConfigured: true;
    readonly provider: PaymentProviderName;
    readonly environment: PaymentEnvironment;
    readonly hasWebhookToken: boolean;
    readonly lastTestedAt: string | null;
    readonly lastTestStatus: PaymentConnectionTestStatus | null;
    readonly updatedAt: string;
  };

export type SavePaymentConnectionParams = {
  readonly tenantId: string;
  readonly actorId: string;
  readonly ip: string;
  readonly apiKey?: string | undefined;
  readonly webhookToken?: string | undefined;
};
