// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHmac, timingSafeEqual } from 'node:crypto';

import { MAIL_ASSET_TTL_SECONDS } from './mail.constant';

export const MAIL_ASSET_KIND = { LOGO: 'logo', CALENDAR: 'calendar', PREVIEW: 'preview', TEMPLATE_PREVIEW: 'template-preview', INVOICE_PDF: 'invoice-pdf', INVOICE_XML: 'invoice-xml' } as const;
export type MailAssetKind = (typeof MAIL_ASSET_KIND)[keyof typeof MAIL_ASSET_KIND];

const SIGNATURE_PURPOSE = 'reservada-mail-asset';

function sign(params: { readonly secret: string; readonly kind: MailAssetKind; readonly id: string; readonly expiresAt: number }): string {
  return createHmac('sha256', params.secret).update(`${SIGNATURE_PURPOSE}:${params.kind}:${params.id}:${params.expiresAt}`).digest('hex');
}

// Short-lived signed URL the e-mail driver downloads at send time; it proves the server issued it, nothing else.
export function buildMailAssetUrl(params: { readonly secret: string; readonly baseUrl: string; readonly kind: MailAssetKind; readonly id: string; readonly now?: Date; readonly ttlSeconds?: number }): string {
  const expiresAt = Math.floor((params.now ?? new Date()).getTime() / 1000) + (params.ttlSeconds ?? MAIL_ASSET_TTL_SECONDS);
  const signature = sign({ secret: params.secret, kind: params.kind, id: params.id, expiresAt });
  return `${params.baseUrl.replace(/\/$/, '')}/v1/mail-assets/${params.kind}/${params.id}?exp=${expiresAt}&sig=${signature}`;
}

export function isValidMailAssetSignature(params: { readonly secret: string; readonly kind: MailAssetKind; readonly id: string; readonly expiresAt: number; readonly signature: string; readonly now?: Date }): boolean {
  if (params.expiresAt < Math.floor((params.now ?? new Date()).getTime() / 1000)) return false;
  const expected = Buffer.from(sign(params), 'hex');
  const received = Buffer.from(params.signature, 'hex');
  return expected.length === received.length && timingSafeEqual(expected, received);
}
