// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState } from 'react';

import { ApiError } from '../api/ApiError';
import { publicApi } from '../api/publicApi';
import { t } from '../i18n/messages';
import { clearClaimToken, peekClaimToken } from '../lib/claimToken';

export type ClaimState =
  | { readonly status: 'idle' }
  | { readonly status: 'waiting-login' }
  | { readonly status: 'claiming' }
  | { readonly status: 'done'; readonly code: string }
  | { readonly status: 'failed'; readonly message: string };

function describeFailure(error: unknown): string {
  if (error instanceof ApiError && error.status === 404) return t('account.claim.invalidLink');
  if (error instanceof ApiError && error.status === 409) return t('account.claim.alreadyLinked');
  return t('account.claim.failed');
}

// A link from the WhatsApp confirmation waits for the guest to log in or sign up, then ties the reservation to the account.
export function useReservationClaim(params: { readonly isChecking: boolean; readonly isLoggedIn: boolean }): ClaimState {
  const { isChecking, isLoggedIn } = params;
  const [state, setState] = useState<ClaimState>(() => (peekClaimToken() === undefined ? { status: 'idle' } : { status: 'waiting-login' }));

  useEffect(() => {
    const token = peekClaimToken();
    if (isChecking || !isLoggedIn || token === undefined) return;
    clearClaimToken();
    setState({ status: 'claiming' });
    publicApi.claimReservation(token)
      .then((claimed) => setState({ status: 'done', code: claimed.code }))
      .catch((error: unknown) => setState({ status: 'failed', message: describeFailure(error) }));
  }, [isChecking, isLoggedIn]);

  return state;
}
