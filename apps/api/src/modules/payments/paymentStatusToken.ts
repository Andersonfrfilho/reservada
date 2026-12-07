// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHmac, timingSafeEqual } from 'node:crypto';

const PURPOSE = 'reservada-payment-status';
export const PAYMENT_STATUS_TOKEN_TTL_SECONDS = 4 * 60 * 60;

function sign(params: { readonly secret: string; readonly reservationId: string; readonly expiresAt: number }): string {
  return createHmac('sha256', params.secret).update(`${PURPOSE}:${params.reservationId}:${params.expiresAt}`).digest('hex');
}

// What the site that just made a hold keeps to ask "was it paid?" without a login: it proves the server issued it for this one reservation, for a few hours, and reads nothing else.
export function buildPaymentStatusToken(params: { readonly secret: string; readonly reservationId: string; readonly now?: Date }): string {
  const expiresAt = Math.floor((params.now ?? new Date()).getTime() / 1000) + PAYMENT_STATUS_TOKEN_TTL_SECONDS;
  return `${expiresAt}.${sign({ secret: params.secret, reservationId: params.reservationId, expiresAt })}`;
}

export function isValidPaymentStatusToken(params: { readonly secret: string; readonly reservationId: string; readonly token: string; readonly now?: Date }): boolean {
  // Exactly `<seconds>.<64 hex>`: Buffer's hex decoding would otherwise ignore trailing junk and accept more than one spelling of a token.
  const match = /^(\d{1,12})\.([0-9a-f]{64})$/.exec(params.token);
  if (!match) return false;
  const [, expiry, signature] = match;
  const expiresAt = Number(expiry);
  if (!Number.isInteger(expiresAt) || signature === undefined || expiresAt < Math.floor((params.now ?? new Date()).getTime() / 1000)) return false;
  const expected = Buffer.from(sign({ secret: params.secret, reservationId: params.reservationId, expiresAt }), 'hex');
  const received = Buffer.from(signature, 'hex');
  return expected.length === received.length && timingSafeEqual(expected, received);
}
