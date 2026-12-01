// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { publicApi } from '../api/publicApi';

import { COOKIE_CONSENT_STORAGE_KEY } from './constants';
import { readSessionStorage, readStorage, writeSessionStorage } from './safeStorage';
import { isTrackingAllowed, type CookieConsentChoice } from './trackingConsent';

export const ATTRIBUTION_STORAGE_KEY = 'reservada:attribution';
export const ATTRIBUTION_CODE_STORAGE_KEY = 'reservada:attribution-code';
export const ATTRIBUTION_URL_FIELDS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'gbraid', 'wbraid', 'fbclid'] as const;

const MAXIMUM_VALUE_LENGTH = 200;
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/g;

export type AttributionParams = Partial<Record<(typeof ATTRIBUTION_URL_FIELDS)[number] | 'landingPath', string>>;

function cleanValue(value: string | null): string | undefined {
  const cleaned = (value ?? '').replace(CONTROL_CHARACTERS, '').trim().slice(0, MAXIMUM_VALUE_LENGTH);
  return cleaned === '' ? undefined : cleaned;
}

// Only the identifiers the ad platforms put in the URL; nothing about the person.
export function parseAttributionParams(params: { readonly search: string; readonly pathname: string }): AttributionParams | undefined {
  const query = new URLSearchParams(params.search);
  const found: AttributionParams = {};
  for (const field of ATTRIBUTION_URL_FIELDS) {
    const value = cleanValue(query.get(field));
    if (value !== undefined) found[field] = value;
  }
  if (Object.keys(found).length === 0) return undefined;
  return { ...found, landingPath: cleanValue(params.pathname) ?? '/' };
}

// First touch of the session wins; sessionStorage only (no cookies).
export function captureAttribution(params: { readonly search: string; readonly pathname: string }): void {
  if (readSessionStorage(ATTRIBUTION_STORAGE_KEY) !== undefined) return;
  const parsed = parseAttributionParams(params);
  if (parsed !== undefined) writeSessionStorage(ATTRIBUTION_STORAGE_KEY, JSON.stringify(parsed));
}

export function readCapturedAttribution(): AttributionParams | undefined {
  const stored = readSessionStorage(ATTRIBUTION_STORAGE_KEY);
  if (stored === undefined) return undefined;
  try {
    const parsed: unknown = JSON.parse(stored);
    return typeof parsed === 'object' && parsed !== null ? (parsed as AttributionParams) : undefined;
  } catch {
    return undefined;
  }
}

const pendingCodes = new Map<string, Promise<string | undefined>>();

function readConsentChoice(): CookieConsentChoice {
  const stored = readStorage(COOKIE_CONSENT_STORAGE_KEY);
  return stored === 'accepted' || stored === 'declined' ? stored : 'unset';
}

// Without accepted consent only the campaign tags (utm_*) leave the browser; ad-click identifiers need the visitor's yes.
export function restrictToConsent(params: { readonly captured: AttributionParams; readonly hasConsent: boolean }): AttributionParams | undefined {
  if (params.hasConsent) return params.captured;
  const allowed: AttributionParams = {};
  for (const field of ATTRIBUTION_URL_FIELDS) {
    const value = params.captured[field];
    if (field.startsWith('utm_') && value !== undefined) allowed[field] = value;
  }
  if (Object.keys(allowed).length === 0) return undefined;
  return params.captured.landingPath === undefined ? allowed : { ...allowed, landingPath: params.captured.landingPath };
}

// Asks the server for the short code the first time it is needed; nothing shareable (given the consent) means no code and no request.
export function resolveAttributionCode(): Promise<string | undefined> {
  const hasConsent = isTrackingAllowed(readConsentChoice());
  const cacheKey = `${ATTRIBUTION_CODE_STORAGE_KEY}:${hasConsent ? 'full' : 'limited'}`;
  const cached = readSessionStorage(cacheKey);
  if (cached !== undefined) return Promise.resolve(cached);
  const captured = readCapturedAttribution();
  const shareable = captured === undefined ? undefined : restrictToConsent({ captured, hasConsent });
  if (shareable === undefined) return Promise.resolve(undefined);
  const inFlight = pendingCodes.get(cacheKey);
  if (inFlight !== undefined) return inFlight;
  const request = publicApi
    .createAttribution(shareable)
    .then((result) => {
      writeSessionStorage(cacheKey, result.code);
      return result.code;
    })
    .catch(() => undefined)
    .finally(() => {
      pendingCodes.delete(cacheKey);
    });
  pendingCodes.set(cacheKey, request);
  return request;
}
