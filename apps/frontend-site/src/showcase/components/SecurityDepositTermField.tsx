// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type ReactNode } from 'react';

import type { SecurityDepositRequirement } from '../../api/types';
import { t } from '../../i18n/messages';
import { useSecurityDepositTerm } from '../hooks/useSecurityDepositTerm';
import { Icon } from './Icon';
import { Price } from './Price';

type SecurityDepositTermFieldProps = {
  readonly requirement: SecurityDepositRequirement;
  readonly acceptedVersion: string;
  readonly error: string | undefined;
  readonly onChange: (acceptedVersion: string) => void;
};

// A stay inside the cancellation deadline: the deposit in one line, the whole term one tap away, and the box that accepts this exact version of it.
export function SecurityDepositTermField({ requirement, acceptedVersion, error, onChange }: SecurityDepositTermFieldProps): ReactNode {
  const { state, reload } = useSecurityDepositTerm(true);
  const [isOpen, setIsOpen] = useState(false);
  const term = state.status === 'ready' ? state.term : null;
  const isAccepted = term !== null && acceptedVersion === term.version;

  return (
    <div className="form-field consent-field security-deposit-field">
      <p className="portal-note">
        <Icon name="shield" />
        <span>{t('payment.securityDeposit.intro', { days: requirement.cancellationDeadlineDays })} <strong><Price cents={requirement.amountCents} /></strong></span>
      </p>
      {state.status === 'failed' && (
        <p className="portal-note" role="alert">
          <Icon name="x-circle" /><span>{t('payment.securityDeposit.loadFailed')}</span>
          <button type="button" className="stay-action" onClick={reload}><Icon name="refresh" />{t('payment.securityDeposit.retry')}</button>
        </p>
      )}
      {term !== null && (
        <>
          <button type="button" className="stay-action" aria-expanded={isOpen} aria-controls="securityDepositTermText" onClick={() => setIsOpen((open) => !open)}>
            <Icon name={isOpen ? "eye-off" : "eye"} /><span>{t(isOpen ? 'payment.securityDeposit.hideTerm' : 'payment.securityDeposit.readTerm')}</span>
          </button>
          {isOpen && <div id="securityDepositTermText" className="security-deposit-term" tabIndex={0} lang="pt-BR">{term.text}</div>}
          <label htmlFor="securityDepositTermVersion">
            <input id="securityDepositTermVersion" type="checkbox" checked={isAccepted} aria-invalid={error !== undefined} aria-describedby="securityDepositTermVersionError"
              onChange={(event) => onChange(event.target.checked ? term.version : '')} />
            <span>{t('payment.securityDeposit.accept')}</span>
          </label>
        </>
      )}
      <span className="field-error" id="securityDepositTermVersionError" role="alert">{error ?? ''}</span>
    </div>
  );
}
