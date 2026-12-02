// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useCallback, useState } from 'react';

import { COOKIE_CONSENT_CHANGED_EVENT, COOKIE_CONSENT_STORAGE_KEY } from '../lib/constants';
import { readStorage, writeStorage } from '../lib/safeStorage';

export type CookieConsent = 'accepted' | 'declined' | 'unset';

function readConsent(): CookieConsent {
  const stored = readStorage(COOKIE_CONSENT_STORAGE_KEY);
  return stored === 'accepted' || stored === 'declined' ? stored : 'unset';
}

export function useCookieConsent(): { consent: CookieConsent; decide: (choice: 'accepted' | 'declined') => void } {
  const [consent, setConsent] = useState<CookieConsent>(readConsent);
  const decide = useCallback((choice: 'accepted' | 'declined'): void => {
    writeStorage(COOKIE_CONSENT_STORAGE_KEY, choice);
    setConsent(choice);
    window.dispatchEvent(new Event(COOKIE_CONSENT_CHANGED_EVENT));
  }, []);
  return { consent, decide };
}
