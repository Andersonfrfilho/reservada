// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const PAYMENT_PROVIDER = { ASAAS: 'asaas', STRIPE: 'stripe' } as const;
export type PaymentProviderName = (typeof PAYMENT_PROVIDER)[keyof typeof PAYMENT_PROVIDER];

export const PAYMENT_ENVIRONMENT = { SANDBOX: 'sandbox', PRODUCTION: 'production' } as const;
export type PaymentEnvironment = (typeof PAYMENT_ENVIRONMENT)[keyof typeof PAYMENT_ENVIRONMENT];

// `valid`: the provider accepted the key; `rejected`: it answered 401/403; `unreachable`: no reliable answer (network, 5xx, timeout).
export const PAYMENT_CONNECTION_TEST_STATUS = { VALID: 'valid', REJECTED: 'rejected', UNREACHABLE: 'unreachable' } as const;
export type PaymentConnectionTestStatus = (typeof PAYMENT_CONNECTION_TEST_STATUS)[keyof typeof PAYMENT_CONNECTION_TEST_STATUS];

export const PAYMENT_API_KEY_AAD_PREFIX = 'payment-connection:api-key:v1:';
export const PAYMENT_WEBHOOK_TOKEN_AAD_PREFIX = 'payment-connection:webhook-token:v1:';
export const STRIPE_SECRET_KEY_AAD_PREFIX = 'stripe-connection:secret-key:v1:';
export const STRIPE_WEBHOOK_SECRET_AAD_PREFIX = 'stripe-connection:webhook-secret:v1:';

// What the site can charge through Stripe; whatever is not listed stays with Asaas. `card` is the Payment Element: card, Apple Pay and Google Pay.
export const STRIPE_METHOD = { CARD: 'card', PIX: 'pix', BOLETO: 'boleto' } as const;
export type StripeMethod = (typeof STRIPE_METHOD)[keyof typeof STRIPE_METHOD];
export const DEFAULT_STRIPE_METHODS: readonly StripeMethod[] = [STRIPE_METHOD.CARD];

export const WEBHOOK_TOKEN_MINIMUM_LENGTH = 32;
export const WEBHOOK_TOKEN_RANDOM_BYTES = 32;
export const SECRET_MAXIMUM_LENGTH = 200;

// An id the provider never issues: the credential test reads it and only needs to see whether the key is accepted.
export const CREDENTIAL_PROBE_PAYMENT_ID = 'pay_credential_probe';
export const CREDENTIAL_PROBE_IDEMPOTENCY_KEY = 'credential-probe';
