// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { z } from 'zod';

import { ATTRIBUTION_CODE_LENGTH } from './marketing.constant';

const EVENT_ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/;
const COOKIE_VALUE_PATTERN = /^[A-Za-z0-9._-]{1,200}$/;

// Optional on every conversion request of the site; an old client simply omits them. Consent defaults to "no".
export const marketingFieldsShape = {
  marketingEventId: z.string().trim().regex(EVENT_ID_PATTERN, 'Identificador inválido').optional(),
  attributionCode: z.string().trim().length(ATTRIBUTION_CODE_LENGTH).optional(),
  adsConsent: z.literal(true).optional(),
  metaBrowserId: z.string().trim().regex(COOKIE_VALUE_PATTERN).optional(),
  metaClickId: z.string().trim().regex(COOKIE_VALUE_PATTERN).optional(),
};

export const marketingFieldsSchema = z.object(marketingFieldsShape);
export type MarketingFieldsInput = z.output<typeof marketingFieldsSchema>;

// Separates the marketing keys from the rest of a request body, so they never reach the domain services.
export function splitMarketing<TBody extends MarketingFieldsInput>(body: TBody): { readonly fields: Omit<TBody, keyof MarketingFieldsInput>; readonly marketing: MarketingFieldsInput } {
  const { marketingEventId, attributionCode, adsConsent, metaBrowserId, metaClickId, ...fields } = body;
  return { fields, marketing: { marketingEventId, attributionCode, adsConsent, metaBrowserId, metaClickId } };
}
