// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useEffect, useState, type ReactNode } from 'react';

import { describeError } from '../../api/ApiError';
import { publicApi } from '../../api/publicApi';
import type { GuestReservation, GuestSecurityDeposit } from '../../api/types';
import { useCompanyTimeZone } from '../../context/useCompanyTimeZone';
import { formatDateValue } from '../../i18n/formatters';
import { t } from '../../i18n/messages';
import { Icon } from './Icon';
import { Price } from './Price';

type StaySecurityDepositProps = { readonly stay: GuestReservation; readonly onAccepted: () => void };

// In the guest area, under a reservation booked inside the cancellation deadline (by the robot or the team): the deposit term to read and accept,
// or the record that it was accepted. The deposit's charge then appears in "Pagamento".
export function StaySecurityDeposit({ stay, onAccepted }: StaySecurityDepositProps): ReactNode {
  const timeZone = useCompanyTimeZone();
  const [deposit, setDeposit] = useState<GuestSecurityDeposit | undefined>(undefined);
  const [isOpen, setIsOpen] = useState(false);
  const [isTicked, setIsTicked] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);

  useEffect(() => {
    let isActive = true;
    publicApi.fetchReservationSecurityDeposit(stay.code)
      .then((found) => { if (isActive) setDeposit(found); })
      .catch((failure: unknown) => { if (isActive) setError(describeError(failure)); });
    return () => { isActive = false; };
  }, [stay.code]);

  async function handleAccept(): Promise<void> {
    if (deposit?.term === null || deposit === undefined) return;
    if (!isTicked) { setError(t('payment.securityDeposit.acceptRequired')); return; }
    setIsSending(true);
    setError(undefined);
    try {
      setDeposit(await publicApi.acceptSecurityDepositTerm(stay.code, deposit.term.version));
      onAccepted();
    } catch (failure: unknown) {
      setError(describeError(failure));
    } finally {
      setIsSending(false);
    }
  }

  if (deposit === undefined || !deposit.isRequired) return error === undefined ? null : <p className="portal-note" role="alert">{error}</p>;
  const checkboxId = `security-deposit-${stay.code}`;
  return (
    <section className="stay-security-deposit" aria-label={t('payment.securityDeposit.title')}>
      <p className="stay-line"><Icon name="shield" /><span>{t('payment.securityDeposit.title')}: <strong><Price cents={deposit.amountCents} /></strong></span></p>
      {deposit.acceptedAt !== null ? (
        <p className="stay-hint"><Icon name="check-circle" />{t('payment.securityDeposit.acceptedOn', { when: formatDateValue(new Date(deposit.acceptedAt), { dateStyle: 'short', timeStyle: 'short', hourCycle: 'h23', timeZone }) })}</p>
      ) : deposit.term !== null && (
        <>
          <p className="stay-hint"><Icon name="clock" />{t('payment.securityDeposit.pendingHint')}</p>
          <button type="button" className="stay-action" aria-expanded={isOpen} aria-controls={`${checkboxId}-text`} onClick={() => setIsOpen((open) => !open)}>
            <Icon name={isOpen ? "eye-off" : "eye"} /><span>{t(isOpen ? 'payment.securityDeposit.hideTerm' : 'payment.securityDeposit.readTerm')}</span>
          </button>
          {isOpen && <div id={`${checkboxId}-text`} className="security-deposit-term" tabIndex={0} lang="pt-BR">{deposit.term.text}</div>}
          <div className="form-field consent-field">
            <label htmlFor={checkboxId}>
              <input id={checkboxId} type="checkbox" checked={isTicked} aria-invalid={error !== undefined} aria-describedby={`${checkboxId}-error`} onChange={(event) => { setIsTicked(event.target.checked); setError(undefined); }} />
              <span>{t('payment.securityDeposit.accept')}</span>
            </label>
            <span className="field-error" id={`${checkboxId}-error`} role="alert">{error ?? ''}</span>
          </div>
          <button type="button" className="btn btn-primary" aria-busy={isSending} disabled={isSending} onClick={() => void handleAccept()}>
            <Icon name="check" /><span>{t(isSending ? 'reservation.common.sending' : 'payment.securityDeposit.acceptButton')}</span>
          </button>
        </>
      )}
    </section>
  );
}
