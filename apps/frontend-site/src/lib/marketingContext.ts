// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { MarketingFields } from '../api/types';
import { COOKIE_CONSENT_STORAGE_KEY } from './constants';
import { resolveAttributionCode } from './attribution';
import { readStorage } from './safeStorage';
import { newMarketingEventId } from './tracking';

function readCookie(name: string): string | undefined {
  const match = document.cookie.split('; ').find((entry) => entry.startsWith(`${name}=`));
  return match === undefined ? undefined : decodeURIComponent(match.slice(name.length + 1)).slice(0, 200);
}

// Fields every conversion request carries: the id shared with the browser pixel, the attribution code and, only after the visitor accepted ads cookies, the consent flag plus Meta's own pseudonymous cookies.
export async function beginConversion(): Promise<{ readonly eventId: string; readonly body: MarketingFields }> {
  const eventId = newMarketingEventId();
  const attributionCode = await resolveAttributionCode();
  const hasConsent = readStorage(COOKIE_CONSENT_STORAGE_KEY) === 'accepted';
  const browserId = hasConsent ? readCookie('_fbp') : undefined;
  const clickId = hasConsent ? readCookie('_fbc') : undefined;
  return {
    eventId,
    body: {
      marketingEventId: eventId,
      ...(attributionCode === undefined ? {} : { attributionCode }),
      ...(hasConsent ? { adsConsent: true as const } : {}),
      ...(browserId === undefined ? {} : { metaBrowserId: browserId }),
      ...(clickId === undefined ? {} : { metaClickId: clickId }),
    },
  };
}
