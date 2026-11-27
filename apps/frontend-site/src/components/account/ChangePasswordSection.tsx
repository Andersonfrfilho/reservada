// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type FormEvent, type ReactNode } from 'react';

import { publicApi } from '../../api/publicApi';
import { PASSWORD_MINIMUM_LENGTH } from '../../lib/passwordStrength';
import { Icon } from '../../showcase/components/Icon';
import { PortalField } from '../../showcase/components/PortalField';
import { PasswordInput } from '../PasswordInput';
import { AccountSection, FormFeedback } from './AccountSection';
import { useAccountSubmit } from './useAccountSubmit';

export function ChangePasswordSection(): ReactNode {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const action = useAccountSubmit();
  const isShort = newPassword.length > 0 && newPassword.length < PASSWORD_MINIMUM_LENGTH;

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    await action.submit(async () => {
      await publicApi.changeGuestPassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
    });
  }

  return (
    <AccountSection icon="lock" title="Senha">
      <form className="account-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
        <PortalField id="account-current-password" label="Senha atual" icon="lock" error={action.error?.field === 'currentPassword' ? action.error.message : undefined}>
          <PasswordInput id="account-current-password" value={currentPassword} onChange={setCurrentPassword} autoComplete="current-password" />
        </PortalField>
        <PortalField id="account-new-password" label="Nova senha" icon="key" error={isShort ? `A senha precisa de pelo menos ${PASSWORD_MINIMUM_LENGTH} caracteres.` : undefined}>
          <PasswordInput id="account-new-password" value={newPassword} onChange={setNewPassword} autoComplete="new-password" shouldShowStrength />
        </PortalField>
        <FormFeedback error={action.error} isDone={action.isDone} successText="Senha alterada. Os outros aparelhos foram desconectados." />
        <button type="submit" className="btn btn-primary" disabled={action.isSending || currentPassword === '' || newPassword.length < PASSWORD_MINIMUM_LENGTH}><Icon name="lock" />{action.isSending ? 'Salvando…' : 'Alterar senha'}</button>
      </form>
    </AccountSection>
  );
}
