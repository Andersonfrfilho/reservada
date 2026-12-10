// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { request } from './http';

export type PaymentConnectionEnvironment = 'sandbox' | 'production';
export type PaymentConnectionTestStatus = 'valid' | 'rejected' | 'unreachable';

// Metadata only: the server never sends the secret key or the webhook secret (the publishable key is public by design).
export type StripeConnection =
  | { readonly isConfigured: false; readonly webhookUrl: string }
  | {
    readonly isConfigured: true;
    readonly environment: PaymentConnectionEnvironment;
    readonly publishableKey: string;
    readonly hasWebhookSecret: boolean;
    // Prefix and last 4 characters only (rk_test_••••abcd); the full secret key and webhook secret never leave the server.
    readonly secretKeyHint: string;
    readonly webhookSecretHint: string | null;
    // The address to register in the company's Stripe account (Desenvolvedores → Webhooks).
    readonly webhookUrl: string;
    readonly lastTestedAt: string | null;
    readonly lastTestStatus: PaymentConnectionTestStatus | null;
    readonly updatedAt: string;
  };

export type SaveStripeConnectionInput = { readonly secretKey?: string; readonly publishableKey?: string; readonly webhookSecret?: string };

export function fetchStripeConnection(): Promise<StripeConnection> {
  return request('/payments/stripe-connection');
}

export function saveStripeConnection(input: SaveStripeConnectionInput): Promise<StripeConnection> {
  return request('/payments/stripe-connection', { method: 'PUT', body: input });
}

export function testStripeConnection(): Promise<StripeConnection & { readonly test: { readonly status: PaymentConnectionTestStatus } }> {
  return request('/payments/stripe-connection/test', { method: 'POST' });
}

export function removeStripeConnection(): Promise<StripeConnection> {
  return request('/payments/stripe-connection', { method: 'DELETE' });
}
