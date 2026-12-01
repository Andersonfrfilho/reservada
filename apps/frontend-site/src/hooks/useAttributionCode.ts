// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState } from 'react';

import { resolveAttributionCode } from '../lib/attribution';
import { COOKIE_CONSENT_CHANGED_EVENT } from '../lib/constants';

// Undefined until the server answers, and for good when the visit came from no tracked link; asked again when the visitor decides on cookies.
export function useAttributionCode(): string | undefined {
  const [code, setCode] = useState<string | undefined>(undefined);
  useEffect(() => {
    let isCurrent = true;
    function resolve(): void {
      void resolveAttributionCode().then((resolved) => {
        if (isCurrent) setCode(resolved);
      });
    }
    resolve();
    window.addEventListener(COOKIE_CONSENT_CHANGED_EVENT, resolve);
    return () => {
      isCurrent = false;
      window.removeEventListener(COOKIE_CONSENT_CHANGED_EVENT, resolve);
    };
  }, []);
  return code;
}
