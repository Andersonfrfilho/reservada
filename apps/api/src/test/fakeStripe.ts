// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { signStripeWebhook } from '@adatechnology/stripe-payment-provider';

export const FAKE_STRIPE_SECRET_KEY = 'sk_test_FAKE-secret-key-for-tests-0001';
export const FAKE_STRIPE_PUBLISHABLE_KEY = 'pk_test_FAKE-publishable-key-for-tests-0001';
export const FAKE_STRIPE_WEBHOOK_SECRET = 'whsec_FAKE-webhook-secret-for-tests-0001';
export const FAKE_STRIPE_PIX_DATA = '00020126580014br.gov.bcb.pix0136FAKE-STRIPE-PIX-FOR-TESTS5204000053039865802BR';

type Intent = {
  id: string; amount: number; amount_received: number; currency: string; status: string; client_secret: string; livemode: false;
  metadata: Record<string, string>; payment_method_types: string[]; next_action: Record<string, unknown> | null; latest_charge: Record<string, unknown> | null;
};
export type FakeStripeRequest = { readonly method: string; readonly path: string; readonly body: URLSearchParams; readonly authorization: string | null; readonly idempotencyKey: string | null };

// A local stand-in for the Stripe API (form-encoded writes, PaymentIntents only): nothing reaches the internet. The stub fetch sends api.stripe.com here.
export function startFakeStripe() {
  const requests: FakeStripeRequest[] = [];
  const intents = new Map<string, Intent>();
  const byIdempotency = new Map<string, string>();
  let counter = 0;
  let isRefusingKey = false;

  const server = Bun.serve({
    port: 0,
    fetch: async (request) => {
      const url = new URL(request.url);
      const body = new URLSearchParams(request.method === 'POST' ? await request.text() : '');
      const authorization = request.headers.get('authorization');
      requests.push({ method: request.method, path: url.pathname, body, authorization, idempotencyKey: request.headers.get('idempotency-key') });
      if (isRefusingKey || authorization !== `Bearer ${FAKE_STRIPE_SECRET_KEY}`) return Response.json({ error: { type: 'invalid_request_error', message: 'Invalid API Key provided' } }, { status: 401 });
      if (url.pathname === '/v1/balance') return Response.json({ object: 'balance', available: [] });
      if (request.method === 'POST' && url.pathname === '/v1/payment_intents') {
        const key = request.headers.get('idempotency-key') ?? '';
        const existing = byIdempotency.get(key);
        if (existing) return Response.json(intents.get(existing));
        counter += 1;
        const id = `pi_fake_${counter}`;
        const type = body.get('payment_method_types[0]') ?? 'card';
        const isPix = type === 'pix';
        const intent: Intent = {
          id, amount: Number(body.get('amount')), amount_received: 0, currency: body.get('currency') ?? 'brl', status: isPix ? 'requires_action' : 'requires_payment_method',
          client_secret: `${id}_secret_fake`, livemode: false, payment_method_types: [type],
          metadata: { reference: body.get('metadata[reference]') ?? '', ada_charge_kind: body.get('metadata[ada_charge_kind]') ?? '' },
          next_action: isPix ? { type: 'pix_display_qr_code', pix_display_qr_code: { data: FAKE_STRIPE_PIX_DATA, expires_at: Math.floor(Date.now() / 1000) + 3600, image_url_png: 'https://example.invalid/qr.png' } } : null,
          latest_charge: null,
        };
        intents.set(id, intent);
        byIdempotency.set(key, id);
        return Response.json(intent);
      }
      const intentId = /^\/v1\/payment_intents\/([^/]+)(\/cancel)?$/.exec(url.pathname);
      if (intentId?.[1]) {
        const intent = intents.get(decodeURIComponent(intentId[1]));
        if (!intent) return Response.json({ error: { type: 'invalid_request_error', code: 'resource_missing' } }, { status: 404 });
        if (intentId[2]) intent.status = 'canceled';
        return Response.json(intent);
      }
      return Response.json({ error: { type: 'invalid_request_error', message: 'unknown route' } }, { status: 404 });
    },
  });

  return {
    requests,
    fetch: (input: string, init?: RequestInit) => fetch(input.replace(/^https:\/\/api\.stripe\.com/, `http://localhost:${server.port}`), init),
    setRefusingKey: (value: boolean) => { isRefusingKey = value; },
    intentOf: (reference: string) => [...intents.values()].find((intent) => intent.metadata['reference'] === reference),
    // What happens when the guest pays in the page (card, Apple Pay or Google Pay): the intent succeeds with the full amount, as the API then reads it.
    pay: (id: string, wallet?: 'apple_pay' | 'google_pay') => {
      const intent = intents.get(id);
      if (!intent) throw new Error(`no intent ${id}`);
      intent.status = 'succeeded';
      intent.amount_received = intent.amount;
      intent.next_action = null;
      intent.latest_charge = {
        id: `ch_${id}`, amount_refunded: 0, disputed: false, billing_details: { email: null, name: null },
        payment_method_details: { type: 'card', card: { brand: 'visa', last4: '4242', ...(wallet ? { wallet: { type: wallet } } : {}) } },
        balance_transaction: { fee: Math.round(intent.amount * 0.0399) + 39, net: intent.amount - (Math.round(intent.amount * 0.0399) + 39), available_on: Math.floor(Date.now() / 1000) + 30 * 86_400 },
      };
    },
    signedEvent: (params: { readonly id: string; readonly type: string; readonly intentId: string; readonly secret?: string }) => {
      const rawBody = JSON.stringify({ id: params.id, object: 'event', type: params.type, livemode: false, created: Math.floor(Date.now() / 1000), data: { object: { id: params.intentId, object: 'payment_intent' } } });
      return { rawBody, signature: signStripeWebhook({ secret: params.secret ?? FAKE_STRIPE_WEBHOOK_SECRET, rawBody, timestamp: Math.floor(Date.now() / 1000) }) };
    },
    stop: () => server.stop(true),
  };
}
