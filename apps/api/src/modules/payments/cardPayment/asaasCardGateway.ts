// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { ASAAS_API_URL, type AsaasProviderConfig } from '@adatechnology/asaas-payment-provider';
import { z } from 'zod';

// Card data lives only in this call: it is never stored, logged, put in a job or echoed back. The SDK's provider has no "pay with the card typed on the site"
// (only a link or a token), so this file talks to the Asaas API directly, like the payment verifier does. Follow-up for the SDK: move it there.

export type CardData = { readonly holderName: string; readonly number: string; readonly expiryMonth: string; readonly expiryYear: string; readonly cvv: string };
export type CardHolder = { readonly name: string; readonly email: string; readonly document: string; readonly postalCode: string; readonly addressNumber: string; readonly phone: string };
export type CardPaymentResult = { readonly outcome: 'approved' | 'analysis'; readonly paymentId: string };

// A refusal from the card network or Asaas's own checks: what the guest reads (already without numbers), so they can fix the card or choose another way.
export class CardRefusedError extends Error {
  constructor(readonly guestMessage: string) {
    super('card payment refused by the provider');
    this.name = 'CardRefusedError';
  }
}
// Asaas could not be reached, or answered something unknown: the card may or may not have been charged, so the caller looks before trying again.
export class CardPaymentUnavailableError extends Error {
  constructor(summary: string) {
    super(`card payment could not be completed: ${summary}`);
    this.name = 'CardPaymentUnavailableError';
  }
}

const CARD_TIMEOUT_MS = 60_000;
const LOOKUP_TIMEOUT_MS = 15_000;
const PAID = new Set(['CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH']);
const IN_ANALYSIS = new Set(['AWAITING_RISK_ANALYSIS']);
const DEFAULT_REFUSAL = 'O pagamento não foi aprovado. Confira os dados do cartão ou use outro cartão.';
const MAX_MESSAGE_LENGTH = 200;
const paymentSchema = z.object({ id: z.string(), status: z.string().nullish() });
const listSchema = z.object({ data: z.array(paymentSchema) });
const customerListSchema = z.object({ data: z.array(z.object({ id: z.string() })) });
const errorSchema = z.object({ errors: z.array(z.object({ description: z.string().nullish() })).optional() });

// Asaas's text can be shown, but never with digits that could be part of the card or the document.
export function guestRefusalMessage(description: string | null | undefined): string {
  const text = (description ?? '').replace(/\d[\d\s.-]{3,}\d/g, '').replace(/\s+/g, ' ').trim();
  return text.length < 8 ? DEFAULT_REFUSAL : text.slice(0, MAX_MESSAGE_LENGTH);
}

// Brazilian phone without the country code (Asaas wants DDD + number).
const phoneOf = (value: string): string => {
  const digits = value.replace(/\D/g, '');
  return (digits.length === 12 || digits.length === 13) && digits.startsWith('55') ? digits.slice(2) : digits;
};
const todayInBrasilia = (now: Date): string => new Date(now.getTime() - 3 * 3_600_000).toISOString().slice(0, 10);

