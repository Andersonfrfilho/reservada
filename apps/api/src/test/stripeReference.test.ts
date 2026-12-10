// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { buildStripeReference } from '@/modules/payments/stripeReference';

const charge = (providerPaymentId: string | null, providerChargeId: string | null) => ({ id: 'c1', purpose: 'full', status: 'pending', providerPaymentId, providerChargeId } as unknown as Parameters<typeof buildStripeReference>[0]['charge']);

describe('buildStripeReference', () => {
  test('links the PaymentIntent in the test dashboard', () => {
    expect(buildStripeReference({ charge: charge('pi_3Abc123', null), environment: 'test' })).toEqual({ provider: 'stripe', chargeId: 'c1', purpose: 'full', status: 'pending', paymentId: 'pi_3Abc123', dashboardUrl: 'https://dashboard.stripe.com/test/payments/pi_3Abc123' });
  });
  test('live mode has no /test/ and prefers the PaymentIntent over the charge id', () => {
    expect(buildStripeReference({ charge: charge('ch_1X', 'pi_9Z'), environment: 'live' }).dashboardUrl).toBe('https://dashboard.stripe.com/payments/pi_9Z');
  });
  test('no link without a connection, without an id, or for an id that is not a plain Stripe id', () => {
    expect(buildStripeReference({ charge: charge('pi_1A', null), environment: null }).dashboardUrl).toBeNull();
    expect(buildStripeReference({ charge: charge(null, null), environment: 'test' })).toMatchObject({ paymentId: null, dashboardUrl: null });
    expect(buildStripeReference({ charge: charge('pi_1/../evil', null), environment: 'test' }).dashboardUrl).toBeNull();
  });
});
