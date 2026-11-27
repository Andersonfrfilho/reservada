// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type FormEvent, type ReactNode } from 'react';

import { publicApi } from '../../api/publicApi';
import type { GuestMe } from '../../api/types';
import { Icon } from '../../showcase/components/Icon';
import { PortalField } from '../../showcase/components/PortalField';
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
    <AccountSection icon="mail" title="E-mail" badge={guest.email !== null ? <StatusPill isOk={guest.emailVerified} okText="Confirmado" pendingText="Não confirmado" /> : undefined}>
      {guest.email !== null && <p className="stay-line"><Icon name="mail" />{guest.email}</p>}
      <form className="account-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
        <PortalField id="account-new-email" label="Novo e-mail" icon="mail" hint="enviamos um link para ele" error={action.error?.field === 'email' ? action.error.message : undefined}>
          <input id="account-new-email" type="email" inputMode="email" autoComplete="email" required value={newEmail} onChange={(event) => { setNewEmail(event.target.value); action.reset(); }} />
        </PortalField>
        <PortalField id="account-email-password" label="Senha atual" icon="lock" error={action.error?.field === 'currentPassword' ? action.error.message : undefined}>
          <PasswordInput id="account-email-password" value={currentPassword} onChange={setCurrentPassword} autoComplete="current-password" />
        </PortalField>
        <FormFeedback error={action.error} isDone={action.isDone} successText="Enviamos um link para o novo endereço. Seu e-mail só muda depois que você abrir o link." />
        <button type="submit" className="btn btn-primary" disabled={action.isSending || !EMAIL_PATTERN.test(newEmail.trim()) || currentPassword === ''}><Icon name="mail" />{action.isSending ? 'Enviando…' : 'Enviar link de confirmação'}</button>
      </form>
    </AccountSection>
  );
}
