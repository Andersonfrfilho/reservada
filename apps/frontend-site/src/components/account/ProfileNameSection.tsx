// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type FormEvent, type ReactNode } from 'react';

import { publicApi } from '../../api/publicApi';
import type { GuestMe } from '../../api/types';
import { useGuest } from '../../context/GuestContext';
import { Icon } from '../../showcase/components/Icon';
import { PortalField } from '../../showcase/components/PortalField';
import { AccountSection, FormFeedback } from './AccountSection';
import { useAccountSubmit } from './useAccountSubmit';

export function ProfileNameSection({ guest }: { readonly guest: GuestMe }): ReactNode {
  const { refresh } = useGuest();
  const [name, setName] = useState(guest.name);
  const action = useAccountSubmit();

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    await action.submit(async () => {
      await publicApi.updateGuestName(name.trim());
      await refresh();
    });
  }

  return (
    <AccountSection icon="user" title="Seu nome">
      <form className="account-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
        <PortalField id="account-name" label="Nome" icon="user" error={action.error?.field === 'general' ? undefined : action.error?.message}>
          <input id="account-name" type="text" autoComplete="name" required value={name} onChange={(event) => { setName(event.target.value); action.reset(); }} />
        </PortalField>
        <FormFeedback error={action.error} isDone={action.isDone} successText="Nome atualizado." />
        <button type="submit" className="btn btn-primary" disabled={action.isSending || name.trim().length < 2 || name.trim() === guest.name}><Icon name="check" />{action.isSending ? 'Salvando…' : 'Salvar nome'}</button>
      </form>
    </AccountSection>
  );
}
