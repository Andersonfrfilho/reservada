// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { FetchLike } from '@adatechnology/asaas-payment-provider';

export type FakeAsaasRequest = { readonly method: string; readonly path: string; readonly query: Readonly<Record<string, string>>; readonly body: Record<string, unknown> | undefined };
// `ok`: answers like the account would; `down`: 503 on everything; `rejects`: 400 when a customer or payment is created.
export type FakeAsaasMode = 'ok' | 'down' | 'rejects';

type StoredPayment = { installment?: string; id: string; status: string; value: number; billingType: string; externalReference: string | null; dueDate: string; invoiceUrl: string; bankSlipUrl: string; paymentLink?: string; creditCard?: { creditCardNumber: string; creditCardBrand: string; creditCardToken: string } };
type StoredLink = { id: string; url: string; billingType: string; value: number; endDate: string; externalReference: string };

export const FAKE_PIX_PAYLOAD = '00020126580014br.gov.bcb.pix0136FAKE-PIX-COPY-AND-PASTE-FOR-TESTS5204000053039865802BR';
// A Luhn-valid number the fake card network refuses (the refusal text carries digits, which must never reach the guest).
export const FAKE_REFUSED_CARD = '4000000000000002';
// A saved-card token the fake card network refuses (the card was cancelled after it was saved).
export const FAKE_REFUSED_TOKEN = 'tok_refused';
export const FAKE_BOLETO_LINE = '34191.79001 01043.510047 91020.150008 5 99990000100000';
const JSON_HEADERS = { 'content-type': 'application/json;charset=utf-8' };

