// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { publicApi } from '../api/publicApi';

import { readSessionStorage, writeSessionStorage } from './safeStorage';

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

let pendingCode: Promise<string | undefined> | undefined;

// Asks the server for the short code the first time it is needed; no captured attribution means no code and no request.
export function resolveAttributionCode(): Promise<string | undefined> {
  const cached = readSessionStorage(ATTRIBUTION_CODE_STORAGE_KEY);
  if (cached !== undefined) return Promise.resolve(cached);
  const captured = readCapturedAttribution();
  if (captured === undefined) return Promise.resolve(undefined);
  pendingCode ??= publicApi
    .createAttribution(captured)
    .then((result) => {
      writeSessionStorage(ATTRIBUTION_CODE_STORAGE_KEY, result.code);
      return result.code;
    })
    .catch(() => undefined)
    .finally(() => {
      pendingCode = undefined;
    });
  return pendingCode;
}
