// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { useState, type FormEvent, type ReactNode } from 'react';

import { describeError } from '../api/ApiError';
import { useGuest } from '../context/GuestContext';
import { isValidCpf, maskCpf } from '../lib/cpf';
import { focusNext } from '../lib/focusNext';
import { isCompletePhone, maskPhone } from '../lib/phoneMask';
import { Icon } from '../showcase/components/Icon';
import { PortalField } from '../showcase/components/PortalField';

const PHONE_FULL_LENGTH = 11;

export function LoginForm(): ReactNode {
  const { login } = useGuest();
  const [phone, setPhone] = useState('');
  const [cpf, setCpf] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function handlePhoneChange(raw: string): void {
    const masked = maskPhone(raw);
    setPhone(masked);
    if (masked.replace(/\D/g, '').length === PHONE_FULL_LENGTH) focusNext('login-cpf');
  }

  function handleCpfChange(raw: string): void {
    const masked = maskCpf(raw);
    setCpf(masked);
    if (isValidCpf(masked)) focusNext('login-submit');
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!isCompletePhone(phone) || !isValidCpf(cpf)) {
      setError('Informe o telefone com DDD e um CPF válido.');
      return;
    }
    setIsSubmitting(true);
    setError(undefined);
    try {
      await login({ phone, cpf: cpf.replace(/\D/g, '') });
    } catch (caught: unknown) {
      setError(describeError(caught));
      setIsSubmitting(false);
    }
  }

  return (
    <form className="login-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
      <PortalField id="login-phone" label="Telefone (WhatsApp)" icon="phone" error={undefined}>
        <input id="login-phone" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="(00) 99999-9999" required value={phone} onChange={(event) => handlePhoneChange(event.target.value)} />
      </PortalField>
      <PortalField id="login-cpf" label="CPF" icon="lock" error={undefined}>
        <input id="login-cpf" type="text" inputMode="numeric" autoComplete="off" placeholder="000.000.000-00" required value={cpf} onChange={(event) => handleCpfChange(event.target.value)} />
      </PortalField>
      {error !== undefined && <p className="empty-note" role="alert"><Icon name="x-circle" />{error}</p>}
      <button id="login-submit" type="submit" className="btn btn-primary" disabled={isSubmitting}>
        <Icon name="log-in" />{isSubmitting ? 'Entrando…' : 'Entrar'}
      </button>
    </form>
  );
}
