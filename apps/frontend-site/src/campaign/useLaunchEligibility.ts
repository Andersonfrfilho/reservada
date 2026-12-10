// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useRef, useState, type RefObject } from 'react';

import { publicApi } from '../api/publicApi';
import type { PublicCampaign } from '../api/types';
import { fetchSiteConfig } from '../lib/tenant';
import { getTurnstileToken } from '../lib/turnstile';

// idle: nothing identifying typed yet (the offer stays hidden); checking: the answer is on its way (skeleton); eligible / used: the answer.
export type LaunchEligibility = 'idle' | 'checking' | 'eligible' | 'used';

const DEBOUNCE_MS = 700;
const MIN_PHONE_DIGITS = 10;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export type EligibilityIdentity = { readonly phone: string; readonly email: string };

// Pure: what is worth sending to the server for this typing (a full phone, a plausible e-mail), nothing otherwise.
export function pickIdentity(identity: EligibilityIdentity): { readonly phone?: string; readonly email?: string } | undefined {
  const phone = identity.phone.replace(/\D/g, '').length >= MIN_PHONE_DIGITS ? identity.phone : undefined;
  const email = EMAIL_PATTERN.test(identity.email.trim()) ? identity.email.trim() : undefined;
  if (phone === undefined && email === undefined) return undefined;
  return { ...(phone !== undefined ? { phone } : {}), ...(email !== undefined ? { email } : {}) };
}

// Has this person already used the launch coupon? Asked only once an identifying field is typed (or at once for a signed-in guest),
// behind a Turnstile challenge and the server's rate limits. A failed check is not a refusal: the server still refuses a second use on the booking.
export function useLaunchEligibility(params: { readonly campaign: PublicCampaign | undefined; readonly identity: EligibilityIdentity; readonly isSignedIn: boolean; readonly challengeRef: RefObject<HTMLDivElement | null> }): LaunchEligibility {
  const { campaign, identity, isSignedIn, challengeRef } = params;
  const [state, setState] = useState<LaunchEligibility>('idle');
  const asked = useRef('');
  const picked = pickIdentity(identity);
  const key = isSignedIn ? 'guest' : picked === undefined ? '' : `${picked.phone ?? ''}|${picked.email ?? ''}`;
  const isOffered = campaign !== undefined && campaign.capturesLeads;

  useEffect(() => {
    if (!isOffered || key === '') { setState('idle'); asked.current = ''; return; }
    if (asked.current === key) return;
    let isActive = true;
    setState('checking');
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const siteKey = isSignedIn ? null : (await fetchSiteConfig()).captchaSiteKey ?? null;
          const token = siteKey !== null && challengeRef.current ? await getTurnstileToken({ siteKey, container: challengeRef.current }) : undefined;
          const answer = await publicApi.checkCouponEligibility({ ...(picked ?? {}), ...(token !== undefined ? { captchaToken: token } : {}) });
          if (!isActive) return;
          asked.current = key;
          setState(answer.isEligible ? 'eligible' : 'used');
        } catch {
          if (!isActive) return;
          asked.current = key;
          setState('eligible');
        }
      })();
    }, isSignedIn ? 0 : DEBOUNCE_MS);
    return () => { isActive = false; window.clearTimeout(timer); };
    // `picked` and `campaign` are derived from the same inputs as `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, isOffered, isSignedIn]);

  return state;
}
