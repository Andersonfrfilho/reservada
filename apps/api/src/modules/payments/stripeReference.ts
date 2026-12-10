// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { StoredCharge } from '@adatechnology/payment-module';

import type { StripeChargeReference } from './reservationCharge.types';

const STRIPE_ID_PATTERN = /^(pi|ch|py)_[A-Za-z0-9]+$/;

// The id Stripe's dashboard opens at /payments/<id>: the PaymentIntent (pi_), else the charge (ch_). Never built from anything that is not a plain Stripe id.
export function buildStripeReference(params: { readonly charge: Pick<StoredCharge, 'id' | 'purpose' | 'status' | 'providerPaymentId' | 'providerChargeId'>; readonly environment: 'test' | 'live' | null }): StripeChargeReference {
  const ids = [params.charge.providerPaymentId, params.charge.providerChargeId].filter((value): value is string => typeof value === 'string' && STRIPE_ID_PATTERN.test(value));
  const paymentId = ids.find((value) => value.startsWith('pi_')) ?? ids[0] ?? null;
  const base = params.environment === null ? null : `https://dashboard.stripe.com/${params.environment === 'test' ? 'test/' : ''}payments/`;
  return { provider: 'stripe', chargeId: params.charge.id, purpose: params.charge.purpose, status: params.charge.status, paymentId, dashboardUrl: base !== null && paymentId !== null ? `${base}${paymentId}` : null };
}

const ASAAS_ID_PATTERN = /^pay_[A-Za-z0-9_-]+$/;

// The Asaas payment id (pay_…) and the link that opens it in the company's Asaas account (sandbox or production). Never built from anything that is not a plain Asaas id.
export function buildAsaasReference(params: { readonly charge: Pick<StoredCharge, 'id' | 'purpose' | 'status' | 'providerPaymentId' | 'providerChargeId'>; readonly environment: 'sandbox' | 'production' | null }): StripeChargeReference {
  const paymentId = [params.charge.providerPaymentId, params.charge.providerChargeId].find((value): value is string => typeof value === 'string' && ASAAS_ID_PATTERN.test(value)) ?? null;
  const host = params.environment === 'sandbox' ? 'https://sandbox.asaas.com' : params.environment === 'production' ? 'https://www.asaas.com' : null;
  return { provider: 'asaas', chargeId: params.charge.id, purpose: params.charge.purpose, status: params.charge.status, paymentId, dashboardUrl: host !== null && paymentId !== null ? `${host}/i/${paymentId.slice('pay_'.length)}` : null };
}
