// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request } from './http';

export type PaymentConnectionEnvironment = 'sandbox' | 'production';
export type PaymentConnectionTestStatus = 'valid' | 'rejected' | 'unreachable';

// Metadata only: the server never sends the key or the webhook token.
export type PaymentConnection =
  | { readonly isConfigured: false }
  | {
    readonly isConfigured: true;
    readonly provider: 'asaas';
    readonly environment: PaymentConnectionEnvironment;
    readonly hasWebhookToken: boolean;
    readonly lastTestedAt: string | null;
    readonly lastTestStatus: PaymentConnectionTestStatus | null;
    readonly updatedAt: string;
  };

export type SavePaymentConnectionInput = { readonly apiKey?: string; readonly webhookToken?: string };

export function fetchPaymentConnection(): Promise<PaymentConnection> {
  return request('/payments/connection');
}

export function savePaymentConnection(input: SavePaymentConnectionInput): Promise<PaymentConnection> {
  return request('/payments/connection', { method: 'PUT', body: input });
}

export function testPaymentConnection(): Promise<PaymentConnection> {
  return request('/payments/connection/test', { method: 'POST' });
}

export function removePaymentConnection(): Promise<PaymentConnection> {
  return request('/payments/connection', { method: 'DELETE' });
}
