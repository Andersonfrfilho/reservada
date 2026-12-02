// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type FormEvent, type ReactNode } from 'react';

import { publicApi } from '../../api/publicApi';
import type { GuestMe } from '../../api/types';
import { Icon } from '../../showcase/components/Icon';
import { PortalField } from '../../showcase/components/PortalField';
import { t } from '../../i18n/messages';
import { PasswordInput } from '../PasswordInput';
import { AccountSection, FormFeedback, StatusPill } from './AccountSection';
import { useAccountSubmit } from './useAccountSubmit';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function ChangeEmailSection({ guest }: { readonly guest: GuestMe }): ReactNode {
  const [newEmail, setNewEmail] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const action = useAccountSubmit();

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    await action.submit(async () => {
      await publicApi.requestGuestEmailChange({ currentPassword, newEmail: newEmail.trim() });
      setCurrentPassword('');
    });
  }

  return (
    <AccountSection icon="mail" title={t('common.email')} badge={guest.email !== null ? <StatusPill isOk={guest.emailVerified} okText={t('common.confirmed')} pendingText={t('account.changeEmail.notConfirmed')} /> : undefined}>
      {guest.email !== null && <p className="stay-line"><Icon name="mail" />{guest.email}</p>}
      <form className="account-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
        <PortalField id="account-new-email" label={t('account.changeEmail.newEmail')} icon="mail" hint={t('account.changeEmail.newEmailHint')} error={action.error?.field === 'email' ? action.error.message : undefined}>
          <input id="account-new-email" type="email" inputMode="email" autoComplete="email" required value={newEmail} onChange={(event) => { setNewEmail(event.target.value); action.reset(); }} />
        </PortalField>
        <PortalField id="account-email-password" label={t('common.currentPassword')} icon="lock" error={action.error?.field === 'currentPassword' ? action.error.message : undefined}>
          <PasswordInput id="account-email-password" value={currentPassword} onChange={setCurrentPassword} autoComplete="current-password" />
        </PortalField>
        <FormFeedback error={action.error} isDone={action.isDone} successText={t('account.changeEmail.success')} />
        <button type="submit" className="btn btn-primary" disabled={action.isSending || !EMAIL_PATTERN.test(newEmail.trim()) || currentPassword === ''}><Icon name="mail" />{action.isSending ? t('common.sending') : t('account.changeEmail.submit')}</button>
      </form>
    </AccountSection>
  );
}
