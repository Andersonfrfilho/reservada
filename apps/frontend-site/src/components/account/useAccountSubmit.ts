// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState } from 'react';

import { toAccountError, type AccountError } from '../../lib/accountSelfService';

// Runs one account action keeping "sending / done / error anchored on a field", so every section shows feedback the same way.
export function useAccountSubmit(): {
  readonly isSending: boolean;
  readonly isDone: boolean;
  readonly error: AccountError | undefined;
  readonly submit: (action: () => Promise<void>) => Promise<void>;
  readonly reset: () => void;
} {
  const [isSending, setIsSending] = useState(false);
  const [isDone, setIsDone] = useState(false);
  const [error, setError] = useState<AccountError | undefined>(undefined);

  async function submit(action: () => Promise<void>): Promise<void> {
    setIsSending(true);
    setIsDone(false);
    setError(undefined);
    try {
      await action();
      setIsDone(true);
    } catch (caught: unknown) {
      setError(toAccountError(caught));
    } finally {
      setIsSending(false);
    }
  }

  return { isSending, isDone, error, submit, reset: () => { setIsDone(false); setError(undefined); } };
}
