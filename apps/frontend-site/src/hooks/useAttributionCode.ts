// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState } from 'react';

import { resolveAttributionCode } from '../lib/attribution';

// Undefined until the server answers, and for good when the visit came from no tracked link.
export function useAttributionCode(): string | undefined {
  const [code, setCode] = useState<string | undefined>(undefined);
  useEffect(() => {
    let isCurrent = true;
    void resolveAttributionCode().then((resolved) => {
      if (isCurrent) setCode(resolved);
    });
    return () => {
      isCurrent = false;
    };
  }, []);
  return code;
}
