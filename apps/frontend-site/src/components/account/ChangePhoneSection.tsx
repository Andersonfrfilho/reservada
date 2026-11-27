// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type FormEvent, type ReactNode } from 'react';

import { publicApi } from '../../api/publicApi';
import type { GuestMe, PhoneVerificationStart } from '../../api/types';
import { useGuest } from '../../context/GuestContext';
import { isValidCpf, maskCpf } from '../../lib/cpf';
import { isCompletePhone, maskPhone } from '../../lib/phoneMask';
import { Icon } from '../../showcase/components/Icon';
import { PortalField } from '../../showcase/components/PortalField';
import { PasswordInput } from '../PasswordInput';
import { AccountSection, FormFeedback, StatusPill } from './AccountSection';
import { useAccountSubmit } from './useAccountSubmit';

export function ChangePhoneSection({ guest, onVerificationStarted }: { readonly guest: GuestMe; readonly onVerificationStarted: (verification: PhoneVerificationStart) => void }): ReactNode {
  const { refresh } = useGuest();
  const [phone, setPhone] = useState('');
  const [cpf, setCpf] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const action = useAccountSubmit();
  const cpfProblem = cpf !== '' && !isValidCpf(cpf) ? 'Informe um CPF válido.' : undefined;

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    await action.submit(async () => {
      const result = await publicApi.changeGuestPhone({ currentPassword, phone, cpf: cpf.replace(/\D/g, '') });
      onVerificationStarted(result.verification);
      setPhone('');
      setCpf('');
      setCurrentPassword('');
      await refresh();
    });
  }

  return (
    <AccountSection icon="phone" title="Telefone" badge={<StatusPill isOk={guest.phoneVerified} okText="Verificado" pendingText="Não verificado" />}>
      <p className="stay-line"><Icon name="phone" />{guest.phone}</p>
      <form className="account-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
        <PortalField id="account-new-phone" label="Novo celular" icon="phone" error={action.error?.field === 'phone' ? action.error.message : undefined}>
          <input id="account-new-phone" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="(00) 99999-9999" required value={phone} onChange={(event) => { setPhone(maskPhone(event.target.value)); action.reset(); }} />
        </PortalField>
        <PortalField id="account-phone-cpf" label="CPF" icon="receipt" hint="para confirmar que é você" error={cpfProblem}>
          <input id="account-phone-cpf" type="text" inputMode="numeric" autoComplete="off" placeholder="000.000.000-00" required value={cpf} onChange={(event) => setCpf(maskCpf(event.target.value))} />
        </PortalField>
        <PortalField id="account-phone-password" label="Senha atual" icon="lock" error={action.error?.field === 'currentPassword' ? action.error.message : undefined}>
          <PasswordInput id="account-phone-password" value={currentPassword} onChange={setCurrentPassword} autoComplete="current-password" />
        </PortalField>
        <FormFeedback error={action.error} isDone={action.isDone} successText="Telefone salvo. Falta confirmar que o número é seu." />
        <button type="submit" className="btn btn-primary" disabled={action.isSending || !isCompletePhone(phone) || !isValidCpf(cpf) || currentPassword === ''}><Icon name="phone" />{action.isSending ? 'Salvando…' : 'Salvar telefone'}</button>
      </form>
    </AccountSection>
  );
}
