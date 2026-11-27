// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import { describeError } from '../api/ApiError';
import { publicApi } from '../api/publicApi';
import type { GuestMe } from '../api/types';
import { Icon } from '../showcase/components/Icon';

// The account works before the e-mail is confirmed; the banner only asks, and offers the link again.
export function EmailConfirmationBanner({ guest }: { readonly guest: GuestMe }): ReactNode {
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  const [message, setMessage] = useState('');
  if (guest.email === null || guest.emailVerified) return null;

  async function handleResend(): Promise<void> {
    setStatus('sending');
    try {
      await publicApi.resendGuestEmailConfirmation();
      setStatus('sent');
    } catch (caught: unknown) {
      setMessage(describeError(caught));
      setStatus('failed');
    }
  }

  return (
    <div className="email-banner" role="status">
      <Icon name="mail" />
      <p>
        {status === 'sent' ? 'Enviamos o link de novo. Olhe também o spam.' : `Confirme seu e-mail: enviamos um link para ${guest.email}.`}
        {status === 'failed' && <span className="email-banner-error"> {message}</span>}
      </p>
      {status !== 'sent' && (
        <button type="button" className="btn btn-ghost btn-small" disabled={status === 'sending'} onClick={() => void handleResend()}>
          <Icon name="refresh" /><span>{status === 'sending' ? 'Enviando…' : 'Reenviar o link'}</span>
        </button>
      )}
    </div>
  );
}
