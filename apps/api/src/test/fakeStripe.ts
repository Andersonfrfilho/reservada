// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { signStripeWebhook } from '@adatechnology/stripe-payment-provider';

export const FAKE_STRIPE_SECRET_KEY = 'sk_test_FAKE-secret-key-for-tests-0001';
export const FAKE_STRIPE_PUBLISHABLE_KEY = 'pk_test_FAKE-publishable-key-for-tests-0001';
export const FAKE_STRIPE_WEBHOOK_SECRET = 'whsec_FAKE-webhook-secret-for-tests-0001';
export const FAKE_STRIPE_PIX_DATA = '00020126580014br.gov.bcb.pix0136FAKE-STRIPE-PIX-FOR-TESTS5204000053039865802BR';
export const FAKE_STRIPE_BOLETO_NUMBER = '34191.79001 01043.510047 91020.150008 5 99990000100000';
// A saved payment method the bank declines when it is confirmed.
export const FAKE_STRIPE_REFUSED_METHOD = 'pm_fake_refused';
// A saved payment method whose bank asks for 3DS.
export const FAKE_STRIPE_3DS_METHOD = 'pm_fake_3ds';

export type FakeStripeMode = 'ok' | 'down' | 'rejects';

type Intent = {
  id: string; amount: number; amount_received: number; currency: string; status: string; client_secret: string; livemode: false;
  metadata: Record<string, string>; payment_method_types: string[]; next_action: Record<string, unknown> | null; latest_charge: Record<string, unknown> | null;
  customer: string | null; setup_future_usage: string | null; payment_method: string | Record<string, unknown> | null; last_payment_error: Record<string, unknown> | null;
};
export type FakeStripeRequest = { readonly method: string; readonly path: string; readonly body: URLSearchParams; readonly authorization: string | null; readonly idempotencyKey: string | null };

const stripeError = (status: number, error: Record<string, unknown>) => Response.json({ error }, { status });
const nowSeconds = () => Math.floor(Date.now() / 1000);