export function createAsaasCardGateway(config: AsaasProviderConfig) {
  const doFetch = config.fetch ?? globalThis.fetch;
  const base = ASAAS_API_URL[config.environment];
  const headers = { access_token: config.apiKey, accept: 'application/json', 'content-type': 'application/json' };

  async function call(params: { readonly method: string; readonly path: string; readonly body?: unknown; readonly timeoutMs: number }): Promise<Response> {
    try {
      return await doFetch(`${base}${params.path}`, { method: params.method, headers, signal: AbortSignal.timeout(params.timeoutMs), ...(params.body === undefined ? {} : { body: JSON.stringify(params.body) }) });
    } catch {
      throw new CardPaymentUnavailableError('network failure or timeout');
    }
  }

  async function readJson<T>(response: Response, schema: z.ZodType<T>): Promise<T> {
    const parsed = schema.safeParse(await response.json().catch(() => undefined));
    if (!parsed.success) throw new CardPaymentUnavailableError('unexpected answer');
    return parsed.data;
  }

  return {
    // A payment already made for this charge (an answer lost on the way back): it is believed instead of charging the card again.
    async findPaid(externalReference: string): Promise<CardPaymentResult | undefined> {
      const response = await call({ method: 'GET', path: `/payments?externalReference=${encodeURIComponent(externalReference)}&billingType=CREDIT_CARD&limit=10`, timeoutMs: LOOKUP_TIMEOUT_MS });
      if (!response.ok) throw new CardPaymentUnavailableError(`provider answered ${response.status}`);
      const found = (await readJson(response, listSchema)).data.find((payment) => PAID.has(payment.status ?? '') || IN_ANALYSIS.has(payment.status ?? ''));
      return found ? { outcome: PAID.has(found.status ?? '') ? 'approved' : 'analysis', paymentId: found.id } : undefined;
    },

    async findOrCreateCustomer(holder: CardHolder): Promise<string> {
      const found = await call({ method: 'GET', path: `/customers?cpfCnpj=${encodeURIComponent(holder.document)}&limit=1`, timeoutMs: LOOKUP_TIMEOUT_MS });
      if (!found.ok) throw new CardPaymentUnavailableError(`provider answered ${found.status}`);
      const existing = (await readJson(found, customerListSchema)).data[0];
      if (existing) return existing.id;
      const created = await call({ method: 'POST', path: '/customers', timeoutMs: LOOKUP_TIMEOUT_MS, body: { name: holder.name, cpfCnpj: holder.document, email: holder.email, mobilePhone: phoneOf(holder.phone), notificationDisabled: true } });
      if (created.status === 400) throw new CardRefusedError(guestRefusalMessage((await readJson(created, errorSchema)).errors?.[0]?.description));
      if (!created.ok) throw new CardPaymentUnavailableError(`provider answered ${created.status}`);
      return (await readJson(created, z.object({ id: z.string() }))).id;
    },

    // Creates and charges in one call (Asaas: a refused card leaves no payment behind). Not idempotent: the caller looks with `findPaid` first.
    async pay(params: { readonly customerId: string; readonly amountCents: number; readonly description: string; readonly externalReference: string; readonly card: CardData; readonly holder: CardHolder; readonly payerIp: string; readonly now: Date }): Promise<CardPaymentResult> {
      const { card, holder } = params;
      const response = await call({
        method: 'POST', path: '/payments', timeoutMs: CARD_TIMEOUT_MS,
        body: {
          customer: params.customerId, billingType: 'CREDIT_CARD', value: params.amountCents / 100, dueDate: todayInBrasilia(params.now), description: params.description, externalReference: params.externalReference,
          creditCard: { holderName: card.holderName, number: card.number, expiryMonth: card.expiryMonth, expiryYear: card.expiryYear, ccv: card.cvv },
          creditCardHolderInfo: { name: holder.name, email: holder.email, cpfCnpj: holder.document, postalCode: holder.postalCode, addressNumber: holder.addressNumber, phone: phoneOf(holder.phone), mobilePhone: phoneOf(holder.phone) },
          remoteIp: params.payerIp,
        },
      });
      if (response.status === 400) throw new CardRefusedError(guestRefusalMessage((await readJson(response, errorSchema)).errors?.[0]?.description));
      if (!response.ok) throw new CardPaymentUnavailableError(`provider answered ${response.status}`);
      const payment = await readJson(response, paymentSchema);
      if (PAID.has(payment.status ?? '')) return { outcome: 'approved', paymentId: payment.id };
      if (IN_ANALYSIS.has(payment.status ?? '') || payment.status === 'PENDING') return { outcome: 'analysis', paymentId: payment.id };
      throw new CardRefusedError(DEFAULT_REFUSAL);
    },

    // The card link this charge was born with: once the card is paid on the site, nobody should be able to pay it again through the link. Best effort.
    async removeLink(linkId: string): Promise<void> {
      await call({ method: 'DELETE', path: `/paymentLinks/${encodeURIComponent(linkId)}`, timeoutMs: LOOKUP_TIMEOUT_MS }).catch(() => undefined);
    },
  };
}
export type AsaasCardGateway = ReturnType<typeof createAsaasCardGateway>;
