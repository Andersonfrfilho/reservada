// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHmac, timingSafeEqual } from 'node:crypto';

export const MEDIA_FILE_PATH = '/v1/whatsapp/files';
export const MEDIA_URL_LIFETIME_SECONDS = 300;
const SIGNATURE_CONTEXT = 'whatsapp-media-url';

export type MediaDisposition = 'inline' | 'attachment';
export type MediaTokenClaims = { readonly key: string; readonly disposition: MediaDisposition; readonly filename?: string | undefined; readonly expiresAt: number };

// The context keeps a link signed for one kind of file from opening another (a WhatsApp media token never opens a payment receipt).
function sign(params: { readonly secret: string; readonly payload: string; readonly context?: string | undefined }): Buffer {
  return createHmac('sha256', `${params.secret}:${params.context ?? SIGNATURE_CONTEXT}`).update(params.payload).digest();
}

// Short-lived download link: the token carries the object key and its expiry, signed with a key only the server knows.
export function createMediaToken(params: { readonly secret: string; readonly claims: MediaTokenClaims; readonly context?: string | undefined }): string {
  const payload = Buffer.from(JSON.stringify(params.claims)).toString('base64url');
  return `${payload}.${sign({ secret: params.secret, payload, context: params.context }).toString('base64url')}`;
}

export function readMediaToken(params: { readonly secret: string; readonly token: string; readonly now: number; readonly context?: string | undefined }): MediaTokenClaims | undefined {
  const [payload, signature] = params.token.split('.');
  if (!payload || !signature) return undefined;
  const expected = sign({ secret: params.secret, payload, context: params.context });
  const received = Buffer.from(signature, 'base64url');
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) return undefined;
  try {
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as MediaTokenClaims;
    return claims.expiresAt > params.now ? claims : undefined;
  } catch {
    return undefined;
  }
}
