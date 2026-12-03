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
    // The address to paste in the company's Asaas account (Integrações → Webhooks); the token travels in a header, never here.
    readonly webhookUrl: string;
    readonly lastTestedAt: string | null;
    readonly lastTestStatus: PaymentConnectionTestStatus | null;
    readonly updatedAt: string;
  };

// What a "Testar" click proved: `isCandidate` means the typed key was tested and nothing was stored.
export type PaymentConnectionTestOutcome = PaymentConnection & {
  readonly test: { readonly status: PaymentConnectionTestStatus; readonly environment: PaymentConnectionEnvironment; readonly isCandidate: boolean };
};

export type SavePaymentConnectionInput = { readonly apiKey?: string; readonly webhookToken?: string };

export function fetchPaymentConnection(): Promise<PaymentConnection> {
  return request('/payments/connection');
}

export function savePaymentConnection(input: SavePaymentConnectionInput): Promise<PaymentConnection> {
  return request('/payments/connection', { method: 'PUT', body: input });
}

// With a key, the typed key is tested without being saved; without, the stored one.
export function testPaymentConnection(candidate?: { readonly apiKey: string }): Promise<PaymentConnectionTestOutcome> {
  return request('/payments/connection/test', { method: 'POST', ...(candidate ? { body: candidate } : {}) });
}

// The new token comes back in this answer only (the server keeps a sealed copy and never sends it again); generating again replaces the old one.
export function generatePaymentWebhookToken(): Promise<PaymentConnection & { readonly webhookToken: string }> {
  return request('/payments/connection/webhook-token', { method: 'POST' });
}

export function removePaymentConnection(): Promise<PaymentConnection> {
  return request('/payments/connection', { method: 'DELETE' });
}