// A local stand-in for the Stripe API (form-encoded writes): nothing reaches the internet. The stub fetch sends api.stripe.com here.
export function startFakeStripe() {
  const requests: FakeStripeRequest[] = [];
  const intents = new Map<string, Intent>();
  const byIdempotency = new Map<string, string>();
  const refunds = new Map<string, { id: string; amount: number; payment_intent: string; status: string; currency: string; created: number }>();
  const detached: string[] = [];
  let counter = 0;
  let isRefusingKey = false;
  let mode: FakeStripeMode = 'ok';
  let writeDelayMs = 0;
  let rejectMessage = 'invalid payer data';

  function chargeOf(intent: Intent, details: Record<string, unknown>): Record<string, unknown> {
    const fee = Math.round(intent.amount * 0.0399) + 39;
    return {
      id: `ch_${intent.id}`, amount_refunded: 0, refunded: false, disputed: false, billing_details: { email: null, name: null }, payment_method_details: details,
      balance_transaction: { fee, net: intent.amount - fee, available_on: nowSeconds() + 30 * 86_400 },
    };
  }

  function createIntent(body: URLSearchParams, key: string): Intent {
    counter += 1;
    const id = `pi_fake_${counter}`;
    const type = body.get('allowed_payment_method_types[0]') ?? 'card';
    const isConfirmed = body.get('confirm') === 'true';
    const nextAction = type === 'pix'
      ? { type: 'pix_display_qr_code', pix_display_qr_code: { data: FAKE_STRIPE_PIX_DATA, expires_at: nowSeconds() + 3600, image_url_png: 'https://example.invalid/qr.png', hosted_instructions_url: 'https://example.invalid/pix' } }
      : type === 'boleto' ? { type: 'boleto_display_details', boleto_display_details: { number: FAKE_STRIPE_BOLETO_NUMBER, pdf: `https://example.invalid/boleto/${id}.pdf`, hosted_voucher_url: `https://example.invalid/boleto/${id}`, expires_at: nowSeconds() + 3 * 86_400 } }
      : null;
    const intent: Intent = {
      id, amount: Number(body.get('amount')), amount_received: 0, currency: body.get('currency') ?? 'brl', status: isConfirmed && nextAction ? 'requires_action' : 'requires_payment_method',
      client_secret: `${id}_secret_fake`, livemode: false, payment_method_types: [type],
      metadata: { reference: body.get('metadata[reference]') ?? '', ada_charge_kind: body.get('metadata[ada_charge_kind]') ?? '' },
      next_action: isConfirmed ? nextAction : null, latest_charge: null, customer: null, setup_future_usage: null, payment_method: null, last_payment_error: null,
    };
    intents.set(id, intent);
    if (key) byIdempotency.set(key, id);
    return intent;
  }

  function markSucceeded(intent: Intent, details: Record<string, unknown>): void {
    intent.status = 'succeeded';
    intent.amount_received = intent.amount;
    intent.next_action = null;
    intent.latest_charge = chargeOf(intent, details);
  }

  // The read expands what the provider asks: the payment method object and the charge's balance transaction.
  function asRead(intent: Intent, url: URL): Intent {
    const expand = [...url.searchParams.entries()].filter(([key]) => key.startsWith('expand')).map(([, value]) => value);
    if (expand.includes('payment_method') && typeof intent.payment_method === 'string') {
      const methodId = intent.payment_method;
      return { ...intent, payment_method: { id: methodId, card: { brand: 'visa', last4: methodId === FAKE_STRIPE_3DS_METHOD ? '3184' : '4242', exp_month: 12, exp_year: 2034 } } };
    }
    return intent;
  }

  async function answer(request: Request, url: URL, body: URLSearchParams): Promise<Response> {
    const key = request.headers.get('idempotency-key') ?? '';
    if (url.pathname === '/v1/balance') return Response.json({ object: 'balance', available: [] });
    if (request.method === 'POST' && url.pathname === '/v1/customers') {
      counter += 1;
      return Response.json({ id: `cus_fake_${counter}`, object: 'customer' });
    }
    const detach = /^\/v1\/payment_methods\/([^/]+)\/detach$/.exec(url.pathname);
    if (detach?.[1]) {
      detached.push(decodeURIComponent(detach[1]));
      return Response.json({ id: detach[1], object: 'payment_method', customer: null });
    }
    if (request.method === 'POST' && url.pathname === '/v1/refunds') {
      const intent = intents.get(body.get('payment_intent') ?? '');
      if (!intent || intent.status !== 'succeeded') return stripeError(400, { type: 'invalid_request_error', code: 'charge_not_refundable', message: 'This PaymentIntent has not succeeded' });
      const existing = key ? refunds.get(key) : undefined;
      if (existing) return Response.json(existing);
      const amount = body.get('amount') ? Number(body.get('amount')) : intent.amount;
      const refund = { id: `re_fake_${refunds.size + 1}`, amount, payment_intent: intent.id, status: 'succeeded', currency: intent.currency, created: nowSeconds() };
      refunds.set(key || refund.id, refund);
      const charge = intent.latest_charge ?? {};
      const refunded = Number(charge['amount_refunded'] ?? 0) + amount;
      intent.latest_charge = { ...charge, amount_refunded: refunded, refunded: refunded >= intent.amount };
      return Response.json(refund);
    }
    if (request.method === 'POST' && url.pathname === '/v1/payment_intents') {
      const existing = byIdempotency.get(key);
      if (existing) return Response.json(intents.get(existing));
      return Response.json(createIntent(body, key));
    }
    const intentPath = /^\/v1\/payment_intents\/([^/]+)(\/cancel|\/confirm)?$/.exec(url.pathname);
    if (intentPath?.[1]) {
      const intent = intents.get(decodeURIComponent(intentPath[1]));
      if (!intent) return stripeError(404, { type: 'invalid_request_error', code: 'resource_missing', message: 'No such payment_intent' });
      if (request.method === 'GET') return Response.json(asRead(intent, url));
      if (intentPath[2] === '/cancel') {
        if (intent.status === 'succeeded') return stripeError(400, { type: 'invalid_request_error', code: 'payment_intent_unexpected_state', message: 'You cannot cancel this PaymentIntent because it has a status of succeeded.' });
        intent.status = 'canceled';
        return Response.json(intent);
      }
      if (intentPath[2] === '/confirm') {
        const method = body.get('payment_method') ?? '';
        intent.payment_method = method;
        if (method === FAKE_STRIPE_REFUSED_METHOD) {
          intent.last_payment_error = { code: 'card_declined' };
          return stripeError(402, { type: 'card_error', code: 'card_declined', message: 'Your card was declined.', payment_intent: intent });
        }
        if (method === FAKE_STRIPE_3DS_METHOD) {
          intent.status = 'requires_action';
          intent.next_action = { type: 'use_stripe_sdk' };
          return Response.json(intent);
        }
        markSucceeded(intent, { type: 'card', card: { brand: 'visa', last4: '4242' } });
        return Response.json(intent);
      }
      // Update: customer, saving the card, metadata.
      if (body.get('customer')) intent.customer = body.get('customer');
      if (body.get('setup_future_usage')) intent.setup_future_usage = body.get('setup_future_usage');
      for (const [name, value] of body.entries()) {
        const field = /^metadata\[(.+)\]$/.exec(name)?.[1];
        if (field) intent.metadata[field] = value;
      }
      return Response.json(intent);
    }
    return stripeError(404, { type: 'invalid_request_error', message: 'unknown route' });
  }

  const server = Bun.serve({
    port: 0,
    fetch: async (request) => {
      const url = new URL(request.url);
      const body = new URLSearchParams(request.method === 'POST' ? await request.text() : '');
      const authorization = request.headers.get('authorization');
      requests.push({ method: request.method, path: url.pathname, body, authorization, idempotencyKey: request.headers.get('idempotency-key') });
      if (isRefusingKey || authorization !== `Bearer ${FAKE_STRIPE_SECRET_KEY}`) return stripeError(401, { type: 'invalid_request_error', message: 'Invalid API Key provided' });
      if (mode === 'down') return stripeError(503, { type: 'api_error', message: 'unavailable' });
      if (mode === 'rejects' && request.method === 'POST') return stripeError(400, { type: 'invalid_request_error', code: 'parameter_invalid', message: rejectMessage });
      if (writeDelayMs > 0 && request.method === 'POST') await new Promise((resolve) => setTimeout(resolve, writeDelayMs));
      return answer(request, url, body);
    },
  });

  const intentOrThrow = (id: string): Intent => {
    const intent = intents.get(id);
    if (!intent) throw new Error(`no intent ${id}`);
    return intent;
  };

  return {
    requests,
    detached,
    fetch: (input: string, init?: RequestInit) => fetch(input.replace(/^https:\/\/api\.stripe\.com/, `http://localhost:${server.port}`), init),
    setRefusingKey: (value: boolean) => { isRefusingKey = value; },
    setMode: (next: FakeStripeMode) => { mode = next; },
    setWriteDelay: (milliseconds: number) => { writeDelayMs = milliseconds; },
    setRejectMessage: (message: string) => { rejectMessage = message; },
    intentOf: (reference: string) => [...intents.values()].find((intent) => intent.metadata['reference'] === reference),
    intentsOf: (reference: string) => [...intents.values()].filter((intent) => intent.metadata['reference'] === reference),
    intent: (id: string) => intents.get(id),
    // What happens when the guest pays in the page (card, Apple Pay or Google Pay), or pays the Pix or the boleto: the intent succeeds with the full amount, as the API then reads it.
    // `savedMethod` is the payment method Stripe keeps when the guest asked to save the card (a test may pick one the bank declines or sends to 3DS).
    pay: (id: string, wallet?: 'apple_pay' | 'google_pay', savedMethod?: string) => {
      const intent = intentOrThrow(id);
      const type = intent.payment_method_types[0] ?? 'card';
      markSucceeded(intent, type === 'card' ? { type: 'card', card: { brand: 'visa', last4: '4242', ...(wallet ? { wallet: { type: wallet } } : {}) } } : { type });
      // A card the guest asked to keep is attached to the intent's customer, as Stripe does with `setup_future_usage`.
      if (type === 'card' && intent.setup_future_usage) intent.payment_method = savedMethod ?? `pm_fake_saved_${id}`;
    },
    // The account received less than the intent's amount (a mismatch the verifier must refuse).
    underpay: (id: string, receivedCents: number) => { const intent = intentOrThrow(id); markSucceeded(intent, { type: intent.payment_method_types[0] ?? 'card' }); intent.amount_received = receivedCents; },
    // Somebody else's payment at the same account: a succeeded intent with a reference no charge of ours has.
    stranger: () => {
      const intent = createIntent(new URLSearchParams({ amount: '10000', currency: 'brl', 'allowed_payment_method_types[0]': 'card', 'metadata[reference]': `reservation:${crypto.randomUUID()}` }), '');
      markSucceeded(intent, { type: 'card' });
      return intent.id;
    },
    // The account says the payment was refunded or disputed (the provider re-reads it before believing a notice).
    refund: (id: string) => { const intent = intentOrThrow(id); intent.latest_charge = { ...(intent.latest_charge ?? {}), amount_refunded: intent.amount, refunded: true }; },
    dispute: (id: string) => { const intent = intentOrThrow(id); intent.latest_charge = { ...(intent.latest_charge ?? {}), disputed: true }; },
    // An expired Pix or boleto: back to `requires_payment_method` with an error.
    fail: (id: string) => { const intent = intentOrThrow(id); intent.status = 'requires_payment_method'; intent.last_payment_error = { code: 'payment_intent_payment_attempt_expired' }; intent.next_action = null; },
    signedEvent: (params: { readonly id: string; readonly type: string; readonly intentId: string; readonly secret?: string }) => {
      const rawBody = JSON.stringify({ id: params.id, object: 'event', type: params.type, livemode: false, created: nowSeconds(), data: { object: { id: params.intentId, object: 'payment_intent' } } });
      return { rawBody, signature: signStripeWebhook({ secret: params.secret ?? FAKE_STRIPE_WEBHOOK_SECRET, rawBody, timestamp: nowSeconds() }) };
    },
    clear: () => { requests.length = 0; detached.length = 0; },
    countOf: (method: string, path: string) => requests.filter((request) => request.method === method && request.path === path).length,
    lastBodyOf: (path: string) => requests.filter((request) => request.method === 'POST' && request.path === path).at(-1)?.body,
    stop: () => server.stop(true),
  };
}

export type FakeStripe = ReturnType<typeof startFakeStripe>;

// Connects the company to the fake Stripe account (keys, webhook secret, a passing test), as the owner does in the panel.
export async function connectFakeStripe(params: { readonly request: (options: { method: string; path: string; token?: string; body?: unknown }) => Promise<{ status: number; body: unknown }>; readonly ownerToken: string }): Promise<void> {
  const saved = await params.request({ method: 'PUT', path: '/v1/payments/stripe-connection', token: params.ownerToken, body: { secretKey: FAKE_STRIPE_SECRET_KEY, publishableKey: FAKE_STRIPE_PUBLISHABLE_KEY, webhookSecret: FAKE_STRIPE_WEBHOOK_SECRET } });
  if (saved.status !== 200) throw new Error(`stripe connection not saved: ${saved.status}`);
  const tested = await params.request({ method: 'POST', path: '/v1/payments/stripe-connection/test', token: params.ownerToken, body: {} });
  if (tested.status !== 200) throw new Error(`stripe connection not tested: ${tested.status}`);
}
