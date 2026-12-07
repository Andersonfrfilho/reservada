// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type FormEvent, type ReactNode } from 'react';

import { describeError } from '../api/ApiError';
import { publicApi } from '../api/publicApi';
import { t } from '../i18n/messages';
import { Icon } from '../showcase/components/Icon';
import { PortalField } from '../showcase/components/PortalField';

type NewPasswordLinkFormProps = { readonly initialIdentifier?: string; readonly isCompact?: boolean };

// "Receber novo link": the link goes only to the account's own e-mail, and the answer is the same whether an account exists or not.
export function NewPasswordLinkForm({ initialIdentifier = '', isCompact = false }: NewPasswordLinkFormProps): ReactNode {
  const [identifier, setIdentifier] = useState(initialIdentifier);
  const [error, setError] = useState<string | undefined>(undefined);
  const [isSent, setIsSent] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (identifier.trim().length < 3) return setError(t('account.login.missingFields'));
    setIsSubmitting(true);
    setError(undefined);
    try {
      await publicApi.requestGuestPasswordLink(identifier.trim());
      setIsSent(true);
    } catch (caught: unknown) {
      setError(describeError(caught));
    }
    setIsSubmitting(false);
  }

  if (isSent) return <p className="empty-note is-success" role="status"><Icon name="check-circle" />{t('account.newLink.sent')}</p>;
  return (
    <form className="login-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
      {!isCompact && <h2 className="auth-subtitle">{t('account.newLink.title')}</h2>}
      {!isCompact && <p className="auth-lead">{t('account.newLink.lead')}</p>}
      <PortalField id="new-link-identifier" label={t('account.newLink.identifier')} icon="mail" error={undefined}>
        <input id="new-link-identifier" type="text" inputMode="email" autoComplete="username" required value={identifier} onChange={(event) => setIdentifier(event.target.value)} />
      </PortalField>
      {error !== undefined && <p className="empty-note" role="alert"><Icon name="x-circle" />{error}</p>}
      <button id="new-link-submit" type="submit" className="btn btn-primary" disabled={isSubmitting}>
        <Icon name="mail" />{isSubmitting ? t('common.sending') : t('account.newLink.submit')}
      </button>
    </form>
  );
}
