// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { describeError } from '../../api/ApiError';
import { publicApi } from '../../api/publicApi';
import type { GuestMe, PhoneVerificationStart } from '../../api/types';
import { t } from '../../i18n/messages';
import { formatPhoneDisplay } from '../../lib/phoneMask';
import { maskEmail } from '../../lib/accountSelfService';
import { Icon } from '../../showcase/components/Icon';
import { StatusPill } from './AccountSection';
import { PhoneVerificationCard } from './PhoneVerificationCard';

const SUCCESS_MILLISECONDS = 5000;

function EmailStep({ guest }: { readonly guest: GuestMe }): ReactNode {
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  const [message, setMessage] = useState('');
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
    <li className={guest.emailVerified ? 'activation-step is-done' : 'activation-step'}>
      <div className="activation-step-head">
        <h3><Icon name="mail" />{t('common.email')}</h3>
        <StatusPill isOk={guest.emailVerified} okText={t('common.confirmed')} pendingText={t('common.pending')} />
      </div>
      {guest.email !== null && <p className="activation-detail">{maskEmail(guest.email)}</p>}
      {!guest.emailVerified && (
        <>
          <p className="field-hint">{t('account.activation.emailSent')}</p>
          {status === 'sent' ? <p className="empty-note is-success" role="status"><Icon name="check-circle" />{t('account.activation.resent')}</p>
            : <button type="button" className="btn btn-ghost" disabled={status === 'sending'} onClick={() => void handleResend()}><Icon name="refresh" />{status === 'sending' ? t('common.sending') : t('account.activation.resend')}</button>}
          {status === 'failed' && <p className="empty-note" role="alert"><Icon name="x-circle" />{message}</p>}
        </>
      )}
    </li>
  );
}

function PhoneStep({ guest, verification }: { readonly guest: GuestMe; readonly verification: PhoneVerificationStart | undefined }): ReactNode {
  return (
    <li className={guest.phoneVerified ? 'activation-step is-done' : 'activation-step'}>
      <div className="activation-step-head">
        <h3><Icon name="phone" />{t('account.activation.mobile')}</h3>
        <StatusPill isOk={guest.phoneVerified} okText={t('common.confirmed')} pendingText={t('common.pending')} />
      </div>
      {guest.phoneVerified ? <p className="activation-detail">{formatPhoneDisplay(guest.phone)}</p> : <PhoneVerificationCard guest={guest} initial={verification} />}
    </li>
  );
}

// Two visible steps until the account is activated; a short success state, then the card goes away.
export function ActivationCard({ guest, verification }: { readonly guest: GuestMe; readonly verification: PhoneVerificationStart | undefined }): ReactNode {
  const wasPending = useRef(!guest.isActivated);
  const [isSuccessVisible, setIsSuccessVisible] = useState(false);
  const doneCount = Number(guest.emailVerified) + Number(guest.phoneVerified);
  // With one step already done the card starts folded to a summary line; the guest opens it to finish.
  const [isOpen, setIsOpen] = useState(doneCount === 0);

  useEffect(() => {
    if (!guest.isActivated || !wasPending.current) return undefined;
    setIsSuccessVisible(true);
    const timer = setTimeout(() => { setIsSuccessVisible(false); wasPending.current = false; }, SUCCESS_MILLISECONDS);
    return () => clearTimeout(timer);
  }, [guest.isActivated]);

  if (guest.isActivated && !isSuccessVisible) return null;
  if (guest.isActivated) return <p className="empty-note is-success activation-success" role="status"><Icon name="check-circle" />{t('account.activation.success')}</p>;

  return (
    <section className="activation-card" id="activation" aria-labelledby="activationTitle">
      <div className="activation-head">
        <h2 id="activationTitle"><Icon name="shield" />{t('account.activation.title')}</h2>
        <span className="activation-progress" aria-label={t('account.activation.progressLabel', { done: doneCount })}>{t('account.activation.progress', { done: doneCount })}</span>
      </div>
      <div className="activation-bar" aria-hidden="true"><i style={{ width: `${(doneCount / 2) * 100}%` }} /></div>
      {doneCount > 0 && (
        <button type="button" className="activation-toggle" aria-expanded={isOpen} aria-controls="activationSteps" onClick={() => setIsOpen((open) => !open)}>
          <span>{guest.emailVerified ? t('account.activation.missingPhone') : t('account.activation.missingEmail')}</span>
          <span className="activation-toggle-action">{isOpen ? t('account.activation.hide') : t('account.activation.finish')}<Icon name={isOpen ? 'chevron-down' : 'chevron-right'} /></span>
        </button>
      )}
      {isOpen && (
        <>
          {guest.activationRequired === true && <p className="empty-note" role="note"><Icon name="lock" />{t('account.activation.required')}</p>}
          <ol className="activation-steps" id="activationSteps">
            <EmailStep guest={guest} />
            <PhoneStep guest={guest} verification={verification} />
          </ol>
        </>
      )}
    </section>
  );
}