// A local stand-in for the Asaas API: nothing reaches the internet. The stub fetch rewrites the provider's fixed host to this server.
export function startFakeAsaas() {
  const requests: FakeAsaasRequest[] = [];
  const payments = new Map<string, StoredPayment>();
  // Refunds per payment, as Asaas lists them (the idempotency key travels in `description`).
  const refunds = new Map<string, { id: string; value: number; description: string; status: string }[]>();
  const links = new Map<string, StoredLink>();
  // Card purchases split in installments: like the real API, each payment carries only its own installment's value and the purchase is read at /installments/:id.
  const installments = new Map<string, { id: string; value: number; paymentValue: number; installmentCount: number }>();
  let customerCounter = 0;
  let mode: FakeAsaasMode = 'ok';
  let writeDelayMs = 0;
  let refusesDelete = false;
  const deletedIds: string[] = [];
  let rejectDescription = 'dados do cliente invalidos';

  const server = Bun.serve({
    port: 0,
    fetch: async (request) => {
      const url = new URL(request.url);
      const body = request.method === 'POST' ? ((await request.json()) as Record<string, unknown>) : undefined;
      const query = Object.fromEntries(url.searchParams.entries());
      requests.push({ method: request.method, path: url.pathname, query, body });
      if (mode === 'down') return Response.json({ errors: [{ code: 'unavailable', description: 'indisponivel' }] }, { status: 503 });
      const refundsOf = /^\/payments\/([^/]+)\/refunds$/.exec(url.pathname)?.[1];
      // An unknown payment answers 404 (the connection test reads the refunds of a made-up id); a known one lists its refunds.
      if (refundsOf !== undefined) return payments.has(refundsOf) ? Response.json({ data: refunds.get(refundsOf) ?? [] }) : new Response(null, { status: 404, headers: JSON_HEADERS });
      const refundOf = request.method === 'POST' ? /^\/payments\/([^/]+)\/refund$/.exec(url.pathname)?.[1] : undefined;
      if (refundOf !== undefined) return answerRefund({ paymentId: refundOf, body: body ?? {} });
      // An installment purchase is refunded as a whole (the real API refuses a refund on one installment of a card purchase); the refund shows on the first installment's list.
      const installmentRefundOf = request.method === 'POST' ? /^\/installments\/([^/]+)\/refund$/.exec(url.pathname)?.[1] : undefined;
      if (installmentRefundOf !== undefined) {
        const first = [...payments.values()].find((payment) => payment.installment === installmentRefundOf);
        const purchase = installments.get(installmentRefundOf);
        if (!first || !purchase) return new Response(null, { status: 404, headers: JSON_HEADERS });
        const list = refunds.get(first.id) ?? [];
        list.push({ id: `ref_fake_ins_${list.length + 1}`, value: typeof body?.['value'] === 'number' ? body['value'] : purchase.value, description: String(body?.['description'] ?? ''), status: 'DONE' });
        refunds.set(first.id, list);
        return Response.json(purchase);
      }
      if (request.method === 'GET') return answerRead({ pathname: url.pathname, query });
      if (request.method === 'DELETE') return answerDelete(url.pathname);
      if (mode === 'rejects') return Response.json({ errors: [{ code: 'invalid_object', description: rejectDescription }] }, { status: 400 });
      if (writeDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, writeDelayMs));
      return answerWrite({ pathname: url.pathname, body: body ?? {} });
    },
  });

  function answerRead(params: { readonly pathname: string; readonly query: Readonly<Record<string, string>> }): Response {
    const { pathname, query } = params;
    if (pathname === '/finance/balance') return Response.json({ balance: 0 });
    if (pathname === '/customers') return Response.json({ data: [] });
    if (pathname === '/payments') return Response.json({ data: [...payments.values()].filter((payment) => payment.externalReference === query['externalReference']).slice(0, 1) });
    if (pathname === '/paymentLinks') return Response.json({ data: [...links.values()].filter((link) => link.externalReference === query['externalReference']).slice(0, 1) });
    const payment = /^\/payments\/([^/]+)$/.exec(pathname);
    if (payment) return answerFound(payments.get(decodeURIComponent(payment[1] ?? '')));
    const installmentRead = /^\/installments\/([^/]+)$/.exec(pathname);
    if (installmentRead) { const found = installments.get(decodeURIComponent(installmentRead[1] ?? '')); return found ? Response.json(found) : new Response(null, { status: 404, headers: JSON_HEADERS }); }
    const link = /^\/paymentLinks\/([^/]+)$/.exec(pathname);
    if (link) return answerFound(links.get(decodeURIComponent(link[1] ?? '')));
    if (pathname.endsWith('/pixQrCode')) return Response.json({ payload: FAKE_PIX_PAYLOAD, encodedImage: 'iVBORw0KGgoFAKE', expirationDate: '2099-01-01 23:59:59' });
    if (pathname.endsWith('/identificationField')) return Response.json({ identificationField: FAKE_BOLETO_LINE, barCode: '34199999000010000017900104351004791020150000' });
    return new Response(null, { status: 404, headers: JSON_HEADERS });
  }

  // An id the account does not hold is a bare 404 (no error body), like the real API.
  function answerFound(found: StoredPayment | StoredLink | undefined): Response {
    return found ? Response.json(found) : new Response(null, { status: 404, headers: JSON_HEADERS });
  }

  // Deleting a payment or a link is how the provider cancels it; `refusesDelete` answers like a payment that was already paid.
  function answerDelete(pathname: string): Response {
    if (refusesDelete) return Response.json({ errors: [{ code: 'invalid_action', description: 'cobranca ja paga' }] }, { status: 400 });
    const id = pathname.split('/').at(-1) ?? '';
    deletedIds.push(id);
    return Response.json({ deleted: true, id });
  }

  function answerRefund(params: { readonly paymentId: string; readonly body: Record<string, unknown> }): Response {
    const payment = payments.get(params.paymentId);
    if (!payment) return new Response(null, { status: 404, headers: JSON_HEADERS });
    const list = refunds.get(params.paymentId) ?? [];
    const value = typeof params.body['value'] === 'number' ? params.body['value'] : payment.value;
    list.push({ id: `ref_fake_${list.length + 1}_${params.paymentId}`, value, description: String(params.body['description'] ?? ''), status: 'DONE' });
    refunds.set(params.paymentId, list);
    return Response.json(payment);
  }

  function answerWrite(params: { readonly pathname: string; readonly body: Record<string, unknown> }): Response {
    const { pathname, body } = params;
    if (pathname === '/customers') {
      customerCounter += 1;
      return Response.json({ id: `cus_fake_${customerCounter}` });
    }
    if (pathname === '/payments') {
      const card = body['creditCard'] as Record<string, unknown> | undefined;
      if (card && card['number'] === FAKE_REFUSED_CARD) return Response.json({ errors: [{ code: 'invalid_creditCard', description: 'Transação não autorizada. Cartão 4000 0000 0000 0002 recusado pelo emissor.' }] }, { status: 400 });
      const id = `pay_fake_${payments.size + 1}`;
      const cardToken = typeof body['creditCardToken'] === 'string' ? body['creditCardToken'] : undefined;
      if (cardToken === FAKE_REFUSED_TOKEN) return Response.json({ errors: [{ code: 'invalid_creditCard', description: 'Transação não autorizada pelo emissor.' }] }, { status: 400 });
      // Like the real API, a card payment brings the token back (the brand and last 4 digits of what was typed, or of the token's card).
      const creditCard = card ? { creditCardNumber: String(card['number']).slice(-4), creditCardBrand: 'MASTERCARD', creditCardToken: `tok_fake_${String(card['number']).slice(-4)}_${payments.size + 1}` }
        : cardToken ? { creditCardNumber: '8829', creditCardBrand: 'MASTERCARD', creditCardToken: cardToken } : undefined;
      const installmentCount = typeof body['installmentCount'] === 'number' ? body['installmentCount'] : 1;
      const installmentId = installmentCount > 1 ? `ins_fake_${installments.size + 1}` : undefined;
      const totalValue = Number(body['totalValue'] ?? body['value']);
      if (installmentId) installments.set(installmentId, { id: installmentId, value: totalValue, paymentValue: Math.round((totalValue / installmentCount) * 100) / 100, installmentCount });
      const payment: StoredPayment = {
        ...(creditCard ? { creditCard } : {}),
        ...(installmentId ? { installment: installmentId } : {}),
        id, status: card || cardToken ? 'CONFIRMED' : 'PENDING', value: installmentId ? Math.round((totalValue / installmentCount) * 100) / 100 : Number(body['value']), billingType: String(body['billingType']), externalReference: String(body['externalReference']), dueDate: String(body['dueDate']),
        invoiceUrl: `https://sandbox.asaas.test/i/${id}`, bankSlipUrl: `https://sandbox.asaas.test/b/${id}.pdf`,
      };
      payments.set(id, payment);
      return Response.json(payment);
    }
    if (pathname === '/paymentLinks') {
      const id = `lnk_fake_${links.size + 1}`;
      const link: StoredLink = { id, url: `https://sandbox.asaas.test/c/${id}`, billingType: String(body['billingType']), value: Number(body['value']), endDate: String(body['endDate']), externalReference: String(body['externalReference']) };
      links.set(id, link);
      return Response.json(link);
    }
    return new Response(null, { status: 404, headers: JSON_HEADERS });
  }

  const fetch: FetchLike = (input, init) => globalThis.fetch(input.replace(/^https:\/\/[^/]+\/v3/, `http://localhost:${server.port}`), init);
  return {
    fetch, requests, deletedIds,
    setMode: (next: FakeAsaasMode) => { mode = next; },
    setRejectDescription: (description: string) => { rejectDescription = description; },
    // A payment the provider already holds (a call whose answer was lost): the reference is what the lookup finds it by.
    seedPayment: (externalReference: string, value: number) => { const id = `pay_seeded_${payments.size + 1}`; payments.set(id, { id, status: 'PENDING', value, billingType: 'PIX', externalReference, dueDate: '2099-01-01', invoiceUrl: `https://sandbox.asaas.test/i/${id}`, bankSlipUrl: `https://sandbox.asaas.test/b/${id}.pdf` }); },
    // The account's own word on a payment: what the verification asks before it believes a notice. A created payment stays PENDING until a test says otherwise.
    markPaid: (paymentId: string, status = 'RECEIVED', value?: number) => { const payment = payments.get(paymentId); if (!payment) return; payment.status = status; if (value !== undefined) payment.value = value; },
    // A card-link payment: its own id, tied to the link (and, like the real API may do, optionally carrying no reference of its own).
    seedLinkPayment: (params: { readonly linkId: string; readonly value: number; readonly status: string }): string => {
      const id = `pay_link_${payments.size + 1}`;
      payments.set(id, { id, status: params.status, value: params.value, billingType: 'CREDIT_CARD', externalReference: null, dueDate: '2099-01-01', invoiceUrl: `https://sandbox.asaas.test/i/${id}`, bankSlipUrl: '', paymentLink: params.linkId });
      return id;
    },
    linkIds: () => [...links.keys()],
    setRefusesDelete: (value: boolean) => { refusesDelete = value; },
    setWriteDelay: (milliseconds: number) => { writeDelayMs = milliseconds; },
    clear: () => { requests.length = 0; deletedIds.length = 0; },
    countOf: (method: string, path: string) => requests.filter((request) => request.method === method && request.path === path).length,
    lastBodyOf: (path: string) => requests.filter((request) => request.method === 'POST' && request.path === path).at(-1)?.body,
    stop: () => server.stop(true),
  };
}

export type FakeAsaas = ReturnType<typeof startFakeAsaas>;
