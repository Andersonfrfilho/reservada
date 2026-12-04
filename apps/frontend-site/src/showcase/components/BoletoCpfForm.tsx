// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type FormEvent, type ReactNode } from 'react';

import { describeError } from '../../api/ApiError';
import { publicApi } from '../../api/publicApi';
import type { GuestPayment } from '../../api/types';
import { t } from '../../i18n/messages';
import { isValidCpf, maskCpf } from '../../lib/cpf';
import { Icon } from './Icon';

type BoletoCpfFormProps = { readonly code: string; readonly onIssued: (payment: GuestPayment) => void };

// The boleto needs the payer's CPF, which the site never keeps: the guest types it here and the boleto is made right away.
export function BoletoCpfForm({ code, onIssued }: BoletoCpfFormProps): ReactNode {
  const [cpf, setCpf] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const [isSending, setIsSending] = useState(false);
  const fieldId = `boleto-cpf-${code}`;

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!isValidCpf(cpf)) { setError(t('common.validation.cpf')); return; }
    setIsSending(true);
    setError(undefined);
    try {
      onIssued(await publicApi.issueReservationBoleto(code, cpf.replace(/\D/g, '')));
    } catch (failure: unknown) {
      setError(describeError(failure));
    } finally {
      setIsSending(false);
    }
  }

  return (
    <form className="boleto-cpf-form" noValidate onSubmit={(event) => void handleSubmit(event)}>
      <p className="portal-note"><Icon name="barcode" /><span>{t('payment.boleto.askCpf')}</span></p>
      <div className="form-field">
        <label htmlFor={fieldId}>CPF</label>
        <input id={fieldId} inputMode="numeric" autoComplete="off" placeholder="000.000.000-00" value={cpf} aria-invalid={error !== undefined} aria-describedby={`${fieldId}-error`}
          onChange={(event) => { setCpf(maskCpf(event.target.value)); setError(undefined); }} />
        <span className="field-error" id={`${fieldId}-error`} role="alert">{error ?? ''}</span>
      </div>
      <button type="submit" className="btn btn-primary" aria-busy={isSending} disabled={isSending}>
        <Icon name="barcode" /><span>{t(isSending ? 'reservation.common.sending' : 'payment.boleto.issue')}</span>
      </button>
    </form>
  );
}
